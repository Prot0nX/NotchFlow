// ===== DEPENDENCIES / IMPORTS =====
use crate::alerts::types::{AlertConfig, AlertEvent, AlertMetric, AlertSeverity};
use crate::sensors::types::HardwareSnapshot;
use std::collections::HashMap;

// ===== CORE LOGIC =====
/// Pure stateful evaluator that enforces anti-spam cooldowns while allowing
/// immediate escalation when severity rises from Warning to Critical.
pub struct AlertEvaluator {
    last_triggered: HashMap<String, (i64, AlertSeverity)>,
    counter: u64,
}

impl Default for AlertEvaluator {
    fn default() -> Self {
        Self::new()
    }
}

impl AlertEvaluator {
    pub fn new() -> Self {
        Self {
            last_triggered: HashMap::new(),
            counter: 0,
        }
    }

    pub fn evaluate(
        &mut self,
        cfg: &AlertConfig,
        snapshot: &HardwareSnapshot,
        selected_gpu: usize,
        selected_net: Option<&str>,
        selected_drive: Option<&str>,
        now_ms: i64,
    ) -> Vec<AlertEvent> {
        if !cfg.global_enabled {
            return Vec::new();
        }

        let mut events = Vec::new();
        for rule in &cfg.rules {
            if !rule.enabled {
                continue;
            }
            let Some(val) = read_metric_value(rule.metric, snapshot, selected_gpu, selected_net, selected_drive)
            else {
                continue;
            };
            if !val.is_finite() {
                continue;
            }

            let severity_hit = if rule.metric.is_lower_worse() {
                if val <= rule.critical_threshold {
                    Some((AlertSeverity::Critical, rule.critical_threshold))
                } else if val <= rule.warning_threshold {
                    Some((AlertSeverity::Warning, rule.warning_threshold))
                } else {
                    None
                }
            } else if val >= rule.critical_threshold {
                Some((AlertSeverity::Critical, rule.critical_threshold))
            } else if val >= rule.warning_threshold {
                Some((AlertSeverity::Warning, rule.warning_threshold))
            } else {
                None
            };

            let Some((severity, threshold)) = severity_hit else {
                continue;
            };

            let cooldown_ms = (rule.cooldown_secs as i64) * 1000;
            let suppressed = if let Some(&(prev_ts, prev_sev)) = self.last_triggered.get(&rule.id) {
                let within_cooldown = now_ms.saturating_sub(prev_ts) < cooldown_ms;
                let is_escalation = severity == AlertSeverity::Critical && prev_sev == AlertSeverity::Warning;
                within_cooldown && !is_escalation
            } else {
                false
            };

            if suppressed {
                continue;
            }

            self.last_triggered.insert(rule.id.clone(), (now_ms, severity));
            self.counter = self.counter.wrapping_add(1);

            let sev_label = match severity {
                AlertSeverity::Warning => "Warning",
                AlertSeverity::Critical => "Critical",
            };
            let unit = rule.metric.unit();
            let title = format!("NotchFlow {sev_label}: {}", rule.metric.label());
            let message = if rule.metric.is_lower_worse() {
                format!(
                    "{} dropped to {:.1}{unit} (threshold {:.1}{unit}).",
                    rule.metric.label(),
                    val,
                    threshold
                )
            } else {
                format!(
                    "{} reached {:.1}{unit} (threshold {:.1}{unit}).",
                    rule.metric.label(),
                    val,
                    threshold
                )
            };

            events.push(AlertEvent {
                id: format!("alert-{now_ms}-{}", self.counter),
                rule_id: rule.id.clone(),
                metric: rule.metric,
                severity,
                current_value: val,
                threshold,
                unit: unit.into(),
                title,
                message,
                temp_expand_notch: rule.temp_expand_notch,
                duration_secs: rule.duration_secs,
                triggered_at_ms: now_ms,
            });
        }
        events
    }
}

fn read_metric_value(
    metric: AlertMetric,
    snapshot: &HardwareSnapshot,
    selected_gpu: usize,
    selected_net: Option<&str>,
    selected_drive: Option<&str>,
) -> Option<f64> {
    match metric {
        AlertMetric::CpuTemp => snapshot.cpu.temperature_c.value,
        AlertMetric::GpuTemp => snapshot
            .gpus
            .get(selected_gpu)
            .or_else(|| snapshot.gpus.first())
            .and_then(|g| g.temperature_c.value),
        AlertMetric::RamUsage => snapshot.ram.utilization.value,
        AlertMetric::GpuUsage => snapshot
            .gpus
            .get(selected_gpu)
            .or_else(|| snapshot.gpus.first())
            .and_then(|g| g.utilization.value),
        AlertMetric::DiskLowSpace => {
            let drive = selected_drive
                .and_then(|m| snapshot.drives.iter().find(|d| d.mount_point == m))
                .or_else(|| snapshot.drives.first())?;
            if drive.total_bytes == 0 {
                return None;
            }
            Some((drive.free_bytes as f64 / drive.total_bytes as f64) * 100.0)
        }
        AlertMetric::NetSpeed => {
            let net = selected_net
                .and_then(|n| snapshot.network_interfaces.iter().find(|i| i.name == n))
                .or_else(|| snapshot.network_interfaces.first())?;
            let down = net.download_bps.value.unwrap_or(0.0);
            let up = net.upload_bps.value.unwrap_or(0.0);
            Some((down + up) / (1024.0 * 1024.0))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::sensors::demo::DemoSensorProvider;
    use crate::sensors::provider::HardwareCollector;
    use crate::sensors::types::{SensorAvailability, SensorReading, SensorSource};

    fn make_snapshot(cpu_temp: Option<f64>, ram_pct: f64, free_pct: f64) -> HardwareSnapshot {
        let mut demo = DemoSensorProvider::new();
        let (mut cpu, mut ram) = demo.collect_cpu_and_ram();
        cpu.temperature_c = match cpu_temp {
            Some(t) => SensorReading::ok(t, "°C", SensorSource::Demo),
            None => SensorReading::missing("°C", SensorAvailability::Unavailable, SensorSource::Demo, None),
        };
        ram.utilization = SensorReading::ok(ram_pct, "%", SensorSource::Demo);
        let mut drives = demo.collect_storage();
        drives[0].total_bytes = 1000;
        drives[0].free_bytes = (free_pct * 10.0) as u64;
        drives[0].used_bytes = 1000 - drives[0].free_bytes;

        HardwareSnapshot {
            timestamp_ms: 1000,
            demo_mode: true,
            lhm_connected: false,
            cpu,
            ram,
            gpus: demo.collect_gpus(),
            network_interfaces: demo.collect_network(),
            drives,
            system: demo.collect_system(),
            recent_history: Vec::new(),
        }
    }

    #[test]
    fn cooldown_suppresses_duplicates_and_allows_critical_escalation() {
        let mut eval = AlertEvaluator::new();
        let cfg = AlertConfig::default();

        let warn_snap = make_snapshot(Some(82.0), 40.0, 50.0);
        let first = eval.evaluate(&cfg, &warn_snap, 0, None, None, 1_000);
        assert_eq!(first.len(), 1);
        assert_eq!(first[0].severity, AlertSeverity::Warning);

        // Same severity within 60s cooldown must be suppressed.
        let dup = eval.evaluate(&cfg, &warn_snap, 0, None, None, 10_000);
        assert!(dup.is_empty());

        // Escalation to Critical bypasses cooldown immediately.
        let crit_snap = make_snapshot(Some(95.0), 40.0, 50.0);
        let escalated = eval.evaluate(&cfg, &crit_snap, 0, None, None, 15_000);
        assert_eq!(escalated.len(), 1);
        assert_eq!(escalated[0].severity, AlertSeverity::Critical);

        // After cooldown expires, alert may fire again.
        let after = eval.evaluate(&cfg, &crit_snap, 0, None, None, 80_000);
        assert_eq!(after.len(), 1);
    }

    #[test]
    fn disk_low_space_uses_inverted_threshold_and_missing_temp_never_alerts() {
        let mut eval = AlertEvaluator::new();
        let cfg = AlertConfig::default();

        let snap = make_snapshot(None, 50.0, 4.0);
        let events = eval.evaluate(&cfg, &snap, 0, None, None, 1_000);
        assert_eq!(events.len(), 1);
        assert_eq!(events[0].metric, AlertMetric::DiskLowSpace);
        assert_eq!(events[0].severity, AlertSeverity::Critical);
    }
}
