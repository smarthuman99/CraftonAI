import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowRight,
  ArrowDown,
  ArrowLeft,
  ChevronRight,
  ChevronDown,
  CheckCircle2,
  Camera,
  UploadCloud,
  LogOut,
  RefreshCw,
  Download,
  FileSpreadsheet,
  FileText,
  Search,
  Eye,
  EyeOff,
  CalendarDays,
  Clock3,
  Globe,
  Armchair,
  X,
  Inbox,
  Package,
  Factory
} from "lucide-react";
import "./style.css";

import { createLocale, chineseLanguage, readLanguage, languageKey } from "./locale.mjs";
const localInput = (v) =>
  v ? new Date(Date.parse(v) - new Date(v).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "";
async function api(action, { data, file, note, query = {} } = {}) {
  const res = await fetch("/api/" + action + "?" + new URLSearchParams(query), {
    method: data || file ? "POST" : "GET",
    cache: "no-store",
    headers: {
      "X-Portal": "1",
      ...(data ? { "Content-Type": "application/json" } : {}),
      ...(note ? { "X-Note": encodeURIComponent(note) } : {})
    },
    body: file || (data ? JSON.stringify(data) : undefined)
  }).catch(() => {
    throw Error("offline");
  });
  if (res.status === 401 && action !== "login") window.dispatchEvent(new Event("signed-out"));
  if (res.ok && action === "download") return res.blob();
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw Error(out.error || "请求未完成，请重试。");
  return out;
}

const Locale = React.createContext(null);
const useLocale = () => React.useContext(Locale);

function Header({ company, logout, toggle, chinese }) {
  const { t, en } = useLocale();
  return (
    <header>
      <div className="bar">
        <div className="brand">
          <Armchair aria-hidden="true" />
          {t("portal")}
        </div>
        <div className="identity">
          <button className="language" type="button" onClick={toggle} lang={en ? chinese : "en"}>
            <Globe aria-hidden="true" />
            {en ? (chinese === "zh-TW" ? "繁體中文" : "简体中文") : "English"}
          </button>
          {company && (
            <div className="account">
              <span title={company}>{company}</span>
              <button className="quiet" aria-label={t("logout")} onClick={logout}>
                <LogOut />
                <span>{t("logout")}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
function Login({ refresh, reset, logout }) {
  const { t, error: message } = useLocale();
  const [loading, setLoading] = useState(false),
    [error, setError] = useState(""),
    [show, setShow] = useState(false);
  async function submit(e) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    if (reset && data.password !== data.confirm) return setError("两次输入的密码不一致。");
    setLoading(true);
    setError("");
    try {
      await api(reset ? "password" : "login", { data });
      await refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }
  return (
    <main className="login">
      <div className="intro">
        <h1>{t("intro")}</h1>
        <p>{t("lead")}</p>
        <Drawing />
        <ol className="steps">
          {["quoteStep", "planStep", "production"].map((step, i) => (
            <li key={step}>
              <span>0{i + 1}</span>
              {t(step)}
            </li>
          ))}
        </ol>
      </div>
      <div className="loginform">
        <form onSubmit={submit}>
          <h2>{t(reset ? "resetTitle" : "signIn")}</h2>
          <p>{t(reset ? "resetHelp" : "signInHelp")}</p>
          {!reset && (
            <label>
              {t("company")}
              <input
                name="company"
                placeholder={t("companyPlaceholder")}
                autoComplete="username"
                required
                maxLength="160"
              />
            </label>
          )}
          <label>
            {t(reset ? "newPassword" : "password")}
            <span className="secret">
              <input
                name="password"
                aria-label={t(reset ? "newPassword" : "password")}
                placeholder={reset ? undefined : t("passPlaceholder")}
                autoComplete={reset ? "new-password" : "current-password"}
                required
                type={show ? "text" : "password"}
              />
              <button
                type="button"
                aria-label={t(show ? "hidePassword" : "showPassword")}
                onClick={() => setShow(!show)}
              >
                {show ? <EyeOff /> : <Eye />}
              </button>
            </span>
            {reset && <small>{t("passHint")}</small>}
          </label>
          {reset && (
            <label>
              {t("confirmPassword")}
              <input name="confirm" required type="password" autoComplete="new-password" />
            </label>
          )}
          {error && <p role="alert">{message(error)}</p>}
          <button className="primary" disabled={loading}>
            {t(loading ? "wait" : reset ? "savePassword" : "login")} <ArrowRight />
          </button>
          {reset ? (
            <button type="button" className="quiet" onClick={logout}>
              {t("logout")}
            </button>
          ) : (
            <details>
              <summary>
                {t("help")} <ChevronDown />
              </summary>
              <p>{t("helpText")}</p>
            </details>
          )}
        </form>
      </div>
    </main>
  );
}

function Drawing() {
  return (
    <svg
      aria-hidden="true"
      className="draft"
      viewBox="0 0 520 300"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <g opacity=".38" strokeDasharray="4 6">
        <path d="M47 181 270 82 479 166 256 268Z M113 101v136M375 76v148M209 70v130M320 100v160M78 108l239 93 127-58M90 197l216 84" />
      </g>
      <g strokeWidth="1.6" fill="var(--paper)">
        <path d="m144 166 11 4-7 52-9-4zm185 35 10-3 5 55-10 5zm85-47 9-5 7 49-10 4zm-183-24 10 2-2 47-8-3z" />
        <path d="M141 149 233 106l194 62-98 47-188-56z" />
        <path d="m141 149 188 55 98-46v10m-98 36v11" />
        <path d="M145 132c-3-7 0-11 5-14l85-37c4-2 10-1 16 0l165 49c13 4 12 18 4 23l-83 40c-6 2-14 2-20 0l-162-49c-6-2-9-4-10-12z" />
        <path d="M146 122c0 5 6 7 11 9l160 48c8 3 12 3 20-1l83-39c3-1 5-4 4-6m-98 48v13m-90-40 89-43m-92 46v11" />
        <path d="M225 58c-3-13 6-25 17-22l157 46c13 4 16 6 18 17l8 42-23 6-166-50Z" />
        <path d="m235 39 149 45q13 4 14 15l6 47m-89-81 8 59m75-27 18-6" />
        <path d="M133 102q0-7 7-11l79-34q9-4 13 4l9 34-91 40-15-3Z" />
        <path d="m135 97 12 2 83-38m-83 38 3 36" />
        <path d="M319 157q0-7 6-11l80-38q14-6 18 5l5 41-91 44-15-5z" />
        <path d="m320 151 15 5 87-43m-87 43 2 42" />
      </g>
      <g opacity=".67">
        <path d="m122 236 185 56m-186-62v12m186 44v12m63-36 92-47m-95 42 7 11m84-59 7 11M102 89v128m-7-128h14M95 217h14" />
        <path d="M106 91 217 44M341 273l109-54" strokeDasharray="2 6" />
      </g>
    </svg>
  );
}

function OrderList({ orders, current, onSelect }) {
  const { t, count, date, status, orderTitle } = useLocale();
  const [filter, setFilter] = useState("all"),
    [query, setQuery] = useState("");
  const list = orders.filter(
    (o) =>
      (filter === "all" || (filter === "production" ? o.production : !o.production)) &&
      [o.code, ...o.items.flatMap((i) => [i.nameCn, i.nameEn, i.itemNo])]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase())
  );
  return (
    <aside>
      <h1>
        {t("orders")} <small>{String(orders.length).padStart(2, "0")}</small>
      </h1>
      <div className="search">
        <Search />
        <input
          type="search"
          aria-label={t("search")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("searchHint")}
        />
      </div>
      <div className="toggle" role="group" aria-label={t("filters")}>
        {["all", "inquiries", "production"].map((f) => (
          <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>
            {t(f)}
          </button>
        ))}
      </div>
      <div className="inbox">
        {list.map((o) => (
          <button key={o.id} aria-current={o.id === current} onClick={() => onSelect(o.id)}>
            <span className="between">
              <span className="code">{o.code}</span>
              <ChevronRight />
            </span>
            <span className="title">{orderTitle(o)}</span>
            <span className="between">
              <span className="pill">{status(o)}</span>
              <small>
                {o.production ? count(o.production.tasks.length, "step") : t("due") + " " + date(o.due, true)}
              </small>
            </span>
          </button>
        ))}
        {!!orders.length && !list.length && (
          <div className="empty">
            <Inbox />
            {t("noResults")}
            <button
              className="secondary"
              onClick={() => {
                setFilter("all");
                setQuery("");
              }}
            >
              {t("clear")}
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
function go(id) {
  const el = document.getElementById(id);
  if (!el) return;
  if (el.tagName === "DETAILS") el.open = true;
  el.focus({ preventScroll: true });
  el.scrollIntoView({
    block: "start",
    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"
  });
}
function Specs({ order }) {
  const { t, en, count, field } = useLocale();
  return (
    <section>
      <h2>
        {t("details")} <small>{count(order.items.length, "item")}</small>
      </h2>
      {order.items.map((i, k) => (
        <details className="item" key={k}>
          <summary>
            <span className="num">{String(k + 1).padStart(2, "0")}</span>
            <span>
              <strong>{field(i, "name")}</strong>
              <small>{[i.itemNo, i.dimensions].filter(Boolean).join(" · ")}</small>
            </span>
            <b>{i.unit === "pcs" ? count(i.quantity, "pc") : [i.quantity, i.unit].join(" ")}</b>
            <ChevronDown />
          </summary>
          <dl>
            {[
              ["altName", i.nameCn && i.nameEn && i.nameEn !== i.nameCn && (en ? i.nameCn : i.nameEn)],
              ["material", field(i, "material")],
              ["finish", field(i, "finishColor")],
              ["hardware", field(i, "hardware")],
              ["fabric", field(i, "fabricCode")],
              ["tolerance", field(i, "tolerance")],
              ["requirements", field(i, "compliance")],
              ["notes", field(i, "supplierNotes")]
            ]
              .filter(([, v]) => v)
              .map(([n, v]) => (
                <div key={n}>
                  <dt>{t(n)}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
          </dl>
        </details>
      ))}
      {!!order.terms?.length && (
        <details className="terms">
          <summary>
            {t("terms")}
            <ChevronDown />
          </summary>
          <dl>
            {order.terms.map((r, i) => (
              <div key={i}>
                <dt>{field(r, "label")}</dt>
                <dd>{field(r, "value")}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
    </section>
  );
}
function Picker({ file, setFile, accept, label, help }) {
  const { t } = useLocale();
  return (
    <label
      className={"drop" + (file ? " chosen" : "")}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        setFile(e.dataTransfer.files[0]);
      }}
    >
      <input type="file" aria-label={label} accept={accept} onChange={(e) => setFile(e.target.files[0])} />
      {file ? <CheckCircle2 /> : accept === ".xlsx" ? <UploadCloud /> : <Camera />}
      <strong>{file?.name || label}</strong>
      <small>{file ? t("replaceFile") : help + " · " + t("limit")}</small>
    </label>
  );
}
function Quote({ order, act, busy, file, setFile }) {
  const { t, date, money, count } = useLocale();
  return (
    <section className="quote" id="reply" tabIndex="-1">
      <h2>{t(order.quote ? "receipt" : "uploadQuote")}</h2>
      {order.quote && (
        <div className="receipt">
          <CheckCircle2 />
          <div>
            <b>{money(order)}</b>
            <p>
              {t("leadTime")} {count(order.quote.days, "day")} · {t("sent")} {date(order.quote.at, true)}
            </p>
          </div>
        </div>
      )}
      {!order.closed && (
        <>
          <p>{t(order.quote ? "revision" : "quoteHelp")}</p>
          <Picker file={file} setFile={setFile} accept=".xlsx" label={t("quotePicker")} help={t("workbook")} />
          <div className="actions">
            <button
              className="primary"
              disabled={!file || busy}
              onClick={async () => {
                if (order.quote && !window.confirm(t("replaceQuote"))) return;
                if (await act("quote", { file, query: { previous: order.quote?.updated || "" } }, "quoteSent"))
                  setFile(null);
              }}
            >
              {t(order.quote ? "updateQuote" : "submitQuote")}
              <ArrowRight />
            </button>
          </div>
        </>
      )}
      {order.closed && <p>{t("closedHelp")}</p>}
    </section>
  );
}
function Plan({ order, act, busy }) {
  const { t: tr, en } = useLocale();
  const { tasks, plan } = order.production;
  const [editing, setEditing] = useState(false);
  if (!tasks.length)
    return (
      <section id="plan" tabIndex="-1">
        <h2>{tr("awarded")}</h2>
        <p>{tr("planLater")}</p>
      </section>
    );
  async function submit(e) {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    const rows = tasks.map((t, i) => {
      const f = (key) => fields.get(i + key),
        iso = (key) => (f(key) ? new Date(f(key)).toISOString() : null);
      return {
        productionUpdateId: t.id,
        startsAt: iso("start"),
        expectedAt: iso("end"),
        materialReadyAt: iso("material"),
        capacitySlot: f("slot"),
        updateFrequency: f("frequency"),
        constraints: f("constraints"),
        dependencies: t.dependencies
      };
    });
    if (await act("plan", { data: { rows, version: plan.version, reason: fields.get("reason") } }, "scheduleSent"))
      setEditing(false);
  }
  return (
    <details
      id="plan"
      className="panel"
      tabIndex="-1"
      open={editing}
      onToggle={(e) => setEditing(e.currentTarget.open)}
    >
      <summary>
        <CalendarDays />
        {tr("schedule")}
        <span className="pill">{tr(plan.status)}</span>
        <ChevronDown />
      </summary>
      <form onSubmit={submit}>
        <p>{tr("scheduleHelp")}</p>
        {tasks.map((t, i) => (
          <fieldset key={t.id}>
            <legend>
              {i + 1} {tr(t.name)}
            </legend>
            {(en ? t.issuesEn || t.issues : t.issues)?.map((v, k) => (
              <p role="alert" key={k}>
                {v}
              </p>
            ))}
            <div className="pair">
              <label>
                {tr("start")}
                <input type="datetime-local" name={i + "start"} required defaultValue={localInput(t.startsAt)} />
              </label>
              <label>
                {tr("end")}
                <input type="datetime-local" name={i + "end"} required defaultValue={localInput(t.expectedAt)} />
              </label>
              <label>
                {tr("station")}
                <input required name={i + "slot"} placeholder={tr("stationHint")} defaultValue={t.capacitySlot} />
              </label>
              <label>
                {tr("frequency")}
                <select name={i + "frequency"} defaultValue={t.updateFrequency || "daily"}>
                  <option value="daily">{tr("daily")}</option>
                  <option value="every_2_days">{tr("every_2_days")}</option>
                  <option value="twice_weekly">{tr("twice_weekly")}</option>
                  <option value="weekly">{tr("weekly")}</option>
                </select>
              </label>
              {t.name === "material_procurement" && (
                <label>
                  {tr("materialsReady")}
                  <input
                    type="datetime-local"
                    required
                    name={i + "material"}
                    defaultValue={localInput(t.materialReadyAt)}
                  />
                </label>
              )}
              <label>
                {tr("optionalNotes")}
                <input name={i + "constraints"} defaultValue={t.constraints} />
              </label>
            </div>
          </fieldset>
        ))}
        {plan.version > 0 && (
          <label>
            {tr("reason")}
            <input name="reason" required />
          </label>
        )}
        <div className="actions">
          <button className="primary" disabled={busy}>
            {tr(plan.version ? "revise" : "submitPlan")}
          </button>
        </div>
      </form>
    </details>
  );
}
function UploadRow({ order, drawing, task, act, busy }) {
  const { t, date, evidence, field } = useLocale();
  const [file, setFile] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const disabled = drawing
    ? !["missing", "changes_required"].includes(drawing.status)
    : !order.production.allowed ||
      !task.expectedAt ||
      order.production.plan.status !== "approved" ||
      task.state === "approved";
  async function submit(e) {
    e.preventDefault();
    const form = e.currentTarget,
      fields = new FormData(form);
    const query = drawing
      ? { item: drawing.index }
      : { task: task.id, requirement: fields.get("requirement") || 0, progress: fields.get("progress") };
    if (
      await act(
        drawing ? "drawing" : "evidence",
        { file, note: fields.get("note"), query },
        drawing ? "drawingSent" : "progressSent"
      )
    ) {
      setFile(null);
      setExpanded(false);
      form.reset();
    }
  }
  const item = drawing && order.items[drawing.index];
  const days = { daily: 1, every_2_days: 2, twice_weekly: 3.5, weekly: 7 };
  const due =
    task &&
    task.expectedAt &&
    Math.min(
      Date.parse(task.expectedAt),
      Date.parse(task.lastUpload || task.startsAt) + (days[task.updateFrequency] || 1) * 86400000
    );
  return (
    <div className="stage">
      <div className="stagehead">
        <div>
          <b>{drawing ? field(item, "name") : t(task.name)}</b>
          <small>
            {drawing
              ? [item?.itemNo, t(drawing.status), drawing.revision].filter(Boolean).join(" · ")
              : task.expectedAt
                ? date(task.startsAt, true) + " – " + date(task.expectedAt, true) + " " + task.progress + "%"
                : t("scheduleNeeded")}
          </small>
          {task && due && order.production.plan.status === "approved" && task.state !== "approved" && (
            <small className={Date.now() > due ? "late" : ""}>
              {Date.now() > due ? t("overdue") : t("nextUpdate")} {date(due, true)}
            </small>
          )}
        </div>
        {disabled ? (
          <span className="pill gray">
            {drawing
              ? t(drawing.status)
              : task.state === "approved"
                ? t("approved")
                : !order.production.allowed
                  ? t("drawingsPending")
                  : t("planPending")}
          </span>
        ) : (
          <button className="secondary" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            {expanded ? (
              t("collapse")
            ) : drawing ? (
              t("uploadDrawing")
            ) : (
              <>
                <Camera />
                {t("report")}
              </>
            )}
          </button>
        )}
      </div>
      {(drawing?.note || task?.feedback) && <p>{drawing?.note || task?.feedback}</p>}
      {task && (
        <>
          <progress aria-label={t("stepProgress")} max="100" value={task.progress} />
          {!!task.photos?.length && (
            <div className="photos">
              {task.photos.map((p, i) => {
                const src = "/api/photo?" + new URLSearchParams({ id: order.id, task: task.id, photo: p.hash });
                return (
                  <a key={i} href={src} rel="noreferrer" target="_blank">
                    <img src={src} loading="lazy" alt={t("progressPhoto", { date: date(p.at, true) })} />
                  </a>
                );
              })}
            </div>
          )}
        </>
      )}
      {!disabled && expanded && (
        <form onSubmit={submit}>
          {!drawing && (
            <div className="pair">
              <label>
                {t("percent")}
                <input name="progress" required type="number" min="0" max="100" defaultValue={task.progress} />
              </label>
              {task.required.length > 0 && (
                <label>
                  {t("photoType")}
                  <select name="requirement" defaultValue={Math.max(0, task.required.indexOf(task.missing[0]))}>
                    {task.required.map((v, i) => (
                      <option key={i} value={i}>
                        {evidence(v)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          )}
          <Picker
            file={file}
            setFile={setFile}
            accept={drawing ? ".pdf,.jpg,.jpeg,.png,.webp" : "image/jpeg,image/png,image/webp"}
            label={drawing ? t("drawingPicker") : t("photoPicker")}
            help={t(drawing ? "drawingTypes" : "photoTypes")}
          />
          <label>
            {t("description")}
            <input name="note" maxLength="800" />
          </label>
          <div className="actions">
            <button disabled={!file || busy} className="primary">
              {drawing ? t("submitDrawing") : t("submitProgress")}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
function Production(props) {
  const { t } = useLocale();
  const { order } = props,
    p = order.production;
  return (
    <>
      <Plan {...props} />
      <details className="panel" id="drawings" tabIndex="-1">
        <summary>
          <FileText />
          {t("drawings")}
          <span className="pill">
            {p.drawings.filter((d) => d.status === "approved").length} / {p.drawings.length} {t("approved")}
          </span>
          <ChevronDown />
        </summary>
        <p>{t("drawingsHelp")}</p>
        {p.drawings.map((d) => (
          <UploadRow key={d.index} drawing={d} {...props} />
        ))}
      </details>
      {!!p.tasks.length && (
        <section id="tasks" tabIndex="-1">
          <div className="between">
            <h2>{t("progress")}</h2>
            <small>
              {p.tasks.filter((t) => t.state === "approved").length} / {p.tasks.length} {t("inspected")}
            </small>
          </div>
          {p.tasks.map((task) => (
            <UploadRow key={task.id} {...props} task={task} />
          ))}
        </section>
      )}
    </>
  );
}

function Detail({ order, refresh, onBack }) {
  const { t, error: message, date, money, count, orderTitle, status } = useLocale();
  const [downloaded, setDownloaded] = useState(false);
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(null);
  const p = order.production;
  async function act(action, options = {}, success) {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      if (options.file?.size > 15 * 1024 * 1024) throw Error("文件过大，单份不能超过 15 MB。");
      const data = await api(action, { ...options, query: { ...options.query, id: order.id } });
      if (action === "download") {
        const a = document.createElement("a");
        a.download = order.code + ".xlsx";
        a.href = URL.createObjectURL(data);
        a.click();
        setDownloaded(true);
        setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      } else {
        await refresh();
        setNotice({ success });
      }
      return true;
    } catch (err) {
      setNotice({ text: err.message });
      return false;
    } finally {
      setBusy(false);
    }
  }
  const next = !p
    ? order.closed
      ? null
      : ["reply", order.quote ? "seeQuote" : "goQuote"]
    : p.tasks.length && (!p.plan.version || p.plan.status === "changes_required")
      ? ["plan", p.plan.version ? "revisePlan" : "fillPlan"]
      : !p.allowed || !p.tasks.length
        ? ["drawings", "checkDrawings"]
        : p.plan.status !== "approved"
          ? ["plan", "seePlan"]
          : ["tasks", "seeTasks"];
  const downloadFirst = order.downloadable && !downloaded && !file && !p && !order.quote && !order.closed;
  return (
    <article>
      <button className="back quiet" onClick={onBack}>
        <ArrowLeft />
        {t("allOrders")}
      </button>
      <div className="summary">
        <div className="order-info">
          <div className="tags">
            <span className="pill">{status(order)}</span>
            <span className="code">{order.code}</span>
            <button
              className="icon"
              aria-label={t("refreshOrder")}
              onClick={() => refresh().catch((e) => setNotice({ text: e.message }))}
            >
              <RefreshCw />
            </button>
          </div>
          <h2>{orderTitle(order)}</h2>
          <p>
            {p ? (
              <>
                <Factory />
                {t("awarded")}
                {order.quote && (
                  <span>
                    {money(order)} · {t("leadTime")} {count(order.quote.days, "day")}
                  </span>
                )}
              </>
            ) : (
              <>
                <Clock3 />
                <span>
                  {t("deadline")} {date(order.due, true, true)}
                </span>
                <span>
                  {t("currency")} {order.currency}
                </span>
              </>
            )}
          </p>
        </div>
        {(next || order.downloadable) && (
          <div className="next">
            {next && <small>{t("next")}</small>}
            {order.downloadable && (
              <button
                className={downloadFirst ? "primary" : "secondary"}
                disabled={busy}
                onClick={() => act("download")}
              >
                <Download />
                {t("download")}
              </button>
            )}
            {next && (
              <button
                aria-controls={next[0]}
                className={downloadFirst ? "secondary" : "primary"}
                onClick={() => go(next[0])}
              >
                {t(next[1])}
                <ArrowDown />
              </button>
            )}
          </div>
        )}
      </div>
      {notice && (
        <div role={notice.success ? "status" : "alert"} className="notice">
          {notice.success ? t(notice.success) : message(notice.text)}
          <button className="icon" aria-label={t("close")} onClick={() => setNotice(null)}>
            <X />
          </button>
        </div>
      )}
      {busy && (
        <div className="notice" role="status">
          {t("processing")}
        </div>
      )}
      {p ? (
        <Production order={order} act={act} busy={busy} />
      ) : (
        <Quote order={order} act={act} busy={busy} file={file} setFile={setFile} />
      )}
      <Specs order={order} />
    </article>
  );
}

function App() {
  const chinese = chineseLanguage(window.navigator.language);
  const [lang, setLang] = useState(() => {
    try {
      return readLanguage(window.localStorage, chinese);
    } catch {
      return chinese;
    }
  });
  const locale = React.useMemo(() => createLocale(lang), [lang]);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = locale.t("portal");
    try {
      window.localStorage.setItem(languageKey, lang);
    } catch {
      /* Preferences are optional. */
    }
  }, [lang, locale]);

  const [ws, setWs] = useState(),
    [current, setCurrent] = useState(""),
    [mobileList, setMobileList] = useState(true),
    [error, setError] = useState("");
  const generation = useRef(0);
  function signedOut() {
    generation.current++;
    setWs(null);
    setCurrent("");
    setMobileList(true);
    setError("");
  }
  async function refresh() {
    const ticket = ++generation.current;
    const data = await api("workspace");
    if (ticket !== generation.current) return;
    setWs(data);
    setError("");
    setCurrent((id) => (data.orders?.some((o) => o.id === id) ? id : data.orders?.[0]?.id || ""));
  }
  async function logout() {
    try {
      await api("logout", { data: {} });
      signedOut();
    } catch {
      setError("退出失败，请重试。");
    }
  }
  useEffect(() => {
    window.addEventListener("signed-out", signedOut);
    refresh().catch((e) => {
      if (e.message !== "请重新登录。") setError(e.message);
    });
    return () => window.removeEventListener("signed-out", signedOut);
  }, []);
  useEffect(() => {
    if (!ws?.orders) return;
    const check = () => {
      if (!document.hidden) refresh().catch(() => {});
    };
    const timer = setInterval(check, 30000);
    window.addEventListener("focus", check);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", check);
    };
  }, [Boolean(ws?.orders)]);
  const order = ws?.orders?.find((o) => o.id === current);
  const { t, error: message } = locale;
  return (
    <Locale.Provider value={locale}>
      <Header
        company={ws?.orders && ws.company}
        logout={logout}
        toggle={() => setLang(locale.en ? chinese : "en")}
        chinese={chinese}
      />
      {error && (
        <div className="global-error" role="alert">
          {message(error)}
        </div>
      )}
      {ws === undefined ? (
        <div className="loading">
          {error ? (
            <button className="secondary" onClick={() => refresh().catch((e) => setError(e.message))}>
              {t("retry")}
            </button>
          ) : (
            t("loading")
          )}
        </div>
      ) : !ws || ws.reset ? (
        <Login key={ws?.reset ? "reset" : "login"} refresh={refresh} reset={ws?.reset} logout={logout} />
      ) : (
        <main className={"grid " + (mobileList ? "listing" : "viewing")}>
          {!!ws.orders.length && (
            <OrderList
              orders={ws.orders}
              current={current}
              onSelect={(id) => {
                setCurrent(id);
                setMobileList(false);
                window.scrollTo(0, 0);
              }}
            />
          )}
          {order ? (
            <Detail
              key={order.id + Boolean(order.production)}
              order={order}
              refresh={refresh}
              onBack={() => {
                setMobileList(true);
                window.scrollTo(0, 0);
              }}
            />
          ) : (
            <section className="empty">
              <Package />
              <h2>{t("noOrders")}</h2>
              <p>{t("noOrdersHelp")}</p>
              <button className="secondary" onClick={() => refresh().catch((e) => setError(e.message))}>
                <RefreshCw />
                {t("refresh")}
              </button>
            </section>
          )}
        </main>
      )}
    </Locale.Provider>
  );
}
createRoot(document.getElementById("root")).render(<App />);
