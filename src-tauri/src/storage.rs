use crate::models::{AppSettings, AppStore, CreateTaskInput, Recurrence, Task, UpdateTaskInput};
use chrono::{DateTime, Datelike, Duration, Local, NaiveDate, TimeZone, Timelike, Utc, Weekday};
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::RwLock;
use tauri::{AppHandle, Manager};
use uuid::Uuid;

pub struct StorageEngine {
    path: PathBuf,
    store: RwLock<AppStore>,
}

impl StorageEngine {
    pub fn new(app: &AppHandle) -> Result<Self, String> {
        let dir = app
            .path()
            .app_data_dir()
            .map_err(|e| format!("failed to resolve app data dir: {e}"))?;
        let path = dir.join("data.json");
        Self::new_with_path(path)
    }

    pub fn new_with_path(path: PathBuf) -> Result<Self, String> {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("failed to create storage directory: {e}"))?;
        }
        let store = load_or_recover(&path)?;
        Ok(Self {
            path,
            store: RwLock::new(store),
        })
    }

    pub fn get_snapshot(&self) -> Result<AppStore, String> {
        let guard = self
            .store
            .read()
            .map_err(|_| "storage read lock poisoned".to_string())?;
        Ok(guard.clone())
    }

    pub fn list_tasks(&self) -> Result<Vec<Task>, String> {
        let guard = self
            .store
            .read()
            .map_err(|_| "storage read lock poisoned".to_string())?;
        Ok(guard.tasks.clone())
    }

    pub fn create_task(&self, input: CreateTaskInput) -> Result<Task, String> {
        let title = input.title.trim().to_string();
        if title.is_empty() {
            return Err("task title cannot be empty".to_string());
        }
        let now = Utc::now();
        let (recurrence_anchor_day, recurrence_base_time) =
            derive_recurrence_meta(input.remind_at, &input.recurrence, &Local);
        let task = Task {
            id: Uuid::new_v4().to_string(),
            title,
            notes: input.notes.trim().to_string(),
            priority: input.priority,
            tags: normalize_tags(input.tags),
            remind_at: input.remind_at,
            recurrence: input.recurrence,
            recurrence_anchor_day,
            recurrence_base_time,
            completed: false,
            completed_at: None,
            notified_at: None,
            snoozed_count: 0,
            created_at: now,
            updated_at: now,
        };
        let mut guard = self
            .store
            .write()
            .map_err(|_| "storage write lock poisoned".to_string())?;
        let mut staged = guard.clone();
        staged.tasks.push(task.clone());
        persist_atomic(&self.path, &staged)?;
        *guard = staged;
        Ok(task)
    }

    pub fn update_task(&self, input: UpdateTaskInput) -> Result<Task, String> {
        let title = input.title.trim().to_string();
        if title.is_empty() {
            return Err("task title cannot be empty".to_string());
        }
        let mut guard = self
            .store
            .write()
            .map_err(|_| "storage write lock poisoned".to_string())?;
        let mut staged = guard.clone();
        let task = staged
            .tasks
            .iter_mut()
            .find(|t| t.id == input.id)
            .ok_or_else(|| format!("task not found: {}", input.id))?;
        let remind_changed = task.remind_at != input.remind_at;
        let (recurrence_anchor_day, recurrence_base_time) =
            derive_recurrence_meta(input.remind_at, &input.recurrence, &Local);
        task.title = title;
        task.notes = input.notes.trim().to_string();
        task.priority = input.priority;
        task.tags = normalize_tags(input.tags);
        task.remind_at = input.remind_at;
        task.recurrence = input.recurrence;
        task.recurrence_anchor_day = recurrence_anchor_day;
        task.recurrence_base_time = recurrence_base_time;
        if remind_changed {
            task.notified_at = None;
        }
        task.updated_at = Utc::now();
        let updated = task.clone();
        persist_atomic(&self.path, &staged)?;
        *guard = staged;
        Ok(updated)
    }

    pub fn delete_task(&self, id: &str) -> Result<bool, String> {
        let mut guard = self
            .store
            .write()
            .map_err(|_| "storage write lock poisoned".to_string())?;
        let mut staged = guard.clone();
        let before = staged.tasks.len();
        staged.tasks.retain(|t| t.id != id);
        let removed = staged.tasks.len() < before;
        if staged.last_notified_task_id.as_deref() == Some(id) {
            staged.last_notified_task_id = None;
        }
        if removed {
            persist_atomic(&self.path, &staged)?;
            *guard = staged;
        }
        Ok(removed)
    }

    pub fn restore_task(&self, task: Task) -> Result<Task, String> {
        let mut guard = self
            .store
            .write()
            .map_err(|_| "storage write lock poisoned".to_string())?;
        if !guard.tasks.iter().any(|t| t.id == task.id) {
            let mut staged = guard.clone();
            staged.tasks.push(task.clone());
            persist_atomic(&self.path, &staged)?;
            *guard = staged;
        }
        Ok(task)
    }

    pub fn clear_completed_tasks(&self) -> Result<usize, String> {
        let mut guard = self
            .store
            .write()
            .map_err(|_| "storage write lock poisoned".to_string())?;
        let mut staged = guard.clone();
        let before = staged.tasks.len();
        staged.tasks.retain(|t| !t.completed);
        let cleared = before.saturating_sub(staged.tasks.len());
        if cleared > 0 {
            persist_atomic(&self.path, &staged)?;
            *guard = staged;
        }
        Ok(cleared)
    }

    pub fn toggle_task_complete(&self, id: &str, now: DateTime<Utc>) -> Result<Task, String> {
        let mut guard = self
            .store
            .write()
            .map_err(|_| "storage write lock poisoned".to_string())?;
        let mut staged = guard.clone();
        let task = staged
            .tasks
            .iter_mut()
            .find(|t| t.id == id)
            .ok_or_else(|| format!("task not found: {id}"))?;
        if !task.completed && task.recurrence != Recurrence::None {
            let base = task.remind_at.unwrap_or(now);
            let (fallback_anchor, fallback_base_time) =
                derive_recurrence_meta(Some(base), &task.recurrence, &Local);
            if task.recurrence == Recurrence::Monthly && task.recurrence_anchor_day.is_none() {
                task.recurrence_anchor_day = fallback_anchor;
            }
            if task.recurrence_base_time.is_none() {
                task.recurrence_base_time = fallback_base_time;
            }
            let next = advance_recurrence_past_in_tz(
                base,
                &task.recurrence,
                task.recurrence_anchor_day,
                task.recurrence_base_time.as_deref(),
                now,
                &Local,
            );
            task.remind_at = Some(next);
            task.completed = false;
            task.completed_at = None;
            task.notified_at = None;
            task.snoozed_count = 0;
            task.updated_at = now;
        } else {
            task.completed = !task.completed;
            task.completed_at = if task.completed { Some(now) } else { None };
            task.updated_at = now;
        }
        let updated = task.clone();
        persist_atomic(&self.path, &staged)?;
        *guard = staged;
        Ok(updated)
    }

    pub fn snooze_task(&self, id: &str, target_utc: DateTime<Utc>) -> Result<Task, String> {
        let mut guard = self
            .store
            .write()
            .map_err(|_| "storage write lock poisoned".to_string())?;
        let mut staged = guard.clone();
        let task = staged
            .tasks
            .iter_mut()
            .find(|t| t.id == id)
            .ok_or_else(|| format!("task not found: {id}"))?;
        if task.recurrence != Recurrence::None {
            let (fallback_anchor, fallback_base_time) =
                derive_recurrence_meta(task.remind_at, &task.recurrence, &Local);
            if task.recurrence == Recurrence::Monthly && task.recurrence_anchor_day.is_none() {
                task.recurrence_anchor_day = fallback_anchor;
            }
            if task.recurrence_base_time.is_none() {
                task.recurrence_base_time = fallback_base_time;
            }
        }
        task.remind_at = Some(target_utc);
        task.notified_at = None;
        task.completed = false;
        task.completed_at = None;
        task.snoozed_count = task.snoozed_count.saturating_add(1);
        task.updated_at = Utc::now();
        let updated = task.clone();
        persist_atomic(&self.path, &staged)?;
        *guard = staged;
        Ok(updated)
    }

    pub fn snooze_all_overdue_ids(
        &self,
        minutes: i64,
        now: DateTime<Utc>,
    ) -> Result<Vec<String>, String> {
        let mut guard = self
            .store
            .write()
            .map_err(|_| "storage write lock poisoned".to_string())?;
        let mut staged = guard.clone();
        let target = now + Duration::minutes(minutes);
        let mut snoozed_ids = Vec::new();
        for task in staged.tasks.iter_mut() {
            if !task.completed {
                if let Some(remind_at) = task.remind_at {
                    if remind_at <= now {
                        if task.recurrence != Recurrence::None {
                            let (fallback_anchor, fallback_base_time) =
                                derive_recurrence_meta(Some(remind_at), &task.recurrence, &Local);
                            if task.recurrence == Recurrence::Monthly
                                && task.recurrence_anchor_day.is_none()
                            {
                                task.recurrence_anchor_day = fallback_anchor;
                            }
                            if task.recurrence_base_time.is_none() {
                                task.recurrence_base_time = fallback_base_time;
                            }
                        }
                        task.remind_at = Some(target);
                        task.notified_at = None;
                        task.completed = false;
                        task.completed_at = None;
                        task.snoozed_count = task.snoozed_count.saturating_add(1);
                        task.updated_at = now;
                        snoozed_ids.push(task.id.clone());
                    }
                }
            }
        }
        if !snoozed_ids.is_empty() {
            persist_atomic(&self.path, &staged)?;
            *guard = staged;
        }
        Ok(snoozed_ids)
    }

    pub fn snooze_all_overdue(&self, minutes: i64, now: DateTime<Utc>) -> Result<usize, String> {
        self.snooze_all_overdue_ids(minutes, now)
            .map(|ids| ids.len())
    }

    pub fn update_settings<F>(&self, updater: F) -> Result<AppSettings, String>
    where
        F: FnOnce(&mut AppSettings),
    {
        let mut guard = self
            .store
            .write()
            .map_err(|_| "storage write lock poisoned".to_string())?;
        let mut staged = guard.clone();
        updater(&mut staged.settings);
        let settings = staged.settings.clone();
        persist_atomic(&self.path, &staged)?;
        *guard = staged;
        Ok(settings)
    }

    pub fn mark_due_tasks_notified(&self, now: DateTime<Utc>) -> Result<Vec<Task>, String> {
        let mut guard = self
            .store
            .write()
            .map_err(|_| "storage write lock poisoned".to_string())?;
        let mut staged = guard.clone();
        let mut due_tasks = Vec::new();
        for task in staged.tasks.iter_mut() {
            if !task.completed && task.notified_at.is_none() {
                if let Some(remind_at) = task.remind_at {
                    if remind_at <= now {
                        task.notified_at = Some(now);
                        task.updated_at = now;
                        due_tasks.push(task.clone());
                    }
                }
            }
        }
        if let Some(last) = due_tasks.last() {
            staged.last_notified_task_id = Some(last.id.clone());
            persist_atomic(&self.path, &staged)?;
            *guard = staged;
        }
        Ok(due_tasks)
    }

    pub fn export_json(&self) -> Result<String, String> {
        let guard = self
            .store
            .read()
            .map_err(|_| "storage read lock poisoned".to_string())?;
        serde_json::to_string_pretty(&*guard)
            .map_err(|e| format!("failed to serialize store: {e}"))
    }

    pub fn import_json(&self, raw_json: &str) -> Result<usize, String> {
        let mut imported: AppStore =
            serde_json::from_str(raw_json).map_err(|_| "INVALID_BACKUP_JSON".to_string())?;
        if imported.version != 1 {
            return Err("UNSUPPORTED_BACKUP_VERSION".to_string());
        }
        for task in imported.tasks.iter_mut() {
            task.title = task.title.trim().to_string();
            if task.id.trim().is_empty() || task.title.is_empty() {
                return Err("INVALID_BACKUP_TASKS".to_string());
            }
            task.notes = task.notes.trim().to_string();
            task.tags = normalize_tags(std::mem::take(&mut task.tags));
            if let Some(day) = task.recurrence_anchor_day {
                if !(1..=31).contains(&day) {
                    task.recurrence_anchor_day = None;
                }
            }
            if task.recurrence != Recurrence::None {
                let (anchor, base_time) =
                    derive_recurrence_meta(task.remind_at, &task.recurrence, &Local);
                if task.recurrence == Recurrence::Monthly && task.recurrence_anchor_day.is_none() {
                    task.recurrence_anchor_day = anchor;
                }
                if task.recurrence_base_time.is_none() {
                    task.recurrence_base_time = base_time;
                }
            }
        }
        if !matches!(imported.settings.toast_duration_ms, 0 | 2500 | 4000 | 8000) {
            imported.settings.toast_duration_ms = 2500;
        }
        let trimmed_shortcut = imported.settings.global_shortcut.trim().to_string();
        imported.settings.global_shortcut = if trimmed_shortcut.is_empty() {
            "Alt+Space".to_string()
        } else {
            trimmed_shortcut
        };
        imported.settings.shortcut_error = None;
        if let Some(ref last_id) = imported.last_notified_task_id {
            let exists_active = imported
                .tasks
                .iter()
                .any(|t| &t.id == last_id && !t.completed);
            if !exists_active {
                imported.last_notified_task_id = None;
            }
        }
        let count = imported.tasks.len();
        let mut guard = self
            .store
            .write()
            .map_err(|_| "storage write lock poisoned".to_string())?;
        persist_atomic(&self.path, &imported)?;
        *guard = imported;
        Ok(count)
    }
}

fn derive_recurrence_meta<Tz: TimeZone>(
    remind_at: Option<DateTime<Utc>>,
    recurrence: &Recurrence,
    tz: &Tz,
) -> (Option<u8>, Option<String>) {
    if *recurrence == Recurrence::None {
        return (None, None);
    }
    let Some(dt) = remind_at else {
        return (None, None);
    };
    let local_dt = dt.with_timezone(tz);
    let anchor_day = if *recurrence == Recurrence::Monthly {
        Some(local_dt.day() as u8)
    } else {
        None
    };
    let base_time = Some(format!("{:02}:{:02}", local_dt.hour(), local_dt.minute()));
    (anchor_day, base_time)
}

fn parse_base_time(base_time: Option<&str>) -> Option<(u32, u32)> {
    let raw = base_time?.trim();
    let (h_str, m_str) = raw.split_once(':')?;
    let hour: u32 = h_str.parse().ok()?;
    let minute: u32 = m_str.parse().ok()?;
    if hour <= 23 && minute <= 59 {
        Some((hour, minute))
    } else {
        None
    }
}

fn normalize_tags(tags: Vec<String>) -> Vec<String> {
    let mut result = Vec::new();
    for tag in tags {
        let trimmed = tag.trim().trim_start_matches('#').to_string();
        if !trimmed.is_empty() && !result.iter().any(|t: &String| t.eq_ignore_ascii_case(&trimmed))
        {
            result.push(trimmed);
        }
    }
    result
}

fn backup_path(path: &Path) -> PathBuf {
    let mut name = path.as_os_str().to_os_string();
    name.push(".bak");
    PathBuf::from(name)
}

fn temp_path(path: &Path) -> PathBuf {
    let mut name = path.as_os_str().to_os_string();
    name.push(".tmp");
    PathBuf::from(name)
}

fn load_or_recover(path: &Path) -> Result<AppStore, String> {
    if path.exists() {
        if let Ok(content) = fs::read_to_string(path) {
            if let Ok(store) = serde_json::from_str::<AppStore>(&content) {
                return Ok(store);
            }
        }
        let bak = backup_path(path);
        if bak.exists() {
            if let Ok(content) = fs::read_to_string(&bak) {
                if let Ok(store) = serde_json::from_str::<AppStore>(&content) {
                    let _ = persist_atomic(path, &store);
                    return Ok(store);
                }
            }
        }
        return Err("failed to deserialize primary store and backup".to_string());
    }
    let bak = backup_path(path);
    if bak.exists() {
        if let Ok(content) = fs::read_to_string(&bak) {
            if let Ok(store) = serde_json::from_str::<AppStore>(&content) {
                let _ = persist_atomic(path, &store);
                return Ok(store);
            }
        }
    }
    Ok(AppStore::default())
}

fn persist_atomic(path: &Path, store: &AppStore) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("failed to create parent directory: {e}"))?;
    }
    let serialized = serde_json::to_vec_pretty(store)
        .map_err(|e| format!("failed to serialize store: {e}"))?;
    let tmp = temp_path(path);
    {
        let mut file =
            File::create(&tmp).map_err(|e| format!("failed to create temp file: {e}"))?;
        file.write_all(&serialized)
            .map_err(|e| format!("failed to write temp file: {e}"))?;
        file.flush()
            .map_err(|e| format!("failed to flush temp file: {e}"))?;
        file.sync_all()
            .map_err(|e| format!("failed to sync temp file: {e}"))?;
    }
    if path.exists() {
        let bak = backup_path(path);
        fs::copy(path, &bak).map_err(|e| format!("failed to create backup file: {e}"))?;
    }
    fs::rename(&tmp, path).map_err(|e| format!("failed to commit atomic rename: {e}"))?;
    Ok(())
}

pub fn advance_recurrence_once(dt: DateTime<Utc>, recurrence: &Recurrence) -> DateTime<Utc> {
    advance_recurrence_once_in_tz(dt, recurrence, None, None, &Local)
}

pub fn advance_recurrence_past(
    base: DateTime<Utc>,
    recurrence: &Recurrence,
    now: DateTime<Utc>,
) -> DateTime<Utc> {
    advance_recurrence_past_in_tz(base, recurrence, None, None, now, &Local)
}

pub fn advance_recurrence_once_in_tz<Tz: TimeZone>(
    dt: DateTime<Utc>,
    recurrence: &Recurrence,
    anchor_day: Option<u8>,
    base_time: Option<&str>,
    tz: &Tz,
) -> DateTime<Utc> {
    if *recurrence == Recurrence::None {
        return dt;
    }
    let local_dt = dt.with_timezone(tz);
    let (hour, minute, second) = match parse_base_time(base_time) {
        Some((h, m)) => (h, m, 0),
        None => (local_dt.hour(), local_dt.minute(), local_dt.second()),
    };
    let cur_date = local_dt.date_naive();
    let target_date = match recurrence {
        Recurrence::None => cur_date,
        Recurrence::Daily => cur_date + Duration::days(1),
        Recurrence::Weekly => cur_date + Duration::days(7),
        Recurrence::Weekdays => {
            let mut next_date = cur_date + Duration::days(1);
            while matches!(next_date.weekday(), Weekday::Sat | Weekday::Sun) {
                next_date += Duration::days(1);
            }
            next_date
        }
        Recurrence::Monthly => {
            let (year, month) = if cur_date.month() == 12 {
                (cur_date.year() + 1, 1)
            } else {
                (cur_date.year(), cur_date.month() + 1)
            };
            let desired_day = anchor_day.map(u32::from).unwrap_or_else(|| cur_date.day());
            let max_day = days_in_month(year, month);
            let day = desired_day.clamp(1, max_day);
            NaiveDate::from_ymd_opt(year, month, day).expect("valid clamped calendar date")
        }
    };
    let naive = target_date
        .and_hms_opt(hour, minute, second)
        .expect("valid time component");
    let resolved = match tz.from_local_datetime(&naive) {
        chrono::LocalResult::Single(d) => d,
        chrono::LocalResult::Ambiguous(earliest, _) => earliest,
        chrono::LocalResult::None => tz
            .from_local_datetime(&(naive + Duration::hours(1)))
            .earliest()
            .expect("valid dst adjusted time"),
    };
    resolved.with_timezone(&Utc)
}

pub fn advance_recurrence_past_in_tz<Tz: TimeZone>(
    base: DateTime<Utc>,
    recurrence: &Recurrence,
    anchor_day: Option<u8>,
    base_time: Option<&str>,
    now: DateTime<Utc>,
    tz: &Tz,
) -> DateTime<Utc> {
    if *recurrence == Recurrence::None {
        return base;
    }
    let mut next = advance_recurrence_once_in_tz(base, recurrence, anchor_day, base_time, tz);
    while next <= now {
        next = advance_recurrence_once_in_tz(next, recurrence, anchor_day, base_time, tz);
    }
    next
}

fn days_in_month(year: i32, month: u32) -> u32 {
    let (next_year, next_month) = if month == 12 {
        (year + 1, 1)
    } else {
        (year, month + 1)
    };
    let first_of_next =
        NaiveDate::from_ymd_opt(next_year, next_month, 1).expect("valid first of next month");
    first_of_next
        .pred_opt()
        .expect("valid previous day")
        .day()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{Language, Priority};
    use chrono::{FixedOffset, TimeZone};

    fn temp_store_path(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("latch_test_{}_{}", name, Uuid::new_v4()));
        dir.join("data.json")
    }

    #[test]
    fn atomic_persistence_round_trip() {
        let path = temp_store_path("round_trip");
        let engine = StorageEngine::new_with_path(path.clone()).expect("init storage");
        let created = engine
            .create_task(CreateTaskInput {
                title: "Buy coffee".to_string(),
                notes: "Dark roast".to_string(),
                priority: Priority::High,
                tags: vec!["#errands".to_string(), "home".to_string()],
                remind_at: Some(Utc.with_ymd_and_hms(2026, 6, 1, 9, 0, 0).unwrap()),
                recurrence: Recurrence::Daily,
            })
            .expect("create task");
        engine
            .update_settings(|s| {
                s.language = Language::En;
                s.sound_enabled = false;
            })
            .expect("update settings");

        let reloaded = StorageEngine::new_with_path(path.clone()).expect("reload storage");
        let snap = reloaded.get_snapshot().expect("snapshot");
        assert_eq!(snap.tasks.len(), 1);
        assert_eq!(snap.tasks[0].id, created.id);
        assert_eq!(snap.tasks[0].tags, vec!["errands", "home"]);
        assert_eq!(snap.settings.language, Language::En);
        assert!(!snap.settings.sound_enabled);
        assert_eq!(snap.settings.toast_duration_ms, 2500);

        let _ = fs::remove_dir_all(path.parent().unwrap());
    }

    #[test]
    fn corrupted_primary_falls_back_to_backup() {
        let path = temp_store_path("backup_recovery");
        let engine = StorageEngine::new_with_path(path.clone()).expect("init storage");
        engine
            .create_task(CreateTaskInput {
                title: "First task".to_string(),
                notes: String::new(),
                priority: Priority::Medium,
                tags: Vec::new(),
                remind_at: None,
                recurrence: Recurrence::None,
            })
            .expect("first task");
        engine
            .create_task(CreateTaskInput {
                title: "Second task".to_string(),
                notes: String::new(),
                priority: Priority::Low,
                tags: Vec::new(),
                remind_at: None,
                recurrence: Recurrence::None,
            })
            .expect("second task");

        fs::write(&path, "{ invalid json !!!").expect("corrupt primary");

        let recovered = StorageEngine::new_with_path(path.clone()).expect("recover from bak");
        let tasks = recovered.list_tasks().expect("list tasks");
        assert_eq!(tasks.len(), 1);
        assert_eq!(tasks[0].title, "First task");

        let _ = fs::remove_dir_all(path.parent().unwrap());
    }

    #[test]
    fn weekday_recurrence_skips_weekend() {
        let path = temp_store_path("weekdays");
        let engine = StorageEngine::new_with_path(path.clone()).expect("init storage");
        let friday = Local
            .with_ymd_and_hms(2026, 5, 1, 9, 30, 0)
            .single()
            .unwrap()
            .with_timezone(&Utc);
        let task = engine
            .create_task(CreateTaskInput {
                title: "Standup".to_string(),
                notes: String::new(),
                priority: Priority::Medium,
                tags: Vec::new(),
                remind_at: Some(friday),
                recurrence: Recurrence::Weekdays,
            })
            .expect("create task");

        let updated = engine
            .toggle_task_complete(&task.id, friday)
            .expect("toggle complete");
        let expected_monday = Local
            .with_ymd_and_hms(2026, 5, 4, 9, 30, 0)
            .single()
            .unwrap()
            .with_timezone(&Utc);
        assert_eq!(updated.remind_at, Some(expected_monday));
        assert!(!updated.completed);
        assert!(updated.notified_at.is_none());
        assert_eq!(updated.snoozed_count, 0);

        let _ = fs::remove_dir_all(path.parent().unwrap());
    }

    #[test]
    fn utc_plus_three_friday_night_weekdays_skips_saturday() {
        let tz = FixedOffset::east_opt(3 * 3600).unwrap();
        let friday_early_local = tz.with_ymd_and_hms(2026, 5, 1, 1, 30, 0).unwrap();
        assert_eq!(friday_early_local.weekday(), Weekday::Fri);
        assert_eq!(friday_early_local.with_timezone(&Utc).weekday(), Weekday::Thu);

        let next = advance_recurrence_once_in_tz(
            friday_early_local.with_timezone(&Utc),
            &Recurrence::Weekdays,
            None,
            Some("01:30"),
            &tz,
        );
        let next_local = next.with_timezone(&tz);
        assert_eq!(next_local.weekday(), Weekday::Mon);
        assert_eq!(
            next_local.date_naive(),
            NaiveDate::from_ymd_opt(2026, 5, 4).unwrap()
        );
        assert_eq!(next_local.hour(), 1);
        assert_eq!(next_local.minute(), 30);

        let friday_late_local = tz.with_ymd_and_hms(2026, 5, 1, 23, 30, 0).unwrap();
        let next_late = advance_recurrence_once_in_tz(
            friday_late_local.with_timezone(&Utc),
            &Recurrence::Weekdays,
            None,
            Some("23:30"),
            &tz,
        );
        let next_late_local = next_late.with_timezone(&tz);
        assert_eq!(next_late_local.weekday(), Weekday::Mon);
        assert_eq!(next_late_local.hour(), 23);
        assert_eq!(next_late_local.minute(), 30);
    }

    #[test]
    fn monthly_recurrence_clamps_and_restores_anchor_day() {
        let tz = FixedOffset::east_opt(3 * 3600).unwrap();
        let jan_31 = tz
            .with_ymd_and_hms(2026, 1, 31, 14, 15, 0)
            .unwrap()
            .with_timezone(&Utc);
        let feb_28 = advance_recurrence_once_in_tz(
            jan_31,
            &Recurrence::Monthly,
            Some(31),
            Some("14:15"),
            &tz,
        );
        assert_eq!(
            feb_28.with_timezone(&tz).date_naive(),
            NaiveDate::from_ymd_opt(2026, 2, 28).unwrap()
        );
        let mar_31 = advance_recurrence_once_in_tz(
            feb_28,
            &Recurrence::Monthly,
            Some(31),
            Some("14:15"),
            &tz,
        );
        assert_eq!(
            mar_31.with_timezone(&tz).date_naive(),
            NaiveDate::from_ymd_opt(2026, 3, 31).unwrap()
        );

        let jan_31_2028 = tz
            .with_ymd_and_hms(2028, 1, 31, 14, 15, 0)
            .unwrap()
            .with_timezone(&Utc);
        let feb_29_2028 = advance_recurrence_once_in_tz(
            jan_31_2028,
            &Recurrence::Monthly,
            Some(31),
            Some("14:15"),
            &tz,
        );
        assert_eq!(
            feb_29_2028.with_timezone(&tz).date_naive(),
            NaiveDate::from_ymd_opt(2028, 2, 29).unwrap()
        );
    }

    #[test]
    fn snoozed_recurring_task_preserves_base_time() {
        let path = temp_store_path("snooze_recurring_base");
        let engine = StorageEngine::new_with_path(path.clone()).expect("init storage");
        let morning_nine = Local
            .with_ymd_and_hms(2026, 6, 10, 9, 0, 0)
            .single()
            .unwrap()
            .with_timezone(&Utc);
        let task = engine
            .create_task(CreateTaskInput {
                title: "Daily vitamins".to_string(),
                notes: String::new(),
                priority: Priority::Medium,
                tags: Vec::new(),
                remind_at: Some(morning_nine),
                recurrence: Recurrence::Daily,
            })
            .expect("create task");
        assert_eq!(task.recurrence_base_time.as_deref(), Some("09:00"));

        let snoozed_to = morning_nine + Duration::minutes(40);
        let snoozed = engine.snooze_task(&task.id, snoozed_to).expect("snooze");
        assert_eq!(snoozed.remind_at, Some(snoozed_to));
        assert_eq!(snoozed.recurrence_base_time.as_deref(), Some("09:00"));

        let completed = engine
            .toggle_task_complete(&task.id, snoozed_to)
            .expect("complete");
        let next_local = completed.remind_at.unwrap().with_timezone(&Local);
        assert_eq!(
            next_local.date_naive(),
            NaiveDate::from_ymd_opt(2026, 6, 11).unwrap()
        );
        assert_eq!(next_local.hour(), 9);
        assert_eq!(next_local.minute(), 0);

        let _ = fs::remove_dir_all(path.parent().unwrap());
    }

    #[test]
    fn snooze_resets_notified_and_increments_count() {
        let path = temp_store_path("snooze");
        let engine = StorageEngine::new_with_path(path.clone()).expect("init storage");
        let due_time = Utc.with_ymd_and_hms(2026, 6, 1, 10, 0, 0).unwrap();
        let task = engine
            .create_task(CreateTaskInput {
                title: "Submit report".to_string(),
                notes: String::new(),
                priority: Priority::High,
                tags: Vec::new(),
                remind_at: Some(due_time),
                recurrence: Recurrence::None,
            })
            .expect("create task");

        let due = engine
            .mark_due_tasks_notified(due_time + Duration::minutes(1))
            .expect("mark due");
        assert_eq!(due.len(), 1);
        assert!(due[0].notified_at.is_some());

        let target = due_time + Duration::minutes(15);
        let snoozed = engine.snooze_task(&task.id, target).expect("snooze task");
        assert_eq!(snoozed.remind_at, Some(target));
        assert!(snoozed.notified_at.is_none());
        assert!(!snoozed.completed);
        assert_eq!(snoozed.snoozed_count, 1);

        let overdue_count = engine
            .snooze_all_overdue(30, target + Duration::minutes(5))
            .expect("snooze overdue");
        assert_eq!(overdue_count, 1);
        let tasks = engine.list_tasks().expect("list tasks");
        assert_eq!(tasks[0].snoozed_count, 2);
        assert_eq!(tasks[0].remind_at, Some(target + Duration::minutes(35)));

        let _ = fs::remove_dir_all(path.parent().unwrap());
    }

    #[test]
    fn legacy_store_without_animations_defaults_to_true() {
        let path = temp_store_path("legacy_animations");
        fs::create_dir_all(path.parent().unwrap()).expect("create temp dir");
        let legacy_json = r#"{
            "version": 1,
            "tasks": [],
            "settings": {
                "language": "tr",
                "sound_enabled": true,
                "global_shortcut": "Alt+Space",
                "shortcut_registered": true,
                "shortcut_error": null,
                "autostart_enabled": false,
                "dnd_until": null
            },
            "last_notified_task_id": null
        }"#;
        fs::write(&path, legacy_json).expect("write legacy store");

        let engine = StorageEngine::new_with_path(path.clone()).expect("load legacy store");
        let snap = engine.get_snapshot().expect("snapshot");
        assert!(snap.settings.animations_enabled);
        assert_eq!(snap.settings.toast_duration_ms, 2500);

        engine
            .update_settings(|s| s.animations_enabled = false)
            .expect("disable animations");
        let reloaded = StorageEngine::new_with_path(path.clone()).expect("reload");
        assert!(
            !reloaded
                .get_snapshot()
                .expect("snap")
                .settings
                .animations_enabled
        );

        let _ = fs::remove_dir_all(path.parent().unwrap());
    }

    #[test]
    fn restore_task_and_import_json_validation() {
        let path = temp_store_path("restore_import");
        let engine = StorageEngine::new_with_path(path.clone()).expect("init storage");
        let task = engine
            .create_task(CreateTaskInput {
                title: "Keep me".to_string(),
                notes: "Important".to_string(),
                priority: Priority::High,
                tags: vec!["work".to_string()],
                remind_at: None,
                recurrence: Recurrence::None,
            })
            .expect("create");

        assert!(engine.delete_task(&task.id).expect("delete"));
        assert!(engine.list_tasks().expect("list").is_empty());

        engine.restore_task(task.clone()).expect("restore");
        assert_eq!(engine.list_tasks().expect("list").len(), 1);

        let exported = engine.export_json().expect("export");
        assert!(engine.import_json("{ bad json").is_err());

        let wrong_version = exported.replace("\"version\": 1", "\"version\": 2");
        assert_eq!(
            engine.import_json(&wrong_version).unwrap_err(),
            "UNSUPPORTED_BACKUP_VERSION"
        );

        let imported_count = engine.import_json(&exported).expect("import valid");
        assert_eq!(imported_count, 1);
        assert_eq!(engine.list_tasks().expect("list")[0].id, task.id);

        let _ = fs::remove_dir_all(path.parent().unwrap());
    }

    #[test]
    fn monthly_recurrence_zero_anchor_day_clamps_and_import_sanitizes() {
        let tz = FixedOffset::east_opt(3 * 3600).unwrap();
        let jan_15 = tz
            .with_ymd_and_hms(2026, 1, 15, 10, 0, 0)
            .unwrap()
            .with_timezone(&Utc);
        let next = advance_recurrence_once_in_tz(
            jan_15,
            &Recurrence::Monthly,
            Some(0),
            Some("10:00"),
            &tz,
        );
        assert_eq!(
            next.with_timezone(&tz).date_naive(),
            NaiveDate::from_ymd_opt(2026, 2, 1).unwrap()
        );

        let path = temp_store_path("sanitize_anchor_day");
        let engine = StorageEngine::new_with_path(path.clone()).expect("init storage");
        let created = engine
            .create_task(CreateTaskInput {
                title: "Monthly bill".to_string(),
                notes: String::new(),
                priority: Priority::Medium,
                tags: Vec::new(),
                remind_at: Some(jan_15),
                recurrence: Recurrence::Monthly,
            })
            .expect("create");
        let expected_anchor = created.recurrence_anchor_day;
        let bad_json = engine
            .export_json()
            .expect("export")
            .replace(
                &format!("\"recurrence_anchor_day\": {}", expected_anchor.unwrap()),
                "\"recurrence_anchor_day\": 0",
            );
        engine.import_json(&bad_json).expect("import sanitized");
        let tasks = engine.list_tasks().expect("list");
        assert_eq!(tasks[0].recurrence_anchor_day, expected_anchor);

        let _ = fs::remove_dir_all(path.parent().unwrap());
    }
}
