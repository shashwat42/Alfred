import { useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import type { ScheduleItem } from "../../types/dashboard.ts";
import { eventTimeLabel } from "../../utils/timelineLayout.ts";
import "./timeline.css";

export function ScheduleEventDetails({ item, anchor, onClose, onEdit, onDelete }: {
    item: ScheduleItem; anchor: HTMLElement; onClose: () => void;
    onEdit?: (item: ScheduleItem) => void; onDelete: (id: string) => void;
}) {
    const panel = useRef<HTMLDivElement>(null);
    const headingId = useId();
    const [position, setPosition] = useState({ left: 16, top: 16 });
    useLayoutEffect(() => {
        const element = panel.current;
        if (!element) return;
        const place = () => {
            const a = anchor.getBoundingClientRect(), p = element.getBoundingClientRect();
            const maxLeft = Math.max(16, window.innerWidth - p.width - 16);
            const maxTop = Math.max(16, window.innerHeight - p.height - 16);
            let left = a.right + 14, top = a.top + a.height / 2 - p.height / 2;
            if (window.innerWidth < 640) {
                left = a.left; top = a.bottom + 10;
                if (top > maxTop) top = a.top - p.height - 10;
            } else if (left > maxLeft) left = a.left - p.width - 14 >= 16 ? a.left - p.width - 14 : a.right - p.width;
            setPosition({ left: Math.max(16, Math.min(maxLeft, left)), top: Math.max(16, Math.min(maxTop, top)) });
        };
        place(); element.focus({ preventScroll: true });
        const outside = (event: PointerEvent) => {
            if (event.target instanceof Node && !element.contains(event.target) && !anchor.contains(event.target)) onClose();
        };
        const back = (event: Event) => {
            if (event.type !== "alfred:back" && (event as KeyboardEvent).key !== "Escape") return;
            event.preventDefault(); event.stopImmediatePropagation(); onClose();
        };
        window.addEventListener("resize", place);
        document.addEventListener("scroll", place, true);
        document.addEventListener("pointerdown", outside);
        window.addEventListener("keydown", back, true);
        window.addEventListener("alfred:back", back, true);
        return () => {
            window.removeEventListener("resize", place);
            document.removeEventListener("scroll", place, true);
            document.removeEventListener("pointerdown", outside);
            window.removeEventListener("keydown", back, true);
            window.removeEventListener("alfred:back", back, true);
            if (anchor.isConnected) anchor.focus({ preventScroll: true });
        };
    }, [anchor, onClose]);
    const date = new Date(`${item.date}T12:00:00`);
    return createPortal(<div ref={panel} role="dialog" aria-labelledby={headingId} tabIndex={-1} className="schedule-event-details" style={position}>
        <button type="button" className="event-details-close" aria-label="Close event details" onClick={onClose}><X size={18} aria-hidden="true" /></button>
        <h3 id={headingId}>{item.topic}</h3>
        <p className="event-details-date">{Number.isNaN(date.getTime()) ? item.date : date.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}<br />{eventTimeLabel(item)}</p>
        {item.description?.trim() && <p className="event-details-description">{item.description}</p>}
        {item._id && <div className="event-details-actions">
            {onEdit && <button type="button" onClick={() => { onClose(); onEdit(item); }}>Edit</button>}
            <button type="button" className="event-details-delete" onClick={() => { onClose(); onDelete(item._id!); }}>Delete</button>
        </div>}
    </div>, document.body);
}
