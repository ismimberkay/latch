import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { listen } from "@tauri-apps/api/event";
import { LogicalSize } from "@tauri-apps/api/dpi";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import {
  CalendarClock,
  Clock,
  CornerDownLeft,
  Repeat,
  Tag,
  X,
  Zap,
} from "lucide-react";
import { getCopy } from "../../copy";
import { formatReminderBadge } from "../../lib/datetime";
import {
  createFromQuickInput,
  createTask,
  getStoreSnapshot,
  parseQuickInputCmd,
} from "../../lib/ipc";
import {
  computePresetIso,
  getSchedulePresets,
  type SchedulePresetKey,
} from "../../lib/schedule";
import type {
  Language,
  ParsedQuickInput,
  Priority,
  Recurrence,
} from "../../types/models";
import { SchedulePicker } from "../common/SchedulePicker";

const DRAFT_STORAGE_KEY = "latch.quickAddDraft";

interface QuickAddDraft {
  raw: string;
  manualRemindAt: string | null;
  manualPriority: Priority | null;
  manualRecurrence: Recurrence | null;
}

function initialLanguageFromQuery(): Language {
  const param = new URLSearchParams(window.location.search).get("lang");
  return param === "en" ? "en" : "tr";
}

function loadDraft(): QuickAddDraft {
  try {
    const rawJson = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!rawJson) {
      return {
        raw: "",
        manualRemindAt: null,
        manualPriority: null,
        manualRecurrence: null,
      };
    }
    const data = JSON.parse(rawJson) as Partial<QuickAddDraft>;
    return {
      raw: typeof data.raw === "string" ? data.raw : "",
      manualRemindAt:
        typeof data.manualRemindAt === "string" ? data.manualRemindAt : null,
      manualPriority:
        data.manualPriority === "low" ||
        data.manualPriority === "medium" ||
        data.manualPriority === "high"
          ? data.manualPriority
          : null,
      manualRecurrence:
        data.manualRecurrence === "none" ||
        data.manualRecurrence === "daily" ||
        data.manualRecurrence === "weekly" ||
        data.manualRecurrence === "weekdays" ||
        data.manualRecurrence === "monthly"
          ? data.manualRecurrence
          : null,
    };
  } catch {
    return {
      raw: "",
      manualRemindAt: null,
      manualPriority: null,
      manualRecurrence: null,
    };
  }
}

function clearDraftStorage() {
  try {
    window.localStorage.removeItem(DRAFT_STORAGE_KEY);
  } catch {}
}

const PRIORITY_CYCLE: Priority[] = ["low", "medium", "high"];
const RECURRENCE_CYCLE: Recurrence[] = [
  "none",
  "daily",
  "weekdays",
  "weekly",
  "monthly",
];

function priorityBadgeClass(priority: Priority): string {
  switch (priority) {
    case "high":
      return "bg-[#EF4444]/20 text-[#FCA5A5] border-[#EF4444]/40 hover:bg-[#EF4444]/30";
    case "low":
      return "bg-[#10B981]/18 text-[#6EE7B7] border-[#10B981]/40 hover:bg-[#10B981]/28";
    default:
      return "bg-[#F59E0B]/18 text-[#FCD34D] border-[#F59E0B]/40 hover:bg-[#F59E0B]/28";
  }
}

export function QuickAddWindow() {
  const initialDraft = useMemo(() => loadDraft(), []);
  const [language, setLanguage] = useState<Language>(initialLanguageFromQuery);
  const [raw, setRaw] = useState(initialDraft.raw);
  const [parsed, setParsed] = useState<ParsedQuickInput | null>(null);
  const [manualRemindAt, setManualRemindAt] = useState<string | null>(
    initialDraft.manualRemindAt
  );
  const [activePreset, setActivePreset] = useState<SchedulePresetKey | null>(
    null
  );
  const [manualPriority, setManualPriority] = useState<Priority | null>(
    initialDraft.manualPriority
  );
  const [manualRecurrence, setManualRecurrence] = useState<Recurrence | null>(
    initialDraft.manualRecurrence
  );
  const [pickerOpen, setPickerOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const seqRef = useRef(0);
  const prevParsedRemindAtRef = useRef<string | null>(null);

  const copy = getCopy(language);
  const presets = useMemo(() => getSchedulePresets(copy), [copy]);

  const closeWindow = useCallback(() => {
    getCurrentWebviewWindow()
      .close()
      .catch(() => {});
  }, []);

  useEffect(() => {
    const isEmpty =
      !raw &&
      manualRemindAt === null &&
      manualPriority === null &&
      manualRecurrence === null;
    if (isEmpty) {
      clearDraftStorage();
      return;
    }
    try {
      const payload: QuickAddDraft = {
        raw,
        manualRemindAt,
        manualPriority,
        manualRecurrence,
      };
      window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(payload));
    } catch {}
  }, [raw, manualRemindAt, manualPriority, manualRecurrence]);

  useEffect(() => {
    let active = true;
    const syncPreferences = () => {
      getStoreSnapshot()
        .then((snap) => {
          if (!active) {
            return;
          }
          setLanguage(snap.settings.language);
          document.documentElement.lang = snap.settings.language;
          document.documentElement.dataset.motion = snap.settings
            .animations_enabled
            ? "full"
            : "off";
        })
        .catch(() => {});
    };

    syncPreferences();
    inputRef.current?.focus();

    let unlistenTasks: (() => void) | undefined;
    let unlistenSettings: (() => void) | undefined;

    listen("tasks://changed", syncPreferences)
      .then((fn) => {
        unlistenTasks = fn;
      })
      .catch(() => {});

    listen("settings://changed", syncPreferences)
      .then((fn) => {
        unlistenSettings = fn;
      })
      .catch(() => {});

    return () => {
      active = false;
      unlistenTasks?.();
      unlistenSettings?.();
    };
  }, []);

  useEffect(() => {
    const handleWindowKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") {
        return;
      }
      e.preventDefault();
      if (pickerOpen) {
        setPickerOpen(false);
        inputRef.current?.focus();
        return;
      }
      clearDraftStorage();
      setRaw("");
      setManualRemindAt(null);
      setActivePreset(null);
      setManualPriority(null);
      setManualRecurrence(null);
      closeWindow();
    };
    window.addEventListener("keydown", handleWindowKeyDown);
    return () => {
      window.removeEventListener("keydown", handleWindowKeyDown);
    };
  }, [pickerOpen, closeWindow]);

  useEffect(() => {
    const targetHeight = pickerOpen ? 524 : 258;
    getCurrentWebviewWindow()
      .setSize(new LogicalSize(580, targetHeight))
      .catch(() => {});
  }, [pickerOpen]);

  useEffect(() => {
    const trimmed = raw.trim();
    if (!trimmed) {
      setParsed(null);
      prevParsedRemindAtRef.current = null;
      setError(null);
      return;
    }

    const requestId = ++seqRef.current;
    parseQuickInputCmd(raw)
      .then((res) => {
        if (seqRef.current === requestId) {
          if (
            res.remind_at !== null &&
            res.remind_at !== prevParsedRemindAtRef.current
          ) {
            setManualRemindAt(null);
            setActivePreset(null);
          }
          prevParsedRemindAtRef.current = res.remind_at;
          setParsed(res);
          setError(null);
        }
      })
      .catch(() => {});
  }, [raw]);

  const effectiveRemindAt = manualRemindAt ?? parsed?.remind_at ?? null;
  const effectivePriority: Priority =
    manualPriority ?? parsed?.priority ?? "medium";
  const effectiveRecurrence: Recurrence =
    manualRecurrence ?? parsed?.recurrence ?? "none";

  const keepInputFocus = (e: MouseEvent) => {
    e.preventDefault();
  };

  const handleBackgroundMouseDown = (e: MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) {
      return;
    }
    const target = e.target as HTMLElement;
    if (target.closest("input, button, textarea, select, a, [role='button']")) {
      return;
    }
    getCurrentWebviewWindow()
      .startDragging()
      .catch(() => {});
  };

  const handleSelectPreset = (key: SchedulePresetKey) => {
    setManualRemindAt(computePresetIso(key));
    setActivePreset(key);
    inputRef.current?.focus();
  };

  const handleClearManualTime = () => {
    setManualRemindAt(null);
    setActivePreset(null);
    inputRef.current?.focus();
  };

  const handleCyclePriority = () => {
    const idx = PRIORITY_CYCLE.indexOf(effectivePriority);
    setManualPriority(PRIORITY_CYCLE[(idx + 1) % PRIORITY_CYCLE.length]);
    inputRef.current?.focus();
  };

  const handleCycleRecurrence = () => {
    const idx = RECURRENCE_CYCLE.indexOf(effectiveRecurrence);
    setManualRecurrence(
      RECURRENCE_CYCLE[(idx + 1) % RECURRENCE_CYCLE.length]
    );
    inputRef.current?.focus();
  };

  const handleSubmit = async () => {
    const trimmed = raw.trim();
    if (!trimmed || submitting) {
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const hasManualOverride =
        manualRemindAt !== null ||
        manualPriority !== null ||
        manualRecurrence !== null;

      if (hasManualOverride) {
        const latestParsed =
          parsed ?? (await parseQuickInputCmd(trimmed).catch(() => null));
        await createTask({
          title: latestParsed?.title?.trim() || trimmed,
          notes: "",
          priority: manualPriority ?? latestParsed?.priority ?? "medium",
          tags: latestParsed?.tags ?? [],
          recurrence: manualRecurrence ?? latestParsed?.recurrence ?? "none",
          remind_at: manualRemindAt ?? latestParsed?.remind_at ?? null,
        });
      } else {
        await createFromQuickInput(trimmed);
      }
      clearDraftStorage();
      closeWindow();
    } catch {
      setSubmitting(false);
      setError(copy.quickAdd.errorFallback);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      void handleSubmit();
    }
  };

  return (
    <div className="h-screen w-screen bg-transparent p-2">
      <div
        onMouseDown={handleBackgroundMouseDown}
        className="latch-enter-pop flex h-full w-full select-none flex-col justify-between overflow-hidden rounded-[26px] border border-white/[0.16] bg-[#131720]/[0.98] px-5 py-3.5 shadow-[0_16px_40px_rgba(0,0,0,0.58)]"
      >
        <div className="space-y-2.5">
          <div className="flex items-center gap-3 rounded-xl px-1 py-0.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#4F8CFF]/15 text-[#7FB0FF]">
              <Zap className="h-4 w-4" />
            </div>
            <input
              ref={inputRef}
              autoFocus
              type="text"
              value={raw}
              disabled={submitting}
              onChange={(e) => setRaw(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={copy.quickAdd.placeholder}
              className="w-full bg-transparent text-[17px] font-medium text-[#E6EAF2] placeholder-[#8491A8] outline-none"
            />
            <button
              type="button"
              onMouseDown={keepInputFocus}
              onClick={() => void handleSubmit()}
              disabled={submitting || !raw.trim()}
              aria-label={copy.common.save}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#4F8CFF] text-[#090B0E] transition-all duration-150 hover:opacity-90 active:scale-[0.95] disabled:bg-white/[0.08] disabled:text-[#8491A8]"
            >
              <CornerDownLeft className="h-4 w-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {presets.map((preset) => {
              const isActive =
                activePreset === preset.key && manualRemindAt !== null;
              return (
                <button
                  key={preset.key}
                  type="button"
                  onMouseDown={keepInputFocus}
                  onClick={() => handleSelectPreset(preset.key)}
                  className={`rounded-full border px-2.5 py-0.5 text-[13px] font-medium transition-all duration-150 active:scale-[0.96] ${
                    isActive
                      ? "border-[#4F8CFF]/70 bg-[#4F8CFF]/20 text-[#93B8FF]"
                      : "border-white/[0.24] bg-[#1A202C] text-[#B8C4D8] hover:border-[#4F8CFF]/50 hover:text-[#FFFFFF]"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}

            <button
              type="button"
              onMouseDown={keepInputFocus}
              onClick={() => setPickerOpen((prev) => !prev)}
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[13px] font-medium transition-all duration-150 active:scale-[0.96] ${
                pickerOpen
                  ? "border-[#4F8CFF]/70 bg-[#4F8CFF]/20 text-[#93B8FF]"
                  : "border-white/[0.24] bg-[#1A202C] text-[#B8C4D8] hover:border-[#4F8CFF]/50 hover:text-[#FFFFFF]"
              }`}
            >
              <CalendarClock className="h-3.5 w-3.5" />
              {copy.schedule.pickDateTime}
            </button>

            {manualRemindAt && (
              <button
                type="button"
                onMouseDown={keepInputFocus}
                onClick={handleClearManualTime}
                aria-label={copy.schedule.clearTime}
                className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-white/[0.24] bg-[#1A202C] text-[#93A0B8] transition-colors hover:border-[#EF4444]/50 hover:bg-[#EF4444]/20 hover:text-[#FCA5A5]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {pickerOpen && (
            <SchedulePicker
              compact
              preserveFocus
              value={effectiveRemindAt}
              language={language}
              copy={copy}
              onChange={(iso) => {
                setManualRemindAt(iso);
                setActivePreset(null);
              }}
              onApply={() => {
                setPickerOpen(false);
                inputRef.current?.focus();
              }}
            />
          )}
        </div>

        <div className="space-y-1.5">
          <div className="flex min-h-[28px] flex-wrap items-center gap-1.5 overflow-hidden">
            {effectiveRemindAt ? (
              <span className="latch-pill-pop inline-flex items-center gap-1 rounded-full border border-[#4F8CFF]/45 bg-[#4F8CFF]/18 px-2.5 py-0.5 text-[13px] font-medium text-[#93B8FF]">
                <Clock className="h-3.5 w-3.5" />
                {formatReminderBadge(effectiveRemindAt, language)}
              </span>
            ) : (
              <span className="latch-pill-pop inline-flex items-center rounded-full border border-white/[0.2] bg-[#1A202C] px-2.5 py-0.5 text-[13px] font-medium text-[#93A0B8]">
                {copy.quickAdd.plainTodo}
              </span>
            )}

            <button
              type="button"
              onMouseDown={keepInputFocus}
              onClick={handleCyclePriority}
              className={`latch-pill-pop inline-flex items-center rounded-full border px-2.5 py-0.5 text-[13px] font-medium transition-colors ${priorityBadgeClass(
                effectivePriority
              )}`}
            >
              {copy.priority[effectivePriority]}
            </button>

            <button
              type="button"
              onMouseDown={keepInputFocus}
              onClick={handleCycleRecurrence}
              className={`latch-pill-pop inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[13px] font-medium transition-colors ${
                effectiveRecurrence !== "none"
                  ? "border-[#4F8CFF]/45 bg-[#4F8CFF]/18 text-[#93B8FF]"
                  : "border-white/[0.24] bg-[#1A202C] text-[#93A0B8] hover:text-[#E6EAF2]"
              }`}
            >
              <Repeat className="h-3.5 w-3.5" />
              {copy.recurrence[effectiveRecurrence]}
            </button>

            {parsed?.tags.map((tag) => (
              <span
                key={tag}
                className="latch-pill-pop inline-flex items-center gap-1 rounded-full border border-white/[0.2] bg-[#1A202C] px-2.5 py-0.5 text-xs text-[#B8C4D8]"
              >
                <Tag className="h-3 w-3" />#{tag}
              </span>
            ))}
          </div>

          <div className="flex items-center justify-between text-xs text-[#8491A8]">
            <span className="truncate">
              {error ? (
                <span className="text-[#FCA5A5]">{error}</span>
              ) : submitting ? (
                copy.quickAdd.submitting
              ) : (
                copy.quickAdd.syntaxGuide
              )}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
