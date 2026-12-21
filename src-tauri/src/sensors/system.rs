// ===== DEPENDENCIES / IMPORTS =====
use crate::sensors::types::{SensorAvailability, SensorReading, SensorSource, SystemInfoMetrics};
use sysinfo::System;

// ===== CORE LOGIC =====
pub struct SystemInfoCollector {
    os_version: String,
}

impl SystemInfoCollector {
    pub fn new() -> Self {
        let name = System::name().unwrap_or_else(|| "Windows".into());
        let ver = System::os_version().unwrap_or_else(|| "Unknown".into());
        Self {
            os_version: format!("{name} {ver}"),
        }
    }

    pub fn collect(&self) -> SystemInfoMetrics {
        let uptime_seconds = read_uptime_seconds();
        let (battery_pct, charging, power_mode, battery_time_remaining_secs) = read_power_status();
        let (battery_rate_watts, battery_remaining_wh, battery_max_wh) = read_battery_details();

        SystemInfoMetrics {
            os_version: self.os_version.clone(),
            uptime_seconds,
            battery_pct,
            charging,
            power_mode,
            fan_speed_rpm: SensorReading::missing(
                "RPM",
                SensorAvailability::Unavailable,
                SensorSource::LibreHardwareMonitor,
                Some("Requires optional LibreHardwareMonitor bridge".into()),
            ),
            ping_ms: SensorReading::missing(
                "ms",
                SensorAvailability::Unavailable,
                SensorSource::Win32Api,
                Some("Ping monitoring disabled".into()),
            ),
            fps: SensorReading::missing(
                "FPS",
                SensorAvailability::Unavailable,
                SensorSource::Win32Api,
                Some("Waiting for frame counter".into()),
            ),
            battery_time_remaining_secs,
            battery_rate_watts,
            battery_remaining_wh,
            battery_max_wh,
        }
    }
}

/// Pure parser converting Win32 `SYSTEM_BATTERY_STATE` raw units (mW / mWh) into watts / Wh.
pub fn parse_battery_state(
    present: bool,
    rate_mw: i32,
    remaining_mwh: u32,
    max_mwh: u32,
) -> (SensorReading<f64>, SensorReading<f64>, SensorReading<f64>) {
    if !present {
        return (
            SensorReading::missing(
                "W",
                SensorAvailability::Unsupported,
                SensorSource::Win32Api,
                Some("No battery detected".into()),
            ),
            SensorReading::missing(
                "Wh",
                SensorAvailability::Unsupported,
                SensorSource::Win32Api,
                Some("No battery detected".into()),
            ),
            SensorReading::missing(
                "Wh",
                SensorAvailability::Unsupported,
                SensorSource::Win32Api,
                Some("No battery detected".into()),
            ),
        );
    }

    let rate = if rate_mw == i32::MIN || rate_mw == 0 {
        SensorReading::missing("W", SensorAvailability::Unavailable, SensorSource::Win32Api, None)
    } else {
        SensorReading::ok(rate_mw as f64 / 1000.0, "W", SensorSource::Win32Api)
    };

    let rem = if remaining_mwh > 0 {
        SensorReading::ok(remaining_mwh as f64 / 1000.0, "Wh", SensorSource::Win32Api)
    } else {
        SensorReading::missing("Wh", SensorAvailability::Unavailable, SensorSource::Win32Api, None)
    };

    let max = if max_mwh > 0 {
        SensorReading::ok(max_mwh as f64 / 1000.0, "Wh", SensorSource::Win32Api)
    } else {
        SensorReading::missing("Wh", SensorAvailability::Unavailable, SensorSource::Win32Api, None)
    };

    (rate, rem, max)
}

#[cfg(windows)]
fn read_uptime_seconds() -> u64 {
    use windows::Win32::System::SystemInformation::GetTickCount64;
    unsafe { GetTickCount64() / 1000 }
}

#[cfg(not(windows))]
fn read_uptime_seconds() -> u64 {
    System::uptime()
}

#[cfg(windows)]
fn read_power_status() -> (
    SensorReading<f64>,
    SensorReading<bool>,
    String,
    SensorReading<u64>,
) {
    use windows::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};

    let mut status = SYSTEM_POWER_STATUS::default();
    if unsafe { GetSystemPowerStatus(&mut status) }.is_err() {
        return (
            SensorReading::missing("%", SensorAvailability::Unavailable, SensorSource::Win32Api, None),
            SensorReading::missing("", SensorAvailability::Unavailable, SensorSource::Win32Api, None),
            "Unknown".into(),
            SensorReading::missing("s", SensorAvailability::Unavailable, SensorSource::Win32Api, None),
        );
    }

    let no_battery = (status.BatteryFlag & 128) != 0 || status.BatteryLifePercent == 255;
    let battery_pct = if no_battery {
        SensorReading::missing(
            "%",
            SensorAvailability::Unsupported,
            SensorSource::Win32Api,
            Some("No battery detected".into()),
        )
    } else {
        SensorReading::ok(status.BatteryLifePercent as f64, "%", SensorSource::Win32Api)
    };

    let is_ac = status.ACLineStatus == 1;
    let is_charging = (status.BatteryFlag & 8) != 0 || (is_ac && !no_battery);
    let charging = SensorReading::ok(is_charging, "", SensorSource::Win32Api);

    let time_rem = if no_battery {
        SensorReading::missing("s", SensorAvailability::Unsupported, SensorSource::Win32Api, None)
    } else if status.BatteryLifeTime != u32::MAX && status.BatteryLifeTime > 0 {
        SensorReading::ok(status.BatteryLifeTime as u64, "s", SensorSource::Win32Api)
    } else {
        SensorReading::missing("s", SensorAvailability::Unavailable, SensorSource::Win32Api, None)
    };

    let mode = if status.SystemStatusFlag == 1 {
        "Battery Saver".into()
    } else if is_ac {
        "AC Power".into()
    } else {
        "Balanced".into()
    };

    (battery_pct, charging, mode, time_rem)
}

#[cfg(not(windows))]
fn read_power_status() -> (
    SensorReading<f64>,
    SensorReading<bool>,
    String,
    SensorReading<u64>,
) {
    (
        SensorReading::missing("%", SensorAvailability::Unsupported, SensorSource::Win32Api, None),
        SensorReading::missing("", SensorAvailability::Unsupported, SensorSource::Win32Api, None),
        "Unknown".into(),
        SensorReading::missing("s", SensorAvailability::Unsupported, SensorSource::Win32Api, None),
    )
}

#[cfg(windows)]
fn read_battery_details() -> (SensorReading<f64>, SensorReading<f64>, SensorReading<f64>) {
    use windows::Win32::System::Power::{
        CallNtPowerInformation, SystemBatteryState, SYSTEM_BATTERY_STATE,
    };

    let mut state = SYSTEM_BATTERY_STATE::default();
    let status = unsafe {
        CallNtPowerInformation(
            SystemBatteryState,
            None,
            0,
            Some(&mut state as *mut _ as *mut _),
            std::mem::size_of::<SYSTEM_BATTERY_STATE>() as u32,
        )
    };
    if status.0 != 0 {
        return (
            SensorReading::missing("W", SensorAvailability::Unavailable, SensorSource::Win32Api, None),
            SensorReading::missing("Wh", SensorAvailability::Unavailable, SensorSource::Win32Api, None),
            SensorReading::missing("Wh", SensorAvailability::Unavailable, SensorSource::Win32Api, None),
        );
    }

    parse_battery_state(
        state.BatteryPresent.as_bool(),
        state.Rate as i32,
        state.RemainingCapacity,
        state.MaxCapacity,
    )
}

#[cfg(not(windows))]
fn read_battery_details() -> (SensorReading<f64>, SensorReading<f64>, SensorReading<f64>) {
    parse_battery_state(false, 0, 0, 0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_battery_state_converts_mw_and_mwh_and_marks_desktop_unsupported() {
        let (rate_no, rem_no, max_no) = parse_battery_state(false, 0, 0, 0);
        assert_eq!(rate_no.availability, SensorAvailability::Unsupported);
        assert_eq!(rem_no.availability, SensorAvailability::Unsupported);
        assert_eq!(max_no.availability, SensorAvailability::Unsupported);

        let (rate_chg, rem, max) = parse_battery_state(true, 38_500, 47_600, 56_000);
        assert_eq!(rate_chg.value, Some(38.5));
        assert_eq!(rem.value, Some(47.6));
        assert_eq!(max.value, Some(56.0));

        let (rate_dis, _, _) = parse_battery_state(true, -14_250, 20_000, 50_000);
        assert_eq!(rate_dis.value, Some(-14.25));

        let (rate_idle, _, _) = parse_battery_state(true, i32::MIN, 50_000, 50_000);
        assert!(rate_idle.value.is_none());
        assert_eq!(rate_idle.availability, SensorAvailability::Unavailable);
    }
}
