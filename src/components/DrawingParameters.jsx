import React, { useEffect, useRef, useState } from "react";
import { ChevronDown, LockKeyhole } from "lucide-react";
import "./drawingParameters.css";

function formatFormula(expr, parameters) {
  if (!Array.isArray(expr)) return parameters.find((p) => p.key === expr)?.label || String(expr);
  const [op, a, b] = expr;
  return "(" + formatFormula(a, parameters) + " " + op + " " + formatFormula(b, parameters) + ")";
}

export function DrawingRoute({ data, t }) {
  const route = {
    solid: t("参数化实体", "Parametric solids"),
    hybrid: t("实体与装饰线稿", "Solids and decorative detail"),
    trace: t("软包轮廓", "Upholstery contours"),
    review: t("轮廓待复核", "Review outline")
  }[data.drawingRoute];
  return route ? <small>{route}</small> : null;
}

export function ParameterFields({ data, fields, setFields, t, compact = false }) {
  const labels = {
    ffe: "FF&E",
    estimated: t("照片估算", "Photo estimate"),
    proposed: t("待确认", "Proposed"),
    edited: t("人工修改", "Edited"),
    derived: t("联动计算", "Calculated")
  };
  return data.parameters.map((p) => {
    const unit = p.unit === "count" ? t("件", "count") : "mm";
    const changed = fields[p.key] !== undefined && Number(fields[p.key]) !== p.value;
    const input = (
      <input
        aria-label={p.label}
        type="number"
        readOnly={!!p.formula || !!p.locked}
        min={p.unit === "count" ? 1 : 0.001}
        max={p.unit === "count" ? 150 : 100000}
        step={p.unit === "count" ? 1 : "any"}
        required
        value={fields[p.key] ?? p.value}
        onChange={(e) => setFields({ ...fields, [p.key]: e.target.value })}
      />
    );
    return (
      <label key={p.key} className={compact ? "furniture-parameter" : "drawing-parameter-field"}>
        <span>
          {p.label}
          {!compact && " (" + unit + ")"}
          <small>{compact && changed ? t("已修改", "Changed") : labels[p.source]}</small>
        </span>
        {compact ? (
          <span className="furniture-value" data-changed={changed}>
            {input}
            <small>
              {p.locked && <LockKeyhole size={12} aria-label={t("已锁定", "Locked")} />}
              {unit}
            </small>
          </span>
        ) : (
          input
        )}
        {p.locked && !compact && <small>{t("已锁定，请从规格资料修订", "Locked to the specification")}</small>}
        {p.formula && <small>{formatFormula(p.formula, data.parameters)}</small>}
        {p.photo_option && (
          <small>
            {t("按初版圆饰直径和照片比例建议 ", "Photo-based pitch at original diameter ")}
            {p.photo_option.pitch} mm · {t("请复核留白", "Check margins")}
          </small>
        )}
        {p.source === "estimated" && p.measurement && (
          <small>
            {p.measurement.method === "rectified_plane"
              ? t("平面透视校正", "Rectified plane")
              : t("原照估算", "Photo estimate")}{" "}
            · {p.measurement.plane}
            {p.measurement.reference_mm && " · " + [p.measurement.reference_mm].flat().join(" × ") + " mm"}
          </small>
        )}
      </label>
    );
  });
}

export default function DrawingParameters({
  lang,
  projectId,
  jobId,
  itemIndex,
  itemId,
  onCommand,
  initialOpen = false
}) {
  const [open, setOpen] = useState(initialOpen),
    [data, setData] = useState(null),
    [fields, setFields] = useState({}),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const command = useRef(onCommand),
    generation = useRef(0);
  command.current = onCommand;
  const zh = lang === "Cn",
    t = (a, b) => (zh ? a : b);
  const target = { projectId, jobId, itemIndex, itemId };
  async function reload() {
    const seq = ++generation.current;
    setBusy(true);
    try {
      const result = await command.current({ ...target, operation: "read_drawing" });
      if (seq !== generation.current) return;
      setData(result);
      setFields({});
    } catch (e) {
      if (seq === generation.current) setMessage(e.message);
    } finally {
      if (seq === generation.current) setBusy(false);
    }
  }
  useEffect(() => {
    setData(null);
    setFields({});
    setMessage("");
    if (open) reload();
    return () => {
      generation.current++;
    };
    // Reload only for a new furniture line or a newly opened panel.
  }, [open, projectId, jobId, itemIndex, itemId]);
  const changes = Object.fromEntries(
    Object.entries(fields)
      .filter(([k, v]) => Number(v) !== data?.parameters.find((p) => p.key === k)?.value)
      .map(([k, v]) => [k, Number(v)])
  );
  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const result = await command.current({
        ...target,
        operation: Object.keys(changes).length ? "edit_drawing" : "queue_vector_drawing",
        changes,
        version: data.version
      });
      await reload();
      setMessage(
        result.outcome === "requested"
          ? t("已提交变更申请。", "Change request submitted.")
          : t("已加入出图队列。", "Drawing queued.")
      );
    } catch (e) {
      setMessage(e.message);
      setBusy(false);
    }
  }
  const pending = ["queued", "generating", "waiting_for_quota"].includes(data?.status);
  useEffect(() => {
    if (!open || !pending) return;
    const timer = setTimeout(reload, 4000);
    return () => clearTimeout(timer);
  }, [open, pending, data, projectId, jobId, itemIndex, itemId]);
  return (
    <section className="drawing-parameters">
      {!initialOpen && (
        <button type="button" className="client-project-tool" aria-expanded={open} onClick={() => setOpen(!open)}>
          {t("图纸尺寸", "Drawing dimensions")}
          <ChevronDown size={18} aria-hidden="true" />
        </button>
      )}
      {open && (
        <div>
          {data && (
            <form onSubmit={save}>
              {!!data.parameters.length && (
                <fieldset disabled={busy || data.readOnly || pending}>
                  <legend>{t("尺寸与依据", "Dimensions and sources")}</legend>
                  <DrawingRoute data={data} t={t} />
                  <ParameterFields data={data} fields={fields} setFields={setFields} t={t} />
                </fieldset>
              )}
              {data.limitations?.map((note, i) => (
                <p key={i}>
                  <small>{note}</small>
                </p>
              ))}
              {data.previewUrl && (
                <figure className="drawing-parameter-preview">
                  <figcaption>
                    {t("当前三视图", "Current drawing")} · {data.revision}
                  </figcaption>
                  <a href={data.previewUrl} target="_blank" rel="noreferrer">
                    <img
                      src={data.previewUrl}
                      alt={t("带尺寸线和净空标注的三视图", "Three views with dimensions and clearances")}
                    />
                  </a>
                </figure>
              )}
              {data.stepUrl && (
                <a className="client-project-tool" href={data.stepUrl} download>
                  {t("下载参考模型 STEP", "Concept STEP")}
                </a>
              )}
              {data.dxfUrl && (
                <a className="client-project-tool" href={data.dxfUrl} download>
                  {t("下载三视图轮廓 DXF", "Projection outlines DXF")}
                </a>
              )}
              {data.svgUrl && (
                <a className="client-project-tool" href={data.svgUrl} download>
                  {t("下载尺寸 SVG", "Download dimensioned SVG")}
                </a>
              )}
              {data.sourcePngUrl && (
                <a className="client-project-tool" href={data.sourcePngUrl} download>
                  {t("下载 Gemini 原始 PNG 线稿", "Download original Gemini PNG linework")}
                </a>
              )}
              {data.nativeSvgUrl && (
                <a className="client-project-tool" href={data.nativeSvgUrl} download>
                  {t("下载 Gemini 原生 SVG", "Download original Gemini SVG")}
                </a>
              )}
              {pending && <p>{t("图纸正在排队或生成中。", "Drawing queued or generating.")}</p>}
              {data.drawingRoute === "components" && !data.parameters.length && !pending && (
                <p>
                  {t(
                    "本图仅示比例，请先在家具规格中补充外形尺寸。",
                    "Proportions only. Add the overall dimensions in the item details first."
                  )}
                </p>
              )}
              {!data.readOnly &&
                !pending &&
                (data.drawingRoute !== "components" ||
                  !!data.parameters.length ||
                  data.status === "generation_failed") && (
                  <button
                    type="submit"
                    className="client-edit-primary"
                    disabled={
                      busy ||
                      (!!data.parameters.length && !Object.keys(changes).length && data.status !== "generation_failed")
                    }
                  >
                    {data.requiresReview
                      ? t("提交变更申请", "Request change")
                      : data.status === "generation_failed" && !Object.keys(changes).length
                        ? t("重试出图", "Retry drawing")
                        : data.parameters.length
                          ? t("保存并重新出图", "Save and redraw")
                          : t("生成可编辑三视图", "Generate editable views")}
                  </button>
                )}
            </form>
          )}
          <button type="button" className="client-project-tool" disabled={busy} onClick={reload}>
            {t("重新载入", "Reload")}
          </button>
          {message && <p role="status">{message}</p>}
        </div>
      )}
    </section>
  );
}
