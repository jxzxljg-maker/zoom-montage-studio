import React from "react";
import { CheckCircle2, Download, FolderOpen, X } from "lucide-react";
import { openFolderInExplorer, renderedVideoUrl, type RenderStatusResponse } from "../api";

interface RenderResultModalProps {
  job: RenderStatusResponse;
  onClose: () => void;
}

export const RenderResultModal: React.FC<RenderResultModalProps> = ({ job, onClose }) => {
  if (!job.result) return null;
  const { output_path, width, height, duration, size_bytes } = job.result;
  const sizeMB = (size_bytes / 1024 / 1024).toFixed(1);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card modal-wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600 }}>
            <CheckCircle2 size={16} color="#22c55e" />
            <span>高清成片渲染完成</span>
            <span style={{ fontSize: 11, color: "var(--muted)", fontWeight: 400 }}>
              {width}×{height} · {duration}s · {sizeMB} MB
            </span>
          </div>
          <button className="ghost" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div className="video-preview-box">
            <video
              src={renderedVideoUrl(job.job_id, false)}
              controls
              autoPlay
              loop
              style={{ width: "100%", maxHeight: "62vh", borderRadius: 6, background: "#000" }}
            />
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              flexWrap: "wrap",
            }}
          >
            <div className="hint-text" style={{ flex: 1, minWidth: 200, wordBreak: "break-all" }}>
              保存位置：{output_path}
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                onClick={() => openFolderInExplorer(output_path).catch(() => {})}
              >
                <FolderOpen size={14} /> 打开所在文件夹
              </button>
              <a
                href={renderedVideoUrl(job.job_id, true)}
                download
                className="btn-link primary"
              >
                <Download size={14} /> 下载视频
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
