import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { getVersion } from "@tauri-apps/api/app";
import {
  AlertTriangle,
  Bell,
  BellOff,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Globe,
  HardDrive,
  Keyboard,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
} from "lucide-react";
import type { UiCopy } from "../../copy";
import { formatTimeOnly } from "../../lib/datetime";
import {
  checkForUpdates,
  clearCompletedTasks,
  exportStoreJson,
  importStoreJson,
  openReleaseUrl,
  setAnimationsEnabled,
  setAutostart,
  setDndMinutes,
  setLanguage,
  setSoundEnabled,
  setToastDuration,
  testAlert,
  updateGlobalShortcut,
} from "../../lib/ipc";
import type { AppSettings, Language, UpdateCheckResult } from "../../types/models";

interface SettingsViewProps {
  settings: AppSettings;
  copy: UiCopy;
  nowMs: number;
  completedCount: number;
  onSettingsUpdated: (settings: AppSettings) => void;
  onRefreshStore: () => Promise<void>;
  onToast: (text: string, tone?: "info" | "error") => void;
}

const SHORTCUT_PRESETS = ["Alt+Space", "Ctrl+Shift+Space", "Alt+Shift+L"];

function mapKeyToShortcutToken(e: KeyboardEvent): string | null {
  if (
    e.key === "Control" ||
    e.key === "Alt" ||
    e.key === "Shift" ||
    e.key === "Meta"
  ) {
    return null;
  }
  if (e.code === "Space" || e.key === " ") {
    return "Space";
  }
  if (/^Key[A-Z]$/.test(e.code)) {
    return e.code.slice(3);
  }
  if (/^Digit[0-9]$/.test(e.code)) {
    return e.code.slice(5);
  }
  if (/^F([1-9]|1[0-2])$/.test(e.key)) {
    return e.key;
  }
  const specialMap: Record<string, string> = {
    ArrowUp: "Up",
    ArrowDown: "Down",
    ArrowLeft: "Left",
    ArrowRight: "Right",
    Enter: "Enter",
    Tab: "Tab",
    Backspace: "Backspace",
    Delete: "Delete",
    Home: "Home",
    End: "End",
    PageUp: "PageUp",
    PageDown: "PageDown",
  };
  if (specialMap[e.key]) {
    return specialMap[e.key];
  }
  if (e.key.length === 1 && /[a-zA-Z0-9]/.test(e.key)) {
    return e.key.toUpperCase();
  }
  return null;
}

function localizedShortcutError(code: string | null, copy: UiCopy): string | null {
  if (!code) {
    return null;
  }
  if (code === "SHORTCUT_CONFLICT") {
    return copy.settings.shortcutConflictError;
  }
  if (code === "SHORTCUT_INVALID") {
    return copy.settings.shortcutInvalidError;
  }
  return copy.settings.shortcutConflictError;
}

export function SettingsView({
  settings,
  copy,
  nowMs,
  completedCount,
  onSettingsUpdated,
  onRefreshStore,
  onToast,
}: SettingsViewProps) {
  const [recording, setRecording] = useState(false);
  const [recordHint, setRecordHint] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [appVersion, setAppVersion] = useState<string>("");
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(null);
  const recordBtnRef = useRef<HTMLButtonElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    getVersion()
      .then((ver) => {
        if (active) {
          setAppVersion(ver);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const dndRemainingMin = settings.dnd_until
    ? Math.max(
        0,
        Math.ceil((new Date(settings.dnd_until).getTime() - nowMs) / 60_000)
      )
    : 0;
  const dndActive = dndRemainingMin > 0;
  const currentDuration = settings.toast_duration_ms ?? 2500;
  const shortcutErrorText = localizedShortcutError(settings.shortcut_error, copy);

  const durationOptions: Array<{ value: number; label: string }> = [
    { value: 2500, label: copy.settings.toastDuration2500 },
    { value: 4000, label: copy.settings.toastDuration4000 },
    { value: 8000, label: copy.settings.toastDuration8000 },
    { value: 0, label: copy.settings.toastDurationSticky },
  ];

  useEffect(() => {
    if (!confirmClear) {
      return;
    }
    const timer = window.setTimeout(() => setConfirmClear(false), 4000);
    return () => window.clearTimeout(timer);
  }, [confirmClear]);

  useEffect(() => {
    if (!recording) {
      return;
    }
    const cancelRecording = () => {
      setRecording(false);
      setRecordHint(null);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      if (e.key === "Escape") {
        cancelRecording();
        return;
      }

      const keyToken = mapKeyToShortcutToken(e);
      if (!keyToken) {
        return;
      }

      const mods: string[] = [];
      if (e.ctrlKey) {
        mods.push("Ctrl");
      }
      if (e.altKey) {
        mods.push("Alt");
      }
      if (e.shiftKey) {
        mods.push("Shift");
      }

      if (mods.length === 0) {
        setRecordHint(copy.settings.shortcutNeedModifier);
        return;
      }

      const combo = [...mods, keyToken].join("+");
      cancelRecording();
      setBusyKey("shortcut");
      updateGlobalShortcut(combo)
        .then((updated) => {
          onSettingsUpdated(updated);
        })
        .catch(() => onToast(copy.settings.shortcutConflictError, "error"))
        .finally(() => setBusyKey(null));
    };

    const onMouseDown = (e: MouseEvent) => {
      if (
        recordBtnRef.current &&
        !recordBtnRef.current.contains(e.target as Node)
      ) {
        cancelRecording();
      }
    };

    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("blur", cancelRecording);
    window.addEventListener("mousedown", onMouseDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("blur", cancelRecording);
      window.removeEventListener("mousedown", onMouseDown, true);
    };
  }, [
    recording,
    copy.settings.shortcutNeedModifier,
    copy.settings.shortcutConflictError,
    onSettingsUpdated,
    onToast,
  ]);

  const handleLanguage = async (lang: Language) => {
    if (lang === settings.language || busyKey) {
      return;
    }
    setBusyKey("language");
    try {
      const updated = await setLanguage(lang);
      onSettingsUpdated(updated);
    } catch (err) {
      onToast(String(err), "error");
    } finally {
      setBusyKey(null);
    }
  };

  const handleMotionToggle = async () => {
    if (busyKey) {
      return;
    }
    setBusyKey("motion");
    try {
      const updated = await setAnimationsEnabled(!settings.animations_enabled);
      onSettingsUpdated(updated);
    } catch (err) {
      onToast(String(err), "error");
    } finally {
      setBusyKey(null);
    }
  };

  const handleSoundToggle = async () => {
    if (busyKey) {
      return;
    }
    setBusyKey("sound");
    try {
      const updated = await setSoundEnabled(!settings.sound_enabled);
      onSettingsUpdated(updated);
    } catch (err) {
      onToast(String(err), "error");
    } finally {
      setBusyKey(null);
    }
  };

  const handleToastDuration = async (durationMs: number) => {
    if (durationMs === currentDuration || busyKey) {
      return;
    }
    setBusyKey("duration");
    try {
      const updated = await setToastDuration(durationMs);
      onSettingsUpdated(updated);
    } catch (err) {
      onToast(String(err), "error");
    } finally {
      setBusyKey(null);
    }
  };

  const handleDnd = async (minutes: number | null) => {
    if (busyKey) {
      return;
    }
    setBusyKey("dnd");
    try {
      const updated = await setDndMinutes(minutes);
      onSettingsUpdated(updated);
      await onRefreshStore();
    } catch (err) {
      onToast(String(err), "error");
    } finally {
      setBusyKey(null);
    }
  };

  const handleTestAlert = async () => {
    if (busyKey) {
      return;
    }
    setBusyKey("test");
    try {
      await testAlert();
      onToast(copy.settings.testAlertSent);
    } catch (err) {
      onToast(String(err), "error");
    } finally {
      setBusyKey(null);
    }
  };

  const handlePresetShortcut = async (combo: string) => {
    if (busyKey) {
      return;
    }
    setRecording(false);
    setRecordHint(null);
    setBusyKey("shortcut");
    try {
      const updated = await updateGlobalShortcut(combo);
      onSettingsUpdated(updated);
    } catch {
      onToast(copy.settings.shortcutConflictError, "error");
    } finally {
      setBusyKey(null);
    }
  };

  const handleAutostart = async () => {
    if (busyKey) {
      return;
    }
    setBusyKey("autostart");
    try {
      const updated = await setAutostart(!settings.autostart_enabled);
      onSettingsUpdated(updated);
    } catch (err) {
      onToast(String(err), "error");
    } finally {
      setBusyKey(null);
    }
  };

  const handleExport = async () => {
    if (busyKey) {
      return;
    }
    setBusyKey("export");
    try {
      const json = await exportStoreJson();
      const blob = new Blob([json], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "latch-backup.json";
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      onToast(copy.settings.exportSuccess);
    } catch (err) {
      onToast(String(err), "error");
    } finally {
      setBusyKey(null);
    }
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || busyKey) {
      return;
    }
    setBusyKey("import");
    try {
      const raw = await file.text();
      const imported = await importStoreJson(raw);
      await onRefreshStore();
      onToast(copy.settings.importSuccess(imported.tasks.length));
    } catch {
      onToast(copy.settings.importError, "error");
    } finally {
      setBusyKey(null);
    }
  };

  const handleClearCompleted = async () => {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    if (busyKey) {
      return;
    }
    setConfirmClear(false);
    setBusyKey("clear");
    try {
      const count = await clearCompletedTasks();
      await onRefreshStore();
      onToast(copy.settings.clearedCount(count));
    } catch (err) {
      onToast(String(err), "error");
    } finally {
      setBusyKey(null);
    }
  };

  const handleCheckUpdates = async () => {
    if (checkingUpdate) {
      return;
    }
    setCheckingUpdate(true);
    try {
      const result = await checkForUpdates();
      setUpdateResult(result);
      if (result.currentVersion) {
        setAppVersion(result.currentVersion);
      }
    } catch (err) {
      setUpdateResult({
        status: "error",
        currentVersion: appVersion,
        latestVersion: null,
        releaseUrl: null,
        publishedAt: null,
        message: String(err),
      });
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleOpenRelease = async (url: string) => {
    try {
      await openReleaseUrl(url);
    } catch {
      onToast(copy.settings.openReleaseError, "error");
    }
  };

  const displayedVersion = updateResult?.currentVersion || appVersion;
  const updateStatusMessage = updateResult
    ? updateResult.status === "update_available"
      ? copy.settings.updateAvailable(updateResult.latestVersion ?? "")
      : updateResult.status === "up_to_date"
        ? copy.settings.updateUpToDate
        : updateResult.status === "no_release"
          ? copy.settings.updateNoRelease
          : updateResult.message?.toLowerCase().includes("rate limit")
            ? copy.settings.updateRateLimited
            : copy.settings.updateError
    : null;

  return (
    <div className="latch-fade-up mx-auto max-w-2xl space-y-4 pb-8">
      <p className="text-xs text-[#93A0B8]">{copy.settings.subtitle}</p>

      <section className="space-y-4 rounded-[22px] border border-white/[0.1] bg-[#151A24]/90 p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#4F8CFF]/15 text-[#7FB0FF]">
              <Globe className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#E6EAF2]">
                {copy.settings.languageTitle}
              </h2>
              <p className="mt-0.5 text-xs text-[#93A0B8]">
                {copy.settings.languageDesc}
              </p>
            </div>
          </div>

          <div className="inline-flex shrink-0 rounded-full border border-white/[0.2] bg-[#0B0E13] p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => void handleLanguage("tr")}
              className={`rounded-full px-3.5 py-1.5 transition-all duration-200 active:scale-[0.97] ${
                settings.language === "tr"
                  ? "bg-[#4F8CFF] font-semibold text-[#090B0E]"
                  : "text-[#93A0B8] hover:text-[#E6EAF2]"
              }`}
            >
              {copy.settings.langTr}
            </button>
            <button
              type="button"
              onClick={() => void handleLanguage("en")}
              className={`rounded-full px-3.5 py-1.5 transition-all duration-200 active:scale-[0.97] ${
                settings.language === "en"
                  ? "bg-[#4F8CFF] font-semibold text-[#090B0E]"
                  : "text-[#93A0B8] hover:text-[#E6EAF2]"
              }`}
            >
              {copy.settings.langEn}
            </button>
          </div>
        </div>

        <div className="flex items-start justify-between gap-4 border-t border-white/[0.08] pt-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#4F8CFF]/15 text-[#7FB0FF]">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-[#E6EAF2]">
                  {copy.settings.motionTitle}
                </h2>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                    settings.animations_enabled
                      ? "bg-[#4F8CFF]/18 text-[#93B8FF]"
                      : "bg-white/[0.08] text-[#93A0B8]"
                  }`}
                >
                  {settings.animations_enabled
                    ? copy.settings.motionActiveBadge
                    : copy.settings.motionOffBadge}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[#93A0B8]">
                {copy.settings.motionDesc}
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={settings.animations_enabled}
            aria-label={copy.settings.motionEnabledLabel}
            onClick={() => void handleMotionToggle()}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-200 active:scale-[0.96] ${
              settings.animations_enabled
                ? "border-[#4F8CFF] bg-[#4F8CFF]"
                : "border-white/[0.26] bg-[#0B0E13]"
            }`}
          >
            <span
              className={`inline-block h-4 w-4 rounded-full bg-[#E6EAF2] transition-transform duration-200 ${
                settings.animations_enabled ? "translate-x-5" : "translate-x-1"
              }`}
            />
          </button>
        </div>
      </section>

      <section className="space-y-4 rounded-[22px] border border-white/[0.1] bg-[#151A24]/90 p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#4F8CFF]/15 text-[#7FB0FF]">
              <Volume2 className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#E6EAF2]">
                {copy.settings.soundTitle}
              </h2>
              <p className="mt-0.5 text-xs text-[#93A0B8]">
                {copy.settings.soundDesc}
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={settings.sound_enabled}
            aria-label={copy.settings.soundEnabledLabel}
            onClick={() => void handleSoundToggle()}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-200 active:scale-[0.96] ${
              settings.sound_enabled
                ? "border-[#4F8CFF] bg-[#4F8CFF]"
                : "border-white/[0.26] bg-[#0B0E13]"
            }`}
          >
            <span
              className={`inline-block h-4 w-4 rounded-full bg-[#E6EAF2] transition-transform duration-200 ${
                settings.sound_enabled ? "translate-x-5" : "translate-x-1"
              }`}
            />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] pt-4">
          <div className="flex items-start gap-2.5">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#7FB0FF]" />
            <div>
              <p className="text-xs font-medium text-[#E6EAF2]">
                {copy.settings.toastDurationTitle}
              </p>
              <p className="text-xs text-[#93A0B8]">
                {copy.settings.toastDurationDesc}
              </p>
            </div>
          </div>

          <div className="inline-flex shrink-0 flex-wrap rounded-full border border-white/[0.2] bg-[#0B0E13] p-1 text-xs font-medium">
            {durationOptions.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => void handleToastDuration(opt.value)}
                className={`rounded-full px-3 py-1 transition-all duration-150 active:scale-[0.97] ${
                  currentDuration === opt.value
                    ? "bg-[#4F8CFF] font-semibold text-[#090B0E]"
                    : "text-[#93A0B8] hover:text-[#E6EAF2]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] pt-4">
          <div className="flex items-center gap-2 text-xs">
            {dndActive ? (
              <>
                <BellOff className="h-3.5 w-3.5 text-[#FCD34D]" />
                <span className="font-medium text-[#FCD34D]">
                  {copy.settings.dndRemaining(dndRemainingMin)}
                </span>
                {settings.dnd_until && (
                  <span className="text-[#93A0B8]">
                    ({formatTimeOnly(settings.dnd_until, settings.language)})
                  </span>
                )}
              </>
            ) : (
              <>
                <Bell className="h-3.5 w-3.5 text-[#93A0B8]" />
                <span className="text-[#93A0B8]">{copy.settings.dndTitle}</span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {dndActive ? (
              <button
                type="button"
                onClick={() => void handleDnd(null)}
                className="rounded-full border border-[#F59E0B]/45 bg-[#F59E0B]/18 px-3.5 py-1.5 text-xs font-medium text-[#FCD34D] transition-all duration-150 hover:bg-[#F59E0B]/28 active:scale-[0.97]"
              >
                {copy.settings.resumeAlertsBtn}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => void handleDnd(30)}
                  className="rounded-full border border-white/[0.24] bg-[#1C2230] px-3 py-1.5 text-xs font-medium text-[#E6EAF2] transition-all duration-150 hover:border-white/[0.38] active:scale-[0.97]"
                >
                  {copy.settings.pause30mBtn}
                </button>
                <button
                  type="button"
                  onClick={() => void handleDnd(60)}
                  className="rounded-full border border-white/[0.24] bg-[#1C2230] px-3 py-1.5 text-xs font-medium text-[#E6EAF2] transition-all duration-150 hover:border-white/[0.38] active:scale-[0.97]"
                >
                  {copy.settings.pause1hBtn}
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => void handleTestAlert()}
              className="rounded-full border border-[#4F8CFF]/45 bg-[#4F8CFF]/18 px-3.5 py-1.5 text-xs font-medium text-[#93B8FF] transition-all duration-150 hover:bg-[#4F8CFF]/28 active:scale-[0.97]"
            >
              {copy.settings.testAlertBtn}
            </button>
          </div>
        </div>
      </section>

      <section className="space-y-4 rounded-[22px] border border-white/[0.1] bg-[#151A24]/90 p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#4F8CFF]/15 text-[#7FB0FF]">
              <Keyboard className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#E6EAF2]">
                {copy.settings.shortcutTitle}
              </h2>
              <p className="mt-0.5 text-xs text-[#93A0B8]">
                {copy.settings.shortcutDesc}
              </p>
            </div>
          </div>

          <span
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
              settings.shortcut_registered
                ? "border-[#10B981]/40 bg-[#10B981]/18 text-[#6EE7B7]"
                : "border-[#EF4444]/40 bg-[#EF4444]/20 text-[#FCA5A5]"
            }`}
          >
            {settings.shortcut_registered ? (
              <CheckCircle2 className="h-3.5 w-3.5" />
            ) : (
              <AlertTriangle className="h-3.5 w-3.5" />
            )}
            {settings.shortcut_registered
              ? copy.settings.shortcutActive
              : copy.settings.shortcutFailed}
          </span>
        </div>

        {shortcutErrorText && (
          <div className="rounded-2xl border border-[#EF4444]/40 bg-[#EF4444]/15 px-3.5 py-2.5 text-xs text-[#FCA5A5]">
            {shortcutErrorText}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <kbd className="rounded-full border border-white/[0.24] bg-[#0B0E13] px-3.5 py-1.5 font-mono text-xs font-semibold text-[#E6EAF2]">
              {settings.global_shortcut}
            </kbd>
            <button
              ref={recordBtnRef}
              type="button"
              onClick={() => {
                setRecording((prev) => !prev);
                setRecordHint(null);
              }}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-all duration-150 active:scale-[0.97] ${
                recording
                  ? "border-[#4F8CFF] bg-[#4F8CFF]/20 text-[#93B8FF]"
                  : "border-white/[0.24] bg-[#1C2230] text-[#E6EAF2] hover:border-white/[0.38]"
              }`}
            >
              {recording
                ? copy.settings.recordingPrompt
                : copy.settings.recordBtn}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {SHORTCUT_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => void handlePresetShortcut(preset)}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition-all duration-150 active:scale-[0.97] ${
                  settings.global_shortcut === preset
                    ? "border-[#4F8CFF]/60 bg-[#4F8CFF]/20 text-[#93B8FF]"
                    : "border-white/[0.24] bg-[#0B0E13] text-[#B8C4D8] hover:text-[#FFFFFF]"
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        {recordHint && <p className="text-xs text-[#FCD34D]">{recordHint}</p>}
      </section>

      <section className="space-y-4 rounded-[22px] border border-white/[0.1] bg-[#151A24]/90 p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#4F8CFF]/15 text-[#7FB0FF]">
              <HardDrive className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#E6EAF2]">
                {copy.settings.autostartTitle}
              </h2>
              <p className="mt-0.5 text-xs text-[#93A0B8]">
                {copy.settings.autostartLabel}
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={settings.autostart_enabled}
            aria-label={copy.settings.autostartLabel}
            onClick={() => void handleAutostart()}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-200 active:scale-[0.96] ${
              settings.autostart_enabled
                ? "border-[#4F8CFF] bg-[#4F8CFF]"
                : "border-white/[0.26] bg-[#0B0E13]"
            }`}
          >
            <span
              className={`inline-block h-4 w-4 rounded-full bg-[#E6EAF2] transition-transform duration-200 ${
                settings.autostart_enabled ? "translate-x-5" : "translate-x-1"
              }`}
            />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] pt-4">
          <span className="text-xs text-[#93A0B8]">{copy.settings.dataDesc}</span>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={(e) => void handleImportFile(e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => void handleExport()}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.24] bg-[#1C2230] px-3.5 py-1.5 text-xs font-medium text-[#E6EAF2] transition-all duration-150 hover:border-white/[0.38] active:scale-[0.97]"
            >
              <Download className="h-3.5 w-3.5 text-[#7FB0FF]" />
              {copy.settings.exportBtn}
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.24] bg-[#1C2230] px-3.5 py-1.5 text-xs font-medium text-[#E6EAF2] transition-all duration-150 hover:border-white/[0.38] active:scale-[0.97]"
            >
              <Upload className="h-3.5 w-3.5 text-[#7FB0FF]" />
              {copy.settings.importBtn}
            </button>

            <button
              type="button"
              disabled={completedCount === 0}
              onClick={() => void handleClearCompleted()}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-all duration-150 active:scale-[0.97] disabled:opacity-40 ${
                confirmClear
                  ? "border-[#EF4444]/65 bg-[#EF4444]/25 text-[#FCA5A5]"
                  : "border-white/[0.24] bg-[#1C2230] text-[#B8C4D8] hover:border-[#EF4444]/50 hover:text-[#FCA5A5]"
              }`}
            >
              <Trash2 className="h-3.5 w-3.5" />
              {confirmClear
                ? copy.settings.confirmClearBtn
                : copy.settings.clearCompletedBtn}
            </button>
          </div>
        </div>
      </section>

      <section className="space-y-4 rounded-[22px] border border-white/[0.1] bg-[#151A24]/90 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#4F8CFF]/15 text-[#7FB0FF]">
              <RefreshCw
                className={`h-4 w-4 ${checkingUpdate ? "animate-spin" : ""}`}
              />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-[#E6EAF2]">
                  {copy.settings.updatesTitle}
                </h2>
                {displayedVersion && (
                  <span className="rounded-full border border-white/[0.16] bg-[#0B0E13] px-2.5 py-0.5 font-mono text-xs text-[#93A0B8]">
                    {copy.settings.currentVersionLabel(displayedVersion)}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-[#93A0B8]">
                {copy.settings.updatesDesc}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={checkingUpdate}
            onClick={() => void handleCheckUpdates()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#4F8CFF]/45 bg-[#4F8CFF]/18 px-3.5 py-1.5 text-xs font-medium text-[#93B8FF] transition-all duration-150 hover:bg-[#4F8CFF]/28 active:scale-[0.97] disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${checkingUpdate ? "animate-spin" : ""}`}
            />
            {checkingUpdate
              ? copy.settings.checkingUpdatesBtn
              : copy.settings.checkUpdatesBtn}
          </button>
        </div>

        {updateResult && updateStatusMessage && (
          <div
            className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 text-xs ${
              updateResult.status === "update_available"
                ? "border-[#4F8CFF]/45 bg-[#4F8CFF]/14 text-[#93B8FF]"
                : updateResult.status === "up_to_date"
                  ? "border-[#10B981]/40 bg-[#10B981]/16 text-[#6EE7B7]"
                  : updateResult.status === "no_release"
                    ? "border-white/[0.14] bg-[#0B0E13]/80 text-[#93A0B8]"
                    : "border-[#EF4444]/40 bg-[#EF4444]/15 text-[#FCA5A5]"
            }`}
          >
            <span className="inline-flex items-center gap-2 font-medium">
              {updateResult.status === "up_to_date" ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              ) : updateResult.status === "error" ? (
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <Download className="h-3.5 w-3.5 shrink-0" />
              )}
              {updateStatusMessage}
            </span>

            {updateResult.status === "update_available" &&
              updateResult.releaseUrl && (
                <button
                  type="button"
                  onClick={() => void handleOpenRelease(updateResult.releaseUrl!)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#4F8CFF]/55 bg-[#4F8CFF]/22 px-3 py-1 text-xs font-semibold text-[#E6EAF2] transition-all duration-150 hover:bg-[#4F8CFF]/35 active:scale-[0.97]"
                >
                  {copy.settings.openReleaseBtn}
                  <ExternalLink className="h-3 w-3" />
                </button>
              )}
          </div>
        )}
      </section>
    </div>
  );
}
