import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { CalendarClock, Trash2, X } from "lucide-react";
import type { UiCopy } from "../../copy";
import { formatReminderBadge } from "../../lib/datetime";
import {
  computePresetIso,
  getSchedulePresets,
  type SchedulePresetKey,
} from "../../lib/schedule";
import type {
  CreateTaskInput,
  Language,
  Priority,
  Recurrence,
  Task,
  UpdateTaskInput,
} from "../../types/models";
import { SchedulePicker } from "../common/SchedulePicker";

interface TaskEditorDrawerProps {
  open: boolean;
  task: Task | null;
  copy: UiCopy;
  language: Language;
  saving: boolean;
  onClose: () => void;
  onCreate: (input: CreateTaskInput) => Promise<void>;
  onUpdate: (input: UpdateTaskInput) => Promise<void>;
  onDelete?: (id: string) => void;
}

const PRIORITIES: Priority[] = ["low", "medium", "high"];
const RECURRENCES: Recurrence[] = [
  "none",
  "daily",
  "weekly",
  "weekdays",
  "monthly",
];
const DRAWER_PRESET_KEYS: SchedulePresetKey[] = [
  "15m",
  "30m",
  "1h",
  "tonight21",
  "tomorrow09",
];

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

function normalizeTag(input: string): string {
  let hasNonAscii = false;
  for (const ch of input) {
    if ((ch.codePointAt(0) ?? 0) > 0x7f) {
      hasNonAscii = true;
      break;
    }
  }
  let out = "";
  for (const ch of input) {
    switch (ch) {
      case "İ":
        out += "i";
        break;
      case "I":
        out += hasNonAscii ? "ı" : "i";
        break;
      case "Ğ":
        out += "ğ";
        break;
      case "Ü":
        out += "ü";
        break;
      case "Ş":
        out += "ş";
        break;
      case "Ö":
        out += "ö";
        break;
      case "Ç":
        out += "ç";
        break;
      default:
        out += ch.toLowerCase();
        break;
    }
  }
  return out;
}

function parseTagsInput(raw: string): string[] {
  const parts = raw
    .split(/[\s,]+/)
    .map((s) => normalizeTag(s.trim().replace(/^#+/, "")))
    .filter(Boolean);
  return Array.from(new Set(parts));
}

export function TaskEditorDrawer({
  open,
  task,
  copy,
  language,
  saving,
  onClose,
  onCreate,
  onUpdate,
  onDelete,
}: TaskEditorDrawerProps) {
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [remindAt, setRemindAt] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [priority, setPriority] = useState<Priority>("medium");
  const [recurrence, setRecurrence] = useState<Recurrence>("none");
  const [tagsText, setTagsText] = useState("");
  const formRef = useRef<HTMLFormElement>(null);

  const presets = useMemo(
    () => getSchedulePresets(copy, DRAWER_PRESET_KEYS),
    [copy]
  );

  useEffect(() => {
    if (!open) {
      return;
    }
    setPickerOpen(false);
    if (task) {
      setTitle(task.title);
      setNotes(task.notes);
      setRemindAt(task.remind_at);
      setPriority(task.priority);
      setRecurrence(task.recurrence);
      setTagsText(task.tags.join(", "));
    } else {
      setTitle("");
      setNotes("");
      setRemindAt(null);
      setPriority("medium");
      setRecurrence("none");
      setTagsText("");
    }
  }, [open, task]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (pickerOpen) {
          setPickerOpen(false);
          return;
        }
        onClose();
        return;
      }

      if (e.key === "Tab" && formRef.current) {
        const focusables = Array.from(
          formRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        ).filter((el) => el.offsetParent !== null);
        if (focusables.length === 0) {
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (e.shiftKey) {
          if (!active || active === first || !formRef.current.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else if (!active || active === last || !formRef.current.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, pickerOpen, onClose]);

  if (!open) {
    return null;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle || saving) {
      return;
    }
    const payload = {
      title: trimmedTitle,
      notes: notes.trim(),
      priority,
      tags: parseTagsInput(tagsText),
      remind_at: remindAt,
      recurrence,
    };

    if (task) {
      await onUpdate({ id: task.id, ...payload });
    } else {
      await onCreate(payload);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="editor-drawer-title"
      className="latch-backdrop-in fixed inset-0 z-40 bg-black/50 backdrop-blur-[2px]"
    >
      <div className="absolute inset-0" onClick={onClose} />
      <form
        ref={formRef}
        onSubmit={handleSubmit}
        className="latch-drawer-in absolute bottom-3 right-3 top-3 flex w-[388px] flex-col overflow-hidden rounded-[24px] border border-white/[0.16] bg-[#161B25] shadow-[0_20px_50px_rgba(0,0,0,0.6)]"
      >
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
          <h2
            id="editor-drawer-title"
            className="text-sm font-semibold text-[#E6EAF2]"
          >
            {task ? copy.editor.editTitle : copy.editor.createTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={copy.common.close}
            className="rounded-full p-1.5 text-[#93A0B8] transition-all duration-150 hover:bg-white/[0.1] hover:text-[#E6EAF2] active:scale-[0.95]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div>
            <label
              htmlFor="editor-title"
              className="mb-1.5 block text-xs font-medium text-[#93A0B8]"
            >
              {copy.editor.titleLabel}
            </label>
            <input
              id="editor-title"
              autoFocus
              required
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={copy.editor.titlePlaceholder}
              className="w-full rounded-2xl border border-[#3B4559] bg-[#0D1017] px-3.5 py-2.5 text-sm text-[#E6EAF2] placeholder-[#8491A8] transition-all duration-150 focus:border-[#4F8CFF]"
            />
          </div>

          <div>
            <label
              htmlFor="editor-notes"
              className="mb-1.5 block text-xs font-medium text-[#93A0B8]"
            >
              {copy.editor.notesLabel}
            </label>
            <textarea
              id="editor-notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={copy.editor.notesPlaceholder}
              className="w-full resize-none rounded-2xl border border-[#3B4559] bg-[#0D1017] px-3.5 py-2.5 text-sm text-[#E6EAF2] placeholder-[#8491A8] transition-all duration-150 focus:border-[#4F8CFF]"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor="editor-reminder"
                className="text-xs font-medium text-[#93A0B8]"
              >
                {copy.editor.reminderLabel}
              </label>
              {remindAt && (
                <button
                  type="button"
                  onClick={() => setRemindAt(null)}
                  className="rounded-full px-2 py-0.5 text-xs font-medium text-[#93A0B8] transition-colors duration-150 hover:bg-[#EF4444]/20 hover:text-[#FCA5A5]"
                >
                  {copy.editor.clearReminder}
                </button>
              )}
            </div>

            <button
              id="editor-reminder"
              type="button"
              onClick={() => setPickerOpen((prev) => !prev)}
              className={`flex w-full items-center justify-between rounded-2xl border px-3.5 py-2.5 text-left text-sm transition-all duration-150 ${
                pickerOpen
                  ? "border-[#4F8CFF] bg-[#0D1017] text-[#E6EAF2]"
                  : "border-[#3B4559] bg-[#0D1017] text-[#E6EAF2] hover:border-white/[0.34]"
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <CalendarClock
                  className={`h-4 w-4 ${
                    remindAt ? "text-[#7FB0FF]" : "text-[#8491A8]"
                  }`}
                />
                <span className={remindAt ? "text-[#E6EAF2]" : "text-[#8491A8]"}>
                  {remindAt
                    ? formatReminderBadge(remindAt, language)
                    : copy.schedule.noDateSelected}
                </span>
              </span>
              <span className="rounded-full border border-white/[0.2] bg-[#151A23] px-2.5 py-0.5 text-xs font-medium text-[#B8C4D8]">
                {copy.schedule.pickDateTime}
              </span>
            </button>

            <div className="flex flex-wrap gap-1.5">
              {presets.map((preset) => (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => setRemindAt(computePresetIso(preset.key))}
                  className="rounded-full border border-white/[0.24] bg-[#0D1017] px-2.5 py-1 text-[13px] font-medium text-[#B8C4D8] transition-all duration-150 hover:border-[#4F8CFF]/60 hover:text-[#FFFFFF] active:scale-[0.96]"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {pickerOpen && (
              <SchedulePicker
                value={remindAt}
                language={language}
                copy={copy}
                onChange={setRemindAt}
                onApply={() => setPickerOpen(false)}
              />
            )}
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-medium text-[#93A0B8]">
              {copy.editor.priorityLabel}
            </span>
            <div className="grid grid-cols-3 gap-1.5 rounded-full border border-[#3B4559] bg-[#0D1017] p-1">
              {PRIORITIES.map((p) => {
                const selected = priority === p;
                const activeTone =
                  p === "high"
                    ? "bg-[#EF4444]/25 text-[#FCA5A5]"
                    : p === "low"
                    ? "bg-[#10B981]/22 text-[#6EE7B7]"
                    : "bg-[#F59E0B]/22 text-[#FCD34D]";
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPriority(p)}
                    className={`rounded-full py-1.5 text-[13px] font-medium transition-all duration-150 active:scale-[0.97] ${
                      selected
                        ? activeTone
                        : "text-[#93A0B8] hover:text-[#E6EAF2]"
                    }`}
                  >
                    {copy.priority[p]}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-medium text-[#93A0B8]">
              {copy.editor.recurrenceLabel}
            </span>
            <div className="flex flex-wrap gap-1.5">
              {RECURRENCES.map((r) => {
                const selected = recurrence === r;
                return (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRecurrence(r)}
                    className={`rounded-full border px-3 py-1 text-[13px] font-medium transition-all duration-150 active:scale-[0.97] ${
                      selected
                        ? "border-[#4F8CFF]/60 bg-[#4F8CFF]/20 text-[#93B8FF]"
                        : "border-white/[0.24] bg-[#0D1017] text-[#B8C4D8] hover:text-[#FFFFFF]"
                    }`}
                  >
                    {copy.recurrence[r]}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label
              htmlFor="editor-tags"
              className="mb-1.5 block text-xs font-medium text-[#93A0B8]"
            >
              {copy.editor.tagsLabel}
            </label>
            <input
              id="editor-tags"
              type="text"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder={copy.editor.tagsPlaceholder}
              className="w-full rounded-2xl border border-[#3B4559] bg-[#0D1017] px-3.5 py-2.5 text-sm text-[#E6EAF2] placeholder-[#8491A8] transition-all duration-150 focus:border-[#4F8CFF]"
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-white/[0.08] px-5 py-3.5">
          {task && onDelete ? (
            <button
              type="button"
              onClick={() => {
                onDelete(task.id);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#EF4444]/40 bg-[#EF4444]/15 px-3.5 py-2 text-xs font-medium text-[#FCA5A5] transition-all duration-150 hover:bg-[#EF4444]/25 active:scale-[0.97]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {copy.editor.deleteTask}
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-white/[0.24] bg-white/[0.04] px-4 py-2 text-xs font-medium text-[#B8C4D8] transition-all duration-150 hover:bg-white/[0.1] hover:text-[#FFFFFF] active:scale-[0.97]"
            >
              {copy.common.cancel}
            </button>
            <button
              type="submit"
              disabled={saving || !title.trim()}
              className="rounded-full bg-[#4F8CFF] px-5 py-2 text-xs font-semibold text-[#090B0E] transition-all duration-150 hover:opacity-90 active:scale-[0.97] disabled:opacity-40"
            >
              {copy.common.save}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
