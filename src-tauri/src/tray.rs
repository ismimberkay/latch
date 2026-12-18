use crate::locale;
use crate::notify;
use crate::storage::StorageEngine;
use crate::windows::{self, AppLifecycleState};
use chrono::{Duration, Utc};
use std::sync::atomic::Ordering;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, Wry};
use tauri_plugin_autostart::ManagerExt;

pub const TRAY_ID: &str = "main-tray";

pub fn init_tray(app: &AppHandle) -> Result<(), String> {
    let menu = build_tray_menu(app)?;
    let tooltip = build_tray_tooltip(app);
    let mut builder = TrayIconBuilder::with_id(TRAY_ID)
        .menu(&menu)
        .show_menu_on_left_click(false)
        .tooltip(tooltip)
        .on_menu_event(|app_handle, event| {
            handle_tray_menu_event(app_handle, event.id().as_ref());
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::DoubleClick {
                button: MouseButton::Left,
                ..
            } = event
            {
                windows::open_or_focus_main_window(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon().cloned() {
        builder = builder.icon(icon);
    }

    builder
        .build(app)
        .map(|_| ())
        .map_err(|e| format!("failed to build system tray: {e}"))
}

pub fn refresh_tray_state(app: &AppHandle) {
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        if let Ok(menu) = build_tray_menu(app) {
            let _ = tray.set_menu(Some(menu));
        }
        let tooltip = build_tray_tooltip(app);
        let _ = tray.set_tooltip(Some(tooltip));
    }
}

fn build_tray_tooltip(app: &AppHandle) -> String {
    let storage = app.state::<StorageEngine>();
    let Ok(snapshot) = storage.get_snapshot() else {
        return "Latch".to_string();
    };
    let now = Utc::now();
    let active = snapshot.tasks.iter().filter(|t| !t.completed).count();
    let overdue = snapshot
        .tasks
        .iter()
        .filter(|t| !t.completed && t.remind_at.map(|r| r <= now).unwrap_or(false))
        .count();
    locale::tray_tooltip(&snapshot.settings.language, active, overdue)
}

fn build_tray_menu(app: &AppHandle) -> Result<Menu<Wry>, String> {
    let storage = app.state::<StorageEngine>();
    let snapshot = storage.get_snapshot()?;
    let copy = locale::tray_copy(&snapshot.settings.language);
    let active_count = snapshot.tasks.iter().filter(|t| !t.completed).count();
    let has_last_notified = snapshot
        .last_notified_task_id
        .as_ref()
        .map(|id| snapshot.tasks.iter().any(|t| &t.id == id && !t.completed))
        .unwrap_or(false);
    let dnd_active = snapshot
        .settings
        .dnd_until
        .map(|until| until > Utc::now())
        .unwrap_or(false);
    let autostart_active = snapshot.settings.autostart_enabled;

    let quick_capture = MenuItem::with_id(
        app,
        "tray-quick-capture",
        copy.quick_capture,
        true,
        None::<&str>,
    )
    .map_err(|e| format!("menu item error: {e}"))?;

    let open_latch = MenuItem::with_id(app, "tray-open-latch", copy.open_latch, true, None::<&str>)
        .map_err(|e| format!("menu item error: {e}"))?;

    let active_info = MenuItem::with_id(
        app,
        "tray-active-count",
        copy.active_items(active_count),
        false,
        None::<&str>,
    )
    .map_err(|e| format!("menu item error: {e}"))?;

    let sep1 = PredefinedMenuItem::separator(app).map_err(|e| format!("menu sep error: {e}"))?;

    let snooze_10m = MenuItem::with_id(
        app,
        "tray-snooze-10m",
        copy.snooze_last_10m,
        has_last_notified,
        None::<&str>,
    )
    .map_err(|e| format!("menu item error: {e}"))?;

    let snooze_1h = MenuItem::with_id(
        app,
        "tray-snooze-1h",
        copy.snooze_last_1h,
        has_last_notified,
        None::<&str>,
    )
    .map_err(|e| format!("menu item error: {e}"))?;

    let quiet_hours = CheckMenuItem::with_id(
        app,
        "tray-dnd-1h",
        copy.quiet_hours_1h,
        true,
        dnd_active,
        None::<&str>,
    )
    .map_err(|e| format!("menu item error: {e}"))?;

    let sep2 = PredefinedMenuItem::separator(app).map_err(|e| format!("menu sep error: {e}"))?;

    let autostart = CheckMenuItem::with_id(
        app,
        "tray-autostart",
        copy.start_on_login,
        true,
        autostart_active,
        None::<&str>,
    )
    .map_err(|e| format!("menu item error: {e}"))?;

    let quit = MenuItem::with_id(app, "tray-quit", copy.quit_latch, true, None::<&str>)
        .map_err(|e| format!("menu item error: {e}"))?;

    Menu::with_items(
        app,
        &[
            &quick_capture,
            &open_latch,
            &active_info,
            &sep1,
            &snooze_10m,
            &snooze_1h,
            &quiet_hours,
            &sep2,
            &autostart,
            &quit,
        ],
    )
    .map_err(|e| format!("failed to build tray menu: {e}"))
}

fn handle_tray_menu_event(app: &AppHandle, id: &str) {
    match id {
        "tray-quick-capture" => windows::toggle_quick_add_window(app),
        "tray-open-latch" => windows::open_or_focus_main_window(app),
        "tray-snooze-10m" => snooze_last_notified(app, 10),
        "tray-snooze-1h" => snooze_last_notified(app, 60),
        "tray-dnd-1h" => {
            let storage = app.state::<StorageEngine>();
            let _ = storage.update_settings(|s| {
                let active = s.dnd_until.map(|u| u > Utc::now()).unwrap_or(false);
                s.dnd_until = if active {
                    None
                } else {
                    Some(Utc::now() + Duration::hours(1))
                };
            });
            let _ = app.emit("settings://changed", ());
            refresh_tray_state(app);
        }
        "tray-autostart" => {
            let storage = app.state::<StorageEngine>();
            let currently_enabled = storage
                .get_snapshot()
                .map(|s| s.settings.autostart_enabled)
                .unwrap_or(false);
            let target = !currently_enabled;
            let manager = app.autolaunch();
            let applied = if target {
                manager.enable().is_ok()
            } else {
                manager.disable().is_ok()
            };
            if applied {
                let _ = storage.update_settings(|s| {
                    s.autostart_enabled = target;
                });
                let _ = app.emit("settings://changed", ());
            }
            refresh_tray_state(app);
        }
        "tray-quit" => {
            let lifecycle = app.state::<AppLifecycleState>();
            lifecycle.is_quitting.store(true, Ordering::SeqCst);
            app.exit(0);
        }
        _ => {}
    }
}

fn snooze_last_notified(app: &AppHandle, minutes: i64) {
    let storage = app.state::<StorageEngine>();
    if let Ok(snapshot) = storage.get_snapshot() {
        if let Some(task_id) = snapshot.last_notified_task_id {
            let target = Utc::now() + Duration::minutes(minutes);
            if storage.snooze_task(&task_id, target).is_ok() {
                notify::dismiss_toasts_for_tasks(app, std::slice::from_ref(&task_id));
                let _ = app.emit("tasks://changed", ());
                refresh_tray_state(app);
            }
        }
    }
}
