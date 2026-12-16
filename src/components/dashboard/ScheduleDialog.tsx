import { validScheduleEnd } from "../../../Alfred_Backend/src/workspace/scheduleTime.ts";
import { ErrorNotice } from "../reliability/Notifications";
import { useState, type Dispatch, type FormEvent, type SetStateAction, type ReactNode } from "react";
import { StructuredDialog } from "../dialogs/StructuredDialog.tsx";

export function ScheduleDialog({
    newScheduleDate,
    setNewScheduleDate,
    newScheduleTime,
    setNewScheduleTime,
    newScheduleEndTime = "",
    setNewScheduleEndTime,
    newScheduleDescription = "",
    setNewScheduleDescription,
    newScheduleTopic,
    setNewScheduleTopic,
    handleAddSchedule,
    scheduleError,
    setIsScheduleDialogOpen,
    isSubmitting = false,
    isEditing = false,
    captureTabs,
}: {
    newScheduleDate: string;
    setNewScheduleDate: (date: string) => void;
    newScheduleTime: string;
    setNewScheduleTime: (time: string) => void;
    newScheduleEndTime?: string;
    setNewScheduleEndTime?: (time: string) => void;
    newScheduleDescription?: string;
    setNewScheduleDescription?: (description: string) => void;
    newScheduleTopic: string;
    setNewScheduleTopic: (topic: string) => void;
    handleAddSchedule: (e: FormEvent<HTMLFormElement>) => Promise<void>;
    scheduleError: string;
    setIsScheduleDialogOpen: Dispatch<SetStateAction<boolean>>;
    isSubmitting?: boolean;
    isEditing?: boolean;
    captureTabs?: ReactNode;
}) {
    const [clientError, setClientError] = useState("");

    const validateAndSubmit = async (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        setClientError("");

        // Validate Date: YYYY-MM-DD
        const dateMatch = newScheduleDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!dateMatch) {
            setClientError("Please enter date in valid YYYY-MM-DD format.");
            return;
        }
        const year = parseInt(dateMatch[1], 10);
        const month = parseInt(dateMatch[2], 10);
        const day = parseInt(dateMatch[3], 10);
        if (month < 1 || month > 12) {
            setClientError("Invalid month. Month must be between 01 and 12.");
            return;
        }
        const parsedDate = new Date(year, month - 1, day);
        if (
            parsedDate.getFullYear() !== year ||
            parsedDate.getMonth() !== month - 1 ||
            parsedDate.getDate() !== day
        ) {
            setClientError("Invalid calendar date (e.g. check number of days in month / leap year).");
            return;
        }

        // Validate Time: HH:MM
        const timeMatch = newScheduleTime.trim().match(/^([01]\d|2[0-3]):[0-5]\d$/);
        if (!timeMatch) {
            setClientError("Please enter time in valid HH:MM format (00:00 - 23:59).");
            return;
        }

        if (!validScheduleEnd(newScheduleTime, newScheduleEndTime)) {
            setClientError("End time must be later than the start time on the same day.");
            return;
        }
        await handleAddSchedule(e);
    };

    const close = () => { if (!isSubmitting) setIsScheduleDialogOpen(false); };
    return <StructuredDialog title={isEditing ? "Edit schedule" : "Quick add"} description="Plan a moment in your day." onClose={close} className="task-dialog structured-schedule-dialog capture-drawer">
        {captureTabs}
        <form className="schedule-add-form" onSubmit={validateAndSubmit} aria-busy={isSubmitting}>
            <div className="structured-date-time">
                <label className="structured-field">Date<input type="date" required disabled={isSubmitting} value={newScheduleDate} onChange={event => { setClientError(""); setNewScheduleDate(event.target.value); }} /></label>
                <label className="structured-field">Time<input type="time" required disabled={isSubmitting} value={newScheduleTime} onChange={event => { setClientError(""); setNewScheduleTime(event.target.value); }} /></label>
            </div>
            <label className="structured-field">End time (optional)<input type="time" disabled={isSubmitting} value={newScheduleEndTime} onInput={event => { setClientError(""); setNewScheduleEndTime?.(event.currentTarget.value); }} onChange={event => { setClientError(""); setNewScheduleEndTime?.(event.target.value); }} /></label>
            <label className="structured-field">Topic<input autoFocus data-dialog-autofocus type="text" required disabled={isSubmitting} maxLength={200} placeholder="What is scheduled?" value={newScheduleTopic} onChange={event => setNewScheduleTopic(event.target.value)} /></label>
            <label className="structured-field">Description (optional)<textarea aria-label="Event description" disabled={isSubmitting} maxLength={5000} rows={3} placeholder="Add details, a location, or anything to remember" value={newScheduleDescription} onChange={event => setNewScheduleDescription?.(event.target.value)} /></label>
            <ErrorNotice message={clientError || scheduleError} />
            <div className="structured-dialog-actions"><button type="button" disabled={isSubmitting} onClick={close}>Cancel</button><button className="structured-primary" type="submit" disabled={isSubmitting || !newScheduleTopic.trim()}>{isSubmitting ? "Saving…" : isEditing ? "Save changes" : "Add schedule"}</button></div>
        </form>
    </StructuredDialog>;
}
