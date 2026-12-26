// ===== DEPENDENCIES / IMPORTS =====
use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

// ===== TYPES / ENUMS / INTERFACES =====
#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq)]
pub struct HitRect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub dpr: f64,
}

// ===== CONFIGURATION =====
const ACTIVE_POLL_MS: u64 = 30;
const IDLE_POLL_MS: u64 = 120;
const PROXIMITY_MARGIN_PX: i32 = 48;
const SAFETY_MARGIN_PX: i32 = 6;

static FORCE_CLICK_THROUGH: AtomicBool = AtomicBool::new(false);
static IS_DRAGGING: AtomicBool = AtomicBool::new(false);
static CURRENT_HIT_RECT: Mutex<HitRect> = Mutex::new(HitRect {
    x: 0.0,
    y: 0.0,
    width: 0.0,
    height: 0.0,
    dpr: 1.0,
});
static POPOVER_HIT_RECT: Mutex<Option<HitRect>> = Mutex::new(None);

// ===== CORE LOGIC =====
pub fn set_force_click_through(on: bool) {
    FORCE_CLICK_THROUGH.store(on, Ordering::SeqCst);
}

pub fn set_dragging(dragging: bool) {
    IS_DRAGGING.store(dragging, Ordering::SeqCst);
}

pub fn should_ignore_cursor(force_click_through: bool, is_dragging: bool, is_inside: bool) -> bool {
    !is_dragging && (force_click_through || !is_inside)
}

pub fn update_hit_rect(rect: HitRect) {
    if let Ok(mut guard) = CURRENT_HIT_RECT.lock() {
        *guard = rect;
    }
}

pub fn update_popover_hit_rect(rect: Option<HitRect>) {
    if let Ok(mut guard) = POPOVER_HIT_RECT.lock() {
        *guard = rect;
    }
}

pub fn point_inside_any_hit_rect(
    cursor_x: i32,
    cursor_y: i32,
    win_x: i32,
    win_y: i32,
    main_rect: HitRect,
    popover_rect: Option<HitRect>,
) -> bool {
    point_inside_hit_rect(cursor_x, cursor_y, win_x, win_y, main_rect)
        || popover_rect.is_some_and(|p| point_inside_hit_rect(cursor_x, cursor_y, win_x, win_y, p))
}

pub fn point_inside_hit_rect(
    cursor_x: i32,
    cursor_y: i32,
    win_x: i32,
    win_y: i32,
    rect: HitRect,
) -> bool {
    if rect.width <= 0.0 || rect.height <= 0.0 {
        return false;
    }
    let dpr = rect.dpr.max(0.5);
    let left = win_x + (rect.x * dpr).round() as i32 - SAFETY_MARGIN_PX;
    let top = win_y + (rect.y * dpr).round() as i32 - SAFETY_MARGIN_PX;
    let right = win_x + ((rect.x + rect.width) * dpr).round() as i32 + SAFETY_MARGIN_PX;
    let bottom = win_y + ((rect.y + rect.height) * dpr).round() as i32 + SAFETY_MARGIN_PX;

    cursor_x >= left && cursor_x <= right && cursor_y >= top && cursor_y <= bottom
}

/// Adaptive polling reduces idle wakeups ~4x when the cursor is far from the notch.
pub fn select_poll_interval_ms(
    cursor_x: i32,
    cursor_y: i32,
    win_x: i32,
    win_y: i32,
    win_w: i32,
    win_h: i32,
) -> u64 {
    let near_x = cursor_x >= win_x - PROXIMITY_MARGIN_PX
        && cursor_x <= win_x + win_w + PROXIMITY_MARGIN_PX;
    let near_y = cursor_y >= win_y - PROXIMITY_MARGIN_PX
        && cursor_y <= win_y + win_h + PROXIMITY_MARGIN_PX;
    if near_x && near_y {
        ACTIVE_POLL_MS
    } else {
        IDLE_POLL_MS
    }
}

#[cfg(windows)]
fn get_cursor_pos() -> Option<(i32, i32)> {
    use windows::Win32::Foundation::POINT;
    use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;

    let mut pt = POINT::default();
    unsafe { GetCursorPos(&mut pt) }.ok()?;
    Some((pt.x, pt.y))
}

#[cfg(windows)]
pub fn start_poller(app: AppHandle) {
    std::thread::Builder::new()
        .name("notchflow-hittest".into())
        .spawn(move || {
            let mut ignoring: Option<bool> = None;
            let mut last_hover: Option<bool> = None;
            let mut next_sleep_ms = ACTIVE_POLL_MS;
            loop {
                std::thread::sleep(Duration::from_millis(next_sleep_ms));
                let Some(win) = app.get_webview_window("notch") else {
                    next_sleep_ms = IDLE_POLL_MS;
                    continue;
                };
                if !win.is_visible().unwrap_or(false) {
                    next_sleep_ms = IDLE_POLL_MS;
                    continue;
                }

                let (is_inside, should_ignore) = if let (Some((cx, cy)), Ok(pos), Ok(size)) = (
                    get_cursor_pos(),
                    win.outer_position(),
                    win.outer_size(),
                ) {
                    next_sleep_ms = select_poll_interval_ms(
                        cx,
                        cy,
                        pos.x,
                        pos.y,
                        size.width as i32,
                        size.height as i32,
                    );
                    let rect = CURRENT_HIT_RECT.lock().map(|g| *g).unwrap_or_default();
                    let popover_rect = POPOVER_HIT_RECT.lock().map(|g| *g).unwrap_or(None);
                    let inside = point_inside_any_hit_rect(cx, cy, pos.x, pos.y, rect, popover_rect);
                    let ignore = should_ignore_cursor(
                        FORCE_CLICK_THROUGH.load(Ordering::SeqCst),
                        IS_DRAGGING.load(Ordering::SeqCst),
                        inside,
                    );
                    (inside, ignore)
                } else {
                    next_sleep_ms = IDLE_POLL_MS;
                    (false, true)
                };

                if last_hover != Some(is_inside) {
                    last_hover = Some(is_inside);
                    let _ = app.emit_to("notch", "window://notch-hover", is_inside);
                }

                if ignoring != Some(should_ignore) && win.set_ignore_cursor_events(should_ignore).is_ok() {
                    ignoring = Some(should_ignore);
                }
            }
        })
        .ok();
}

#[cfg(not(windows))]
pub fn start_poller(_app: AppHandle) {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hit_rect_respects_dpr_and_safety_margin() {
        let rect = HitRect {
            x: 100.0,
            y: 20.0,
            width: 80.0,
            height: 200.0,
            dpr: 1.5,
        };
        // Scaled: left=150-6=144, right=270+6=276, top=30-6=24, bottom=330+6=336
        assert!(point_inside_hit_rect(1150, 100, 1000, 0, rect));
        assert!(!point_inside_hit_rect(1100, 100, 1000, 0, rect));
        assert!(!point_inside_hit_rect(1300, 100, 1000, 0, rect));
    }

    #[test]
    fn empty_hit_rect_is_click_through() {
        assert!(!point_inside_hit_rect(10, 10, 0, 0, HitRect::default()));
    }

    #[test]
    fn adaptive_poll_interval_speeds_up_near_notch_and_backs_off_far_away() {
        assert_eq!(select_poll_interval_ms(1050, 200, 1000, 100, 300, 400), ACTIVE_POLL_MS);
        assert_eq!(select_poll_interval_ms(960, 200, 1000, 100, 300, 400), ACTIVE_POLL_MS);
        assert_eq!(select_poll_interval_ms(200, 200, 1000, 100, 300, 400), IDLE_POLL_MS);
    }

    #[test]
    fn dragging_bypasses_ignore_cursor_events() {
        assert!(!should_ignore_cursor(false, true, false));
        assert!(!should_ignore_cursor(true, true, false));
        assert!(should_ignore_cursor(false, false, false));
        assert!(should_ignore_cursor(true, false, true));
        assert!(!should_ignore_cursor(false, false, true));
    }

    #[test]
    fn popover_hit_rect_extends_and_clears_hit_area() {
        let main = HitRect {
            x: 300.0,
            y: 100.0,
            width: 80.0,
            height: 200.0,
            dpr: 1.0,
        };
        let popover = HitRect {
            x: 20.0,
            y: 100.0,
            width: 270.0,
            height: 280.0,
            dpr: 1.0,
        };

        assert!(!point_inside_any_hit_rect(100, 150, 0, 0, main, None));
        assert!(point_inside_any_hit_rect(100, 150, 0, 0, main, Some(popover)));
        assert!(point_inside_any_hit_rect(340, 150, 0, 0, main, Some(popover)));
        assert!(!point_inside_any_hit_rect(100, 420, 0, 0, main, Some(popover)));
    }
}
