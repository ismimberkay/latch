export type Language = "tr" | "en";

export type Priority = "low" | "medium" | "high";

export type Recurrence = "none" | "daily" | "weekly" | "weekdays" | "monthly";

export interface Task {
  id: string;
  title: string;
  notes: string;
  priority: Priority;
  tags: string[];
  remind_at: string | null;
  recurrence: Recurrence;
  recurrence_anchor_day?: number | null;
  recurrence_base_time?: string | null;
  completed: boolean;
  completed_at: string | null;
  notified_at: string | null;
  snoozed_count: number;
  created_at: string;
  updated_at: string;
}

export interface AppSettings {
  language: Language;
  sound_enabled: boolean;
  animations_enabled: boolean;
  toast_duration_ms: number;
  global_shortcut: string;
  shortcut_registered: boolean;
  shortcut_error: string | null;
  autostart_enabled: boolean;
  dnd_until: string | null;
}

export interface AppStore {
  version: number;
  tasks: Task[];
  settings: AppSettings;
  last_notified_task_id: string | null;
}

export interface CreateTaskInput {
  title: string;
  notes: string;
  priority: Priority;
  tags: string[];
  remind_at: string | null;
  recurrence: Recurrence;
}

export interface UpdateTaskInput {
  id: string;
  title: string;
  notes: string;
  priority: Priority;
  tags: string[];
  remind_at: string | null;
  recurrence: Recurrence;
}

export interface ParsedQuickInput {
  title: string;
  remind_at: string | null;
  priority: Priority;
  tags: string[];
  recurrence: Recurrence;
}

export interface ToastPayload {
  id: string;
  task_id: string | null;
  header: string;
  title: string;
  notes: string;
  priority: Priority;
  is_missed: boolean;
  is_test: boolean;
}

export type NavView =
  | "today"
  | "upcoming"
  | "overdue"
  | "all"
  | "completed"
  | "settings";

export type SortMode = "reminder" | "priority" | "created";

export type UpdateCheckStatus =
  | "up_to_date"
  | "update_available"
  | "no_release"
  | "error";

export interface UpdateCheckResult {
  status: UpdateCheckStatus;
  currentVersion: string;
  latestVersion: string | null;
  releaseUrl: string | null;
  publishedAt: string | null;
  message: string | null;
}
