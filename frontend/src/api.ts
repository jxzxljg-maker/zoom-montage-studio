import type { PipBox } from "@zoom-montage/core";

export interface ScannedImage {
  name: string;
  path: string;
  width: number;
  height: number;
  ratio: number;
}

export interface ProjectData {
  version: number;
  aspectPresetId: string;
  customRatioW: number;
  customRatioH: number;
  loop: boolean;
  holdFrames: number;
  stillBeats: number;
  timingMode: "uniform" | "bgm_fit" | "custom";
  uniformSecPerShot: number;
  beatTimes: number[];
  endTime: number;
  audioPath: string;
  audioDuration: number;
  outputWidth: number;
  outputFilename: string;
  orderPaths: string[];
  excludedPaths?: string[];
  boxesByPath: Record<string, PipBox>;
  calibratedByPath: Record<string, boolean>;
}

export interface RecentProjectItem {
  name: string;
  folder_path: string;
  cover_path?: string;
  image_count: number;
  calibrated_count: number;
  updated_at: string;
}

export interface MusicPreset {
  id: string;
  name: string;
  recommended_images: number;
  audio_path: string;
  audio_name: string;
  duration: number;
  hold_frames: number;
  still_beats: number;
  beat_times: number[];
  end_time: number;
}

export interface ScanResponse {
  folder_path: string;
  images: ScannedImage[];
  added_paths?: string[];
  saved_project: ProjectData | null;
}

export interface RenderStatusResponse {
  job_id: string;
  status: "running" | "done" | "error";
  progress: number;
  message: string;
  result: {
    output_path: string;
    width: number;
    height: number;
    fps: number;
    frames: number;
    duration: number;
    size_bytes: number;
  } | null;
  error: string | null;
}

export function thumbUrl(path: string, maxW = 1280): string {
  return `/api/thumb?path=${encodeURIComponent(path)}&max_w=${maxW}`;
}

export function audioStreamUrl(path: string): string {
  return `/api/audio/stream?path=${encodeURIComponent(path)}`;
}

export function renderedVideoUrl(jobId: string, download = false): string {
  return `/api/render/video/${encodeURIComponent(jobId)}${download ? "?download=1" : ""}`;
}

export async function browseFolder(): Promise<string> {
  const res = await fetch("/api/browse-folder", { method: "POST" });
  if (!res.ok) throw new Error("打开文件夹选择窗口失败");
  const data = await res.json();
  return data.path || "";
}

export async function getRecentProjects(): Promise<RecentProjectItem[]> {
  const res = await fetch("/api/recent-projects");
  if (!res.ok) return [];
  const data = await res.json();
  return data.projects || [];
}

export async function getPresets(): Promise<MusicPreset[]> {
  const res = await fetch("/api/presets");
  if (!res.ok) return [];
  const data = await res.json();
  return data.presets || [];
}

export async function uploadImages(files: File[], folderPath = ""): Promise<ScanResponse> {
  const fd = new FormData();
  for (const f of files) fd.append("files", f);
  fd.append("folder_path", folderPath);
  const res = await fetch("/api/upload-images", { method: "POST", body: fd });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "上传图片失败");
  }
  return res.json();
}

export async function uploadAudio(
  file: File,
  folderPath = ""
): Promise<{ path: string; filename: string; duration: number }> {
  const fd = new FormData();
  fd.append("file", file);
  fd.append("folder_path", folderPath);
  const res = await fetch("/api/upload-audio", { method: "POST", body: fd });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "上传音视频失败");
  }
  return res.json();
}

export async function scanFolder(folderPath: string): Promise<ScanResponse> {
  const res = await fetch("/api/scan-folder", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ folder_path: folderPath }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "扫描文件夹失败");
  }
  return res.json();
}

export async function saveProject(folderPath: string, data: ProjectData): Promise<void> {
  const res = await fetch("/api/project/save", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ folder_path: folderPath, data }),
  });
  if (!res.ok) throw new Error("保存工程失败");
}

export async function openFolderInExplorer(path: string): Promise<void> {
  const res = await fetch("/api/open-folder", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path }),
  });
  if (!res.ok) throw new Error("打开系统文件夹失败");
}

export async function startRender(payload: {
  folder_path: string;
  image_paths: string[];
  boxes: PipBox[];
  target_width: number;
  target_ratio: number;
  beat_times: number[];
  end_time: number;
  fps: number;
  hold_frames: number;
  still_beats: number;
  loop: boolean;
  audio_path?: string;
  output_filename: string;
}): Promise<{ job_id: string; output_path: string }> {
  const res = await fetch("/api/render/start", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "启动渲染失败");
  }
  return res.json();
}

export async function getRenderStatus(jobId: string): Promise<RenderStatusResponse> {
  const res = await fetch(`/api/render/status/${encodeURIComponent(jobId)}`);
  if (!res.ok) throw new Error("获取渲染进度失败");
  return res.json();
}
