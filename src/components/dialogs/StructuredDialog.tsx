import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

/** Native modal semantics keep focus, Escape, and Android Back inside the prompt. */
export function StructuredDialog({ title, description, children, onClose, className = "", symbol }: {
  title: string; description?: string; children: ReactNode; onClose: () => void;
  className?: string; symbol?: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId(), descriptionId = useId();
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; }, [onClose]);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    element.querySelector<HTMLElement>("[data-dialog-autofocus]")?.focus();
    const back = (event: Event) => {
      const open = document.querySelectorAll("dialog[open]");
      if (!element.open || open.item(open.length - 1) !== element) return;
      event.preventDefault(); event.stopImmediatePropagation(); close.current();
    };
    window.addEventListener("alfred:back", back, true);
    return () => { window.removeEventListener("alfred:back", back, true); element.close(); };
  }, []);
  return createPortal(<dialog ref={dialog} className={`alfred-dialog structured-dialog ${className}`}
    aria-labelledby={titleId} aria-describedby={description ? descriptionId : undefined}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="structured-dialog-heading">
      <div>{symbol && <span className="structured-dialog-symbol">{symbol}</span>}<h2 id={titleId}>{title}</h2>{description && <p id={descriptionId}>{description}</p>}</div>
      <button type="button" className="structured-dialog-close" aria-label="Close dialog" onClick={onClose}><X size={18} aria-hidden="true" /></button>
    </header>
    <div className="structured-dialog-body">{children}</div>
  </dialog>, document.body);
}
