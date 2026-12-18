use crate::storage::StorageEngine;
use crate::windows;
use tauri::{AppHandle, Manager};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

pub fn register_app_shortcut(app: &AppHandle, shortcut_str: &str) -> Result<(), String> {
    let trimmed = shortcut_str.trim();
    let prev_working = {
        let storage = app.state::<StorageEngine>();
        storage.get_snapshot().ok().and_then(|snap| {
            if snap.settings.shortcut_registered && !snap.settings.global_shortcut.trim().is_empty()
            {
                Some(snap.settings.global_shortcut)
            } else {
                None
            }
        })
    };

    let parsed = match trimmed.parse::<Shortcut>() {
        Ok(s) => s,
        Err(_) => {
            let storage = app.state::<StorageEngine>();
            let _ = storage.update_settings(|s| {
                if prev_working.is_none() {
                    s.shortcut_registered = false;
                }
                s.shortcut_error = Some("SHORTCUT_INVALID".to_string());
            });
            return Err("SHORTCUT_INVALID".to_string());
        }
    };

    let gs = app.global_shortcut();
    let _ = gs.unregister_all();

    match gs.on_shortcut(parsed, |app_handle, _shortcut, event| {
        if event.state() == ShortcutState::Pressed {
            windows::toggle_quick_add_window(app_handle);
        }
    }) {
        Ok(()) => {
            let storage = app.state::<StorageEngine>();
            let _ = storage.update_settings(|s| {
                s.global_shortcut = trimmed.to_string();
                s.shortcut_registered = true;
                s.shortcut_error = None;
            });
            Ok(())
        }
        Err(_) => {
            let mut restored = false;
            if let Some(ref prev) = prev_working {
                if let Ok(prev_parsed) = prev.trim().parse::<Shortcut>() {
                    if gs
                        .on_shortcut(prev_parsed, |app_handle, _shortcut, event| {
                            if event.state() == ShortcutState::Pressed {
                                windows::toggle_quick_add_window(app_handle);
                            }
                        })
                        .is_ok()
                    {
                        restored = true;
                    }
                }
            }
            let storage = app.state::<StorageEngine>();
            let _ = storage.update_settings(|s| {
                if restored {
                    if let Some(ref prev) = prev_working {
                        s.global_shortcut = prev.clone();
                    }
                    s.shortcut_registered = true;
                } else {
                    if prev_working.is_none() {
                        s.global_shortcut = trimmed.to_string();
                    }
                    s.shortcut_registered = false;
                }
                s.shortcut_error = Some("SHORTCUT_CONFLICT".to_string());
            });
            Err("SHORTCUT_CONFLICT".to_string())
        }
    }
}
