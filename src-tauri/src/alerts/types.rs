// ===== DEPENDENCIES / IMPORTS =====
use serde::{Deserialize, Serialize};

// ===== TYPES / ENUMS / INTERFACES =====
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AlertMetric {
    CpuTemp,
    GpuTemp,
    RamUsage,
    GpuUsage,
    DiskLowSpace,
    NetSpeed,
}

impl AlertMetric {
    pub fn unit(self) -> &'static str {
        match self {
            AlertMetric::CpuTemp | AlertMetric::GpuTemp => "°C",
            AlertMetric::RamUsage | AlertMetric::GpuUsage | AlertMetric::DiskLowSpace => "%",
            AlertMetric::NetSpeed => "MB/s",
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            AlertMetric::CpuTemp => "CPU Temperature",
            AlertMetric::GpuTemp => "GPU Temperature",
            AlertMetric::RamUsage => "RAM Usage",
            AlertMetric::GpuUsage => "GPU Utilization",
            AlertMetric::DiskLowSpace => "Disk Free Space",
            AlertMetric::NetSpeed => "Network Throughput",
        }
    }

    pub fn is_lower_worse(self) -> bool {
        matches!(self, AlertMetric::DiskLowSpace)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AlertSeverity {
    Warning,
    Critical,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct AlertRule {
    pub id: String,
    pub metric: AlertMetric,
    #[serde(default = "default_true")]
    pub enabled: bool,
    pub warning_threshold: f64,
    pub critical_threshold: f64,
    #[serde(default = "default_true")]
    pub sound_enabled: bool,
    #[serde(default = "default_true")]
    pub windows_notification: bool,
    #[serde(default = "default_true")]
    pub temp_expand_notch: bool,
    #[serde(default = "default_duration_secs")]
    pub duration_secs: u32,
    #[serde(default = "default_cooldown_secs")]
    pub cooldown_secs: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct AlertConfig {
    #[serde(default = "default_true")]
    pub global_enabled: bool,
    #[serde(default = "default_rules")]
    pub rules: Vec<AlertRule>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct AlertEvent {
    pub id: String,
    pub rule_id: String,
    pub metric: AlertMetric,
    pub severity: AlertSeverity,
    pub current_value: f64,
    pub threshold: f64,
    pub unit: String,
    pub title: String,
    pub message: String,
    pub temp_expand_notch: bool,
    pub duration_secs: u32,
    pub triggered_at_ms: i64,
}

// ===== CONFIGURATION =====
fn default_true() -> bool {
    true
}
fn default_duration_secs() -> u32 {
    6
}
fn default_cooldown_secs() -> u32 {
    60
}

pub fn default_rules() -> Vec<AlertRule> {
    vec![
        AlertRule {
            id: "rule-cpu-temp".into(),
            metric: AlertMetric::CpuTemp,
            enabled: true,
            warning_threshold: 80.0,
            critical_threshold: 92.0,
            sound_enabled: true,
            windows_notification: true,
            temp_expand_notch: true,
            duration_secs: 6,
            cooldown_secs: 60,
        },
        AlertRule {
            id: "rule-gpu-temp".into(),
            metric: AlertMetric::GpuTemp,
            enabled: true,
            warning_threshold: 78.0,
            critical_threshold: 88.0,
            sound_enabled: true,
            windows_notification: true,
            temp_expand_notch: true,
            duration_secs: 6,
            cooldown_secs: 60,
        },
        AlertRule {
            id: "rule-ram-usage".into(),
            metric: AlertMetric::RamUsage,
            enabled: true,
            warning_threshold: 85.0,
            critical_threshold: 95.0,
            sound_enabled: false,
            windows_notification: true,
            temp_expand_notch: true,
            duration_secs: 6,
            cooldown_secs: 90,
        },
        AlertRule {
            id: "rule-gpu-usage".into(),
            metric: AlertMetric::GpuUsage,
            enabled: false,
            warning_threshold: 90.0,
            critical_threshold: 98.0,
            sound_enabled: false,
            windows_notification: false,
            temp_expand_notch: false,
            duration_secs: 5,
            cooldown_secs: 120,
        },
        AlertRule {
            id: "rule-disk-low".into(),
            metric: AlertMetric::DiskLowSpace,
            enabled: true,
            warning_threshold: 15.0,
            critical_threshold: 5.0,
            sound_enabled: false,
            windows_notification: true,
            temp_expand_notch: true,
            duration_secs: 8,
            cooldown_secs: 300,
        },
        AlertRule {
            id: "rule-net-speed".into(),
            metric: AlertMetric::NetSpeed,
            enabled: false,
            warning_threshold: 50.0,
            critical_threshold: 100.0,
            sound_enabled: false,
            windows_notification: false,
            temp_expand_notch: false,
            duration_secs: 5,
            cooldown_secs: 60,
        },
    ]
}

impl Default for AlertConfig {
    fn default() -> Self {
        Self {
            global_enabled: true,
            rules: default_rules(),
        }
    }
}

impl AlertConfig {
    pub fn validate_and_clamp(&mut self) {
        if self.rules.len() > 24 {
            self.rules.truncate(24);
        }
        for rule in &mut self.rules {
            rule.duration_secs = rule.duration_secs.clamp(2, 30);
            rule.cooldown_secs = rule.cooldown_secs.clamp(5, 3600);
            if !rule.warning_threshold.is_finite() {
                rule.warning_threshold = 80.0;
            }
            if !rule.critical_threshold.is_finite() {
                rule.critical_threshold = 90.0;
            }
            rule.warning_threshold = rule.warning_threshold.clamp(0.0, 10_000.0);
            rule.critical_threshold = rule.critical_threshold.clamp(0.0, 10_000.0);

            if rule.metric.is_lower_worse() {
                if rule.critical_threshold > rule.warning_threshold {
                    rule.critical_threshold = rule.warning_threshold;
                }
            } else if rule.critical_threshold < rule.warning_threshold {
                rule.critical_threshold = rule.warning_threshold;
            }
        }
    }
}
