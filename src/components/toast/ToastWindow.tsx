import { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { BellRing, Check, Clock, Volume2, VolumeX, X } from "lucide-react";
import { getCopy } from "../../copy";
import {
  dismissToast,
  getActiveToasts,
  getStoreSnapshot,
  openMainWindow,
  snoozeTask,
  toggleTaskComplete,
} from "../../lib/ipc";
import type { Language, Priority, ToastPayload } from "../../types/models";

const DEFAULT_TOAST_DURATION_MS = 2500;
const MISSED_MIN_DURATION_MS = 8000;

function initialLanguageFromQuery(): Language {
  const param = new URLSearchParams(window.location.search).get("lang");
  return param === "en" ? "en" : "tr";
}

function accentColor(priority: Priority, isMissed: boolean): string {
  if (isMissed || priority === "high") {
    return "#EF4444";
  }
  if (priority === "low") {
    return "#10B981";
  }
  return "#4F8CFF";
}

export function ToastWindow() {
  const [toasts, setToasts] = useState<ToastPayload[]>([]);
  const [language, setLanguage] = useState<Language>(initialLanguageFromQuery);
  const [toastDurationMs, setToastDurationMs] = useState<number>(
    DEFAULT_TOAST_DURATION_MS
  );
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [hovered, setHovered] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(100);
  const elapsedRef = useRef(0);
  const lastFrameRef = useRef<number | null>(null);
  const dismissingRef = useRef<string | null>(null);

  const copy = getCopy(language);
  const current = toasts[0] ?? null;
  const queuedExtra = toasts.length > 1 ? toasts.length - 1 : 0;

  const effectiveDurationMs =
    !current || toastDurationMs === 0
      ? 0
      : current.is_missed
      ? Math.max(toastDurationMs, MISSED_MIN_DURATION_MS)
      : toastDurationMs;

  const loadToasts = useCallback(async () => {
    try {
      const items = await getActiveToasts();
      setToasts(items);
    } catch {}
  }, []);

  const syncSettings = useCallback(async () => {
    try {
      const snap = await getStoreSnapshot();
      setLanguage(snap.settings.language);
      setToastDurationMs(snap.settings.toast_duration_ms ?? DEFAULT_TOAST_DURATION_MS);
      setSoundEnabled(snap.settings.sound_enabled);
      document.documentElement.lang = snap.settings.language;
      document.documentElement.dataset.motion = snap.settings.animations_enabled
        ? "full"
        : "off";
    } catch {}
  }, []);

  useEffect(() => {
    void loadToasts();
    void syncSettings();

    let unlistenToast: (() => void) | undefined;
    let unlistenTasks: (() => void) | undefined;
    let unlistenSettings: (() => void) | undefined;

    listen("toast://updated", () => {
      void loadToasts();
    })
      .then((fn) => {
        unlistenToast = fn;
      })
      .catch(() => {});

    listen("tasks://changed", () => {
      void syncSettings();
    })
      .then((fn) => {
        unlistenTasks = fn;
      })
      .catch(() => {});

    listen("settings://changed", () => {
      void syncSettings();
    })
      .then((fn) => {
        unlistenSettings = fn;
      })
      .catch(() => {});

    return () => {
      unlistenToast?.();
      unlistenTasks?.();
      unlistenSettings?.();
    };
  }, [loadToasts, syncSettings]);

  const handleDismiss = useCallback(
    async (toastId: string) => {
      if (dismissingRef.current === toastId) {
        return;
      }
      dismissingRef.current = toastId;
      try {
        await dismissToast(toastId);
        await loadToasts();
      } catch {
      } finally {
        dismissingRef.current = null;
      }
    },
    [loadToasts]
  );

  useEffect(() => {
    elapsedRef.current = 0;
    lastFrameRef.current = null;
    setProgress(100);
  }, [current?.id, effectiveDurationMs]);

  useEffect(() => {
    if (!current || effectiveDurationMs <= 0) {
      return;
    }

    let rafId = 0;
    const toastId = current.id;

    const tick = (ts: number) => {
      if (lastFrameRef.current === null) {
        lastFrameRef.current = ts;
      }
      const dt = ts - lastFrameRef.current;
      lastFrameRef.current = ts;

      if (!hovered && !busy) {
        elapsedRef.current += dt;
        const pct = Math.max(
          0,
          100 - (elapsedRef.current / effectiveDurationMs) * 100
        );
        setProgress(pct);
        if (elapsedRef.current >= effectiveDurationMs) {
          void handleDismiss(toastId);
          return;
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [current, effectiveDurationMs, hovered, busy, handleDismiss]);

  if (!current) {
    return <div className="h-screen w-screen bg-transparent" />;
  }

  const accent = accentColor(current.priority, current.is_missed);
  const hasNotes = current.notes.trim().length > 0;

  const handleComplete = async () => {
    if (!current.task_id || busy) {
      return;
    }
    setBusy(true);
    try {
      await toggleTaskComplete(current.task_id);
      await handleDismiss(current.id);
    } finally {
      setBusy(false);
    }
  };

  const handleSnooze = async (minutes: number) => {
    if (!current.task_id || busy) {
      return;
    }
    setBusy(true);
    try {
      await snoozeTask(current.task_id, { minutes });
      await handleDismiss(current.id);
    } finally {
      setBusy(false);
    }
  };

  const handleOpenMain = () => {
    void openMainWindow();
  };

  return (
    <div className="h-screen w-screen select-none overflow-hidden bg-transparent p-2.5">
      <div
        key={current.id}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        className="latch-enter-pop relative flex h-full w-full flex-col justify-between overflow-hidden rounded-[24px] border border-white/[0.16] bg-[#11151E]/[0.98] px-4 py-3.5 shadow-[0_14px_34px_rgba(0,0,0,0.62)]"
      >
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-[2px]"
          style={{
            background: `linear-gradient(90deg, transparent 0%, ${accent} 50%, transparent 100%)`,
          }}
        />
        <div
          className="pointer-events-none absolute -top-10 left-1/2 h-16 w-48 -translate-x-1/2 rounded-full opacity-20 blur-2xl"
          style={{ backgroundColor: accent }}
        />

        <div className="relative flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <div
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full"
              style={{
                backgroundColor: `${accent}24`,
                color: accent,
              }}
            >
              <BellRing className="h-3.5 w-3.5" />
            </div>
            <span className="text-xs font-semibold tracking-tight text-[#E6EAF2]">
              {copy.common.appName}
            </span>
            <span
              className={`rounded-full border px-2 py-0.5 text-xs font-medium ${
                current.is_missed
                  ? "border-[#EF4444]/45 bg-[#EF4444]/20 text-[#FCA5A5]"
                  : "border-white/[0.18] bg-white/[0.06] text-[#B8C4D8]"
              }`}
            >
              {current.is_missed ? copy.toast.missed : copy.toast.reminder}
            </span>
            {queuedExtra > 0 && (
              <span className="rounded-full border border-[#4F8CFF]/45 bg-[#4F8CFF]/20 px-2 py-0.5 text-xs font-semibold tabular-nums text-[#93B8FF]">
                {copy.toast.moreCount(queuedExtra)}
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={() => void handleDismiss(current.id)}
            aria-label={copy.toast.dismiss}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#93A0B8] transition-colors duration-150 hover:bg-white/[0.1] hover:text-[#E6EAF2] active:scale-[0.94]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={handleOpenMain}
          className="relative my-1 block w-full rounded-lg text-left"
        >
          <p
            className={`${
              hasNotes ? "line-clamp-1" : "line-clamp-2"
            } text-[15px] font-semibold leading-snug text-[#F1F4FA]`}
          >
            {current.title}
          </p>
          {hasNotes && (
            <p className="mt-0.5 line-clamp-1 text-xs text-[#93A0B8]">
              {current.notes}
            </p>
          )}
        </button>

        <div className="relative flex items-center justify-between gap-2">
          {current.task_id ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleComplete()}
                className="inline-flex items-center gap-1 rounded-full bg-[#4F8CFF] px-3 py-1.5 text-[12.5px] font-semibold text-[#090B0E] transition-all duration-150 hover:opacity-90 active:scale-[0.96] disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                {copy.toast.complete}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSnooze(10)}
                className="inline-flex items-center gap-1 rounded-full border border-white/[0.24] bg-[#1A202C] px-3 py-1.5 text-[12.5px] font-medium text-[#D7E0EE] transition-all duration-150 hover:border-white/[0.38] hover:text-[#FFFFFF] active:scale-[0.96] disabled:opacity-50"
              >
                <Clock className="h-3.5 w-3.5 text-[#93A0B8]" />
                {copy.toast.snooze10m}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSnooze(60)}
                className="inline-flex items-center gap-1 rounded-full border border-white/[0.24] bg-[#1A202C] px-3 py-1.5 text-[12.5px] font-medium text-[#D7E0EE] transition-all duration-150 hover:border-white/[0.38] hover:text-[#FFFFFF] active:scale-[0.96] disabled:opacity-50"
              >
                {copy.toast.snooze1h}
              </button>
            </div>
          ) : (
            <div className="flex w-full items-center justify-between gap-2">
              {current.is_test ? (
                soundEnabled ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#10B981]/40 bg-[#10B981]/15 px-2.5 py-1 text-xs font-medium text-[#6EE7B7]">
                    <Volume2 className="h-3.5 w-3.5" />
                    {copy.toast.soundActive}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.2] bg-white/[0.05] px-2.5 py-1 text-xs font-medium text-[#93A0B8]">
                    <VolumeX className="h-3.5 w-3.5" />
                    {copy.toast.soundMuted}
                  </span>
                )
              ) : (
                <span />
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDismiss(current.id)}
                className="rounded-full bg-[#4F8CFF] px-3 py-1.5 text-[12.5px] font-semibold text-[#090B0E] transition-all duration-150 hover:opacity-90 active:scale-[0.96] disabled:opacity-50"
              >
                {copy.toast.gotIt}
              </button>
            </div>
          )}
        </div>

        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[2.5px] bg-white/[0.06]">
          <div
            className="h-full transition-[width] duration-75 ease-linear"
            style={{
              width: `${effectiveDurationMs > 0 ? progress : 100}%`,
              backgroundColor: accent,
            }}
          />
        </div>
      </div>
    </div>
  );
}
