import React from "react";
import { ASPECT_RATIO_PRESETS, type PipBox } from "@zoom-montage/core";
import {
  Film,
  FolderOpen,
  ImagePlus,
  Play,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  audioStreamUrl,
  openFolderInExplorer,
  thumbUrl,
  type MusicPreset,
  type RenderStatusResponse,
  type ScannedImage,
} from "../api";
import { PreviewPlayer } from "./PreviewPlayer";

interface AutoModeWorkspaceProps {
  images: ScannedImage[];
  boxes: PipBox[];
  targetRatio: number;
  aspectPresetId: string;
  onChangeAspectPresetId: (id: string) => void;
  preset: MusicPreset | null;
  beatTimes: number[];
  endTime: number;
  holdFrames: number;
  stillBeats: number;
  loop: boolean;
  audioPath: string;
  renderJob: RenderStatusResponse | null;
  onOpenImageUpload: () => void;
  onRemoveImage: (idx: number) => void;
  onRerollLayout: () => void;
  onSwitchToManual: () => void;
  onStartRender: () => void;
  onOpenRenderModal: () => void;
}

export const AutoModeWorkspace: React.FC<AutoModeWorkspaceProps> = ({
  images,
  boxes,
  targetRatio,
  aspectPresetId,
  onChangeAspectPresetId,
  preset,
  beatTimes,
  endTime,
  holdFrames,
  stillBeats,
  loop,
  audioPath,
  renderJob,
  onOpenImageUpload,
  onRemoveImage,
  onRerollLayout,
  onSwitchToManual,
  onStartRender,
  onOpenRenderModal,
}) => {
  return (
    <div className="auto-workspace">
      <aside className="auto-panel">
        <div
          className="inspector-section"
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "12px 16px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 7, fontWeight: 600, fontSize: 13 }}>
            <Sparkles size={14} strokeWidth={1.8} color="var(--accent)" />
            <span>全自动</span>
          </div>
          <button className="ghost" onClick={onSwitchToManual} title="带着当前排版转入手动精调">
            <SlidersHorizontal size={12} strokeWidth={1.75} /> 手动微调
          </button>
        </div>

        {/* 素材 */}
        <div className="inspector-section">
          <div className="section-title">
            <span>
              素材 <span className="section-meta tabular">{images.length}</span>
            </span>
            <button onClick={onOpenImageUpload}>
              <ImagePlus size={12} strokeWidth={1.75} />
              {images.length > 0 ? "追加" : "导入"}
            </button>
          </div>

          {images.length > 0 ? (
            <div className="auto-grid">
              {images.map((im, idx) => (
                <div key={im.path} className="auto-thumb">
                  <img src={thumbUrl(im.path, 200)} alt={im.name} />
                  <span className="thumb-idx tabular">{idx + 1}</span>
                  {images.length > 2 && (
                    <button
                      className="auto-thumb-del"
                      onClick={() => onRemoveImage(idx)}
                      title="移除"
                    >
                      <Trash2 size={10} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="hint-text">推荐 14 张，任意张数均可自动适配</div>
          )}
        </div>

        {/* 配乐与排版 */}
        <div className="inspector-section">
          <div className="section-title">
            <span>配乐与排版</span>
          </div>

          <div className="field-row">
            <label>画幅</label>
            <select
              value={aspectPresetId}
              onChange={(e) => onChangeAspectPresetId(e.target.value)}
            >
              {ASPECT_RATIO_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          {preset ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ fontSize: 12, color: "var(--text)", fontWeight: 500 }}>
                {preset.name}
              </div>
              <audio
                className="dark-audio"
                controls
                src={audioStreamUrl(preset.audio_path)}
              />
            </div>
          ) : (
            <div className="hint-text">加载内置配乐...</div>
          )}

          <button
            onClick={onRerollLayout}
            disabled={images.length < 2}
            style={{ width: "100%", justifyContent: "center", padding: "8px 12px" }}
          >
            <Shuffle size={13} strokeWidth={1.75} /> 换一批排版
          </button>
        </div>

        {/* 导出 */}
        <div className="inspector-section">
          <div className="section-title">
            <span>导出</span>
            <span className="section-meta">2K</span>
          </div>

          <button
            className="primary"
            style={{ width: "100%", justifyContent: "center", padding: "10px 14px", fontSize: 13 }}
            disabled={images.length < 2 || renderJob?.status === "running"}
            onClick={onStartRender}
          >
            <Film size={14} strokeWidth={1.8} />
            {renderJob?.status === "running"
              ? `导出中 ${renderJob.progress}%`
              : "导出 2K 成片"}
          </button>

          {renderJob && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div className="progress-bar">
                <div className="progress-fill" style={{ width: `${renderJob.progress}%` }} />
              </div>
              <div className="hint-text">{renderJob.message}</div>
              {renderJob.status === "done" && renderJob.result && (
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    className="primary"
                    style={{ flex: 1, justifyContent: "center" }}
                    onClick={onOpenRenderModal}
                  >
                    <Play size={12} /> 播放 / 下载
                  </button>
                  <button
                    className="icon-btn"
                    onClick={() =>
                      openFolderInExplorer(renderJob.result!.output_path).catch(() => {})
                    }
                    title="打开所在文件夹"
                  >
                    <FolderOpen size={13} />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </aside>

      {/* 右侧：大图实时效果预览 */}
      {images.length < 2 ? (
        <div className="stage-center">
          <div className="stage-viewport">
            <div className="empty-state">
              <div className="empty-state-icon">
                <Sparkles size={22} strokeWidth={1.75} />
              </div>
              <div>
                <div style={{ fontSize: 17, fontWeight: 600, color: "var(--text)" }}>
                  拖入照片，自动生成成片
                </div>
                <div className="hint-text" style={{ marginTop: 6 }}>
                  推荐 14 张 · 自动卡点与防挡脸错位排版
                </div>
              </div>
              <button
                className="primary"
                style={{ padding: "10px 22px", fontSize: 13 }}
                onClick={onOpenImageUpload}
              >
                <ImagePlus size={14} strokeWidth={1.8} /> 选择照片
              </button>
            </div>
          </div>
        </div>
      ) : (
        <PreviewPlayer
          images={images}
          boxes={boxes}
          targetRatio={targetRatio}
          beatTimes={beatTimes}
          endTime={endTime}
          holdFrames={holdFrames}
          stillBeats={stillBeats}
          loop={loop}
          audioPath={audioPath}
        />
      )}
    </div>
  );
};
