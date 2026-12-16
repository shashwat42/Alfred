import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ScheduleItem } from "../../types/dashboard.ts";
import { ScheduleTimelineView } from "./ScheduleTimelineView.tsx";
import { useRef } from "react";

function dateKey(date: Date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function ScheduleCalendarView({ selectedDate, today, items, onSelectDate, onEditSchedule, onDeleteSchedule, onOpenEvent, selectedEvent }: {
    selectedDate: Date;
    today: string;
    items: ScheduleItem[];
    onSelectDate: (date: Date) => void;
    onEditSchedule: (item: ScheduleItem) => void;
    onDeleteSchedule: (id: string) => void;
    onOpenEvent?: (item: ScheduleItem, anchor: HTMLElement) => void;
    selectedEvent?: ScheduleItem;
}) {
    const hourRef = useRef<HTMLDivElement | null>(null);
    const year = selectedDate.getFullYear(), month = selectedDate.getMonth();
    const first = new Date(year, month, 1, 12);
    const offset = (first.getDay() + 6) % 7;
    const cellCount = Math.ceil((offset + new Date(year, month + 1, 0).getDate()) / 7) * 7;
    const selected = dateKey(selectedDate);
    const daysWithEvents = new Set(items.map(item => item.date));
    const dayItems = items.filter(item => item.date === selected).sort((a, b) => a.time.localeCompare(b.time));
    const changeMonth = (direction: number) => {
        const lastDay = new Date(year, month + direction + 1, 0).getDate();
        onSelectDate(new Date(year, month + direction, Math.min(selectedDate.getDate(), lastDay), 12));
    };

    return <div className="schedule-calendar-layout">
        <section className="schedule-month" aria-label="Schedule calendar">
            <div className="schedule-month-toolbar">
                <h3 aria-live="polite">{first.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</h3>
                <button type="button" onClick={() => changeMonth(-1)} aria-label="Previous month"><ChevronLeft size={20} /></button>
                <button type="button" onClick={() => changeMonth(1)} aria-label="Next month"><ChevronRight size={20} /></button>
            </div>
            <div className="schedule-month-grid">
                {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(day => <span key={day} className="schedule-weekday"><abbr title={day}>{day.slice(0, 1)}</abbr></span>)}
                {Array.from({ length: cellCount }, (_, index) => {
                    const date = new Date(year, month, 1 - offset + index, 12);
                    const key = dateKey(date), hasEvents = daysWithEvents.has(key);
                    return <button key={key} type="button" className={`schedule-month-day ${date.getMonth() !== month ? "is-outside-month" : ""} ${key === today ? "is-today" : ""}`}
                        aria-label={`${date.toLocaleDateString(undefined, { weekday: "long", year: "numeric", month: "long", day: "numeric" })}${hasEvents ? ", has events" : ""}`}
                        aria-current={key === today ? "date" : undefined} aria-pressed={key === selected}
                        onClick={() => onSelectDate(date)}>
                        <span>{date.getDate()}</span><span className={`schedule-event-dot ${hasEvents ? "has-events" : ""}`} aria-hidden="true" />
                    </button>;
                })}
            </div>
        </section>
        <section className="schedule-selected-agenda" aria-label="Selected day’s events">
            <div className="schedule-agenda-heading" aria-live="polite"><h3>{selectedDate.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })}</h3><span>{dayItems.length} {dayItems.length === 1 ? "event" : "events"}</span></div>
            <ScheduleTimelineView key={selected} onOpenEvent={onOpenEvent} selectedEvent={selectedEvent} activeTimelineSchedule={dayItems} presentation="list" scheduleDate={selected} todayDateStr={today} currentMinutes={0} currentHourRef={hourRef} handleDeleteSchedule={onDeleteSchedule} onEditSchedule={onEditSchedule} />
        </section>
    </div>;
}
