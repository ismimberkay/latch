import { useEffect, useRef, useState } from "react";
import { Check, Clock, Pencil, Repeat, Trash2 } from "lucide-react";
import type { UiCopy } from "../../copy";
import { formatReminderBadge, isOverdue } from "../../lib/datetime";
import type { Language, Priority, Task } from "../../types/models";

interface TaskItemProps {
  task: Task;
  index: number;
  animationsEnabled: boolean;
  copy: UiCopy;
  language: Language;
  nowMs: number;
  onToggleComplete: (id: string) => void;
  onSnooze: (
    id: string,
    options: { minutes?: number; tomorrowMorning?: boolean }
  ) => void;
  onEdit: (task: Task) => void;
  onDelete: (id: string) => void;
}

function priorityPillStyle(priority: Priority): string {
  switch (priority) {
    case "high":
      return "bg-[#EF4444] shadow-[0_0_10px_rgba(239,68,68,0.45)]";
    case "low":
      return "bg-[#10B981] shadow-[0_0_10px_rgba(16,185,129,0.4)]";
    default:
      return "bg-[#F59E0B] shadow-[0_0_10px_rgba(245,158,11,0.4)]";
  }
}

export function TaskItem({
  task,
  index,
  animationsEnabled,
  copy,
  language,
  nowMs,
  onToggleComplete,
  onSnooze,
  onEdit,
  onDelete,
}: TaskItemProps) {
  const [snoozeOpen, setSnoozeOpen] = useState(false);
  const [flipUpward, setFlipUpward] = useState(false);
  const [popKey, setPopKey] = useState(0);
  const popoverRef = useRef<HTMLDivElement>(null);
  const snoozeButtonRef = useRef<HTMLButtonElement>(null);

  const overdue = isOverdue(task.remind_at, task.completed, nowMs);
  const delayMs = animationsEnabled ? Math.min(index * 25, 200) : 0;

  useEffect(() => {
    if (!snoozeOpen) {
      return;
    }
    const handleClickOutside = (e: MouseEvent) => {
      if (
        popoverRef.current &&
        !popoverRef.current.contains(e.target as Node)
      ) {
        setSnoozeOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setSnoozeOpen(false);
        snoozeButtonRef.current?.focus();
      }
    };
    window.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [snoozeOpen]);

  const handleToggleSnooze = () => {
    setSnoozeOpen((prev) => {
      const next = !prev;
      if (next && snoozeButtonRef.current) {
        const rect = snoozeButtonRef.current.getBoundingClientRect();
        setFlipUpward(rect.bottom + 180 > window.innerHeight);
      }
      return next;
    });
  };

  return (
    <div
      style={delayMs > 0 ? { animationDelay: `${delayMs}ms` } : undefined}
      className={`latch-fade-up group flex items-center gap-3.5 rounded-[20px] border border-white/[0.08] bg-[#151A24]/90 px-4 py-3.5 transition-all duration-200 hover:-translate-y-[1px] hover:border-white/[0.16] hover:bg-[#1A202C] hover:shadow-[0_8px_20px_rgba(0,0,0,0.28)] ${
        snoozeOpen ? "relative z-30" : "relative z-0"
      }`}
    >
      <div
        className={`h-7 w-1 shrink-0 rounded-full ${priorityPillStyle(
          task.priority
        )}`}
      />

      <button
        key={popKey}
        type="button"
        onClick={() => {
          setPopKey((k) => k + 1);
          onToggleComplete(task.id);
        }}
        title={task.completed ? copy.task.markIncomplete : copy.task.markComplete}
        aria-label={
          task.completed ? copy.task.markIncomplete : copy.task.markComplete
        }
        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-all duration-200 active:scale-[0.9] ${
          popKey > 0 ? "latch-check-pop" : ""
        } ${
          task.completed
            ? "border-[#4F8CFF] bg-[#4F8CFF] text-[#090B0E]"
            : "border-white/[0.28] bg-[#0B0E13] text-transparent hover:border-[#4F8CFF]"
        }`}
      >
        <Check className="h-3 w-3 stroke-[3]" />
      </button>

      <button
        type="button"
        onClick={() => onEdit(task)}
        className="min-w-0 flex-1 rounded-lg text-left"
      >
        <div className="flex items-center gap-2">
          <span
            className={`truncate text-[14px] font-medium transition-all duration-200 ${
              task.completed
                ? "text-[#93A0B8] line-through opacity-75"
                : "text-[#E6EAF2]"
            }`}
          >
            {task.title}
          </span>
        </div>

        {task.notes && (
          <p className="mt-0.5 truncate text-xs text-[#93A0B8]">{task.notes}</p>
        )}

        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          {task.remind_at && (
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[13px] font-medium ${
                overdue
                  ? "border border-[#EF4444]/40 bg-[#EF4444]/20 text-[#FCA5A5]"
                  : task.completed
                  ? "bg-white/[0.06] text-[#93A0B8]"
                  : "bg-[#4F8CFF]/18 text-[#93B8FF]"
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              {overdue && (
                <span className="font-semibold">{copy.task.overdueBadge} ·</span>
              )}
              {formatReminderBadge(task.remind_at, language)}
            </span>
          )}

          {task.recurrence !== "none" && (
            <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.06] px-2.5 py-0.5 text-xs text-[#B8C4D8]">
              <Repeat className="h-3 w-3 text-[#7FB0FF]" />
              {copy.recurrence[task.recurrence]}
            </span>
          )}

          {task.tags.map((tag) => (
            <span
              key={tag}
              className="rounded-full bg-white/[0.06] px-2.5 py-0.5 text-xs text-[#B8C4D8]"
            >
              #{tag}
            </span>
          ))}
        </div>
      </button>

      <div className="flex shrink-0 items-center gap-1.5 opacity-75 transition-opacity duration-150 focus-within:opacity-100 group-hover:opacity-100">
        {!task.completed && (
          <div ref={popoverRef} className="relative">
            <button
              ref={snoozeButtonRef}
              type="button"
              title={copy.task.snooze}
              aria-label={copy.task.snooze}
              aria-expanded={snoozeOpen}
              onClick={handleToggleSnooze}
              className={`rounded-full p-2 transition-all duration-150 active:scale-[0.94] ${
                snoozeOpen
                  ? "bg-white/[0.12] text-[#E6EAF2]"
                  : "text-[#93A0B8] hover:bg-white/[0.09] hover:text-[#E6EAF2]"
              }`}
            >
              <Clock className="h-4 w-4" />
            </button>

            {snoozeOpen && (
              <div
                className={`latch-enter-pop absolute right-0 z-40 w-44 rounded-2xl border border-white/[0.16] bg-[#1A202C]/98 p-1.5 shadow-2xl backdrop-blur-md ${
                  flipUpward ? "bottom-full mb-2" : "top-full mt-2"
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setSnoozeOpen(false);
                    onSnooze(task.id, { minutes: 10 });
                  }}
                  className="flex w-full items-center rounded-xl px-3 py-2 text-left text-[13px] text-[#E6EAF2] transition-colors duration-150 hover:bg-white/[0.1]"
                >
                  {copy.task.snooze10m}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSnoozeOpen(false);
                    onSnooze(task.id, { minutes: 30 });
                  }}
                  className="flex w-full items-center rounded-xl px-3 py-2 text-left text-[13px] text-[#E6EAF2] transition-colors duration-150 hover:bg-white/[0.1]"
                >
                  {copy.task.snooze30m}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSnoozeOpen(false);
                    onSnooze(task.id, { minutes: 60 });
                  }}
                  className="flex w-full items-center rounded-xl px-3 py-2 text-left text-[13px] text-[#E6EAF2] transition-colors duration-150 hover:bg-white/[0.1]"
                >
                  {copy.task.snooze1h}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSnoozeOpen(false);
                    onSnooze(task.id, { tomorrowMorning: true });
                  }}
                  className="flex w-full items-center rounded-xl px-3 py-2 text-left text-[13px] text-[#E6EAF2] transition-colors duration-150 hover:bg-white/[0.1]"
                >
                  {copy.task.snoozeTomorrow}
                </button>
              </div>
            )}
          </div>
        )}

        <button
          type="button"
          title={copy.common.edit}
          aria-label={copy.common.edit}
          onClick={() => onEdit(task)}
          className="rounded-full p-2 text-[#93A0B8] transition-all duration-150 hover:bg-white/[0.09] hover:text-[#E6EAF2] active:scale-[0.94]"
        >
          <Pencil className="h-4 w-4" />
        </button>

        <button
          type="button"
          title={copy.common.delete}
          aria-label={copy.common.delete}
          onClick={() => onDelete(task.id)}
          className="rounded-full p-2 text-[#93A0B8] transition-all duration-150 hover:bg-[#EF4444]/20 hover:text-[#FCA5A5] active:scale-[0.94]"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
