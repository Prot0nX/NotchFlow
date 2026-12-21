// ===== DEPENDENCIES / IMPORTS =====
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

// ===== TYPES / ENUMS / INTERFACES =====
// Adapted from vinzdg/codenotch/windows/src/fullscreen.rs (MIT License).
pub type Rect = (i32, i32, i32, i32);

#[derive(Debug, PartialEq, Eq)]
pub enum FullscreenReading {
    Full(Rect),
    Windowed,
    Unchanged,
}

// ===== CONFIGURATION =====
const POLL_INTERVAL: Duration = Duration::from_millis(500);
const RECT_SLACK_PX: i32 = 4;

static FULLSCREEN_ACTIVE: AtomicBool = AtomicBool::new(false);
static HIDE_ON_FULLSCREEN: AtomicBool = AtomicBool::new(true);

// ===== CORE LOGIC =====
pub fn is_fullscreen_active() -> bool {
    FULLSCREEN_ACTIVE.load(Ordering::SeqCst)
}

pub fn set_hide_on_fullscreen(hide: bool) {
    HIDE_ON_FULLSCREEN.store(hide, Ordering::SeqCst);
}

pub fn same_rect(a: Rect, b: Rect) -> bool {
    (a.0 - b.0).abs() <= RECT_SLACK_PX
        && (a.1 - b.1).abs() <= RECT_SLACK_PX
        && (a.2 - b.2).abs() <= RECT_SLACK_PX
        && (a.3 - b.3).abs() <= RECT_SLACK_PX
}

pub fn classify_window(
    class_name: &str,
    is_notch: bool,
    window: Rect,
    monitor: Rect,
    is_maximized_captioned: bool,
) -> FullscreenReading {
    if is_notch
        || matches!(
            class_name,
            "XamlExplorerHostIslandWindow"
                | "MultitaskingViewFrame"
                | "TaskSwitcherWnd"
                | "ForegroundStaging"
        )
    {
        return FullscreenReading::Unchanged;
    }

    if matches!(
        class_name,
        "Progman" | "WorkerW" | "Shell_TrayWnd" | "Shell_SecondaryTrayWnd"
    ) {
        return FullscreenReading::Windowed;
    }

    if !is_maximized_captioned && same_rect(window, monitor) {
        FullscreenReading::Full(monitor)
    } else {
        FullscreenReading::Windowed
    }
}

#[cfg(windows)]
fn read_foreground_state(app: &AppHandle) -> FullscreenReading {
    use windows::Win32::Foundation::RECT;
    use windows::Win32::Graphics::Gdi::{
        GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONULL,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        GetClassNameW, GetForegroundWindow, GetWindowLongPtrW, GetWindowRect, IsZoomed, GWL_STYLE,
        WS_CAPTION,
    };

    let notch_hwnd = app
        .get_webview_window("notch")
        .and_then(|w| w.hwnd().ok())
        .map(|h| h.0 as isize);

    unsafe {
        let hwnd = GetForegroundWindow();
        if hwnd.0.is_null() {
            return FullscreenReading::Unchanged;
        }
        let is_notch = notch_hwnd == Some(hwnd.0 as isize);

        let mut buf = [0u16; 128];
        let len = GetClassNameW(hwnd, &mut buf);
        let class_name = String::from_utf16_lossy(&buf[..len as usize]);

        let mut wr = RECT::default();
        if GetWindowRect(hwnd, &mut wr).is_err() {
            return FullscreenReading::Unchanged;
        }

        let mon = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONULL);
        if mon.is_invalid() {
            return FullscreenReading::Unchanged;
        }
        let mut mi = MONITORINFO {
            cbSize: std::mem::size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        if !GetMonitorInfoW(mon, &mut mi).as_bool() {
            return FullscreenReading::Unchanged;
        }

        let style = GetWindowLongPtrW(hwnd, GWL_STYLE) as u32;
        let is_maximized_captioned = IsZoomed(hwnd).as_bool() && (style & WS_CAPTION.0) == WS_CAPTION.0;

        let win_rect = (wr.left, wr.top, wr.right - wr.left, wr.bottom - wr.top);
        let mon_rect = (
            mi.rcMonitor.left,
            mi.rcMonitor.top,
            mi.rcMonitor.right - mi.rcMonitor.left,
            mi.rcMonitor.bottom - mi.rcMonitor.top,
        );

        classify_window(&class_name, is_notch, win_rect, mon_rect, is_maximized_captioned)
    }
}

#[cfg(windows)]
pub fn start_watcher(app: AppHandle) {
    std::thread::Builder::new()
        .name("notchflow-fullscreen".into())
        .spawn(move || loop {
            std::thread::sleep(POLL_INTERVAL);
            match read_foreground_state(&app) {
                FullscreenReading::Full(_) => {
                    let prev = FULLSCREEN_ACTIVE.swap(true, Ordering::SeqCst);
                    if !prev {
                        let should_hide = HIDE_ON_FULLSCREEN.load(Ordering::SeqCst);
                        let _ = app.emit_to("notch", "window://fullscreen", should_hide);
                        if should_hide {
                            if let Some(w) = app.get_webview_window("notch") {
                                let _ = w.hide();
                            }
                        }
                    }
                }
                FullscreenReading::Windowed => {
                    let prev = FULLSCREEN_ACTIVE.swap(false, Ordering::SeqCst);
                    if prev {
                        let _ = app.emit_to("notch", "window://fullscreen", false);
                        if let Some(w) = app.get_webview_window("notch") {
                            let _ = w.show();
                            if crate::window::topmost::is_enabled() {
                                crate::window::topmost::reassert_topmost(&w);
                            } else {
                                crate::window::topmost::clear_topmost(&w);
                            }
                        }
                    }
                }
                FullscreenReading::Unchanged => {}
            }
        })
        .ok();
}

#[cfg(not(windows))]
pub fn start_watcher(_app: AppHandle) {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shell_and_maximized_captioned_are_not_fullscreen() {
        let mon = (0, 0, 1920, 1080);
        assert_eq!(
            classify_window("Progman", false, mon, mon, false),
            FullscreenReading::Windowed
        );
        assert_eq!(
            classify_window("Chrome_WidgetWin_1", false, mon, mon, true),
            FullscreenReading::Windowed
        );
        assert_eq!(
            classify_window("CabinetWClass", true, mon, mon, false),
            FullscreenReading::Unchanged
        );
    }

    #[test]
    fn borderless_monitor_sized_window_is_fullscreen() {
        let mon = (0, 0, 1920, 1080);
        assert_eq!(
            classify_window("UnityWndClass", false, (0, 0, 1920, 1080), mon, false),
            FullscreenReading::Full(mon)
        );
        assert_eq!(
            classify_window("Chrome_WidgetWin_1", false, (0, 0, 1922, 1080), mon, false),
            FullscreenReading::Full(mon)
        );
    }
}
