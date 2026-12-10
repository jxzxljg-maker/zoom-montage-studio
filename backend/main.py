import hashlib
import json
import os
import subprocess
import threading
import uuid
from pathlib import Path
from typing import Any, Optional

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from PIL import Image
from pydantic import BaseModel

from renderer import render_montage_video

app = FastAPI(title="Zoom Montage Studio API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}
CACHE_DIR = Path(__file__).parent / ".cache" / "thumbs"
CACHE_DIR.mkdir(parents=True, exist_ok=True)
PROJECT_FILENAME = ".zoom-montage-project.json"

RENDER_JOBS: dict[str, dict[str, Any]] = {}


def _open_native_dialog(mode: str) -> str:
    """通过子进程调用 tkinter 原生文件对话框，避免在 FastAPI 异步线程里卡死"""
    if mode == "folder":
        code = (
            "import tkinter as tk; from tkinter import filedialog; "
            "r = tk.Tk(); r.withdraw(); r.attributes('-topmost', True); "
            "p = filedialog.askdirectory(title='选择要标定的图片文件夹'); "
            "print(p or '')"
        )
    else:
        code = (
            "import tkinter as tk; from tkinter import filedialog; "
            "r = tk.Tk(); r.withdraw(); r.attributes('-topmost', True); "
            "p = filedialog.askopenfilename(title='选择 BGM 音频或参考视频', "
            "filetypes=[('音视频文件', '*.mp3 *.wav *.m4a *.aac *.flac *.mp4 *.mov *.mkv'), ('所有文件', '*.*')]); "
            "print(p or '')"
        )
    import sys
    out = subprocess.check_output([sys.executable, "-c", code], text=True, encoding="utf-8", errors="ignore")
    return out.strip()


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.post("/api/browse-folder")
def browse_folder():
    path = _open_native_dialog("folder")
    return {"path": path}


@app.post("/api/browse-audio")
def browse_audio():
    path = _open_native_dialog("audio")
    if not path:
        return {"path": "", "duration": 0}
    duration = _probe_duration(path)
    return {"path": path, "duration": duration}


def _probe_duration(file_path: str) -> float:
    try:
        out = subprocess.check_output(
            [
                "ffprobe", "-v", "error",
                "-show_entries", "format=duration",
                "-of", "default=noprint_wrappers=1:nokey=1",
                file_path,
            ],
            text=True,
        ).strip()
        return round(float(out), 3)
    except Exception:
        return 0.0


class ScanRequest(BaseModel):
    folder_path: str


@app.post("/api/scan-folder")
def scan_folder(req: ScanRequest):
    folder = Path(req.folder_path.strip().strip('"'))
    if not folder.exists() or not folder.is_dir():
        raise HTTPException(status_code=400, detail=f"文件夹不存在或无法访问: {folder}")

    items = []
    for entry in sorted(folder.iterdir(), key=lambda p: p.name.lower()):
        if entry.is_file() and entry.suffix.lower() in IMAGE_EXTS:
            try:
                with Image.open(entry) as im:
                    w, h = im.size
                items.append({
                    "name": entry.name,
                    "path": str(entry),
                    "width": w,
                    "height": h,
                    "ratio": round(w / h, 4),
                })
            except Exception:
                continue

    if not items:
        raise HTTPException(status_code=400, detail="该文件夹内未找到支持的图片文件（JPG/PNG/WEBP）")

    project_file = folder / PROJECT_FILENAME
    saved_project = None
    if project_file.is_file():
        try:
            saved_project = json.loads(project_file.read_text(encoding="utf-8"))
        except Exception:
            saved_project = None

    return {
        "folder_path": str(folder),
        "images": items,
        "saved_project": saved_project,
    }


@app.get("/api/thumb")
def get_thumb(path: str = Query(...), max_w: int = Query(1280, ge=120, le=2560)):
    p = Path(path)
    if not p.is_file():
        raise HTTPException(status_code=404, detail="图片不存在")

    stat = p.stat()
    key = hashlib.md5(f"{p}|{stat.st_mtime_ns}|{max_w}".encode("utf-8")).hexdigest()
    cached = CACHE_DIR / f"{key}.jpg"
    if not cached.is_file():
        with Image.open(p) as im:
            im = im.convert("RGB")
            if im.width > max_w:
                new_h = max(1, int(round(im.height * (max_w / im.width))))
                im = im.resize((max_w, new_h), Image.Resampling.LANCZOS)
            im.save(cached, "JPEG", quality=88)
    return FileResponse(cached, media_type="image/jpeg")


@app.get("/api/audio/stream")
def stream_audio(path: str = Query(...)):
    p = Path(path)
    if not p.is_file():
        raise HTTPException(status_code=404, detail="音视频文件不存在")
    return FileResponse(p)


class SaveProjectRequest(BaseModel):
    folder_path: str
    data: dict[str, Any]


@app.post("/api/project/save")
def save_project(req: SaveProjectRequest):
    folder = Path(req.folder_path)
    if not folder.is_dir():
        raise HTTPException(status_code=400, detail="文件夹不存在")
    project_file = folder / PROJECT_FILENAME
    project_file.write_text(json.dumps(req.data, ensure_ascii=False, indent=2), encoding="utf-8")
    return {"saved": True, "path": str(project_file)}


class RenderRequest(BaseModel):
    folder_path: str
    image_paths: list[str]
    boxes: list[dict[str, float]]
    target_width: int = 2560
    target_ratio: float = 2.1695
    beat_times: list[float]
    end_time: float
    fps: int = 30
    hold_frames: int = 4
    still_beats: int = 2
    loop: bool = True
    audio_path: Optional[str] = None
    output_filename: str = "zoom_montage_output.mp4"


@app.post("/api/render/start")
def start_render(req: RenderRequest):
    job_id = uuid.uuid4().hex[:10]
    safe_name = req.output_filename.strip() or "zoom_montage_output.mp4"
    if not safe_name.lower().endswith(".mp4"):
        safe_name += ".mp4"
    out_path = str(Path(req.folder_path) / safe_name)

    RENDER_JOBS[job_id] = {
        "job_id": job_id,
        "status": "running",
        "progress": 0,
        "message": "任务已提交...",
        "result": None,
        "error": None,
    }

    def worker():
        def on_prog(pct: int, msg: str):
            RENDER_JOBS[job_id]["progress"] = pct
            RENDER_JOBS[job_id]["message"] = msg

        try:
            res = render_montage_video(
                image_paths=req.image_paths,
                raw_boxes=req.boxes,
                output_path=out_path,
                target_width=req.target_width,
                target_ratio=req.target_ratio,
                beat_times=req.beat_times,
                end_time=req.end_time,
                fps=req.fps,
                hold_frames=req.hold_frames,
                still_beats=req.still_beats,
                loop=req.loop,
                audio_path=req.audio_path or None,
                on_progress=on_prog,
            )
            RENDER_JOBS[job_id]["status"] = "done"
            RENDER_JOBS[job_id]["progress"] = 100
            RENDER_JOBS[job_id]["result"] = res
        except Exception as exc:
            RENDER_JOBS[job_id]["status"] = "error"
            RENDER_JOBS[job_id]["error"] = str(exc)
            RENDER_JOBS[job_id]["message"] = f"渲染出错: {exc}"

    t = threading.Thread(target=worker, daemon=True)
    t.start()
    return {"job_id": job_id, "output_path": out_path}


@app.get("/api/render/status/{job_id}")
def render_status(job_id: str):
    job = RENDER_JOBS.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="渲染任务不存在")
    return job


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="127.0.0.1", port=8765, reload=False)
