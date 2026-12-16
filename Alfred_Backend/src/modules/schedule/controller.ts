import { sendPolicyError } from "../../security/errors.ts";
import type { Request, Response } from "express";
import { requireAccountId } from "../../utils/requireAccountId.ts";
import { normalizeDateInput } from "../../utils/dateUtils.ts";
import {
    addSchedule,
    deleteSchedule as removeSchedule,
    getSchedule,
    updateSchedule as editSchedule,
    clearScheduleForDate,
    clearAllSchedules,
} from "./service.ts";

export type ScheduleItem = {
    time: string;
    endTime?: string;
    description?: string;
    topic: string;
    date: string;
};

export async function clearScheduleDate(req: Request, res: Response): Promise<void> {
    try {
        const accountId = requireAccountId(req, res);
        if (!accountId) return;
        const date = req.query.date as string;
        const result = await clearScheduleForDate(accountId, date);
        res.json({ deletedCount: result.deletedCount, date });
    } catch (error) {
        if (sendPolicyError(error, res)) return;
        res.status(500).json({ error: "Could not clear the selected day's schedule" });
    }
}

export async function clearScheduleOverall(req: Request, res: Response): Promise<void> {
    try {
        const accountId = requireAccountId(req, res);
        if (!accountId) return;
        const result = await clearAllSchedules(accountId);
        res.json({ deletedCount: result.deletedCount });
    } catch (error) {
        if (sendPolicyError(error, res)) return;
        res.status(500).json({ error: "Could not clear the schedule" });
    }
}

export async function listSchedule(req: Request, res: Response): Promise<void> {
    try {
        const accountId = requireAccountId(req, res);
        if (!accountId) return;

        const now = new Date();
        const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
        const date = typeof req.query.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
            ? req.query.date
            : today;

        const schedule = await getSchedule(accountId, req.query.all === "true" ? undefined : date);
        res.json(schedule);
    } catch (err) {
        if (sendPolicyError(err, res)) return;
        console.error("Error listing schedule:", { name: err instanceof Error ? err.name : "Unknown" });
        res.status(500).json({ error: "Failed to retrieve schedule" });
    }
}

export async function createSchedule(
    req: Request<
        Record<string, never>,
        unknown,
        { schedule?: Partial<ScheduleItem> }
    >,
    res: Response
): Promise<void> {
    try {
        const accountId = requireAccountId(req, res);
        if (!accountId) return;

        const payload = (req.body?.schedule ?? req.body ?? {}) as Partial<ScheduleItem>;
        const time = payload.time;
        const topic = payload.topic;
        const date = normalizeDateInput(payload.date);

        if (
            typeof time !== "string" ||
            time.trim().length === 0 ||
            typeof topic !== "string" ||
            topic.trim().length === 0
        ) {
            res.status(400).json({ error: "Schedule must include a non-empty time and topic" });
            return;
        }

        if (!date) {
            res.status(400).json({ error: "Schedule must include a valid date (YYYY-MM-DD)" });
            return;
        }

        const created = await addSchedule(accountId, {
            time: time.trim(),
            topic: topic.trim(),
            date,
            ...(typeof payload.endTime === "string" ? { endTime: payload.endTime.trim() } : {}),
            ...(typeof payload.description === "string" ? { description: payload.description.trim() } : {}),
        });

        res.status(201).json({ schedule: created });
    } catch (err) {
        if (sendPolicyError(err, res)) return;
        console.error("Error creating schedule:", { name: err instanceof Error ? err.name : "Unknown" });
        res.status(500).json({ error: "Failed to create schedule item" });
    }
}

export async function updateSchedule(
    req: Request<
        { id: string },
        unknown,
        { schedule?: Partial<ScheduleItem> }
    >,
    res: Response
): Promise<void> {
    try {
        const accountId = requireAccountId(req, res);
        if (!accountId) return;

        const { id } = req.params;
        const payload = (req.body?.schedule ?? req.body ?? {}) as Partial<ScheduleItem>;
        const { time, topic, date } = payload;

        const updates: { time?: string; topic?: string; date?: string; endTime?: string; description?: string } = {};
        if (time !== undefined) {
            if (typeof time !== "string" || time.trim().length === 0) {
                res.status(400).json({ error: "Time must be a non-empty string" });
                return;
            }
            updates.time = time.trim();
        }

        if (topic !== undefined) {
            if (typeof topic !== "string" || topic.trim().length === 0) {
                res.status(400).json({ error: "Topic must be a non-empty string" });
                return;
            }
            updates.topic = topic.trim();
        }

        if (date !== undefined) {
            if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
                res.status(400).json({ error: "Date must match YYYY-MM-DD" });
                return;
            }
            updates.date = date;
        }

        if (payload.endTime !== undefined) updates.endTime = payload.endTime.trim();
        if (payload.description !== undefined) updates.description = payload.description.trim();
        if (Object.keys(updates).length === 0) {
            res.status(400).json({ error: "No valid update fields provided" });
            return;
        }

        const updated = await editSchedule(accountId, id, updates);
        if (!updated) {
            res.status(404).json({ error: "Schedule item not found" });
            return;
        }

        res.json({ schedule: updated });
    } catch (err) {
        if (sendPolicyError(err, res)) return;
        console.error("Error updating schedule:", { name: err instanceof Error ? err.name : "Unknown" });
        res.status(500).json({ error: "Failed to update schedule item" });
    }
}

export async function deleteSchedule(
    req: Request<{ id: string }>,
    res: Response
): Promise<void> {
    try {
        const accountId = requireAccountId(req, res);
        if (!accountId) return;

        const { id } = req.params;
        const deleted = await removeSchedule(accountId, id);
        if (!deleted) {
            res.status(404).json({ error: "Schedule item not found" });
            return;
        }

        res.json({ message: "Schedule item deleted successfully", id });
    } catch (err) {
        if (sendPolicyError(err, res)) return;
        console.error("Error deleting schedule:", { name: err instanceof Error ? err.name : "Unknown" });
        res.status(500).json({ error: "Failed to delete schedule item" });
    }
}
