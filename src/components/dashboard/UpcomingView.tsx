import { notePlainText } from "../../lib/noteText.ts";
import { useState, useMemo, useEffect, useId, useRef, memo } from "react";
import { ArrowRight, CalendarDays, ChevronRight, Clock, FileText, NotebookPen, Play, Plus, SquareCheck } from "lucide-react";
import type { ScheduleItem, TaskItem, DashboardView } from "../../types/dashboard.ts";
import type { NoteItem } from "../../types/notes.ts";
import { getRelativeTimeBadge, parseTimeToMinutes } from "../../utils/scheduleUtils.ts";

const PRIORITY_WEIGHT: Record<string, number> = { urgent: 4, high: 3, medium: 2, low: 1, normal: 0 };

function UpcomingViewComponent({
    scheduleItems = [], priorityTasks = [], currentMinutes, recentNotes = [], isEmpty,
    onOpenNote, onAddNote, onOpenFocusSession, focusTime, onAddTask, onAddSchedule, onNavigate,
}: {
    scheduleItems?: ScheduleItem[];
    priorityTasks?: TaskItem[];
    currentMinutes?: number;
    recentNotes?: NoteItem[];
    isEmpty?: boolean;
    onOpenNote?: (note: NoteItem) => void;
    onAddNote?: () => void;
    onOpenFocusSession?: () => void;
    focusTime?: string;
    onAddTask?: () => void;
    onAddSchedule?: () => void;
    onNavigate?: (view: DashboardView) => void;
}) {
    const [actionsOpen, setActionsOpen] = useState(false);
    const actionsRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const actionsId = useId();
    const displaySchedule = useMemo(() => scheduleItems
        .filter(item => currentMinutes === undefined || parseTimeToMinutes(item.time) >= currentMinutes)
        .sort((a, b) => parseTimeToMinutes(a.time) - parseTimeToMinutes(b.time)).slice(0, 5), [scheduleItems, currentMinutes]);
    const filteredPriorityTasks = useMemo(() => priorityTasks
        .filter(t => !t.completed && t.priority && t.priority !== "normal")
        .sort((a, b) => (PRIORITY_WEIGHT[b.priority || "normal"] || 0) - (PRIORITY_WEIGHT[a.priority || "normal"] || 0)).slice(0, 5), [priorityTasks]);
    const completelyEmpty = isEmpty ?? (scheduleItems.length === 0 && priorityTasks.length === 0 && recentNotes.length === 0);
    const sectionCount = Number(displaySchedule.length > 0) + Number(filteredPriorityTasks.length > 0) + Number(recentNotes.length > 0);

    useEffect(() => {
        if (!actionsOpen) return;
        actionsRef.current?.querySelector<HTMLButtonElement>(".overview-quick-actions button")?.focus();
        const outside = (event: PointerEvent) => {
            if (event.target instanceof Node && !actionsRef.current?.contains(event.target)) setActionsOpen(false);
        };
        const dismiss = (event: Event) => {
            if (event.type !== "alfred:back" && (event as KeyboardEvent).key !== "Escape") return;
            event.preventDefault();
            event.stopImmediatePropagation();
            setActionsOpen(false);
            triggerRef.current?.focus();
        };
        document.addEventListener("pointerdown", outside);
        window.addEventListener("keydown", dismiss, true);
        window.addEventListener("alfred:back", dismiss, true);
        return () => {
            document.removeEventListener("pointerdown", outside);
            window.removeEventListener("keydown", dismiss, true);
            window.removeEventListener("alfred:back", dismiss, true);
        };
    }, [actionsOpen]);

    const runAction = (action?: () => void) => { setActionsOpen(false); action?.(); };
    const summary = [
        displaySchedule.length ? `${displaySchedule.length} ${displaySchedule.length === 1 ? "event" : "events"}` : "",
        filteredPriorityTasks.length ? `${filteredPriorityTasks.length} priority ${filteredPriorityTasks.length === 1 ? "task" : "tasks"}` : "",
        recentNotes.length ? `${recentNotes.length} ${recentNotes.length === 1 ? "note" : "notes"}` : "",
    ].filter(Boolean).join(" · ");
    const emptySections = [
        { title: "Schedule", text: "No upcoming schedules", action: "Add an event", Icon: CalendarDays, onAdd: onAddSchedule },
        { title: "Priority tasks", text: "No priority tasks", action: "Add a task", Icon: SquareCheck, onAdd: onAddTask },
        { title: "Notes", text: "No notes", action: "Write a note", Icon: NotebookPen, onAdd: onAddNote },
    ];

    return <div className={`upcoming-view-container overview-dashboard ${completelyEmpty ? "is-completely-empty" : `has-content section-count-${sectionCount}`}`}>
        <div className="upcoming-scrollable-content">
            <div className="overview-content-stage">
                {completelyEmpty ? <div className="overview-empty-grid">
                    {emptySections.map(({ title, text, action, Icon, onAdd }) => <section key={title} className="overview-empty-card" aria-label={title}>
                        <h3 className="overview-purpose-heading"><Icon size={20} aria-hidden="true" />{title}</h3>
                        <p>{text}</p>
                        {onAdd && <button type="button" className="overview-inline-action" onClick={onAdd}>{action}<Plus size={16} aria-hidden="true" /></button>}
                    </section>)}
                </div> : sectionCount > 0 ? <>
                    <div className="overview-section-heading overview-day-heading"><h3>{sectionCount === 1 && recentNotes.length > 0 ? "Your notes" : "Your day"}</h3><span>{summary}</span></div>
                    <div className="overview-populated-grid">
                        {displaySchedule.length > 0 && <section className="overview-populated-section" aria-label="Upcoming schedule">
                            <h3 className="overview-purpose-heading"><CalendarDays size={20} aria-hidden="true" />Schedule<span>{displaySchedule.length}</span></h3>
                            <div className="upcoming-col-list">
                                {displaySchedule.map((item, index) => {
                                    const relative = currentMinutes === undefined ? null : getRelativeTimeBadge(parseTimeToMinutes(item.time), currentMinutes);
                                    return <div key={item._id || `${item.time}-${item.topic}-${index}`} className="upcoming-schedule-card">
                                        <span className="upcoming-schedule-card-time"><Clock size={12} aria-hidden="true" />{item.time}</span>
                                        <div className="upcoming-schedule-card-left"><span className="upcoming-schedule-card-topic">{item.topic}</span>{relative && <span className="upcoming-schedule-rel-badge">{relative}</span>}</div>
                                    </div>;
                                })}
                            </div>
                        </section>}
                        {filteredPriorityTasks.length > 0 && <section className="overview-populated-section" aria-label="Priority tasks">
                            <h3 className="overview-purpose-heading"><SquareCheck size={20} aria-hidden="true" />Priority tasks<span>{filteredPriorityTasks.length}</span></h3>
                            <div className="upcoming-col-list">
                                {filteredPriorityTasks.map((task, index) => <div key={task._id || `${task.task}-${index}`} className="upcoming-task-card"><span className="upcoming-task-text">{task.task}</span><span className={`upcoming-priority-tag priority-${task.priority}`}>{task.priority}</span></div>)}
                            </div>
                        </section>}
                        {recentNotes.length > 0 && <section className="overview-populated-section overview-notes-section" aria-label="Recent notes">
                            <div className="overview-notes-heading"><h3 className="overview-purpose-heading"><NotebookPen size={20} aria-hidden="true" />Notes<span>{recentNotes.length}</span></h3>{onNavigate && <button type="button" className="overview-inline-action" onClick={() => onNavigate("notes")}>All notes<ArrowRight size={14} aria-hidden="true" /></button>}</div>
                            <div className="upcoming-recent-notes-grid">
                                {recentNotes.slice(0, 4).map(note => {
                                    const title = note.title.trim() || "No title";
                                    const date = note.lastOpenedAt || note.updatedAt || note.createdAt;
                                    return <button key={note._id} type="button" className="upcoming-recent-note-card" onClick={() => onOpenNote?.(note)} aria-label={`Open note: ${title}`}>
                                        <span className="recent-note-icon"><FileText size={19} aria-hidden="true" /></span>
                                        <span className="recent-note-card-meta"><strong className="recent-note-title">{title}</strong><span className="recent-note-preview-text">{notePlainText(note.content || "") || "Empty note"}</span></span>
                                        <span className="recent-note-date">{date ? new Date(date).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : ""}</span><ChevronRight size={15} aria-hidden="true" />
                                    </button>;
                                })}
                            </div>
                        </section>}
                    </div>
                </> : <p className="overview-no-upcoming" role="status">Nothing upcoming right now.</p>}
            </div>
        </div>
        <div className="overview-action-dock">
            {completelyEmpty ? onOpenFocusSession && <button type="button" className="overview-action-button" aria-label={focusTime ? `Return to focus session (${focusTime})` : "Start focus session"} onClick={onOpenFocusSession}><Play size={25} aria-hidden="true" /></button> : <div ref={actionsRef} className={`overview-action-disclosure ${actionsOpen ? "is-open" : ""}`} onBlur={event => { if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) setActionsOpen(false); }}>
                <div id={actionsId} className="overview-quick-actions" role="group" aria-label="Dashboard actions" inert={!actionsOpen}>
                    {onAddNote && <button type="button" onClick={() => runAction(onAddNote)}>New note<NotebookPen size={19} aria-hidden="true" /></button>}
                    {onAddSchedule && <button type="button" onClick={() => runAction(onAddSchedule)}>New schedule<CalendarDays size={19} aria-hidden="true" /></button>}
                    {onAddTask && <button type="button" onClick={() => runAction(onAddTask)}>New task<SquareCheck size={19} aria-hidden="true" /></button>}
                    {onOpenFocusSession && <button type="button" onClick={() => runAction(onOpenFocusSession)}>{focusTime ? `Focus session (${focusTime})` : "Focus session"}<Play size={19} aria-hidden="true" /></button>}
                </div>
                <button ref={triggerRef} type="button" className="overview-action-button" aria-label="Quick add" aria-expanded={actionsOpen} aria-controls={actionsId} onClick={() => setActionsOpen(value => !value)}><Plus size={25} aria-hidden="true" /></button>
            </div>}
        </div>
    </div>;
}
export const UpcomingView = memo(UpcomingViewComponent);
