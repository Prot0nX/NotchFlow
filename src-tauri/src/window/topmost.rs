// ===== DEPENDENCIES / IMPORTS =====
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::Duration;
use tauri::{AppHandle, Manager, WebviewWindow};

// ===== CONFIGURATION =====
// Adapted from vinzdg/codenotch/windows/src/topmost.rs (MIT License).
// tao ignores repeated set_always_on_top(true) calls when its internal flag is already true,
// so we verify the actual z-order band via Win32 EnumWindows and reassert with SetWindowPos.
#[cfg(windows)]
static APP_HANDLE: OnceLock<AppHandle> = OnceLock::new();
static ENABLED: AtomicBool = AtomicBool::new(true);
static CHECK_LOCK: Mutex<()> = Mutex::new(());

// ===== CORE LOGIC =====
pub fn set_enabled(on: bool) {
    ENABLED.store(on, Ordering::SeqCst);
}

pub fn is_enabled() -> bool {
    ENABLED.load(Ordering::SeqCst)
}

#[cfg(windows)]
pub fn is_out_of_topmost_band(window: &WebviewWindow) -> bool {
    use windows::Win32::Foundation::{BOOL, HWND, LPARAM};
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetWindowLongPtrW, IsWindowVisible, GWL_EXSTYLE, WS_EX_TOPMOST,
    };

    let Ok(raw) = window.hwnd() else {
        return false;
    };
    let hwnd = HWND(raw.0 as _);

    let ex_style = unsafe { GetWindowLongPtrW(hwnd, GWL_EXSTYLE) };
    if (ex_style as u32 & WS_EX_TOPMOST.0) == 0 {
        return true;
    }

    struct WalkState {
        target: isize,
        found: bool,
        band_broken: bool,
    }

    unsafe extern "system" fn cb(h: HWND, l: LPARAM) -> BOOL {
        let state = &mut *(l.0 as *mut WalkState);
        if !IsWindowVisible(h).as_bool() {
            return BOOL(1);
        }
        if h.0 as isize == state.target {
            state.found = true;
            return BOOL(0);
        }
        let ex = GetWindowLongPtrW(h, GWL_EXSTYLE);
        if (ex as u32 & WS_EX_TOPMOST.0) == 0 {
            state.band_broken = true;
            return BOOL(0);
        }
        BOOL(1)
    }

    let mut state = WalkState {
        target: hwnd.0 as isize,
        found: false,
        band_broken: false,
    };
    unsafe {
        let _ = EnumWindows(Some(cb), LPARAM(&mut state as *mut _ as isize));
    }
    !state.found || state.band_broken
}

#[cfg(not(windows))]
pub fn is_out_of_topmost_band(_window: &WebviewWindow) -> bool {
    false
}

#[cfg(windows)]
pub fn reassert_topmost(window: &WebviewWindow) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{
        SetWindowPos, HWND_TOPMOST, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOOWNERZORDER, SWP_NOSIZE,
    };

    let Ok(raw) = window.hwnd() else {
        return;
    };
    let hwnd = HWND(raw.0 as _);
    unsafe {
        let _ = SetWindowPos(
            hwnd,
            HWND_TOPMOST,
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOOWNERZORDER,
        );
    }
}

#[cfg(not(windows))]
pub fn reassert_topmost(_window: &WebviewWindow) {}

/// Explicitly removes `WS_EX_TOPMOST` and drops the notch immediately behind the active
/// foreground window so disabling "Always on Top" takes visible effect right away.
#[cfg(windows)]
pub fn clear_topmost(window: &WebviewWindow) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{
        GetForegroundWindow, SetWindowPos, HWND_NOTOPMOST, SWP_NOACTIVATE, SWP_NOMOVE,
        SWP_NOOWNERZORDER, SWP_NOSIZE,
    };

    let _ = window.set_always_on_top(false);
    let Ok(raw) = window.hwnd() else {
        return;
    };
    let hwnd = HWND(raw.0 as _);
    unsafe {
        let flags = SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOOWNERZORDER;
        let _ = SetWindowPos(hwnd, HWND_NOTOPMOST, 0, 0, 0, 0, flags);
        let fg = GetForegroundWindow();
        if !fg.0.is_null() && fg.0 != hwnd.0 {
            let _ = SetWindowPos(hwnd, fg, 0, 0, 0, 0, flags);
        }
    }
}

#[cfg(not(windows))]
pub fn clear_topmost(window: &WebviewWindow) {
    let _ = window.set_always_on_top(false);
}

/// Synchronizes both the watchdog state and the live Win32 z-order flag on the notch window.
pub fn apply_always_on_top(app: &AppHandle, on: bool) {
    set_enabled(on);
    let Some(win) = app.get_webview_window("notch") else {
        return;
    };
    if on {
        let _ = win.set_always_on_top(true);
        reassert_topmost(&win);
    } else {
        clear_topmost(&win);
    }
}

#[cfg(windows)]
fn check_and_fix(app: &AppHandle) {
    if !ENABLED.load(Ordering::SeqCst) {
        return;
    }
    let Ok(_guard) = CHECK_LOCK.try_lock() else {
        return;
    };
    let Some(win) = app.get_webview_window("notch") else {
        return;
    };
    if !win.is_visible().unwrap_or(false) {
        return;
    }
    if is_out_of_topmost_band(&win) {
        reassert_topmost(&win);
    }
}

#[cfg(windows)]
unsafe extern "system" fn foreground_hook(
    _hook: windows::Win32::UI::Accessibility::HWINEVENTHOOK,
    _event: u32,
    _hwnd: windows::Win32::Foundation::HWND,
    _id_object: i32,
    _id_child: i32,
    _thread: u32,
    _time: u32,
) {
    if let Some(app) = APP_HANDLE.get() {
        check_and_fix(app);
    }
}

#[cfg(windows)]
pub fn start_watchdog(app: AppHandle) {
    let _ = APP_HANDLE.set(app.clone());

    // Foreground hook thread with Win32 message pump
    std::thread::Builder::new()
        .name("notchflow-topmost-hook".into())
        .spawn(move || {
            use windows::Win32::UI::Accessibility::{SetWinEventHook, UnhookWinEvent};
            use windows::Win32::UI::WindowsAndMessaging::{
                DispatchMessageW, GetMessageW, TranslateMessage, EVENT_SYSTEM_FOREGROUND, MSG,
                WINEVENT_OUTOFCONTEXT, WINEVENT_SKIPOWNPROCESS,
            };

            unsafe {
                let hook = SetWinEventHook(
                    EVENT_SYSTEM_FOREGROUND,
                    EVENT_SYSTEM_FOREGROUND,
                    None,
                    Some(foreground_hook),
                    0,
                    0,
                    WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS,
                );
                let mut msg = MSG::default();
                while GetMessageW(&mut msg, None, 0, 0).as_bool() {
                    let _ = TranslateMessage(&msg);
                    DispatchMessageW(&msg);
                }
                if !hook.is_invalid() {
                    let _ = UnhookWinEvent(hook);
                }
            }
        })
        .ok();

    // 3-second backstop poller
    std::thread::Builder::new()
        .name("notchflow-topmost-timer".into())
        .spawn(move || loop {
            std::thread::sleep(Duration::from_secs(3));
            check_and_fix(&app);
        })
        .ok();
}

#[cfg(not(windows))]
pub fn start_watchdog(_app: AppHandle) {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn toggles_topmost_enabled_flag() {
        set_enabled(false);
        assert!(!is_enabled());
        set_enabled(true);
        assert!(is_enabled());
    }
}
