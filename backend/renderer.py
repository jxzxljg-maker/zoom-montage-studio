import math
import os
import subprocess
import tempfile
from typing import Callable, Optional
import numpy as np
from PIL import Image

PAD = 4
MAX_SRC_W = 6400


def compute_even_dimensions(target_width: int, target_ratio: float) -> tuple[int, int]:
    w = max(2, round(target_width / 2) * 2)
    h = max(2, round((w / target_ratio) / 2) * 2)
    return w, h


def crop_cover(img: Image.Image, target_ratio: float) -> Image.Image:
    """将源图按目标比例居中 Cover 裁切，保证无黑边"""
    sw, sh = img.size
    src_ratio = sw / sh
    if abs(src_ratio - target_ratio) < 1e-4:
        return img
    if src_ratio > target_ratio:
        new_w = int(round(sh * target_ratio))
        left = (sw - new_w) // 2
        return img.crop((left, 0, left + new_w, sh))
    else:
        new_h = int(round(sw / target_ratio))
        top = (sh - new_h) // 2
        return img.crop((0, top, sw, top + new_h))


def pad_edge(img: Image.Image, pad: int = PAD) -> Image.Image:
    arr = np.asarray(img)
    padded = np.pad(arr, ((pad, pad), (pad, pad), (0, 0)), mode="edge")
    return Image.fromarray(padded)


def paste_rect(
    canvas: Image.Image,
    src_padded: Image.Image,
    rx: float,
    ry: float,
    rw: float,
    rh: float,
    out_w: int,
    out_h: int,
):
    x0 = rx * out_w
    y0 = ry * out_h
    x1 = (rx + rw) * out_w
    y1 = (ry + rh) * out_h

    ix0 = max(0, int(math.ceil(x0)))
    iy0 = max(0, int(math.ceil(y0)))
    ix1 = min(out_w, int(math.floor(x1)))
    iy1 = min(out_h, int(math.floor(y1)))
    if ix1 <= ix0 or iy1 <= iy0:
        return

    sw = src_padded.size[0] - 2 * PAD
    sh = src_padded.size[1] - 2 * PAD
    pw = x1 - x0
    ph = y1 - y0
    if pw < 1.0 or ph < 1.0:
        return

    sx0 = PAD + max(0.0, (ix0 - x0) / pw * sw)
    sy0 = PAD + max(0.0, (iy0 - y0) / ph * sh)
    sx1 = PAD + min(float(sw), (ix1 - x0) / pw * sw)
    sy1 = PAD + min(float(sh), (iy1 - y0) / ph * sh)

    patch = src_padded.transform(
        (ix1 - ix0, iy1 - iy0),
        Image.Transform.EXTENT,
        (sx0, sy0, sx1, sy1),
        resample=Image.Resampling.BICUBIC,
    )
    canvas.paste(patch, (ix0, iy0))


def clamp_box(box: dict) -> tuple[float, float, float]:
    s = max(0.015, min(0.92, float(box.get("scale", 0.18))))
    max_p = max(0.0, 1.0 - s)
    x = max(0.0, min(max_p, float(box.get("x", 0.72))))
    y = max(0.0, min(max_p, float(box.get("y", 0.14))))
    return x, y, s


def render_single_frame(
    imgs: list[Image.Image],
    boxes: list[tuple[float, float, float]],
    stage_idx: int,
    progress: float,
    out_w: int,
    out_h: int,
    loop: bool = True,
) -> bytes:
    n = len(imgs)
    k = stage_idx % n
    next_k = (k + 1) % n
    xk, yk, rk = boxes[k]

    S = math.pow(rk, progress - 1.0)
    px_ratio = xk / (1.0 - rk)
    py_ratio = yk / (1.0 - rk)

    cur_rx = px_ratio * (1.0 - S)
    cur_ry = py_ratio * (1.0 - S)
    cur_rw = S
    cur_rh = S

    layers = []
    if progress > 1e-6:
        layers.append((next_k, cur_rx, cur_ry, cur_rw, cur_rh))

    idx = k
    rx, ry, rw, rh = cur_rx, cur_ry, cur_rw, cur_rh
    for _ in range(6):
        nx, ny, nr = boxes[idx]
        rx = rx + rw * nx
        ry = ry + rh * ny
        rw = rw * nr
        rh = rh * nr
        if rw * out_w < 1.5:
            break
        layers.append((idx, rx, ry, rw, rh))
        if not loop and idx == 0:
            break
        idx = (idx - 1) % n

    canvas = Image.new("RGB", (out_w, out_h), (0, 0, 0))
    for img_idx, lrx, lry, lrw, lrh in layers:
        paste_rect(canvas, imgs[img_idx], lrx, lry, lrw, lrh, out_w, out_h)
    return canvas.tobytes()


def build_schedule(
    beat_times: list[float],
    end_time: float,
    fps: int,
    hold_frames: int,
    still_beats: int,
    loop: bool,
    image_count: int,
) -> list[tuple[int, float]]:
    beat_frames = [max(0, int(round(t * fps))) for t in beat_times]
    end_frame = max(
        beat_frames[-1] + hold_frames * still_beats,
        int(round(end_time * fps)),
    )
    transitions = image_count if loop else max(0, image_count - 1)
    schedule: list[tuple[int, float]] = []

    for s in range(transitions):
        f_start = beat_frames[s] if s < len(beat_frames) else int(round(s * end_frame / max(1, transitions)))
        f_end = beat_frames[s + 1] if (s + 1) < len(beat_frames) else int(round((s + 1) * end_frame / max(1, transitions)))
        total_f = max(1, f_end - f_start)
        still_f = min(still_beats * hold_frames, total_f)
        zoom_f = max(0, total_f - still_f)

        for _ in range(still_f):
            schedule.append((s % image_count, 0.0))

        if zoom_f > 0:
            n_steps = max(1, math.ceil(zoom_f / hold_frames))
            for z in range(zoom_f):
                step_idx = min(n_steps, (z // hold_frames) + 1)
                p = step_idx / (n_steps + 1)
                schedule.append((s % image_count, p))

    tail_stage = 0 if loop else max(0, image_count - 1)
    tail_frames = max(hold_frames * still_beats, end_frame - len(schedule))
    for _ in range(tail_frames):
        schedule.append((tail_stage, 0.0))

    return schedule


def render_montage_video(
    image_paths: list[str],
    raw_boxes: list[dict],
    output_path: str,
    target_width: int,
    target_ratio: float,
    beat_times: list[float],
    end_time: float,
    fps: int = 30,
    hold_frames: int = 4,
    still_beats: int = 2,
    loop: bool = True,
    audio_path: Optional[str] = None,
    audio_fade_out: float = 0.35,
    on_progress: Optional[Callable[[int, str], None]] = None,
) -> dict:
    if len(image_paths) < 2:
        raise ValueError("至少需要 2 张图片才能渲染无限画中画视频")

    out_w, out_h = compute_even_dimensions(target_width, target_ratio)
    boxes = [clamp_box(b) for b in raw_boxes]

    if on_progress:
        on_progress(5, f"正在加载并按比例裁切 {len(image_paths)} 张高清原图...")

    imgs: list[Image.Image] = []
    for i, fp in enumerate(image_paths):
        im = Image.open(fp).convert("RGB")
        im = crop_cover(im, out_w / out_h)
        if im.width > MAX_SRC_W:
            new_h = int(round(MAX_SRC_W * out_h / out_w))
            im = im.resize((MAX_SRC_W, new_h), Image.Resampling.LANCZOS)
        imgs.append(pad_edge(im))
        if on_progress:
            pct = 5 + int(20 * (i + 1) / len(image_paths))
            on_progress(pct, f"已加载原图 {i + 1}/{len(image_paths)}")

    schedule = build_schedule(
        beat_times=beat_times,
        end_time=end_time,
        fps=fps,
        hold_frames=hold_frames,
        still_beats=still_beats,
        loop=loop,
        image_count=len(imgs),
    )
    total_frames = len(schedule)
    duration_sec = total_frames / fps

    os.makedirs(os.path.dirname(os.path.abspath(output_path)), exist_ok=True)

    cmd = [
        "ffmpeg", "-y",
        "-f", "rawvideo",
        "-pix_fmt", "rgb24",
        "-s", f"{out_w}x{out_h}",
        "-r", str(fps),
        "-i", "-",
    ]
    has_audio = bool(audio_path and os.path.isfile(audio_path))
    if has_audio:
        cmd += ["-ss", "0", "-t", f"{duration_sec:.3f}", "-i", audio_path]

    cmd += ["-map", "0:v:0"]
    if has_audio:
        cmd += ["-map", "1:a:0"]
        if audio_fade_out > 0 and duration_sec > audio_fade_out:
            cmd += ["-af", f"afade=t=out:st={duration_sec - audio_fade_out:.3f}:d={audio_fade_out:.3f}"]

    cmd += [
        "-c:v", "libx264",
        "-pix_fmt", "yuv420p",
        "-crf", "15",
        "-preset", "medium",
    ]
    if has_audio:
        cmd += ["-c:a", "aac", "-b:a", "192k"]
    cmd += ["-movflags", "+faststart", output_path]

    err_log = os.path.join(tempfile.gettempdir(), "zoom_montage_ffmpeg.log")
    with open(err_log, "wb") as err_f:
        proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stderr=err_f)
        last_key = None
        last_bytes = None
        for idx, (s, p) in enumerate(schedule):
            key = (s, round(p, 6))
            if key != last_key:
                last_bytes = render_single_frame(imgs, boxes, s, p, out_w, out_h, loop=loop)
                last_key = key
            assert proc.stdin is not None
            proc.stdin.write(last_bytes)
            if on_progress and (idx % 12 == 0 or idx == total_frames - 1):
                pct = 25 + int(70 * (idx + 1) / total_frames)
                on_progress(pct, f"正在编码渲染帧 {idx + 1}/{total_frames}...")

        assert proc.stdin is not None
        proc.stdin.close()
        ret = proc.wait()

    if ret != 0:
        with open(err_log, "r", encoding="utf-8", errors="ignore") as f:
            raise RuntimeError(f"FFmpeg 编码失败: {f.read()[-800:]}")

    if on_progress:
        on_progress(100, "渲染完成！")

    return {
        "output_path": output_path,
        "width": out_w,
        "height": out_h,
        "fps": fps,
        "frames": total_frames,
        "duration": round(duration_sec, 3),
        "size_bytes": os.path.getsize(output_path),
    }
