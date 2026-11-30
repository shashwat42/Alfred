import React from "react";
import { SquarePen } from "lucide-react";
import type { ScheduleItem } from "../../types/dashboard.ts";
import { parseTimeToMinutes, TIMELINE_HOURS } from "../../utils/scheduleUtils.ts";

export function ScheduleTimelineView({
    activeTimelineSchedule,
    presentation = "timeline",
    scheduleDate,
    todayDateStr,
    currentMinutes,
    currentHourRef,
    handleDeleteSchedule,
    onEditSchedule,
}: {
    activeTimelineSchedule: ScheduleItem[];
    presentation?: "list" | "timeline";
    scheduleDate: string;
    todayDateStr: string;
    /** Total minutes since midnight for the current time (hours * 60 + minutes). */
    currentMinutes: number;
    currentHourRef: React.MutableRefObject<HTMLDivElement | null>;
    handleDeleteSchedule: (id: string) => void;
    onEditSchedule?: (item: ScheduleItem) => void;
    showEmptyArt?: boolean;
}) {
    if (presentation === "list") return <div className="schedule-reference-list">
        {activeTimelineSchedule.length === 0 ? <p className="workspace-empty">No upcoming events. Your day has room.</p> : activeTimelineSchedule.map((item, index) => <div key={item._id || index} className="schedule-reference-row">
            <time>{item.time}</time><span className="schedule-reference-topic">{item.topic}</span>
            {item._id && <>{onEditSchedule && <button type="button" className="schedule-edit-btn" aria-label={`Edit schedule: ${item.topic}`} title="Edit schedule" onClick={() => onEditSchedule(item)}><SquarePen size={17} /></button>}
            <button type="button" className="timeline-chip-del" aria-label={`Remove ${item.topic}`} onClick={() => handleDeleteSchedule(item._id!)}>×</button></>}
        </div>)}
    </div>;
    const currentHour = Math.floor(currentMinutes / 60);
    // Minutes within the current hour, used to position the "now" indicator line.
    const nowOffsetPercent = (currentMinutes % 60 / 60) * 100;

    return (
        <div className="schedule-timeline-container">
            <div className="timeline-grid">
                {TIMELINE_HOURS.map((hour) => {
                    const hourLabel =
                        hour === 0
                            ? "12 AM"
                            : hour === 12
                            ? "12 PM"
                            : hour > 12
                            ? `${hour - 12} PM`
                            : `${hour} AM`;

                    const hourEvents = activeTimelineSchedule.filter((item) => {
                        const mins = parseTimeToMinutes(item.time);
                        return Math.floor(mins / 60) === hour;
                    });

                    const isCurrentHour =
                        scheduleDate === todayDateStr && currentHour === hour;

                    return (
                        <div
                            key={hour}
                            className="timeline-hour-row"
                            ref={isCurrentHour ? currentHourRef : undefined}
                        >
                            <div className="timeline-hour-label">{hourLabel}</div>
                            <div className="timeline-hour-slot">
                                {isCurrentHour && (
                                    <div
                                        className="timeline-now-line"
                                        style={{ top: `${nowOffsetPercent}%` }}
                                    >
                                        <span className="timeline-now-dot" />
                                    </div>
                                )}

                                <div className="timeline-events-track">
                                    {hourEvents.map((eventItem, evIdx) => {
                                        return (
                                            <div
                                                key={eventItem._id || `${hour}-${evIdx}`}
                                                className="timeline-event-chip"
                                                id={eventItem._id ? `schedule-${eventItem._id}` : undefined}
                                                tabIndex={-1}
                                            >
                                                <span className="timeline-chip-time">
                                                    {eventItem.time}
                                                </span>
                                                <span
                                                    className="timeline-chip-topic"
                                                    title={eventItem.topic}
                                                >
                                                    {eventItem.topic}
                                                </span>
                                                {eventItem._id && (
                                                    <>
                                                    {onEditSchedule && <button type="button" className="schedule-edit-btn" aria-label={`Edit schedule: ${eventItem.topic}`} title="Edit schedule" onClick={() => onEditSchedule(eventItem)}><SquarePen size={16} /></button>}
                                                    <button
                                                        type="button"
                                                        className="timeline-chip-del"
                                                        aria-label={`Remove ${eventItem.topic}`}
                                                        onClick={() => handleDeleteSchedule(eventItem._id!)}
                                                    >
                                                        ×
                                                    </button>
                                                    </>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
