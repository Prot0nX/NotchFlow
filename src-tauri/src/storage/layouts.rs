// ===== DEPENDENCIES / IMPORTS =====
use crate::storage::settings::is_valid_hex_color;
use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;

// ===== TYPES / ENUMS / INTERFACES =====
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WidgetType {
    CpuUsage,
    CpuTemp,
    CpuFreq,
    RamUsage,
    GpuUsage,
    GpuTemp,
    VramUsage,
    NetDown,
    NetUp,
    Ping,
    DiskUsage,
    DiskRw,
    Battery,
    SystemUptime,
    FanSpeed,
    Fps,
    PowerUsage,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum WidgetSize {
    Sm,
    #[default]
    Md,
    Lg,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum WidgetDisplayStyle {
    #[default]
    Ring,
    Value,
    Bar,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum LayoutAlignment {
    Start,
    #[default]
    Center,
    End,
    SpaceBetween,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum LayoutOrientation {
    #[default]
    Auto,
    Horizontal,
    Vertical,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct WidgetItem {
    pub id: String,
    pub widget_type: WidgetType,
    #[serde(default)]
    pub size: WidgetSize,
    #[serde(default)]
    pub style: WidgetDisplayStyle,
    #[serde(default)]
    pub accent_color: Option<String>,
    #[serde(default = "default_true")]
    pub show_icon: bool,
    #[serde(default = "default_true")]
    pub show_label: bool,
    #[serde(default)]
    pub show_secondary: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct NotchLayout {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub is_builtin: bool,
    #[serde(default)]
    pub orientation: LayoutOrientation,
    #[serde(default)]
    pub alignment: LayoutAlignment,
    #[serde(default)]
    pub widgets: Vec<WidgetItem>,
    #[serde(default)]
    pub updated_at_ms: i64,
}

// ===== CONFIGURATION =====
pub const MAX_WIDGETS_PER_LAYOUT: usize = 17;
pub const MAX_ID_LEN: usize = 64;
pub const MAX_NAME_LEN: usize = 60;
pub const DEFAULT_LAYOUT_ID: &str = "default";

// ===== HELPERS =====
fn default_true() -> bool {
    true
}

pub fn is_valid_identifier(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= MAX_ID_LEN
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

fn widget(
    id: &str,
    widget_type: WidgetType,
    size: WidgetSize,
    style: WidgetDisplayStyle,
    show_secondary: bool,
) -> WidgetItem {
    WidgetItem {
        id: id.into(),
        widget_type,
        size,
        style,
        accent_color: None,
        show_icon: true,
        show_label: true,
        show_secondary,
    }
}

// ===== CORE LOGIC =====
impl NotchLayout {
    /// Strict fail-closed validation for user-created and imported layouts.
    pub fn validate(&mut self) -> Result<(), String> {
        self.id = self.id.trim().to_string();
        if !is_valid_identifier(&self.id) {
            return Err("Layout id must be 1..=64 ASCII alphanumeric, '-' or '_' characters".into());
        }

        self.name = self.name.trim().to_string();
        if self.name.is_empty() || self.name.chars().count() > MAX_NAME_LEN {
            return Err("Layout name must be between 1 and 60 characters".into());
        }

        if self.widgets.len() > MAX_WIDGETS_PER_LAYOUT {
            return Err(format!(
                "A layout can contain at most {MAX_WIDGETS_PER_LAYOUT} widgets"
            ));
        }

        let mut seen = HashSet::with_capacity(self.widgets.len());
        for item in &mut self.widgets {
            item.id = item.id.trim().to_string();
            if !is_valid_identifier(&item.id) {
                return Err(format!("Invalid widget id '{}'", item.id));
            }
            if !seen.insert(item.id.clone()) {
                return Err(format!("Duplicate widget id '{}'", item.id));
            }
            if let Some(ref color) = item.accent_color {
                let trimmed = color.trim();
                if !is_valid_hex_color(trimmed) {
                    return Err(format!(
                        "Invalid hex accent color '{trimmed}' for widget '{}'",
                        item.id
                    ));
                }
                item.accent_color = Some(trimmed.to_string());
            }
        }

        self.updated_at_ms = Utc::now().timestamp_millis();
        Ok(())
    }
}

pub fn builtin_layouts() -> Vec<NotchLayout> {
    let now = Utc::now().timestamp_millis();
    vec![
        NotchLayout {
            id: DEFAULT_LAYOUT_ID.into(),
            name: "Default Telemetry".into(),
            is_builtin: true,
            orientation: LayoutOrientation::Auto,
            alignment: LayoutAlignment::Center,
            widgets: vec![
                widget("w-cpu", WidgetType::CpuUsage, WidgetSize::Md, WidgetDisplayStyle::Ring, true),
                widget("w-ram", WidgetType::RamUsage, WidgetSize::Md, WidgetDisplayStyle::Ring, false),
                widget("w-gpu", WidgetType::GpuUsage, WidgetSize::Md, WidgetDisplayStyle::Ring, true),
                widget("w-net-down", WidgetType::NetDown, WidgetSize::Sm, WidgetDisplayStyle::Value, false),
                widget("w-net-up", WidgetType::NetUp, WidgetSize::Sm, WidgetDisplayStyle::Value, false),
            ],
            updated_at_ms: now,
        },
        NotchLayout {
            id: "minimal".into(),
            name: "Minimal Pill".into(),
            is_builtin: true,
            orientation: LayoutOrientation::Auto,
            alignment: LayoutAlignment::Center,
            widgets: vec![
                widget("w-min-cpu", WidgetType::CpuUsage, WidgetSize::Sm, WidgetDisplayStyle::Ring, false),
                widget("w-min-ram", WidgetType::RamUsage, WidgetSize::Sm, WidgetDisplayStyle::Ring, false),
            ],
            updated_at_ms: now,
        },
        NotchLayout {
            id: "full-vitals".into(),
            name: "Full System Vitals".into(),
            is_builtin: true,
            orientation: LayoutOrientation::Auto,
            alignment: LayoutAlignment::SpaceBetween,
            widgets: vec![
                widget("w-fv-cpu", WidgetType::CpuUsage, WidgetSize::Sm, WidgetDisplayStyle::Ring, false),
                widget("w-fv-cpu-t", WidgetType::CpuTemp, WidgetSize::Sm, WidgetDisplayStyle::Value, false),
                widget("w-fv-ram", WidgetType::RamUsage, WidgetSize::Sm, WidgetDisplayStyle::Ring, false),
                widget("w-fv-gpu", WidgetType::GpuUsage, WidgetSize::Sm, WidgetDisplayStyle::Ring, false),
                widget("w-fv-gpu-t", WidgetType::GpuTemp, WidgetSize::Sm, WidgetDisplayStyle::Value, false),
                widget("w-fv-disk", WidgetType::DiskUsage, WidgetSize::Sm, WidgetDisplayStyle::Ring, false),
                widget("w-fv-bat", WidgetType::Battery, WidgetSize::Sm, WidgetDisplayStyle::Value, false),
            ],
            updated_at_ms: now,
        },
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_invalid_layout_ids_names_colors_and_overflow() {
        let mut bad_id = builtin_layouts().remove(0);
        bad_id.id = "bad id!".into();
        assert!(bad_id.validate().is_err());

        let mut empty_name = builtin_layouts().remove(0);
        empty_name.name = "   ".into();
        assert!(empty_name.validate().is_err());

        let mut bad_color = builtin_layouts().remove(0);
        bad_color.widgets[0].accent_color = Some("red".into());
        assert!(bad_color.validate().is_err());

        let mut dup = builtin_layouts().remove(0);
        dup.widgets[1].id = dup.widgets[0].id.clone();
        assert!(dup.validate().is_err());

        let mut too_many = builtin_layouts().remove(0);
        too_many.widgets = (0..18)
            .map(|i| widget(&format!("w-{i}"), WidgetType::CpuUsage, WidgetSize::Sm, WidgetDisplayStyle::Value, false))
            .collect();
        assert!(too_many.validate().is_err());
    }

    #[test]
    fn accepts_full_seventeen_widget_layout() {
        let all_types = [
            WidgetType::CpuUsage,
            WidgetType::CpuTemp,
            WidgetType::CpuFreq,
            WidgetType::RamUsage,
            WidgetType::GpuUsage,
            WidgetType::GpuTemp,
            WidgetType::VramUsage,
            WidgetType::NetDown,
            WidgetType::NetUp,
            WidgetType::Ping,
            WidgetType::DiskUsage,
            WidgetType::DiskRw,
            WidgetType::Battery,
            WidgetType::SystemUptime,
            WidgetType::FanSpeed,
            WidgetType::Fps,
            WidgetType::PowerUsage,
        ];
        let mut layout = NotchLayout {
            id: "all-17".into(),
            name: "All 17 Widgets".into(),
            is_builtin: false,
            orientation: LayoutOrientation::Horizontal,
            alignment: LayoutAlignment::SpaceBetween,
            widgets: all_types
                .iter()
                .enumerate()
                .map(|(i, wt)| WidgetItem {
                    id: format!("w-{i}"),
                    widget_type: *wt,
                    size: WidgetSize::Md,
                    style: WidgetDisplayStyle::Ring,
                    accent_color: Some("#38BDF8".into()),
                    show_icon: true,
                    show_label: true,
                    show_secondary: false,
                })
                .collect(),
            updated_at_ms: 0,
        };
        assert!(layout.validate().is_ok());
        assert_eq!(layout.widgets.len(), 17);
    }
}
