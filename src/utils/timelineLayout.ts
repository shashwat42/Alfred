import type { ScheduleItem } from "../types/dashboard.ts";
import { scheduleMinutes } from "../../Alfred_Backend/src/workspace/scheduleTime.ts";

export const TIMELINE_HOUR_HEIGHT = 96;
export const isAllDayEvent = (item: ScheduleItem) => /^all[ -]?day$/i.test(item.time.trim());
export function formatClock(minutes: number): string {
    const hour = Math.floor(minutes / 60) % 24;
    return `${hour % 12 || 12}:${String(minutes % 60).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}
export function eventTimeLabel(item: ScheduleItem): string {
    if (isAllDayEvent(item)) return "All day";
    const start = scheduleMinutes(item.time), end = item.endTime ? scheduleMinutes(item.endTime) : null;
    if (start === null) return item.time;
    const from = formatClock(start);
    if (end === null || end <= start) return from;
    const to = formatClock(end);
    return `${from.slice(-2) === to.slice(-2) ? from.slice(0, -3) : from} – ${to}`;
}
export interface TimelinePlacement { item: ScheduleItem; start: number; end: number; lane: number; lanes: number }
/** Assign connected overlapping groups to independent columns, including minimum-size cards. */
export function layoutTimedEvents(items: ScheduleItem[]): TimelinePlacement[] {
    const entries = items.flatMap(item => {
        const start = scheduleMinutes(item.time);
        if (start === null) return [];
        const end = item.endTime ? scheduleMinutes(item.endTime) : null;
        return [{ item, start, end: Math.min(1440, Math.max(start + 30, end ?? start)), lane: 0, lanes: 1 }];
    }).sort((a, b) => a.start - b.start || b.end - a.end);
    let group: TimelinePlacement[] = [], laneEnds: number[] = [], groupEnd = -1;
    const finish = () => { for (const entry of group) entry.lanes = laneEnds.length; group = []; laneEnds = []; };
    for (const entry of entries) {
        if (entry.start >= groupEnd) { finish(); groupEnd = -1; }
        let lane = laneEnds.findIndex(end => end <= entry.start);
        if (lane < 0) lane = laneEnds.length;
        laneEnds[lane] = entry.end; entry.lane = lane;
        group.push(entry); groupEnd = Math.max(groupEnd, entry.end);
    }
    finish();
    return entries;
}
