import { invoke } from "@tauri-apps/api/core";
import type {
  AppSettings,
  AppStore,
  CreateTaskInput,
  Language,
  ParsedQuickInput,
  Task,
  ToastPayload,
  UpdateCheckResult,
  UpdateTaskInput,
} from "../types/models";

export function getTasks(): Promise<Task[]> {
  return invoke<Task[]>("get_tasks");
}

export function getStoreSnapshot(): Promise<AppStore> {
  return invoke<AppStore>("get_store_snapshot");
}

export function parseQuickInputCmd(raw: string): Promise<ParsedQuickInput> {
  return invoke<ParsedQuickInput>("parse_quick_input_cmd", { raw });
}

export function createFromQuickInput(raw: string): Promise<Task> {
  return invoke<Task>("create_from_quick_input", { raw });
}

export function createTask(input: CreateTaskInput): Promise<Task> {
  return invoke<Task>("create_task", { input });
}

export function updateTask(input: UpdateTaskInput): Promise<Task> {
  return invoke<Task>("update_task", { input });
}

export function toggleTaskComplete(id: string): Promise<Task> {
  return invoke<Task>("toggle_task_complete", { id });
}

export function snoozeTask(
  id: string,
  options: { minutes?: number; tomorrowMorning?: boolean }
): Promise<Task> {
  return invoke<Task>("snooze_task", {
    id,
    minutes: options.minutes ?? null,
    tomorrowMorning: options.tomorrowMorning ?? null,
  });
}

export function snoozeAllOverdue(minutes: number): Promise<number> {
  return invoke<number>("snooze_all_overdue", { minutes });
}

export function deleteTask(id: string): Promise<void> {
  return invoke<void>("delete_task", { id });
}

export function restoreTask(task: Task): Promise<Task> {
  return invoke<Task>("restore_task", { task });
}

export function clearCompletedTasks(): Promise<number> {
  return invoke<number>("clear_completed_tasks");
}

export function updateGlobalShortcut(shortcut: string): Promise<AppSettings> {
  return invoke<AppSettings>("update_global_shortcut", { shortcut });
}

export function setAutostart(enabled: boolean): Promise<AppSettings> {
  return invoke<AppSettings>("set_autostart", { enabled });
}

export function setDndMinutes(minutes: number | null): Promise<AppSettings> {
  return invoke<AppSettings>("set_dnd_minutes", { minutes });
}

export function setLanguage(language: Language): Promise<AppSettings> {
  return invoke<AppSettings>("set_language", { language });
}

export function setSoundEnabled(enabled: boolean): Promise<AppSettings> {
  return invoke<AppSettings>("set_sound_enabled", { enabled });
}

export function setAnimationsEnabled(enabled: boolean): Promise<AppSettings> {
  return invoke<AppSettings>("set_animations_enabled", { enabled });
}

export function setToastDuration(durationMs: number): Promise<AppSettings> {
  return invoke<AppSettings>("set_toast_duration", { durationMs });
}

export function testAlert(): Promise<void> {
  return invoke<void>("test_alert");
}

export function getActiveToasts(): Promise<ToastPayload[]> {
  return invoke<ToastPayload[]>("get_active_toasts");
}

export function dismissToast(toastId: string): Promise<number> {
  return invoke<number>("dismiss_toast", { toastId });
}

export function dismissAllToasts(): Promise<void> {
  return invoke<void>("dismiss_all_toasts");
}

export function openMainWindow(): Promise<void> {
  return invoke<void>("open_main_window");
}

export function exportStoreJson(): Promise<string> {
  return invoke<string>("export_store_json");
}

export function importStoreJson(raw: string): Promise<AppStore> {
  return invoke<AppStore>("import_store_json", { raw });
}

export function checkForUpdates(): Promise<UpdateCheckResult> {
  return invoke<UpdateCheckResult>("check_for_updates");
}

export function openReleaseUrl(url: string): Promise<void> {
  return invoke<void>("open_release_url", { url });
}
