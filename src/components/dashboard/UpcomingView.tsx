import { notePlainText } from "../../lib/noteText.ts";
import { useState, useMemo, useEffect, useId, useRef, memo } from "react";
import { ArrowRight, CalendarDays, CalendarPlus, ChevronRight, Clock, FileText, ListPlus, NotebookPen, NotebookTabs, Play, Plus, SquareCheck } from "lucide-react";
import type { ScheduleItem, TaskItem, DashboardView } from "../../types/dashboard.ts";
import type { NoteItem } from "../../types/notes.ts";
import { getRelativeTimeBadge, parseTimeToMinutes } from "../../utils/scheduleUtils.ts";

const PRIORITY_WEIGHT: Record<string, number> = { urgent: 4, high: 3, medium: 2, low: 1, normal: 0 };

function UpcomingViewComponent({
    mobileLayout = false, scheduleItems = [], priorityTasks = [], currentMinutes, recentNotes = [],
    onOpenNote, onAddNote, onOpenFocusSession, focusTime, onAddTask, onAddSchedule, onNavigate,
}: {
    mobileLayout?: boolean;
    scheduleItems?: ScheduleItem[];
    priorityTasks?: TaskItem[];
    currentMinutes?: number;
    recentNotes?: NoteItem[];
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
    const sectionCount = Number(displaySchedule.length > 0) + Number(filteredPriorityTasks.length > 0) + Number(recentNotes.length > 0);
    const completelyEmpty = sectionCount === 0;

    useEffect(() => {
        if (!actionsOpen || !mobileLayout || completelyEmpty) return;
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
    }, [actionsOpen, mobileLayout, completelyEmpty]);

    const runAction = (action?: () => void) => { setActionsOpen(false); action?.(); };
    const emptySections = [
        { title: "Schedule", text: "No upcoming schedules", action: "Add an event", Icon: CalendarDays, onAdd: onAddSchedule },
        { title: "Priority tasks", text: "No priority tasks", action: "Add a task", Icon: SquareCheck, onAdd: onAddTask },
        { title: "Notes", text: "No notes", action: "Write a note", Icon: NotebookPen, onAdd: onAddNote },
    ];

    return <div className={`upcoming-view-container overview-dashboard ${mobileLayout ? "is-mobile-actions" : "is-desktop-actions"} ${completelyEmpty ? "is-completely-empty" : `has-content section-count-${sectionCount}`}`}>
        <div className="upcoming-scrollable-content">
            <div className="overview-content-stage">
                {completelyEmpty ? <div className="overview-empty-grid">
                    {emptySections.map(({ title, text, action, Icon, onAdd }) => <button key={title} type="button" className="overview-empty-card" aria-label={action} onClick={onAdd} disabled={!onAdd}>
                        <span className="overview-purpose-heading"><Icon size={20} aria-hidden="true" />{title}</span>
                        <span className="overview-empty-message">{text}</span>
                        <span className="overview-card-action">{action}</span>
                    </button>)}
                </div> : <>
                    <div className="overview-populated-grid">
                        {displaySchedule.length > 0 && <section className={`overview-populated-section ${displaySchedule.length === 1 ? "has-single-event" : ""}`} aria-label="Upcoming schedule">
                            <h3 className="overview-purpose-heading"><CalendarDays size={20} aria-hidden="true" />Today’s schedule<span>{displaySchedule.length}</span></h3>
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
                </>}
            </div>
        </div>
        <div className="overview-action-dock">
            {completelyEmpty ? onOpenFocusSession && <button type="button" className="overview-action-button" aria-label={focusTime ? `Return to focus session (${focusTime})` : "Open focus session"} onClick={onOpenFocusSession}><Play size={34} strokeWidth={2} aria-hidden="true" /></button> : !mobileLayout ? <div className="overview-desktop-actions" role="group" aria-label="Dashboard actions">
                {onAddNote && <button type="button" className="overview-action-button" aria-label="New note" title="New note" onClick={onAddNote}><NotebookTabs aria-hidden="true" /></button>}
                {onAddSchedule && <button type="button" className="overview-action-button" aria-label="New schedule" title="New schedule" onClick={onAddSchedule}><CalendarPlus aria-hidden="true" /></button>}
                {onAddTask && <button type="button" className="overview-action-button" aria-label="New task" title="New task" onClick={onAddTask}><ListPlus aria-hidden="true" /></button>}
                {onOpenFocusSession && <button type="button" className="overview-action-button" aria-label={focusTime ? `Return to focus session (${focusTime})` : "Open focus session"} title="Focus session" onClick={onOpenFocusSession}><Play aria-hidden="true" /></button>}
            </div> : <div ref={actionsRef} className={`overview-action-disclosure ${actionsOpen ? "is-open" : ""}`} onBlur={event => { if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) setActionsOpen(false); }}>
                <div id={actionsId} className="overview-quick-actions" role="group" aria-label="Dashboard actions" inert={!actionsOpen}>
                    {onAddNote && <button type="button" aria-label="New note" title="New note" onClick={() => runAction(onAddNote)}><NotebookPen size={28} aria-hidden="true" /></button>}
                    {onAddSchedule && <button type="button" aria-label="New schedule" title="New schedule" onClick={() => runAction(onAddSchedule)}><CalendarPlus size={28} aria-hidden="true" /></button>}
                    {onAddTask && <button type="button" aria-label="New task" title="New task" onClick={() => runAction(onAddTask)}><ListPlus size={28} aria-hidden="true" /></button>}
                    {onOpenFocusSession && <button type="button" aria-label={focusTime ? `Return to focus session (${focusTime})` : "Open focus session"} title="Focus session" onClick={() => runAction(onOpenFocusSession)}><Play size={28} aria-hidden="true" /></button>}
                </div>
                <button ref={triggerRef} type="button" className="overview-action-button" aria-label="Quick add" aria-expanded={actionsOpen} aria-controls={actionsId} onClick={() => setActionsOpen(value => !value)}><Plus size={34} strokeWidth={2} aria-hidden="true" /></button>
            </div>}
        </div>
    </div>;
}
export const UpcomingView = memo(UpcomingViewComponent);
