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
          <div className="modal-title">
            <CheckCircle2 size={15} strokeWidth={1.8} color="var(--success)" />
            <span>导出完成</span>
            <span className="section-meta tabular" style={{ marginLeft: 4 }}>
              {width}×{height} · {duration}s · {sizeMB} MB
            </span>
          </div>
          <button className="ghost icon-btn" onClick={onClose} title="关闭">
            <X size={15} />
          </button>
        </div>

        <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="video-preview-box">
            <video
              src={renderedVideoUrl(job.job_id, false)}
              controls
              autoPlay
              loop
              style={{ width: "100%", maxHeight: "64vh", display: "block", background: "#000" }}
            />
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              flexWrap: "wrap",
            }}
          >
            <div
              className="hint-text"
              title={output_path}
              style={{
                flex: 1,
                minWidth: 180,
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {output_path}
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={() => openFolderInExplorer(output_path).catch(() => {})}>
                <FolderOpen size={13} strokeWidth={1.75} /> 打开位置
              </button>
              <a
                href={renderedVideoUrl(job.job_id, true)}
                download
                className="btn-link primary"
              >
                <Download size={13} strokeWidth={1.8} /> 下载
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
