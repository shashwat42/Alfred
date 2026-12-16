import { cloudSyncEnabled } from "../../lib/localWorkspace.ts";
import { WorkspaceSyncStatus } from "./WorkspaceSyncStatus.tsx";
import { memo, useState, type Dispatch, type SetStateAction } from "react";
import { useMobileLayout } from "../../hooks/useMobileLayout.ts";
import { RefreshCw, Plus, ArrowLeft, CalendarClock, CalendarDays, Trash2 } from "lucide-react";
import "./sectionHeader.css";
import { HeaderActions } from "./HeaderActions.tsx";
import { StructuredDialog } from "../dialogs/StructuredDialog.tsx";
import type { DashboardView, TaskItem } from "../../types/dashboard.ts";

function DashboardHeaderComponent({
    accountId,
    onRecoverSession,
    homeName = "there",
    showScheduleTimeline = false,
    onToggleScheduleTimeline,
    activeView,
    handleViewChange,
    scheduleSelectedDate,
    scheduleDate,
    todayDateStr,
    setIsCalendarOpen,
    handlePrevDay,
    handleNextDay,
    handleToday,
    setScheduleError,
    setNewScheduleDate,
    setIsScheduleDialogOpen,
    activeTasks,
    handleClearAllTasks,
    setTaskError,
    setIsTaskDialogOpen,
    isScheduleDialogOpen,
    isTaskDialogOpen,
    onRefresh,
    isRefreshing = false,
    lastRefreshedAt,
    onClearScheduleDay,
    onClearScheduleAll,
    isScheduleClearing = false,
    hasScheduleForDate = false,
    onAddTask,
    onAddSchedule,
    onAddNote,
}: {
    accountId?: string;
    onRecoverSession?: () => void;
    homeName?: string;
    showScheduleTimeline?: boolean;
    onToggleScheduleTimeline?: () => void;
    activeView: DashboardView;
    handleViewChange: (view: DashboardView) => void;
    scheduleSelectedDate: Date;
    scheduleDate: string;
    todayDateStr: string;
    setIsCalendarOpen: Dispatch<SetStateAction<boolean>>;
    handlePrevDay: () => void;
    handleNextDay: () => void;
    handleToday: () => void;
    setScheduleError: Dispatch<SetStateAction<string>>;
    setNewScheduleDate: Dispatch<SetStateAction<string>>;
    setIsScheduleDialogOpen: Dispatch<SetStateAction<boolean>>;
    activeTasks: TaskItem[];
    handleClearAllTasks: () => void;
    setTaskError: Dispatch<SetStateAction<string>>;
    setIsTaskDialogOpen: Dispatch<SetStateAction<boolean>>;
    isScheduleDialogOpen: boolean;
    isTaskDialogOpen: boolean;
    onRefresh?: () => void;
    isRefreshing?: boolean;
    lastRefreshedAt?: Date | null;
    onClearScheduleDay: () => void;
    onClearScheduleAll: () => void;
    isScheduleClearing?: boolean;
    hasScheduleForDate?: boolean;
    onAddTask?: () => void;
    onAddSchedule?: () => void;
    onAddNote?: () => void;
}) {
    const isAndroid = useMobileLayout();
    const [clearOptionsOpen, setClearOptionsOpen] = useState(false);
    const now = new Date();
    const greeting = now.getHours() < 12 ? "Good morning" : now.getHours() < 18 ? "Good afternoon" : "Good evening";
    const homeGreeting = `${greeting}, ${homeName.trim().split(/\s+/)[0] || "there"}`;
    const formattedLastRefresh = lastRefreshedAt
        ? `Last updated: ${lastRefreshedAt.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`
        : "Refresh dashboard";
    const refreshButton = onRefresh && <button
        type="button"
        className={`section-header-button dashboard-refresh-btn alfred-sync-button ${isRefreshing ? "is-refreshing" : ""}`}
        onClick={onRefresh}
        disabled={isRefreshing}
        aria-label="Refresh dashboard data"
        title={isRefreshing ? "Refreshing..." : formattedLastRefresh}
    ><RefreshCw size={20} aria-hidden="true" className={isRefreshing ? "animate-spin" : ""} /></button>;
    const isTasksView = activeView === "tasks" || activeView === "todo";
    const addTaskButton = <button className="section-header-button section-header-add section-add-trigger task-page-add" type="button" aria-label="Add to-do item" aria-haspopup="dialog" aria-expanded={isTaskDialogOpen} onClick={() => {
        if (onAddTask) { onAddTask(); return; }
        setTaskError(""); setIsTaskDialogOpen(true);
    }}><Plus size={18} aria-hidden="true" /><span>Add task</span></button>;

    return (
        <div className="dashboard-content-header dashboard-section-header">
            <div className="content-header-title-row">
                <div className="dashboard-title-group">
                {activeView === "home" && <p className="overview-date">{now.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</p>}
                <div className="dashboard-title-row">
                {isAndroid && !["home", "workspace", "settings"].includes(activeView) && <button
                    type="button" className="section-header-button dashboard-back-btn"
                    onClick={() => { const event = new Event("alfred:back", { cancelable: true }); if (window.dispatchEvent(event)) handleViewChange("workspace"); }}
                    aria-label="Back to previous screen" title="Back to previous screen"
                ><ArrowLeft size={20} aria-hidden="true" /></button>}
                <h2 className="dashboard-section-title">
                    {activeView === "home" && <span className="dashboard-greeting" title={homeGreeting} aria-label={homeGreeting}>{homeGreeting}</span>}
                    {activeView === "workspace" && "Workspace"}
                    {activeView === "schedule" && "Schedule"}
                    {(activeView === "tasks" || activeView === "todo") && "Tasks"}
                    {(activeView === "notes" || activeView === "mails") && "Notes"}
                    {activeView === "settings" && "Settings"}
                </h2>
                <HeaderActions key={activeView}>
                {isTasksView && addTaskButton}
                {activeView === "schedule" && <button className="section-header-button section-header-add section-add-trigger" type="button" aria-label="Add schedule item" disabled={isScheduleClearing} aria-haspopup="dialog" aria-expanded={isScheduleDialogOpen} onClick={() => {
                    if (onAddSchedule) { onAddSchedule(); return; }
                    setScheduleError(""); setNewScheduleDate(scheduleDate); setIsScheduleDialogOpen(true);
                }}><Plus size={20} aria-hidden="true" /><span>Add event</span></button>}
                {isTasksView && <button type="button" className="section-header-button section-header-clear" aria-label={accountId&&!cloudSyncEnabled(accountId)?"Clear saved tasks":"Clear all tasks"} title={accountId&&!cloudSyncEnabled(accountId)?"Clear saved tasks":"Clear all tasks"} onClick={handleClearAllTasks} disabled={activeTasks.length === 0}><Trash2 size={20} aria-hidden="true" /></button>}
                {activeView === "schedule" && <button type="button" className="section-header-button section-header-clear" aria-label="Clear schedule" title="Clear schedule" aria-haspopup="dialog" aria-expanded={clearOptionsOpen} disabled={isScheduleClearing} onClick={() => setClearOptionsOpen(true)}><Trash2 size={20} aria-hidden="true" /></button>}
                {(activeView === "notes" || activeView === "mails") && onAddNote && <button type="button" className="section-header-button section-header-add section-add-trigger" aria-label="Add note" onClick={onAddNote}><Plus size={20} aria-hidden="true" /><span>Add note</span></button>}
                {refreshButton}
                </HeaderActions>
                </div>
                <WorkspaceSyncStatus accountId={accountId} onSignIn={onRecoverSession} />
                </div>
            </div>

            {activeView === "schedule" && onToggleScheduleTimeline && <div className="schedule-view-segments" role="tablist" aria-label="Schedule view" onKeyDown={event => {
                const index = event.key === "ArrowRight" || event.key === "End" ? 1 : event.key === "ArrowLeft" || event.key === "Home" ? 0 : null;
                if (index === null) return;
                event.preventDefault();
                const target = event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[index];
                target?.focus(); target?.click();
            }}>
                <button type="button" id="schedule-calendar-tab" role="tab" aria-selected={!showScheduleTimeline} aria-controls="schedule-calendar-panel" tabIndex={!showScheduleTimeline ? 0 : -1} onClick={() => { if (showScheduleTimeline) onToggleScheduleTimeline(); }}><CalendarDays size={18} aria-hidden="true" />Calendar</button>
                <button type="button" id="schedule-timeline-tab" role="tab" aria-selected={showScheduleTimeline} aria-controls="schedule-timeline-panel" tabIndex={showScheduleTimeline ? 0 : -1} onClick={() => { if (!showScheduleTimeline) onToggleScheduleTimeline(); }}><CalendarClock size={18} aria-hidden="true" />Timeline</button>
            </div>}
            {activeView === "schedule" && clearOptionsOpen && <StructuredDialog title="Clear schedule" description="Choose which events to clear. You’ll confirm before anything is deleted." onClose={() => setClearOptionsOpen(false)} className="schedule-clear-options-dialog">
                <div className="schedule-clear-options">
                    <button type="button" disabled={isScheduleClearing || !hasScheduleForDate} onClick={() => { setClearOptionsOpen(false); onClearScheduleDay(); }}><CalendarDays size={20} aria-hidden="true" /><span><strong>Clear day</strong><small>{scheduleSelectedDate.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}</small></span></button>
                    <button type="button" disabled={isScheduleClearing} onClick={() => { setClearOptionsOpen(false); onClearScheduleAll(); }}><Trash2 size={20} aria-hidden="true" /><span><strong>{accountId&&!cloudSyncEnabled(accountId)?"Clear saved dates":"Clear all dates"}</strong><small>{accountId&&!cloudSyncEnabled(accountId)?"Events saved on this device":"All scheduled events"}</small></span></button>
                </div>
            </StructuredDialog>}
            {activeView === "schedule" && (
                <div className="schedule-header-actions">
                    <div className="schedule-timeline-toolbar">
                        <div className="timeline-date-nav">
                            {showScheduleTimeline && <>
                            <button
                                type="button"
                                className="timeline-nav-arrow"
                                onClick={handlePrevDay}
                                aria-label="Previous day"
                            >
                                ‹
                            </button>
                            <button
                                type="button"
                                className="timeline-date-picker-trigger"
                                onClick={() => setIsCalendarOpen((prev) => !prev)}
                                aria-label="Pick date"
                                title="Open calendar datepicker"
                            >
                                <span>
                                    {scheduleSelectedDate.toLocaleDateString("en-US", {
                                        year: "numeric",
                                        month: "2-digit",
                                        day: "2-digit",
                                    })}
                                </span>
                                <svg
                                    width="14"
                                    height="14"
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="2"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    aria-hidden="true"
                                >
                                    <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                                    <line x1="16" y1="2" x2="16" y2="6" />
                                    <line x1="8" y1="2" x2="8" y2="6" />
                                    <line x1="3" y1="10" x2="21" y2="10" />
                                </svg>
                            </button>
                            <button
                                type="button"
                                className="timeline-nav-arrow"
                                onClick={handleNextDay}
                                aria-label="Next day"
                            >
                                ›
                            </button>
                            </>}
                            <button
                                type="button"
                                className={`timeline-today-btn ${scheduleDate === todayDateStr ? "active" : ""}`}
                                onClick={handleToday}
                            >
                                Today
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {(activeView === "tasks" || activeView === "todo") && (
                <div className="section-header-actions">
                    <span className="task-list-summary" aria-live="polite">
                        {activeTasks.filter(task => !task.completed).length} open
                        <span aria-hidden="true"> · </span>{activeTasks.filter(task => task.completed).length} completed
                    </span>
                </div>
            )}
        </div>
    );
}

export const DashboardHeader = memo(DashboardHeaderComponent);

