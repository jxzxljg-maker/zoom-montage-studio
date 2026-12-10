import React, { useEffect, useRef, useState } from "react";
import { clampPipBox, type PipBox } from "@zoom-montage/core";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Grid,
  RotateCcw,
} from "lucide-react";
import { thumbUrl, type ScannedImage } from "../api";

interface CalibrationCanvasProps {
  bgImage: ScannedImage;
  fgImage: ScannedImage;
  bgIndex: number;
  fgIndex: number;
  targetRatio: number;
  box: PipBox;
  onChangeBox: (next: PipBox) => void;
  onConfirmNext: () => void;
  onPrev: () => void;
}

type DragMode =
  | { type: "move"; startClientX: number; startClientY: number; startBox: PipBox }
  | {
      type: "resize";
      corner: "nw" | "ne" | "sw" | "se";
      startClientX: number;
      startClientY: number;
      startBox: PipBox;
    };

export const CalibrationCanvas: React.FC<CalibrationCanvasProps> = ({
  bgImage,
  fgImage,
  bgIndex,
  fgIndex,
  targetRatio,
  box,
  onChangeBox,
  onConfirmNext,
  onPrev,
}) => {
  const viewportRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const [frameSize, setFrameSize] = useState({ width: 800, height: 370 });
  const [opacity, setOpacity] = useState(0.92);
  const [showGrid, setShowGrid] = useState(false);
  const dragRef = useRef<DragMode | null>(null);

  // 根据视口与目标画幅比例动态计算最大居中展示尺寸
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const recalc = () => {
      const availW = Math.max(240, el.clientWidth - 44);
      const availH = Math.max(180, el.clientHeight - 44);
      let w = availW;
      let h = w / targetRatio;
      if (h > availH) {
        h = availH;
        w = h * targetRatio;
      }
      setFrameSize({ width: Math.floor(w), height: Math.floor(h) });
    };

    recalc();
    const ro = new ResizeObserver(recalc);
    ro.observe(el);
    return () => ro.disconnect();
  }, [targetRatio]);

  // 键盘微调：方向键 1px 级微调，Shift+方向键快调，+/- 缩放，Enter 确认下一张
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;

      const step = e.shiftKey ? 0.008 : 0.0012;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        onChangeBox(clampPipBox({ ...box, x: box.x - step }));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        onChangeBox(clampPipBox({ ...box, x: box.x + step }));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        onChangeBox(clampPipBox({ ...box, y: box.y - step }));
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        onChangeBox(clampPipBox({ ...box, y: box.y + step }));
      } else if (e.key === "=" || e.key === "+") {
        e.preventDefault();
        scaleAroundCenter(box, box.scale + 0.01);
      } else if (e.key === "-") {
        e.preventDefault();
        scaleAroundCenter(box, box.scale - 0.01);
      } else if (e.key === "Enter") {
        e.preventDefault();
        onConfirmNext();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [box, onChangeBox, onConfirmNext]);

  const scaleAroundCenter = (cur: PipBox, nextScaleRaw: number) => {
    const nextScale = Math.max(0.015, Math.min(0.92, nextScaleRaw));
    const cx = cur.x + cur.scale / 2;
    const cy = cur.y + cur.scale / 2;
    onChangeBox(
      clampPipBox({
        x: cx - nextScale / 2,
        y: cy - nextScale / 2,
        scale: nextScale,
      })
    );
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag || frameSize.width <= 0) return;

    const dxNorm = (e.clientX - drag.startClientX) / frameSize.width;
    const dyNorm = (e.clientY - drag.startClientY) / frameSize.height;

    if (drag.type === "move") {
      onChangeBox(
        clampPipBox({
          ...drag.startBox,
          x: drag.startBox.x + dxNorm,
          y: drag.startBox.y + dyNorm,
        })
      );
      return;
    }

    // 四角等比缩放：锚定对角，按拖拽最大分量确定新 scale
    const sb = drag.startBox;
    let nextScale = sb.scale;
    if (drag.corner === "se") {
      nextScale = sb.scale + (Math.abs(dxNorm) > Math.abs(dyNorm) ? dxNorm : dyNorm);
      onChangeBox(clampPipBox({ x: sb.x, y: sb.y, scale: nextScale }));
    } else if (drag.corner === "nw") {
      const delta = Math.abs(dxNorm) > Math.abs(dyNorm) ? -dxNorm : -dyNorm;
      nextScale = Math.max(0.015, Math.min(0.92, sb.scale + delta));
      const right = sb.x + sb.scale;
      const bottom = sb.y + sb.scale;
      onChangeBox(
        clampPipBox({
          x: right - nextScale,
          y: bottom - nextScale,
          scale: nextScale,
        })
      );
    } else if (drag.corner === "ne") {
      const delta = Math.abs(dxNorm) > Math.abs(dyNorm) ? dxNorm : -dyNorm;
      nextScale = Math.max(0.015, Math.min(0.92, sb.scale + delta));
      const bottom = sb.y + sb.scale;
      onChangeBox(
        clampPipBox({
          x: sb.x,
          y: bottom - nextScale,
          scale: nextScale,
        })
      );
    } else if (drag.corner === "sw") {
      const delta = Math.abs(dxNorm) > Math.abs(dyNorm) ? -dxNorm : dyNorm;
      nextScale = Math.max(0.015, Math.min(0.92, sb.scale + delta));
      const right = sb.x + sb.scale;
      onChangeBox(
        clampPipBox({
          x: right - nextScale,
          y: sb.y,
          scale: nextScale,
        })
      );
    }
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.04 : 0.96;
    scaleAroundCenter(box, box.scale * factor);
  };

  const startMove = (e: React.PointerEvent) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      type: "move",
      startClientX: e.clientX,
      startClientY: e.clientY,
      startBox: box,
    };
  };

  const startResize = (corner: "nw" | "ne" | "sw" | "se") => (e: React.PointerEvent) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      type: "resize",
      corner,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startBox: box,
    };
  };

  return (
    <div className="stage-center">
      <div
        className="stage-viewport"
        ref={viewportRef}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onWheel={handleWheel}
      >
        <div
          ref={frameRef}
          className="cal-frame"
          style={{ width: frameSize.width, height: frameSize.height }}
        >
          <img
            className="cal-bg-img"
            src={thumbUrl(bgImage.path, 1600)}
            alt={bgImage.name}
            draggable={false}
          />
          {showGrid && <div className="cal-grid-overlay" />}

          <div
            className="cal-pip-box"
            style={{
              left: `${box.x * 100}%`,
              top: `${box.y * 100}%`,
              width: `${box.scale * 100}%`,
              height: `${box.scale * 100}%`,
            }}
            onPointerDown={startMove}
          >
            <div className="cal-pip-badge">
              #{String(fgIndex + 1).padStart(2, "0")} 嵌在 #{String(bgIndex + 1).padStart(2, "0")} ·{" "}
              {(box.scale * 100).toFixed(1)}%
            </div>
            <img
              src={thumbUrl(fgImage.path, 960)}
              alt={fgImage.name}
              style={{ opacity }}
              draggable={false}
            />
            <div className="cal-handle nw" onPointerDown={startResize("nw")} />
            <div className="cal-handle ne" onPointerDown={startResize("ne")} />
            <div className="cal-handle sw" onPointerDown={startResize("sw")} />
            <div className="cal-handle se" onPointerDown={startResize("se")} />
          </div>
        </div>
      </div>

      <div className="stage-toolbar">
        <button onClick={onPrev}>
          <ChevronLeft size={14} /> 上一张
        </button>

        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ color: "var(--muted)", fontSize: 12 }}>小图透明度</span>
          <input
            type="range"
            min={0.25}
            max={1}
            step={0.05}
            value={opacity}
            onChange={(e) => setOpacity(Number(e.target.value))}
            style={{ width: 90 }}
          />
          <span style={{ fontSize: 11, width: 32 }}>{Math.round(opacity * 100)}%</span>
        </div>

        <button onClick={() => setShowGrid((v) => !v)}>
          <Grid size={13} /> {showGrid ? "隐藏网格" : "三分线"}
        </button>

        <button
          onClick={() =>
            onChangeBox(
              clampPipBox({
                x: (1 - box.scale) / 2,
                y: (1 - box.scale) / 2,
                scale: box.scale,
              })
            )
          }
        >
          <Crosshair size={13} /> 居中
        </button>

        <button onClick={() => onChangeBox({ x: 0.72, y: 0.14, scale: 0.18 })}>
          <RotateCcw size={13} /> 重置
        </button>

        <span className="hint-text" style={{ marginLeft: 4 }}>
          滚轮缩放 · 方向键1px微调 · Enter下一张
        </span>

        <div className="spacer" />

        <button className="primary" onClick={onConfirmNext}>
          <Check size={14} /> 确定并下一张 <ChevronRight size={14} />
        </button>
      </div>
    </div>
  );
};
