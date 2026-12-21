// ===== DEPENDENCIES / IMPORTS =====
use crate::storage::settings::validate_lhm_url;
use serde::Deserialize;
use std::time::Duration;

// ===== TYPES / ENUMS / INTERFACES =====
#[derive(Debug, Default, Clone)]
pub struct LhmReadings {
    pub cpu_temp_c: Option<f64>,
    pub cpu_package_temp_c: Option<f64>,
    pub cpu_power_watts: Option<f64>,
    pub gpu_temp_c: Option<f64>,
    pub gpu_power_watts: Option<f64>,
    pub disk_temp_c: Option<f64>,
    pub fan_rpm: Option<f64>,
}

#[derive(Debug, Deserialize)]
struct LhmNode {
    #[serde(rename = "Text", default)]
    text: String,
    #[serde(rename = "Value", default)]
    value: String,
    #[serde(rename = "Children", default)]
    children: Vec<LhmNode>,
}

// ===== CORE LOGIC =====
/// Optional read-only HTTP client for a user-installed LibreHardwareMonitor instance.
/// Strictly limited to loopback addresses to prevent SSRF.
pub fn fetch_lhm_readings(raw_url: &str) -> Result<LhmReadings, String> {
    let url = validate_lhm_url(raw_url)?;
    let agent = ureq::AgentBuilder::new()
        .timeout(Duration::from_millis(800))
        .build();

    let resp = agent
        .get(&url)
        .call()
        .map_err(|e| format!("LHM loopback request failed: {e}"))?;
    let root: LhmNode = resp
        .into_json()
        .map_err(|e| format!("Invalid LHM JSON payload: {e}"))?;

    let mut out = LhmReadings::default();
    walk_node(&root, "", &mut out);
    Ok(out)
}

fn parse_numeric(raw: &str) -> Option<f64> {
    let token = raw
        .split_whitespace()
        .next()?
        .replace(',', ".");
    token.parse::<f64>().ok().filter(|v| v.is_finite())
}

fn walk_node(node: &LhmNode, context: &str, out: &mut LhmReadings) {
    let ctx = if context.is_empty() {
        node.text.to_ascii_lowercase()
    } else {
        format!("{context} / {}", node.text.to_ascii_lowercase())
    };
    let name = node.text.to_ascii_lowercase();

    if let Some(num) = parse_numeric(&node.value) {
        if node.value.contains("°C") {
            if out.cpu_package_temp_c.is_none() && (name.contains("cpu package") || name.contains("tctl/tdie")) {
                out.cpu_package_temp_c = Some(num);
                out.cpu_temp_c = out.cpu_temp_c.or(Some(num));
            } else if out.cpu_temp_c.is_none() && ctx.contains("cpu") && name.contains("core") {
                out.cpu_temp_c = Some(num);
            } else if out.gpu_temp_c.is_none() && ctx.contains("gpu") && name.contains("core") {
                out.gpu_temp_c = Some(num);
            } else if out.disk_temp_c.is_none() && (ctx.contains("nvme") || ctx.contains("ssd") || ctx.contains("hdd")) {
                out.disk_temp_c = Some(num);
            }
        } else if node.value.contains("W") && out.cpu_power_watts.is_none() && name.contains("cpu package") {
            out.cpu_power_watts = Some(num);
        } else if node.value.contains("W")
            && out.gpu_power_watts.is_none()
            && ctx.contains("gpu")
            && (name.contains("package") || name.contains("total") || name.contains("power"))
        {
            out.gpu_power_watts = Some(num);
        } else if node.value.contains("RPM") && out.fan_rpm.is_none() && num > 0.0 {
            out.fan_rpm = Some(num);
        }
    }

    for child in &node.children {
        walk_node(child, &ctx, out);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_non_loopback_lhm_url() {
        let err = fetch_lhm_readings("http://192.168.1.50:8085/data.json");
        assert!(err.is_err());
    }

    #[test]
    fn parses_lhm_tree_temperatures_power_and_fan() {
        let sample = r#"{
            "Text": "Computer",
            "Children": [
                {
                    "Text": "Intel CPU",
                    "Children": [
                        { "Text": "CPU Package", "Value": "64.5 °C", "Children": [] },
                        { "Text": "CPU Package", "Value": "38.2 W", "Children": [] }
                    ]
                },
                {
                    "Text": "GPU NVIDIA",
                    "Children": [
                        { "Text": "GPU Core", "Value": "57.0 °C", "Children": [] },
                        { "Text": "GPU Package", "Value": "142.5 W", "Children": [] },
                        { "Text": "GPU Fan", "Value": "1450 RPM", "Children": [] }
                    ]
                }
            ]
        }"#;
        let root: LhmNode = serde_json::from_str(sample).expect("parse sample");
        let mut out = LhmReadings::default();
        walk_node(&root, "", &mut out);
        assert_eq!(out.cpu_package_temp_c, Some(64.5));
        assert_eq!(out.cpu_power_watts, Some(38.2));
        assert_eq!(out.gpu_temp_c, Some(57.0));
        assert_eq!(out.gpu_power_watts, Some(142.5));
        assert_eq!(out.fan_rpm, Some(1450.0));
    }
}
