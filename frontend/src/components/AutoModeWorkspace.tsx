import React from "react";
import {
  ASPECT_RATIO_PRESETS,
  type PipBox,
} from "@zoom-montage/core";
import {
  Film,
  FolderOpen,
  ImagePlus,
  Play,
  Shuffle,
  Sliders,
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
    <div
      style={{
        flex: 1,
        display: "grid",
        gridTemplateColumns: "340px 1fr",
        minHeight: 0,
        background: "var(--bg)",
      }}
    >
      {/* 左侧：极简 3 步全自动控制流 */}
      <aside
        style={{
          background: "var(--panel)",
          borderRight: "1px solid var(--border)",
          padding: 16,
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: 14 }}>
            <Sparkles size={16} color="#f59e0b" />
            <span>全自动一键成片</span>
          </div>
          <button className="ghost" onClick={onSwitchToManual} title="带着当前排版直接转去手动精细调整">
            <Sliders size={12} /> 转去手动微调
          </button>
        </div>

        {/* Step 1: 导入照片 */}
        <div className="section-card">
          <div className="section-title">
            <span>① 选照片（当前 {images.length} 张）</span>
            <button className="primary" onClick={onOpenImageUpload}>
              <ImagePlus size={12} /> {images.length > 0 ? "追加照片" : "拖入照片"}
            </button>
          </div>
          <div className="hint-text">
            推荐导入 <strong>14 张</strong> 照片完美踩满 15 个鼓点；导入其他张数也能自动适配整首歌。
          </div>

          {images.length > 0 && (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(4, 1fr)",
                gap: 6,
                maxHeight: 168,
                overflowY: "auto",
                marginTop: 4,
              }}
            >
              {images.map((im, idx) => (
                <div
                  key={im.path}
                  style={{
                    position: "relative",
                    aspectRatio: "16/9",
                    borderRadius: 4,
                    overflow: "hidden",
                    background: "#000",
                    border: "1px solid var(--border)",
                  }}
                >
                  <img
                    src={thumbUrl(im.path, 200)}
                    alt={im.name}
                    style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                  />
                  <span className="thumb-idx">{idx + 1}</span>
                  {images.length > 2 && (
                    <button
                      onClick={() => onRemoveImage(idx)}
                      title="移除"
                      style={{
                        position: "absolute",
                        right: 2,
                        top: 2,
                        padding: 2,
                        background: "rgba(0,0,0,0.7)",
                        border: "none",
                      }}
                    >
                      <Trash2 size={10} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Step 2: 内置爆款神曲 & 自动防挡脸排版 */}
        <div className="section-card">
          <div className="section-title">
            <span>② 爆款神曲 & 智能排版</span>
          </div>

          <div className="field-row">
            <label>画面比例</label>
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
              <div style={{ fontSize: 12, color: "var(--accent)", fontWeight: 600 }}>
                已自动匹配：{preset.name}
              </div>
              <audio
                controls
                src={audioStreamUrl(preset.audio_path)}
                style={{ width: "100%", height: 32 }}
              />
            </div>
          ) : (
            <div className="hint-text">正在加载内置音乐模板...</div>
          )}

          <button
            onClick={onRerollLayout}
            disabled={images.length < 2}
            style={{ width: "100%", justifyContent: "center", marginTop: 2 }}
          >
            <Shuffle size={13} /> 换一批随机错位排版（自动避开人脸）
          </button>
        </div>

        {/* Step 3: 一键出片 */}
        <div className="section-card">
          <div className="section-title">
            <span>③ 一键导出 2K 高清成片</span>
          </div>
          <button
            className="primary"
            style={{ width: "100%", justifyContent: "center", padding: "11px 12px", fontSize: 13 }}
            disabled={images.length < 2 || renderJob?.status === "running"}
            onClick={onStartRender}
          >
            <Film size={15} />
            {renderJob?.status === "running"
              ? `正在极速生成 ${renderJob.progress}%...`
              : "⚡ 一键生成高清成片"}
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
                    className="primary"
                    style={{ flex: 1, justifyContent: "center" }}
                    onClick={onOpenRenderModal}
                  >
                    <Play size={12} /> 全屏观看 / 下载
                  </button>
                  <button
                    onClick={() =>
                      openFolderInExplorer(renderJob.result!.output_path).catch(() => {})
                    }
                    title="打开所在文件夹"
                  >
                    <FolderOpen size={12} />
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
              <Sparkles size={46} color="#f59e0b" />
              <div style={{ fontSize: 18, fontWeight: 700, color: "var(--text)" }}>
                全自动一键成片模式
              </div>
              <div className="hint-text">
                不需要手动调位置！直接把照片拖进来（推荐 14 张），系统自动匹配爆款神曲 15 个鼓点并错位排版，右侧立刻预览，满意直接一键导出 2K 成片。
              </div>
              <button
                className="primary"
                style={{ padding: "10px 20px", fontSize: 13 }}
                onClick={onOpenImageUpload}
              >
                <ImagePlus size={15} /> 拖入 / 选择照片开始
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
