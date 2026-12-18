import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent,
} from "react";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import {
  CalendarClock,
  Clock,
  CornerDownLeft,
  Plus,
  Search,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import { getCopy } from "../../copy";
import {
  formatReminderBadge,
  isOverdue,
  isTodayLocal,
  isUpcomingLocal,
} from "../../lib/datetime";
import {
  clearCompletedTasks,
  createFromQuickInput,
  createTask,
  deleteTask,
  getStoreSnapshot,
  parseQuickInputCmd,
  restoreTask,
  setLanguage,
  snoozeAllOverdue,
  snoozeTask,
  toggleTaskComplete,
  updateTask,
} from "../../lib/ipc";
import {
  computePresetIso,
  getSchedulePresets,
  type SchedulePresetKey,
} from "../../lib/schedule";
import type {
  AppStore,
  CreateTaskInput,
  Language,
  NavView,
  Task,
  UpdateTaskInput,
} from "../../types/models";
import { SchedulePicker } from "../common/SchedulePicker";
import {
  ToastBanner,
  type ToastAction,
  type ToastMessage,
} from "../common/ToastBanner";
import { OverdueBanner } from "./OverdueBanner";
import { SettingsView } from "./SettingsView";
import { Sidebar } from "./Sidebar";
import { TaskEditorDrawer } from "./TaskEditorDrawer";
import { TaskList } from "./TaskList";
import { WindowControls } from "./WindowControls";

const TRAY_HINT_STORAGE_KEY = "latch.trayHintShown";

type ResizeEdge =
  | "East"
  | "North"
  | "NorthEast"
  | "NorthWest"
  | "South"
  | "SouthEast"
  | "SouthWest"
  | "West";

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) {
    return false;
  }
  return Boolean(
    target.closest("button, input, textarea, select, a, [data-no-drag]")
  );
}

function compareByReminderAsc(a: Task, b: Task): number {
  const ta = a.remind_at
    ? new Date(a.remind_at).getTime()
    : Number.MAX_SAFE_INTEGER;
  const tb = b.remind_at
    ? new Date(b.remind_at).getTime()
    : Number.MAX_SAFE_INTEGER;
  if (ta !== tb) {
    return ta - tb;
  }
  return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
}

export function MainWindow() {
  const [store, setStore] = useState<AppStore | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeView, setActiveView] = useState<NavView>("today");
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [inlineInput, setInlineInput] = useState("");
  const [inlineRemindAt, setInlineRemindAt] = useState<string | null>(null);
  const [inlinePreset, setInlinePreset] = useState<SchedulePresetKey | null>(
    null
  );
  const [inlinePickerOpen, setInlinePickerOpen] = useState(false);
  const [inlineBusy, setInlineBusy] = useState(false);
  const [overdueBusy, setOverdueBusy] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [savingTask, setSavingTask] = useState(false);
  const [confirmClearHeader, setConfirmClearHeader] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [isMaximized, setIsMaximized] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const closeHintTimerRef = useRef<number | null>(null);

  const showToast = useCallback(
    (
      text: string,
      tone: "info" | "error" = "info",
      options?: { action?: ToastAction; durationMs?: number }
    ) => {
      setToast({
        id: Date.now(),
        text,
        tone,
        action: options?.action,
        durationMs: options?.durationMs,
      });
    },
    []
  );

  const refreshStore = useCallback(async () => {
    try {
      const snap = await getStoreSnapshot();
      setStore(snap);
      setNowMs(Date.now());
    } catch (err) {
      showToast(String(err), "error");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void refreshStore();

    let unlistenTasks: (() => void) | undefined;
    let unlistenSettings: (() => void) | undefined;

    listen("tasks://changed", () => {
      void refreshStore();
    })
      .then((fn) => {
        unlistenTasks = fn;
      })
      .catch(() => {});

    listen("settings://changed", () => {
      void refreshStore();
    })
      .then((fn) => {
        unlistenSettings = fn;
      })
      .catch(() => {});

    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);

    return () => {
      unlistenTasks?.();
      unlistenSettings?.();
      window.clearInterval(interval);
      if (closeHintTimerRef.current !== null) {
        window.clearTimeout(closeHintTimerRef.current);
      }
    };
  }, [refreshStore]);

  const animationsEnabled = store?.settings.animations_enabled ?? true;
  const language: Language = store?.settings.language ?? "tr";
  const copy = getCopy(language);

  useEffect(() => {
    document.documentElement.dataset.motion = animationsEnabled ? "full" : "off";
  }, [animationsEnabled]);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  useEffect(() => {
    if (!confirmClearHeader) {
      return;
    }
    const timer = window.setTimeout(() => setConfirmClearHeader(false), 4000);
    return () => window.clearTimeout(timer);
  }, [confirmClearHeader]);

  useEffect(() => {
    setConfirmClearHeader(false);
  }, [activeView]);

  useEffect(() => {
    const win = getCurrentWebviewWindow();
    const syncMaximized = () => {
      win
        .isMaximized()
        .then((max) => setIsMaximized(max))
        .catch(() => {});
    };

    syncMaximized();

    let unlistenResize: (() => void) | undefined;
    win
      .onResized(() => {
        syncMaximized();
      })
      .then((fn) => {
        unlistenResize = fn;
      })
      .catch(() => {});

    return () => {
      unlistenResize?.();
    };
  }, []);

  const handleWindowMinimize = useCallback(() => {
    getCurrentWebviewWindow()
      .minimize()
      .catch(() => {});
  }, []);

  const handleWindowToggleMaximize = useCallback(() => {
    const win = getCurrentWebviewWindow();
    win
      .toggleMaximize()
      .then(() => win.isMaximized())
      .then((max) => setIsMaximized(max))
      .catch(() => {});
  }, []);

  const performWindowClose = useCallback(() => {
    const win = getCurrentWebviewWindow();
    if (!animationsEnabled) {
      win.close().catch(() => {});
      return;
    }
    setIsClosing(true);
    window.setTimeout(() => {
      win.close().catch(() => {});
    }, 135);
  }, [animationsEnabled]);

  const handleWindowClose = useCallback(() => {
    if (isClosing) {
      return;
    }
    if (closeHintTimerRef.current !== null) {
      window.clearTimeout(closeHintTimerRef.current);
      closeHintTimerRef.current = null;
      performWindowClose();
      return;
    }
    let hintAlreadyShown = true;
    try {
      hintAlreadyShown =
        window.localStorage.getItem(TRAY_HINT_STORAGE_KEY) === "1";
      if (!hintAlreadyShown) {
        window.localStorage.setItem(TRAY_HINT_STORAGE_KEY, "1");
      }
    } catch {}

    if (!hintAlreadyShown) {
      showToast(copy.banner.trayHint, "info", { durationMs: 2200 });
      closeHintTimerRef.current = window.setTimeout(() => {
        closeHintTimerRef.current = null;
        performWindowClose();
      }, 1700);
      return;
    }
    performWindowClose();
  }, [isClosing, performWindowClose, showToast, copy.banner.trayHint]);

  const handleDragMouseDown = useCallback((e: MouseEvent<HTMLElement>) => {
    if (e.button !== 0 || e.detail >= 2 || isInteractiveTarget(e.target)) {
      return;
    }
    getCurrentWebviewWindow()
      .startDragging()
      .catch(() => {});
  }, []);

  const handleHeaderDoubleClick = useCallback(
    (e: MouseEvent<HTMLElement>) => {
      if (isInteractiveTarget(e.target)) {
        return;
      }
      handleWindowToggleMaximize();
    },
    [handleWindowToggleMaximize]
  );

  const startResize = useCallback((direction: ResizeEdge) => {
    return (e: MouseEvent) => {
      if (e.button !== 0) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      getCurrentWebviewWindow()
        .startResizeDragging(direction)
        .catch(() => {});
    };
  }, []);

  const inlinePresets = useMemo(
    () =>
      getSchedulePresets(copy, [
        "15m",
        "30m",
        "1h",
        "tonight21",
        "tomorrow09",
      ]),
    [copy]
  );
  const tasks = store?.tasks ?? [];

  const dndActive = useMemo(() => {
    const until = store?.settings.dnd_until;
    if (!until) {
      return false;
    }
    return new Date(until).getTime() > nowMs;
  }, [store?.settings.dnd_until, nowMs]);

  const counts = useMemo(() => {
    let today = 0;
    let upcoming = 0;
    let overdue = 0;
    let all = 0;
    let completed = 0;

    for (const task of tasks) {
      if (task.completed) {
        completed += 1;
        continue;
      }
      all += 1;
      const taskOverdue = isOverdue(task.remind_at, false, nowMs);
      if (taskOverdue) {
        overdue += 1;
        today += 1;
      } else if (task.remind_at) {
        if (isTodayLocal(task.remind_at)) {
          today += 1;
        } else if (isUpcomingLocal(task.remind_at)) {
          upcoming += 1;
        }
      }
    }

    return { today, upcoming, overdue, all, completed };
  }, [tasks, nowMs]);

  const uniqueTags = useMemo(() => {
    const set = new Set<string>();
    for (const task of tasks) {
      if (task.completed) {
        continue;
      }
      for (const tag of task.tags) {
        set.add(tag);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [tasks]);

  useEffect(() => {
    if (activeTag && !uniqueTags.includes(activeTag)) {
      setActiveTag(null);
      setActiveView("all");
    }
  }, [activeTag, uniqueTags]);

  const visibleTasks = useMemo(() => {
    let filtered = tasks.filter((task) => {
      if (activeTag) {
        if (task.completed) {
          return false;
        }
        return task.tags.includes(activeTag);
      }

      switch (activeView) {
        case "today":
          return (
            !task.completed &&
            (isOverdue(task.remind_at, false, nowMs) ||
              isTodayLocal(task.remind_at))
          );
        case "upcoming":
          return !task.completed && isUpcomingLocal(task.remind_at);
        case "overdue":
          return !task.completed && isOverdue(task.remind_at, false, nowMs);
        case "all":
          return !task.completed;
        case "completed":
          return task.completed;
        default:
          return false;
      }
    });

    const query = search.trim().toLowerCase();
    if (query) {
      const normalizedQuery = query.startsWith("#") ? query.slice(1) : query;
      filtered = filtered.filter(
        (t) =>
          t.title.toLowerCase().includes(query) ||
          t.notes.toLowerCase().includes(query) ||
          t.tags.some((tag) => tag.toLowerCase().includes(normalizedQuery))
      );
    }

    if (activeView === "completed") {
      return [...filtered].sort((a, b) => {
        const ta = a.completed_at ? new Date(a.completed_at).getTime() : 0;
        const tb = b.completed_at ? new Date(b.completed_at).getTime() : 0;
        return tb - ta;
      });
    }

    return [...filtered].sort(compareByReminderAsc);
  }, [tasks, activeView, activeTag, search, nowMs]);

  const viewTitle = useMemo(() => {
    if (activeTag) {
      return `#${activeTag}`;
    }
    switch (activeView) {
      case "today":
        return copy.nav.today;
      case "upcoming":
        return copy.nav.upcoming;
      case "overdue":
        return copy.nav.overdue;
      case "all":
        return copy.nav.all;
      case "completed":
        return copy.nav.completed;
      case "settings":
        return copy.nav.settings;
    }
  }, [activeTag, activeView, copy.nav]);

  const handleLanguageChange = async (nextLang: Language) => {
    if (nextLang === language) {
      return;
    }
    try {
      const updated = await setLanguage(nextLang);
      setStore((prev) => (prev ? { ...prev, settings: updated } : prev));
    } catch (err) {
      showToast(String(err), "error");
    }
  };

  const handleInlineSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = inlineInput.trim();
    if (!trimmed || inlineBusy) {
      return;
    }
    setInlineBusy(true);
    try {
      if (inlineRemindAt) {
        const parsed = await parseQuickInputCmd(trimmed).catch(() => null);
        await createTask({
          title: parsed?.title?.trim() || trimmed,
          notes: "",
          priority: parsed?.priority ?? "medium",
          tags: parsed?.tags ?? [],
          recurrence: parsed?.recurrence ?? "none",
          remind_at: inlineRemindAt,
        });
      } else {
        await createFromQuickInput(trimmed);
      }
      setInlineInput("");
      setInlineRemindAt(null);
      setInlinePreset(null);
      setInlinePickerOpen(false);
      await refreshStore();
    } catch (err) {
      showToast(String(err), "error");
    } finally {
      setInlineBusy(false);
    }
  };

  const handleToggleComplete = async (id: string) => {
    try {
      await toggleTaskComplete(id);
      await refreshStore();
    } catch (err) {
      showToast(String(err), "error");
    }
  };

  const handleSnooze = async (
    id: string,
    options: { minutes?: number; tomorrowMorning?: boolean }
  ) => {
    try {
      await snoozeTask(id, options);
      await refreshStore();
    } catch (err) {
      showToast(String(err), "error");
    }
  };

  const handleSnoozeAllOverdue = async () => {
    if (overdueBusy) {
      return;
    }
    setOverdueBusy(true);
    try {
      await snoozeAllOverdue(10);
      await refreshStore();
    } catch (err) {
      showToast(String(err), "error");
    } finally {
      setOverdueBusy(false);
    }
  };

  const handleRestoreTask = useCallback(
    async (taskToRestore: Task) => {
      try {
        await restoreTask(taskToRestore);
        await refreshStore();
        showToast(copy.banner.taskRestored);
      } catch (err) {
        showToast(String(err), "error");
      }
    },
    [refreshStore, showToast, copy.banner.taskRestored]
  );

  const handleDelete = async (id: string) => {
    const deletedTask = tasks.find((t) => t.id === id) ?? null;
    try {
      await deleteTask(id);
      await refreshStore();
      if (deletedTask) {
        showToast(copy.banner.taskDeleted, "info", {
          durationMs: 5000,
          action: {
            label: copy.common.undo,
            onClick: () => {
              void handleRestoreTask(deletedTask);
            },
          },
        });
      }
    } catch (err) {
      showToast(String(err), "error");
    }
  };

  const handleClearCompletedHeader = async () => {
    if (!confirmClearHeader) {
      setConfirmClearHeader(true);
      return;
    }
    setConfirmClearHeader(false);
    try {
      const cleared = await clearCompletedTasks();
      await refreshStore();
      if (cleared > 0) {
        showToast(copy.settings.clearedCount(cleared));
      }
    } catch (err) {
      showToast(String(err), "error");
    }
  };

  const handleCreateTask = async (input: CreateTaskInput) => {
    setSavingTask(true);
    try {
      await createTask(input);
      setDrawerOpen(false);
      await refreshStore();
    } catch (err) {
      showToast(String(err), "error");
    } finally {
      setSavingTask(false);
    }
  };

  const handleUpdateTask = async (input: UpdateTaskInput) => {
    setSavingTask(true);
    try {
      await updateTask(input);
      setDrawerOpen(false);
      setEditingTask(null);
      await refreshStore();
    } catch (err) {
      showToast(String(err), "error");
    } finally {
      setSavingTask(false);
    }
  };

  const isTaskListView = activeView !== "settings";
  const showInlineCapture =
    activeView !== "settings" && activeView !== "completed";
  const showOverdueBanner =
    counts.overdue > 0 &&
    activeView !== "settings" &&
    activeView !== "completed";
  const viewKey = `${activeView}:${activeTag ?? ""}`;

  return (
    <div
      className={`h-screen w-screen select-none overflow-hidden bg-transparent ${
        isMaximized ? "p-0" : "p-2.5"
      }`}
    >
      <div
        className={`relative flex h-full w-full gap-3 overflow-hidden p-3 text-[#E6EAF2] ${
          isMaximized
            ? "rounded-none border-none bg-[#0A0D13] shadow-none"
            : "rounded-[30px] border border-white/[0.12] bg-[#0A0D13]/[0.98] shadow-[0_22px_55px_rgba(0,0,0,0.72)]"
        } ${isClosing ? "latch-window-exit" : "latch-window-enter"}`}
      >
        {!isMaximized && (
          <>
            <div className="pointer-events-none absolute inset-x-12 top-0 h-[1px] bg-gradient-to-r from-transparent via-[#4F8CFF]/45 to-transparent" />
            <div className="pointer-events-none absolute -top-24 left-1/2 h-40 w-[420px] -translate-x-1/2 rounded-full bg-[#4F8CFF]/[0.07] blur-3xl" />

            <div
              onMouseDown={startResize("North")}
              className="absolute inset-x-6 top-0 z-30 h-2 cursor-ns-resize"
            />
            <div
              onMouseDown={startResize("South")}
              className="absolute inset-x-6 bottom-0 z-30 h-2 cursor-ns-resize"
            />
            <div
              onMouseDown={startResize("West")}
              className="absolute inset-y-6 left-0 z-30 w-2 cursor-ew-resize"
            />
            <div
              onMouseDown={startResize("East")}
              className="absolute inset-y-6 right-0 z-30 w-2 cursor-ew-resize"
            />
            <div
              onMouseDown={startResize("NorthWest")}
              className="absolute left-0 top-0 z-40 h-6 w-6 cursor-nwse-resize"
            />
            <div
              onMouseDown={startResize("NorthEast")}
              className="absolute right-0 top-0 z-40 h-6 w-6 cursor-nesw-resize"
            />
            <div
              onMouseDown={startResize("SouthWest")}
              className="absolute bottom-0 left-0 z-40 h-6 w-6 cursor-nesw-resize"
            />
            <div
              onMouseDown={startResize("SouthEast")}
              className="absolute bottom-0 right-0 z-40 h-6 w-6 cursor-nwse-resize"
            />
          </>
        )}

        <Sidebar
          copy={copy}
          language={language}
          activeView={activeView}
          activeTag={activeTag}
          counts={counts}
          tags={uniqueTags}
          dndActive={dndActive}
          onSelectView={setActiveView}
          onSelectTag={setActiveTag}
          onChangeLanguage={(lang) => void handleLanguageChange(lang)}
          onHeaderMouseDown={handleDragMouseDown}
          onHeaderDoubleClick={handleHeaderDoubleClick}
        />

        <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden rounded-[24px] border border-white/[0.1] bg-[#11151C]/80 shadow-[0_12px_32px_rgba(0,0,0,0.3)]">
          <header
            onMouseDown={handleDragMouseDown}
            onDoubleClick={handleHeaderDoubleClick}
            className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-6 py-3.5"
          >
            <h1 className="min-w-[110px] truncate text-base font-semibold tracking-tight text-[#E6EAF2]">
              {viewTitle}
            </h1>

            <div className="flex shrink-0 items-center gap-2">
              {isTaskListView && (
                <>
                  <div className="relative w-40 rounded-full border border-[#3B4559] bg-[#151A23] transition-all duration-150 focus-within:border-[#4F8CFF] focus-within:bg-[#161B24] md:w-52">
                    <Search className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8491A8]" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder={copy.header.searchPlaceholder}
                      className="w-full rounded-full bg-transparent py-2 pl-9 pr-3.5 text-xs text-[#E6EAF2] placeholder-[#8491A8] outline-none"
                    />
                  </div>

                  {activeView === "completed" && counts.completed > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleClearCompletedHeader()}
                      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-2 text-xs font-medium transition-all duration-150 active:scale-[0.97] ${
                        confirmClearHeader
                          ? "border-[#EF4444]/65 bg-[#EF4444]/25 text-[#FCA5A5]"
                          : "border-white/[0.24] bg-[#151A23] text-[#B8C4D8] hover:border-[#EF4444]/50 hover:text-[#FCA5A5]"
                      }`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {confirmClearHeader
                        ? copy.header.confirmClearCompleted
                        : copy.header.clearCompleted}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setEditingTask(null);
                      setDrawerOpen(true);
                    }}
                    className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#4F8CFF] px-4 py-2 text-xs font-semibold text-[#090B0E] transition-all duration-150 hover:opacity-90 active:scale-[0.97]"
                  >
                    <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
                    {copy.header.newTask}
                  </button>
                </>
              )}

              <WindowControls
                copy={copy}
                isMaximized={isMaximized}
                onMinimize={handleWindowMinimize}
                onToggleMaximize={handleWindowToggleMaximize}
                onClose={handleWindowClose}
              />
            </div>
          </header>

          <div className="flex-1 overflow-y-auto px-6 py-4">
            {activeView === "settings" ? (
              store ? (
                <SettingsView
                  settings={store.settings}
                  copy={copy}
                  nowMs={nowMs}
                  completedCount={counts.completed}
                  onSettingsUpdated={(updated) =>
                    setStore((prev) =>
                      prev ? { ...prev, settings: updated } : prev
                    )
                  }
                  onRefreshStore={refreshStore}
                  onToast={(text, tone) => showToast(text, tone)}
                />
              ) : null
            ) : (
              <>
                {showInlineCapture && (
                  <div className="mb-4 space-y-2 rounded-2xl border border-[#3B4559] bg-[#151A23] px-4 py-3 transition-all duration-200 focus-within:border-[#4F8CFF] focus-within:bg-[#171D28] focus-within:shadow-[0_0_0_3px_rgba(79,140,255,0.14)]">
                    <form
                      onSubmit={(e) => void handleInlineSubmit(e)}
                      className="flex items-center gap-3"
                    >
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#4F8CFF]/15 text-[#7FB0FF]">
                        <Zap className="h-3.5 w-3.5" />
                      </div>
                      <input
                        type="text"
                        value={inlineInput}
                        disabled={inlineBusy}
                        onChange={(e) => setInlineInput(e.target.value)}
                        placeholder={copy.header.inlineCapturePlaceholder}
                        className="w-full bg-transparent text-sm text-[#E6EAF2] placeholder-[#8491A8] outline-none"
                      />
                      {inlineRemindAt && (
                        <span className="latch-pill-pop inline-flex shrink-0 items-center gap-1 rounded-full border border-[#4F8CFF]/45 bg-[#4F8CFF]/18 px-2.5 py-1 text-xs font-medium text-[#93B8FF]">
                          <Clock className="h-3.5 w-3.5" />
                          {formatReminderBadge(inlineRemindAt, language)}
                          <button
                            type="button"
                            onClick={() => {
                              setInlineRemindAt(null);
                              setInlinePreset(null);
                            }}
                            aria-label={copy.schedule.clearTime}
                            className="ml-0.5 rounded-full p-0.5 hover:bg-[#4F8CFF]/25"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      )}
                      {inlineInput.trim() && (
                        <button
                          type="submit"
                          disabled={inlineBusy}
                          aria-label={copy.common.add}
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#4F8CFF] text-[#090B0E] transition-opacity hover:opacity-90"
                        >
                          <CornerDownLeft className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </form>

                    <div className="flex flex-wrap items-center gap-1.5 pl-10">
                      {inlinePresets.map((preset) => {
                        const active =
                          inlinePreset === preset.key &&
                          inlineRemindAt !== null;
                        return (
                          <button
                            key={preset.key}
                            type="button"
                            onClick={() => {
                              setInlineRemindAt(computePresetIso(preset.key));
                              setInlinePreset(preset.key);
                            }}
                            className={`rounded-full border px-2.5 py-0.5 text-[13px] font-medium transition-all duration-150 active:scale-[0.96] ${
                              active
                                ? "border-[#4F8CFF]/65 bg-[#4F8CFF]/20 text-[#93B8FF]"
                                : "border-white/[0.24] bg-[#10141D] text-[#B8C4D8] hover:border-[#4F8CFF]/50 hover:text-[#FFFFFF]"
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => setInlinePickerOpen((prev) => !prev)}
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[13px] font-medium transition-all duration-150 active:scale-[0.96] ${
                          inlinePickerOpen
                            ? "border-[#4F8CFF]/65 bg-[#4F8CFF]/20 text-[#93B8FF]"
                            : "border-white/[0.24] bg-[#10141D] text-[#B8C4D8] hover:border-[#4F8CFF]/50 hover:text-[#FFFFFF]"
                        }`}
                      >
                        <CalendarClock className="h-3.5 w-3.5" />
                        {copy.schedule.pickDateTime}
                      </button>
                    </div>

                    {inlinePickerOpen && (
                      <div className="pl-10 pt-1">
                        <SchedulePicker
                          compact
                          value={inlineRemindAt}
                          language={language}
                          copy={copy}
                          onChange={(iso) => {
                            setInlineRemindAt(iso);
                            setInlinePreset(null);
                          }}
                          onApply={() => setInlinePickerOpen(false)}
                        />
                      </div>
                    )}
                  </div>
                )}

                {showOverdueBanner && (
                  <OverdueBanner
                    copy={copy}
                    count={counts.overdue}
                    showViewButton={
                      activeView !== "overdue" || activeTag !== null
                    }
                    busy={overdueBusy}
                    onSnoozeAll={() => void handleSnoozeAllOverdue()}
                    onViewOverdue={() => {
                      setActiveTag(null);
                      setActiveView("overdue");
                    }}
                  />
                )}

                <TaskList
                  tasks={visibleTasks}
                  loading={loading}
                  animationsEnabled={animationsEnabled}
                  viewKey={viewKey}
                  copy={copy}
                  language={language}
                  activeView={activeView}
                  hasSearch={search.trim().length > 0}
                  nowMs={nowMs}
                  onToggleComplete={(id) => void handleToggleComplete(id)}
                  onSnooze={(id, opts) => void handleSnooze(id, opts)}
                  onEdit={(task) => {
                    setEditingTask(task);
                    setDrawerOpen(true);
                  }}
                  onDelete={(id) => void handleDelete(id)}
                />
              </>
            )}
          </div>
        </main>

        <TaskEditorDrawer
          open={drawerOpen}
          task={editingTask}
          copy={copy}
          language={language}
          saving={savingTask}
          onClose={() => {
            setDrawerOpen(false);
            setEditingTask(null);
          }}
          onCreate={handleCreateTask}
          onUpdate={handleUpdateTask}
          onDelete={(id) => void handleDelete(id)}
        />

        <ToastBanner
          toast={toast}
          closeLabel={copy.common.close}
          onDismiss={() => setToast(null)}
        />
      </div>
    </div>
  );
}
