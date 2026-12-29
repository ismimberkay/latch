use crate::audio;
use crate::locale;
use crate::models::ToastPayload;
use crate::notify;
use crate::storage::StorageEngine;
use crate::tray;
use crate::windows;
use chrono::Utc;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};
use uuid::Uuid;

pub fn start_scheduler(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        let mut ticker = tokio::time::interval(Duration::from_secs(5));
        ticker.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
        loop {
            ticker.tick().await;
            process_tick(&app);
        }
    });
}

fn process_tick(app: &AppHandle) {
    let storage = app.state::<StorageEngine>();
    let Ok(snapshot) = storage.get_snapshot() else {
        return;
    };

    let now = Utc::now();

    if let Some(until) = snapshot.settings.dnd_until {
        if until > now {
            return;
        }
        let _ = storage.update_settings(|s| {
            s.dnd_until = None;
        });
        tray::refresh_tray_state(app);
        let _ = app.emit("tasks://changed", ());
    }

    let Ok(due_tasks) = storage.mark_due_tasks_notified(now) else {
        return;
    };

    if due_tasks.is_empty() {
        return;
    }

    let copy = locale::alert_copy(&snapshot.settings.language);
    let mut dispatched = false;

    for task in &due_tasks {
        let is_missed = task
            .remind_at
            .map(|due| (now - due).num_seconds() > 120)
            .unwrap_or(false);
        let title = if is_missed {
            copy.missed_title
        } else {
            copy.reminder_title
        };
        let first_note = task
            .notes
            .lines()
            .map(str::trim)
            .find(|line| !line.is_empty())
            .unwrap_or_default()
            .to_string();

        notify::dispatch_alert(
            app,
            ToastPayload {
                id: Uuid::new_v4().to_string(),
                task_id: Some(task.id.clone()),
                header: title.to_string(),
                title: task.title.clone(),
                notes: first_note,
                priority: task.priority.clone(),
                is_missed,
                is_test: false,
            },
        );
        dispatched = true;
    }

    if dispatched {
        windows::flash_main_taskbar_icon(app);
        if snapshot.settings.sound_enabled {
            audio::play_notification_sound();
        }
    }

    tray::refresh_tray_state(app);
    let _ = app.emit("tasks://changed", ());
}
