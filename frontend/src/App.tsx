import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  adaptPresetBeats,
  ASPECT_RATIO_PRESETS,
  clampPipBox,
  computeEvenDimensions,
  generateAutoPipBoxes,
  type PipBox,
} from "@zoom-montage/core";
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpToLine,
  CheckCircle2,
  Circle,
  Film,
  FolderOpen,
  Home,
  ImagePlus,
  Music,
  Play,
  Save,
  Sliders,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  audioStreamUrl,
  browseFolder,
  getPresets,
  getRecentProjects,
  getRenderStatus,
  openFolderInExplorer,
  saveProject,
  scanFolder,
  startRender,
  thumbUrl,
  uploadAudio,
  uploadImages,
  type MusicPreset,
  type ProjectData,
  type RecentProjectItem,
  type RenderStatusResponse,
  type ScannedImage,
} from "./api";
import { AutoModeWorkspace } from "./components/AutoModeWorkspace";
import { CalibrationCanvas } from "./components/CalibrationCanvas";
import { PreviewPlayer } from "./components/PreviewPlayer";
import { RenderResultModal } from "./components/RenderResultModal";
import { UploadModal } from "./components/UploadModal";

const DEFAULT_BOX: PipBox = { x: 0.72, y: 0.14, scale: 0.18 };
const MAX_HISTORY = 80;
const LAST_FOLDER_KEY = "zoom_montage_last_folder_v3";

interface EditorSnapshot {
  images: ScannedImage[];
  excludedPaths: string[];
  boxesByPath: Record<string, PipBox>;
  calibratedByPath: Record<string, boolean>;
}

export default function App() {
  const [folderPath, setFolderPath] = useState("");
  const [images, setImages] = useState<ScannedImage[]>([]);
  const [excludedPaths, setExcludedPaths] = useState<string[]>([]);
  const [recentProjects, setRecentProjects] = useState<RecentProjectItem[]>([]);
  const [boxesByPath, setBoxesByPath] = useState<Record<string, PipBox>>({});
  const [calibratedByPath, setCalibratedByPath] = useState<Record<string, boolean>>({});
  const [activeTransitionIdx, setActiveTransitionIdx] = useState(0);
  const bgmPreviewAudioRef = useRef<HTMLAudioElement>(null);

  // V2：撤销 / 重做历史栈
  const [historyPast, setHistoryPast] = useState<EditorSnapshot[]>([]);
  const [historyFuture, setHistoryFuture] = useState<EditorSnapshot[]>([]);

  // V4：工作流模式（全自动一键成片 vs 专业手动模式）+ 手动模式子视图（标定 vs 实时预览）+ PS同款主页
  const [workflowMode, setWorkflowMode] = useState<"auto" | "manual">("manual");
  const [mode, setMode] = useState<"calibrate" | "preview">("calibrate");
  const [showHome, setShowHome] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [presets, setPresets] = useState<MusicPreset[]>([]);
  const [autoSeed, setAutoSeed] = useState(2026);

  // V2：弹窗状态（上传图片/音频弹窗、成片播放弹窗）
  const [uploadModalMode, setUploadModalMode] = useState<"images" | "audio" | null>(null);
  const [showRenderModal, setShowRenderModal] = useState(false);

  // V2：左侧列表拖拽排序状态
  const thumbListRef = useRef<HTMLDivElement>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [dragOverInfo, setDragOverInfo] = useState<{ idx: number; pos: "top" | "bottom" } | null>(
    null
  );

  const [errorMsg, setErrorMsg] = useState("");
  const [saveToast, setSaveToast] = useState("");

  // 画幅比例设置
  const [aspectPresetId, setAspectPresetId] = useState("19.5:9");
  const [customRatioW, setCustomRatioW] = useState(19.5);
  const [customRatioH, setCustomRatioH] = useState(9);

  // 节奏与 BGM 设置
  const [loop, setLoop] = useState(true);
  const [holdFrames, setHoldFrames] = useState(4);
  const [stillBeats, setStillBeats] = useState(2);
  const [timingMode, setTimingMode] = useState<"uniform" | "bgm_fit" | "custom">("uniform");
  const [uniformSecPerShot, setUniformSecPerShot] = useState(0.95);
  const [customBeats, setCustomBeats] = useState<number[]>([]);
  const [customEndTime, setCustomEndTime] = useState(13.43);
  const [audioPath, setAudioPath] = useState("");
  const [audioName, setAudioName] = useState("");
  const [audioDuration, setAudioDuration] = useState(0);

  // 渲染导出设置
  const [outputWidth, setOutputWidth] = useState(2560);
  const [outputFilename, setOutputFilename] = useState("zoom_montage_2k.mp4");
  const [renderJob, setRenderJob] = useState<RenderStatusResponse | null>(null);

  // 历史栈辅助：推入当前快照后再变更状态
  const pushHistory = useCallback(
    (curSnap: EditorSnapshot) => {
      setHistoryPast((prev) => [...prev.slice(-(MAX_HISTORY - 1)), curSnap]);
      setHistoryFuture([]);
    },
    []
  );

  const handleUndo = useCallback(() => {
    setHistoryPast((past) => {
      if (past.length === 0) return past;
      const previous = past[past.length - 1];
      setHistoryFuture((fut) => [
        { images, excludedPaths, boxesByPath, calibratedByPath },
        ...fut.slice(0, MAX_HISTORY - 1),
      ]);
      setImages(previous.images);
      setExcludedPaths(previous.excludedPaths);
      setBoxesByPath(previous.boxesByPath);
      setCalibratedByPath(previous.calibratedByPath);
      setActiveTransitionIdx((idx) => Math.max(0, Math.min(idx, Math.max(0, previous.images.length - 1))));
      return past.slice(0, -1);
    });
  }, [images, excludedPaths, boxesByPath, calibratedByPath]);

  const handleRedo = useCallback(() => {
    setHistoryFuture((fut) => {
      if (fut.length === 0) return fut;
      const next = fut[0];
      setHistoryPast((past) => [
        ...past.slice(-(MAX_HISTORY - 1)),
        { images, excludedPaths, boxesByPath, calibratedByPath },
      ]);
      setImages(next.images);
      setExcludedPaths(next.excludedPaths);
      setBoxesByPath(next.boxesByPath);
      setCalibratedByPath(next.calibratedByPath);
      setActiveTransitionIdx((idx) => Math.max(0, Math.min(idx, Math.max(0, next.images.length - 1))));
      return fut.slice(1);
    });
  }, [images, excludedPaths, boxesByPath, calibratedByPath]);

  // 全局快捷键：Ctrl+Z 撤销，Ctrl+Shift+Z / Ctrl+Y 重做
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleUndo, handleRedo]);

  // 计算目标画幅比
  const targetRatio = useMemo(() => {
    if (aspectPresetId === "auto") return images[0]?.ratio || 19.5 / 9;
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

  // 统一应用扫描/上传返回的结果
  const applyScanResponse = useCallback(
    (res: Awaited<ReturnType<typeof scanFolder>>, isAppend = false) => {
      setFolderPath(res.folder_path);
      try {
        window.localStorage.setItem(LAST_FOLDER_KEY, res.folder_path);
      } catch {}
      setHistoryPast([]);
      setHistoryFuture([]);

      if (isAppend && images.length > 0) {
        // 严格只追加本次新上传的 added_paths，彻底杜绝已删除图片“诈尸”复现
        const addedSet = new Set(res.added_paths || []);
        const existingPaths = new Set(images.map((im) => im.path));
        const newlyAdded = res.images.filter(
          (im) => addedSet.has(im.path) && !existingPaths.has(im.path)
        );
        if (newlyAdded.length > 0) {
          setImages((prev) => [...prev, ...newlyAdded]);
          setExcludedPaths((prev) => prev.filter((p) => !addedSet.has(p)));
          setSaveToast(`已追加 ${newlyAdded.length} 张新图片`);
        }
        return;
      }

      const proj = res.saved_project;
      const exclSet = new Set<string>(proj?.excludedPaths || []);
      const visibleImages = res.images.filter((im) => !exclSet.has(im.path));

      let ordered = visibleImages;
      if (proj) {
        const byPath = new Map(visibleImages.map((im) => [im.path, im]));
        const restored: ScannedImage[] = [];
        for (const p of proj.orderPaths || []) {
          const hit = byPath.get(p);
          if (hit) {
            restored.push(hit);
            byPath.delete(p);
          }
        }
        for (const rest of byPath.values()) restored.push(rest);
        ordered = restored;

        setExcludedPaths(Array.from(exclSet));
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
        if (proj.audioPath) {
          setAudioPath(proj.audioPath);
          setAudioName(proj.audioPath.split(/[\\/]/).pop() || "");
        } else {
          setAudioPath("");
          setAudioName("");
        }
        if (proj.audioDuration) setAudioDuration(proj.audioDuration);
        if (proj.outputWidth) setOutputWidth(proj.outputWidth);
        if (proj.outputFilename) setOutputFilename(proj.outputFilename);
        setSaveToast("已自动恢复上次工程进度");
      } else {
        setExcludedPaths([]);
        setBoxesByPath({});
        setCalibratedByPath({});
        setAudioPath("");
        setAudioName("");
        setAudioDuration(0);
      }

      setImages(ordered);
      setActiveTransitionIdx(0);
      setMode("calibrate");
      setShowHome(false);
    },
    [images]
  );

  // 页面启动 / 刷新时自动加载最近工程列表，并自动恢复上次打开的项目（防止刷新变空白）
  const didInitRef = useRef(false);
  useEffect(() => {
    if (didInitRef.current) return;
    didInitRef.current = true;

    getRecentProjects().then((list) => setRecentProjects(list)).catch(() => {});
    getPresets().then((list) => setPresets(list)).catch(() => {});

    let lastFolder = "";
    try {
      lastFolder = window.localStorage.getItem(LAST_FOLDER_KEY) || "";
    } catch {}

    if (lastFolder) {
      scanFolder(lastFolder)
        .then((res) => applyScanResponse(res, false))
        .catch(() => {
          try {
            window.localStorage.removeItem(LAST_FOLDER_KEY);
          } catch {}
        });
    }
  }, [applyScanResponse]);

  const handleScanFolderPath = async (pathToScan: string) => {
    setErrorMsg("");
    const res = await scanFolder(pathToScan);
    applyScanResponse(res, false);
  };

  const handleBrowseFolder = async () => {
    setErrorMsg("");
    const picked = await browseFolder();
    if (picked) {
      await handleScanFolderPath(picked);
    }
  };

  const activePreset = presets[0] ?? null;

  // 一键应用内置爆款神曲 + 15 鼓点（可选同时自动生成防挡脸随机错位排版）
  const applyBuiltInPreset = useCallback(
    (targetImgs: ScannedImage[], alsoAutoLayout: boolean, seedOverride?: number) => {
      if (activePreset && targetImgs.length >= 2) {
        const adapted = adaptPresetBeats(
          activePreset.beat_times,
          activePreset.end_time,
          targetImgs.length,
          true
        );
        setLoop(true);
        setHoldFrames(activePreset.hold_frames);
        setStillBeats(activePreset.still_beats);
        setAudioPath(activePreset.audio_path);
        setAudioName(activePreset.audio_name);
        setAudioDuration(activePreset.duration);
        setTimingMode("custom");
        setCustomBeats(adapted.beatTimes);
        setCustomEndTime(adapted.endTime);
      }
      if (alsoAutoLayout && targetImgs.length >= 2) {
        const seed = seedOverride ?? autoSeed;
        const autoBoxes = generateAutoPipBoxes(targetImgs.length, seed);
        const nextBoxes: Record<string, PipBox> = {};
        const nextCal: Record<string, boolean> = {};
        targetImgs.forEach((im, idx) => {
          nextBoxes[im.path] = autoBoxes[idx];
          nextCal[im.path] = true;
        });
        setBoxesByPath(nextBoxes);
        setCalibratedByPath(nextCal);
        setSaveToast("已自动生成防挡脸错位排版并匹配神曲鼓点");
      }
    },
    [activePreset, autoSeed]
  );

  const handleRerollAutoLayout = useCallback(() => {
    const nextSeed = autoSeed + 137;
    setAutoSeed(nextSeed);
    applyBuiltInPreset(images, true, nextSeed);
  }, [autoSeed, images, applyBuiltInPreset]);

  const handleGoHome = () => {
    if (bgmPreviewAudioRef.current) bgmPreviewAudioRef.current.pause();
    setIsFullscreen(false);
    setShowHome(true);
    getRecentProjects().then((list) => setRecentProjects(list)).catch(() => {});
    getPresets().then((list) => setPresets(list)).catch(() => {});
  };

  const handleUploadImages = async (files: File[]) => {
    setErrorMsg("");
    // 若在主页点击导入图片，则新建一个独立项目文件夹；在编辑页则追加到当前项目
    const isAppend = !showHome && Boolean(folderPath && images.length > 0);
    const res = await uploadImages(files, isAppend ? folderPath : "");
    applyScanResponse(res, isAppend);
    if (workflowMode === "auto") {
      const nextImgs = isAppend
        ? [
            ...images,
            ...res.images.filter(
              (im) =>
                (res.added_paths || []).includes(im.path) &&
                !images.some((old) => old.path === im.path)
            ),
          ]
        : res.images;
      applyBuiltInPreset(nextImgs, true);
    }
  };

  const handleUploadAudio = async (file: File) => {
    setErrorMsg("");
    const res = await uploadAudio(file, folderPath);
    setAudioPath(res.path);
    setAudioName(res.filename);
    setAudioDuration(res.duration);
    if (res.duration > 1) setTimingMode("bgm_fit");
  };

  // 自动保存工程 JSON
  const buildProjectSnapshot = useCallback((): ProjectData => {
    return {
      version: 3,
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
      excludedPaths,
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
    excludedPaths,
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

  // 标定画布当前小图 / 大图
  const fgIndex = images.length > 0 ? activeTransitionIdx % images.length : 0;
  const bgIndex = images.length > 0 ? (activeTransitionIdx + 1) % images.length : 0;
  const fgImage = images[fgIndex];
  const bgImage = images[bgIndex];
  const currentBox = fgImage ? boxesByPath[fgImage.path] ?? DEFAULT_BOX : DEFAULT_BOX;

  // 拖动中的实时更新（不进历史栈）
  const liveStartSnapRef = useRef<EditorSnapshot | null>(null);
  const handleChangeBoxLive = useCallback(
    (next: PipBox) => {
      if (!fgImage) return;
      if (!liveStartSnapRef.current) {
        liveStartSnapRef.current = { images, excludedPaths, boxesByPath, calibratedByPath };
      }
      setBoxesByPath((prev) => ({ ...prev, [fgImage.path]: clampPipBox(next) }));
    },
    [fgImage, images, excludedPaths, boxesByPath, calibratedByPath]
  );

  // 松手或一次性操作（居中、重置、方向键、数值输入）提交历史快照
  const handleCommitBox = useCallback(
    (next: PipBox) => {
      if (!fgImage) return;
      const snapToPush = liveStartSnapRef.current ?? {
        images,
        excludedPaths,
        boxesByPath,
        calibratedByPath,
      };
      liveStartSnapRef.current = null;
      pushHistory(snapToPush);
      setBoxesByPath((prev) => ({ ...prev, [fgImage.path]: clampPipBox(next) }));
    },
    [fgImage, images, excludedPaths, boxesByPath, calibratedByPath, pushHistory]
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

  // 序列重排操作（全部接入 Undo/Redo 历史栈）
  const reorderImages = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || toIdx >= images.length) return;
    pushHistory({ images, excludedPaths, boxesByPath, calibratedByPath });
    setImages((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(fromIdx, 1);
      copy.splice(toIdx, 0, moved);
      return copy;
    });
    if (activeTransitionIdx === fromIdx) {
      setActiveTransitionIdx(toIdx);
    }
  };

  const removeImage = (idx: number) => {
    if (images.length <= 2) return;
    const removed = images[idx];
    pushHistory({ images, excludedPaths, boxesByPath, calibratedByPath });
    setImages((prev) => prev.filter((_, i) => i !== idx));
    if (removed) {
      setExcludedPaths((prev) => (prev.includes(removed.path) ? prev : [...prev, removed.path]));
    }
    setActiveTransitionIdx((cur) => Math.max(0, Math.min(cur, images.length - 2)));
  };

  // 拖拽列表时的边缘自动滚动
  const handleThumbDragOver = (idx: number) => (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (dragIdx === null || dragIdx === idx) return;

    const listEl = thumbListRef.current;
    if (listEl) {
      const rect = listEl.getBoundingClientRect();
      const edgeZone = 54;
      if (e.clientY - rect.top < edgeZone) {
        listEl.scrollTop -= 14;
      } else if (rect.bottom - e.clientY < edgeZone) {
        listEl.scrollTop += 14;
      }
    }

    const cardRect = e.currentTarget.getBoundingClientRect();
    const pos = e.clientY < cardRect.top + cardRect.height / 2 ? "top" : "bottom";
    setDragOverInfo({ idx, pos });
  };

  const handleThumbDrop = (targetIdx: number) => (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (dragIdx === null) return;
    let insertIdx = targetIdx;
    if (dragOverInfo && dragOverInfo.pos === "bottom") {
      insertIdx = targetIdx + 1;
    }
    if (dragIdx < insertIdx) insertIdx -= 1;
    reorderImages(dragIdx, Math.max(0, Math.min(images.length - 1, insertIdx)));
    setDragIdx(null);
    setDragOverInfo(null);
  };

  // 渲染导出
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
          } else if (st.status === "done") {
            setShowRenderModal(true);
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
        <button
          className={showHome ? "primary" : ""}
          onClick={() => {
            if (showHome && images.length >= 2) {
              setShowHome(false);
            } else {
              handleGoHome();
            }
          }}
          title="返回主页 / 切换项目（参考 PS 主页入口）"
        >
          <Home size={14} /> {showHome && images.length >= 2 ? "返回编辑" : "主页"}
        </button>

        <div className="brand">无限画中画 V4</div>

        <button className="primary" onClick={() => setUploadModalMode("images")}>
          <ImagePlus size={14} /> {showHome || images.length === 0 ? "新建 / 导入项目" : "追加图片"}
        </button>

        {workflowMode === "manual" && !showHome && (
          <>
            <select
              value={aspectPresetId}
              onChange={(e) => setAspectPresetId(e.target.value)}
              title="选择画幅比例"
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
          </>
        )}

        <div className="spacer" />

        {saveToast && (
          <span
            style={{
              fontSize: 11,
              color: "var(--muted)",
              display: "flex",
              alignItems: "center",
              gap: 4,
              whiteSpace: "nowrap",
            }}
          >
            <Save size={12} /> {saveToast}
          </span>
        )}

        {/* 全自动一键成片 / 专业手动模式 随时切换 */}
        <div className="mode-tabs" title="随时切换全自动或手动模式，当前照片与进度完全保留">
          <button
            className={workflowMode === "auto" ? "active" : ""}
            onClick={() => {
              setIsFullscreen(false);
              setWorkflowMode("auto");
              if (images.length >= 2) {
                // 若还没配神曲或还没标完，自动配齐神曲鼓点（保留已手动标好的坐标，若全未标则自动排版）
                const anyCalibrated = Object.values(calibratedByPath).some(Boolean);
                applyBuiltInPreset(images, !anyCalibrated);
              }
            }}
          >
            <Sparkles size={13} /> 全自动一键
          </button>
          <button
            className={workflowMode === "manual" ? "active" : ""}
            onClick={() => setWorkflowMode("manual")}
          >
            <Sliders size={13} /> 专业手动
          </button>
        </div>

        {workflowMode === "manual" && !showHome && (
          <div className="mode-tabs">
            <button
              className={mode === "calibrate" ? "active" : ""}
              onClick={() => setMode("calibrate")}
              disabled={images.length < 2}
            >
              标定画布
            </button>
            <button
              className={mode === "preview" ? "active" : ""}
              onClick={() => {
                if (bgmPreviewAudioRef.current) bgmPreviewAudioRef.current.pause();
                setIsFullscreen(false);
                setMode("preview");
              }}
              disabled={images.length < 2}
            >
              <Play size={13} /> 实时预览
            </button>
          </div>
        )}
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

      {/* 主页（双入口 + 最近工程） vs 全自动一键成片 vs 专业手动三栏工作区 */}
      {showHome || (workflowMode === "manual" && images.length < 2) ? (
        <div
          style={{
            flex: 1,
            overflowY: "auto",
            padding: "32px 40px",
            display: "flex",
            flexDirection: "column",
            gap: 24,
            background: "radial-gradient(circle at top, #171c26 0%, #0c0e12 65%)",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 12,
            }}
          >
            <div>
              <div style={{ fontSize: 22, fontWeight: 700, color: "var(--text)" }}>
                无限画中画工作台
              </div>
              <div className="hint-text" style={{ marginTop: 4 }}>
                选择一种创作方式开始（随时可在顶部栏自由切换，进度完全互通）
              </div>
            </div>
            {images.length >= 2 && (
              <button onClick={() => setShowHome(false)}>返回当前正在编辑的项目</button>
            )}
          </div>

          {/* 两大核心模式入口卡片 */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
              gap: 16,
            }}
          >
            <div
              onClick={() => {
                setWorkflowMode("auto");
                setShowHome(false);
                if (images.length < 2) {
                  setUploadModalMode("images");
                } else {
                  const anyCal = Object.values(calibratedByPath).some(Boolean);
                  applyBuiltInPreset(images, !anyCal);
                }
              }}
              style={{
                background: "linear-gradient(135deg, rgba(245,158,11,0.16), rgba(20,23,30,0.95))",
                border: "1.5px solid var(--accent)",
                borderRadius: 12,
                padding: "20px 22px",
                cursor: "pointer",
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 16, fontWeight: 700, color: "var(--accent)" }}>
                <Sparkles size={18} /> ⚡ 全自动一键成片（新手 / 快速出片推荐）
              </div>
              <div className="hint-text" style={{ fontSize: 12 }}>
                只需拖入照片（推荐 14 张），自动匹配内置爆款神曲 15 鼓点 + 智能四角防挡脸错位排版，10 秒一键导出 2K 成片！做完还能随时转入手动微调。
              </div>
            </div>

            <div
              onClick={() => {
                setWorkflowMode("manual");
                if (images.length >= 2) {
                  setShowHome(false);
                } else {
                  setUploadModalMode("images");
                }
              }}
              style={{
                background: "var(--panel)",
                border: "1px solid var(--border)",
                borderRadius: 12,
                padding: "20px 22px",
                cursor: "pointer",
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 16, fontWeight: 700, color: "var(--text)" }}>
                <Sliders size={18} color="#94a3b8" /> 🎛️ 专业手动模式（精雕细琢）
              </div>
              <div className="hint-text" style={{ fontSize: 12 }}>
                逐张像素级标定小图位置（对齐瞳孔、栏杆、接脚与窗框），支持 600% 放大全屏标定、撤销重做、自由更换 BGM 与微调单张卡点。
              </div>
            </div>
          </div>

          <div>
            <div
              style={{
                fontSize: 13,
                fontWeight: 600,
                color: "var(--muted)",
                marginBottom: 12,
              }}
            >
              最近保存的工程 ({recentProjects.length})
            </div>

            {recentProjects.length === 0 ? (
              <div
                style={{
                  padding: 48,
                  borderRadius: 12,
                  border: "1px dashed var(--border)",
                  textAlign: "center",
                  color: "var(--muted)",
                }}
              >
                <Film size={36} color="#f59e0b" style={{ marginBottom: 10 }} />
                <div>还没有历史工程，点击右上角「新建项目 / 导入图片」开始吧</div>
              </div>
            ) : (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
                  gap: 16,
                }}
              >
                {recentProjects.map((rp) => {
                  const isCurrent = rp.folder_path === folderPath;
                  return (
                    <div
                      key={rp.folder_path}
                      onClick={() => handleScanFolderPath(rp.folder_path)}
                      style={{
                        background: "var(--panel)",
                        border: isCurrent
                          ? "1.5px solid var(--accent)"
                          : "1px solid var(--border)",
                        borderRadius: 10,
                        overflow: "hidden",
                        cursor: "pointer",
                        transition: "transform 0.12s, border-color 0.12s",
                      }}
                    >
                      <div
                        style={{
                          width: "100%",
                          aspectRatio: "19.5 / 9",
                          background: "#000",
                          position: "relative",
                          overflow: "hidden",
                        }}
                      >
                        {rp.cover_path && (
                          <img
                            src={thumbUrl(rp.cover_path, 480)}
                            alt={rp.name}
                            style={{
                              width: "100%",
                              height: "100%",
                              objectFit: "cover",
                              display: "block",
                            }}
                          />
                        )}
                        {isCurrent && (
                          <span
                            style={{
                              position: "absolute",
                              right: 8,
                              top: 8,
                              background: "var(--accent)",
                              color: "#111",
                              fontSize: 10,
                              fontWeight: 700,
                              padding: "2px 7px",
                              borderRadius: 4,
                            }}
                          >
                            当前项目
                          </span>
                        )}
                      </div>
                      <div style={{ padding: "10px 12px" }}>
                        <div style={{ fontWeight: 600, fontSize: 13 }}>{rp.name}</div>
                        <div
                          className="hint-text"
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            marginTop: 4,
                          }}
                        >
                          <span>
                            {rp.image_count} 张图 · 已标 {rp.calibrated_count}
                          </span>
                          <span>{rp.updated_at}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : workflowMode === "auto" ? (
        <AutoModeWorkspace
          images={images}
          boxes={orderedBoxes}
          targetRatio={targetRatio}
          aspectPresetId={aspectPresetId}
          onChangeAspectPresetId={setAspectPresetId}
          preset={activePreset}
          beatTimes={beatTimes}
          endTime={endTime}
          holdFrames={holdFrames}
          stillBeats={stillBeats}
          loop={loop}
          audioPath={audioPath}
          renderJob={renderJob}
          onOpenImageUpload={() => setUploadModalMode("images")}
          onRemoveImage={removeImage}
          onRerollLayout={handleRerollAutoLayout}
          onSwitchToManual={() => setWorkflowMode("manual")}
          onStartRender={handleStartRender}
          onOpenRenderModal={() => setShowRenderModal(true)}
        />
      ) : (
      <div
        className={`workspace ${isFullscreen ? "fullscreen" : ""}`}
      >
        {/* 左栏：支持长按拖拽自动滚动 + 置顶/置底 */}
        {!isFullscreen && (
          <aside className="sidebar">
            <div className="sidebar-header">
              <span>图片序列 ({images.length})</span>
              <span style={{ color: "var(--accent)" }}>
                已标 {calibratedCount}/{images.length}
              </span>
            </div>
            <div className="thumb-list" ref={thumbListRef}>
              {images.map((im, idx) => {
                const isNonLoopLast = !loop && idx === images.length - 1;
                const isActive = idx === activeTransitionIdx;
                const nextNum = ((idx + 1) % images.length) + 1;
                const done = Boolean(calibratedByPath[im.path]);
                const isOverTop = dragOverInfo?.idx === idx && dragOverInfo.pos === "top";
                const isOverBot = dragOverInfo?.idx === idx && dragOverInfo.pos === "bottom";

                return (
                  <div
                    key={im.path}
                    draggable
                    onDragStart={() => setDragIdx(idx)}
                    onDragOver={handleThumbDragOver(idx)}
                    onDrop={handleThumbDrop(idx)}
                    onDragEnd={() => {
                      setDragIdx(null);
                      setDragOverInfo(null);
                    }}
                    className={`thumb-card ${isActive ? "active" : ""} ${
                      dragIdx === idx ? "dragging" : ""
                    } ${isOverTop ? "drag-over-top" : ""} ${isOverBot ? "drag-over-bottom" : ""}`}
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
                          <span>终点图</span>
                        ) : (
                          <>
                            {done ? <CheckCircle2 size={11} /> : <Circle size={11} />}
                            <span>嵌进 #{String(nextNum).padStart(2, "0")}</span>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="thumb-actions" onClick={(e) => e.stopPropagation()}>
                      <button
                        className="ghost"
                        disabled={idx === 0}
                        onClick={() => reorderImages(idx, 0)}
                        title="一键置顶"
                      >
                        <ArrowUpToLine size={11} />
                      </button>
                      <button
                        className="ghost"
                        disabled={idx === 0}
                        onClick={() => reorderImages(idx, idx - 1)}
                        title="上移一位"
                      >
                        <ArrowUp size={11} />
                      </button>
                      <button
                        className="ghost"
                        disabled={idx === images.length - 1}
                        onClick={() => reorderImages(idx, images.length - 1)}
                        title="一键置底"
                      >
                        <ArrowDownToLine size={11} />
                      </button>
                      <button
                        className="ghost"
                        disabled={idx === images.length - 1}
                        onClick={() => reorderImages(idx, idx + 1)}
                        title="下移一位"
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
        )}

        {/* 中央画布 / 实时预览 */}
        {mode === "calibrate" ? (
          <CalibrationCanvas
            bgImage={bgImage}
            fgImage={fgImage}
            bgIndex={bgIndex}
            fgIndex={fgIndex}
            targetRatio={targetRatio}
            box={currentBox}
            isFullscreen={isFullscreen}
            onToggleFullscreen={() => setIsFullscreen((v) => !v)}
            canUndo={historyPast.length > 0}
            canRedo={historyFuture.length > 0}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onChangeBoxLive={handleChangeBoxLive}
            onCommitBox={handleCommitBox}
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

        {/* 右栏：专业手动模式完整参数与渲染 */}
        {!isFullscreen && (
          <aside className="inspector">
            <div className="section-card">
              <div className="section-title">
                <span>小图精确数值</span>
                <span style={{ color: "var(--accent)", fontSize: 11 }}>
                  {images.length >= 2
                    ? `小图#${String(fgIndex + 1).padStart(2, "0")} → 大图#${String(
                        bgIndex + 1
                      ).padStart(2, "0")}`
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
                      handleCommitBox({ ...currentBox, x: Number(e.target.value) / 100 })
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
                      handleCommitBox({ ...currentBox, y: Number(e.target.value) / 100 })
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
                      handleCommitBox({ ...currentBox, scale: Number(e.target.value) / 100 })
                    }
                  />
                </div>
              </div>
            </div>

            <div className="section-card">
              <div className="section-title">
                <span>抽帧与闭环</span>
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
                <label>抽帧节奏</label>
                <select
                  value={holdFrames}
                  onChange={(e) => setHoldFrames(Number(e.target.value))}
                >
                  <option value={3}>一拍三 (10 fps)</option>
                  <option value={4}>一拍四 (7.5 fps · 推荐)</option>
                  <option value={5}>一拍五 (6 fps · 极狠)</option>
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

            <div className="section-card">
              <div className="section-title">
                <span>背景音乐 (BGM)</span>
                <button className="ghost" onClick={() => setUploadModalMode("audio")}>
                  <Music size={12} /> 选音频 / 视频
                </button>
              </div>

              {activePreset && (
                <button
                  onClick={() => applyBuiltInPreset(images, false)}
                  style={{ width: "100%", justifyContent: "center", fontSize: 11 }}
                >
                  <Sparkles size={12} color="#f59e0b" /> 套用内置爆款神曲 (15精准鼓点)
                </button>
              )}

              {audioPath ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <div className="hint-text" style={{ wordBreak: "break-all" }}>
                    已载入：{audioName || audioPath.split(/[\\/]/).pop()} ({audioDuration.toFixed(2)}s)
                  </div>
                  <audio
                    ref={bgmPreviewAudioRef}
                    controls
                    src={audioStreamUrl(audioPath)}
                    style={{ width: "100%", height: 32 }}
                  />
                </div>
              ) : (
                <div className="hint-text">可选：拖入 MP3 或 MP4 自动提取音轨</div>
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
                    onChange={(e) =>
                      setUniformSecPerShot(Math.max(0.3, Number(e.target.value)))
                    }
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
                          : `第 ${String(idx + 1).padStart(2, "0")} 张`}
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
                    <span style={{ color: "var(--accent)" }}>总结束(s)</span>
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

            <div className="section-card">
              <div className="section-title">
                <span>导出成片</span>
                <span style={{ fontSize: 11, color: "var(--muted)" }}>
                  {outDims.width}×{outDims.height}
                </span>
              </div>

              <div className="field-row">
                <label>分辨率</label>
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
                  style={{ width: 150 }}
                />
              </div>

              <button
                className="primary"
                style={{ width: "100%", justifyContent: "center", padding: "9px 12px" }}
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
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        style={{ flex: 1, justifyContent: "center" }}
                        onClick={() => setShowRenderModal(true)}
                      >
                        <Play size={12} /> 观看 / 下载
                      </button>
                      <button
                        onClick={() =>
                          openFolderInExplorer(renderJob.result!.output_path).catch(() => {})
                        }
                        title="在系统资源管理器中打开所在文件夹"
                      >
                        <FolderOpen size={12} />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </aside>
        )}
      </div>
      )}

      {/* 拖拽上传弹窗（图片 / BGM 通用） */}
      {uploadModalMode && (
        <UploadModal
          mode={uploadModalMode}
          hasExistingFolder={!showHome && Boolean(folderPath && images.length > 0)}
          defaultFolderInput={folderPath}
          onClose={() => setUploadModalMode(null)}
          onUploadImages={handleUploadImages}
          onUploadAudio={handleUploadAudio}
          onBrowseFolder={handleBrowseFolder}
          onScanFolderPath={handleScanFolderPath}
        />
      )}

      {/* 渲染完成：播放、全屏观看、下载与打开文件夹弹窗 */}
      {showRenderModal && renderJob && renderJob.status === "done" && (
        <RenderResultModal job={renderJob} onClose={() => setShowRenderModal(false)} />
      )}
    </div>
  );
}
