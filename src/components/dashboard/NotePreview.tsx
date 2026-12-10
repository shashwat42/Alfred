import { useMemo } from "react";
import { sanitizedNotePreview } from "../../lib/notePreview.ts";

export function NotePreview({ content, className = "" }: { content: string; className?: string }) {
  const html = useMemo(() => sanitizedNotePreview(content), [content]);
  return <div className={`note-rich-preview ${className}`} dangerouslySetInnerHTML={{ __html: html }} />;
}
