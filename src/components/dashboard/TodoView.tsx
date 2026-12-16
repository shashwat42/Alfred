import type { TaskItem } from "../../types/dashboard.ts";
import { CircleCheck, SquarePen, Trash2 } from "lucide-react";
import { Pagination } from "../ui/Pagination.tsx";
import { ITEMS_PER_PAGE } from "../../hooks/useTasks.ts";
import "./tasks.css";

export function TodoView({
    onLoadHistory,
    historyMode=false,
    visibleTasks,
    taskPage,
    taskPageCount,
    setTaskPage,
    handleToggleTaskComplete,
    handleDeleteTask,
    onEditTask,
    totalTasks = visibleTasks.length,
}: {
    onLoadHistory?: () => void;
    historyMode?:boolean;
    visibleTasks: TaskItem[];
    taskPage: number;
    taskPageCount: number;
    setTaskPage: (page: number) => void;
    handleToggleTaskComplete: (id: string, currentCompleted?: boolean) => void;
    handleDeleteTask: (id: string) => void;
    onEditTask: (task: TaskItem) => void;
    totalTasks?: number;
    showEmptyArt?: boolean;
}) {
    return (
        <div className="dashboard-list-container task-page-list">
            {onLoadHistory && <button type="button" className="task-history-button" onClick={onLoadHistory}>{historyMode?"Return to saved tasks":"Load completed-task history (online)"}</button>}
            {visibleTasks.length > 0 ? (
                <ol className="todo-items-list" aria-label="Tasks" start={taskPage * ITEMS_PER_PAGE + 1}>
                    {visibleTasks.map((item, index) => {
                        const isCompleted = Boolean(item.completed);
                        const taskKey = item._id || `${item.task}-${taskPage * ITEMS_PER_PAGE + index}`;
                        return (
                            <li
                                key={taskKey}
                                className={`todo-item-row ${isCompleted ? "completed" : ""}`}
                                data-full-text={item.task}
                            >
                                <label className="todo-toggle-hit-area"><input
                                    type="checkbox"
                                    className="todo-checkbox-input"
                                    checked={isCompleted}
                                    onChange={() => handleToggleTaskComplete(item._id, isCompleted)}
                                    aria-label={isCompleted ? `Mark "${item.task}" as incomplete` : `Mark "${item.task}" as complete`}
                                /></label>
                                <div className="todo-item-main">
                                <span className="todo-item-text">{item.task}</span>
                                {item.priority && item.priority !== "normal" && (
                                    <span className={`todo-item-priority priority-${item.priority}`}>
                                        {item.priority}
                                    </span>
                                )}
                                </div>
                                <div className="todo-item-actions">
                                <button type="button" className="task-edit-btn" aria-label={`Edit "${item.task}"`} title="Edit task" onClick={() => onEditTask(item)}><SquarePen size={17} aria-hidden="true" /></button>
                                <button
                                    type="button"
                                    className="todo-item-del-btn"
                                    onClick={() => handleDeleteTask(item._id)}
                                    aria-label={`Delete "${item.task}"`}
                                    title="Delete task"
                                >
                                    <Trash2 size={16} aria-hidden="true" />
                                </button>
                                </div>
                            </li>
                        );
                    })}
                </ol>
            ) : (
                <div className="task-page-empty"><CircleCheck size={28} aria-hidden="true" /><h3>You’re all clear</h3><p>Add a task when something comes to mind.</p></div>
            )}

            {visibleTasks.length > 0 && <div className="task-page-footer"><span className="task-page-range">Showing {taskPage * ITEMS_PER_PAGE + 1}–{Math.min((taskPage + 1) * ITEMS_PER_PAGE, totalTasks)} of {totalTasks}</span><Pagination
                pageCount={taskPageCount}
                currentPage={taskPage}
                onPageChange={setTaskPage}
                label="Tasks"
                compact
            /></div>}
        </div>
    );
}
