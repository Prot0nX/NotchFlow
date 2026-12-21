// ===== DEPENDENCIES / IMPORTS =====
use crate::alerts::evaluator::AlertEvaluator;
use crate::alerts::notifier;
use crate::alerts::types::AlertEvent;
use crate::logging;
use crate::sensors::cpu_ram::CpuRamCollector;
use crate::sensors::demo::DemoSensorProvider;
use crate::sensors::energy_thermal::EnergyThermalCollector;
use crate::sensors::fps::FpsCollector;
use crate::sensors::gpu::GpuCollector;
use crate::sensors::lhm_bridge::fetch_lhm_readings;
use crate::sensors::network::NetworkCollector;
use crate::sensors::ping::run_ping_probe;
use crate::sensors::provider::HardwareCollector;
use crate::sensors::ram_cleaner::{execute_ram_clean, RamCleanTrigger, RamCleanerState};
use crate::sensors::storage::StorageCollector;
use crate::sensors::system::SystemInfoCollector;
use crate::sensors::types::{
    HardwareSnapshot, HistoryPoint, SensorReading, SensorSource, StorageDriveMetrics,
    SystemInfoMetrics,
};
use crate::storage::db::Database;
use crate::storage::layouts::WidgetType;
use crate::storage::settings::AppSettings;
use chrono::Utc;
use std::collections::VecDeque;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::RwLock;

// ===== CONFIGURATION =====
const RING_BUFFER_CAPACITY: usize = 300;
const RECENT_ALERTS_CAPACITY: usize = 50;
const SPARKLINE_POINTS: usize = 24;
const BATCH_FLUSH_INTERVAL: Duration = Duration::from_secs(30);
const PRUNE_INTERVAL: Duration = Duration::from_secs(600);
const MEDIUM_TIER_INTERVAL: Duration = Duration::from_secs(2);
const TOPOLOGY_REFRESH_INTERVAL: Duration = Duration::from_secs(15);

// ===== CORE LOGIC =====
pub struct NativeHardwareCollector {
    cpu_ram: CpuRamCollector,
    gpu: GpuCollector,
    network: NetworkCollector,
    storage: StorageCollector,
    system: SystemInfoCollector,
    fps: FpsCollector,
    energy_thermal: EnergyThermalCollector,
}

impl NativeHardwareCollector {
    pub fn new() -> Self {
        Self {
            cpu_ram: CpuRamCollector::new(),
            gpu: GpuCollector::new(),
            network: NetworkCollector::new(),
            storage: StorageCollector::new(),
            system: SystemInfoCollector::new(),
            fps: FpsCollector::new(),
            energy_thermal: EnergyThermalCollector::new(),
        }
    }

    pub fn collect_fps(&mut self) -> SensorReading<f64> {
        self.fps.collect()
    }

    pub fn sample_energy_thermal(
        &mut self,
    ) -> crate::sensors::energy_thermal::EnergyThermalSample {
        self.energy_thermal.sample()
    }
}

impl HardwareCollector for NativeHardwareCollector {
    fn collect_cpu_and_ram(
        &mut self,
    ) -> (
        crate::sensors::types::CpuMetrics,
        crate::sensors::types::RamMetrics,
    ) {
        self.cpu_ram.collect()
    }

    fn collect_gpus(&mut self) -> Vec<crate::sensors::types::GpuMetrics> {
        self.gpu.collect()
    }

    fn collect_network(&mut self) -> Vec<crate::sensors::types::NetworkInterfaceMetrics> {
        self.network.collect()
    }

    fn collect_storage(&mut self) -> Vec<StorageDriveMetrics> {
        self.storage.collect()
    }

    fn collect_system(&mut self) -> SystemInfoMetrics {
        self.system.collect()
    }

    fn refresh_topology(&mut self) {
        self.gpu.refresh_topology();
        self.network.refresh_topology();
        self.storage.refresh_topology();
    }
}

fn has_visible_ui(app: &AppHandle) -> bool {
    ["notch", "studio", "analytics"].iter().any(|label| {
        app.get_webview_window(label)
            .and_then(|w| w.is_visible().ok())
            .unwrap_or(false)
    })
}

pub fn spawn_engine(
    app: AppHandle,
    db: Arc<Database>,
    settings_ref: Arc<RwLock<AppSettings>>,
    latest_snapshot: Arc<RwLock<Option<HardwareSnapshot>>>,
    live_ring: Arc<RwLock<VecDeque<HistoryPoint>>>,
    recent_alerts: Arc<RwLock<VecDeque<AlertEvent>>>,
    ram_cleaner: Arc<Mutex<RamCleanerState>>,
) {
    tauri::async_runtime::spawn(async move {
        let mut native = NativeHardwareCollector::new();
        let mut demo = DemoSensorProvider::new();
        let mut evaluator = AlertEvaluator::new();

        let mut pending_flush: Vec<HistoryPoint> = Vec::with_capacity(64);
        let mut last_flush = Instant::now();
        let mut last_prune = Instant::now();
        let mut last_medium = Instant::now() - MEDIUM_TIER_INTERVAL;
        let mut last_topology = Instant::now();
        let mut last_emit = Instant::now() - Duration::from_secs(10);

        let mut cached_drives: Vec<StorageDriveMetrics> = Vec::new();
        let mut cached_system: Option<SystemInfoMetrics> = None;
        let mut cached_ping: Option<SensorReading<f64>> = None;
        let mut last_ping = Instant::now() - Duration::from_secs(10);

        loop {
            let cfg = settings_ref.read().await.clone();
            let poll_ms = cfg.polling_interval_ms.clamp(250, 10_000);
            let ui_ms = cfg.ui_refresh_ms.clamp(250, 5_000);

            let now_inst = Instant::now();
            if now_inst.duration_since(last_topology) >= TOPOLOGY_REFRESH_INTERVAL {
                if !cfg.demo_mode {
                    native.refresh_topology();
                }
                last_topology = now_inst;
            }

            let collector: &mut dyn HardwareCollector = if cfg.demo_mode {
                &mut demo
            } else {
                &mut native
            };

            let (mut cpu, ram) = collector.collect_cpu_and_ram();
            if !cfg.demo_mode
                && cfg.ram_auto_clean_enabled
                && ram
                    .utilization
                    .value
                    .is_some_and(|pct| pct >= cfg.ram_auto_clean_threshold_pct as f64)
            {
                let should_run = {
                    let mut cleaner = ram_cleaner.lock().unwrap_or_else(|e| e.into_inner());
                    cleaner
                        .try_begin(
                            RamCleanTrigger::Auto,
                            Instant::now(),
                            cfg.ram_auto_clean_cooldown_secs,
                        )
                        .is_ok()
                };
                if should_run {
                    let cleaner_arc = Arc::clone(&ram_cleaner);
                    let app_handle = app.clone();
                    let threshold = cfg.ram_auto_clean_threshold_pct;
                    tokio::spawn(async move {
                        let join_res = tokio::task::spawn_blocking(|| {
                            execute_ram_clean(RamCleanTrigger::Auto)
                        })
                        .await;
                        match join_res {
                            Ok(result) => {
                                {
                                    let mut cleaner =
                                        cleaner_arc.lock().unwrap_or_else(|e| e.into_inner());
                                    cleaner.finish(RamCleanTrigger::Auto, Instant::now());
                                }
                                logging::info(
                                    "ram_cleaner",
                                    &format!(
                                        "Auto RAM clean finished (threshold={}%): freed={} bytes, trimmed={}, standby_purged={}, elevated={}, duration_ms={}",
                                        threshold,
                                        result.freed_bytes,
                                        result.trimmed_processes,
                                        result.standby_purged,
                                        result.elevated,
                                        result.duration_ms
                                    ),
                                );
                                let _ = app_handle.emit("ram://cleaned", &result);
                            }
                            Err(err) => {
                                let mut cleaner =
                                    cleaner_arc.lock().unwrap_or_else(|e| e.into_inner());
                                cleaner.release_without_timestamp();
                                logging::warn(
                                    "ram_cleaner",
                                    "Auto RAM clean task failed",
                                    Some(&err.to_string()),
                                );
                            }
                        }
                    });
                }
            }
            let mut gpus = collector.collect_gpus();
            let network_interfaces = collector.collect_network();

            if cached_system.is_none() || now_inst.duration_since(last_medium) >= MEDIUM_TIER_INTERVAL {
                cached_drives = collector.collect_storage();
                cached_system = Some(collector.collect_system());
                last_medium = now_inst;
            }

            let mut lhm_connected = false;
            if !cfg.demo_mode && cfg.lhm_enabled {
                if let Ok(lhm) = fetch_lhm_readings(&cfg.lhm_url) {
                    lhm_connected = true;
                    if let Some(t) = lhm.cpu_temp_c {
                        cpu.temperature_c =
                            SensorReading::ok(t, "°C", SensorSource::LibreHardwareMonitor);
                    }
                    if let Some(pt) = lhm.cpu_package_temp_c {
                        cpu.package_temperature_c =
                            SensorReading::ok(pt, "°C", SensorSource::LibreHardwareMonitor);
                    }
                    if let Some(pw) = lhm.cpu_power_watts {
                        cpu.power_watts =
                            SensorReading::ok(pw, "W", SensorSource::LibreHardwareMonitor);
                    }
                    if let Some(gt) = lhm.gpu_temp_c {
                        if let Some(first_gpu) = gpus.first_mut() {
                            first_gpu.temperature_c =
                                SensorReading::ok(gt, "°C", SensorSource::LibreHardwareMonitor);
                        }
                    }
                    if let Some(gp) = lhm.gpu_power_watts {
                        if let Some(first_gpu) = gpus.first_mut() {
                            first_gpu.power_watts =
                                SensorReading::ok(gp, "W", SensorSource::LibreHardwareMonitor);
                        }
                    }
                    if let Some(dt) = lhm.disk_temp_c {
                        if let Some(first_drive) = cached_drives.first_mut() {
                            first_drive.temperature_c =
                                SensorReading::ok(dt, "°C", SensorSource::LibreHardwareMonitor);
                        }
                    }
                    if let Some(rpm) = lhm.fan_rpm {
                        if let Some(sys) = cached_system.as_mut() {
                            sys.fan_speed_rpm =
                                SensorReading::ok(rpm, "RPM", SensorSource::LibreHardwareMonitor);
                        }
                    }
                }
            }

            let mut system = cached_system
                .clone()
                .unwrap_or_else(|| collector.collect_system());

            if !cfg.demo_mode {
                let et = native.sample_energy_thermal();
                if cpu.power_watts.value.is_none() {
                    if let Some(w) = et.cpu_power_watts {
                        cpu.power_watts = SensorReading::ok(w, "W", SensorSource::Pdh);
                    }
                }
                if cpu.temperature_c.value.is_none() {
                    if let Some(c) = et.thermal_zone_c {
                        cpu.temperature_c = SensorReading::ok(c, "°C", SensorSource::Pdh);
                    }
                }
                if let Some(first_gpu) = gpus.first_mut() {
                    if first_gpu.power_watts.value.is_none() {
                        if let Some(w) = et.igpu_power_watts {
                            first_gpu.power_watts = SensorReading::ok(w, "W", SensorSource::Pdh);
                        }
                    }
                }
                system.fps = native.collect_fps();
            }

            let layout_has_ping = db
                .get_layout(&cfg.active_layout_id)
                .ok()
                .flatten()
                .is_some_and(|l| l.widgets.iter().any(|w| w.widget_type == WidgetType::Ping));

            if !cfg.demo_mode && (cfg.ping_enabled || layout_has_ping) {
                if now_inst.duration_since(last_ping) >= Duration::from_secs(2) {
                    let mode = cfg.ping_mode;
                    let target = cfg.ping_target.clone();
                    if let Ok(reading) =
                        tokio::task::spawn_blocking(move || run_ping_probe(mode, &target)).await
                    {
                        cached_ping = Some(reading);
                    }
                    last_ping = now_inst;
                }
                if let Some(ref ping_reading) = cached_ping {
                    system.ping_ms = ping_reading.clone();
                }
            }

            let active_gpu = gpus
                .get(cfg.selected_gpu_index)
                .or_else(|| gpus.first());
            let active_net = cfg
                .selected_network_interface
                .as_deref()
                .and_then(|name| network_interfaces.iter().find(|n| n.name == name))
                .or_else(|| network_interfaces.first());

            let ts = Utc::now().timestamp_millis();
            let point = HistoryPoint {
                timestamp_ms: ts,
                cpu_pct: cpu.total_usage.value,
                ram_pct: ram.utilization.value,
                gpu_pct: active_gpu.and_then(|g| g.utilization.value),
                cpu_temp_c: cpu.temperature_c.value,
                gpu_temp_c: active_gpu.and_then(|g| g.temperature_c.value),
                net_down_bps: active_net.and_then(|n| n.download_bps.value),
                net_up_bps: active_net.and_then(|n| n.upload_bps.value),
            };

            let recent_history: Vec<HistoryPoint> = {
                let mut ring = live_ring.write().await;
                if ring.len() >= RING_BUFFER_CAPACITY {
                    ring.pop_front();
                }
                ring.push_back(point.clone());
                ring.iter()
                    .rev()
                    .take(SPARKLINE_POINTS)
                    .cloned()
                    .collect::<Vec<_>>()
                    .into_iter()
                    .rev()
                    .collect()
            };

            if !cfg.demo_mode && cfg.history_enabled {
                pending_flush.push(point);
                if now_inst.duration_since(last_flush) >= BATCH_FLUSH_INTERVAL {
                    if let Err(err) = db.insert_history_batch(&pending_flush) {
                        logging::warn("sensors.engine", "Failed to flush history batch", Some(&err));
                    }
                    pending_flush.clear();
                    last_flush = now_inst;
                }
            } else if !pending_flush.is_empty() {
                pending_flush.clear();
            }

            if now_inst.duration_since(last_prune) >= PRUNE_INTERVAL {
                let cutoff_ms = ts - (cfg.history_retention_hours as i64) * 3_600_000;
                if let Err(err) = db.prune_history_older_than(cutoff_ms) {
                    logging::warn("sensors.engine", "Failed to prune expired history", Some(&err));
                }
                last_prune = now_inst;
            }

            let snapshot = HardwareSnapshot {
                timestamp_ms: ts,
                demo_mode: cfg.demo_mode,
                lhm_connected,
                cpu,
                ram,
                gpus,
                network_interfaces,
                drives: cached_drives.clone(),
                system,
                recent_history,
            };

            let triggered = evaluator.evaluate(
                &cfg.alerts,
                &snapshot,
                cfg.selected_gpu_index,
                cfg.selected_network_interface.as_deref(),
                cfg.selected_drive_mount.as_deref(),
                ts,
            );
            if !triggered.is_empty() {
                let mut alert_buf = recent_alerts.write().await;
                for event in triggered {
                    if let Some(rule) = cfg.alerts.rules.iter().find(|r| r.id == event.rule_id) {
                        notifier::dispatch(&event, rule.sound_enabled, rule.windows_notification);
                    }
                    if alert_buf.len() >= RECENT_ALERTS_CAPACITY {
                        alert_buf.pop_front();
                    }
                    alert_buf.push_back(event.clone());
                    let _ = app.emit("alerts://triggered", &event);
                }
            }

            {
                let mut guard = latest_snapshot.write().await;
                *guard = Some(snapshot.clone());
            }

            if now_inst.duration_since(last_emit) >= Duration::from_millis(ui_ms) {
                if has_visible_ui(&app) {
                    let _ = app.emit("hardware://snapshot", &snapshot);
                }
                last_emit = now_inst;
            }

            tokio::time::sleep(Duration::from_millis(poll_ms)).await;
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::alerts::types::AlertConfig;
    use crate::sensors::types::SensorAvailability;
    use crate::storage::db::compute_history_summary;

    #[test]
    fn native_collectors_return_valid_windows_metrics_without_fabricating_ram_temp() {
        let mut native = NativeHardwareCollector::new();
        let (cpu, ram) = native.collect_cpu_and_ram();
        assert!(!cpu.model.is_empty());
        let cpu_val = cpu.total_usage.value.expect("cpu usage");
        assert!((0.0..=100.0).contains(&cpu_val));
        assert!(ram.total_bytes > 0);
        assert_eq!(ram.used_bytes + ram.available_bytes, ram.total_bytes);
        assert!(ram.temperature_c.value.is_none());
        assert_eq!(ram.temperature_c.availability, SensorAvailability::Unsupported);

        let drives = native.collect_storage();
        assert!(!drives.is_empty());
        let sys = native.collect_system();
        assert!(sys.uptime_seconds > 0);
    }

    #[test]
    fn demo_pipeline_stays_bounded_and_fast() {
        let mut demo = DemoSensorProvider::new();
        let mut evaluator = AlertEvaluator::new();
        let alerts_cfg = AlertConfig::default();
        let mut ring: VecDeque<HistoryPoint> = VecDeque::with_capacity(RING_BUFFER_CAPACITY);

        let start = Instant::now();
        for i in 0..200i64 {
            let (cpu, ram) = demo.collect_cpu_and_ram();
            let gpus = demo.collect_gpus();
            let nets = demo.collect_network();
            let drives = demo.collect_storage();
            let sys = demo.collect_system();
            let point = HistoryPoint {
                timestamp_ms: 1_000 + i * 1_000,
                cpu_pct: cpu.total_usage.value,
                ram_pct: ram.utilization.value,
                gpu_pct: gpus.first().and_then(|g| g.utilization.value),
                cpu_temp_c: cpu.temperature_c.value,
                gpu_temp_c: gpus.first().and_then(|g| g.temperature_c.value),
                net_down_bps: nets.first().and_then(|n| n.download_bps.value),
                net_up_bps: nets.first().and_then(|n| n.upload_bps.value),
            };
            if ring.len() >= RING_BUFFER_CAPACITY {
                ring.pop_front();
            }
            ring.push_back(point);
            let snap = HardwareSnapshot {
                timestamp_ms: 1_000 + i * 1_000,
                demo_mode: true,
                lhm_connected: false,
                cpu,
                ram,
                gpus,
                network_interfaces: nets,
                drives,
                system: sys,
                recent_history: Vec::new(),
            };
            let _ = evaluator.evaluate(&alerts_cfg, &snap, 0, None, None, snap.timestamp_ms);
        }
        let points: Vec<HistoryPoint> = ring.iter().cloned().collect();
        let summary = compute_history_summary(&points);
        assert!(ring.len() <= RING_BUFFER_CAPACITY);
        assert_eq!(summary.sample_count, 200);
        assert!(start.elapsed() < Duration::from_millis(500));
    }
}
