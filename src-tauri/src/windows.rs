use crate::models::Language;
use crate::storage::StorageEngine;
use std::sync::atomic::AtomicBool;
use tauri::{
    AppHandle, Manager, PhysicalPosition, UserAttentionType, WebviewUrl, WebviewWindowBuilder,
    WindowEvent,
};

pub struct AppLifecycleState {
    pub is_quitting: AtomicBool,
}

impl Default for AppLifecycleState {
    fn default() -> Self {
        Self {
            is_quitting: AtomicBool::new(false),
        }
    }
}

fn app_index_url(app: &AppHandle) -> WebviewUrl {
    let (motion, lang) = app
        .try_state::<StorageEngine>()
        .and_then(|s| s.get_snapshot().ok())
        .map(|snap| {
            let motion = if snap.settings.animations_enabled {
                "full"
            } else {
                "off"
            };
            let lang = match snap.settings.language {
                Language::Tr => "tr",
                Language::En => "en",
            };
            (motion, lang)
        })
        .unwrap_or(("full", "tr"));
    WebviewUrl::App(format!("index.html?motion={motion}&lang={lang}").into())
}

#[cfg(windows)]
fn suppress_dwm_frame_border(window: &tauri::WebviewWindow) {
    use std::ffi::c_void;
    use windows::Win32::Foundation::HWND;
    use windows::Win32::Graphics::Dwm::{DwmSetWindowAttribute, DWMWINDOWATTRIBUTE};

    let Ok(raw_hwnd) = window.hwnd() else {
        return;
    };
    let hwnd = HWND(raw_hwnd.0);

    unsafe {
        let corner_pref: u32 = 1;
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWINDOWATTRIBUTE(33),
            &corner_pref as *const u32 as *const c_void,
            std::mem::size_of::<u32>() as u32,
        );

        let border_none: u32 = 0xFFFFFFFE;
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWINDOWATTRIBUTE(34),
            &border_none as *const u32 as *const c_void,
            std::mem::size_of::<u32>() as u32,
        );
    }
}

#[cfg(windows)]
fn cursor_monitor_work_area_and_scale(app: &AppHandle) -> Option<((i32, i32, i32, i32), f64)> {
    use windows::Win32::Foundation::POINT;
    use windows::Win32::Graphics::Gdi::{
        GetMonitorInfoW, MonitorFromPoint, MONITORINFO, MONITOR_DEFAULTTONEAREST,
    };
    use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;

    unsafe {
        let mut cursor = POINT { x: 0, y: 0 };
        let hmon = if GetCursorPos(&mut cursor).is_ok() {
            MonitorFromPoint(cursor, MONITOR_DEFAULTTONEAREST)
        } else {
            MonitorFromPoint(POINT { x: 0, y: 0 }, MONITOR_DEFAULTTONEAREST)
        };
        let mut info = MONITORINFO {
            cbSize: std::mem::size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        if GetMonitorInfoW(hmon, &mut info).as_bool() {
            let mon_rect = info.rcMonitor;
            let scale = app
                .available_monitors()
                .ok()
                .and_then(|monitors| {
                    monitors.into_iter().find(|m| {
                        let p = m.position();
                        let s = m.size();
                        p.x == mon_rect.left
                            && p.y == mon_rect.top
                            && s.width as i32 == (mon_rect.right - mon_rect.left)
                            && s.height as i32 == (mon_rect.bottom - mon_rect.top)
                    })
                })
                .or_else(|| app.primary_monitor().ok().flatten())
                .map(|m| m.scale_factor())
                .unwrap_or(1.0);
            let work = info.rcWork;
            return Some(((work.left, work.top, work.right, work.bottom), scale));
        }
    }
    None
}

pub fn open_or_focus_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
        let _ = window.request_user_attention(None);
        return;
    }

    let builder = WebviewWindowBuilder::new(app, "main", app_index_url(app))
        .title("Latch")
        .inner_size(960.0, 660.0)
        .min_inner_size(780.0, 540.0)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .resizable(true)
        .skip_taskbar(false)
        .center();

    if let Ok(window) = builder.build() {
        #[cfg(windows)]
        suppress_dwm_frame_border(&window);
        let _ = window.set_focus();
        let win_clone = window.clone();
        window.on_window_event(move |event| {
            if let WindowEvent::Focused(true) = event {
                let _ = win_clone.request_user_attention(None);
            }
        });
    }
}

pub fn flash_main_taskbar_icon(app: &AppHandle) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };

    let focused = window.is_focused().unwrap_or(false);
    if !focused {
        let _ = window.request_user_attention(Some(UserAttentionType::Critical));
        return;
    }

    #[cfg(windows)]
    {
        use windows::Win32::Foundation::HWND;
        use windows::Win32::UI::WindowsAndMessaging::{FlashWindowEx, FLASHWINFO, FLASHW_ALL};

        if let Ok(raw_hwnd) = window.hwnd() {
            let info = FLASHWINFO {
                cbSize: std::mem::size_of::<FLASHWINFO>() as u32,
                hwnd: HWND(raw_hwnd.0),
                dwFlags: FLASHW_ALL,
                uCount: 5,
                dwTimeout: 0,
            };
            unsafe {
                let _ = FlashWindowEx(&info);
            }
        }
    }
}

pub fn toggle_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        if window.is_visible().unwrap_or(false) {
            let _ = window.close();
            return;
        }
    }
    open_or_focus_main_window(app);
}

pub fn toggle_quick_add_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("quick-add") {
        let _ = window.destroy();
        return;
    }

    let width = 580.0;
    let height = 248.0;
    #[cfg(windows)]
    let cursor_target = cursor_monitor_work_area_and_scale(app);

    let mut builder = WebviewWindowBuilder::new(app, "quick-add", app_index_url(app))
        .title("Latch Quick Capture")
        .inner_size(width, height)
        .max_inner_size(width, 524.0)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .visible(false);

    #[cfg(not(windows))]
    {
        if let Ok(Some(monitor)) = app.primary_monitor() {
            let scale = monitor.scale_factor();
            let size = monitor.size();
            let pos = monitor.position();
            let screen_w = size.width as f64 / scale;
            let screen_h = size.height as f64 / scale;
            let origin_x = pos.x as f64 / scale;
            let origin_y = pos.y as f64 / scale;
            let x = origin_x + (screen_w - width) / 2.0;
            let y = origin_y + (screen_h * 0.22);
            builder = builder.position(x, y);
        } else {
            builder = builder.center();
        }
    }

    #[cfg(windows)]
    if cursor_target.is_none() {
        if let Ok(Some(monitor)) = app.primary_monitor() {
            let scale = monitor.scale_factor();
            let size = monitor.size();
            let pos = monitor.position();
            let screen_w = size.width as f64 / scale;
            let screen_h = size.height as f64 / scale;
            let origin_x = pos.x as f64 / scale;
            let origin_y = pos.y as f64 / scale;
            let x = origin_x + (screen_w - width) / 2.0;
            let y = origin_y + (screen_h * 0.22);
            builder = builder.position(x, y);
        } else {
            builder = builder.center();
        }
    }

    if let Ok(window) = builder.build() {
        #[cfg(windows)]
        {
            suppress_dwm_frame_border(&window);
            if let Some(((left, top, right, bottom), scale)) = cursor_target {
                let phys_w = (width * scale).round() as i32;
                let work_w = right - left;
                let work_h = bottom - top;
                let phys_x = left + (work_w - phys_w) / 2;
                let phys_y = top + ((work_h as f64) * 0.22).round() as i32;
                let _ = window.set_position(PhysicalPosition::new(phys_x, phys_y));
            }
        }
        let _ = window.show();
        let _ = window.set_focus();
        let win_clone = window.clone();
        window.on_window_event(move |event| {
            if let WindowEvent::Focused(false) = event {
                let check_win = win_clone.clone();
                tauri::async_runtime::spawn(async move {
                    tokio::time::sleep(std::time::Duration::from_millis(180)).await;
                    if !check_win.is_focused().unwrap_or(false) {
                        let _ = check_win.destroy();
                    }
                });
            }
        });
    }
}

const TOAST_LOGICAL_WIDTH: f64 = 388.0;
const TOAST_LOGICAL_HEIGHT: f64 = 182.0;
const TOAST_LOGICAL_MARGIN: f64 = 16.0;

#[cfg(windows)]
fn compute_toast_physical_rect(app: &AppHandle) -> (i32, i32, i32, i32) {
    if let Some(((left, top, right, bottom), scale)) = cursor_monitor_work_area_and_scale(app) {
        let phys_w = (TOAST_LOGICAL_WIDTH * scale).round() as i32;
        let phys_h = (TOAST_LOGICAL_HEIGHT * scale).round() as i32;
        let margin = (TOAST_LOGICAL_MARGIN * scale).round() as i32;
        let phys_x = (right - phys_w - margin).max(left + margin);
        let phys_y = (bottom - phys_h - margin).max(top + margin);
        return (phys_x, phys_y, phys_w, phys_h);
    }

    let scale = app
        .primary_monitor()
        .ok()
        .flatten()
        .map(|m| m.scale_factor())
        .unwrap_or(1.0);

    let phys_w = (TOAST_LOGICAL_WIDTH * scale).round() as i32;
    let phys_h = (TOAST_LOGICAL_HEIGHT * scale).round() as i32;
    let margin = (TOAST_LOGICAL_MARGIN * scale).round() as i32;

    if let Ok(Some(monitor)) = app.primary_monitor() {
        let work = monitor.work_area();
        let right = work.position.x + work.size.width as i32;
        let bottom = work.position.y + work.size.height as i32;
        let phys_x = (right - phys_w - margin).max(work.position.x + margin);
        let phys_y = (bottom - phys_h - margin).max(work.position.y + margin);
        return (phys_x, phys_y, phys_w, phys_h);
    }

    (margin, margin, phys_w, phys_h)
}

#[cfg(windows)]
fn style_and_place_toast_window(window: &tauri::WebviewWindow, rect: (i32, i32, i32, i32)) {
    use std::ffi::c_void;
    use windows::Win32::Foundation::HWND;
    use windows::Win32::Graphics::Dwm::{DwmSetWindowAttribute, DWMWINDOWATTRIBUTE};
    use windows::Win32::UI::WindowsAndMessaging::{
        GetWindowLongPtrW, SetWindowLongPtrW, SetWindowPos, GWL_EXSTYLE, HWND_TOPMOST,
        SWP_NOACTIVATE, SWP_SHOWWINDOW, WS_EX_APPWINDOW, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW,
        WS_EX_TOPMOST,
    };

    let Ok(raw_hwnd) = window.hwnd() else {
        return;
    };
    let hwnd = HWND(raw_hwnd.0);
    let (phys_x, phys_y, phys_w, phys_h) = rect;

    unsafe {
        let corner_pref: u32 = 1;
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWINDOWATTRIBUTE(33),
            &corner_pref as *const u32 as *const c_void,
            std::mem::size_of::<u32>() as u32,
        );

        let border_none: u32 = 0xFFFFFFFE;
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWINDOWATTRIBUTE(34),
            &border_none as *const u32 as *const c_void,
            std::mem::size_of::<u32>() as u32,
        );

        let current_ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
        let next_ex = (current_ex & !(WS_EX_APPWINDOW.0 as isize))
            | (WS_EX_TOOLWINDOW.0 as isize)
            | (WS_EX_TOPMOST.0 as isize)
            | (WS_EX_NOACTIVATE.0 as isize);
        let _ = SetWindowLongPtrW(hwnd, GWL_EXSTYLE, next_ex);

        let _ = SetWindowPos(
            hwnd,
            HWND_TOPMOST,
            phys_x,
            phys_y,
            phys_w,
            phys_h,
            SWP_NOACTIVATE | SWP_SHOWWINDOW,
        );
    }
}

pub fn show_toast_overlay(app: &AppHandle) {
    #[cfg(windows)]
    let rect = compute_toast_physical_rect(app);

    if let Some(window) = app.get_webview_window("toast") {
        #[cfg(windows)]
        style_and_place_toast_window(&window, rect);
        #[cfg(not(windows))]
        let _ = window.show();
        return;
    }

    let builder = WebviewWindowBuilder::new(app, "toast", app_index_url(app))
        .title("Latch Alert")
        .inner_size(TOAST_LOGICAL_WIDTH, TOAST_LOGICAL_HEIGHT)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .focused(false)
        .visible(false);

    if let Ok(window) = builder.build() {
        #[cfg(windows)]
        style_and_place_toast_window(&window, rect);
        #[cfg(not(windows))]
        let _ = window.show();
    }
}

pub fn destroy_toast_overlay(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("toast") {
        let _ = window.destroy();
    }
}
