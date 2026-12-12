/**
 * @zoom-montage/core
 * 纯 TypeScript 无限画中画（Infinite Zoom-Out / Droste）核心数学与调度引擎。
 * 零 DOM 依赖，可直接复用于 Web Canvas、Node.js 或微信/抖音/小红书小程序 Canvas 2D。
 */

export interface PipBox {
  /** 左上角归一化 X (0 ~ 1 - scale) */
  x: number;
  /** 左上角归一化 Y (0 ~ 1 - scale) */
  y: number;
  /** 等比缩放比例 (0.01 ~ 0.95)，宽高相对画布的比例相同 */
  scale: number;
}

export interface AspectRatioPreset {
  id: string;
  label: string;
  width: number;
  height: number;
}

export const ASPECT_RATIO_PRESETS: AspectRatioPreset[] = [
  { id: "auto", label: "自动跟随首图", width: 0, height: 0 },
  { id: "19.5:9", label: "19.5:9 电影宽屏", width: 19.5, height: 9 },
  { id: "2.39:1", label: "2.39:1 变形宽银幕", width: 2.39, height: 1 },
  { id: "16:9", label: "16:9 标准横屏", width: 16, height: 9 },
  { id: "3:2", label: "3:2 相机画幅", width: 3, height: 2 },
  { id: "9:16", label: "9:16 竖屏短视频", width: 9, height: 16 },
  { id: "1:1", label: "1:1 方形", width: 1, height: 1 },
];

export interface LayerRect {
  /** 对应的图片索引 (0 ~ count - 1) */
  imageIndex: number;
  /** 在画布上的归一化矩形坐标 */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FrameScheduleItem {
  /** 当前过渡阶段索引 (0 ~ transitions - 1) */
  stageIndex: number;
  /** 阶段内缩放进度 p in [0, 1] */
  progress: number;
}

export interface CoverCropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

/**
 * 约束 PipBox 合法范围，确保小图不会超出画布边界且 scale 处于安全区间
 */
export function clampPipBox(box: PipBox, minScale = 0.015, maxScale = 0.92): PipBox {
  const scale = Math.max(minScale, Math.min(maxScale, box.scale));
  const maxPos = Math.max(0, 1 - scale);
  const x = Math.max(0, Math.min(maxPos, box.x));
  const y = Math.max(0, Math.min(maxPos, box.y));
  return { x, y, scale };
}

/**
 * 计算源图在目标比例下的居中 Cover 裁切区域（避免不同比例原图产生黑边）
 */
export function computeCoverCrop(
  srcWidth: number,
  srcHeight: number,
  targetRatio: number
): CoverCropRect {
  const srcRatio = srcWidth / srcHeight;
  if (Math.abs(srcRatio - targetRatio) < 1e-4) {
    return { sx: 0, sy: 0, sw: srcWidth, sh: srcHeight };
  }
  if (srcRatio > targetRatio) {
    // 源图更宽，裁切左右
    const sw = srcHeight * targetRatio;
    const sx = (srcWidth - sw) / 2;
    return { sx, sy: 0, sw, sh: srcHeight };
  } else {
    // 源图更高，裁切上下
    const sh = srcWidth / targetRatio;
    const sy = (srcHeight - sh) / 2;
    return { sx: 0, sy, sw: srcWidth, sh };
  }
}

/**
 * 根据输出宽度与目标比例计算严格偶数的视频分辨率（H.264 要求宽高为偶数）
 */
export function computeEvenDimensions(
  targetWidth: number,
  targetRatio: number
): { width: number; height: number } {
  const w = Math.max(2, Math.round(targetWidth / 2) * 2);
  const h = Math.max(2, Math.round(w / targetRatio / 2) * 2);
  return { width: w, height: h };
}

/**
 * 计算某一过渡阶段 (stageIndex, progress) 下，从最外层背景到最内层嵌套的所有可见图层矩形。
 *
 * 约定：
 * - `boxes[k]` 表示第 `k` 张图嵌在第 `(k + 1) % n` 张图里的位置与比例。
 * - `progress = 0` 时，第 `k` 张图严丝合缝铺满屏幕 `[0, 1] x [0, 1]`。
 * - `progress = 1` 时，第 `(k + 1) % n` 张图严丝合缝铺满屏幕，且第 `k` 张图恰好落于 `boxes[k]`。
 */
export function computeNestedLayers(
  imageCount: number,
  boxes: PipBox[],
  stageIndex: number,
  progress: number,
  options?: {
    loop?: boolean;
    maxDepth?: number;
    minVisibleScale?: number;
  }
): LayerRect[] {
  if (imageCount === 0) return [];
  if (imageCount === 1) {
    return [{ imageIndex: 0, x: 0, y: 0, w: 1, h: 1 }];
  }

  const loop = options?.loop ?? true;
  const maxDepth = options?.maxDepth ?? 6;
  const minVisibleScale = options?.minVisibleScale ?? 0.0015;

  const n = imageCount;
  const k = ((stageIndex % n) + n) % n;
  const nextK = (k + 1) % n;
  const boxK = clampPipBox(boxes[k] ?? { x: 0.72, y: 0.14, scale: 0.18 });
  const rk = boxK.scale;

  // 指数空间插值：p=0 -> S=1/rk，p=1 -> S=1
  const S = Math.pow(rk, progress - 1);
  const pxRatio = boxK.x / (1 - rk);
  const pyRatio = boxK.y / (1 - rk);

  let rx = pxRatio * (1 - S);
  let ry = pyRatio * (1 - S);
  let rw = S;
  let rh = S;

  const layers: LayerRect[] = [];

  // 如果 p > 0（或需要底图），放入外层大图 nextK
  if (progress > 1e-6) {
    layers.push({ imageIndex: nextK, x: rx, y: ry, w: rw, h: rh });
  }

  // 递归向内放入 k, k-1, k-2 ...
  let idx = k;
  for (let depth = 0; depth < maxDepth; depth++) {
    const b = clampPipBox(boxes[idx] ?? { x: 0.72, y: 0.14, scale: 0.18 });
    rx = rx + rw * b.x;
    ry = ry + rh * b.y;
    rw = rw * b.scale;
    rh = rh * b.scale;

    if (rw < minVisibleScale) break;
    layers.push({ imageIndex: idx, x: rx, y: ry, w: rw, h: rh });

    if (!loop && idx === 0) {
      // 非闭环模式下，第 0 张图内部不再嵌套最后一张
      break;
    }
    idx = (idx - 1 + n) % n;
  }

  return layers;
}

/**
 * 构建一拍 N（如一拍三/一拍四/一拍五）纯抽帧时间轴。
 *
 * @param beatTimesSec 每个卡点（满屏停留起点）的时间戳（秒），长度 = 过渡次数 + 1（或闭环时为 N + 1）
 * @param endTimeSec 视频总结束时间（秒）
 * @param fps 输出帧率（默认 30）
 * @param holdFrames 每拍保持帧数（3=一拍三 10fps，4=一拍四 7.5fps，5=一拍五 6fps）
 * @param stillBeats 每张满屏停留拍数（默认 2 拍）
 * @param loop 是否首尾闭环（闭环时最后一拍落回第 0 张满屏）
 * @param imageCount 图片总数
 */
export function buildStepFrameSchedule(params: {
  beatTimesSec: number[];
  endTimeSec: number;
  fps?: number;
  holdFrames?: number;
  stillBeats?: number;
  loop?: boolean;
  imageCount: number;
}): FrameScheduleItem[] {
  const {
    beatTimesSec,
    endTimeSec,
    fps = 30,
    holdFrames = 4,
    stillBeats = 2,
    loop = true,
    imageCount,
  } = params;

  if (imageCount <= 0 || beatTimesSec.length === 0) return [];

  const beatFrames = beatTimesSec.map((t) => Math.max(0, Math.round(t * fps)));
  const endFrame = Math.max(
    beatFrames[beatFrames.length - 1] + holdFrames * stillBeats,
    Math.round(endTimeSec * fps)
  );

  const transitions = loop ? imageCount : Math.max(0, imageCount - 1);
  const schedule: FrameScheduleItem[] = [];

  for (let s = 0; s < transitions; s++) {
    const fStart = beatFrames[s] ?? Math.round((s * endFrame) / Math.max(1, transitions));
    const fEnd =
      beatFrames[s + 1] ?? Math.round(((s + 1) * endFrame) / Math.max(1, transitions));
    const totalF = Math.max(1, fEnd - fStart);

    const stillF = Math.min(stillBeats * holdFrames, totalF);
    const zoomF = Math.max(0, totalF - stillF);

    for (let i = 0; i < stillF; i++) {
      schedule.push({ stageIndex: s % imageCount, progress: 0 });
    }

    if (zoomF > 0) {
      const nSteps = Math.max(1, Math.ceil(zoomF / holdFrames));
      for (let z = 0; z < zoomF; z++) {
        const stepIdx = Math.min(nSteps, Math.floor(z / holdFrames) + 1);
        const p = stepIdx / (nSteps + 1);
        schedule.push({ stageIndex: s % imageCount, progress: p });
      }
    }
  }

  // 结尾停留：闭环回到 0 号满屏，非闭环停在最后一张满屏
  const tailStart = schedule.length;
  const tailTargetStage = loop ? 0 : Math.max(0, imageCount - 1);
  const tailFrames = Math.max(holdFrames * stillBeats, endFrame - tailStart);
  for (let i = 0; i < tailFrames; i++) {
    schedule.push({ stageIndex: tailTargetStage, progress: 0 });
  }

  return schedule;
}

/**
 * 为「全自动一键成片」生成防挡脸、四角交替错位的小图坐标序列。
 * 避开正中央常见人像主体区，确保相邻两张小图不落在同一角落。
 */
export function generateAutoPipBoxes(count: number, seed = 2026): PipBox[] {
  // 8 个避开正中央人像的黄金留白锚点：左上 -> 右下 -> 左下 -> 右上 交替错位
  const anchors: Array<{ x: number; y: number; scale: number }> = [
    { x: 0.07, y: 0.11, scale: 0.19 }, // 左上
    { x: 0.72, y: 0.67, scale: 0.19 }, // 右下
    { x: 0.08, y: 0.66, scale: 0.18 }, // 左下
    { x: 0.73, y: 0.12, scale: 0.19 }, // 右上
    { x: 0.09, y: 0.38, scale: 0.17 }, // 左中偏上
    { x: 0.74, y: 0.39, scale: 0.17 }, // 右中偏下
    { x: 0.15, y: 0.13, scale: 0.18 }, // 偏左上
    { x: 0.68, y: 0.64, scale: 0.18 }, // 偏右下
  ];

  // 简单可复现伪随机，方便用户点击「换一批随机排版」
  let s = Math.abs(Math.floor(seed)) || 1;
  const rand = () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };

  const boxes: PipBox[] = [];
  for (let i = 0; i < count; i++) {
    const a = anchors[i % anchors.length];
    const jitterX = (rand() - 0.5) * 0.05;
    const jitterY = (rand() - 0.5) * 0.05;
    const jitterS = (rand() - 0.5) * 0.03;
    boxes.push(
      clampPipBox({
        x: a.x + jitterX,
        y: a.y + jitterY,
        scale: a.scale + jitterS,
      })
    );
  }
  return boxes;
}

/**
 * 将内置音乐模板的鼓点列表适配到任意张数照片：
 * - 若张数恰好匹配模板（如 14 张闭环对应 15 个鼓点），100% 精准套用原鼓点；
 * - 若张数不同，按整首歌有效时长均匀映射到对应过渡次数。
 */
export function adaptPresetBeats(
  presetBeats: number[],
  presetEndTime: number,
  imageCount: number,
  loop: boolean
): { beatTimes: number[]; endTime: number } {
  const transitions = loop ? imageCount : Math.max(1, imageCount - 1);
  if (presetBeats.length === transitions + 1) {
    return { beatTimes: [...presetBeats], endTime: presetEndTime };
  }
  const usable = Math.max(1, presetEndTime - 0.27);
  const step = usable / transitions;
  const beatTimes = Array.from({ length: transitions + 1 }, (_, i) =>
    Number((i * step).toFixed(3))
  );
  return { beatTimes, endTime: presetEndTime };
}
