const tags = new Set(["B", "STRONG", "I", "EM", "U", "S", "STRIKE", "P", "DIV", "BR", "UL", "OL", "LI", "BLOCKQUOTE", "PRE", "CODE", "H1", "H2", "H3", "H4", "H5", "H6", "SPAN", "FONT", "MARK"]);
const discard = new Set(["SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED", "SVG", "MATH", "TEMPLATE", "NOSCRIPT"]);

/** Copy only editor formatting; no links, media, event handlers, or arbitrary CSS. */
export function sanitizedNotePreview(content: string): string {
  const source = document.createElement("template"); source.innerHTML = content;
  const output = document.createElement("div");
  const copy = (node: Node, parent: Node) => {
    if (node.nodeType === Node.TEXT_NODE) { parent.appendChild(document.createTextNode(node.textContent || "")); return; }
    if (!(node instanceof HTMLElement) || discard.has(node.tagName)) return;
    const element = tags.has(node.tagName) ? document.createElement(node.tagName.toLowerCase()) : document.createElement("span");
    if (node.tagName === "FONT") {
      const legacySize = Number(node.getAttribute("size"));
      if (Number.isInteger(legacySize) && legacySize >= 1 && legacySize <= 7) element.style.fontSize = `${[10, 13, 16, 18, 24, 32, 40][legacySize - 1]}px`;
    }
    const size = node.style.fontSize;
    if (/^\d+(?:\.\d+)?px$/.test(size)) element.style.fontSize = `${Math.max(10, Math.min(40, parseFloat(size)))}px`;
    if (["bold", "600", "700", "800", "900"].includes(node.style.fontWeight)) element.style.fontWeight = "700";
    if (node.style.fontStyle === "italic") element.style.fontStyle = "italic";
    if (/^(underline|line-through)$/.test(node.style.textDecorationLine)) element.style.textDecorationLine = node.style.textDecorationLine;
    if (["left", "center", "right"].includes(node.style.textAlign)) element.style.textAlign = node.style.textAlign;
    const safeColor = /^(#[0-9a-f]{3,8}|rgba?\([\d.,%\s]+\)|hsla?\([\d.,%\sdeg]+\)|[a-z]+)$/i;
    for (const property of ["color", "backgroundColor"] as const) {
      const value = node.style[property] || (property === "color" && node.tagName === "FONT" ? node.getAttribute("color") || "" : "");
      if (value && safeColor.test(value)) element.style[property] = value;
    }
    for (const child of node.childNodes) copy(child, element);
    parent.appendChild(element);
  };
  for (const node of source.content.childNodes) copy(node, output);
  return output.innerHTML;
}

