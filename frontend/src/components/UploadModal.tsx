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
          <div className="modal-title">
            {mode === "images" ? (
              <ImagePlus size={15} strokeWidth={1.8} color="var(--accent)" />
            ) : (
              <Music size={15} strokeWidth={1.8} color="var(--accent)" />
            )}
            <span>
              {mode === "images"
                ? hasExistingFolder
                  ? "追加图片"
                  : "导入图片"
                : "导入音频 / 视频"}
            </span>
          </div>
          <button className="ghost icon-btn" onClick={onClose} title="关闭">
            <X size={15} />
          </button>
        </div>

        <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {mode === "images" && (
            <div className="segmented" style={{ alignSelf: "flex-start" }}>
              <button
                className={tab === "upload" ? "active" : ""}
                onClick={() => setTab("upload")}
              >
                拖拽 / 选择
              </button>
              <button
                className={tab === "folder" ? "active" : ""}
                onClick={() => setTab("folder")}
              >
                本地 / NAS 路径
              </button>
            </div>
          )}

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
              <Upload
                size={28}
                strokeWidth={1.5}
                color={dragging ? "var(--accent)" : "var(--text-secondary)"}
              />
              <div style={{ fontSize: 14, fontWeight: 500, color: "var(--text)" }}>
                {busy
                  ? "正在导入..."
                  : mode === "images"
                  ? "拖入图片至此"
                  : "拖入音频或视频至此"}
              </div>
              <button
                className="primary"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
                style={{ padding: "8px 18px" }}
              >
                {mode === "images" ? "选择图片" : "选择文件"}
              </button>
              <div className="hint-text">
                {mode === "images"
                  ? "JPG / PNG / WEBP"
                  : "MP3 / WAV / M4A / MP4 / MOV（视频自动抽音轨）"}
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
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  type="text"
                  style={{ flex: 1 }}
                  placeholder="粘贴本地或 NAS 文件夹路径..."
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
                  扫描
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
                  <FolderOpen size={13} strokeWidth={1.75} /> 浏览文件夹
                </button>
              </div>
            </div>
          )}

          {err && <div style={{ color: "var(--danger)", fontSize: 12 }}>{err}</div>}
        </div>
      </div>
    </div>
  );
};
