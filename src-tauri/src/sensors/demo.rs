// ===== DEPENDENCIES / IMPORTS =====
use crate::sensors::provider::HardwareCollector;
use crate::sensors::types::{
    classify_memory_pressure, CpuMetrics, GpuMetrics, NetworkInterfaceMetrics, RamMetrics,
    SensorAvailability, SensorReading, SensorSource, StorageDriveMetrics, SystemInfoMetrics,
};

// ===== CORE LOGIC =====
/// Deterministic simulated hardware provider for UI testing and demos without hardware access.
/// Intentionally keeps RAM temperature as Unsupported so the UI always proves honest N/A rendering.
pub struct DemoSensorProvider {
    tick: u64,
    total_down: u64,
    total_up: u64,
}

impl DemoSensorProvider {
    pub fn new() -> Self {
        Self {
            tick: 0,
            total_down: 18_420_000_000,
            total_up: 3_150_000_000,
        }
    }

    fn wave(&self, phase: f64, speed: f64, min: f64, max: f64) -> f64 {
        let s = ((self.tick as f64 * speed) + phase).sin() * 0.5 + 0.5;
        min + s * (max - min)
    }
}

impl HardwareCollector for DemoSensorProvider {
    fn collect_cpu_and_ram(&mut self) -> (CpuMetrics, RamMetrics) {
        self.tick = self.tick.wrapping_add(1);
        let cpu_total = self.wave(0.2, 0.25, 22.0, 68.0);
        let cores: Vec<f64> = (0..8)
            .map(|i| self.wave(i as f64 * 0.7, 0.35, 10.0, 88.0))
            .collect();
        let cpu_temp = self.wave(0.4, 0.18, 49.0, 74.0);
        let freq = self.wave(0.1, 0.22, 3100.0, 4850.0);
        let power = self.wave(0.6, 0.2, 24.0, 62.0);

        let cpu = CpuMetrics {
            model: "Demo Core Ultra 7 265K".into(),
            physical_cores: 8,
            logical_threads: 16,
            total_usage: SensorReading::ok(cpu_total, "%", SensorSource::Demo),
            per_core_usage: cores,
            temperature_c: SensorReading::ok(cpu_temp, "°C", SensorSource::Demo),
            package_temperature_c: SensorReading::ok(cpu_temp + 1.5, "°C", SensorSource::Demo),
            clock_mhz: SensorReading::ok(freq, "MHz", SensorSource::Demo),
            base_clock_mhz: SensorReading::ok(3600.0, "MHz", SensorSource::Demo),
            max_clock_mhz: SensorReading::ok(5200.0, "MHz", SensorSource::Demo),
            power_watts: SensorReading::ok(power, "W", SensorSource::Demo),
        };

        let total_ram = 32 * 1024 * 1024 * 1024u64;
        let ram_pct = self.wave(1.1, 0.09, 48.0, 72.0);
        let used_ram = (total_ram as f64 * (ram_pct / 100.0)) as u64;
        let avail_ram = total_ram.saturating_sub(used_ram);

        let ram = RamMetrics {
            total_bytes: total_ram,
            used_bytes: used_ram,
            available_bytes: avail_ram,
            utilization: SensorReading::ok(ram_pct, "%", SensorSource::Demo),
            pressure: classify_memory_pressure(ram_pct),
            temperature_c: SensorReading::missing(
                "°C",
                SensorAvailability::Unsupported,
                SensorSource::Demo,
                Some("No RAM thermal sensor (demo N/A state)".into()),
            ),
        };

        (cpu, ram)
    }

    fn collect_gpus(&mut self) -> Vec<GpuMetrics> {
        let gpu_util = self.wave(0.8, 0.28, 18.0, 82.0);
        let gpu_temp = self.wave(0.5, 0.16, 44.0, 69.0);
        let vram_total = 12 * 1024 * 1024 * 1024u64;
        let vram_used = (vram_total as f64 * self.wave(1.4, 0.12, 0.28, 0.68)) as u64;

        vec![
            GpuMetrics {
                index: 0,
                name: "Demo GeForce RTX 4070".into(),
                vendor: "NVIDIA".into(),
                utilization: SensorReading::ok(gpu_util, "%", SensorSource::Demo),
                temperature_c: SensorReading::ok(gpu_temp, "°C", SensorSource::Demo),
                memory_utilization: SensorReading::ok(
                    vram_used as f64 / vram_total as f64 * 100.0,
                    "%",
                    SensorSource::Demo,
                ),
                vram_used_bytes: SensorReading::ok(vram_used, "B", SensorSource::Demo),
                vram_total_bytes: SensorReading::ok(vram_total, "B", SensorSource::Demo),
                shared_memory_bytes: SensorReading::ok(
                    16 * 1024 * 1024 * 1024u64,
                    "B",
                    SensorSource::Demo,
                ),
                core_clock_mhz: SensorReading::ok(
                    self.wave(0.3, 0.2, 1620.0, 2490.0),
                    "MHz",
                    SensorSource::Demo,
                ),
                memory_clock_mhz: SensorReading::ok(10501.0, "MHz", SensorSource::Demo),
                power_watts: SensorReading::ok(
                    self.wave(0.9, 0.24, 38.0, 185.0),
                    "W",
                    SensorSource::Demo,
                ),
                fan_speed_pct: SensorReading::ok(
                    self.wave(0.6, 0.15, 32.0, 68.0),
                    "%",
                    SensorSource::Demo,
                ),
            },
            GpuMetrics {
                index: 1,
                name: "Demo Intel UHD Graphics".into(),
                vendor: "Intel".into(),
                utilization: SensorReading::ok(
                    self.wave(2.0, 0.18, 4.0, 19.0),
                    "%",
                    SensorSource::Demo,
                ),
                temperature_c: SensorReading::missing(
                    "°C",
                    SensorAvailability::Unsupported,
                    SensorSource::Demo,
                    None,
                ),
                memory_utilization: SensorReading::missing(
                    "%",
                    SensorAvailability::Unavailable,
                    SensorSource::Demo,
                    None,
                ),
                vram_used_bytes: SensorReading::missing(
                    "B",
                    SensorAvailability::Unavailable,
                    SensorSource::Demo,
                    None,
                ),
                vram_total_bytes: SensorReading::ok(
                    1024 * 1024 * 1024u64,
                    "B",
                    SensorSource::Demo,
                ),
                shared_memory_bytes: SensorReading::ok(
                    8 * 1024 * 1024 * 1024u64,
                    "B",
                    SensorSource::Demo,
                ),
                core_clock_mhz: SensorReading::missing(
                    "MHz",
                    SensorAvailability::Unavailable,
                    SensorSource::Demo,
                    None,
                ),
                memory_clock_mhz: SensorReading::missing(
                    "MHz",
                    SensorAvailability::Unavailable,
                    SensorSource::Demo,
                    None,
                ),
                power_watts: SensorReading::missing(
                    "W",
                    SensorAvailability::Unavailable,
                    SensorSource::Demo,
                    None,
                ),
                fan_speed_pct: SensorReading::missing(
                    "%",
                    SensorAvailability::Unsupported,
                    SensorSource::Demo,
                    None,
                ),
            },
        ]
    }

    fn collect_network(&mut self) -> Vec<NetworkInterfaceMetrics> {
        let down = self.wave(0.3, 0.45, 250_000.0, 14_500_000.0);
        let up = self.wave(1.5, 0.38, 65_000.0, 3_200_000.0);
        self.total_down = self.total_down.saturating_add(down as u64);
        self.total_up = self.total_up.saturating_add(up as u64);

        vec![
            NetworkInterfaceMetrics {
                name: "Wi-Fi 6E (Demo)".into(),
                interface_type: "Wi-Fi".into(),
                connected: true,
                download_bps: SensorReading::ok(down, "B/s", SensorSource::Demo),
                upload_bps: SensorReading::ok(up, "B/s", SensorSource::Demo),
                total_downloaded_bytes: self.total_down,
                total_uploaded_bytes: self.total_up,
                utilization_pct: SensorReading::ok(
                    (down / 125_000_000.0 * 100.0).clamp(0.0, 100.0),
                    "%",
                    SensorSource::Demo,
                ),
            },
            NetworkInterfaceMetrics {
                name: "Ethernet (Demo)".into(),
                interface_type: "Ethernet".into(),
                connected: false,
                download_bps: SensorReading::ok(0.0, "B/s", SensorSource::Demo),
                upload_bps: SensorReading::ok(0.0, "B/s", SensorSource::Demo),
                total_downloaded_bytes: 0,
                total_uploaded_bytes: 0,
                utilization_pct: SensorReading::ok(0.0, "%", SensorSource::Demo),
            },
        ]
    }

    fn collect_storage(&mut self) -> Vec<StorageDriveMetrics> {
        let total = 1000 * 1024 * 1024 * 1024u64;
        let used = 584 * 1024 * 1024 * 1024u64;
        let free = total - used;
        vec![StorageDriveMetrics {
            mount_point: "C:\\".into(),
            name: "NVMe SSD (Demo)".into(),
            file_system: "NTFS".into(),
            total_bytes: total,
            used_bytes: used,
            free_bytes: free,
            usage_pct: SensorReading::ok(58.4, "%", SensorSource::Demo),
            read_bps: SensorReading::ok(
                self.wave(0.4, 0.5, 1_500_000.0, 185_000_000.0),
                "B/s",
                SensorSource::Demo,
            ),
            write_bps: SensorReading::ok(
                self.wave(1.9, 0.42, 400_000.0, 62_000_000.0),
                "B/s",
                SensorSource::Demo,
            ),
            activity_pct: SensorReading::ok(
                self.wave(0.7, 0.35, 3.0, 42.0),
                "%",
                SensorSource::Demo,
            ),
            temperature_c: SensorReading::ok(
                self.wave(0.1, 0.1, 36.0, 46.0),
                "°C",
                SensorSource::Demo,
            ),
        }]
    }

    fn collect_system(&mut self) -> SystemInfoMetrics {
        SystemInfoMetrics {
            os_version: "Windows 11 Pro (Demo)".into(),
            uptime_seconds: 14_820 + self.tick,
            battery_pct: SensorReading::ok(84.0, "%", SensorSource::Demo),
            charging: SensorReading::ok(true, "", SensorSource::Demo),
            power_mode: "AC Power".into(),
            fan_speed_rpm: SensorReading::ok(
                self.wave(0.5, 0.2, 1100.0, 2100.0),
                "RPM",
                SensorSource::Demo,
            ),
            ping_ms: SensorReading::ok(
                self.wave(1.1, 0.3, 14.0, 34.0),
                "ms",
                SensorSource::Demo,
            ),
            fps: SensorReading::ok(
                self.wave(0.7, 0.25, 58.0, 144.0),
                "FPS",
                SensorSource::Demo,
            ),
            battery_time_remaining_secs: SensorReading::ok(13_500, "s", SensorSource::Demo),
            battery_rate_watts: SensorReading::ok(
                self.wave(0.4, 0.15, 22.0, 45.0),
                "W",
                SensorSource::Demo,
            ),
            battery_remaining_wh: SensorReading::ok(47.6, "Wh", SensorSource::Demo),
            battery_max_wh: SensorReading::ok(56.0, "Wh", SensorSource::Demo),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn demo_provider_emits_realistic_values_and_honest_ram_temp_na() {
        let mut p = DemoSensorProvider::new();
        let (cpu, ram) = p.collect_cpu_and_ram();
        assert!(cpu.total_usage.value.unwrap() >= 0.0);
        assert_eq!(cpu.per_core_usage.len(), 8);
        assert!(ram.utilization.value.unwrap() > 0.0);
        assert!(ram.temperature_c.value.is_none());
        assert_eq!(ram.temperature_c.availability, SensorAvailability::Unsupported);

        let gpus = p.collect_gpus();
        assert_eq!(gpus.len(), 2);
        assert!(gpus[0].temperature_c.value.is_some());
    }
}
