// ===== DEPENDENCIES / IMPORTS =====
use crate::sensors::types::{
    classify_memory_pressure, CpuMetrics, RamMetrics, SensorAvailability, SensorReading,
    SensorSource,
};
use sysinfo::{CpuRefreshKind, MemoryRefreshKind, RefreshKind, System};

// ===== CORE LOGIC =====
pub struct CpuRamCollector {
    sys: System,
    model: String,
    physical_cores: usize,
    logical_threads: usize,
    max_clock_mhz: f64,
}

impl CpuRamCollector {
    pub fn new() -> Self {
        let mut sys = System::new_with_specifics(
            RefreshKind::nothing()
                .with_cpu(CpuRefreshKind::everything())
                .with_memory(MemoryRefreshKind::everything()),
        );
        sys.refresh_cpu_all();
        sys.refresh_memory();

        let cpus = sys.cpus();
        let model = cpus
            .first()
            .map(|c| c.brand().trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "Unknown CPU".into());
        let logical_threads = cpus.len().max(1);
        let physical_cores = sys.physical_core_count().unwrap_or(logical_threads);
        let max_clock_mhz = cpus
            .iter()
            .map(|c| c.frequency() as f64)
            .fold(0.0_f64, f64::max);

        Self {
            sys,
            model,
            physical_cores,
            logical_threads,
            max_clock_mhz,
        }
    }

    pub fn collect(&mut self) -> (CpuMetrics, RamMetrics) {
        self.sys.refresh_cpu_all();
        self.sys.refresh_memory();

        let total_usage = (self.sys.global_cpu_usage() as f64).clamp(0.0, 100.0);
        let per_core_usage: Vec<f64> = self
            .sys
            .cpus()
            .iter()
            .map(|c| (c.cpu_usage() as f64).clamp(0.0, 100.0))
            .collect();

        let avg_freq = if self.sys.cpus().is_empty() {
            0.0
        } else {
            self.sys
                .cpus()
                .iter()
                .map(|c| c.frequency() as f64)
                .sum::<f64>()
                / (self.sys.cpus().len() as f64)
        };
        if avg_freq > self.max_clock_mhz {
            self.max_clock_mhz = avg_freq;
        }

        let cpu = CpuMetrics {
            model: self.model.clone(),
            physical_cores: self.physical_cores,
            logical_threads: self.logical_threads,
            total_usage: SensorReading::ok(total_usage, "%", SensorSource::Sysinfo),
            per_core_usage,
            // Never fabricate temperatures without a real sensor bridge (e.g., LibreHardwareMonitor).
            temperature_c: SensorReading::missing(
                "°C",
                SensorAvailability::Unavailable,
                SensorSource::LibreHardwareMonitor,
                Some("Requires optional LibreHardwareMonitor bridge".into()),
            ),
            package_temperature_c: SensorReading::missing(
                "°C",
                SensorAvailability::Unavailable,
                SensorSource::LibreHardwareMonitor,
                Some("Requires optional LibreHardwareMonitor bridge".into()),
            ),
            clock_mhz: if avg_freq > 0.0 {
                SensorReading::ok(avg_freq, "MHz", SensorSource::Sysinfo)
            } else {
                SensorReading::missing("MHz", SensorAvailability::Unavailable, SensorSource::Sysinfo, None)
            },
            base_clock_mhz: SensorReading::missing(
                "MHz",
                SensorAvailability::Unsupported,
                SensorSource::Sysinfo,
                None,
            ),
            max_clock_mhz: if self.max_clock_mhz > 0.0 {
                SensorReading::ok(self.max_clock_mhz, "MHz", SensorSource::Sysinfo)
            } else {
                SensorReading::missing("MHz", SensorAvailability::Unavailable, SensorSource::Sysinfo, None)
            },
            power_watts: SensorReading::missing(
                "W",
                SensorAvailability::Unavailable,
                SensorSource::LibreHardwareMonitor,
                Some("Requires optional LibreHardwareMonitor bridge".into()),
            ),
        };

        let (total_bytes, used_bytes, available_bytes, pct, src) = read_memory_stats(&self.sys);
        let ram = RamMetrics {
            total_bytes,
            used_bytes,
            available_bytes,
            utilization: SensorReading::ok(pct, "%", src),
            pressure: classify_memory_pressure(pct),
            // RAM temperature is only ever reported if a real hardware sensor exists via LHM.
            temperature_c: SensorReading::missing(
                "°C",
                SensorAvailability::Unsupported,
                SensorSource::Win32Api,
                Some("No hardware RAM thermal sensor exposed".into()),
            ),
        };

        (cpu, ram)
    }
}

#[cfg(windows)]
fn read_memory_stats(sys: &System) -> (u64, u64, u64, f64, SensorSource) {
    use windows::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};

    let mut ms = MEMORYSTATUSEX {
        dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32,
        ..Default::default()
    };
    if unsafe { GlobalMemoryStatusEx(&mut ms) }.is_ok() && ms.ullTotalPhys > 0 {
        let total = ms.ullTotalPhys;
        let avail = ms.ullAvailPhys;
        let used = total.saturating_sub(avail);
        let pct = (used as f64 / total as f64 * 100.0).clamp(0.0, 100.0);
        return (total, used, avail, pct, SensorSource::Win32Api);
    }

    let total = sys.total_memory();
    let used = sys.used_memory();
    let avail = total.saturating_sub(used);
    let pct = if total > 0 {
        (used as f64 / total as f64 * 100.0).clamp(0.0, 100.0)
    } else {
        0.0
    };
    (total, used, avail, pct, SensorSource::Sysinfo)
}

#[cfg(not(windows))]
fn read_memory_stats(sys: &System) -> (u64, u64, u64, f64, SensorSource) {
    let total = sys.total_memory();
    let used = sys.used_memory();
    let avail = total.saturating_sub(used);
    let pct = if total > 0 {
        (used as f64 / total as f64 * 100.0).clamp(0.0, 100.0)
    } else {
        0.0
    };
    (total, used, avail, pct, SensorSource::Sysinfo)
}
