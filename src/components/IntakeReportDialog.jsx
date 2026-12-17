import React, { useId, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { LockKeyhole, X } from "lucide-react";
import "./intakeEvidenceReview.css";

export default function IntakeReportDialog({
  title,
  className = "",
  statusText,
  readOnly = true,
  lang,
  onClose,
  triggerRef,
  children
}) {
  const dialogRef = useRef(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    const trigger = triggerRef?.current || document.activeElement;
    const overflow = document.body.style.overflow;
    dialog.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      dialog.close();
      document.body.style.overflow = overflow;
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [triggerRef]);

  return createPortal(
    <dialog
      ref={dialogRef}
      className={`intake-evidence-drawer ${className}`.trim()}
      lang={lang === "Cn" ? "zh-CN" : "en"}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (
          event.clientX < rect.left ||
          event.clientX > rect.right ||
          event.clientY < rect.top ||
          event.clientY > rect.bottom
        )
          onClose();
      }}
    >
      <header className="intake-evidence-header">
        <div>
          {(readOnly || statusText) && (
            <span className="evidence-readonly">
              {readOnly && (
                <>
                  <LockKeyhole size={13} aria-hidden="true" />
                  {lang === "Cn" ? "只读报告" : "Read-only report"}
                </>
              )}
              {statusText && (readOnly ? ` · ${statusText}` : statusText)}
            </span>
          )}
          <h2 id={titleId}>{title}</h2>
        </div>
        <button
          className="intake-evidence-close"
          type="button"
          aria-label={lang === "Cn" ? "关闭" + title : "Close " + title.toLowerCase()}
          autoFocus
          onClick={onClose}
        >
          <X size={20} aria-hidden="true" />
        </button>
      </header>
      <div className="intake-evidence-content">{children}</div>
    </dialog>,
    document.body
  );
}
