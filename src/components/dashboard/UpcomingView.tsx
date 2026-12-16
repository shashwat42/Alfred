import { NotePreview } from "./NotePreview.tsx";
import { useState, useMemo, useEffect, useId, useRef, memo } from "react";
import { ChevronDown, ChevronUp, CalendarDays, CalendarPlus, ListPlus, NotebookPen, NotebookTabs, Play, Plus, SquareCheck } from "lucide-react";
import type { ScheduleItem, TaskItem, DashboardView } from "../../types/dashboard.ts";
import type { NoteItem } from "../../types/notes.ts";
import { eventTimeLabel } from "../../utils/timelineLayout.ts";
import { getRelativeTimeBadge, parseTimeToMinutes } from "../../utils/scheduleUtils.ts";

import "./today.css";

const PRIORITY_WEIGHT: Record<string, number> = { urgent: 4, high: 3, medium: 2, low: 1, normal: 0 };

function UpcomingViewComponent({
    mobileLayout = false, scheduleItems = [], priorityTasks = [], currentMinutes, recentNotes = [],
    onOpenSchedule, onOpenNote, onAddNote, onOpenFocusSession, focusTime, onAddTask, onAddSchedule, onToggleTaskComplete, onDeleteTask,
}: {
    mobileLayout?: boolean;
    scheduleItems?: ScheduleItem[];
    priorityTasks?: TaskItem[];
    currentMinutes?: number;
    recentNotes?: NoteItem[];
    onDeleteTask?: (id: string) => void;
    onToggleTaskComplete?: (id: string, completed?: boolean) => void;
    onOpenSchedule?: (item: ScheduleItem, anchor: HTMLElement) => void;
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
    const lastTaskTap = useRef<{ id: string; at: number; x: number; y: number } | null>(null);
    const lastTouchTask = useRef<{ id: string; at: number } | null>(null);
    const taskPointer = useRef<{ id: string; x: number; y: number; at: number } | null>(null);
    const actionsId = useId();
    const taskListId = useId();
    const [tasksExpanded, setTasksExpanded] = useState(false);
    const taskCardRef = useRef<HTMLElement>(null);
    const [collapsedTaskHeight, setCollapsedTaskHeight] = useState(0);
    const displaySchedule = useMemo(() => scheduleItems
        .filter(item => currentMinutes === undefined || parseTimeToMinutes(item.time) >= currentMinutes)
        .sort((a, b) => parseTimeToMinutes(a.time) - parseTimeToMinutes(b.time)), [scheduleItems, currentMinutes]);
    const displayTasks = useMemo(() => [...priorityTasks]
        .sort((a, b) => (PRIORITY_WEIGHT[b.priority || "normal"] || 0) - (PRIORITY_WEIGHT[a.priority || "normal"] || 0)), [priorityTasks]);
    const canExpandTasks = displayTasks.length > 3;
    const expanded = tasksExpanded && canExpandTasks;
    const openTaskCount = priorityTasks.filter(task => !task.completed).length;
    const sectionCount = Number(displaySchedule.length > 0) + Number(displayTasks.length > 0) + Number(recentNotes.length > 0);
    const completelyEmpty = sectionCount === 0;
    const [nextEvent, ...laterEvents] = displaySchedule;
    const relative = nextEvent && currentMinutes !== undefined
        ? getRelativeTimeBadge(parseTimeToMinutes(nextEvent.time), currentMinutes) : null;
    const taskCard = displayTasks.length > 0 ? <div className={`today-tasks-anchor ${!nextEvent ? "is-full-width" : ""}`} style={expanded ? { minHeight: collapsedTaskHeight } : undefined}><section ref={taskCardRef} className={`today-tasks ${expanded ? "is-expanded" : ""}`} aria-label="To do">
        <div className="today-section-heading"><h3>To do</h3><span>{openTaskCount} open</span>{canExpandTasks && <button type="button" className="today-tasks-expand" aria-expanded={expanded} aria-controls={taskListId} onClick={() => {
            if (!expanded) setCollapsedTaskHeight(taskCardRef.current?.getBoundingClientRect().height ?? 0);
            setTasksExpanded(value => !value);
        }}>{expanded ? "Collapse" : "Expand"}{expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}</button>}</div>
        <div id={taskListId} className="today-task-list" role="group" aria-label="Tasks">
            {(expanded ? displayTasks : displayTasks.slice(0, 3)).map(task => <div key={task._id} className={`today-task-row ${task.completed ? "is-completed" : ""}`}
                title="Double tap to delete task"
                onDoubleClick={event => {
                    if (event.target instanceof Element && event.target.closest("input,button")) return;
                    // Touch is handled below; avoid a synthetic double-click deleting twice.
                    if (lastTouchTask.current?.id === task._id && Date.now() - lastTouchTask.current.at < 500) return;
                    onDeleteTask?.(task._id);
                }}
                onPointerDown={event => {
                    taskPointer.current = event.pointerType === "touch" ? { id: task._id, x: event.clientX, y: event.clientY, at: Date.now() } : null;
                }}
                onPointerCancel={() => { taskPointer.current = null; lastTaskTap.current = null; }}
                onPointerUp={event => {
                    if (event.pointerType !== "touch" || event.target instanceof Element && event.target.closest("input,button")) return;
                    lastTouchTask.current = { id: task._id, at: Date.now() };
                    const start = taskPointer.current;
                    taskPointer.current = null;
                    if (!start || start.id !== task._id || Date.now() - start.at > 500 || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 12) {
                        lastTaskTap.current = null; return;
                    }
                    const previous = lastTaskTap.current;
                    const at = Date.now();
                    lastTaskTap.current = { id: task._id, at, x: event.clientX, y: event.clientY };
                    if (previous?.id === task._id && at - previous.at < 320 && Math.hypot(event.clientX - previous.x, event.clientY - previous.y) < 24) {
                        lastTaskTap.current = null;
                        event.preventDefault(); onDeleteTask?.(task._id);
                    }
                }}>
                <input type="checkbox" checked={Boolean(task.completed)} disabled={!onToggleTaskComplete} onChange={() => onToggleTaskComplete?.(task._id, task.completed)} aria-label={`${task.completed ? "Reopen" : "Complete"} task: ${task.task}`} />
                <span className="upcoming-task-text">{task.task}</span>
                <span className="today-task-priority">{task.priority || "normal"}</span>
            </div>)}
        </div>
    </section></div> : nextEvent ? <aside className="today-status today-tasks-done"><strong>All tasks done</strong><p>Add one with the new task button.</p></aside> : null;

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
        { title: "To do", text: "No tasks", action: "Add a task", Icon: SquareCheck, onAdd: onAddTask },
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
                    <div className={`today-content ${nextEvent ? "has-events" : "no-events"}`}>
                        {nextEvent ? <>
                            <button type="button" className="today-next-up" aria-label={`View event: ${nextEvent.topic}`} aria-haspopup="dialog" onClick={event => onOpenSchedule?.(nextEvent, event.currentTarget)}>
                                <p>Next up at <time>{nextEvent.endTime ? eventTimeLabel(nextEvent) : nextEvent.time}</time></p>
                                <h3 className="upcoming-schedule-card-topic">{nextEvent.topic}</h3>
                                {relative && <span>{relative === "Now" ? "Starting now" : `Starts ${relative}`}</span>}
                            </button>
                            {taskCard}
                            {laterEvents.length > 0 && <section className="today-later" aria-label="Later today">
                                <h3>Later today</h3>
                                <div className="today-event-list">{laterEvents.map((item, index) => <button type="button" key={item._id || `${item.time}-${index}`} className={`today-event-row ${item.endTime ? "has-end-time" : ""}`} aria-label={`View event: ${item.topic}`} aria-haspopup="dialog" onClick={event => onOpenSchedule?.(item, event.currentTarget)}>
                                    <time>{item.time}</time><span className="upcoming-schedule-card-topic">{item.topic}</span>
                                    {item.endTime && <span className="today-event-end event-card-end"><span>Ends</span><time>{item.endTime}</time></span>}
                                </button>)}</div>
                            </section>}
                        </> : <>
                            <section className="today-status" aria-label={openTaskCount ? "Nothing scheduled today" : "A clear day"}>
                                <strong>{openTaskCount ? "Nothing scheduled today" : "A clear day"}</strong>
                                <p>{openTaskCount ? "Your time is free. Pick a task below." : "Nothing scheduled and no open tasks."}</p>
                            </section>
                            {taskCard}
                        </>}
                        {recentNotes.length > 0 && <section className="today-notes" aria-label="Recent notes">
                            <div className="today-section-heading"><h3>Recent notes</h3></div>
                            <div className="today-note-grid">
                                {recentNotes.slice(0, 3).map(note => {
                                    const title = note.title.trim() || "No title";
                                    return <button key={note._id} type="button" className="today-note-card" onClick={() => onOpenNote?.(note)} aria-label={`Open note: ${title}`}>
                                        <strong>{title}</strong><NotePreview content={note.content || ""} className="today-note-preview" />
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
