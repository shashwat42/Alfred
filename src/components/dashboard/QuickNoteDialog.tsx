import { useRef, useState, type ReactNode } from "react";
import { StructuredDialog } from "../dialogs/StructuredDialog.tsx";
import { ErrorNotice } from "../reliability/Notifications.tsx";
import type { NoteItem } from "../../types/notes.ts";

export function QuickNoteDialog({ onClose, onSave, captureTabs, draft, onDraftChange }: {
    onClose: () => void;
    onSave: (note: { title: string; content: string }) => Promise<NoteItem | null>;
    captureTabs: ReactNode;
    draft: { title: string; content: string };
    onDraftChange: (draft: { title: string; content: string }) => void;
}) {
    const { title, content } = draft;
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const busy = useRef(false);
    const close = () => { if (!busy.current) onClose(); };
    return <StructuredDialog title="Quick add" description="Save a thought for later." className="capture-drawer" onClose={close}>
        <fieldset className="capture-tabs-fieldset" disabled={saving}>{captureTabs}</fieldset>
        <form aria-busy={saving} onSubmit={async event => {
            event.preventDefault();
            if (busy.current || (!title.trim() && !content.trim())) return;
            busy.current = true; setSaving(true); setError("");
            try {
                const note = await onSave({ title: title.trim() || "Quick note", content: content.trim() });
                if (!note) throw new Error("Could not save your note. Please retry.");
                onClose();
            } catch { setError("Could not save your note. Please retry."); }
            finally { busy.current = false; setSaving(false); }
        }}>
            <label className="structured-field">Title<input data-dialog-autofocus disabled={saving} value={title} onChange={event => onDraftChange({ ...draft, title: event.target.value })} placeholder="Give your note a title" /></label>
            <label className="structured-field">Note<textarea disabled={saving} value={content} onChange={event => onDraftChange({ ...draft, content: event.target.value })} placeholder="What would you like to remember?" /></label>
            <ErrorNotice message={error} />
            <div className="structured-dialog-actions"><button type="button" disabled={saving} onClick={close}>Cancel</button><button type="submit" className="structured-primary" disabled={saving || (!title.trim() && !content.trim())}>{saving ? "Saving…" : "Save note"}</button></div>
        </form>
    </StructuredDialog>;
}
