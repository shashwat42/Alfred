import { useEffect, useRef, useState } from "react";
import { Trash2, FileText } from "lucide-react";
import type { ConfirmationRequest } from "../../lib/confirmAction.ts";
import { StructuredDialog } from "./StructuredDialog.tsx";

export function ConfirmationHost() {
  const [queue, setQueue] = useState<ConfirmationRequest[]>([]);
  const pending = useRef(new Set<ConfirmationRequest>());
  useEffect(() => {
    const requests = pending.current;
    const request = (event: Event) => {
      event.preventDefault();
      const value = (event as CustomEvent<ConfirmationRequest>).detail;
      requests.add(value); setQueue(previous => [...previous, value]);
    };
    window.addEventListener("alfred:confirm", request);
    return () => { window.removeEventListener("alfred:confirm", request); requests.forEach(value => value.resolve(false)); requests.clear(); };
  }, []);
  const current = queue[0];
  if (!current) return null;
  const finish = (accepted: boolean) => {
    if (!pending.current.delete(current)) return;
    current.resolve(accepted); setQueue(previous => previous.filter(value => value !== current));
  };
  return <StructuredDialog key={queue.length} title={current.title} onClose={() => finish(false)} className="confirmation-dialog" symbol={<Trash2 size={20} aria-hidden="true" />}>
    <p className="confirmation-description">{current.description}</p>
    {current.item && <div className="confirmation-item"><FileText size={17} aria-hidden="true" /><span>{current.item}</span></div>}
    <div className="structured-dialog-actions"><button type="button" autoFocus data-dialog-autofocus onClick={() => finish(false)}>{current.cancelLabel || "Cancel"}</button><button type="button" className="danger" onClick={() => finish(true)}>{current.confirmLabel || "Delete"}</button></div>
  </StructuredDialog>;
}
