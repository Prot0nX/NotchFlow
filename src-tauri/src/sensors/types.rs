// ===== DEPENDENCIES / IMPORTS =====
use chrono::Utc;
use serde::{Deserialize, Serialize};

// ===== TYPES / ENUMS / INTERFACES =====
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SensorAvailability {
    Available,
    Unsupported,
    Unavailable,
    PermissionDenied,
    TemporarilyFailed,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SensorSource {
    Sysinfo,
    Win32Api,
    Pdh,
    Dxgi,
    Nvml,
    Wmi,
    LibreHardwareMonitor,
    Demo,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SensorReading<T> {
    pub value: Option<T>,
    pub unit: String,
    pub availability: SensorAvailability,
    pub source: SensorSource,
    pub updated_at_ms: i64,
    pub error: Option<String>,
}

impl<T> SensorReading<T> {
    pub fn ok(value: T, unit: impl Into<String>, source: SensorSource) -> Self {
        Self {
            value: Some(value),
            unit: unit.into(),
            availability: SensorAvailability::Available,
            source,
            updated_at_ms: Utc::now().timestamp_millis(),
            error: None,
        }
    }

    pub fn missing(
        unit: impl Into<String>,
        availability: SensorAvailability,
        source: SensorSource,
        error: Option<String>,
    ) -> Self {
        Self {
            value: None,
            unit: unit.into(),
            availability,
            source,
            updated_at_ms: Utc::now().timestamp_millis(),
            error,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CpuMetrics {
    pub model: String,
    pub physical_cores: usize,
    pub logical_threads: usize,
    pub total_usage: SensorReading<f64>,
    pub per_core_usage: Vec<f64>,
    pub temperature_c: SensorReading<f64>,
    pub package_temperature_c: SensorReading<f64>,
    pub clock_mhz: SensorReading<f64>,
    pub base_clock_mhz: SensorReading<f64>,
    pub max_clock_mhz: SensorReading<f64>,
    pub power_watts: SensorReading<f64>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MemoryPressure {
    Low,
    Medium,
    High,
    Critical,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RamMetrics {
    pub total_bytes: u64,
    pub used_bytes: u64,
    pub available_bytes: u64,
    pub utilization: SensorReading<f64>,
    pub pressure: MemoryPressure,
    pub temperature_c: SensorReading<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GpuMetrics {
    pub index: usize,
    pub name: String,
    pub vendor: String,
    pub utilization: SensorReading<f64>,
    pub temperature_c: SensorReading<f64>,
    pub memory_utilization: SensorReading<f64>,
    pub vram_used_bytes: SensorReading<u64>,
    pub vram_total_bytes: SensorReading<u64>,
    pub shared_memory_bytes: SensorReading<u64>,
    pub core_clock_mhz: SensorReading<f64>,
    pub memory_clock_mhz: SensorReading<f64>,
    pub power_watts: SensorReading<f64>,
    pub fan_speed_pct: SensorReading<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NetworkInterfaceMetrics {
    pub name: String,
    pub interface_type: String,
    pub connected: bool,
    pub download_bps: SensorReading<f64>,
    pub upload_bps: SensorReading<f64>,
    pub total_downloaded_bytes: u64,
    pub total_uploaded_bytes: u64,
    pub utilization_pct: SensorReading<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StorageDriveMetrics {
    pub mount_point: String,
    pub name: String,
    pub file_system: String,
    pub total_bytes: u64,
    pub used_bytes: u64,
    pub free_bytes: u64,
    pub usage_pct: SensorReading<f64>,
    pub read_bps: SensorReading<f64>,
    pub write_bps: SensorReading<f64>,
    pub activity_pct: SensorReading<f64>,
    pub temperature_c: SensorReading<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SystemInfoMetrics {
    pub os_version: String,
    pub uptime_seconds: u64,
    pub battery_pct: SensorReading<f64>,
    pub charging: SensorReading<bool>,
    pub power_mode: String,
    pub fan_speed_rpm: SensorReading<f64>,
    pub ping_ms: SensorReading<f64>,
    pub fps: SensorReading<f64>,
    pub battery_time_remaining_secs: SensorReading<u64>,
    pub battery_rate_watts: SensorReading<f64>,
    pub battery_remaining_wh: SensorReading<f64>,
    pub battery_max_wh: SensorReading<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HistoryPoint {
    pub timestamp_ms: i64,
    pub cpu_pct: Option<f64>,
    pub ram_pct: Option<f64>,
    pub gpu_pct: Option<f64>,
    pub cpu_temp_c: Option<f64>,
    pub gpu_temp_c: Option<f64>,
    pub net_down_bps: Option<f64>,
    pub net_up_bps: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HardwareSnapshot {
    pub timestamp_ms: i64,
    pub demo_mode: bool,
    pub lhm_connected: bool,
    pub cpu: CpuMetrics,
    pub ram: RamMetrics,
    pub gpus: Vec<GpuMetrics>,
    pub network_interfaces: Vec<NetworkInterfaceMetrics>,
    pub drives: Vec<StorageDriveMetrics>,
    pub system: SystemInfoMetrics,
    pub recent_history: Vec<HistoryPoint>,
}

// ===== HELPERS =====
pub fn classify_memory_pressure(utilization_pct: f64) -> MemoryPressure {
    if utilization_pct >= 92.0 {
        MemoryPressure::Critical
    } else if utilization_pct >= 80.0 {
        MemoryPressure::High
    } else if utilization_pct >= 60.0 {
        MemoryPressure::Medium
    } else {
        MemoryPressure::Low
    }
}

pub fn compute_rate_bps(delta_bytes: u64, elapsed_secs: f64) -> f64 {
    if elapsed_secs <= 0.001 {
        return 0.0;
    }
    (delta_bytes as f64) / elapsed_secs
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sensor_reading_distinguishes_available_and_missing_states() {
        let ok = SensorReading::ok(42.5, "%", SensorSource::Sysinfo);
        assert_eq!(ok.value, Some(42.5));
        assert_eq!(ok.availability, SensorAvailability::Available);
        assert!(ok.error.is_none());

        let missing = SensorReading::<f64>::missing(
            "°C",
            SensorAvailability::PermissionDenied,
            SensorSource::LibreHardwareMonitor,
            Some("No kernel sensor bridge".into()),
        );
        assert!(missing.value.is_none());
        assert_eq!(missing.availability, SensorAvailability::PermissionDenied);
        assert!(missing.error.is_some());
    }

    #[test]
    fn network_rate_and_memory_pressure_math() {
        assert_eq!(compute_rate_bps(1024 * 1024, 2.0), 524_288.0);
        assert_eq!(compute_rate_bps(1000, 0.0), 0.0);
        assert_eq!(classify_memory_pressure(40.0), MemoryPressure::Low);
        assert_eq!(classify_memory_pressure(65.0), MemoryPressure::Medium);
        assert_eq!(classify_memory_pressure(85.0), MemoryPressure::High);
        assert_eq!(classify_memory_pressure(95.0), MemoryPressure::Critical);
    }
}
