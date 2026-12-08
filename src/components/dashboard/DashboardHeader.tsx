import { useMobileLayout } from "../../hooks/useMobileLayout.ts";
import { memo, type Dispatch, type SetStateAction } from "react";
import { RefreshCw, Plus, ArrowLeft, CalendarClock, List } from "lucide-react";
import type { DashboardView, TaskItem } from "../../types/dashboard.ts";

function DashboardHeaderComponent({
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
}: {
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
}) {
    const isAndroid = useMobileLayout();
    const now = new Date();
    const greeting = now.getHours() < 12 ? "Good morning" : now.getHours() < 18 ? "Good afternoon" : "Good evening";
    const homeGreeting = `${greeting}, ${homeName.trim().split(/\s+/)[0] || "there"}`;
    const formattedLastRefresh = lastRefreshedAt
        ? `Last updated: ${lastRefreshedAt.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`
        : "Refresh dashboard";
    const refreshButton = onRefresh && <button
        type="button"
        className={`dashboard-refresh-btn alfred-sync-button ${isRefreshing ? "is-refreshing" : ""}`}
        onClick={onRefresh}
        disabled={isRefreshing}
        aria-label="Refresh dashboard data"
        title={isRefreshing ? "Refreshing..." : formattedLastRefresh}
    ><RefreshCw size={24} className={isRefreshing ? "animate-spin" : ""} /></button>;
    const hasPageActions = ["schedule", "tasks", "todo"].includes(activeView);

    return (
        <div className={`dashboard-content-header ${activeView === "schedule" ? "is-schedule-header" : ""} ${hasPageActions ? "has-workspace-actions" : ""}`}>
            <div className="content-header-title-row">
                <div className="dashboard-title-group">
                {activeView !== "home" && <p className="overview-date">ALFRED</p>}
                {activeView === "home" && <p className="overview-date">{now.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</p>}
                <div className="dashboard-title-row">
                <h2 className="dashboard-section-title">
                    {activeView === "home" && <span className="dashboard-greeting" title={homeGreeting} aria-label={homeGreeting}>{homeGreeting}</span>}
                    {activeView === "workspace" && "Workspace"}
                    {activeView === "schedule" && "Schedule"}
                    {(activeView === "tasks" || activeView === "todo") && "Tasks"}
                    {(activeView === "notes" || activeView === "mails") && "Notes"}
                    {activeView === "settings" && "Settings"}
                </h2>
                <div className="dashboard-title-actions">
                {isAndroid && !["home", "workspace", "settings"].includes(activeView) && <button
                    type="button"
                    className="dashboard-back-btn"
                    onClick={() => { const event = new Event("alfred:back", { cancelable: true }); if (window.dispatchEvent(event)) handleViewChange("home"); }}
                    aria-label="Back to previous screen"
                ><ArrowLeft size={18} aria-hidden="true" /></button>}

                {refreshButton}
                </div>
                </div>
                <p className="overview-subtitle">{activeView === "home" ? "A little structure. A little breathing room." : activeView === "schedule" ? "A little structure for your day." : activeView === "notes" || activeView === "mails" ? "Your thoughts, kept together." : activeView === "tasks" || activeView === "todo" ? "Make room for what matters." : activeView === "settings" ? "Set up Alfred around your day." : "Everything you’re working on."}</p>
                </div>
            </div>

            {hasPageActions && <div className="dashboard-header-controls">
            {activeView === "schedule" && <div className="schedule-header-bulk-actions">
                <h3 className="workspace-list-heading">Upcoming schedule</h3>
                <button className="section-add-trigger" type="button" aria-label="Add schedule item" disabled={isScheduleClearing} aria-haspopup="dialog" aria-expanded={isScheduleDialogOpen} onClick={() => {
                    if (onAddSchedule) { onAddSchedule(); return; }
                    setScheduleError(""); setNewScheduleDate(scheduleDate); setIsScheduleDialogOpen(true);
                }}><Plus size={18} aria-hidden="true" /><span>Add event</span></button>
            </div>}
            {(activeView === "tasks" || activeView === "todo") && <div className="task-header-buttons"><h3 className="workspace-list-heading">Priority tasks</h3>

                <button className="section-add-trigger" type="button" aria-label="Add to-do item" aria-haspopup="dialog" aria-expanded={isTaskDialogOpen} onClick={() => {
                    if (onAddTask) { onAddTask(); return; }
                    setTaskError(""); setIsTaskDialogOpen(true);
                }}><Plus size={18} aria-hidden="true" /><span>Add task</span></button>
            </div>}
            </div>}
            {activeView === "schedule" && (
                <div className="schedule-header-actions">
                    <div className="schedule-timeline-toolbar">
                        <div className="timeline-date-nav">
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
                            <button
                                type="button"
                                className={`timeline-today-btn ${scheduleDate === todayDateStr ? "active" : ""}`}
                                onClick={handleToday}
                            >
                                Today
                            </button>
                        </div>
                        <div className="schedule-clear-actions">                <button className="section-clear-btn" type="button" disabled={isScheduleClearing || !hasScheduleForDate} onClick={onClearScheduleDay} title={`Clear schedule for ${scheduleDate}`}>Clear day</button>
                <button className="section-clear-btn" type="button" disabled={isScheduleClearing} onClick={onClearScheduleAll}>Clear all dates</button>
{onToggleScheduleTimeline && <button type="button" className="section-clear-btn schedule-view-toggle" onClick={onToggleScheduleTimeline} aria-label={showScheduleTimeline ? "Show schedule list" : "Show schedule timeline"} title={showScheduleTimeline ? "Show schedule list" : "Show schedule timeline"} aria-pressed={showScheduleTimeline}>{showScheduleTimeline ? <List size={18} /> : <CalendarClock size={18} />}</button>}</div>
                    </div>
                </div>
            )}

            {(activeView === "tasks" || activeView === "todo") && (
                <div className="section-header-actions">
                <button className="section-clear-btn" type="button" aria-label="Clear all tasks" onClick={handleClearAllTasks} disabled={activeTasks.length === 0}>Clear all</button>
                    <span className="task-list-summary">
                        {activeTasks.filter((task) => !task.completed).length} remaining
                        <span aria-hidden="true"> · </span>{activeTasks.length} total
                    </span>
                </div>
            )}
        </div>
    );
}

export const DashboardHeader = memo(DashboardHeaderComponent);

