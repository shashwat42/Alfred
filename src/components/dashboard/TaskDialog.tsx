import { ErrorNotice } from "../reliability/Notifications";
import type { Dispatch, FormEvent, SetStateAction, ReactNode } from "react";
import { StructuredDialog } from "../dialogs/StructuredDialog.tsx";
import type { TaskPriority } from "../../types/dashboard.ts";

const PRIORITIES: { value: TaskPriority; label: string }[] = [
    { value: "normal", label: "Normal" },
    { value: "low", label: "Low" },
    { value: "medium", label: "Medium" },
    { value: "high", label: "High" },
    { value: "urgent", label: "Urgent" },
];

export function TaskDialog({
    newTask,
    setNewTask,
    newTaskPriority,
    setNewTaskPriority,
    handleAddTask,
    taskError,
    setIsTaskDialogOpen,
    isSubmitting = false,
    isEditing = false,
    captureTabs,
}: {
    newTask: string;
    setNewTask: (task: string) => void;
    newTaskPriority: TaskPriority;
    setNewTaskPriority: (priority: TaskPriority) => void;
    handleAddTask: (e: FormEvent<HTMLFormElement>) => Promise<void>;
    taskError: string;
    setIsTaskDialogOpen: Dispatch<SetStateAction<boolean>>;
    isSubmitting?: boolean;
    isEditing?: boolean;
    captureTabs?: ReactNode;
}) {
    const close = () => { if (!isSubmitting) setIsTaskDialogOpen(false); };
    return <StructuredDialog title={isEditing ? "Edit task" : "Quick add"} description="One thing you want to get done." onClose={close} className="task-dialog structured-task-dialog capture-drawer">
        {captureTabs}
        <form className="task-add-form" onSubmit={handleAddTask} aria-busy={isSubmitting}>
            <label className="structured-field">Task<textarea disabled={isSubmitting} autoFocus data-dialog-autofocus aria-label={isEditing ? "Task text" : "New task"} required maxLength={500} placeholder="What needs to get done?" value={newTask} onChange={event => setNewTask(event.target.value)} /></label>
            <fieldset className="task-priority-picker"><legend className="task-priority-header">Priority</legend><div className="task-priority-options">
                {PRIORITIES.map(p => <button key={p.value} disabled={isSubmitting} type="button" aria-pressed={newTaskPriority === p.value} className={`task-priority-btn priority-${p.value} ${newTaskPriority === p.value ? "selected" : ""}`} onClick={() => setNewTaskPriority(p.value)}>{p.label}</button>)}
            </div></fieldset>
            <ErrorNotice message={taskError} />
            <div className="structured-dialog-actions"><button type="button" disabled={isSubmitting} onClick={close}>Cancel</button><button type="submit" className="task-submit-btn structured-primary" disabled={isSubmitting || !newTask.trim()}>{isSubmitting ? "Saving task…" : isEditing ? "Save changes" : "Add Task"}</button></div>
        </form>
    </StructuredDialog>;
}
