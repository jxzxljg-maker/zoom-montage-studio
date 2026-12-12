import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  buildStepFrameSchedule,
  computeCoverCrop,
  computeNestedLayers,
  type PipBox,
} from "@zoom-montage/core";
import { Pause, Play, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { audioStreamUrl, thumbUrl, type ScannedImage } from "../api";

interface PreviewPlayerProps {
  images: ScannedImage[];
  boxes: PipBox[];
  targetRatio: number;
  beatTimes: number[];
  endTime: number;
  holdFrames: number;
  stillBeats: number;
  loop: boolean;
  audioPath: string;
}

const PREVIEW_FPS = 30;

export const PreviewPlayer: React.FC<PreviewPlayerProps> = ({
  images,
  boxes,
  targetRatio,
  beatTimes,
  endTime,
  holdFrames,
  stillBeats,
  loop,
  audioPath,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const loadedImgsRef = useRef<HTMLImageElement[]>([]);
  const [loadedCount, setLoadedCount] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [frameIdx, setFrameIdx] = useState(0);

  const schedule = useMemo(
    () =>
      buildStepFrameSchedule({
        beatTimesSec: beatTimes,
        endTimeSec: endTime,
        fps: PREVIEW_FPS,
        holdFrames,
        stillBeats,
        loop,
        imageCount: images.length,
      }),
    [beatTimes, endTime, holdFrames, stillBeats, loop, images.length]
  );

  // 预加载缩略图供 30fps 实时 Canvas 渲染
  useEffect(() => {
    let cancelled = false;
    setLoadedCount(0);
    const arr: HTMLImageElement[] = new Array(images.length);
    let done = 0;

    images.forEach((img, i) => {
      const el = new Image();
      el.crossOrigin = "anonymous";
      el.onload = () => {
        if (cancelled) return;
        arr[i] = el;
        done += 1;
        setLoadedCount(done);
        if (done === images.length) {
          loadedImgsRef.current = arr;
        }
      };
      el.src = thumbUrl(img.path, 1280);
    });

    return () => {
      cancelled = true;
    };
  }, [images]);

  // 绘制单帧
  const drawFrame = (idx: number) => {
    const canvas = canvasRef.current;
    const imgs = loadedImgsRef.current;
    if (!canvas || imgs.length !== images.length || schedule.length === 0) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const item = schedule[Math.max(0, Math.min(schedule.length - 1, idx))];
    const layers = computeNestedLayers(images.length, boxes, item.stageIndex, item.progress, {
      loop,
      maxDepth: 5,
    });

    const cw = canvas.width;
    const ch = canvas.height;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, cw, ch);

    for (const layer of layers) {
      const im = imgs[layer.imageIndex];
      if (!im) continue;
      const crop = computeCoverCrop(im.naturalWidth, im.naturalHeight, targetRatio);
      ctx.drawImage(
        im,
        crop.sx,
        crop.sy,
        crop.sw,
        crop.sh,
        layer.x * cw,
        layer.y * ch,
        layer.w * cw,
        layer.h * ch
      );
    }
  };

  useEffect(() => {
    if (loadedCount === images.length && images.length > 0) {
      drawFrame(frameIdx);
    }
  }, [frameIdx, loadedCount, schedule, boxes, targetRatio, loop]);

  // 播放循环（严格保持画面与音频同步，闭环时音画一起无限循环，停止时音频立刻停）
  useEffect(() => {
    const audioEl = audioRef.current;
    if (!isPlaying || schedule.length === 0) {
      if (audioEl) audioEl.pause();
      return;
    }

    let loopStartWall = performance.now() - (frameIdx / PREVIEW_FPS) * 1000;
    if (audioEl && audioPath) {
      audioEl.currentTime = frameIdx / PREVIEW_FPS;
      audioEl.muted = muted;
      audioEl.play().catch(() => {});
    }

    let rafId = 0;
    const tick = (now: number) => {
      const elapsedSec = (now - loopStartWall) / 1000;
      const nextF = Math.floor(elapsedSec * PREVIEW_FPS);
      if (nextF >= schedule.length) {
        if (loop) {
          // 无缝重启下一轮：重置计时起点与音频进度，保持 RAF 持续运行
          loopStartWall = now;
          setFrameIdx(0);
          if (audioEl && audioPath) {
            audioEl.currentTime = 0;
            audioEl.muted = muted;
            audioEl.play().catch(() => {});
          }
          rafId = requestAnimationFrame(tick);
          return;
        } else {
          // 非闭环：画面停在最后一帧，音频立即停止
          setFrameIdx(schedule.length - 1);
          setIsPlaying(false);
          if (audioEl) {
            audioEl.pause();
            audioEl.currentTime = 0;
          }
          return;
        }
      }
      setFrameIdx(nextF);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      if (audioEl) audioEl.pause();
    };
  }, [isPlaying, schedule.length, loop, audioPath]);

  // 静音开关独立同步，不打断播放
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.muted = muted;
    }
  }, [muted]);

  const canvasW = 1080;
  const canvasH = Math.max(240, Math.round(canvasW / targetRatio));
  const totalSec = schedule.length / PREVIEW_FPS;
  const curSec = frameIdx / PREVIEW_FPS;

  return (
    <div className="stage-center">
      <div className="stage-viewport">
        {loadedCount < images.length ? (
          <div className="empty-state">
            <div className="tabular" style={{ fontSize: 13 }}>
              预加载画面 {loadedCount} / {images.length}
            </div>
          </div>
        ) : (
          <canvas
            ref={canvasRef}
            width={canvasW}
            height={canvasH}
            style={{
              maxWidth: "100%",
              maxHeight: "100%",
              borderRadius: 4,
              boxShadow: "0 24px 64px rgba(0,0,0,0.78), 0 0 0 1px rgba(255,255,255,0.08)",
            }}
          />
        )}
        {audioPath && <audio ref={audioRef} src={audioStreamUrl(audioPath)} preload="auto" />}
      </div>

      <div className="stage-toolbar">
        <button
          className="primary"
          disabled={loadedCount < images.length}
          onClick={() => setIsPlaying((v) => !v)}
          style={{ minWidth: 78, justifyContent: "center" }}
        >
          {isPlaying ? <Pause size={13} strokeWidth={2} /> : <Play size={13} strokeWidth={2} />}
          {isPlaying ? "暂停" : "播放"}
        </button>

        <button
          className="ghost icon-btn"
          onClick={() => {
            setIsPlaying(false);
            setFrameIdx(0);
          }}
          title="从头播放"
        >
          <RotateCcw size={13} strokeWidth={1.75} />
        </button>

        <input
          type="range"
          min={0}
          max={Math.max(0, schedule.length - 1)}
          value={frameIdx}
          onChange={(e) => {
            setIsPlaying(false);
            setFrameIdx(Number(e.target.value));
          }}
          style={{ flex: 1 }}
        />

        <span
          className="tabular"
          style={{ fontSize: 11, color: "var(--text-secondary)", minWidth: 88, textAlign: "right" }}
        >
          {curSec.toFixed(2)}s / {totalSec.toFixed(2)}s
        </span>

        {audioPath && (
          <button
            className="ghost icon-btn"
            onClick={() => setMuted((m) => !m)}
            title={muted ? "取消静音" : "静音"}
          >
            {muted ? <VolumeX size={14} strokeWidth={1.75} /> : <Volume2 size={14} strokeWidth={1.75} />}
          </button>
        )}
      </div>
    </div>
  );
};
