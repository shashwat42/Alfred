import { useRef, useState } from "react";
import { ArrowUp, Plus } from "lucide-react";
import { ErrorNotice } from "../reliability/Notifications.tsx";
import { useFloatingInputHeight } from "../../hooks/useFloatingInputHeight.ts";

export function QuickCapture({ onSave }: { onSave: (text: string) => Promise<void> }) {
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const busy = useRef(false);
  const floatingRef = useFloatingInputHeight(".dashboard-section-body");
  return <div ref={floatingRef} className="workspace-quick-capture">
    <ErrorNotice message={error || null} />
    <form className="upcoming-notes-bar" onSubmit={event => {
      event.preventDefault();
      if (busy.current || !text.trim()) return;
      busy.current = true; setSaving(true); setError("");
      void onSave(text.trim()).then(() => setText("")).catch(() => setError("Could not save your note. Please retry.")).finally(() => { busy.current = false; setSaving(false); });
    }}>
      <Plus size={18} aria-hidden="true" />
      <input aria-label="Capture an idea or reminder" placeholder="Capture an idea or reminder…" value={text} onChange={event => setText(event.target.value)} disabled={saving} />
      <button type="submit" aria-label={saving ? "Saving note" : "Save note"} disabled={saving || !text.trim()}><ArrowUp size={18} /></button>
    </form>
  </div>;
}
