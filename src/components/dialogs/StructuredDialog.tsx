import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useMobileLayout } from "../../hooks/useMobileLayout.ts";

/** Native modal semantics keep focus, Escape, and Android Back inside the prompt. */
export function StructuredDialog({ title, description, children, onClose, className = "", symbol }: {
  title: string; description?: string; children: ReactNode; onClose: () => void;
  className?: string; symbol?: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const mobile = useMobileLayout();
  const titleId = useId(), descriptionId = useId();
  const close = useRef(onClose);
  const backdropPointerDown = useRef(false);
  useEffect(() => { close.current = onClose; }, [onClose]);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const previouslyFocused = document.activeElement instanceof window.HTMLElement ? document.activeElement : null;
    element.showModal();
    element.querySelector<HTMLElement>("[data-dialog-autofocus]")?.focus();
    const back = (event: Event) => {
      const open = document.querySelectorAll("dialog[open]");
      if (!element.open || open.item(open.length - 1) !== element) return;
      event.preventDefault(); event.stopImmediatePropagation(); close.current();
    };
    const revealFocusedField = () => {
      if (document.documentElement.dataset.androidKeyboard !== "true") return;
      requestAnimationFrame(() => {
        const focused = document.activeElement;
        if (focused instanceof HTMLElement && element.contains(focused)) focused.scrollIntoView({ block: "nearest" });
      });
    };
    window.addEventListener("alfred:viewport-changed", revealFocusedField);
    window.addEventListener("alfred:back", back, true);
    return () => { window.removeEventListener("alfred:viewport-changed", revealFocusedField); window.removeEventListener("alfred:back", back, true); element.close(); previouslyFocused?.focus({ preventScroll: true }); };
  }, []);
  return createPortal(<dialog ref={dialog} className={`alfred-dialog structured-dialog ${mobile ? "is-mobile-dialog" : ""} ${className}`}
    aria-labelledby={titleId} aria-describedby={description ? descriptionId : undefined}
    onPointerDown={event => {
      const rect = event.currentTarget.getBoundingClientRect();
      backdropPointerDown.current = event.target === event.currentTarget && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom);
    }}
    onClick={event => {
      if (className.includes("capture-drawer") && event.target === event.currentTarget && backdropPointerDown.current) onClose();
      backdropPointerDown.current = false;
    }}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="structured-dialog-heading">
      <div>{symbol && <span className="structured-dialog-symbol">{symbol}</span>}<h2 id={titleId}>{title}</h2>{description && <p id={descriptionId}>{description}</p>}</div>
      <button type="button" className="structured-dialog-close" aria-label="Close dialog" onClick={onClose}><X size={18} aria-hidden="true" /></button>
    </header>
    <div className="structured-dialog-body">{children}</div>
  </dialog>, document.body);
}
