import React, { useEffect, useRef, useState } from "react";
import { clampPipBox, type PipBox } from "@zoom-montage/core";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Grid,
  Maximize2,
  Minimize2,
  Redo2,
  RotateCcw,
  Undo2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { thumbUrl, type ScannedImage } from "../api";

interface CalibrationCanvasProps {
  bgImage: ScannedImage;
  fgImage: ScannedImage;
  bgIndex: number;
  fgIndex: number;
  targetRatio: number;
  box: PipBox;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  /** 拖动/连续微调实时更新（不刷爆历史栈） */
  onChangeBoxLive: (next: PipBox) => void;
  /** 拖动结束或一次性动作提交历史快照 */
  onCommitBox: (next: PipBox) => void;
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
    }
  | {
      type: "pan";
      startClientX: number;
      startClientY: number;
      startPanX: number;
      startPanY: number;
    };

export const CalibrationCanvas: React.FC<CalibrationCanvasProps> = ({
  bgImage,
  fgImage,
  bgIndex,
  fgIndex,
  targetRatio,
  box,
  isFullscreen,
  onToggleFullscreen,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onChangeBoxLive,
  onCommitBox,
  onConfirmNext,
  onPrev,
}) => {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [frameSize, setFrameSize] = useState({ width: 800, height: 370 });
  const [opacity, setOpacity] = useState(1.0);
  const [showGrid, setShowGrid] = useState(false);

  // V2：点击大图空白处隐藏小图边框，再次点击小图恢复
  const [pipSelected, setPipSelected] = useState(true);

  // V2：画布视口放大 (1x ~ 6x) 与平移（空格+拖拽 / 放大后拖空白处）
  const [viewZoom, setViewZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [spacePressed, setSpacePressed] = useState(false);

  const dragRef = useRef<DragMode | null>(null);
  const lastLiveBoxRef = useRef<PipBox>(box);

  // 切换图片时恢复默认选中与 100% 视口
  useEffect(() => {
    setPipSelected(true);
    setViewZoom(1);
    setPan({ x: 0, y: 0 });
  }, [bgImage.path, fgImage.path]);

  useEffect(() => {
    lastLiveBoxRef.current = box;
  }, [box]);

  // 监听视口尺寸，计算基准大图尺寸
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const recalc = () => {
      const pad = isFullscreen ? 24 : 40;
      const availW = Math.max(260, el.clientWidth - pad);
      const availH = Math.max(180, el.clientHeight - pad);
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
  }, [targetRatio, isFullscreen]);

  // 空格键进入画布抓手平移模式
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;

      if (e.code === "Space") {
        e.preventDefault();
        setSpacePressed(true);
        return;
      }

      if (e.key === "Escape") {
        if (isFullscreen) {
          onToggleFullscreen();
        } else {
          setPipSelected(false);
        }
        return;
      }

      // 撤销/重做快捷键由全局 App 处理，这里只处理小图微调
      if (e.ctrlKey || e.metaKey) return;

      const step = e.shiftKey ? 0.008 : 0.001;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        setPipSelected(true);
        onCommitBox(clampPipBox({ ...box, x: box.x - step }));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setPipSelected(true);
        onCommitBox(clampPipBox({ ...box, x: box.x + step }));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setPipSelected(true);
        onCommitBox(clampPipBox({ ...box, y: box.y - step }));
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setPipSelected(true);
        onCommitBox(clampPipBox({ ...box, y: box.y + step }));
      } else if (e.key === "=" || e.key === "+") {
        e.preventDefault();
        scalePipAroundCenter(box, box.scale + 0.01, true);
      } else if (e.key === "-") {
        e.preventDefault();
        scalePipAroundCenter(box, box.scale - 0.01, true);
      } else if (e.key === "Enter") {
        e.preventDefault();
        onConfirmNext();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") setSpacePressed(false);
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [box, isFullscreen, onCommitBox, onConfirmNext, onToggleFullscreen]);

  const scalePipAroundCenter = (cur: PipBox, nextScaleRaw: number, commit: boolean) => {
    const nextScale = Math.max(0.015, Math.min(0.92, nextScaleRaw));
    const cx = cur.x + cur.scale / 2;
    const cy = cur.y + cur.scale / 2;
    const next = clampPipBox({
      x: cx - nextScale / 2,
      y: cy - nextScale / 2,
      scale: nextScale,
    });
    if (commit) onCommitBox(next);
    else onChangeBoxLive(next);
  };

  const setZoomSafe = (nextZoom: number) => {
    const z = Math.max(1, Math.min(6, Number(nextZoom.toFixed(2))));
    setViewZoom(z);
    if (z <= 1.01) setPan({ x: 0, y: 0 });
  };

  const handleViewportPointerDown = (e: React.PointerEvent) => {
    // 空格键抓手 或 中键拖拽，平移画布
    if (spacePressed || e.button === 1) {
      e.preventDefault();
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      dragRef.current = {
        type: "pan",
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
      };
      return;
    }

    // 点击大图空白处：隐藏小图边框，若已放大则同时支持拖拽大图平移
    setPipSelected(false);
    if (viewZoom > 1.01) {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      dragRef.current = {
        type: "pan",
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
      };
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag || frameSize.width <= 0) return;

    if (drag.type === "pan") {
      setPan({
        x: drag.startPanX + (e.clientX - drag.startClientX),
        y: drag.startPanY + (e.clientY - drag.startClientY),
      });
      return;
    }

    // 注意：放大 viewZoom 倍后，屏幕移动距离需除以 (frameSize * viewZoom) 才是归一化比例！
    const effW = frameSize.width * viewZoom;
    const effH = frameSize.height * viewZoom;
    const dxNorm = (e.clientX - drag.startClientX) / effW;
    const dyNorm = (e.clientY - drag.startClientY) / effH;

    let next: PipBox = drag.startBox;
    if (drag.type === "move") {
      next = clampPipBox({
        ...drag.startBox,
        x: drag.startBox.x + dxNorm,
        y: drag.startBox.y + dyNorm,
      });
    } else {
      const sb = drag.startBox;
      let nextScale = sb.scale;
      if (drag.corner === "se") {
        nextScale = sb.scale + (Math.abs(dxNorm) > Math.abs(dyNorm) ? dxNorm : dyNorm);
        next = clampPipBox({ x: sb.x, y: sb.y, scale: nextScale });
      } else if (drag.corner === "nw") {
        const delta = Math.abs(dxNorm) > Math.abs(dyNorm) ? -dxNorm : -dyNorm;
        nextScale = Math.max(0.015, Math.min(0.92, sb.scale + delta));
        next = clampPipBox({
          x: sb.x + sb.scale - nextScale,
          y: sb.y + sb.scale - nextScale,
          scale: nextScale,
        });
      } else if (drag.corner === "ne") {
        const delta = Math.abs(dxNorm) > Math.abs(dyNorm) ? dxNorm : -dyNorm;
        nextScale = Math.max(0.015, Math.min(0.92, sb.scale + delta));
        next = clampPipBox({
          x: sb.x,
          y: sb.y + sb.scale - nextScale,
          scale: nextScale,
        });
      } else if (drag.corner === "sw") {
        const delta = Math.abs(dxNorm) > Math.abs(dyNorm) ? -dxNorm : dyNorm;
        nextScale = Math.max(0.015, Math.min(0.92, sb.scale + delta));
        next = clampPipBox({
          x: sb.x + sb.scale - nextScale,
          y: sb.y,
          scale: nextScale,
        });
      }
    }

    lastLiveBoxRef.current = next;
    onChangeBoxLive(next);
  };

  const handlePointerUp = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (drag && (drag.type === "move" || drag.type === "resize")) {
      // 仅当实际发生变化时推入撤销历史
      const cur = lastLiveBoxRef.current;
      const sb = drag.startBox;
      if (
        Math.abs(cur.x - sb.x) > 1e-5 ||
        Math.abs(cur.y - sb.y) > 1e-5 ||
        Math.abs(cur.scale - sb.scale) > 1e-5
      ) {
        onCommitBox(cur);
      }
    }
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      // Ctrl + 滚轮：放大/缩小整个大图画布视角
      const factor = e.deltaY < 0 ? 1.18 : 0.85;
      setZoomSafe(viewZoom * factor);
    } else if (pipSelected) {
      // 普通滚轮（小图选中时）：缩放小图大小
      const factor = e.deltaY < 0 ? 1.04 : 0.96;
      scalePipAroundCenter(box, box.scale * factor, true);
    } else {
      // 小图未选中时滚轮直接放大/缩小大图视角
      const factor = e.deltaY < 0 ? 1.15 : 0.87;
      setZoomSafe(viewZoom * factor);
    }
  };

  const startMove = (e: React.PointerEvent) => {
    if (spacePressed || e.button === 1) return;
    e.stopPropagation();
    setPipSelected(true);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      type: "move",
      startClientX: e.clientX,
      startClientY: e.clientY,
      startBox: box,
    };
  };

  const startResize = (corner: "nw" | "ne" | "sw" | "se") => (e: React.PointerEvent) => {
    if (spacePressed || e.button === 1) return;
    e.stopPropagation();
    setPipSelected(true);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      type: "resize",
      corner,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startBox: box,
    };
  };

  // 小图渲染像素宽，用于自动把极小小图的手柄调纤细，避免遮挡画面
  const pipScreenW = frameSize.width * box.scale * viewZoom;
  const isTinyPip = pipScreenW < 56;
  const handleScale = 1 / viewZoom;

  return (
    <div className="stage-center">
      <div
        className="stage-viewport"
        ref={viewportRef}
        style={{ cursor: spacePressed ? "grab" : viewZoom > 1 ? "move" : "default" }}
        onPointerDown={handleViewportPointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onWheel={handleWheel}
      >
        <div
          className="cal-frame"
          style={{
            width: frameSize.width,
            height: frameSize.height,
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${viewZoom})`,
            transformOrigin: "center center",
          }}
        >
          <img
            className="cal-bg-img"
            src={thumbUrl(bgImage.path, viewZoom > 1.5 ? 2560 : 1600)}
            alt={bgImage.name}
            draggable={false}
          />
          {showGrid && <div className="cal-grid-overlay" />}

          <div
            className={`cal-pip-box ${pipSelected ? "selected" : "unselected"} ${
              isTinyPip ? "tiny" : ""
            }`}
            style={{
              left: `${box.x * 100}%`,
              top: `${box.y * 100}%`,
              width: `${box.scale * 100}%`,
              height: `${box.scale * 100}%`,
              boxShadow: pipSelected
                ? `0 0 0 ${1.5 / viewZoom}px var(--accent)`
                : "none",
            }}
            onPointerDown={startMove}
          >
            {pipSelected && (
              <div
                className="cal-pip-badge tabular"
                style={{
                  transform: `scale(${handleScale})`,
                  transformOrigin: "left bottom",
                  top: `${-24 * handleScale}px`,
                }}
              >
                #{String(fgIndex + 1).padStart(2, "0")} → #{String(bgIndex + 1).padStart(2, "0")} ·{" "}
                {(box.scale * 100).toFixed(1)}%
              </div>
            )}

            <img
              src={thumbUrl(fgImage.path, 1280)}
              alt={fgImage.name}
              style={{ opacity }}
              draggable={false}
            />

            {pipSelected && (
              <>
                <div
                  className="cal-handle nw"
                  style={{ transform: `scale(${handleScale})` }}
                  onPointerDown={startResize("nw")}
                />
                <div
                  className="cal-handle ne"
                  style={{ transform: `scale(${handleScale})` }}
                  onPointerDown={startResize("ne")}
                />
                <div
                  className="cal-handle sw"
                  style={{ transform: `scale(${handleScale})` }}
                  onPointerDown={startResize("sw")}
                />
                <div
                  className="cal-handle se"
                  style={{ transform: `scale(${handleScale})` }}
                  onPointerDown={startResize("se")}
                />
              </>
            )}
          </div>
        </div>
      </div>

      <div className="stage-toolbar">
        <button className="ghost" onClick={onPrev} title="上一张">
          <ChevronLeft size={14} strokeWidth={1.8} /> 上一张
        </button>

        <div className="toolbar-sep" />

        <div className="toolbar-group">
          <button
            className="ghost icon-btn"
            disabled={!canUndo}
            onClick={onUndo}
            title="撤销 (Ctrl+Z)"
          >
            <Undo2 size={14} strokeWidth={1.75} />
          </button>
          <button
            className="ghost icon-btn"
            disabled={!canRedo}
            onClick={onRedo}
            title="重做 (Ctrl+Shift+Z)"
          >
            <Redo2 size={14} strokeWidth={1.75} />
          </button>
        </div>

        <div className="toolbar-sep" />

        <div className="toolbar-group">
          <button
            className="ghost icon-btn"
            onClick={() => setZoomSafe(viewZoom / 1.25)}
            disabled={viewZoom <= 1}
            title="缩小画布"
          >
            <ZoomOut size={14} strokeWidth={1.75} />
          </button>
          <button
            className="ghost tabular"
            onClick={() => setZoomSafe(1)}
            style={{ minWidth: 46, justifyContent: "center", fontSize: 11 }}
            title="重置 100%（Ctrl+滚轮缩放画布，空格拖拽平移）"
          >
            {Math.round(viewZoom * 100)}%
          </button>
          <button
            className="ghost icon-btn"
            onClick={() => setZoomSafe(viewZoom * 1.25)}
            disabled={viewZoom >= 6}
            title="放大画布"
          >
            <ZoomIn size={14} strokeWidth={1.75} />
          </button>
          <button
            className={`ghost icon-btn ${isFullscreen ? "active" : ""}`}
            onClick={onToggleFullscreen}
            title={isFullscreen ? "退出全屏 (Esc)" : "全屏标定"}
          >
            {isFullscreen ? (
              <Minimize2 size={14} strokeWidth={1.75} />
            ) : (
              <Maximize2 size={14} strokeWidth={1.75} />
            )}
          </button>
        </div>

        <div className="toolbar-sep" />

        <div className="toolbar-group" style={{ gap: 6 }}>
          <span className="toolbar-opacity-label" style={{ color: "var(--muted)", fontSize: 11 }}>
            不透明度
          </span>
          <input
            type="range"
            min={0.25}
            max={1}
            step={0.05}
            value={opacity}
            onChange={(e) => setOpacity(Number(e.target.value))}
            style={{ width: 72 }}
          />
          <span className="tabular" style={{ fontSize: 11, color: "var(--text-secondary)", width: 32 }}>
            {Math.round(opacity * 100)}%
          </span>
        </div>

        <div className="toolbar-sep" />

        <div className="toolbar-group">
          <button
            className={`ghost ${showGrid ? "active" : ""}`}
            onClick={() => setShowGrid((v) => !v)}
            title="三分构图参考线"
          >
            <Grid size={13} strokeWidth={1.75} /> 三分线
          </button>
          <button
            className="ghost"
            onClick={() => {
              setPipSelected(true);
              onCommitBox(
                clampPipBox({
                  x: (1 - box.scale) / 2,
                  y: (1 - box.scale) / 2,
                  scale: box.scale,
                })
              );
            }}
            title="小图居中"
          >
            <Crosshair size={13} strokeWidth={1.75} /> 居中
          </button>
          <button
            className="ghost"
            onClick={() => {
              setPipSelected(true);
              onCommitBox({ x: 0.72, y: 0.14, scale: 0.18 });
            }}
            title="重置位置"
          >
            <RotateCcw size={13} strokeWidth={1.75} /> 重置
          </button>
        </div>

        <div className="spacer" />

        <button className="primary" onClick={onConfirmNext} title="确认并标定下一张 (Enter)">
          <Check size={13} strokeWidth={2.2} /> 下一张 <ChevronRight size={13} strokeWidth={2} />
        </button>
      </div>
    </div>
  );
};
