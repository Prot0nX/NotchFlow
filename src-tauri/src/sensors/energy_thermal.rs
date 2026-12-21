// ===== DEPENDENCIES / IMPORTS =====

// ===== TYPES / ENUMS / INTERFACES =====
#[derive(Debug, Default, Clone)]
pub struct EnergyThermalSample {
    pub cpu_power_watts: Option<f64>,
    pub igpu_power_watts: Option<f64>,
    pub thermal_zone_c: Option<f64>,
}

// ===== PURE HELPERS =====
pub fn decikelvin_to_celsius(raw: f64) -> Option<f64> {
    if !raw.is_finite() || raw <= 0.0 {
        return None;
    }
    let c = (raw / 10.0) - 273.15;
    (1.0..=125.0).contains(&c).then_some(c)
}

pub fn kelvin_to_celsius(raw: f64) -> Option<f64> {
    if !raw.is_finite() || raw <= 0.0 {
        return None;
    }
    let c = raw - 273.15;
    (1.0..=125.0).contains(&c).then_some(c)
}

pub fn classify_rapl_instance(path_lower: &str) -> Option<&'static str> {
    if path_lower.contains("rapl") && path_lower.contains("pkg") {
        Some("pkg")
    } else if path_lower.contains("rapl") && path_lower.contains("pp1") {
        Some("pp1")
    } else {
        None
    }
}

// ===== CORE LOGIC =====
/// Zero-admin PDH collector reading Windows 10/11 RAPL Energy Meter power (mW -> W)
/// and ACPI Thermal Zone temperatures (tenths of Kelvin -> °C).
pub struct EnergyThermalCollector {
    #[cfg(windows)]
    query: isize,
    #[cfg(windows)]
    power_counter: isize,
    #[cfg(windows)]
    temp_hp_counter: isize,
    #[cfg(windows)]
    temp_counter: isize,
}

impl Default for EnergyThermalCollector {
    fn default() -> Self {
        Self::new()
    }
}

impl EnergyThermalCollector {
    #[cfg(windows)]
    pub fn new() -> Self {
        use windows::core::w;
        use windows::Win32::System::Performance::{
            PdhAddEnglishCounterW, PdhCollectQueryData, PdhOpenQueryW,
        };

        let mut query = 0isize;
        let mut power_counter = 0isize;
        let mut temp_hp_counter = 0isize;
        let mut temp_counter = 0isize;

        unsafe {
            if PdhOpenQueryW(None, 0, &mut query) != 0 {
                return Self {
                    query: 0,
                    power_counter: 0,
                    temp_hp_counter: 0,
                    temp_counter: 0,
                };
            }
            let _ = PdhAddEnglishCounterW(
                query,
                w!(r"\Energy Meter(*)\Power"),
                0,
                &mut power_counter,
            );
            let _ = PdhAddEnglishCounterW(
                query,
                w!(r"\Thermal Zone Information(*)\High Precision Temperature"),
                0,
                &mut temp_hp_counter,
            );
            let _ = PdhAddEnglishCounterW(
                query,
                w!(r"\Thermal Zone Information(*)\Temperature"),
                0,
                &mut temp_counter,
            );
            let _ = PdhCollectQueryData(query);
        }

        Self {
            query,
            power_counter,
            temp_hp_counter,
            temp_counter,
        }
    }

    #[cfg(not(windows))]
    pub fn new() -> Self {
        Self {}
    }

    #[cfg(windows)]
    pub fn sample(&mut self) -> EnergyThermalSample {
        use windows::Win32::System::Performance::PdhCollectQueryData;

        let mut out = EnergyThermalSample::default();
        if self.query == 0 {
            return out;
        }
        unsafe {
            if PdhCollectQueryData(self.query) != 0 {
                return out;
            }
        }

        if self.power_counter != 0 {
            for (name, mw) in read_pdh_array(self.power_counter) {
                let lower = name.to_ascii_lowercase();
                if mw <= 0.0 || !mw.is_finite() {
                    continue;
                }
                match classify_rapl_instance(&lower) {
                    Some("pkg") => {
                        let w = mw / 1000.0;
                        if (0.1..=500.0).contains(&w) {
                            out.cpu_power_watts = Some(
                                out.cpu_power_watts.map_or(w, |prev| prev.max(w)),
                            );
                        }
                    }
                    Some("pp1") => {
                        let w = mw / 1000.0;
                        if (0.05..=300.0).contains(&w) {
                            out.igpu_power_watts = Some(
                                out.igpu_power_watts.map_or(w, |prev| prev.max(w)),
                            );
                        }
                    }
                    _ => {}
                }
            }
        }

        if self.temp_hp_counter != 0 {
            for (_name, raw) in read_pdh_array(self.temp_hp_counter) {
                if let Some(c) = decikelvin_to_celsius(raw) {
                    out.thermal_zone_c = Some(out.thermal_zone_c.map_or(c, |prev| prev.max(c)));
                }
            }
        }

        if out.thermal_zone_c.is_none() && self.temp_counter != 0 {
            for (_name, raw) in read_pdh_array(self.temp_counter) {
                if let Some(c) = kelvin_to_celsius(raw) {
                    out.thermal_zone_c = Some(out.thermal_zone_c.map_or(c, |prev| prev.max(c)));
                }
            }
        }

        out
    }

    #[cfg(not(windows))]
    pub fn sample(&mut self) -> EnergyThermalSample {
        EnergyThermalSample::default()
    }
}

#[cfg(windows)]
fn read_pdh_array(counter: isize) -> Vec<(String, f64)> {
    use windows::Win32::System::Performance::{
        PdhGetFormattedCounterArrayW, PDH_FMT_COUNTERVALUE_ITEM_W, PDH_FMT_DOUBLE, PDH_MORE_DATA,
    };

    unsafe {
        let mut buf_size = 0u32;
        let mut item_count = 0u32;
        let status = PdhGetFormattedCounterArrayW(
            counter,
            PDH_FMT_DOUBLE,
            &mut buf_size,
            &mut item_count,
            None,
        );
        if status != PDH_MORE_DATA || buf_size == 0 {
            return Vec::new();
        }
        let mut buf = vec![0u8; buf_size as usize];
        let status = PdhGetFormattedCounterArrayW(
            counter,
            PDH_FMT_DOUBLE,
            &mut buf_size,
            &mut item_count,
            Some(buf.as_mut_ptr() as *mut PDH_FMT_COUNTERVALUE_ITEM_W),
        );
        if status != 0 {
            return Vec::new();
        }
        let items = std::slice::from_raw_parts(
            buf.as_ptr() as *const PDH_FMT_COUNTERVALUE_ITEM_W,
            item_count as usize,
        );
        items
            .iter()
            .filter_map(|item| {
                let name = if item.szName.is_null() {
                    String::new()
                } else {
                    item.szName.to_string().ok().unwrap_or_default()
                };
                let val = item.FmtValue.Anonymous.doubleValue;
                val.is_finite().then_some((name, val))
            })
            .collect()
    }
}

#[cfg(windows)]
impl Drop for EnergyThermalCollector {
    fn drop(&mut self) {
        if self.query != 0 {
            unsafe {
                let _ = windows::Win32::System::Performance::PdhCloseQuery(self.query);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn converts_decikelvin_and_kelvin_and_rejects_invalid_values() {
        let c = decikelvin_to_celsius(3010.0).expect("valid");
        assert!((c - 27.85).abs() < 0.01);
        assert_eq!(decikelvin_to_celsius(0.0), None);
        assert_eq!(decikelvin_to_celsius(-100.0), None);
        assert_eq!(decikelvin_to_celsius(9999.0), None);

        let k = kelvin_to_celsius(301.0).expect("valid");
        assert!((k - 27.85).abs() < 0.01);
        assert_eq!(kelvin_to_celsius(0.0), None);
    }

    #[test]
    fn classifies_rapl_instances_correctly() {
        assert_eq!(classify_rapl_instance("rapl_package0_pkg"), Some("pkg"));
        assert_eq!(classify_rapl_instance("rapl_package0_pp1"), Some("pp1"));
        assert_eq!(classify_rapl_instance("rapl_package0_dram"), None);
        assert_eq!(classify_rapl_instance("_total"), None);
    }
}
