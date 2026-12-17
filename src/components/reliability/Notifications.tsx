import { useContext, useEffect, useId, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, X } from "lucide-react";
import { AppStateContext } from "./appStateContext";
import { useNotificationPlacement } from "./useNotificationPlacement";
import "./notifications.css";

type Notice = { owner: string; message: string; title: string; retry?: () => void | Promise<unknown> };
type Toast = { key: string; notice: Notice; dismissed: boolean; occurrences: number };
const notices = new Map<string, Map<string, Notice>>();
const dismissed = new Set<string>();
const occurrences = new Map<string, number>();
const listeners = new Set<() => void>();
const empty: Toast[] = [];
let snapshot = empty;
function publish() {
  snapshot = Array.from(notices, ([key, owners]) => {
    const entries = [...owners.values()];
    const latest = entries.at(-1)!;
    return { key, notice: { ...latest, retry: entries.reverse().find(entry => entry.retry)?.retry }, dismissed: dismissed.has(key), occurrences: occurrences.get(key) ?? 1 };
  }).reverse();
  listeners.forEach(listener => listener());
}
function register(notice: Notice) {
  const key = `${notice.title}\n${notice.message}`;
  const owners = notices.get(key) ?? new Map<string, Notice>();
  occurrences.set(key, (occurrences.get(key) ?? 0) + 1);
  // A newly reported occurrence brings the existing group to the front.
  notices.delete(key); notices.set(key, owners); dismissed.delete(key);
  owners.set(notice.owner, notice); publish();
  return () => {
    owners.delete(notice.owner);
    if (!owners.size) { notices.delete(key); dismissed.delete(key); occurrences.delete(key); }
    publish();
  };
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

// Error presenters reserve no layout space. Matching errors share one pill.
export function ErrorNotice({ message, retry, title = "Something went wrong" }: { message?: string | null; retry?: () => void | Promise<unknown>; title?: string }) {
  const owner = useId(), action = useRef(retry);
  const hasRetry = Boolean(retry);
  const selected = useContext(AppStateContext)?.selected;
  useEffect(() => { action.current = retry; }, [retry]);
  useEffect(() => {
    if (!message || selected) return;
    return register({ owner, title, message, retry: hasRetry ? () => action.current?.() : undefined });
  }, [owner, title, message, selected, hasRetry]);
  return null;
}

export function NotificationHost() {
  const toasts = useSyncExternalStore(subscribe, () => snapshot, () => empty);
  const visible = toasts.filter(toast => !toast.dismissed);
  const { target, style } = useNotificationPlacement();
  const [expanded, setExpanded] = useState(false);
  const [retrying, setRetrying] = useState<Set<string>>(() => new Set());
  const [retryErrors, setRetryErrors] = useState<Record<string, string>>({});
  const pending = useRef(new Set<string>());
  const region = useRef<HTMLDivElement>(null);
  const listId = useId();
  const newest = visible[0];
  const isExpanded = expanded && Boolean(newest);
  if (expanded && !newest) setExpanded(false);
  const focusPill = () => window.requestAnimationFrame(() => region.current?.querySelector<HTMLButtonElement>(".alfred-toast-open")?.focus());

  useEffect(() => {
    if (!isExpanded) return;
    region.current?.querySelector<HTMLButtonElement>(".alfred-toast-collapse")?.focus();
    const outside = (event: PointerEvent) => { if (event.target instanceof Node && !region.current?.contains(event.target)) setExpanded(false); };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setExpanded(false); focusPill(); }
    };
    const back = (event: Event) => { event.preventDefault(); event.stopImmediatePropagation(); setExpanded(false); };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape, true);
    window.addEventListener("alfred:back", back, true);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape, true); window.removeEventListener("alfred:back", back, true); };
  }, [isExpanded]);

  function dismiss(key: string) {
    dismissed.add(key); publish();
    if (visible.length === 1) setExpanded(false);
  }
  async function retry(toast: Toast) {
    if (!toast.notice.retry || pending.current.has(toast.key)) return;
    pending.current.add(toast.key); setRetrying(new Set(pending.current));
    setRetryErrors(previous => ({ ...previous, [toast.key]: "" }));
    occurrences.set(toast.key, (occurrences.get(toast.key) ?? 1) + 1); publish();
    const owners = notices.get(toast.key);
    try { await toast.notice.retry(); }
    catch (error) { if (notices.get(toast.key) === owners) setRetryErrors(previous => ({ ...previous, [toast.key]: error instanceof Error ? error.message : "Retry failed. Please try again." })); }
    finally { pending.current.delete(toast.key); setRetrying(new Set(pending.current)); }
  }
  const retryButton = (toast: Toast) => toast.notice.retry && <button className="alfred-toast-retry" type="button" disabled={retrying.has(toast.key)} aria-label={`Retry: ${toast.notice.title}`} onClick={() => void retry(toast)}>{retrying.has(toast.key) ? "Retrying…" : "Retry"}</button>;
  const dismissButton = (toast: Toast) => <button className="alfred-toast-dismiss" type="button" aria-label="Dismiss notification" onClick={() => dismiss(toast.key)}><X size={16} aria-hidden="true" /></button>;

  if (!target || !newest) return null;
  return createPortal(<div ref={region} className="alfred-notifications" style={style} aria-label="Notifications">
    <span className="alfred-toast-announcement" role="alert" aria-atomic="true">{newest.notice.title}. {retryErrors[newest.key] || newest.notice.message}</span>
    <div className="alfred-toast-stack" hidden={isExpanded} style={{ "--toast-depth": Math.min(visible.length - 1, 3) } as CSSProperties}>
      {Array.from({ length: Math.min(visible.length - 1, 3) }, (_, index) => <span className="alfred-toast-edge" key={index} style={{ "--toast-layer": index + 1 } as CSSProperties} aria-hidden="true" />)}
      <section className="alfred-error-toast alfred-toast-pill">
        <button className="alfred-toast-open" type="button" aria-label={visible.length > 1 ? `Expand notification stack, ${visible.length} notifications` : "Show notification details"} aria-expanded={isExpanded} aria-controls={listId} onClick={() => setExpanded(true)}>
          <AlertCircle size={17} aria-hidden="true" /><span><strong>{newest.notice.title}</strong>{newest.occurrences > 1 && <small>{newest.occurrences} occurrences</small>}</span>
        </button>{retryButton(newest)}{dismissButton(newest)}
      </section>
    </div>
    <section id={listId} className="alfred-toast-list" aria-label="Notification details" hidden={!isExpanded}>
      <header><strong>Notifications</strong><button type="button" className="alfred-toast-collapse" onClick={() => { setExpanded(false); focusPill(); }}>Collapse</button></header>
      <div className="alfred-toast-rows" role="list">{visible.map(toast => <section className="alfred-error-toast alfred-toast-row" role="listitem" key={toast.key}>
        <AlertCircle size={17} aria-hidden="true" /><div className="alfred-toast-text"><strong>{toast.notice.title}</strong><p>{retryErrors[toast.key] || toast.notice.message}</p>{toast.occurrences > 1 && <small>{toast.occurrences} occurrences</small>}</div>{retryButton(toast)}{dismissButton(toast)}
      </section>)}</div>
    </section>
  </div>, target);
}
