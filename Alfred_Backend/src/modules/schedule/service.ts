import { validScheduleEnd } from "../../workspace/scheduleTime.ts";
import { PolicyError } from "../../security/errors.ts";
import { tenantRepository } from "../../security/tenantRepository.ts";
import mongoose from "mongoose";
import { Schedule, type ISchedule } from "../../models/schedule.model.ts";
import { isValidCalendarDate } from "../../utils/dateUtils.ts";

export type ScheduleItem = {
    _id?: string;
    time: string;
    endTime?: string;
    description?: string;
    topic: string;
    date: string;
};

export async function getSchedule(accountId: string, date?: string): Promise<ISchedule[]> {
    return tenantRepository(Schedule, accountId).find(date ? { date } : {}, { sort: { date: 1, time: 1 } });
}

export async function addSchedule(
    accountId: string,
    item: { time: string; topic: string; date: string; endTime?: string; description?: string }
): Promise<ISchedule> {
    if (!validScheduleEnd(item.time, item.endTime)) throw new PolicyError(400, "invalid_end_time", "End time must be later than the start time on the same day");
    const doc = await tenantRepository(Schedule, accountId).create({
        time: item.time,
        ...(item.endTime !== undefined ? { endTime: item.endTime } : {}),
        ...(item.description !== undefined ? { description: item.description } : {}),
        topic: item.topic,
        date: item.date,
    });
    return doc.toObject();
}

export async function updateSchedule(
    accountId: string,
    scheduleId: string,
    updates: { time?: string; topic?: string; date?: string; endTime?: string; description?: string }
): Promise<ISchedule | null> {
    if (!mongoose.isValidObjectId(scheduleId)) {
        return null;
    }

    const updateData: { time?: string; topic?: string; date?: string; endTime?: string; description?: string } = {};
    if (typeof updates.time === "string" && updates.time.trim().length > 0) {
        updateData.time = updates.time.trim();
    }
    if (typeof updates.topic === "string" && updates.topic.trim().length > 0) {
        updateData.topic = updates.topic.trim();
    }
    if (typeof updates.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(updates.date)) {
        updateData.date = updates.date;
    }

    if (updates.endTime !== undefined) updateData.endTime = updates.endTime.trim();
    if (updates.description !== undefined) updateData.description = updates.description.trim();
    if (updates.time !== undefined || updates.endTime !== undefined) {
        const previous = await tenantRepository(Schedule, accountId).findOne({ _id: new mongoose.Types.ObjectId(scheduleId) });
        if (!previous) return null;
        if (!validScheduleEnd(updateData.time ?? previous.time, updateData.endTime ?? previous.endTime)) throw new PolicyError(400, "invalid_end_time", "End time must be later than the start time on the same day");
    }

    return tenantRepository(Schedule, accountId).findOneAndUpdate(
        {
            _id: new mongoose.Types.ObjectId(scheduleId),
        },
        updateData
    );
}

export async function deleteSchedule(accountId: string, scheduleId: string): Promise<ISchedule | null> {
    if (!mongoose.isValidObjectId(scheduleId)) {
        return null;
    }

    return tenantRepository(Schedule, accountId).findOneAndDelete({
        _id: new mongoose.Types.ObjectId(scheduleId),
    });
}

export async function clearScheduleForDate(accountId: string, date: string) {
    if (!isValidCalendarDate(date)) throw new Error("A valid calendar date in YYYY-MM-DD format is required");
    return tenantRepository(Schedule, accountId).deleteMany({ date });
}

export async function clearAllSchedules(accountId: string) {
    return tenantRepository(Schedule, accountId).deleteMany();
}
