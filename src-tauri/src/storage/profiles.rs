// ===== DEPENDENCIES / IMPORTS =====
use crate::alerts::types::AlertConfig;
use crate::storage::layouts::{
    is_valid_identifier, LayoutAlignment, LayoutOrientation, NotchLayout, WidgetDisplayStyle,
    WidgetItem, WidgetSize, WidgetType,
};
use crate::storage::settings::{is_valid_hex_color, AppearanceStyle, NetworkUnit, SensorColors, TempUnit};
use crate::window::positions::NotchPosition;
use chrono::Utc;
use serde::{Deserialize, Serialize};

// ===== TYPES / ENUMS / INTERFACES =====
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ProfilePresetKind {
    Minimal,
    Gaming,
    Productivity,
    Performance,
    Temperature,
    Network,
    Custom,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct NotchProfile {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub description: String,
    pub preset_kind: ProfilePresetKind,
    #[serde(default)]
    pub is_builtin: bool,
    pub position: NotchPosition,
    pub layout: NotchLayout,
    pub sensor_colors: SensorColors,
    pub appearance: AppearanceStyle,
    pub polling_interval_ms: u64,
    pub ui_refresh_ms: u64,
    pub temp_unit: TempUnit,
    pub network_unit: NetworkUnit,
    #[serde(default)]
    pub alerts: AlertConfig,
    #[serde(default)]
    pub updated_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProfileExportBundle {
    pub schema_version: u32,
    pub exported_at_ms: i64,
    pub profile: NotchProfile,
}

// ===== CONFIGURATION =====
pub const PROFILE_SCHEMA_VERSION: u32 = 1;
pub const MAX_PROFILE_JSON_BYTES: usize = 128 * 1024;
pub const MAX_PROFILE_NAME_LEN: usize = 60;
pub const MAX_PROFILE_DESC_LEN: usize = 200;

// ===== HELPERS =====
fn make_widget(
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
impl NotchProfile {
    pub fn validate_and_clamp(&mut self) -> Result<(), String> {
        self.id = self.id.trim().to_string();
        if !is_valid_identifier(&self.id) {
            return Err("Profile id must be 1..=64 ASCII alphanumeric, '-' or '_' characters".into());
        }
        self.name = self.name.trim().to_string();
        if self.name.is_empty() || self.name.chars().count() > MAX_PROFILE_NAME_LEN {
            return Err("Profile name must be between 1 and 60 characters".into());
        }
        self.description = self.description.trim().to_string();
        if self.description.chars().count() > MAX_PROFILE_DESC_LEN {
            return Err("Profile description cannot exceed 200 characters".into());
        }

        self.layout.validate()?;

        let color_fields = [
            &self.sensor_colors.cpu,
            &self.sensor_colors.ram,
            &self.sensor_colors.gpu,
            &self.sensor_colors.network,
            &self.sensor_colors.temperature,
            &self.sensor_colors.disk,
        ];
        for c in color_fields {
            if !is_valid_hex_color(c) {
                return Err(format!("Invalid hex color '{c}' in profile sensor_colors"));
            }
        }

        if let Some(ref bg) = self.appearance.custom_bg_color {
            if !is_valid_hex_color(bg) {
                return Err(format!("Invalid hex background color '{bg}'"));
            }
        }
        if !is_valid_hex_color(&self.appearance.accent_color) {
            return Err("Invalid accent color in profile appearance".into());
        }

        self.polling_interval_ms = self.polling_interval_ms.clamp(250, 10_000);
        self.ui_refresh_ms = self.ui_refresh_ms.clamp(250, 5_000);
        self.appearance.blur_intensity = self.appearance.blur_intensity.clamp(0, 32);
        self.appearance.border_radius = self.appearance.border_radius.clamp(8, 32);
        self.appearance.shadow_intensity = self.appearance.shadow_intensity.clamp(0.0, 1.0);
        self.appearance.padding = self.appearance.padding.clamp(4, 20);
        self.appearance.spacing = self.appearance.spacing.clamp(4, 20);
        self.appearance.font_size = self.appearance.font_size.clamp(9, 16);
        self.appearance.icon_size = self.appearance.icon_size.clamp(8, 18);
        self.appearance.animation_duration_ms = self.appearance.animation_duration_ms.clamp(0, 600);
        self.alerts.validate_and_clamp();
        self.updated_at_ms = Utc::now().timestamp_millis();
        Ok(())
    }
}

pub fn export_profile_json(profile: &NotchProfile) -> Result<String, String> {
    let bundle = ProfileExportBundle {
        schema_version: PROFILE_SCHEMA_VERSION,
        exported_at_ms: Utc::now().timestamp_millis(),
        profile: profile.clone(),
    };
    serde_json::to_string_pretty(&bundle).map_err(|e| format!("Failed to serialize profile: {e}"))
}

pub fn import_profile_json(raw: &str) -> Result<NotchProfile, String> {
    if raw.len() > MAX_PROFILE_JSON_BYTES {
        return Err("Profile JSON exceeds maximum allowed size (128 KB)".into());
    }
    let bundle: ProfileExportBundle =
        serde_json::from_str(raw).map_err(|e| format!("Invalid profile JSON: {e}"))?;
    if bundle.schema_version != PROFILE_SCHEMA_VERSION {
        return Err(format!(
            "Unsupported profile schema_version {}; expected {PROFILE_SCHEMA_VERSION}",
            bundle.schema_version
        ));
    }
    let mut profile = bundle.profile;
    profile.is_builtin = false;
    profile.validate_and_clamp()?;
    Ok(profile)
}

pub fn builtin_profiles() -> Vec<NotchProfile> {
    let now = Utc::now().timestamp_millis();
    let colors = SensorColors::default();
    let ap = AppearanceStyle::default();

    vec![
        NotchProfile {
            id: "minimal".into(),
            name: "Minimal".into(),
            description: "Ultra-slim pill showing only CPU and RAM rings.".into(),
            preset_kind: ProfilePresetKind::Minimal,
            is_builtin: true,
            position: NotchPosition::RightEdge,
            layout: NotchLayout {
                id: "minimal".into(),
                name: "Minimal Pill".into(),
                is_builtin: true,
                orientation: LayoutOrientation::Auto,
                alignment: LayoutAlignment::Center,
                widgets: vec![
                    make_widget("p-min-cpu", WidgetType::CpuUsage, WidgetSize::Sm, WidgetDisplayStyle::Ring, false),
                    make_widget("p-min-ram", WidgetType::RamUsage, WidgetSize::Sm, WidgetDisplayStyle::Ring, false),
                ],
                updated_at_ms: now,
            },
            sensor_colors: colors.clone(),
            appearance: ap.clone(),
            polling_interval_ms: 2000,
            ui_refresh_ms: 2000,
            temp_unit: TempUnit::Celsius,
            network_unit: NetworkUnit::BytesPerSec,
            alerts: AlertConfig::default(),
            updated_at_ms: now,
        },
        NotchProfile {
            id: "gaming".into(),
            name: "Gaming".into(),
            description: "Top Dynamic Island tracking GPU, CPU, VRAM, and thermals.".into(),
            preset_kind: ProfilePresetKind::Gaming,
            is_builtin: true,
            position: NotchPosition::TopCenter,
            layout: NotchLayout {
                id: "gaming-layout".into(),
                name: "Gaming Island".into(),
                is_builtin: true,
                orientation: LayoutOrientation::Horizontal,
                alignment: LayoutAlignment::Center,
                widgets: vec![
                    make_widget("p-gam-cpu", WidgetType::CpuUsage, WidgetSize::Sm, WidgetDisplayStyle::Ring, true),
                    make_widget("p-gam-gpu", WidgetType::GpuUsage, WidgetSize::Sm, WidgetDisplayStyle::Ring, true),
                    make_widget("p-gam-vram", WidgetType::VramUsage, WidgetSize::Sm, WidgetDisplayStyle::Bar, false),
                    make_widget("p-gam-ram", WidgetType::RamUsage, WidgetSize::Sm, WidgetDisplayStyle::Value, false),
                ],
                updated_at_ms: now,
            },
            sensor_colors: SensorColors {
                gpu: "#22C55E".into(),
                temperature: "#F43F5E".into(),
                ..colors.clone()
            },
            appearance: ap.clone(),
            polling_interval_ms: 500,
            ui_refresh_ms: 500,
            temp_unit: TempUnit::Celsius,
            network_unit: NetworkUnit::BitsPerSec,
            alerts: AlertConfig::default(),
            updated_at_ms: now,
        },
        NotchProfile {
            id: "productivity".into(),
            name: "Productivity".into(),
            description: "Balanced side pill with CPU, RAM, Disk, and Battery.".into(),
            preset_kind: ProfilePresetKind::Productivity,
            is_builtin: true,
            position: NotchPosition::RightEdge,
            layout: NotchLayout {
                id: "prod-layout".into(),
                name: "Productivity Rail".into(),
                is_builtin: true,
                orientation: LayoutOrientation::Vertical,
                alignment: LayoutAlignment::Center,
                widgets: vec![
                    make_widget("p-pro-cpu", WidgetType::CpuUsage, WidgetSize::Md, WidgetDisplayStyle::Ring, false),
                    make_widget("p-pro-ram", WidgetType::RamUsage, WidgetSize::Md, WidgetDisplayStyle::Ring, false),
                    make_widget("p-pro-disk", WidgetType::DiskUsage, WidgetSize::Sm, WidgetDisplayStyle::Value, false),
                    make_widget("p-pro-bat", WidgetType::Battery, WidgetSize::Sm, WidgetDisplayStyle::Value, false),
                ],
                updated_at_ms: now,
            },
            sensor_colors: colors.clone(),
            appearance: ap.clone(),
            polling_interval_ms: 1500,
            ui_refresh_ms: 1500,
            temp_unit: TempUnit::Celsius,
            network_unit: NetworkUnit::BytesPerSec,
            alerts: AlertConfig::default(),
            updated_at_ms: now,
        },
        NotchProfile {
            id: "performance".into(),
            name: "Performance".into(),
            description: "High-frequency telemetry for CPU, clocks, RAM, GPU, and Disk R/W.".into(),
            preset_kind: ProfilePresetKind::Performance,
            is_builtin: true,
            position: NotchPosition::TopCenter,
            layout: NotchLayout {
                id: "perf-layout".into(),
                name: "Performance Bar".into(),
                is_builtin: true,
                orientation: LayoutOrientation::Horizontal,
                alignment: LayoutAlignment::SpaceBetween,
                widgets: vec![
                    make_widget("p-prf-cpu", WidgetType::CpuUsage, WidgetSize::Sm, WidgetDisplayStyle::Ring, false),
                    make_widget("p-prf-clk", WidgetType::CpuFreq, WidgetSize::Sm, WidgetDisplayStyle::Value, false),
                    make_widget("p-prf-ram", WidgetType::RamUsage, WidgetSize::Sm, WidgetDisplayStyle::Ring, false),
                    make_widget("p-prf-gpu", WidgetType::GpuUsage, WidgetSize::Sm, WidgetDisplayStyle::Ring, false),
                    make_widget("p-prf-rw", WidgetType::DiskRw, WidgetSize::Sm, WidgetDisplayStyle::Value, false),
                ],
                updated_at_ms: now,
            },
            sensor_colors: colors.clone(),
            appearance: ap.clone(),
            polling_interval_ms: 500,
            ui_refresh_ms: 500,
            temp_unit: TempUnit::Celsius,
            network_unit: NetworkUnit::BytesPerSec,
            alerts: AlertConfig::default(),
            updated_at_ms: now,
        },
        NotchProfile {
            id: "temperature".into(),
            name: "Temperature Monitoring".into(),
            description: "Thermal-focused view for CPU, GPU, and fan speed monitoring.".into(),
            preset_kind: ProfilePresetKind::Temperature,
            is_builtin: true,
            position: NotchPosition::RightEdge,
            layout: NotchLayout {
                id: "temp-layout".into(),
                name: "Thermal Stack".into(),
                is_builtin: true,
                orientation: LayoutOrientation::Vertical,
                alignment: LayoutAlignment::Center,
                widgets: vec![
                    make_widget("p-tmp-ct", WidgetType::CpuTemp, WidgetSize::Md, WidgetDisplayStyle::Value, false),
                    make_widget("p-tmp-gt", WidgetType::GpuTemp, WidgetSize::Md, WidgetDisplayStyle::Value, false),
                    make_widget("p-tmp-fan", WidgetType::FanSpeed, WidgetSize::Md, WidgetDisplayStyle::Value, false),
                    make_widget("p-tmp-cpu", WidgetType::CpuUsage, WidgetSize::Sm, WidgetDisplayStyle::Ring, false),
                ],
                updated_at_ms: now,
            },
            sensor_colors: colors.clone(),
            appearance: ap.clone(),
            polling_interval_ms: 1000,
            ui_refresh_ms: 1000,
            temp_unit: TempUnit::Celsius,
            network_unit: NetworkUnit::BytesPerSec,
            alerts: AlertConfig::default(),
            updated_at_ms: now,
        },
        NotchProfile {
            id: "network".into(),
            name: "Network Monitoring".into(),
            description: "Live download, upload, and latency overview.".into(),
            preset_kind: ProfilePresetKind::Network,
            is_builtin: true,
            position: NotchPosition::TopRight,
            layout: NotchLayout {
                id: "net-layout".into(),
                name: "Network Strip".into(),
                is_builtin: true,
                orientation: LayoutOrientation::Horizontal,
                alignment: LayoutAlignment::Center,
                widgets: vec![
                    make_widget("p-net-dn", WidgetType::NetDown, WidgetSize::Md, WidgetDisplayStyle::Value, false),
                    make_widget("p-net-up", WidgetType::NetUp, WidgetSize::Md, WidgetDisplayStyle::Value, false),
                    make_widget("p-net-ping", WidgetType::Ping, WidgetSize::Md, WidgetDisplayStyle::Value, false),
                ],
                updated_at_ms: now,
            },
            sensor_colors: colors.clone(),
            appearance: ap.clone(),
            polling_interval_ms: 1000,
            ui_refresh_ms: 1000,
            temp_unit: TempUnit::Celsius,
            network_unit: NetworkUnit::BitsPerSec,
            alerts: AlertConfig::default(),
            updated_at_ms: now,
        },
        NotchProfile {
            id: "custom".into(),
            name: "Custom".into(),
            description: "Default customizable profile using your active telemetry layout.".into(),
            preset_kind: ProfilePresetKind::Custom,
            is_builtin: true,
            position: NotchPosition::RightEdge,
            layout: NotchLayout {
                id: "default".into(),
                name: "Default Telemetry".into(),
                is_builtin: true,
                orientation: LayoutOrientation::Auto,
                alignment: LayoutAlignment::Center,
                widgets: vec![
                    make_widget("w-cpu", WidgetType::CpuUsage, WidgetSize::Md, WidgetDisplayStyle::Ring, true),
                    make_widget("w-ram", WidgetType::RamUsage, WidgetSize::Md, WidgetDisplayStyle::Ring, false),
                    make_widget("w-gpu", WidgetType::GpuUsage, WidgetSize::Md, WidgetDisplayStyle::Ring, true),
                    make_widget("w-net-down", WidgetType::NetDown, WidgetSize::Sm, WidgetDisplayStyle::Value, false),
                    make_widget("w-net-up", WidgetType::NetUp, WidgetSize::Sm, WidgetDisplayStyle::Value, false),
                ],
                updated_at_ms: now,
            },
            sensor_colors: colors,
            appearance: ap,
            polling_interval_ms: 1000,
            ui_refresh_ms: 1000,
            temp_unit: TempUnit::Celsius,
            network_unit: NetworkUnit::BytesPerSec,
            alerts: AlertConfig::default(),
            updated_at_ms: now,
        },
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn export_and_import_roundtrip_and_forces_non_builtin() {
        let gaming = builtin_profiles().into_iter().find(|p| p.id == "gaming").unwrap();
        let json = export_profile_json(&gaming).expect("export");
        let imported = import_profile_json(&json).expect("import");
        assert_eq!(imported.id, "gaming");
        assert_eq!(imported.name, "Gaming");
        assert!(!imported.is_builtin);
    }

    #[test]
    fn import_rejects_oversized_bad_schema_and_malformed_json() {
        assert!(import_profile_json("not json").is_err());
        let huge = " ".repeat(MAX_PROFILE_JSON_BYTES + 10);
        assert!(import_profile_json(&huge).is_err());

        let gaming = builtin_profiles().remove(0);
        let mut bad_bundle = ProfileExportBundle {
            schema_version: 99,
            exported_at_ms: 0,
            profile: gaming,
        };
        let bad_ver = serde_json::to_string(&bad_bundle).unwrap();
        assert!(import_profile_json(&bad_ver).is_err());

        bad_bundle.schema_version = 1;
        bad_bundle.profile.sensor_colors.cpu = "invalid".into();
        let bad_color = serde_json::to_string(&bad_bundle).unwrap();
        assert!(import_profile_json(&bad_color).is_err());
    }
}
