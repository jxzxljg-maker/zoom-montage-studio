import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ASPECT_RATIO_PRESETS,
  clampPipBox,
  computeEvenDimensions,
  type PipBox,
} from "@zoom-montage/core";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Circle,
  Film,
  FolderOpen,
  Music,
  Play,
  RefreshCw,
  Save,
  Sliders,
  Trash2,
} from "lucide-react";
import {
  browseAudio,
  browseFolder,
  getRenderStatus,
  saveProject,
  scanFolder,
  startRender,
  thumbUrl,
  type ProjectData,
  type RenderStatusResponse,
  type ScannedImage,
} from "./api";
import { CalibrationCanvas } from "./components/CalibrationCanvas";
import { PreviewPlayer } from "./components/PreviewPlayer";

const DEFAULT_BOX: PipBox = { x: 0.72, y: 0.14, scale: 0.18 };

export default function App() {
  const [folderInput, setFolderInput] = useState("");
  const [folderPath, setFolderPath] = useState("");
  const [images, setImages] = useState<ScannedImage[]>([]);
  const [loadingFolder, setLoadingFolder] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  // 标定状态：boxesByPath[fgImage.path] 表示 fgImage 嵌在下一张底图中的位置
  const [boxesByPath, setBoxesByPath] = useState<Record<string, PipBox>>({});
  const [calibratedByPath, setCalibratedByPath] = useState<Record<string, boolean>>({});
  // 当前正在编辑的过渡索引 k（表示把 images[k] 摆进 images[(k+1)%n] 中）
  const [activeTransitionIdx, setActiveTransitionIdx] = useState(0);
  const [mode, setMode] = useState<"calibrate" | "preview">("calibrate");

  // 画幅比例设置
  const [aspectPresetId, setAspectPresetId] = useState("19.5:9");
  const [customRatioW, setCustomRatioW] = useState(19.5);
  const [customRatioH, setCustomRatioH] = useState(9);

  // 节奏与 BGM 设置
  const [loop, setLoop] = useState(true);
  const [holdFrames, setHoldFrames] = useState(4); // 默认一拍四 7.5fps
  const [stillBeats, setStillBeats] = useState(2);
  const [timingMode, setTimingMode] = useState<"uniform" | "bgm_fit" | "custom">("uniform");
  const [uniformSecPerShot, setUniformSecPerShot] = useState(0.95);
  const [customBeats, setCustomBeats] = useState<number[]>([]);
  const [customEndTime, setCustomEndTime] = useState(13.43);
  const [audioPath, setAudioPath] = useState("");
  const [audioDuration, setAudioDuration] = useState(0);

  // 渲染导出设置
  const [outputWidth, setOutputWidth] = useState(2560);
  const [outputFilename, setOutputFilename] = useState("zoom_montage_2k.mp4");
  const [renderJob, setRenderJob] = useState<RenderStatusResponse | null>(null);
  const [saveToast, setSaveToast] = useState("");

  // 计算目标画幅比
  const targetRatio = useMemo(() => {
    if (aspectPresetId === "auto") {
      return images[0]?.ratio || 19.5 / 9;
    }
    if (aspectPresetId === "custom") {
      return customRatioH > 0 ? customRatioW / customRatioH : 16 / 9;
    }
    const p = ASPECT_RATIO_PRESETS.find((x) => x.id === aspectPresetId);
    return p && p.height > 0 ? p.width / p.height : 19.5 / 9;
  }, [aspectPresetId, customRatioW, customRatioH, images]);

  const outDims = useMemo(
    () => computeEvenDimensions(outputWidth, targetRatio),
    [outputWidth, targetRatio]
  );

  // 计算最终生效的卡点时间数组（长度 = transitions + 1）
  const transitionsCount = loop ? images.length : Math.max(0, images.length - 1);

  const { beatTimes, endTime } = useMemo(() => {
    if (images.length < 2) return { beatTimes: [0], endTime: 1 };

    if (timingMode === "custom" && customBeats.length >= transitionsCount + 1) {
      return {
        beatTimes: customBeats.slice(0, transitionsCount + 1),
        endTime: Math.max(customEndTime, customBeats[transitionsCount] + 0.3),
      };
    }

    if (timingMode === "bgm_fit" && audioDuration > 1) {
      const tailHold = (holdFrames * stillBeats) / 30;
      const usable = Math.max(1, audioDuration - tailHold);
      const step = usable / Math.max(1, transitionsCount);
      const arr = Array.from({ length: transitionsCount + 1 }, (_, i) =>
        Number((i * step).toFixed(3))
      );
      return { beatTimes: arr, endTime: Number(audioDuration.toFixed(3)) };
    }

    // uniform 每张固定秒数
    const arr = Array.from({ length: transitionsCount + 1 }, (_, i) =>
      Number((i * uniformSecPerShot).toFixed(3))
    );
    const tailHold = (holdFrames * stillBeats) / 30;
    return {
      beatTimes: arr,
      endTime: Number((transitionsCount * uniformSecPerShot + tailHold).toFixed(3)),
    };
  }, [
    images.length,
    transitionsCount,
    timingMode,
    customBeats,
    customEndTime,
    audioDuration,
    uniformSecPerShot,
    holdFrames,
    stillBeats,
  ]);

  const orderedBoxes: PipBox[] = useMemo(
    () => images.map((im) => clampPipBox(boxesByPath[im.path] ?? DEFAULT_BOX)),
    [images, boxesByPath]
  );

  // 导入扫描目录
  const handleScan = async (pathToScan: string) => {
    const cleaned = pathToScan.trim();
    if (!cleaned) return;
    setLoadingFolder(true);
    setErrorMsg("");
    try {
      const res = await scanFolder(cleaned);
      setFolderPath(res.folder_path);
      setFolderInput(res.folder_path);

      let ordered = res.images;
      const proj = res.saved_project;
      if (proj) {
        // 按已保存工程恢复顺序与标定参数
        const byPath = new Map(res.images.map((im) => [im.path, im]));
        const restored: ScannedImage[] = [];
        for (const p of proj.orderPaths || []) {
          const hit = byPath.get(p);
          if (hit) {
            restored.push(hit);
            byPath.delete(p);
          }
        }
        // 新加入的图片追加到末尾
        for (const rest of byPath.values()) restored.push(rest);
        ordered = restored;

        setBoxesByPath(proj.boxesByPath || {});
        setCalibratedByPath(proj.calibratedByPath || {});
        if (proj.aspectPresetId) setAspectPresetId(proj.aspectPresetId);
        if (proj.customRatioW) setCustomRatioW(proj.customRatioW);
        if (proj.customRatioH) setCustomRatioH(proj.customRatioH);
        if (typeof proj.loop === "boolean") setLoop(proj.loop);
        if (proj.holdFrames) setHoldFrames(proj.holdFrames);
        if (proj.stillBeats) setStillBeats(proj.stillBeats);
        if (proj.timingMode) setTimingMode(proj.timingMode);
        if (proj.uniformSecPerShot) setUniformSecPerShot(proj.uniformSecPerShot);
        if (proj.beatTimes) setCustomBeats(proj.beatTimes);
        if (proj.endTime) setCustomEndTime(proj.endTime);
        if (proj.audioPath) setAudioPath(proj.audioPath);
        if (proj.audioDuration) setAudioDuration(proj.audioDuration);
        if (proj.outputWidth) setOutputWidth(proj.outputWidth);
        if (proj.outputFilename) setOutputFilename(proj.outputFilename);
        setSaveToast("已自动恢复上次工程进度");
      } else {
        setBoxesByPath({});
        setCalibratedByPath({});
      }

      setImages(ordered);
      setActiveTransitionIdx(0);
      setMode("calibrate");
    } catch (e: any) {
      setErrorMsg(e.message || "扫描文件夹失败");
    } finally {
      setLoadingFolder(false);
    }
  };

  const handleBrowseFolder = async () => {
    try {
      const picked = await browseFolder();
      if (picked) {
        setFolderInput(picked);
        await handleScan(picked);
      }
    } catch (e: any) {
      setErrorMsg(e.message || "打开系统目录对话框失败");
    }
  };

  const handleBrowseAudio = async () => {
    try {
      const res = await browseAudio();
      if (res.path) {
        setAudioPath(res.path);
        setAudioDuration(res.duration);
        if (res.duration > 1) {
          setTimingMode("bgm_fit");
        }
      }
    } catch (e: any) {
      setErrorMsg(e.message || "选择音频失败");
    }
  };

  // 自动防抖保存工程到文件夹内 .zoom-montage-project.json
  const buildProjectSnapshot = useCallback((): ProjectData => {
    return {
      version: 1,
      aspectPresetId,
      customRatioW,
      customRatioH,
      loop,
      holdFrames,
      stillBeats,
      timingMode,
      uniformSecPerShot,
      beatTimes,
      endTime,
      audioPath,
      audioDuration,
      outputWidth,
      outputFilename,
      orderPaths: images.map((i) => i.path),
      boxesByPath,
      calibratedByPath,
    };
  }, [
    aspectPresetId,
    customRatioW,
    customRatioH,
    loop,
    holdFrames,
    stillBeats,
    timingMode,
    uniformSecPerShot,
    beatTimes,
    endTime,
    audioPath,
    audioDuration,
    outputWidth,
    outputFilename,
    images,
    boxesByPath,
    calibratedByPath,
  ]);

  const saveTimerRef = useRef<number | null>(null);
  useEffect(() => {
    if (!folderPath || images.length === 0) return;
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      saveProject(folderPath, buildProjectSnapshot())
        .then(() => setSaveToast("工程已自动保存"))
        .catch(() => {});
    }, 600);
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, [folderPath, images.length, buildProjectSnapshot]);

  // 标定操作
  const fgIndex = images.length > 0 ? activeTransitionIdx % images.length : 0;
  const bgIndex = images.length > 0 ? (activeTransitionIdx + 1) % images.length : 0;
  const fgImage = images[fgIndex];
  const bgImage = images[bgIndex];
  const currentBox = fgImage ? boxesByPath[fgImage.path] ?? DEFAULT_BOX : DEFAULT_BOX;

  const updateCurrentBox = useCallback(
    (next: PipBox) => {
      if (!fgImage) return;
      setBoxesByPath((prev) => ({ ...prev, [fgImage.path]: clampPipBox(next) }));
    },
    [fgImage]
  );

  const handleConfirmNext = useCallback(() => {
    if (!fgImage || images.length < 2) return;
    setCalibratedByPath((prev) => ({ ...prev, [fgImage.path]: true }));
    const maxIdx = loop ? images.length - 1 : images.length - 2;
    setActiveTransitionIdx((idx) => (idx >= maxIdx ? 0 : idx + 1));
  }, [fgImage, images.length, loop]);

  const handlePrev = useCallback(() => {
    if (images.length < 2) return;
    const maxIdx = loop ? images.length - 1 : images.length - 2;
    setActiveTransitionIdx((idx) => (idx <= 0 ? maxIdx : idx - 1));
  }, [images.length, loop]);

  // 排序操作
  const moveImage = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= images.length) return;
    setImages((prev) => {
      const copy = [...prev];
      [copy[idx], copy[target]] = [copy[target], copy[idx]];
      return copy;
    });
  };

  const removeImage = (idx: number) => {
    if (images.length <= 2) return;
    setImages((prev) => prev.filter((_, i) => i !== idx));
    setActiveTransitionIdx((cur) => Math.max(0, Math.min(cur, images.length - 2)));
  };

  // 一键启动本地高清渲染并轮询进度
  const handleStartRender = async () => {
    if (!folderPath || images.length < 2) return;
    setErrorMsg("");
    try {
      const { job_id } = await startRender({
        folder_path: folderPath,
        image_paths: images.map((im) => im.path),
        boxes: orderedBoxes,
        target_width: outputWidth,
        target_ratio: targetRatio,
        beat_times: beatTimes,
        end_time: endTime,
        fps: 30,
        hold_frames: holdFrames,
        still_beats: stillBeats,
        loop,
        audio_path: audioPath || undefined,
        output_filename: outputFilename,
      });

      setRenderJob({
        job_id,
        status: "running",
        progress: 2,
        message: "正在初始化渲染任务...",
        result: null,
        error: null,
      });

      const poll = async () => {
        try {
          const st = await getRenderStatus(job_id);
          setRenderJob(st);
          if (st.status === "running") {
            window.setTimeout(poll, 500);
          }
        } catch (err: any) {
          setErrorMsg(err.message || "查询渲染进度失败");
        }
      };
      window.setTimeout(poll, 400);
    } catch (e: any) {
      setErrorMsg(e.message || "启动渲染失败");
    }
  };

  const calibratedCount = images.filter((im) => calibratedByPath[im.path]).length;

  return (
    <div className="app-shell">
      {/* 顶部工具栏 */}
      <header className="topbar">
        <div className="brand">ZOOM MONTAGE STUDIO</div>

        <button onClick={handleBrowseFolder} disabled={loadingFolder}>
          <FolderOpen size={14} /> 选择文件夹
        </button>

        <input
          type="text"
          className="folder-input"
          placeholder="输入或粘贴本地/NAS图片文件夹路径，例如 Y:\5ai自媒体\..."
          value={folderInput}
          onChange={(e) => setFolderInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") handleScan(folderInput);
          }}
        />

        <button onClick={() => handleScan(folderInput)} disabled={loadingFolder || !folderInput}>
          <RefreshCw size={13} /> 导入
        </button>

        <select
          value={aspectPresetId}
          onChange={(e) => setAspectPresetId(e.target.value)}
          title="选择目标画幅比例"
        >
          {ASPECT_RATIO_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
          <option value="custom">自定义比例</option>
        </select>

        {aspectPresetId === "custom" && (
          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <input
              type="number"
              step="0.1"
              value={customRatioW}
              onChange={(e) => setCustomRatioW(Math.max(1, Number(e.target.value)))}
              style={{ width: 52 }}
            />
            <span>:</span>
            <input
              type="number"
              step="0.1"
              value={customRatioH}
              onChange={(e) => setCustomRatioH(Math.max(1, Number(e.target.value)))}
              style={{ width: 48 }}
            />
          </div>
        )}

        <div className="spacer" />

        {saveToast && (
          <span style={{ fontSize: 11, color: "var(--muted)", display: "flex", alignItems: "center", gap: 4 }}>
            <Save size={12} /> {saveToast}
          </span>
        )}

        <div className="mode-tabs">
          <button
            className={mode === "calibrate" ? "active" : ""}
            onClick={() => setMode("calibrate")}
            disabled={images.length < 2}
          >
            <Sliders size={13} /> 标定画布
          </button>
          <button
            className={mode === "preview" ? "active" : ""}
            onClick={() => setMode("preview")}
            disabled={images.length < 2}
          >
            <Play size={13} /> 实时预览
          </button>
        </div>
      </header>

      {errorMsg && (
        <div
          style={{
            background: "rgba(239,68,68,0.16)",
            borderBottom: "1px solid var(--danger)",
            color: "#fca5a5",
            padding: "6px 16px",
            fontSize: 12,
          }}
        >
          {errorMsg}
        </div>
      )}

      {/* 主三栏工作区 */}
      <div className="workspace">
        {/* 左栏：照片序列与排序 */}
        <aside className="sidebar">
          <div className="sidebar-header">
            <span>图片序列 ({images.length})</span>
            <span style={{ color: "var(--accent)" }}>
              已标 {calibratedCount}/{images.length}
            </span>
          </div>
          <div className="thumb-list">
            {images.map((im, idx) => {
              const isNonLoopLast = !loop && idx === images.length - 1;
              const isActive = idx === activeTransitionIdx;
              const nextNum = ((idx + 1) % images.length) + 1;
              const done = Boolean(calibratedByPath[im.path]);

              return (
                <div
                  key={im.path}
                  className={`thumb-card ${isActive ? "active" : ""}`}
                  onClick={() => {
                    if (!isNonLoopLast) {
                      setActiveTransitionIdx(idx);
                      setMode("calibrate");
                    }
                  }}
                >
                  <div className="thumb-img-wrap">
                    <img src={thumbUrl(im.path, 240)} alt={im.name} loading="lazy" />
                    <span className="thumb-idx">{String(idx + 1).padStart(2, "0")}</span>
                  </div>
                  <div className="thumb-meta">
                    <div className="thumb-name" title={im.name}>
                      {im.name}
                    </div>
                    <div className={`thumb-status ${done ? "done" : ""}`}>
                      {isNonLoopLast ? (
                        <span>终点图（不闭环）</span>
                      ) : (
                        <>
                          {done ? <CheckCircle2 size={11} /> : <Circle size={11} />}
                          <span>
                            嵌进 #{String(nextNum).padStart(2, "0")}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="thumb-actions" onClick={(e) => e.stopPropagation()}>
                    <button
                      className="ghost"
                      disabled={idx === 0}
                      onClick={() => moveImage(idx, -1)}
                      title="上移"
                    >
                      <ArrowUp size={11} />
                    </button>
                    <button
                      className="ghost"
                      disabled={idx === images.length - 1}
                      onClick={() => moveImage(idx, 1)}
                      title="下移"
                    >
                      <ArrowDown size={11} />
                    </button>
                    <button
                      className="ghost"
                      disabled={images.length <= 2}
                      onClick={() => removeImage(idx)}
                      title="移除此图"
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </aside>

        {/* 中央画布 / 实时预览 */}
        {images.length < 2 ? (
          <div className="stage-center">
            <div className="stage-viewport">
              <div className="empty-state">
                <Film size={44} color="#f59e0b" />
                <div style={{ fontSize: 16, fontWeight: 600, color: "var(--text)" }}>
                  导入照片文件夹，开始无限画中画标定
                </div>
                <div className="hint-text">
                  点击左上角「选择文件夹」或直接粘贴 NAS/本地路径导入图片。
                  <br />
                  系统会自动记住你的每一次标定坐标，无需打开 Photoshop。
                </div>
                <button className="primary" onClick={handleBrowseFolder}>
                  <FolderOpen size={14} /> 选择图片文件夹
                </button>
              </div>
            </div>
          </div>
        ) : mode === "calibrate" ? (
          <CalibrationCanvas
            bgImage={bgImage}
            fgImage={fgImage}
            bgIndex={bgIndex}
            fgIndex={fgIndex}
            targetRatio={targetRatio}
            box={currentBox}
            onChangeBox={updateCurrentBox}
            onConfirmNext={handleConfirmNext}
            onPrev={handlePrev}
          />
        ) : (
          <PreviewPlayer
            images={images}
            boxes={orderedBoxes}
            targetRatio={targetRatio}
            beatTimes={beatTimes}
            endTime={endTime}
            holdFrames={holdFrames}
            stillBeats={stillBeats}
            loop={loop}
            audioPath={audioPath}
          />
        )}

        {/* 右栏：精细坐标、节奏/BGM 与 2K/4K 渲染导出 */}
        <aside className="inspector">
          {/* 当前小图数值微调 */}
          <div className="section-card">
            <div className="section-title">
              <span>当前标定框数值</span>
              <span style={{ color: "var(--accent)", fontSize: 11 }}>
                {images.length >= 2
                  ? `#${String(fgIndex + 1).padStart(2, "0")} → #${String(bgIndex + 1).padStart(2, "0")}`
                  : "-"}
              </span>
            </div>
            <div className="grid-3">
              <div className="mini-field">
                <span>X 位置 (%)</span>
                <input
                  type="number"
                  step="0.2"
                  value={Number((currentBox.x * 100).toFixed(2))}
                  onChange={(e) =>
                    updateCurrentBox({ ...currentBox, x: Number(e.target.value) / 100 })
                  }
                />
              </div>
              <div className="mini-field">
                <span>Y 位置 (%)</span>
                <input
                  type="number"
                  step="0.2"
                  value={Number((currentBox.y * 100).toFixed(2))}
                  onChange={(e) =>
                    updateCurrentBox({ ...currentBox, y: Number(e.target.value) / 100 })
                  }
                />
              </div>
              <div className="mini-field">
                <span>大小 (%)</span>
                <input
                  type="number"
                  step="0.5"
                  value={Number((currentBox.scale * 100).toFixed(2))}
                  onChange={(e) =>
                    updateCurrentBox({ ...currentBox, scale: Number(e.target.value) / 100 })
                  }
                />
              </div>
            </div>
          </div>

          {/* 抽帧节奏与闭环 */}
          <div className="section-card">
            <div className="section-title">
              <span>抽帧定格与闭环</span>
            </div>

            <div className="field-row">
              <label>首尾无限闭环</label>
              <input
                type="checkbox"
                checked={loop}
                onChange={(e) => setLoop(e.target.checked)}
              />
            </div>

            <div className="field-row">
              <label>抽帧档位</label>
              <select
                value={holdFrames}
                onChange={(e) => setHoldFrames(Number(e.target.value))}
              >
                <option value={3}>一拍三 (10 fps · 轻快)</option>
                <option value={4}>一拍四 (7.5 fps · 推荐)</option>
                <option value={5}>一拍五 (6 fps · 极狠定格)</option>
              </select>
            </div>

            <div className="field-row">
              <label>满屏停留拍数</label>
              <select
                value={stillBeats}
                onChange={(e) => setStillBeats(Number(e.target.value))}
              >
                <option value={1}>1 拍</option>
                <option value={2}>2 拍 (默认)</option>
                <option value={3}>3 拍</option>
              </select>
            </div>
          </div>

          {/* BGM 与单张切换时间点 */}
          <div className="section-card">
            <div className="section-title">
              <span>BGM 与卡点时间</span>
              <button className="ghost" onClick={handleBrowseAudio}>
                <Music size={12} /> 选音频/视频
              </button>
            </div>

            {audioPath && (
              <div className="hint-text" style={{ wordBreak: "break-all" }}>
                已载入：{audioPath.split(/[\\/]/).pop()} ({audioDuration.toFixed(2)}s)
              </div>
            )}

            <div className="field-row">
              <label>时间分配方式</label>
              <select
                value={timingMode}
                onChange={(e) => {
                  const v = e.target.value as "uniform" | "bgm_fit" | "custom";
                  if (v === "custom" && customBeats.length < transitionsCount + 1) {
                    setCustomBeats([...beatTimes]);
                    setCustomEndTime(endTime);
                  }
                  setTimingMode(v);
                }}
              >
                <option value="uniform">每张固定秒数</option>
                <option value="bgm_fit" disabled={!audioPath}>
                  自动均分 BGM 时长
                </option>
                <option value="custom">手动微调每张时间点</option>
              </select>
            </div>

            {timingMode === "uniform" && (
              <div className="field-row">
                <label>每张时长 (秒)</label>
                <input
                  type="number"
                  step="0.05"
                  min="0.3"
                  max="5"
                  value={uniformSecPerShot}
                  onChange={(e) => setUniformSecPerShot(Math.max(0.3, Number(e.target.value)))}
                  style={{ width: 80 }}
                />
              </div>
            )}

            {timingMode === "custom" && (
              <div className="beats-list">
                {beatTimes.map((t, idx) => (
                  <div className="beat-row" key={idx}>
                    <span style={{ color: "var(--muted)" }}>
                      {idx === transitionsCount
                        ? "闭环落点"
                        : `第 ${String(idx + 1).padStart(2, "0")} 张起点`}
                    </span>
                    <input
                      type="number"
                      step="0.05"
                      value={t}
                      onChange={(e) => {
                        const val = Math.max(0, Number(e.target.value));
                        const next = [...beatTimes];
                        next[idx] = val;
                        setCustomBeats(next);
                      }}
                    />
                  </div>
                ))}
                <div className="beat-row">
                  <span style={{ color: "var(--accent)" }}>总结束时间(s)</span>
                  <input
                    type="number"
                    step="0.05"
                    value={endTime}
                    onChange={(e) => setCustomEndTime(Math.max(0.5, Number(e.target.value)))}
                  />
                </div>
              </div>
            )}
          </div>

          {/* 2K/4K 渲染导出 */}
          <div className="section-card">
            <div className="section-title">
              <span>高清视频渲染导出</span>
              <span style={{ fontSize: 11, color: "var(--muted)" }}>
                {outDims.width}×{outDims.height}
              </span>
            </div>

            <div className="field-row">
              <label>输出分辨率</label>
              <select
                value={outputWidth}
                onChange={(e) => setOutputWidth(Number(e.target.value))}
              >
                <option value={1920}>1080P (宽 1920)</option>
                <option value={2560}>2K 超清 (宽 2560 · 推荐)</option>
                <option value={3840}>4K 极清 (宽 3840)</option>
              </select>
            </div>

            <div className="field-row">
              <label>文件名</label>
              <input
                type="text"
                value={outputFilename}
                onChange={(e) => setOutputFilename(e.target.value)}
                style={{ width: 155 }}
              />
            </div>

            <button
              className="primary"
              style={{ width: "100%", justifyContent: "center", padding: "8px 12px" }}
              disabled={images.length < 2 || renderJob?.status === "running"}
              onClick={handleStartRender}
            >
              <Film size={14} />
              {renderJob?.status === "running"
                ? `渲染中 ${renderJob.progress}%...`
                : "开始本地高清渲染"}
            </button>

            {renderJob && (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <div className="progress-bar">
                  <div className="progress-fill" style={{ width: `${renderJob.progress}%` }} />
                </div>
                <div className="hint-text">{renderJob.message}</div>
                {renderJob.status === "done" && renderJob.result && (
                  <div
                    style={{
                      fontSize: 11,
                      color: "var(--success)",
                      wordBreak: "break-all",
                      lineHeight: 1.4,
                    }}
                  >
                    已保存至：{renderJob.result.output_path}（{renderJob.result.duration}s ·{" "}
                    {(renderJob.result.size_bytes / 1024 / 1024).toFixed(1)} MB）
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
