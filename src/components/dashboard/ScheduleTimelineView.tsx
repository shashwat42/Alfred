import { useCallback, useMemo, useState, type MutableRefObject } from "react";
import type { ScheduleItem } from "../../types/dashboard.ts";
import { TIMELINE_HOURS } from "../../utils/scheduleUtils.ts";
import { scheduleMinutes } from "../../../Alfred_Backend/src/workspace/scheduleTime.ts";
import { eventTimeLabel, formatClock, isAllDayEvent, layoutTimedEvents, TIMELINE_HOUR_HEIGHT } from "../../utils/timelineLayout.ts";
import { ScheduleEventDetails } from "./ScheduleEventDetails.tsx";
import "./timeline.css";

export function ScheduleTimelineView({ activeTimelineSchedule, presentation = "timeline", scheduleDate, todayDateStr, currentMinutes, currentHourRef, handleDeleteSchedule, onEditSchedule, onOpenEvent, selectedEvent }: {
    activeTimelineSchedule: ScheduleItem[]; presentation?: "list" | "timeline";
    scheduleDate: string; todayDateStr: string; currentMinutes: number;
    currentHourRef: MutableRefObject<HTMLDivElement | null>;
    handleDeleteSchedule: (id: string) => void; onEditSchedule?: (item: ScheduleItem) => void;
    selectedEvent?: ScheduleItem;
    onOpenEvent?: (item: ScheduleItem, anchor: HTMLElement) => void; showEmptyArt?: boolean;
}) {
    const [selection, setSelection] = useState<{ item: ScheduleItem; anchor: HTMLElement } | null>(null);
    const closeDetails = useCallback(() => setSelection(null), []);
    const placements = useMemo(() => layoutTimedEvents(activeTimelineSchedule), [activeTimelineSchedule]);
    const allDay = activeTimelineSchedule.filter(isAllDayEvent);
    const untimed = activeTimelineSchedule.filter(item => !isAllDayEvent(item) && scheduleMinutes(item.time) === null);
    const open = (item: ScheduleItem, anchor: HTMLElement) => { if (onOpenEvent) onOpenEvent(item, anchor); else setSelection({ item, anchor }); };
    const details = selection && <ScheduleEventDetails item={selection.item} anchor={selection.anchor} onClose={closeDetails} onEdit={onEditSchedule} onDelete={handleDeleteSchedule} />;
    if (presentation === "list") return <><div className="schedule-reference-list">
        {activeTimelineSchedule.length === 0 ? <p className="workspace-empty">No upcoming events. Your day has room.</p> : activeTimelineSchedule.map((item, index) => <button key={item._id || index} type="button" className={`schedule-reference-row ${item.endTime ? "has-end-time" : ""}`}
            aria-label={`View event: ${item.topic}, ${eventTimeLabel(item)}`} aria-haspopup="dialog" aria-expanded={(selectedEvent ?? selection?.item) === item}
            onClick={event => open(item, event.currentTarget)}>
            <time>{item.time}</time><span className="schedule-reference-topic">{item.topic}</span>
            {item.endTime && <span className="schedule-event-end event-card-end"><span>Ends</span><time>{item.endTime}</time></span>}
        </button>)}
    </div>{details}</>;
    const renderUntimed = (items: ScheduleItem[], label: string) => items.length > 0 && <div className="timeline-all-day"><span>{label}</span><div>{items.map((item, index) => <button type="button" key={item._id || index} className="timeline-all-day-card" onClick={event => open(item, event.currentTarget)} aria-label={`View event: ${item.topic}`}>{item.topic}</button>)}</div></div>;
    return <>
        <div className="schedule-timeline-container schedule-day-timeline">
            {renderUntimed(allDay, "All day")}{renderUntimed(untimed, "Other")}
            <div className="timeline-grid schedule-day-grid" style={{ minWidth: `${Math.max(1, ...placements.map(entry => entry.lanes)) * 76 + 64}px` }}>
                {TIMELINE_HOURS.map(hour => <div key={hour} className="timeline-hour-row" ref={scheduleDate === todayDateStr && Math.floor(currentMinutes / 60) === hour ? currentHourRef : undefined}>
                    <div className="timeline-hour-label">{hour === 0 ? "12 AM" : hour === 12 ? "12 PM" : hour > 12 ? `${hour - 12} PM` : `${hour} AM`}</div>
                    <div className="timeline-hour-slot" />
                </div>)}
                <div className="timeline-card-layer">
                    {placements.map(({ item, start, end, lane, lanes }, index) => {
                        const endMinutes = item.endTime ? scheduleMinutes(item.endTime) : start;
                        const past = scheduleDate < todayDateStr || scheduleDate === todayDateStr && (endMinutes ?? start) <= currentMinutes;
                        const selected = (selectedEvent ?? selection?.item) === item;
                        return <button key={item._id || index} type="button" id={item._id ? `schedule-${item._id}` : undefined}
                            className={`timeline-event-card ${past ? "is-past" : ""} ${selected ? "is-selected" : ""}`}
                            style={{ top: start / 60 * TIMELINE_HOUR_HEIGHT, height: Math.max(44, (end - start) / 60 * TIMELINE_HOUR_HEIGHT - 3), left: `calc(${lane / lanes * 100}% + 4px)`, width: `calc(${100 / lanes}% - 8px)` }}
                            aria-label={`View event: ${item.topic}, ${eventTimeLabel(item)}`} aria-haspopup="dialog" aria-expanded={selected}
                            onClick={event => open(item, event.currentTarget)}>
                            <strong>{item.topic}</strong><span>{eventTimeLabel(item)}</span>
                        </button>;
                    })}
                </div>
                {scheduleDate === todayDateStr && <div className="timeline-now-line" style={{ top: currentMinutes / 60 * TIMELINE_HOUR_HEIGHT }}><span className="timeline-now-label" aria-label={`Current time: ${formatClock(currentMinutes)}`} title={formatClock(currentMinutes)}>{formatClock(currentMinutes).replace(/ [AP]M$/, "")}</span><span className="timeline-now-dot" /></div>}
            </div>
        </div>
        {details}
    </>;
}
