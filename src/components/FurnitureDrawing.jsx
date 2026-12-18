import React, { useState } from "react";
import {
  DraftingCompass,
  ExternalLink,
  FileImage,
  LockKeyhole,
  RefreshCw,
  Ruler,
  Undo2,
  ZoomIn,
  ZoomOut
} from "lucide-react";
import { DrawingRoute, ParameterFields } from "./DrawingParameters.jsx";

export default function FurnitureDrawing({
  t,
  data,
  target,
  fields,
  setFields,
  changed,
  pending,
  disabled,
  newSource,
  onReload,
  onQueue
}) {
  const [zoom, setZoom] = useState(false);
  const [failedUrl, setFailedUrl] = useState("");
  const url = target.formal ? target.drawingUrl : data.previewUrl || target.drawingUrl;
  const revision = target.formal ? target.revision : data.revision || target.revision;
  const showImage = url && !target.drawingDocument && failedUrl !== url;
  const locked = target.formal || data.readOnly;
  const failed = data.status === "generation_failed";
  const queueAvailable = !locked && !pending && !changed && (failed || !data.parameters.length);
  const description = pending
    ? t("三视图正在生成，完成后会自动更新。", "Drawing in progress. This view will refresh automatically.")
    : failed
      ? t("上次出图未完成。", "The last drawing could not be generated.")
      : locked
        ? t("当前图纸仅供查阅。", "This drawing is read-only.")
        : newSource
          ? t(
              "参考照片或规格尺寸已改动。保存并生成新图后可调整参数。",
              "Save the new photo or dimensions to generate a new drawing before adjusting its parameters."
            )
          : !data.parameters.length
            ? t("生成可编辑三视图后，可在此调整尺寸。", "Generate editable views to adjust their dimensions here.")
            : "";
  const zoomLabel = zoom ? t("适应窗口", "Fit drawing") : t("放大图纸", "Zoom in");
  const reloadLabel = t("重新载入", "Reload");
  return (
    <section className="furniture-drawing">
      <div className="furniture-sheet">
        <div className="furniture-heading">
          <h3>
            <DraftingCompass size={18} aria-hidden="true" />
            {target.formal ? t("正式图纸", "Approved drawing") : t("三视图", "Three-view drawing")}
          </h3>
          {revision && url && <code>{revision}</code>}
          <div className="furniture-tools">
            {showImage && (
              <button
                type="button"
                aria-label={zoomLabel}
                title={zoomLabel}
                aria-pressed={zoom}
                onClick={() => setZoom(!zoom)}
              >
                {zoom ? <ZoomOut size={18} /> : <ZoomIn size={18} />}
              </button>
            )}
            {url && (
              <a href={url} target="_blank" rel="noreferrer" aria-label={t("查看原图", "Open original")}>
                <ExternalLink size={15} aria-hidden="true" />
                <span>{t("查看原图", "Open original")}</span>
              </a>
            )}
          </div>
        </div>
        <div className={`furniture-canvas${showImage && zoom ? " is-zoomed" : ""}`}>
          {showImage ? (
            <img
              src={url}
              onError={() => setFailedUrl(url)}
              alt={target.itemName + t(" · 家具图纸", " · Furniture drawing")}
            />
          ) : (
            <div className="furniture-placeholder">
              <FileImage size={34} strokeWidth={1.35} aria-hidden="true" />
              {target.drawingDocument
                ? t("点击「查看原图」打开文件", "Open the original file to view this drawing")
                : url
                  ? t("预览加载失败，请重新载入。", "Preview unavailable. Try reloading.")
                  : pending
                    ? t("正在生成三视图…", "Preparing three views…")
                    : t("暂无三视图", "No drawing yet")}
            </div>
          )}
        </div>
      </div>
      <div className="furniture-dimensions">
        <div className="furniture-heading">
          <h3>
            <Ruler size={18} aria-hidden="true" />
            {t("图纸尺寸", "Drawing dimensions")}
          </h3>
          <DrawingRoute data={data} t={t} />
          <div className="furniture-tools">
            {changed ? (
              <button type="button" disabled={disabled} onClick={() => setFields({})}>
                <Undo2 size={15} aria-hidden="true" />
                {t("还原尺寸", "Reset dimensions")}
              </button>
            ) : (
              <button
                type="button"
                aria-label={reloadLabel}
                title={reloadLabel}
                disabled={disabled}
                onClick={() => {
                  setFailedUrl("");
                  onReload();
                }}
              >
                <RefreshCw size={16} />
              </button>
            )}
          </div>
        </div>
        <div className="furniture-parameter-scroll">
          {description && <p role="status">{description}</p>}
          {queueAvailable && (
            <button type="button" onClick={onQueue} disabled={disabled || newSource}>
              {data.requiresReview
                ? t("申请生成图纸", "Request drawing")
                : failed
                  ? t("重试出图", "Retry drawing")
                  : t("生成可编辑三视图", "Generate editable views")}
            </button>
          )}
          {!!data.parameters.length && (
            <fieldset
              className="furniture-parameters"
              disabled={disabled || locked || pending || newSource}
              aria-label={t("图纸尺寸", "Drawing dimensions")}
            >
              <ParameterFields data={data} fields={fields} setFields={setFields} t={t} compact />
            </fieldset>
          )}
          {data.parameters.some((p) => p.locked) && !locked && (
            <small className="furniture-locked-hint">
              <LockKeyhole size={13} aria-hidden="true" />
              {t("锁定值来自规格资料，可在下方修订规格。", "Locked values come from the specification below.")}
            </small>
          )}
        </div>
      </div>
    </section>
  );
}
