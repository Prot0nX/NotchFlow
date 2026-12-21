// ===== DEPENDENCIES / IMPORTS =====
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, Monitor, PhysicalPosition, PhysicalSize};

// ===== TYPES / ENUMS / INTERFACES =====
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum NotchPosition {
    TopCenter,
    TopLeft,
    TopRight,
    BottomCenter,
    BottomLeft,
    BottomRight,
    LeftEdge,
    #[default]
    RightEdge,
    CustomFloating,
}

impl NotchPosition {
    pub fn as_key(self) -> &'static str {
        match self {
            NotchPosition::TopCenter => "top_center",
            NotchPosition::TopLeft => "top_left",
            NotchPosition::TopRight => "top_right",
            NotchPosition::BottomCenter => "bottom_center",
            NotchPosition::BottomLeft => "bottom_left",
            NotchPosition::BottomRight => "bottom_right",
            NotchPosition::LeftEdge => "left_edge",
            NotchPosition::RightEdge => "right_edge",
            NotchPosition::CustomFloating => "custom_floating",
        }
    }

    pub fn is_vertical(self) -> bool {
        matches!(self, NotchPosition::LeftEdge | NotchPosition::RightEdge)
    }

    pub fn logical_window_size(self) -> (f64, f64) {
        if self.is_vertical() {
            (NOTCH_SIDE_W, NOTCH_SIDE_H)
        } else {
            (NOTCH_BAR_W, NOTCH_BAR_H)
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct MonitorInfo {
    pub name: String,
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
    pub work_x: i32,
    pub work_y: i32,
    pub work_width: i32,
    pub work_height: i32,
    pub scale_factor: f64,
    pub is_primary: bool,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
pub struct EdgeOffset {
    pub offset_x: i32,
    pub offset_y: i32,
    pub custom_x: Option<i32>,
    pub custom_y: Option<i32>,
    #[serde(default)]
    pub edge_ratio: Option<f64>,
}

// ===== CONFIGURATION =====
pub const NOTCH_SIDE_W: f64 = 380.0;
pub const NOTCH_SIDE_H: f64 = 640.0;
pub const NOTCH_BAR_W: f64 = 520.0;
pub const NOTCH_BAR_H: f64 = 500.0;

// ===== CORE LOGIC =====
/// Pure placement calculator that handles all 9 positions, mixed-DPI scaling,
/// work area vs fullscreen bounds, and clamping inside the target monitor.
/// Adapted from the mixed-DPI placement pattern in vinzdg/codenotch/windows (MIT).
pub fn compute_window_rect(
    monitor: &MonitorInfo,
    position: NotchPosition,
    logical_w: f64,
    logical_h: f64,
    ui_scale: f64,
    offset: &EdgeOffset,
    fullscreen_active: bool,
) -> (i32, i32, u32, u32) {
    let scale = monitor.scale_factor.max(0.5);
    let clamped_ui = ui_scale.clamp(0.7, 1.6);

    let (bx, by, bw, bh) = if fullscreen_active {
        (monitor.x, monitor.y, monitor.width.max(1), monitor.height.max(1))
    } else {
        (
            monitor.work_x,
            monitor.work_y,
            monitor.work_width.max(1),
            monitor.work_height.max(1),
        )
    };

    let is_vertical_docked = position.is_vertical();
    let is_horizontal_docked = !is_vertical_docked && position != NotchPosition::CustomFloating;

    let target_w = if is_horizontal_docked {
        bw
    } else {
        ((logical_w * scale * clamped_ui).round() as i32)
            .max(1)
            .min(bw)
    };
    let target_h = if is_vertical_docked {
        bh
    } else {
        ((logical_h * scale * clamped_ui).round() as i32)
            .max(1)
            .min(bh)
    };

    let ox = (offset.offset_x as f64 * scale).round() as i32;
    let oy = (offset.offset_y as f64 * scale).round() as i32;

    let (raw_x, raw_y) = match position {
        NotchPosition::TopCenter | NotchPosition::TopLeft | NotchPosition::TopRight => {
            (bx, by + oy)
        }
        NotchPosition::BottomCenter | NotchPosition::BottomLeft | NotchPosition::BottomRight => {
            (bx, by + bh - target_h + oy)
        }
        NotchPosition::LeftEdge => (bx + ox, by),
        NotchPosition::RightEdge => (bx + bw - target_w + ox, by),
        NotchPosition::CustomFloating => {
            let cx = offset.custom_x.unwrap_or(bx + (bw - target_w) / 2);
            let cy = offset.custom_y.unwrap_or(by + 48);
            (cx, cy)
        }
    };

    let max_x = bx + (bw - target_w).max(0);
    let max_y = by + (bh - target_h).max(0);

    let x = raw_x.clamp(bx, max_x);
    let y = raw_y.clamp(by, max_y);

    (x, y, target_w as u32, target_h as u32)
}

pub fn monitor_info_from_tauri(m: &Monitor, is_primary: bool) -> MonitorInfo {
    let pos = m.position();
    let size = m.size();
    let work = m.work_area();
    let name = m
        .name()
        .cloned()
        .unwrap_or_else(|| format!("Display-{}x{}", pos.x, pos.y));
    MonitorInfo {
        name,
        x: pos.x,
        y: pos.y,
        width: size.width as i32,
        height: size.height as i32,
        work_x: work.position.x,
        work_y: work.position.y,
        work_width: work.size.width as i32,
        work_height: work.size.height as i32,
        scale_factor: m.scale_factor(),
        is_primary,
    }
}

pub fn list_monitors(app: &AppHandle) -> Vec<MonitorInfo> {
    let Some(w) = app.get_webview_window("notch") else {
        return Vec::new();
    };
    let primary = w
        .primary_monitor()
        .ok()
        .flatten()
        .map(|m| monitor_info_from_tauri(&m, true));

    let mut out = Vec::new();
    if let Some(ref p) = primary {
        out.push(p.clone());
    }
    if let Ok(all) = w.available_monitors() {
        for m in all {
            let info = monitor_info_from_tauri(&m, false);
            if !out
                .iter()
                .any(|existing| existing.name == info.name && existing.x == info.x && existing.y == info.y)
            {
                out.push(info);
            }
        }
    }
    out
}

pub fn resolve_target_monitor(app: &AppHandle, preferred: Option<&str>) -> Option<MonitorInfo> {
    let monitors = list_monitors(app);
    if let Some(name) = preferred {
        if let Some(found) = monitors.iter().find(|m| m.name == name) {
            return Some(found.clone());
        }
    }
    monitors.into_iter().next()
}

pub fn place_notch(
    app: &AppHandle,
    position: NotchPosition,
    preferred_monitor: Option<&str>,
    ui_scale: f64,
    offset: &EdgeOffset,
    fullscreen_active: bool,
) -> Option<(i32, i32, u32, u32)> {
    let w = app.get_webview_window("notch")?;
    let monitor = resolve_target_monitor(app, preferred_monitor)?;
    let (lw, lh) = position.logical_window_size();
    let (x, y, pw, ph) =
        compute_window_rect(&monitor, position, lw, lh, ui_scale, offset, fullscreen_active);

    let target_size = PhysicalSize::new(pw, ph);
    let _ = w.set_size(target_size);
    let _ = w.set_position(PhysicalPosition::new(x, y));

    // Mixed-DPI safeguard: moving across monitors with different scale factors can cause
    // tao/WebView2 to rescale outer_size once; re-pin if it drifted.
    if let Ok(actual) = w.outer_size() {
        if actual.width != pw || actual.height != ph {
            let _ = w.set_size(target_size);
            let _ = w.set_position(PhysicalPosition::new(x, y));
        }
    }

    Some((x, y, pw, ph))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mon_1080p(x: i32, scale: f64) -> MonitorInfo {
        MonitorInfo {
            name: format!("DISPLAY-{x}"),
            x,
            y: 0,
            width: 1920,
            height: 1080,
            work_x: x,
            work_y: 0,
            work_width: 1920,
            work_height: 1032,
            scale_factor: scale,
            is_primary: x == 0,
        }
    }

    #[test]
    fn places_all_nine_positions_inside_work_area() {
        let m = mon_1080p(0, 1.0);
        let offset = EdgeOffset::default();
        let all = [
            NotchPosition::TopCenter,
            NotchPosition::TopLeft,
            NotchPosition::TopRight,
            NotchPosition::BottomCenter,
            NotchPosition::BottomLeft,
            NotchPosition::BottomRight,
            NotchPosition::LeftEdge,
            NotchPosition::RightEdge,
            NotchPosition::CustomFloating,
        ];
        for pos in all {
            let (lw, lh) = pos.logical_window_size();
            let (x, y, w, h) = compute_window_rect(&m, pos, lw, lh, 1.0, &offset, false);
            assert!(x >= m.work_x, "{pos:?} x={x} < work_x");
            assert!(y >= m.work_y, "{pos:?} y={y} < work_y");
            assert!(x + w as i32 <= m.work_x + m.work_width, "{pos:?} overflow right");
            assert!(y + h as i32 <= m.work_y + m.work_height, "{pos:?} overflow bottom");
        }
    }

    #[test]
    fn handles_mixed_dpi_150_and_200_percent() {
        let m150 = mon_1080p(1920, 1.5);
        let (x, y, w, h) = compute_window_rect(
            &m150,
            NotchPosition::RightEdge,
            380.0,
            640.0,
            1.0,
            &EdgeOffset::default(),
            false,
        );
        assert_eq!(w, 570);
        assert_eq!(h, 1032);
        assert_eq!(x, 1920 + 1920 - 570);
        assert_eq!(y, 0);

        // 200% DPI keeps full work_height (1032) and scales width
        let m200 = mon_1080p(0, 2.0);
        let (_, _, w2, h2) = compute_window_rect(
            &m200,
            NotchPosition::RightEdge,
            380.0,
            640.0,
            1.0,
            &EdgeOffset::default(),
            false,
        );
        assert_eq!(w2, 760);
        assert_eq!(h2, 1032);
    }

    #[test]
    fn docked_windows_span_full_edge() {
        let m = mon_1080p(0, 1.5);
        let offset = EdgeOffset::default();

        for pos in [
            NotchPosition::TopLeft,
            NotchPosition::TopCenter,
            NotchPosition::TopRight,
            NotchPosition::BottomLeft,
            NotchPosition::BottomCenter,
            NotchPosition::BottomRight,
        ] {
            let (lw, lh) = pos.logical_window_size();
            let (x, _y, w, _h) = compute_window_rect(&m, pos, lw, lh, 1.0, &offset, false);
            assert_eq!(x, m.work_x, "{pos:?} should start at work_x");
            assert_eq!(w as i32, m.work_width, "{pos:?} should span full work_width");
        }

        for pos in [NotchPosition::LeftEdge, NotchPosition::RightEdge] {
            let (lw, lh) = pos.logical_window_size();
            let (_x, y, _w, h) = compute_window_rect(&m, pos, lw, lh, 1.0, &offset, false);
            assert_eq!(y, m.work_y, "{pos:?} should start at work_y");
            assert_eq!(h as i32, m.work_height, "{pos:?} should span full work_height");
        }
    }

    #[test]
    fn edge_offset_edge_ratio_serde_backward_compat() {
        let legacy: EdgeOffset =
            serde_json::from_str(r#"{"offset_x":4,"offset_y":8,"custom_x":null,"custom_y":null}"#)
                .expect("legacy EdgeOffset without edge_ratio");
        assert_eq!(legacy.edge_ratio, None);
        assert_eq!(legacy.offset_x, 4);
        assert_eq!(legacy.offset_y, 8);
    }

    #[test]
    fn fullscreen_uses_full_monitor_height() {
        let m = mon_1080p(0, 1.0);
        let (_, y, _, h) = compute_window_rect(
            &m,
            NotchPosition::BottomCenter,
            520.0,
            500.0,
            1.0,
            &EdgeOffset::default(),
            true,
        );
        assert_eq!(y + h as i32, 1080);
    }

    #[test]
    fn custom_floating_clamps_out_of_bounds_coordinates() {
        let m = mon_1080p(0, 1.0);
        let off = EdgeOffset {
            offset_x: 0,
            offset_y: 0,
            custom_x: Some(9999),
            custom_y: Some(-500),
            edge_ratio: None,
        };
        let (x, y, w, _) = compute_window_rect(
            &m,
            NotchPosition::CustomFloating,
            520.0,
            500.0,
            1.0,
            &off,
            false,
        );
        assert_eq!(x, 1920 - w as i32);
        assert_eq!(y, 0);
    }

    #[test]
    fn negative_x_secondary_monitor_at_125_percent_dpi() {
        let left_mon = mon_1080p(-1920, 1.25);
        let (x, y, w, h) = compute_window_rect(
            &left_mon,
            NotchPosition::LeftEdge,
            380.0,
            640.0,
            1.0,
            &EdgeOffset::default(),
            false,
        );
        assert_eq!(w, 475);
        assert_eq!(h, 1032);
        assert_eq!(x, -1920);
        assert_eq!(y, left_mon.work_y);
        assert!(x + w as i32 <= left_mon.work_x + left_mon.work_width);
    }
}
