import React, { useRef, useState } from "react";
import { FolderOpen, ImagePlus, Music, Upload, X } from "lucide-react";

interface UploadModalProps {
  mode: "images" | "audio";
  hasExistingFolder: boolean;
  defaultFolderInput: string;
  onClose: () => void;
  onUploadImages: (files: File[]) => Promise<void>;
  onUploadAudio: (file: File) => Promise<void>;
  onBrowseFolder: () => Promise<void>;
  onScanFolderPath: (path: string) => Promise<void>;
}

export const UploadModal: React.FC<UploadModalProps> = ({
  mode,
  hasExistingFolder,
  defaultFolderInput,
  onClose,
  onUploadImages,
  onUploadAudio,
  onBrowseFolder,
  onScanFolderPath,
}) => {
  const [tab, setTab] = useState<"upload" | "folder">("upload");
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [pathText, setPathText] = useState(defaultFolderInput);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setBusy(true);
    setErr("");
    try {
      const arr = Array.from(fileList);
      if (mode === "images") {
        await onUploadImages(arr);
      } else {
        await onUploadAudio(arr[0]);
      }
      onClose();
    } catch (e: any) {
      setErr(e.message || "上传失败，请重试");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600 }}>
            {mode === "images" ? <ImagePlus size={16} color="#f59e0b" /> : <Music size={16} color="#f59e0b" />}
            <span>{mode === "images" ? (hasExistingFolder ? "添加 / 导入图片" : "导入图片素材") : "上传 BGM 音频或参考视频"}</span>
          </div>
          <button className="ghost" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        {mode === "images" && (
          <div className="modal-tabs">
            <button
              className={tab === "upload" ? "active" : ""}
              onClick={() => setTab("upload")}
            >
              拖拽 / 选择图片
            </button>
            <button
              className={tab === "folder" ? "active" : ""}
              onClick={() => setTab("folder")}
            >
              本地 / NAS 文件夹
            </button>
          </div>
        )}

        <div className="modal-body">
          {tab === "upload" || mode === "audio" ? (
            <div
              className={`dropzone ${dragging ? "dragging" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                handleFiles(e.dataTransfer.files);
              }}
            >
              <Upload size={34} color={dragging ? "#fbbf24" : "#8b95a8"} />
              <div style={{ fontSize: 14, fontWeight: 600 }}>
                {busy
                  ? "正在上传并解析..."
                  : mode === "images"
                  ? "将图片拖拽至此区域"
                  : "将 MP3 / WAV / MP4 拖拽至此区域"}
              </div>
              <div className="hint-text">- 或 -</div>
              <button
                className="primary"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
              >
                {mode === "images" ? "从本地添加图片" : "从本地选择音频 / 视频"}
              </button>
              <div className="hint-text">
                {mode === "images"
                  ? hasExistingFolder
                    ? "新拖入的图片会自动保存到当前项目文件夹并追加到序列末尾"
                    : "支持多选 JPG / PNG / WEBP，系统会自动为你建好工作区文件夹"
                  : "支持 MP3 / WAV / M4A，也支持直接拖入 MP4/MOV 视频自动提取音轨"}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                multiple={mode === "images"}
                accept={
                  mode === "images"
                    ? "image/jpeg,image/png,image/webp,image/bmp"
                    : "audio/*,video/mp4,video/quicktime,.mp3,.wav,.m4a,.mp4,.mov"
                }
                style={{ display: "none" }}
                onChange={(e) => handleFiles(e.target.files)}
              />
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 12, padding: "12px 0" }}>
              <div className="hint-text">
                如果你已经在硬盘或 NAS 里整理好了整个文件夹，可以直接扫描导入（原图不复制，秒开预览）：
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  type="text"
                  style={{ flex: 1 }}
                  placeholder="粘贴本地或 NAS 文件夹路径，例如 Y:\5ai自媒体\..."
                  value={pathText}
                  onChange={(e) => setPathText(e.target.value)}
                  onKeyDown={async (e) => {
                    if (e.key === "Enter" && pathText.trim()) {
                      setBusy(true);
                      setErr("");
                      try {
                        await onScanFolderPath(pathText);
                        onClose();
                      } catch (ex: any) {
                        setErr(ex.message || "扫描失败");
                      } finally {
                        setBusy(false);
                      }
                    }
                  }}
                />
                <button
                  className="primary"
                  disabled={busy || !pathText.trim()}
                  onClick={async () => {
                    setBusy(true);
                    setErr("");
                    try {
                      await onScanFolderPath(pathText);
                      onClose();
                    } catch (ex: any) {
                      setErr(ex.message || "扫描失败");
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  扫描导入
                </button>
              </div>
              <div>
                <button
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    setErr("");
                    try {
                      await onBrowseFolder();
                      onClose();
                    } catch (ex: any) {
                      setErr(ex.message || "打开目录弹窗失败");
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <FolderOpen size={14} /> 打开系统文件夹选择窗口
                </button>
              </div>
            </div>
          )}

          {err && (
            <div style={{ color: "#fca5a5", fontSize: 12, marginTop: 10 }}>{err}</div>
          )}
        </div>
      </div>
    </div>
  );
};
