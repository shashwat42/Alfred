import { useCallback, useEffect, useRef } from "react";

/** Keep scroll clearance in sync with multiline drafts, recordings, and errors. */
export function useFloatingInputHeight(containerSelector: string) {
  const cleanup = useRef<(() => void) | null>(null);
  useEffect(() => () => cleanup.current?.(), []);
  return useCallback((element: HTMLElement | null) => {
    cleanup.current?.();
    cleanup.current = null;
    const container = element?.closest<HTMLElement>(containerSelector);
    if (!element || !container) return;
    const measure = () => {
      const height = element.getBoundingClientRect().height;
      if (height > 0) container.style.setProperty("--floating-input-height", `${height}px`);
    };
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(element, { box: "border-box" });
    cleanup.current = () => {
      observer?.disconnect();
      container.style.removeProperty("--floating-input-height");
    };
  }, [containerSelector]);
}
