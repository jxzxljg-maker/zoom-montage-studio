import hashlib
import json
import os
import shutil
import subprocess
import threading
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any, Optional

from fastapi import FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from PIL import Image
from pydantic import BaseModel

from renderer import render_montage_video

app = FastAPI(title="Zoom Montage Studio API", version="2.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}
BASE_DIR = Path(__file__).parent
CACHE_DIR = BASE_DIR / ".cache" / "thumbs"
AUDIO_CACHE_DIR = BASE_DIR / ".cache" / "audio"
WORKSPACES_DIR = BASE_DIR / "workspaces"
PRESETS_DIR = BASE_DIR / "assets" / "presets"
CACHE_DIR.mkdir(parents=True, exist_ok=True)
AUDIO_CACHE_DIR.mkdir(parents=True, exist_ok=True)
WORKSPACES_DIR.mkdir(parents=True, exist_ok=True)
PRESETS_DIR.mkdir(parents=True, exist_ok=True)

PROJECT_FILENAME = ".zoom-montage-project.json"
RENDER_JOBS: dict[str, dict[str, Any]] = {}


def _open_windows_folder_dialog() -> str:
    """使用 Windows 原生 PowerShell + WinForms 弹窗，不依赖 tkinter"""
    ps_script = (
        "Add-Type -AssemblyName System.Windows.Forms; "
        "$f = New-Object System.Windows.Forms.FolderBrowserDialog; "
        "$f.Description = '选择要标定的图片文件夹'; "
        "$f.ShowNewFolderButton = $true; "
        "$top = New-Object System.Windows.Forms.Form; "
        "$top.TopMost = $true; "
        "$res = $f.ShowDialog($top); "
        "if ($res -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $f.SelectedPath }"
    )
    try:
        out = subprocess.check_output(
            ["powershell", "-NoProfile", "-STA", "-Command", ps_script],
            text=True,
            encoding="utf-8",
            errors="ignore",
        )
        return out.strip()
    except Exception:
        return ""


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


def _scan_dir_images(folder: Path) -> list[dict[str, Any]]:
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
    return items


@app.get("/api/health")
def health():
    return {"status": "ok", "version": "4.0.0-dev"}


@app.get("/api/presets")
def get_presets():
    """返回内置爆款音乐卡点模板"""
    hot_bgm = PRESETS_DIR / "hot_bgm_13s.mp3"
    presets = []
    if hot_bgm.is_file():
        presets.append({
            "id": "hot_bgm_13s",
            "name": "爆款卡点神曲（13.43s · 推荐 14 张图闭环）",
            "recommended_images": 14,
            "audio_path": str(hot_bgm),
            "audio_name": "爆款卡点神曲_13s.mp3",
            "duration": 13.433,
            "hold_frames": 4,
            "still_beats": 2,
            "beat_times": [0.0, 1.1, 2.2, 3.2, 4.1, 5.0, 5.9, 7.0, 8.0, 8.8, 9.7, 10.6, 11.5, 12.333, 13.167],
            "end_time": 13.433,
        })
    return {"presets": presets}


@app.get("/api/recent-projects")
def recent_projects():
    """扫描 backend/workspaces 下最近保存的工程列表，方便用户一键找回"""
    results = []
    if WORKSPACES_DIR.is_dir():
        for entry in sorted(
            (d for d in WORKSPACES_DIR.iterdir() if d.is_dir()),
            key=lambda p: p.stat().st_mtime,
            reverse=True,
        ):
            imgs = _scan_dir_images(entry)
            if not imgs:
                continue
            proj_file = entry / PROJECT_FILENAME
            calibrated = 0
            active_count = len(imgs)
            updated_ts = entry.stat().st_mtime
            active_imgs = imgs
            if proj_file.is_file():
                updated_ts = max(updated_ts, proj_file.stat().st_mtime)
                try:
                    pdata = json.loads(proj_file.read_text(encoding="utf-8"))
                    excl = set(pdata.get("excludedPaths") or [])
                    active_imgs = [im for im in imgs if im["path"] not in excl]
                    active_count = len(active_imgs)
                    cal_map = pdata.get("calibratedByPath") or {}
                    calibrated = sum(1 for im in active_imgs if cal_map.get(im["path"]))
                except Exception:
                    pass
            cover_path = active_imgs[0]["path"] if active_imgs else imgs[0]["path"]
            results.append({
                "name": entry.name,
                "folder_path": str(entry),
                "cover_path": cover_path,
                "image_count": active_count,
                "calibrated_count": calibrated,
                "updated_at": datetime.fromtimestamp(updated_ts).strftime("%Y-%m-%d %H:%M"),
            })
    return {"projects": results[:15]}


@app.post("/api/browse-folder")
def browse_folder():
    path = _open_windows_folder_dialog()
    return {"path": path}


@app.post("/api/upload-images")
async def upload_images(
    files: list[UploadFile] = File(...),
    folder_path: str = Form(""),
):
    """支持直接拖拽/多选上传图片：若未指定目录则自动在 workspaces 下新建项目文件夹"""
    cleaned = folder_path.strip().strip('"')
    if cleaned and Path(cleaned).is_dir():
        target_dir = Path(cleaned)
    else:
        stamp = datetime.now().strftime("project_%Y%m%d_%H%M%S")
        target_dir = WORKSPACES_DIR / stamp
        target_dir.mkdir(parents=True, exist_ok=True)

    added_paths: list[str] = []
    for f in files:
        if not f.filename:
            continue
        ext = Path(f.filename).suffix.lower()
        if ext not in IMAGE_EXTS:
            continue
        safe_name = Path(f.filename).name
        dest = target_dir / safe_name
        # 避免同名覆盖
        if dest.exists():
            stem = dest.stem
            dest = target_dir / f"{stem}_{uuid.uuid4().hex[:5]}{ext}"
        with open(dest, "wb") as out_f:
            shutil.copyfileobj(f.file, out_f)
        added_paths.append(str(dest))

    if not added_paths:
        raise HTTPException(status_code=400, detail="未检测到有效的图片文件（支持 JPG/PNG/WEBP）")

    items = _scan_dir_images(target_dir)
    project_file = target_dir / PROJECT_FILENAME
    saved_project = None
    if project_file.is_file():
        try:
            saved_project = json.loads(project_file.read_text(encoding="utf-8"))
        except Exception:
            saved_project = None

    return {
        "folder_path": str(target_dir),
        "images": items,
        "added_paths": added_paths,
        "saved_project": saved_project,
    }


@app.post("/api/upload-audio")
async def upload_audio(
    file: UploadFile = File(...),
    folder_path: str = Form(""),
):
    """拖拽或文件选择上传 BGM 音频/参考视频，返回路径与精确时长"""
    if not file.filename:
        raise HTTPException(status_code=400, detail="未选择有效文件")
    ext = Path(file.filename).suffix.lower() or ".mp3"
    safe_stem = Path(file.filename).stem[:40]
    dest = AUDIO_CACHE_DIR / f"{safe_stem}_{uuid.uuid4().hex[:6]}{ext}"
    with open(dest, "wb") as out_f:
        shutil.copyfileobj(file.file, out_f)

    duration = _probe_duration(str(dest))
    return {
        "path": str(dest),
        "filename": Path(file.filename).name,
        "duration": duration,
    }


class ScanRequest(BaseModel):
    folder_path: str


@app.post("/api/scan-folder")
def scan_folder(req: ScanRequest):
    folder = Path(req.folder_path.strip().strip('"'))
    if not folder.exists() or not folder.is_dir():
        raise HTTPException(status_code=400, detail=f"文件夹不存在或无法访问: {folder}")

    items = _scan_dir_images(folder)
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


class OpenFolderRequest(BaseModel):
    path: str


@app.post("/api/open-folder")
def open_folder(req: OpenFolderRequest):
    import ctypes
    p = Path(req.path.strip().strip('"'))
    if not p.exists():
        raise HTTPException(status_code=404, detail="路径不存在")
    norm_p = os.path.normpath(str(p))
    # 使用 Win32 ShellExecuteW(..., SW_SHOWNORMAL=1)，避免后台服务继承 SW_HIDE 导致资源管理器不弹前台
    SW_SHOWNORMAL = 1
    if p.is_file():
        ret = ctypes.windll.shell32.ShellExecuteW(
            None, "open", "explorer.exe", f'/select,"{norm_p}"', None, SW_SHOWNORMAL
        )
        if ret <= 32:
            ctypes.windll.shell32.ShellExecuteW(
                None, "open", os.path.normpath(str(p.parent)), None, None, SW_SHOWNORMAL
            )
    else:
        ctypes.windll.shell32.ShellExecuteW(
            None, "open", norm_p, None, None, SW_SHOWNORMAL
        )
    return {"opened": True}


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


@app.get("/api/render/video/{job_id}")
def get_rendered_video(job_id: str, download: int = Query(0)):
    job = RENDER_JOBS.get(job_id)
    if not job or job.get("status") != "done" or not job.get("result"):
        raise HTTPException(status_code=404, detail="成片尚未就绪")
    out_path = Path(job["result"]["output_path"])
    if not out_path.is_file():
        raise HTTPException(status_code=404, detail="成片文件不存在")
    if download:
        return FileResponse(out_path, media_type="video/mp4", filename=out_path.name)
    return FileResponse(out_path, media_type="video/mp4")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="127.0.0.1", port=8765, reload=False)
