pub mod audio;
pub mod commands;
pub mod locale;
pub mod models;
pub mod notify;
pub mod parser;
pub mod scheduler;
pub mod shortcuts;
pub mod storage;
pub mod tray;
pub mod updater;
pub mod windows;

use crate::notify::ActiveToastState;
use crate::storage::StorageEngine;
use crate::windows::AppLifecycleState;
use std::sync::atomic::Ordering;
use tauri::{Manager, RunEvent};
use tauri_plugin_autostart::ManagerExt;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .manage(AppLifecycleState::default())
        .manage(ActiveToastState::default())
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            windows::open_or_focus_main_window(app);
        }))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--silent"]),
        ))
        .invoke_handler(tauri::generate_handler![
            commands::get_tasks,
            commands::get_store_snapshot,
            commands::parse_quick_input_cmd,
            commands::create_from_quick_input,
            commands::create_task,
            commands::update_task,
            commands::toggle_task_complete,
            commands::snooze_task,
            commands::snooze_all_overdue,
            commands::delete_task,
            commands::restore_task,
            commands::clear_completed_tasks,
            commands::update_global_shortcut,
            commands::set_autostart,
            commands::set_dnd_minutes,
            commands::set_language,
            commands::set_sound_enabled,
            commands::set_animations_enabled,
            commands::set_toast_duration,
            commands::test_alert,
            commands::get_active_toasts,
            commands::dismiss_toast,
            commands::dismiss_all_toasts,
            commands::open_main_window,
            commands::export_store_json,
            commands::import_store_json,
            commands::check_for_updates,
            commands::open_release_url,
        ])
        .setup(|app| {
            let handle = app.handle();
            let storage = StorageEngine::new(handle).map_err(std::io::Error::other)?;
            if let Ok(enabled) = handle.autolaunch().is_enabled() {
                let _ = storage.update_settings(|s| {
                    s.autostart_enabled = enabled;
                });
            }
            let shortcut = storage
                .get_snapshot()
                .map(|s| s.settings.global_shortcut)
                .unwrap_or_else(|_| "Alt+Space".to_string());
            app.manage(storage);

            tray::init_tray(handle).map_err(std::io::Error::other)?;
            let _ = shortcuts::register_app_shortcut(handle, &shortcut);
            scheduler::start_scheduler(handle.clone());

            let silent = std::env::args().any(|arg| arg == "--silent");
            if !silent {
                windows::open_or_focus_main_window(handle);
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|app_handle, event| {
        if let RunEvent::ExitRequested { api, .. } = event {
            let lifecycle = app_handle.state::<AppLifecycleState>();
            if !lifecycle.is_quitting.load(Ordering::SeqCst) {
                api.prevent_exit();
            }
        }
    });
}
