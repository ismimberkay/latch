import { Inbox } from "lucide-react";
import type { UiCopy } from "../../copy";
import type { Language, NavView, Task } from "../../types/models";
import { TaskItem } from "./TaskItem";

interface TaskListProps {
  tasks: Task[];
  loading: boolean;
  animationsEnabled: boolean;
  viewKey: string;
  copy: UiCopy;
  language: Language;
  activeView: NavView;
  hasSearch: boolean;
  nowMs: number;
  onToggleComplete: (id: string) => void;
  onSnooze: (
    id: string,
    options: { minutes?: number; tomorrowMorning?: boolean }
  ) => void;
  onEdit: (task: Task) => void;
  onDelete: (id: string) => void;
}

function emptyStateCopy(
  copy: UiCopy,
  activeView: NavView,
  hasSearch: boolean
): { title: string; hint: string } {
  if (hasSearch) {
    return { title: copy.empty.searchTitle, hint: copy.empty.searchHint };
  }
  switch (activeView) {
    case "today":
      return { title: copy.empty.todayTitle, hint: copy.empty.todayHint };
    case "upcoming":
      return { title: copy.empty.upcomingTitle, hint: copy.empty.upcomingHint };
    case "overdue":
      return { title: copy.empty.overdueTitle, hint: copy.empty.overdueHint };
    case "completed":
      return {
        title: copy.empty.completedTitle,
        hint: copy.empty.completedHint,
      };
    default:
      return { title: copy.empty.allTitle, hint: copy.empty.allHint };
  }
}

export function TaskList({
  tasks,
  loading,
  animationsEnabled,
  viewKey,
  copy,
  language,
  activeView,
  hasSearch,
  nowMs,
  onToggleComplete,
  onSnooze,
  onEdit,
  onDelete,
}: TaskListProps) {
  if (loading) {
    return (
      <div className="space-y-2.5">
        <div className="h-[56px] rounded-[20px] border border-white/[0.08] bg-[#151A24]/90" />
        <div className="h-[56px] rounded-[20px] border border-white/[0.08] bg-[#151A24]/90" />
        <div className="h-[56px] rounded-[20px] border border-white/[0.08] bg-[#151A24]/90" />
      </div>
    );
  }

  if (tasks.length === 0) {
    const empty = emptyStateCopy(copy, activeView, hasSearch);
    return (
      <div
        key={viewKey}
        className="latch-fade-up flex flex-col items-center justify-center rounded-[22px] border border-dashed border-white/[0.16] bg-[#151A24]/50 px-6 py-14 text-center"
      >
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-white/[0.06] text-[#8491A8]">
          <Inbox className="h-5 w-5" />
        </div>
        <h3 className="text-sm font-medium text-[#E6EAF2]">{empty.title}</h3>
        <p className="mt-1 max-w-xs text-xs text-[#93A0B8]">{empty.hint}</p>
      </div>
    );
  }

  return (
    <div key={viewKey} className="space-y-2.5 pb-6">
      {tasks.map((task, index) => (
        <TaskItem
          key={task.id}
          task={task}
          index={index}
          animationsEnabled={animationsEnabled}
          copy={copy}
          language={language}
          nowMs={nowMs}
          onToggleComplete={onToggleComplete}
          onSnooze={onSnooze}
          onEdit={onEdit}
          onDelete={onDelete}
        />
      ))}
    </div>
  );
}
