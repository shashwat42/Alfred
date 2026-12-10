/** Preserve block boundaries, including a plain first line followed by a div. */
export function notePlainText(content: string): string {
  const text = content.replace(/\r\n?/g, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|li|h[1-6]|blockquote|pre|tr)>/gi, "\n")
    .replace(/([^\n])<(?:p|div|li|h[1-6]|blockquote|pre|tr)(?:\s[^>]*)?>/gi, "$1\n")
    .replace(/<\/?[a-z][^>]*>/gi, "");
  if (typeof document !== "undefined") {
    const decoder = document.createElement("textarea"); decoder.innerHTML = text;
    return decoder.value.replace(/\u00a0/g, " ").trim();
  }
  const entities: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&nbsp;": " " };
  return text.replace(/&amp;|&lt;|&gt;|&quot;|&#39;|&nbsp;|&#(?:x[0-9a-f]+|\d+);/gi, entity => {
    if (entities[entity]) return entities[entity];
    const code = entity[2].toLowerCase() === "x" ? parseInt(entity.slice(3, -1), 16) : Number(entity.slice(2, -1));
    return code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
  }).trim();
}

/** Default quick-note titles are placeholders, not meaningful draft content. */
export function isEmptyNoteDraft(title: string, content: string): boolean {
  const text = notePlainText(content).replace(/[\u200b-\u200d\ufeff]/g, "").trim();
  return !text && (!title.trim() || /^quick note(?:\s+\d+)?$/i.test(title.trim()));
}
