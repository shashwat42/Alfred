import { notePlainText } from "../../lib/noteText.ts";
import { useState, useMemo, memo, type FormEvent } from "react";
import { ArrowRight, ArrowUp, CalendarDays, ChevronRight, Clock, FileText, Plus, SquareCheck, Timer } from "lucide-react";
import type { ScheduleItem, TaskItem, DashboardView } from "../../types/dashboard.ts";
import type { NoteItem } from "../../types/notes.ts";
import { getRelativeTimeBadge, parseTimeToMinutes } from "../../utils/scheduleUtils.ts";
import { ErrorNotice } from "../reliability/Notifications.tsx";
import { useFloatingInputHeight } from "../../hooks/useFloatingInputHeight.ts";

const PRIORITY_WEIGHT: Record<string, number> = { urgent: 4, high: 3, medium: 2, low: 1, normal: 0 };

function UpcomingViewComponent({
    scheduleItems = [], priorityTasks = [], currentMinutes, recentNotes = [], hideEmptyCards = false,
    onOpenNote, onSaveQuickNote, onOpenFocusSession, focusTime, onAddTask, onAddSchedule, onNavigate,
}: {
    scheduleItems?: ScheduleItem[];
    priorityTasks?: TaskItem[];
    currentMinutes?: number;
    recentNotes?: NoteItem[];
    hideEmptyCards?: boolean;
    hasNotes?: boolean;
    showEmptyArt?: boolean;
    onOpenNote?: (note: NoteItem) => void;
    onSaveQuickNote?: (text: string) => Promise<void>;
    onOpenFocusSession?: () => void;
    focusTime?: string;
    onAddTask?: () => void;
    onAddSchedule?: () => void;
    onNavigate?: (view: DashboardView) => void;
}) {
    const [noteText, setNoteText] = useState("");
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState("");
    const floatingRef = useFloatingInputHeight(".upcoming-view-container");
    const saveQuickNote = async (event: FormEvent) => {
        event.preventDefault();
        const text = noteText.trim();
        if (!text || saving) return;
        setSaving(true); setSaveError("");
        try {
            if (onSaveQuickNote) await onSaveQuickNote(text);
            else {
                const existing = JSON.parse(localStorage.getItem("alfred_quick_notes") || "[]");
                localStorage.setItem("alfred_quick_notes", JSON.stringify([{ text, createdAt: new Date().toISOString() }, ...existing].slice(0, 50)));
            }
            setNoteText("");
        } catch { setSaveError("Could not save your note. Your draft is still here. Try again."); }
        finally { setSaving(false); }
    };
    const displaySchedule = useMemo(() => scheduleItems
        .filter(item => currentMinutes === undefined || parseTimeToMinutes(item.time) >= currentMinutes)
        .sort((a, b) => parseTimeToMinutes(a.time) - parseTimeToMinutes(b.time)).slice(0, 5), [scheduleItems, currentMinutes]);
    const filteredPriorityTasks = useMemo(() => priorityTasks
        .filter(t => !t.completed && t.priority && t.priority !== "normal")
        .sort((a, b) => (PRIORITY_WEIGHT[b.priority || "normal"] || 0) - (PRIORITY_WEIGHT[a.priority || "normal"] || 0)).slice(0, 5), [priorityTasks]);

    return <div className="upcoming-view-container">
        <div className="upcoming-scrollable-content">
            <div className="overview-section-heading"><h3>Your day</h3><span>{displaySchedule.length + filteredPriorityTasks.length === 0 ? "All clear" : `${displaySchedule.length} events · ${filteredPriorityTasks.length} priority tasks`}</span></div>
            {(!hideEmptyCards || displaySchedule.length > 0 || filteredPriorityTasks.length > 0) && <div className="upcoming-columns-grid">
                {(!hideEmptyCards || displaySchedule.length > 0) && <section className="upcoming-col" aria-label="Upcoming schedule">
                    <h3 className="upcoming-col-header"><CalendarDays size={17} aria-hidden="true" />Schedule<span>{displaySchedule.length}</span></h3>
                    <div className="upcoming-col-list">
                        {displaySchedule.length ? displaySchedule.map((item, index) => {
                            const relative = currentMinutes === undefined ? null : getRelativeTimeBadge(parseTimeToMinutes(item.time), currentMinutes);
                            return <div key={item._id || `${item.time}-${item.topic}-${index}`} className="upcoming-schedule-card">
                                <span className="upcoming-schedule-card-time"><Clock size={12} aria-hidden="true" />{item.time}</span>
                                <div className="upcoming-schedule-card-left"><span className="upcoming-schedule-card-topic">{item.topic}</span>{relative && <span className="upcoming-schedule-rel-badge">{relative}</span>}</div>
                            </div>;
                        }) : <p className="upcoming-empty-hint" role="status">No upcoming schedules</p>}
                    </div>
                    {onAddSchedule && <button type="button" className="overview-inline-action" onClick={onAddSchedule}>Add an event<Plus size={14} aria-hidden="true" /></button>}
                </section>}
                {(!hideEmptyCards || filteredPriorityTasks.length > 0) && <section className="upcoming-col" aria-label="Priority tasks">
                    <h3 className="upcoming-col-header"><SquareCheck size={17} aria-hidden="true" />Priority tasks<span>{filteredPriorityTasks.length}</span></h3>
                    <div className="upcoming-col-list">
                        {filteredPriorityTasks.length ? filteredPriorityTasks.map((task, index) => <div key={task._id || `${task.task}-${index}`} className="upcoming-task-card"><span className="upcoming-task-text">{task.task}</span><span className={`upcoming-priority-tag priority-${task.priority}`}>{task.priority}</span></div>) : <p className="upcoming-empty-hint" role="status">No priority tasks</p>}
                    </div>
                    {onAddTask && <button type="button" className="overview-inline-action" onClick={onAddTask}>Add a task<Plus size={14} aria-hidden="true" /></button>}
                </section>}
            </div>}
            <section className="upcoming-recent-notes-container" aria-label="Recent notes">
                <div className="overview-section-heading"><h3>Pick up where you left off</h3>{onNavigate && <button type="button" className="overview-inline-action" onClick={() => onNavigate("notes")}>All notes<ArrowRight size={14} aria-hidden="true" /></button>}</div>
                <div className="upcoming-recent-notes-grid">
                    {recentNotes.length ? recentNotes.slice(0, 4).map(note => {
                        const title = note.title.trim() || "No title";
                        const date = note.lastOpenedAt || note.updatedAt || note.createdAt;
                        return <button key={note._id} type="button" className="upcoming-recent-note-card" onClick={() => onOpenNote?.(note)} aria-label={`Open note: ${title}`}>
                            <span className="recent-note-icon"><FileText size={19} aria-hidden="true" /></span>
                            <span className="recent-note-card-meta"><strong className="recent-note-title">{title}</strong><span className="recent-note-preview-text">{notePlainText(note.content || "") || "Empty note"}</span></span>
                            <span className="recent-note-date">{date ? new Date(date).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : ""}</span><ChevronRight size={15} aria-hidden="true" />
                        </button>;
                    }) : <p className="upcoming-recent-notes-empty">Your recent notes will appear here.</p>}
                </div>
            </section>
            {onOpenFocusSession && <div className="overview-focus-row"><span><Timer size={17} aria-hidden="true" />Make room for one thing.</span><button type="button" className="focus-session-btn" onClick={onOpenFocusSession}>{focusTime ? `Focus Session (${focusTime})` : "Start focus"}<ArrowRight size={15} aria-hidden="true" /></button></div>}
        </div>
        <div ref={floatingRef} className="upcoming-capture-dock">
        <ErrorNotice message={saveError || null} />
        <form className="upcoming-capture-row" onSubmit={event => void saveQuickNote(event)}>
            <div className="upcoming-notes-bar"><Plus size={17} aria-hidden="true" /><input id="upcoming-quick-note" type="text" aria-label="Capture an idea or reminder" className="upcoming-notes-input" placeholder="Capture an idea or reminder…" value={noteText} disabled={saving} onChange={e => setNoteText(e.target.value)} /><button type="submit" aria-label={saving ? "Saving note" : "Save note"} disabled={saving || !noteText.trim()}><ArrowUp size={17} aria-hidden="true" /></button></div>
        </form>
        </div>
    </div>;
}
export const UpcomingView = memo(UpcomingViewComponent);
