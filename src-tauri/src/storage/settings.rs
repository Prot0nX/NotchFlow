// ===== DEPENDENCIES / IMPORTS =====
use crate::alerts::types::AlertConfig;
use crate::window::positions::{EdgeOffset, NotchPosition};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

// ===== TYPES / ENUMS / INTERFACES =====
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum FullscreenBehavior {
    AlwaysShow,
    #[default]
    AutoHide,
    Hide,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum ThemeMode {
    #[default]
    Dark,
    Light,
    System,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum StudioSkin {
    #[default]
    Syntrix,
    Carbon,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum Language {
    #[default]
    En,
    Fa,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum TempUnit {
    #[default]
    Celsius,
    Fahrenheit,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum NetworkUnit {
    #[default]
    BytesPerSec,
    BitsPerSec,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum PingMode {
    #[default]
    Auto,
    Icmp,
    HttpProxy,
    Tcp,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct SensorColors {
    pub cpu: String,
    pub ram: String,
    pub gpu: String,
    pub network: String,
    pub temperature: String,
    pub disk: String,
}

impl Default for SensorColors {
    fn default() -> Self {
        Self {
            cpu: "#38BDF8".into(),
            ram: "#A78BFA".into(),
            gpu: "#34D399".into(),
            network: "#FBBF24".into(),
            temperature: "#FB7185".into(),
            disk: "#60A5FA".into(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct CompactWidgets {
    pub cpu: bool,
    pub ram: bool,
    pub gpu: bool,
    pub network: bool,
    pub disk: bool,
    pub show_temp_labels: bool,
    pub show_icons: bool,
}

impl Default for CompactWidgets {
    fn default() -> Self {
        Self {
            cpu: true,
            ram: true,
            gpu: true,
            network: true,
            disk: false,
            show_temp_labels: true,
            show_icons: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct AppearanceStyle {
    #[serde(default)]
    pub custom_bg_color: Option<String>,
    #[serde(default = "default_accent_color")]
    pub accent_color: String,
    #[serde(default = "default_blur_intensity")]
    pub blur_intensity: u32,
    #[serde(default = "default_border_radius")]
    pub border_radius: u32,
    #[serde(default = "default_shadow_intensity")]
    pub shadow_intensity: f64,
    #[serde(default = "default_padding")]
    pub padding: u32,
    #[serde(default = "default_spacing")]
    pub spacing: u32,
    #[serde(default = "default_font_size")]
    pub font_size: u32,
    #[serde(default = "default_icon_size")]
    pub icon_size: u32,
    #[serde(default = "default_animation_duration_ms")]
    pub animation_duration_ms: u32,
    #[serde(default)]
    pub notch_width_override: Option<u32>,
    #[serde(default)]
    pub notch_height_override: Option<u32>,
}

fn default_accent_color() -> String {
    "#38BDF8".into()
}
fn default_blur_intensity() -> u32 {
    16
}
fn default_border_radius() -> u32 {
    20
}
fn default_shadow_intensity() -> f64 {
    0.55
}
fn default_padding() -> u32 {
    8
}
fn default_spacing() -> u32 {
    10
}
fn default_font_size() -> u32 {
    11
}
fn default_icon_size() -> u32 {
    10
}
fn default_animation_duration_ms() -> u32 {
    240
}
fn default_active_layout_id() -> String {
    "default".into()
}
fn default_ping_target() -> String {
    "1.1.1.1:443".into()
}
fn default_true() -> bool {
    true
}
fn default_history_retention_hours() -> u32 {
    24
}
fn default_active_profile_id() -> String {
    "custom".into()
}
fn default_ram_auto_clean_threshold_pct() -> u8 {
    85
}
fn default_ram_auto_clean_cooldown_secs() -> u64 {
    120
}

impl Default for AppearanceStyle {
    fn default() -> Self {
        Self {
            custom_bg_color: None,
            accent_color: default_accent_color(),
            blur_intensity: default_blur_intensity(),
            border_radius: default_border_radius(),
            shadow_intensity: default_shadow_intensity(),
            padding: default_padding(),
            spacing: default_spacing(),
            font_size: default_font_size(),
            icon_size: default_icon_size(),
            animation_duration_ms: default_animation_duration_ms(),
            notch_width_override: None,
            notch_height_override: None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum AnalyticsWidgetWidth {
    Third,
    #[default]
    Half,
    TwoThirds,
    Full,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum AnalyticsWidgetHeight {
    Compact,
    #[default]
    Standard,
    Tall,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct AnalyticsWidgetPref {
    pub id: String,
    #[serde(default = "default_true")]
    pub visible: bool,
    #[serde(default)]
    pub width: Option<AnalyticsWidgetWidth>,
    #[serde(default)]
    pub height: Option<AnalyticsWidgetHeight>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct AnalyticsDashboardLayout {
    #[serde(default = "default_analytics_overview_widgets")]
    pub overview: Vec<AnalyticsWidgetPref>,
    #[serde(default = "default_analytics_chart_widgets")]
    pub charts: Vec<AnalyticsWidgetPref>,
    #[serde(default = "default_analytics_sensor_widgets")]
    pub sensors: Vec<AnalyticsWidgetPref>,
}

fn pref(id: &str, width: AnalyticsWidgetWidth, height: AnalyticsWidgetHeight) -> AnalyticsWidgetPref {
    AnalyticsWidgetPref {
        id: id.into(),
        visible: true,
        width: Some(width),
        height: Some(height),
    }
}

fn default_analytics_overview_widgets() -> Vec<AnalyticsWidgetPref> {
    vec![
        pref("capacity", AnalyticsWidgetWidth::Third, AnalyticsWidgetHeight::Tall),
        pref("topology", AnalyticsWidgetWidth::Third, AnalyticsWidgetHeight::Standard),
        pref("live_sensors", AnalyticsWidgetWidth::Third, AnalyticsWidgetHeight::Standard),
        pref("telemetry_chart", AnalyticsWidgetWidth::Third, AnalyticsWidgetHeight::Standard),
        pref("status_alerts", AnalyticsWidgetWidth::Third, AnalyticsWidgetHeight::Standard),
        pref("cpu_cores", AnalyticsWidgetWidth::Half, AnalyticsWidgetHeight::Standard),
        pref("storage_memory", AnalyticsWidgetWidth::Half, AnalyticsWidgetHeight::Standard),
    ]
}

fn default_analytics_chart_widgets() -> Vec<AnalyticsWidgetPref> {
    ["combined", "cpu", "ram", "gpu", "thermal", "network"]
        .into_iter()
        .map(|id| pref(id, AnalyticsWidgetWidth::Third, AnalyticsWidgetHeight::Standard))
        .collect()
}

fn default_analytics_sensor_widgets() -> Vec<AnalyticsWidgetPref> {
    vec![
        pref("hardware_specs", AnalyticsWidgetWidth::Full, AnalyticsWidgetHeight::Compact),
        pref("sensor_matrix", AnalyticsWidgetWidth::TwoThirds, AnalyticsWidgetHeight::Standard),
        pref("alerts_log", AnalyticsWidgetWidth::Third, AnalyticsWidgetHeight::Standard),
        pref("drives_network", AnalyticsWidgetWidth::Full, AnalyticsWidgetHeight::Standard),
    ]
}

impl Default for AnalyticsDashboardLayout {
    fn default() -> Self {
        Self {
            overview: default_analytics_overview_widgets(),
            charts: default_analytics_chart_widgets(),
            sensors: default_analytics_sensor_widgets(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct AppSettings {
    pub theme: ThemeMode,
    #[serde(default)]
    pub studio_theme: ThemeMode,
    #[serde(default)]
    pub studio_skin: StudioSkin,
    pub language: Language,
    pub position: NotchPosition,
    pub monitor_name: Option<String>,
    pub scale: f64,
    pub opacity: f64,
    pub lock_position: bool,
    pub always_on_top: bool,
    pub expand_on_hover: bool,
    pub expand_on_click: bool,
    pub keep_expanded: bool,
    pub hide_on_fullscreen: bool,
    #[serde(default)]
    pub fullscreen_behavior: Option<FullscreenBehavior>,
    #[serde(default)]
    pub auto_hide: bool,
    pub click_through_mode: bool,
    pub start_with_windows: bool,
    pub demo_mode: bool,
    pub polling_interval_ms: u64,
    pub ui_refresh_ms: u64,
    pub temp_unit: TempUnit,
    pub network_unit: NetworkUnit,
    pub selected_gpu_index: usize,
    pub selected_network_interface: Option<String>,
    pub selected_drive_mount: Option<String>,
    pub lhm_enabled: bool,
    pub lhm_url: String,
    #[serde(default = "default_active_layout_id")]
    pub active_layout_id: String,
    #[serde(default = "default_active_profile_id")]
    pub active_profile_id: String,
    #[serde(default)]
    pub alerts: AlertConfig,
    #[serde(default)]
    pub ping_enabled: bool,
    #[serde(default = "default_ping_target")]
    pub ping_target: String,
    #[serde(default)]
    pub ping_mode: PingMode,
    #[serde(default = "default_true")]
    pub history_enabled: bool,
    #[serde(default = "default_history_retention_hours")]
    pub history_retention_hours: u32,
    #[serde(default)]
    pub ram_auto_clean_enabled: bool,
    #[serde(default = "default_ram_auto_clean_threshold_pct")]
    pub ram_auto_clean_threshold_pct: u8,
    #[serde(default = "default_ram_auto_clean_cooldown_secs")]
    pub ram_auto_clean_cooldown_secs: u64,
    #[serde(default)]
    pub persist_network_blocks: bool,
    #[serde(default)]
    pub appearance: AppearanceStyle,
    #[serde(default)]
    pub analytics_layout: AnalyticsDashboardLayout,
    pub sensor_colors: SensorColors,
    pub compact_widgets: CompactWidgets,
    pub position_offsets: BTreeMap<String, EdgeOffset>,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            theme: ThemeMode::Dark,
            studio_theme: ThemeMode::Dark,
            studio_skin: StudioSkin::Syntrix,
            language: Language::En,
            position: NotchPosition::RightEdge,
            monitor_name: None,
            scale: 1.0,
            opacity: 0.94,
            lock_position: false,
            always_on_top: true,
            expand_on_hover: true,
            expand_on_click: true,
            keep_expanded: false,
            hide_on_fullscreen: true,
            fullscreen_behavior: Some(FullscreenBehavior::AutoHide),
            auto_hide: false,
            click_through_mode: false,
            start_with_windows: false,
            demo_mode: false,
            polling_interval_ms: 1000,
            ui_refresh_ms: 1000,
            temp_unit: TempUnit::Celsius,
            network_unit: NetworkUnit::BytesPerSec,
            selected_gpu_index: 0,
            selected_network_interface: None,
            selected_drive_mount: None,
            lhm_enabled: false,
            lhm_url: "http://127.0.0.1:8085/data.json".into(),
            active_layout_id: default_active_layout_id(),
            active_profile_id: default_active_profile_id(),
            alerts: AlertConfig::default(),
            ping_enabled: false,
            ping_target: default_ping_target(),
            ping_mode: PingMode::Auto,
            history_enabled: true,
            history_retention_hours: default_history_retention_hours(),
            ram_auto_clean_enabled: false,
            ram_auto_clean_threshold_pct: default_ram_auto_clean_threshold_pct(),
            ram_auto_clean_cooldown_secs: default_ram_auto_clean_cooldown_secs(),
            persist_network_blocks: false,
            appearance: AppearanceStyle::default(),
            analytics_layout: AnalyticsDashboardLayout::default(),
            sensor_colors: SensorColors::default(),
            compact_widgets: CompactWidgets::default(),
            position_offsets: BTreeMap::new(),
        }
    }
}

// ===== HELPERS =====
pub fn is_valid_hex_color(value: &str) -> bool {
    let bytes = value.as_bytes();
    bytes.len() == 7
        && bytes[0] == b'#'
        && bytes[1..].iter().all(|b| b.is_ascii_hexdigit())
}

pub fn validate_ping_target(target: &str) -> Result<String, String> {
    let trimmed = target.trim();
    if trimmed.is_empty() || trimmed.len() > 255 {
        return Err("Ping target must be in host:port format".into());
    }
    if trimmed
        .bytes()
        .any(|b| b.is_ascii_whitespace() || b.is_ascii_control())
    {
        return Err("Ping target must not contain spaces or control characters".into());
    }
    let Some((host, port_str)) = trimmed.rsplit_once(':') else {
        return Err("Ping target must include a port (e.g. 1.1.1.1:443)".into());
    };
    if host.is_empty() {
        return Err("Ping host cannot be empty".into());
    }
    let port: u16 = port_str
        .parse()
        .map_err(|_| "Ping port must be a valid number between 1 and 65535".to_string())?;
    if port == 0 {
        return Err("Ping port must be between 1 and 65535".into());
    }
    Ok(trimmed.to_string())
}

/// Strict SSRF guard: only allow plain HTTP pointing to 127.0.0.1 or localhost.
pub fn validate_lhm_url(url: &str) -> Result<String, String> {
    let trimmed = url.trim();
    let Some(rest) = trimmed.strip_prefix("http://") else {
        return Err("LHM URL must use http:// protocol on localhost only".into());
    };
    let host_port = rest.split('/').next().unwrap_or("");
    let host = if let Some(after_bracket) = host_port.strip_prefix('[') {
        after_bracket.split(']').next().unwrap_or("")
    } else {
        host_port.split(':').next().unwrap_or("")
    };
    let host_lower = host.to_ascii_lowercase();
    if host_lower != "127.0.0.1" && host_lower != "localhost" && host_lower != "::1" {
        return Err(format!(
            "Blocked non-loopback host '{host}' for LibreHardwareMonitor bridge"
        ));
    }
    if host_port.contains('@') || trimmed.contains('\r') || trimmed.contains('\n') {
        return Err("Invalid characters in LHM URL".into());
    }
    Ok(trimmed.to_string())
}

pub fn position_offset_key(monitor_name: Option<&str>, pos: NotchPosition) -> String {
    let mon = monitor_name.unwrap_or("primary");
    format!("{mon}::{}", pos.as_key())
}

impl AppSettings {
    pub fn validate_and_clamp(&mut self) -> Result<(), String> {
        self.scale = self.scale.clamp(0.7, 1.6);
        self.opacity = self.opacity.clamp(0.4, 1.0);
        self.polling_interval_ms = self.polling_interval_ms.clamp(250, 10_000);
        self.ui_refresh_ms = self.ui_refresh_ms.clamp(250, 5_000);
        self.history_retention_hours = self.history_retention_hours.clamp(1, 168);
        self.ram_auto_clean_threshold_pct = self.ram_auto_clean_threshold_pct.clamp(60, 95);
        self.ram_auto_clean_cooldown_secs = self.ram_auto_clean_cooldown_secs.clamp(30, 3600);

        let defaults = SensorColors::default();
        if !is_valid_hex_color(&self.sensor_colors.cpu) {
            self.sensor_colors.cpu = defaults.cpu;
        }
        if !is_valid_hex_color(&self.sensor_colors.ram) {
            self.sensor_colors.ram = defaults.ram;
        }
        if !is_valid_hex_color(&self.sensor_colors.gpu) {
            self.sensor_colors.gpu = defaults.gpu;
        }
        if !is_valid_hex_color(&self.sensor_colors.network) {
            self.sensor_colors.network = defaults.network;
        }
        if !is_valid_hex_color(&self.sensor_colors.temperature) {
            self.sensor_colors.temperature = defaults.temperature;
        }
        if !is_valid_hex_color(&self.sensor_colors.disk) {
            self.sensor_colors.disk = defaults.disk;
        }

        if self.lhm_enabled {
            self.lhm_url = validate_lhm_url(&self.lhm_url)?;
        } else if validate_lhm_url(&self.lhm_url).is_err() {
            self.lhm_url = "http://127.0.0.1:8085/data.json".into();
        }

        if self.active_layout_id.trim().is_empty() {
            self.active_layout_id = default_active_layout_id();
        }
        if self.active_profile_id.trim().is_empty() {
            self.active_profile_id = default_active_profile_id();
        }
        self.alerts.validate_and_clamp();

        if self.ping_enabled {
            self.ping_target = validate_ping_target(&self.ping_target)?;
        } else if validate_ping_target(&self.ping_target).is_err() {
            self.ping_target = default_ping_target();
        }

        let ap = &mut self.appearance;
        if let Some(ref bg) = ap.custom_bg_color {
            if !is_valid_hex_color(bg) {
                ap.custom_bg_color = None;
            }
        }
        if !is_valid_hex_color(&ap.accent_color) {
            ap.accent_color = default_accent_color();
        }
        ap.blur_intensity = ap.blur_intensity.clamp(0, 32);
        ap.border_radius = ap.border_radius.clamp(8, 32);
        ap.shadow_intensity = ap.shadow_intensity.clamp(0.0, 1.0);
        ap.padding = ap.padding.clamp(4, 20);
        ap.spacing = ap.spacing.clamp(4, 20);
        ap.font_size = ap.font_size.clamp(9, 16);
        ap.icon_size = ap.icon_size.clamp(8, 18);
        ap.animation_duration_ms = ap.animation_duration_ms.clamp(0, 600);
        ap.notch_width_override = ap.notch_width_override.map(|w| w.clamp(60, 480));
        ap.notch_height_override = ap.notch_height_override.map(|h| h.clamp(40, 600));

        let resolved_fullscreen = self.resolved_fullscreen_behavior();
        self.fullscreen_behavior = Some(resolved_fullscreen);
        self.hide_on_fullscreen = resolved_fullscreen != FullscreenBehavior::AlwaysShow;

        for offset in self.position_offsets.values_mut() {
            offset.edge_ratio = match offset.edge_ratio {
                Some(r) if r.is_finite() => Some(r.clamp(0.0, 1.0)),
                _ => None,
            };
        }
        Ok(())
    }

    pub fn resolved_fullscreen_behavior(&self) -> FullscreenBehavior {
        self.fullscreen_behavior.unwrap_or(if self.hide_on_fullscreen {
            FullscreenBehavior::Hide
        } else {
            FullscreenBehavior::AlwaysShow
        })
    }

    pub fn current_offset(&self) -> EdgeOffset {
        let key = position_offset_key(self.monitor_name.as_deref(), self.position);
        self.position_offsets.get(&key).cloned().unwrap_or_default()
    }

    pub fn set_current_offset(&mut self, offset: EdgeOffset) {
        let key = position_offset_key(self.monitor_name.as_deref(), self.position);
        self.position_offsets.insert(key, offset);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lhm_url_blocks_ssrf_hosts() {
        assert!(validate_lhm_url("http://127.0.0.1:8085/data.json").is_ok());
        assert!(validate_lhm_url("http://localhost:8085/data.json").is_ok());
        assert!(validate_lhm_url("http://[::1]:8085/data.json").is_ok());
        assert!(validate_lhm_url("http://169.254.169.254/latest/meta-data").is_err());
        assert!(validate_lhm_url("https://example.com/data.json").is_err());
        assert!(validate_lhm_url("http://127.0.0.1@evil.com/data.json").is_err());
        assert!(validate_lhm_url("file:///etc/passwd").is_err());
    }

    #[test]
    fn settings_clamp_out_of_range_values_and_bad_colors() {
        let mut s = AppSettings {
            scale: 5.0,
            opacity: 0.05,
            polling_interval_ms: 10,
            ..Default::default()
        };
        s.sensor_colors.cpu = "not-a-color".into();
        assert!(s.validate_and_clamp().is_ok());
        assert_eq!(s.scale, 1.6);
        assert_eq!(s.opacity, 0.4);
        assert_eq!(s.polling_interval_ms, 250);
        assert_eq!(s.sensor_colors.cpu, "#38BDF8");
    }

    #[test]
    fn ping_target_validation_and_v1_settings_compat() {
        assert!(validate_ping_target("1.1.1.1:443").is_ok());
        assert!(validate_ping_target("dns.google:443").is_ok());
        assert!(validate_ping_target("1.1.1.1").is_err());
        assert!(validate_ping_target("1.1.1.1:0").is_err());
        assert!(validate_ping_target("bad host:443").is_err());

        // Simulate deserializing a v1 settings JSON missing Milestone 5 fields.
        let mut val = serde_json::to_value(AppSettings::default()).unwrap();
        let obj = val.as_object_mut().unwrap();
        obj.remove("active_layout_id");
        obj.remove("studio_theme");
        obj.remove("studio_skin");
        obj.remove("auto_hide");
        obj.remove("ping_enabled");
        obj.remove("ping_target");
        obj.remove("appearance");
        let parsed: AppSettings = serde_json::from_value(val).expect("backward compat");
        assert_eq!(parsed.studio_theme, ThemeMode::Dark);
        assert_eq!(parsed.studio_skin, StudioSkin::Syntrix);
        assert!(!parsed.auto_hide);
        assert_eq!(parsed.active_layout_id, "default");
        assert!(!parsed.ping_enabled);
        assert_eq!(parsed.ping_target, "1.1.1.1:443");
        assert_eq!(parsed.appearance.border_radius, 20);
        assert!(parsed.history_enabled);
        assert_eq!(parsed.history_retention_hours, 24);
    }

    #[test]
    fn history_retention_hours_clamps_to_safe_bounds() {
        let mut s = AppSettings {
            history_retention_hours: 0,
            ..Default::default()
        };
        assert!(s.validate_and_clamp().is_ok());
        assert_eq!(s.history_retention_hours, 1);

        s.history_retention_hours = 999;
        assert!(s.validate_and_clamp().is_ok());
        assert_eq!(s.history_retention_hours, 168);
    }

    #[test]
    fn analytics_layout_defaults_and_round_trip() {
        // Legacy v1 JSON without analytics_layout deserializes with all defaults visible.
        let mut val = serde_json::to_value(AppSettings::default()).unwrap();
        val.as_object_mut().unwrap().remove("analytics_layout");
        let parsed: AppSettings = serde_json::from_value(val).expect("analytics_layout default");
        assert_eq!(parsed.analytics_layout.overview.len(), 7);
        assert_eq!(parsed.analytics_layout.charts.len(), 6);
        assert_eq!(parsed.analytics_layout.sensors.len(), 4);
        assert_eq!(parsed.analytics_layout.sensors[2].id, "alerts_log");
        assert_eq!(parsed.analytics_layout.sensors[3].id, "drives_network");
        assert!(parsed.analytics_layout.overview.iter().all(|w| w.visible));
        assert!(parsed.analytics_layout.charts.iter().all(|w| w.visible));
        assert!(parsed.analytics_layout.sensors.iter().all(|w| w.visible));

        // Legacy widget entries without width/height remain valid.
        let legacy_entry: AnalyticsWidgetPref =
            serde_json::from_str(r#"{"id":"cpu","visible":true}"#).expect("legacy widget pref");
        assert_eq!(legacy_entry.width, None);
        assert_eq!(legacy_entry.height, None);

        // Custom reordered + resized + hidden widget layout round-trips cleanly.
        let mut custom = AppSettings::default();
        custom.analytics_layout.overview.swap(0, 2);
        custom.analytics_layout.charts[1].visible = false;
        custom.analytics_layout.charts[1].width = Some(AnalyticsWidgetWidth::TwoThirds);
        custom.analytics_layout.charts[1].height = Some(AnalyticsWidgetHeight::Tall);
        let json = serde_json::to_string(&custom).unwrap();
        let restored: AppSettings = serde_json::from_str(&json).unwrap();
        assert_eq!(restored.analytics_layout.overview[0].id, "live_sensors");
        assert_eq!(restored.analytics_layout.overview[2].id, "capacity");
        assert!(!restored.analytics_layout.charts[1].visible);
        assert_eq!(
            restored.analytics_layout.charts[1].width,
            Some(AnalyticsWidgetWidth::TwoThirds)
        );
        assert_eq!(
            restored.analytics_layout.charts[1].height,
            Some(AnalyticsWidgetHeight::Tall)
        );
    }

    #[test]
    fn ram_auto_clean_defaults_compat_and_clamping() {
        let mut val = serde_json::to_value(AppSettings::default()).unwrap();
        let obj = val.as_object_mut().unwrap();
        obj.remove("ram_auto_clean_enabled");
        obj.remove("ram_auto_clean_threshold_pct");
        obj.remove("ram_auto_clean_cooldown_secs");
        let parsed: AppSettings = serde_json::from_value(val).expect("ram auto clean compat");
        assert!(!parsed.ram_auto_clean_enabled);
        assert_eq!(parsed.ram_auto_clean_threshold_pct, 85);
        assert_eq!(parsed.ram_auto_clean_cooldown_secs, 120);

        let mut s = AppSettings {
            ram_auto_clean_threshold_pct: 10,
            ram_auto_clean_cooldown_secs: 5,
            ..Default::default()
        };
        assert!(s.validate_and_clamp().is_ok());
        assert_eq!(s.ram_auto_clean_threshold_pct, 60);
        assert_eq!(s.ram_auto_clean_cooldown_secs, 30);

        s.ram_auto_clean_threshold_pct = 100;
        s.ram_auto_clean_cooldown_secs = 9999;
        assert!(s.validate_and_clamp().is_ok());
        assert_eq!(s.ram_auto_clean_threshold_pct, 95);
        assert_eq!(s.ram_auto_clean_cooldown_secs, 3600);
    }

    #[test]
    fn edge_ratio_defaults_compat_and_clamping() {
        let mut s = AppSettings::default();
        s.position_offsets.insert(
            "primary::right_edge".into(),
            EdgeOffset {
                offset_x: 0,
                offset_y: 0,
                custom_x: None,
                custom_y: None,
                edge_ratio: Some(-0.5),
            },
        );
        s.position_offsets.insert(
            "primary::top_center".into(),
            EdgeOffset {
                offset_x: 0,
                offset_y: 0,
                custom_x: None,
                custom_y: None,
                edge_ratio: Some(1.8),
            },
        );
        s.position_offsets.insert(
            "primary::left_edge".into(),
            EdgeOffset {
                offset_x: 0,
                offset_y: 0,
                custom_x: None,
                custom_y: None,
                edge_ratio: Some(f64::NAN),
            },
        );
        assert!(s.validate_and_clamp().is_ok());
        assert_eq!(s.position_offsets["primary::right_edge"].edge_ratio, Some(0.0));
        assert_eq!(s.position_offsets["primary::top_center"].edge_ratio, Some(1.0));
        assert_eq!(s.position_offsets["primary::left_edge"].edge_ratio, None);

        let legacy: EdgeOffset =
            serde_json::from_str(r#"{"offset_x":0,"offset_y":0,"custom_x":null,"custom_y":null}"#)
                .expect("legacy EdgeOffset compat");
        assert_eq!(legacy.edge_ratio, None);
    }

    #[test]
    fn fullscreen_behavior_defaults_and_legacy_migration() {
        assert_eq!(
            AppSettings::default().resolved_fullscreen_behavior(),
            FullscreenBehavior::AutoHide
        );

        let mut legacy_hide = serde_json::to_value(AppSettings::default()).unwrap();
        let obj_hide = legacy_hide.as_object_mut().unwrap();
        obj_hide.remove("fullscreen_behavior");
        obj_hide.insert("hide_on_fullscreen".into(), serde_json::Value::Bool(true));
        let mut parsed_hide: AppSettings = serde_json::from_value(legacy_hide).unwrap();
        assert_eq!(parsed_hide.resolved_fullscreen_behavior(), FullscreenBehavior::Hide);
        parsed_hide.validate_and_clamp().unwrap();
        assert_eq!(parsed_hide.fullscreen_behavior, Some(FullscreenBehavior::Hide));
        assert!(parsed_hide.hide_on_fullscreen);

        let mut legacy_show = serde_json::to_value(AppSettings::default()).unwrap();
        let obj_show = legacy_show.as_object_mut().unwrap();
        obj_show.remove("fullscreen_behavior");
        obj_show.insert("hide_on_fullscreen".into(), serde_json::Value::Bool(false));
        let mut parsed_show: AppSettings = serde_json::from_value(legacy_show).unwrap();
        assert_eq!(
            parsed_show.resolved_fullscreen_behavior(),
            FullscreenBehavior::AlwaysShow
        );
        parsed_show.validate_and_clamp().unwrap();
        assert_eq!(parsed_show.fullscreen_behavior, Some(FullscreenBehavior::AlwaysShow));
        assert!(!parsed_show.hide_on_fullscreen);
    }

    #[test]
    fn persist_network_blocks_defaults_false_and_roundtrips() {
        assert!(!AppSettings::default().persist_network_blocks);

        let mut legacy = serde_json::to_value(AppSettings::default()).unwrap();
        legacy.as_object_mut().unwrap().remove("persist_network_blocks");
        let parsed: AppSettings = serde_json::from_value(legacy).unwrap();
        assert!(!parsed.persist_network_blocks);

        let updated = AppSettings {
            persist_network_blocks: true,
            ..Default::default()
        };
        let json = serde_json::to_string(&updated).unwrap();
        let reloaded: AppSettings = serde_json::from_str(&json).unwrap();
        assert!(reloaded.persist_network_blocks);
    }
}
