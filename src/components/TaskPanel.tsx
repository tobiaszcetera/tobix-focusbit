import { useState, type FormEvent } from 'react';
import type { FocusBitTranslations } from '../i18n';
import type { TaskItem } from '../types';

interface TaskPanelProps {
  tasks: TaskItem[];
  activeTaskId: string | null;
  maxTitleLength: number;
  t: FocusBitTranslations;
  onAddTask: (title: string) => void;
  onSelectActive: (taskId: string) => void;
  onToggleDone: (taskId: string) => void;
  onDeleteTask: (taskId: string) => void;
  onClearDone: () => void;
}

export function TaskPanel({
  tasks,
  activeTaskId,
  maxTitleLength,
  t,
  onAddTask,
  onSelectActive,
  onToggleDone,
  onDeleteTask,
  onClearDone,
}: TaskPanelProps) {
  const [draftTitle, setDraftTitle] = useState('');

  const completedCount = tasks.filter((task) => task.done).length;
  const openCount = tasks.length - completedCount;
  const counterText = tasks.length > 0 ? `${completedCount}/${tasks.length} ✓` : '0/0';
  const counterLabel = t.tasks.progressLabel
    .replace('{done}', String(completedCount))
    .replace('{total}', String(tasks.length))
    .replace('{open}', String(openCount));

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = draftTitle.trim();
    if (!trimmed) {
      return;
    }
    onAddTask(trimmed);
    setDraftTitle('');
  };

  return (
    <section
      aria-labelledby="tasks-heading"
      className="pixel-card p-4 sm:p-5"
      data-testid="task-panel"
    >
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <svg
            viewBox="0 0 16 16"
            shapeRendering="crispEdges"
            className="h-4 w-4 shrink-0 text-[#22D3EE]"
            aria-hidden="true"
          >
            <rect x="2" y="3" width="3" height="3" fill="currentColor" />
            <rect x="7" y="4" width="7" height="1.5" fill="#E6EDF3" />
            <rect x="2" y="7" width="3" height="3" fill="#34D399" />
            <rect x="7" y="8" width="7" height="1.5" fill="#E6EDF3" />
            <rect x="2" y="11" width="3" height="3" fill="#FBBF24" />
            <rect x="7" y="12" width="5" height="1.5" fill="#8B98AD" />
          </svg>
          <h2 id="tasks-heading" className="font-pixel text-xs tracking-wider text-[#E6EDF3] uppercase sm:text-sm">
            {t.tasks.title}
          </h2>
          <span
            title={counterLabel}
            aria-label={counterLabel}
            data-testid="task-counter"
            className="border border-[#2A3548] bg-[#0D1117] px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-[#8B98AD]"
          >
            {counterText}
          </span>
        </div>

        {completedCount > 0 && (
          <button
            type="button"
            onClick={onClearDone}
            data-testid="task-clear-done-btn"
            className="cursor-pointer border-2 border-[#2A3548] bg-[#0D1117] px-2 py-1 font-mono text-[11px] text-[#9BA8BC] transition-colors hover:border-[#FBBF24] hover:text-[#FBBF24]"
          >
            {t.tasks.clearDone} ({completedCount})
          </button>
        )}
      </div>

      {/* Add Task Form */}
      <form onSubmit={handleSubmit} className="flex items-stretch gap-2">
        <div className="relative min-w-0 flex-1">
          <input
            type="text"
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            maxLength={maxTitleLength}
            placeholder={t.tasks.placeholder}
            aria-label={t.tasks.placeholder}
            data-testid="task-input"
            className="w-full border-2 border-[#2A3548] bg-[#0D1117] px-3 py-2 text-sm text-[#E6EDF3] placeholder:text-[#8B9BB4] focus:border-[#22D3EE] focus:outline-none"
          />
          {draftTitle.length > Math.floor(maxTitleLength * 0.75) && (
            <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 bg-[#0D1117] px-1 font-mono text-[10px] tabular-nums text-[#8B98AD]">
              {draftTitle.length}/{maxTitleLength}
            </span>
          )}
        </div>

        <button
          type="submit"
          disabled={draftTitle.trim().length === 0}
          data-testid="task-add-btn"
          className="pixel-btn shrink-0 cursor-pointer border-[#22D3EE] bg-[#22D3EE] px-3.5 py-2 font-pixel text-xs font-bold text-[#0D1117] hover:bg-[#67E8F9]"
        >
          + {t.tasks.add}
        </button>
      </form>

      {/* Task List */}
      <div className="mt-3.5 space-y-2">
        {tasks.length === 0 ? (
          <div className="border-2 border-dashed border-[#2A3548] bg-[#0D1117]/70 px-3.5 py-5 text-center text-xs leading-relaxed text-[#8B98AD]">
            {t.tasks.emptyState}
          </div>
        ) : (
          <ul className="max-h-[300px] space-y-2 overflow-y-auto pr-0.5">
            {tasks.map((task) => {
              const isActive = task.id === activeTaskId;
              return (
                <li
                  key={task.id}
                  data-testid={`task-row-${task.id}`}
                  className={`flex items-center gap-2 border-2 px-2.5 py-2 transition-colors ${
                    isActive
                      ? 'border-[#22D3EE] bg-[#1A2230]'
                      : 'border-[#2A3548] bg-[#0D1117] hover:border-[#3B4B66]'
                  }`}
                >
                  {/* Done Checkbox */}
                  <button
                    type="button"
                    onClick={() => onToggleDone(task.id)}
                    aria-pressed={task.done}
                    aria-label={`${t.tasks.toggleDoneAria}: ${task.title}`}
                    data-testid={`task-done-btn-${task.id}`}
                    className="group flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center focus-visible:outline-none"
                  >
                    <span
                      className={`flex h-5 w-5 items-center justify-center border-2 transition-colors ${
                        task.done
                          ? 'border-[#34D399] bg-[#34D399] text-[#0D1117]'
                          : 'border-[#3B4B66] bg-[#141923] text-transparent group-hover:border-[#22D3EE] group-focus-visible:border-[#22D3EE]'
                      }`}
                    >
                      <svg
                        viewBox="0 0 16 16"
                        shapeRendering="crispEdges"
                        className="h-3.5 w-3.5"
                        aria-hidden="true"
                      >
                        <path
                          d="M13 3h2v2h-1v1h-1v1h-1v1h-1v1h-1v1H9v1H8v1H6v-1H5v-1H4V9H3V8H2V6h2v1h1v1h1v1h2V8h1V7h1V6h1V5h1V4h1V3z"
                          fill="currentColor"
                        />
                      </svg>
                    </span>
                  </button>

                  {/* Task Title / Select Active Toggle */}
                  <button
                    type="button"
                    onClick={() => onSelectActive(task.id)}
                    aria-pressed={isActive}
                    aria-label={`${t.tasks.setActiveAria}: ${task.title}`}
                    data-testid={`task-select-btn-${task.id}`}
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
                  >
                    <span
                      className={`min-w-0 flex-1 break-words text-sm leading-snug ${
                        task.done
                          ? 'text-[#8B9BB4] line-through'
                          : isActive
                            ? 'font-medium text-[#E6EDF3]'
                            : 'text-[#C9D3DF]'
                      }`}
                    >
                      {task.title}
                    </span>

                    {isActive && (
                      <span className="shrink-0 border border-[#22D3EE]/60 bg-[#22D3EE]/15 px-1.5 py-0.5 font-pixel text-[11px] tracking-wider text-[#22D3EE]">
                        {t.tasks.activeBadge}
                      </span>
                    )}
                  </button>

                  {/* Completed Pomodoros Badge */}
                  <span
                    title={`${t.tasks.pomodorosLabel}: ${task.completedPomodoros}`}
                    aria-label={`${t.tasks.pomodorosLabel}: ${task.completedPomodoros}`}
                    className={`shrink-0 border px-1.5 py-0.5 font-mono text-[11px] tabular-nums ${
                      task.completedPomodoros > 0
                        ? 'border-[#FBBF24]/50 bg-[#FBBF24]/10 text-[#FBBF24]'
                        : 'border-[#2A3548] bg-[#141923] text-[#8B9BB4]'
                    }`}
                  >
                    [{task.completedPomodoros}]
                  </span>

                  {/* Delete Button */}
                  <button
                    type="button"
                    onClick={() => onDeleteTask(task.id)}
                    aria-label={`${t.tasks.deleteTaskAria}: ${task.title}`}
                    data-testid={`task-delete-btn-${task.id}`}
                    className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center border border-transparent text-[#8B9BB4] transition-colors hover:border-[#F87171]/60 hover:bg-[#F87171]/10 hover:text-[#F87171]"
                  >
                    <svg
                      viewBox="0 0 16 16"
                      shapeRendering="crispEdges"
                      className="h-3.5 w-3.5"
                      aria-hidden="true"
                    >
                      <path
                        d="M3 3h2v2h2v2h2V5h2V3h2v2h-2v2H9v2h2v2h2v2h-2v-2H9V9H7v2H5v2H3v-2h2V9h2V7H5V5H3V3z"
                        fill="currentColor"
                      />
                    </svg>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
