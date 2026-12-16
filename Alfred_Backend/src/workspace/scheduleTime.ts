/** Shared local-clock validation; no timezone conversion or database dependencies. */
export function scheduleMinutes(time: string): number | null {
    const match = time.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i);
    if (!match) return null;
    let hour = Number(match[1]);
    const minute = Number(match[2] ?? 0);
    if (minute > 59 || (match[3] ? hour < 1 || hour > 12 : hour > 23)) return null;
    if (match[3]) hour = hour % 12 + (match[3].toLowerCase() === "pm" ? 12 : 0);
    return hour * 60 + minute;
}
export function validScheduleEnd(time: string, endTime?: string): boolean {
    if (!endTime) return true;
    const start = scheduleMinutes(time), end = scheduleMinutes(endTime);
    return /^([01]\d|2[0-3]):[0-5]\d$/.test(endTime) && start !== null && end !== null && end > start;
}
