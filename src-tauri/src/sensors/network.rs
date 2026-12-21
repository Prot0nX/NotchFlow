// ===== DEPENDENCIES / IMPORTS =====
use crate::sensors::types::{
    compute_rate_bps, NetworkInterfaceMetrics, SensorAvailability, SensorReading, SensorSource,
};
use std::time::Instant;
use sysinfo::Networks;

// ===== CORE LOGIC =====
pub struct NetworkCollector {
    networks: Networks,
    last_sample: Instant,
}

impl NetworkCollector {
    pub fn new() -> Self {
        let mut networks = Networks::new_with_refreshed_list();
        networks.refresh(true);
        Self {
            networks,
            last_sample: Instant::now(),
        }
    }

    pub fn refresh_topology(&mut self) {
        self.networks.refresh(true);
    }

    pub fn collect(&mut self) -> Vec<NetworkInterfaceMetrics> {
        let now = Instant::now();
        let elapsed = now.duration_since(self.last_sample).as_secs_f64();
        self.last_sample = now;

        self.networks.refresh(false);

        let mut list: Vec<NetworkInterfaceMetrics> = self
            .networks
            .iter()
            .map(|(name, data)| {
                let down_bps = compute_rate_bps(data.received(), elapsed);
                let up_bps = compute_rate_bps(data.transmitted(), elapsed);
                let iface_type = infer_interface_type(name);
                let connected = data.total_received() > 0 || data.total_transmitted() > 0 || down_bps > 0.0 || up_bps > 0.0;

                NetworkInterfaceMetrics {
                    name: name.to_string(),
                    interface_type: iface_type,
                    connected,
                    download_bps: SensorReading::ok(down_bps, "B/s", SensorSource::Sysinfo),
                    upload_bps: SensorReading::ok(up_bps, "B/s", SensorSource::Sysinfo),
                    total_downloaded_bytes: data.total_received(),
                    total_uploaded_bytes: data.total_transmitted(),
                    utilization_pct: SensorReading::missing(
                        "%",
                        SensorAvailability::Unavailable,
                        SensorSource::Sysinfo,
                        None,
                    ),
                }
            })
            .collect();

        // Sort so active/highest-throughput interfaces appear first.
        list.sort_by(|a, b| {
            let a_rate = a.download_bps.value.unwrap_or(0.0) + a.upload_bps.value.unwrap_or(0.0);
            let b_rate = b.download_bps.value.unwrap_or(0.0) + b.upload_bps.value.unwrap_or(0.0);
            b_rate
                .partial_cmp(&a_rate)
                .unwrap_or(std::cmp::Ordering::Equal)
                .then_with(|| b.total_downloaded_bytes.cmp(&a.total_downloaded_bytes))
        });

        list
    }
}

fn infer_interface_type(name: &str) -> String {
    let lower = name.to_ascii_lowercase();
    if lower.contains("wi-fi") || lower.contains("wifi") || lower.contains("wireless") || lower.contains("wlan") {
        "Wi-Fi".into()
    } else if lower.contains("vpn") || lower.contains("wireguard") || lower.contains("tap") || lower.contains("tun") {
        "VPN".into()
    } else if lower.contains("loopback") {
        "Loopback".into()
    } else if lower.contains("ethernet") || lower.contains("eth") {
        "Ethernet".into()
    } else {
        "Other".into()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn infer_interface_type_classifies_wifi_ethernet_vpn_loopback() {
        assert_eq!(infer_interface_type("Wi-Fi 6E AX211"), "Wi-Fi");
        assert_eq!(infer_interface_type("Ethernet 2"), "Ethernet");
        assert_eq!(infer_interface_type("WireGuard VPN Tunnel"), "VPN");
        assert_eq!(infer_interface_type("Loopback Pseudo-Interface"), "Loopback");
        assert_eq!(infer_interface_type("Bluetooth PAN"), "Other");
    }
}
