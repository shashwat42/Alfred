import { cloudSyncEnabled } from "../lib/localWorkspace.ts";
import { QuickCapture } from "./dashboard/QuickCapture.tsx";
import { useMobileLayout } from "../hooks/useMobileLayout.ts";
import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { Loader, ErrorState, Modal } from "./reliability/States";
import { useAuth } from "../auth/authContext.ts";
import { useAccountProfile } from "../hooks/useAccountProfile.ts";
import type { DashboardView, ScheduleItem } from "../types/dashboard.ts";
import type { NoteItem } from "../types/notes.ts";
import { useTasks, ITEMS_PER_PAGE } from "../hooks/useTasks.ts";
import { useSchedule } from "../hooks/useSchedule.ts";
import { useNotes } from "../hooks/useNotes.ts";
import { useDashboardAutoRefresh } from "../hooks/useDashboardAutoRefresh.ts";

import { DashboardHeader } from "./dashboard/DashboardHeader.tsx";
import { WorkspaceView } from "./dashboard/WorkspaceView.tsx";
import { ScheduleEventDetails } from "./dashboard/ScheduleEventDetails.tsx";
import { UpcomingView } from "./dashboard/UpcomingView.tsx";
import { ScheduleTimelineView } from "./dashboard/ScheduleTimelineView.tsx";
import { ScheduleCalendarView } from "./dashboard/ScheduleCalendarView.tsx";
import { TodoView } from "./dashboard/TodoView.tsx";
import { NotesView } from "./dashboard/NotesView.tsx";
import { SettingsView } from "./dashboard/SettingsView.tsx";
import { CalendarDialog } from "./dashboard/CalendarDialog.tsx";
import { TaskDialog } from "./dashboard/TaskDialog.tsx";
import { ScheduleDialog } from "./dashboard/ScheduleDialog.tsx";
import { QuickNoteDialog } from "./dashboard/QuickNoteDialog.tsx";
import { FocusSession } from "./focus/FocusSession.tsx";
import { useFocusSession, formatTimeMMSS } from "../hooks/useFocusSession.ts";
import { NOTIFICATION_OPEN_EVENT } from "../lib/scheduleNotifications.ts";

const EMPTY_ARRAY: never[] = [];

interface DashboardProps {
    isActive?: boolean;
    currentView?: DashboardView;
    onViewChange?: (view: DashboardView) => void;
}

export default function Dashboard({ currentView = "home", onViewChange, isActive = true }: DashboardProps) {
    const { session, loginWithGoogle } = useAuth();
    const profile = useAccountProfile(session);
    const accountId = session?.account?.id;
    const [localView, setLocalView] = useState<DashboardView>(currentView);
    const activeView = onViewChange ? currentView : localView;
    const isAndroid = useMobileLayout();
    const [eventDetails, setEventDetails] = useState<{ item: ScheduleItem; anchor: HTMLElement } | null>(null);
    const closeEventDetails = useCallback(() => setEventDetails(null), []);
    const openEventDetails = useCallback((item: ScheduleItem, anchor: HTMLElement) => setEventDetails({ item, anchor }), []);

    const [showScheduleTimeline, setShowScheduleTimeline] = useState(false);
    const [quickNoteOpen, setQuickNoteOpen] = useState(false);
    const [quickNoteDraft, setQuickNoteDraft] = useState({ title: "", content: "" });
    const [isFocusSessionOpen, setIsFocusSessionOpen] = useState(false);
    const [isAbsorbing, setIsAbsorbing] = useState(false);
    const [isExpanding, setIsExpanding] = useState(false);
    const focusTransitionRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    useEffect(() => () => {
        if (focusTransitionRef.current) clearTimeout(focusTransitionRef.current);
    }, []);
    const focusSession = useFocusSession();

    // Keep 'now' updated regularly so current time and schedule filters advance in real-time
    const [now, setNow] = useState(() => new Date());

    useEffect(() => {
        const timer = setInterval(() => {
            setNow(new Date());
        }, 30000);
        return () => clearInterval(timer);
    }, []);

    const todayDateStr = useMemo(
        () => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`,
        [now]
    );
    const currentMinutes = useMemo(
        () => now.getHours() * 60 + now.getMinutes(),
        [now]
    );

    const {
        task,
        taskPage,
        setTaskPage,
        newTask,
        setNewTask,
        newTaskPriority,
        setNewTaskPriority,
        taskError,
        setTaskError,
        isTaskDialogOpen,
        setIsTaskDialogOpen,
        handleAddTask,
        handleEditTask,
        handleStartNewTask,
        editingTaskId,
        handleToggleTaskComplete,
        handleDeleteTask,
        handleClearAllTasks,
        refreshTasks,
        loadTaskHistory,
        historyMode: taskHistoryMode,
        isLoading: tasksLoading, loadError: tasksLoadError, hasLoaded: tasksLoaded,
        isSubmitting: taskSubmitting,
    } = useTasks(accountId);

    const {
        scheduleSelectedDate,
        setScheduleSelectedDate,
        scheduleDate,
        todaySchedule,
        timelineSchedule,
        scheduleItems,
        hasSchedules,
        newScheduleTime,
        setNewScheduleTime,
        newScheduleEndTime,
        setNewScheduleEndTime,
        newScheduleDescription,
        setNewScheduleDescription,
        newScheduleTopic,
        setNewScheduleTopic,
        newScheduleDate,
        setNewScheduleDate,
        scheduleError,
        setScheduleError,
        isScheduleDialogOpen,
        setIsScheduleDialogOpen,
        isCalendarOpen,
        setIsCalendarOpen,
        currentHourRef,
        handleAddSchedule,
        handleEditSchedule,
        handleStartNewSchedule,
        editingSchedule,
        handleDeleteSchedule,
        handleClearSchedules,
        isClearing: scheduleClearing,
        handlePrevDay,
        handleNextDay,
        handleToday,
        refreshSchedule,
        isLoading: scheduleLoading, loadError: scheduleLoadError, hasLoaded: scheduleLoaded,
        isSubmitting: scheduleSubmitting,
    } = useSchedule(accountId, todayDateStr);
    const [clearScheduleScope, setClearScheduleScope] = useState<string | null>(null);

    const [notificationTarget, setNotificationTarget] = useState<{ scheduleId: string } | null>(null);
    const focusedNotification = useRef<typeof notificationTarget>(null);
    useEffect(() => {
        const open = (event: Event) => {
            const target = (event as CustomEvent<{ date: string; scheduleId: string }>).detail;
            const date = new Date(`${target.date}T12:00:00`);
            if (!Number.isNaN(date.getTime())) setScheduleSelectedDate(date);
            setNotificationTarget({ scheduleId: target.scheduleId });
        };
        window.addEventListener(NOTIFICATION_OPEN_EVENT, open);
        return () => window.removeEventListener(NOTIFICATION_OPEN_EVENT, open);
    }, [setScheduleSelectedDate]);
    useEffect(() => {
        if (!notificationTarget || notificationTarget === focusedNotification.current || activeView !== "schedule") return;
        const element = document.getElementById(`schedule-${notificationTarget.scheduleId}`);
        if (element) { focusedNotification.current = notificationTarget; element.scrollIntoView({ block: "center" }); element.focus({ preventScroll: true }); }
    }, [notificationTarget, timelineSchedule, activeView]);

    const {
        notes,
        recentNotes,
        activeNote,
        setActiveNote,
        saveNote,
        deleteNote,
        openNote,
        refreshNotes,
        notesError,
        isLoading: notesLoading, loadError: notesLoadError, hasLoaded: notesLoaded,
    } = useNotes(accountId);
    const noteParentView = useRef<"home" | "notes">("notes");
    useEffect(() => {
        if (activeView !== "notes" && activeView !== "mails") setActiveNote(null);
    }, [activeView, setActiveNote]);

    const {
        isRefreshing,
        lastRefreshedAt,
        refreshAll,
        refreshError,
    } = useDashboardAutoRefresh({
        accountId,
        refreshTasks,
        refreshSchedule,
        refreshNotes,
    });

    const activeTodaySchedule = accountId ? todaySchedule : EMPTY_ARRAY;
    const activeTimelineSchedule = accountId ? timelineSchedule : EMPTY_ARRAY;
    const activeTasks = accountId ? task : EMPTY_ARRAY;
    const activeRecentNotes = accountId ? recentNotes : EMPTY_ARRAY;
    const activeNotes = accountId ? notes : EMPTY_ARRAY;
    const showEmptyArt = tasksLoaded && scheduleLoaded && notesLoaded
        && !tasksLoadError && !scheduleLoadError && !notesLoadError
        && hasSchedules === false && activeTasks.length === 0 && activeNotes.length === 0;

    const taskPageCount = Math.ceil(activeTasks.length / ITEMS_PER_PAGE);
    const visibleTasks = useMemo(
        () =>
            activeTasks.slice(
                taskPage * ITEMS_PER_PAGE,
                (taskPage + 1) * ITEMS_PER_PAGE
            ),
        [activeTasks, taskPage]
    );

    const handleOpenFocusSession = useCallback(() => {
        if (focusTransitionRef.current) clearTimeout(focusTransitionRef.current);
        setIsExpanding(false);
        setIsAbsorbing(true);
        focusTransitionRef.current = setTimeout(() => {
            focusTransitionRef.current = null;
            setIsAbsorbing(false);
            setIsFocusSessionOpen(true);
        }, 340);
    }, []);

    const handleReturnToDashboard = useCallback(() => {
        if (focusTransitionRef.current) clearTimeout(focusTransitionRef.current);
        setIsAbsorbing(false);
        setIsFocusSessionOpen(false);
        setIsExpanding(true);
        focusTransitionRef.current = setTimeout(() => {
            focusTransitionRef.current = null;
            setIsExpanding(false);
        }, 380);
    }, []);

    useEffect(() => {
        const back = (event: Event) => {
            if (document.querySelector("dialog[open]")) return;
            if (isTaskDialogOpen || isScheduleDialogOpen || isCalendarOpen) {
                event.preventDefault(); setIsTaskDialogOpen(false); setIsScheduleDialogOpen(false); setIsCalendarOpen(false);
            } else if (isFocusSessionOpen) { event.preventDefault(); handleReturnToDashboard(); }
        };
        window.addEventListener("alfred:back", back, true);
        return () => window.removeEventListener("alfred:back", back, true);
    }, [isTaskDialogOpen, isScheduleDialogOpen, isCalendarOpen, isFocusSessionOpen, handleReturnToDashboard, setIsTaskDialogOpen, setIsScheduleDialogOpen, setIsCalendarOpen]);

    const handleViewChange = useCallback((view: DashboardView) => {
        const navigation = new CustomEvent("alfred:before-navigate", { cancelable: true, detail: () => {
            setActiveNote(null);
            if (onViewChange) onViewChange(view); else setLocalView(view);
        } });
        if (!window.dispatchEvent(navigation)) return;
        setActiveNote(null);
        if (onViewChange) {
            onViewChange(view);
        } else {
            setLocalView(view);
        }
    }, [onViewChange, setActiveNote]);

    const handleOpenNoteFromUpcoming = useCallback((note: NoteItem) => {
        noteParentView.current = "home";
        void openNote(note);
        if (onViewChange) {
            onViewChange("notes");
        } else {
            setLocalView("notes");
        }
    }, [openNote, onViewChange]);

    const [captureDrafts, setCaptureDrafts] = useState<{
        task?: { text: string; priority: typeof newTaskPriority };
        schedule?: { date: string; time: string; topic: string; endTime: string; description: string };
    }>({});
    const startCapture = (type: "note" | "task" | "schedule") => {
        setCaptureDrafts({});
        setQuickNoteDraft({ title: "", content: "" });
        if (type === "note") setQuickNoteOpen(true);
        else if (type === "task") handleStartNewTask();
        else handleStartNewSchedule();
    };

    const captureBusy = taskSubmitting || scheduleSubmitting;
    const captureTabs = (kind: "note" | "task" | "schedule") => <div className="capture-type-tabs" role="group" aria-label="Quick add type">
        {(["note", "task", "schedule"] as const).map(type => <button key={type} type="button" aria-pressed={kind === type} disabled={captureBusy} onClick={() => {
            if (type === kind) return;
            if (kind === "task") setCaptureDrafts(previous => ({ ...previous, task: { text: newTask, priority: newTaskPriority } }));
            if (kind === "schedule") setCaptureDrafts(previous => ({ ...previous, schedule: { date: newScheduleDate, time: newScheduleTime, topic: newScheduleTopic, endTime: newScheduleEndTime, description: newScheduleDescription } }));
            setQuickNoteOpen(false); setIsTaskDialogOpen(false); setIsScheduleDialogOpen(false);
            if (type === "note") setQuickNoteOpen(true);
            else if (type === "task") {
                handleStartNewTask();
                const draft = captureDrafts.task;
                if (draft) { setNewTask(draft.text); setNewTaskPriority(draft.priority); }
            } else {
                handleStartNewSchedule();
                const draft = captureDrafts.schedule;
                if (draft) { setNewScheduleDate(draft.date); setNewScheduleTime(draft.time); setNewScheduleTopic(draft.topic); setNewScheduleEndTime(draft.endTime); setNewScheduleDescription(draft.description); }
            }
        }}>{type === "note" ? "Note" : type === "task" ? "Task" : "Schedule"}</button>)}
    </div>;

    const handleSaveQuickNote = useCallback(async (text: string) => {
        const quickNoteRegex = /^Quick Note(?:\s+(\d+))?$/i;
        let maxNum = 0;
        let hasBaseQuickNote = false;

        for (const n of notes) {
            const match = (n.title || "").trim().match(quickNoteRegex);
            if (match) {
                if (match[1]) {
                    const num = parseInt(match[1], 10);
                    if (!isNaN(num) && num > maxNum) maxNum = num;
                } else {
                    hasBaseQuickNote = true;
                    if (maxNum < 1) maxNum = 1;
                }
            }
        }

        const defaultTitle = (!hasBaseQuickNote && maxNum === 0)
            ? "Quick Note"
            : `Quick Note ${Math.max(maxNum, 1) + 1}`;

        const saved = await saveNote({ title: defaultTitle, content: text });
        if (!saved) throw new Error("Could not save the quick note.");
    }, [notes, saveNote]);


    useEffect(() => {
        if (activeView === "schedule" && showScheduleTimeline && scheduleDate === todayDateStr && currentHourRef.current) {
            currentHourRef.current.scrollIntoView({ block: "center", behavior: "smooth" });
        }
    }, [activeView, showScheduleTimeline, scheduleDate, todayDateStr, currentHourRef]);

    return (
        <section className={`Dashboard ${isFocusSessionOpen ? "is-focus-mode" : ""} ${isAbsorbing ? "is-absorbing-mode" : ""}`} hidden={!isActive} inert={!isActive}>
            {isFocusSessionOpen ? (
                <FocusSession
                    returnDestination={activeView === "workspace" ? "Workspace" : "Dashboard"}
                    onReturn={handleReturnToDashboard}
                    focusSession={focusSession}
                />
            ) : (
                <>
                    <div className={`dashboard-main-card is-view-${activeView} ${["workspace", "schedule", "notes", "mails", "tasks", "todo", "settings"].includes(activeView) ? "is-section-workspace" : ""} ${isAbsorbing ? "is-absorbing" : isExpanding ? "is-expanding" : ""}`}>
                <div className="dashboard-content-area">
                    <DashboardHeader
                        accountId={accountId}
                        onRecoverSession={()=>void loginWithGoogle?.()}
                        homeName={profile.name}
                        showScheduleTimeline={showScheduleTimeline}
                        onToggleScheduleTimeline={() => setShowScheduleTimeline(value => !value)}
                        activeView={activeView}
                        handleViewChange={handleViewChange}
                        scheduleSelectedDate={scheduleSelectedDate}
                        scheduleDate={scheduleDate}
                        todayDateStr={todayDateStr}
                        setIsCalendarOpen={setIsCalendarOpen}
                        handlePrevDay={handlePrevDay}
                        handleNextDay={handleNextDay}
                        handleToday={handleToday}
                        setScheduleError={setScheduleError}
                        onAddSchedule={() => startCapture("schedule")}
                        setNewScheduleDate={setNewScheduleDate}
                        setIsScheduleDialogOpen={setIsScheduleDialogOpen}
                        activeTasks={activeTasks}
                        handleClearAllTasks={handleClearAllTasks}
                        setTaskError={setTaskError}
                        onAddTask={() => startCapture("task")}
                        onAddNote={!activeNote ? () => {
                            noteParentView.current = "notes";
                            void openNote({ _id: "", title: "", content: "", createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
                        } : undefined}
                        setIsTaskDialogOpen={setIsTaskDialogOpen}
                        isScheduleDialogOpen={isScheduleDialogOpen}
                        isTaskDialogOpen={isTaskDialogOpen}
                        onRefresh={refreshAll}
                        isRefreshing={isRefreshing}
                        lastRefreshedAt={lastRefreshedAt}
                        onClearScheduleDay={() => setClearScheduleScope(scheduleDate)}
                        onClearScheduleAll={() => setClearScheduleScope("all")}
                        isScheduleClearing={scheduleClearing || scheduleSubmitting}
                        hasScheduleForDate={activeTimelineSchedule.length > 0}
                    />

                    <div key={activeView} className="dashboard-section-body">
                    {(tasksLoading || scheduleLoading || notesLoading) && (
                        (activeView === "home" && !(tasksLoaded && scheduleLoaded && notesLoaded)) ||
                        (activeView === "schedule" && !scheduleLoaded) ||
                        ((activeView === "tasks" || activeView === "todo") && !tasksLoaded) ||
                        ((activeView === "notes" || activeView === "mails") && !notesLoaded)
                    ) && <Loader label="Loading dashboard sections…" />}
                    {Array.from(new Set([taskError, scheduleError, notesError].filter(Boolean))).map(message => <ErrorState key={message} message={message} />)}
                    {(tasksLoadError || scheduleLoadError || notesLoadError || refreshError) && <ErrorState message={tasksLoadError || scheduleLoadError || notesLoadError || refreshError || "Refresh failed"} retry={() => void refreshAll()} />}
                    {activeView === "home" && tasksLoaded && scheduleLoaded && notesLoaded && (!(tasksLoadError || scheduleLoadError || notesLoadError) || activeTasks.length + activeTodaySchedule.length + activeRecentNotes.length > 0) && (
                        <UpcomingView
                            mobileLayout={isAndroid}
                            onOpenSchedule={openEventDetails}
                            scheduleItems={activeTodaySchedule}
                            priorityTasks={activeTasks}
                            onToggleTaskComplete={handleToggleTaskComplete}
                            onDeleteTask={handleDeleteTask}
                            currentMinutes={currentMinutes}
                            recentNotes={activeRecentNotes.length ? activeRecentNotes : activeNotes.slice(0, 4)}
                            onOpenNote={handleOpenNoteFromUpcoming}
                            onAddNote={() => startCapture("note")}
                            onAddTask={() => startCapture("task")}
                            onAddSchedule={() => startCapture("schedule")}
                            onNavigate={handleViewChange}
                            onOpenFocusSession={handleOpenFocusSession}
                            focusTime={focusSession.isRunning ? formatTimeMMSS(focusSession.remainingSeconds) : undefined}
                        />
                    )}

                    {activeView === "schedule" && scheduleLoaded && (!scheduleLoadError || activeTimelineSchedule.length > 0) && (
                        <div className="schedule-view-panel" role="tabpanel" id={showScheduleTimeline ? "schedule-timeline-panel" : "schedule-calendar-panel"} aria-labelledby={showScheduleTimeline ? "schedule-timeline-tab" : "schedule-calendar-tab"}>
                        {showScheduleTimeline ? <ScheduleTimelineView
                            onOpenEvent={openEventDetails}
                            selectedEvent={eventDetails?.item}
                            showEmptyArt={showEmptyArt}
                            presentation={showScheduleTimeline ? "timeline" : "list"}
                            activeTimelineSchedule={activeTimelineSchedule}
                            scheduleDate={scheduleDate}
                            todayDateStr={todayDateStr}
                            currentMinutes={currentMinutes}
                            currentHourRef={currentHourRef}
                            handleDeleteSchedule={handleDeleteSchedule}
                            onEditSchedule={handleEditSchedule}
                        /> : <ScheduleCalendarView onOpenEvent={openEventDetails} selectedEvent={eventDetails?.item} selectedDate={scheduleSelectedDate} today={todayDateStr}
                            items={accountId ? scheduleItems : EMPTY_ARRAY} onSelectDate={setScheduleSelectedDate}
                            onEditSchedule={handleEditSchedule} onDeleteSchedule={handleDeleteSchedule} />}
                        </div>
                    )}

                    {(activeView === "tasks" || activeView === "todo") && tasksLoaded && (!tasksLoadError || activeTasks.length > 0) && (
                        <TodoView
                            showEmptyArt={showEmptyArt}
                            historyMode={taskHistoryMode}
                            onLoadHistory={loadTaskHistory}
                            visibleTasks={visibleTasks}
                            totalTasks={activeTasks.length}
                            taskPage={taskPage}
                            taskPageCount={taskPageCount}
                            setTaskPage={setTaskPage}
                            handleToggleTaskComplete={handleToggleTaskComplete}
                            handleDeleteTask={handleDeleteTask}
                            onEditTask={handleEditTask}
                        />
                    )}

                    {(activeView === "notes" || activeView === "mails") && notesLoaded && (!notesLoadError || activeNotes.length > 0) && (
                        <NotesView
                            hideCreateAction
                            operationError={notesError}
                            notes={activeNotes}
                            activeNote={activeNote}
                            onSelectNote={(note) => {
                                noteParentView.current = "notes";
                                void openNote(note);
                            }}
                            onSaveNote={saveNote}
                            onDeleteNote={deleteNote}
                            onBackToList={() => {
                                setActiveNote(null);
                                if (noteParentView.current === "home") {
                                    if (onViewChange) onViewChange("home"); else setLocalView("home");
                                }
                                noteParentView.current = "notes";
                            }}
                        />
                    )}

                    {(activeView === "notes" || activeView === "mails") && !activeNote && <QuickCapture onSave={handleSaveQuickNote} />}
                    {activeView === "workspace" && <WorkspaceView onNavigate={handleViewChange} onOpenFocusSession={isAndroid ? handleOpenFocusSession : undefined} focusTime={focusSession.isRunning ? formatTimeMMSS(focusSession.remainingSeconds) : undefined} />}
                    {activeView === "settings" && <SettingsView />}
                    </div>
                </div>

            </div>
            </>
            )}

            {eventDetails && <ScheduleEventDetails item={eventDetails.item} anchor={eventDetails.anchor} onClose={closeEventDetails} onEdit={handleEditSchedule} onDelete={handleDeleteSchedule} />}
            {clearScheduleScope && <Modal destructive title={clearScheduleScope === "all" ? (accountId&&!cloudSyncEnabled(accountId)?"Clear saved schedule dates?":"Clear all schedule dates?") : "Clear this day’s schedule?"} onClose={() => { if (!scheduleClearing) setClearScheduleScope(null); }}>
                <p>{clearScheduleScope === "all" ? (accountId&&!cloudSyncEnabled(accountId)?"This permanently deletes events saved on this device. Unloaded cloud history is kept.":"This permanently deletes every event in your schedule, across all dates.") : `This permanently deletes all your events on ${clearScheduleScope}. Other dates are kept.`} This cannot be undone.</p>
                <div className="schedule-clear-confirm-actions"><button type="button" disabled={scheduleClearing} onClick={() => setClearScheduleScope(null)}>Cancel</button><button type="button" className="danger" disabled={scheduleClearing} onClick={async () => { if (await handleClearSchedules(clearScheduleScope === "all" ? "all" : "date", clearScheduleScope === "all" ? undefined : clearScheduleScope)) setClearScheduleScope(null); }}>{scheduleClearing ? "Clearing…" : clearScheduleScope === "all" ? "Clear all dates" : "Clear day"}</button></div>
            </Modal>}
            {isCalendarOpen && (
                <CalendarDialog
                    scheduleSelectedDate={scheduleSelectedDate}
                    setScheduleSelectedDate={setScheduleSelectedDate}
                    setIsCalendarOpen={setIsCalendarOpen}
                />
            )}

            {isTaskDialogOpen && (
                <TaskDialog
                    captureTabs={!editingTaskId ? captureTabs("task") : undefined}
                    isEditing={Boolean(editingTaskId)}
                    isSubmitting={taskSubmitting}
                    newTask={newTask}
                    setNewTask={setNewTask}
                    newTaskPriority={newTaskPriority}
                    setNewTaskPriority={setNewTaskPriority}
                    handleAddTask={handleAddTask}
                    taskError={taskError}
                    setIsTaskDialogOpen={setIsTaskDialogOpen}
                />
            )}

            {isScheduleDialogOpen && (
                <ScheduleDialog
                    captureTabs={!editingSchedule ? captureTabs("schedule") : undefined}
                    isEditing={Boolean(editingSchedule)}
                    isSubmitting={scheduleSubmitting}
                    newScheduleDate={newScheduleDate}
                    setNewScheduleDate={setNewScheduleDate}
                    newScheduleEndTime={newScheduleEndTime}
                    setNewScheduleEndTime={setNewScheduleEndTime}
                    newScheduleDescription={newScheduleDescription}
                    setNewScheduleDescription={setNewScheduleDescription}
                    newScheduleTime={newScheduleTime}
                    setNewScheduleTime={setNewScheduleTime}
                    newScheduleTopic={newScheduleTopic}
                    setNewScheduleTopic={setNewScheduleTopic}
                    handleAddSchedule={handleAddSchedule}
                    scheduleError={scheduleError}
                    setIsScheduleDialogOpen={setIsScheduleDialogOpen}
                />
            )}
            {quickNoteOpen && <QuickNoteDialog onClose={() => setQuickNoteOpen(false)} onSave={saveNote} captureTabs={captureTabs("note")} draft={quickNoteDraft} onDraftChange={setQuickNoteDraft} />}
        </section>
    );
}
