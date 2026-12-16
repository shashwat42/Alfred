import { Children, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Ellipsis } from "lucide-react";

/** Keep titles readable before their actions turn into an expanding icon stack. */
export function HeaderActions({ children }: { children: ReactNode }) {
    const [compact, setCompact] = useState(false);
    const [open, setOpen] = useState(false);
    const root = useRef<HTMLDivElement>(null);
    const list = useRef<HTMLDivElement>(null);
    const trigger = useRef<HTMLButtonElement>(null);
    const id = useId();
    const count = Children.toArray(children).length;

    useLayoutEffect(() => {
        const row = root.current?.closest<HTMLElement>(".dashboard-title-row");
        const actions = list.current;
        if (!row || !actions) return;
        let active = true;
        const measure = () => {
            if (!active || row.getBoundingClientRect().width <= 0) return;
            // Measure the same controls in their expanded style without painting it.
            actions.dataset.measuring = "true";
            const actionsWidth = actions.getBoundingClientRect().width;
            delete actions.dataset.measuring;
            const title = row.querySelector(".dashboard-greeting") ?? row.querySelector(".dashboard-section-title");
            const range = document.createRange();
            if (title) range.selectNodeContents(title);
            const titleWidth = title ? range.getBoundingClientRect?.().width ?? 0 : 0;
            const siblings = Array.from(row.children).filter(element => element !== root.current && !element.matches(".dashboard-section-title"));
            const spacing = parseFloat(window.getComputedStyle(row).columnGap) || 8;
            const needed = Math.max(128, titleWidth) + actionsWidth
                + siblings.reduce((sum, element) => sum + element.getBoundingClientRect().width, 0)
                + spacing * (row.children.length - 1);
            const collapse = count > 1 && needed > row.getBoundingClientRect().width;
            setCompact(collapse);
            if (!collapse) setOpen(false);
        };
        measure();
        const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
        observer?.observe(row);
        window.addEventListener("resize", measure);
        document.fonts?.ready.then(measure);
        document.fonts?.addEventListener("loadingdone", measure);
        return () => {
            active = false;
            observer?.disconnect();
            window.removeEventListener("resize", measure);
            document.fonts?.removeEventListener("loadingdone", measure);
        };
    }, [count]);

    useEffect(() => {
        if (!compact || !open) return;
        list.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
        const outside = (event: PointerEvent) => {
            if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
        };
        const dismiss = (event: Event) => {
            if (event.type !== "alfred:back" && (event as KeyboardEvent).key !== "Escape") return;
            event.preventDefault(); event.stopImmediatePropagation();
            setOpen(false); trigger.current?.focus();
        };
        document.addEventListener("pointerdown", outside);
        window.addEventListener("keydown", dismiss, true);
        window.addEventListener("alfred:back", dismiss, true);
        return () => {
            document.removeEventListener("pointerdown", outside);
            window.removeEventListener("keydown", dismiss, true);
            window.removeEventListener("alfred:back", dismiss, true);
        };
    }, [compact, open]);

    return <div ref={root} className={`dashboard-title-actions ${compact ? "is-compact-actions" : ""} ${open ? "is-open" : ""}`}
        onBlur={event => { if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
        <div ref={list} id={id} className="header-actions-list" role="group" aria-label="Page actions" inert={compact && !open}
            onClickCapture={event => {
                if (compact && event.target instanceof Element && event.target.closest("button:not(:disabled)")) {
                    setOpen(false); trigger.current?.focus();
                }
            }}>{children}</div>
        {compact && <button ref={trigger} type="button" className="section-header-button header-actions-more"
            aria-label="More page actions" title="More page actions" aria-expanded={open} aria-controls={id}
            onClick={() => setOpen(value => !value)}><Ellipsis size={22} aria-hidden="true" /></button>}
    </div>;
}
