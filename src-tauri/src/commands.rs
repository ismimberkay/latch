use crate::audio;
use crate::locale;
use crate::models::{
    AppSettings, AppStore, CreateTaskInput, Language, ParsedQuickInput, Priority, Task,
    ToastPayload, UpdateCheckResult, UpdateTaskInput,
};
use crate::notify::{self, ActiveToastState};
use crate::parser;
use crate::shortcuts;
use crate::storage::StorageEngine;
use crate::tray;
use crate::updater;
use crate::windows;
use chrono::{Duration, Local, TimeZone, Utc};
use tauri::{AppHandle, Emitter, State};
use tauri_plugin_autostart::ManagerExt;
use uuid::Uuid;

fn notify_change(app: &AppHandle) {
    tray::refresh_tray_state(app);
    let _ = app.emit("tasks://changed", ());
}

#[tauri::command]
pub fn get_tasks(storage: State<'_, StorageEngine>) -> Result<Vec<Task>, String> {
    storage.list_tasks()
}

#[tauri::command]
pub fn get_store_snapshot(storage: State<'_, StorageEngine>) -> Result<AppStore, String> {
    storage.get_snapshot()
}

#[tauri::command]
pub fn parse_quick_input_cmd(raw: String) -> Result<ParsedQuickInput, String> {
    Ok(parser::parse_quick_input(&raw))
}

#[tauri::command]
pub fn create_from_quick_input(
    app: AppHandle,
    storage: State<'_, StorageEngine>,
    raw: String,
) -> Result<Task, String> {
    let parsed = parser::parse_quick_input(&raw);
    let task = storage.create_task(CreateTaskInput {
        title: parsed.title,
        notes: String::new(),
        priority: parsed.priority,
        tags: parsed.tags,
        remind_at: parsed.remind_at,
        recurrence: parsed.recurrence,
    })?;
    notify_change(&app);
    Ok(task)
}

#[tauri::command]
pub fn create_task(
    app: AppHandle,
    storage: State<'_, StorageEngine>,
    input: CreateTaskInput,
) -> Result<Task, String> {
    let task = storage.create_task(input)?;
    notify_change(&app);
    Ok(task)
}

#[tauri::command]
pub fn update_task(
    app: AppHandle,
    storage: State<'_, StorageEngine>,
    input: UpdateTaskInput,
) -> Result<Task, String> {
    let task = storage.update_task(input)?;
    notify_change(&app);
    Ok(task)
}

#[tauri::command]
pub fn toggle_task_complete(
    app: AppHandle,
    storage: State<'_, StorageEngine>,
    id: String,
) -> Result<Task, String> {
    let task = storage.toggle_task_complete(&id, Utc::now())?;
    notify::dismiss_toasts_for_tasks(&app, std::slice::from_ref(&id));
    notify_change(&app);
    Ok(task)
}

#[tauri::command]
pub fn snooze_task(
    app: AppHandle,
    storage: State<'_, StorageEngine>,
    id: String,
    minutes: Option<i64>,
    tomorrow_morning: Option<bool>,
) -> Result<Task, String> {
    let target = if tomorrow_morning == Some(true) {
        let tomorrow = Local::now().date_naive() + Duration::days(1);
        let naive = tomorrow
            .and_hms_opt(9, 0, 0)
            .ok_or_else(|| "failed to construct tomorrow morning time".to_string())?;
        let local_dt = match Local.from_local_datetime(&naive) {
            chrono::LocalResult::Single(dt) => dt,
            chrono::LocalResult::Ambiguous(earliest, _) => earliest,
            chrono::LocalResult::None => Local
                .from_local_datetime(&(naive + Duration::hours(1)))
                .earliest()
                .ok_or_else(|| "failed to resolve local timezone".to_string())?,
        };
        local_dt.with_timezone(&Utc)
    } else {
        Utc::now() + Duration::minutes(minutes.unwrap_or(10))
    };

    let task = storage.snooze_task(&id, target)?;
    notify::dismiss_toasts_for_tasks(&app, std::slice::from_ref(&id));
    notify_change(&app);
    Ok(task)
}

#[tauri::command]
pub fn snooze_all_overdue(
    app: AppHandle,
    storage: State<'_, StorageEngine>,
    minutes: i64,
) -> Result<usize, String> {
    let ids = storage.snooze_all_overdue_ids(minutes, Utc::now())?;
    let count = ids.len();
    notify::dismiss_toasts_for_tasks(&app, &ids);
    notify_change(&app);
    Ok(count)
}

#[tauri::command]
pub fn delete_task(
    app: AppHandle,
    storage: State<'_, StorageEngine>,
    id: String,
) -> Result<(), String> {
    storage.delete_task(&id)?;
    notify::dismiss_toasts_for_tasks(&app, std::slice::from_ref(&id));
    notify_change(&app);
    Ok(())
}

#[tauri::command]
pub fn restore_task(
    app: AppHandle,
    storage: State<'_, StorageEngine>,
    task: Task,
) -> Result<Task, String> {
    let restored = storage.restore_task(task)?;
    notify_change(&app);
    Ok(restored)
}

#[tauri::command]
pub fn clear_completed_tasks(
    app: AppHandle,
    storage: State<'_, StorageEngine>,
) -> Result<usize, String> {
    let count = storage.clear_completed_tasks()?;
    notify_change(&app);
    Ok(count)
}

#[tauri::command]
pub fn update_global_shortcut(
    app: AppHandle,
    storage: State<'_, StorageEngine>,
    shortcut: String,
) -> Result<AppSettings, String> {
    let _ = shortcuts::register_app_shortcut(&app, &shortcut);
    notify_change(&app);
    let _ = app.emit("settings://changed", ());
    storage.get_snapshot().map(|s| s.settings)
}

#[tauri::command]
pub fn set_autostart(
    app: AppHandle,
    storage: State<'_, StorageEngine>,
    enabled: bool,
) -> Result<AppSettings, String> {
    let manager = app.autolaunch();
    if enabled {
        manager
            .enable()
            .map_err(|e| format!("failed to enable autostart: {e}"))?;
    } else {
        manager
            .disable()
            .map_err(|e| format!("failed to disable autostart: {e}"))?;
    }
    let settings = storage.update_settings(|s| {
        s.autostart_enabled = enabled;
    })?;
    notify_change(&app);
    let _ = app.emit("settings://changed", ());
    Ok(settings)
}

#[tauri::command]
pub fn set_dnd_minutes(
    app: AppHandle,
    storage: State<'_, StorageEngine>,
    minutes: Option<i64>,
) -> Result<AppSettings, String> {
    let dnd_until = minutes.map(|m| Utc::now() + Duration::minutes(m));
    let settings = storage.update_settings(|s| {
        s.dnd_until = dnd_until;
    })?;
    notify_change(&app);
    let _ = app.emit("settings://changed", ());
    Ok(settings)
}

#[tauri::command]
pub fn set_language(
    app: AppHandle,
    storage: State<'_, StorageEngine>,
    language: Language,
) -> Result<AppSettings, String> {
    let settings = storage.update_settings(|s| {
        s.language = language;
    })?;
    notify_change(&app);
    let _ = app.emit("settings://changed", ());
    Ok(settings)
}

#[tauri::command]
pub fn set_sound_enabled(
    app: AppHandle,
    storage: State<'_, StorageEngine>,
    enabled: bool,
) -> Result<AppSettings, String> {
    let settings = storage.update_settings(|s| {
        s.sound_enabled = enabled;
    })?;
    notify_change(&app);
    let _ = app.emit("settings://changed", ());
    Ok(settings)
}

#[tauri::command]
pub fn set_animations_enabled(
    app: AppHandle,
    storage: State<'_, StorageEngine>,
    enabled: bool,
) -> Result<AppSettings, String> {
    let settings = storage.update_settings(|s| {
        s.animations_enabled = enabled;
    })?;
    notify_change(&app);
    let _ = app.emit("settings://changed", ());
    Ok(settings)
}

#[tauri::command]
pub fn set_toast_duration(
    app: AppHandle,
    storage: State<'_, StorageEngine>,
    duration_ms: u32,
) -> Result<AppSettings, String> {
    if !matches!(duration_ms, 0 | 2500 | 4000 | 8000) {
        return Err("INVALID_TOAST_DURATION".to_string());
    }
    let settings = storage.update_settings(|s| {
        s.toast_duration_ms = duration_ms;
    })?;
    notify_change(&app);
    let _ = app.emit("settings://changed", ());
    Ok(settings)
}

#[tauri::command]
pub async fn test_alert(app: AppHandle, storage: State<'_, StorageEngine>) -> Result<(), String> {
    let snapshot = storage.get_snapshot().ok();
    let language = snapshot
        .as_ref()
        .map(|s| s.settings.language.clone())
        .unwrap_or_default();
    let sound_enabled = snapshot
        .as_ref()
        .map(|s| s.settings.sound_enabled)
        .unwrap_or(true);
    let copy = locale::alert_copy(&language);
    notify::dispatch_alert(
        &app,
        ToastPayload {
            id: Uuid::new_v4().to_string(),
            task_id: None,
            header: copy.reminder_title.to_string(),
            title: copy.check_title.to_string(),
            notes: copy.check_body.to_string(),
            priority: Priority::Medium,
            is_missed: false,
            is_test: true,
        },
    );
    windows::flash_main_taskbar_icon(&app);
    if sound_enabled {
        audio::play_notification_sound();
    }
    Ok(())
}

#[tauri::command]
pub fn get_active_toasts(
    toast_state: State<'_, ActiveToastState>,
) -> Result<Vec<ToastPayload>, String> {
    toast_state.list()
}

#[tauri::command]
pub async fn dismiss_toast(
    app: AppHandle,
    toast_state: State<'_, ActiveToastState>,
    toast_id: String,
) -> Result<usize, String> {
    let remaining = toast_state.dismiss(&toast_id)?;
    if remaining == 0 {
        windows::destroy_toast_overlay(&app);
    } else {
        let _ = app.emit("toast://updated", ());
    }
    Ok(remaining)
}

#[tauri::command]
pub async fn dismiss_all_toasts(
    app: AppHandle,
    toast_state: State<'_, ActiveToastState>,
) -> Result<(), String> {
    toast_state.clear()?;
    windows::destroy_toast_overlay(&app);
    Ok(())
}

#[tauri::command]
pub async fn open_main_window(app: AppHandle) {
    windows::open_or_focus_main_window(&app);
}

#[tauri::command]
pub fn export_store_json(storage: State<'_, StorageEngine>) -> Result<String, String> {
    storage.export_json()
}

#[tauri::command]
pub fn import_store_json(
    app: AppHandle,
    storage: State<'_, StorageEngine>,
    raw: String,
) -> Result<AppStore, String> {
    storage.import_json(&raw)?;
    if let Ok(snap) = storage.get_snapshot() {
        let _ = shortcuts::register_app_shortcut(&app, &snap.settings.global_shortcut);
    }
    notify_change(&app);
    let _ = app.emit("settings://changed", ());
    storage.get_snapshot()
}

#[tauri::command]
pub async fn check_for_updates() -> Result<UpdateCheckResult, String> {
    Ok(updater::check_for_updates(env!("CARGO_PKG_VERSION"), None).await)
}

#[tauri::command]
pub fn open_release_url(url: String) -> Result<(), String> {
    let repo = updater::resolve_github_repo(None);
    let safe_url = updater::sanitize_release_url_for_repo(Some(url), &repo)
        .ok_or_else(|| "INVALID_RELEASE_URL".to_string())?;

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        std::process::Command::new("rundll32")
            .args(["url.dll,FileProtocolHandler", &safe_url])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("failed to open release URL: {e}"))?;
        Ok(())
    }

    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(&safe_url)
            .spawn()
            .map_err(|e| format!("failed to open release URL: {e}"))?;
        Ok(())
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        std::process::Command::new("xdg-open")
            .arg(&safe_url)
            .spawn()
            .map_err(|e| format!("failed to open release URL: {e}"))?;
        Ok(())
    }
}
