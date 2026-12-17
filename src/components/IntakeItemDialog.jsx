import React from "react";
import { ArrowRight, ArrowUpRight, ChevronDown, FileImage, Maximize2 } from "lucide-react";
import { adminText } from "../adminI18n";
import IntakeReportDialog from "./IntakeReportDialog";
import PortalImage from "./PortalImage";
import "./intakeItemDialog.css";

export default function IntakeItemDialog({
  lang,
  record,
  summary,
  concept,
  displayField,
  triggerRef,
  onClose,
  onQuestions,
  children
}) {
  const t = (cn, en) => (lang === "Cn" ? cn : en);
  const { item, model, drawing, drawingUrl, actionCount } = record;
  const { name, quantity, dimensions, material, drawingLabel } = summary;
  const pending = t("待确认", "Pending");
  const imageUrl = item.imageUrl || item.image_url;
  const hasPhoto = Boolean(imageUrl || item.thumbnailRef);
  const previewUrl = hasPhoto ? imageUrl : drawingUrl;
  const preview = (
    <PortalImage
      src={previewUrl}
      reference={hasPhoto ? item.thumbnailRef : drawing.thumbnailRef}
      alt={hasPhoto ? name : t("单品图纸", "Item drawing")}
    />
  );
  const finish = displayField(item.finishCn, item.finishEn, item.finish);
  const colour = displayField(item.colorCn, item.colorEn, item.color);
  const drawingInfo = (
    <>
      {drawingUrl && hasPhoto ? (
        <PortalImage src={drawingUrl} reference={drawing.thumbnailRef} alt="" />
      ) : (
        <FileImage size={21} aria-hidden="true" />
      )}
      <span>
        {drawingLabel}
        {drawingUrl && concept && (
          <small>
            {t("仅供参考，生产以核准的供应商 CAD 图纸为准。", "Reference only. Build to approved supplier CAD.")}
          </small>
        )}
      </span>
      {drawingUrl && <ArrowUpRight size={19} aria-hidden="true" />}
    </>
  );

  return (
    <IntakeReportDialog
      className="intake-item-dialog"
      lang={lang}
      title={adminText(name, lang)}
      statusText={
        <>
          {t("客户型号", "Client model")}
          <bdi translate="no">{model || t("未提供", "Not provided")}</bdi>
        </>
      }
      readOnly={false}
      triggerRef={triggerRef}
      onClose={onClose}
    >
      <div className="intake-item-overview">
        {previewUrl ? (
          <a
            className="intake-item-preview"
            href={previewUrl}
            target="_blank"
            rel="noreferrer"
            aria-label={hasPhoto ? t("查看参考原图", "Open reference image") : t("查看图纸原图", "Open full drawing")}
          >
            {preview}
            <Maximize2 size={16} aria-hidden="true" />
          </a>
        ) : hasPhoto ? (
          <div className="intake-item-preview">{preview}</div>
        ) : null}
        <dl className="intake-item-facts">
          <div>
            <dt>{t("数量", "Quantity")}</dt>
            <dd>{quantity}</dd>
          </div>
          <div>
            <dt>{t("尺寸", "Dimensions")}</dt>
            <dd>
              {adminText(dimensions[0], lang) || pending}
              {dimensions[1] && <small>{dimensions[1]}</small>}
            </dd>
          </div>
          <div>
            <dt>{t("材质", "Material")}</dt>
            <dd>{adminText(material, lang) || pending}</dd>
          </div>
        </dl>
      </div>

      {actionCount > 0 && (
        <div className="intake-item-action">
          <span>{t(`${actionCount} 项待核对`, `${actionCount} to check`)}</span>
          {onQuestions && (
            <button type="button" className="evidence-primary" aria-haspopup="dialog" onClick={onQuestions}>
              {t("查看订单问题", "Order questions")}
              <ArrowRight size={17} aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      <div className="evidence-groups">
        {drawingUrl ? (
          <a className="intake-item-drawing" href={drawingUrl} target="_blank" rel="noreferrer">
            {drawingInfo}
          </a>
        ) : (
          <div className="intake-item-drawing">{drawingInfo}</div>
        )}
        {(item.sku || finish || colour) && (
          <details className="evidence-group">
            <summary>
              <span>{t("更多资料", "More details")}</span>
              <ChevronDown size={18} aria-hidden="true" />
            </summary>
            <dl className="intake-item-facts evidence-group-body">
              {item.sku && (
                <div>
                  <dt>Crafton SKU</dt>
                  <dd>
                    <bdi translate="no">{item.sku}</bdi>
                  </dd>
                </div>
              )}
              {finish && (
                <div>
                  <dt>{t("饰面", "Finish")}</dt>
                  <dd>{adminText(finish, lang)}</dd>
                </div>
              )}
              {colour && (
                <div>
                  <dt>{t("颜色", "Colour")}</dt>
                  <dd>{adminText(colour, lang)}</dd>
                </div>
              )}
            </dl>
          </details>
        )}
        {children}
      </div>
    </IntakeReportDialog>
  );
}
