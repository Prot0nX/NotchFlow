// ===== DEPENDENCIES / IMPORTS =====
use crate::sensors::types::{SensorAvailability, SensorReading, SensorSource, StorageDriveMetrics};
use sysinfo::Disks;

// ===== CORE LOGIC =====
pub struct StorageCollector {
    disks: Disks,
    #[cfg(windows)]
    pdh_disk: Option<PdhDiskCounters>,
}

impl StorageCollector {
    pub fn new() -> Self {
        Self {
            disks: Disks::new_with_refreshed_list(),
            #[cfg(windows)]
            pdh_disk: PdhDiskCounters::new(),
        }
    }

    pub fn refresh_topology(&mut self) {
        self.disks.refresh(true);
    }

    pub fn collect(&mut self) -> Vec<StorageDriveMetrics> {
        self.disks.refresh(false);

        #[cfg(windows)]
        let (read_bps, write_bps, activity_pct) = self
            .pdh_disk
            .as_mut()
            .map(|c| c.sample())
            .unwrap_or((None, None, None));
        #[cfg(not(windows))]
        let (read_bps, write_bps, activity_pct): (Option<f64>, Option<f64>, Option<f64>) =
            (None, None, None);

        self.disks
            .iter()
            .enumerate()
            .map(|(idx, disk)| {
                let total = disk.total_space();
                let free = disk.available_space();
                let used = total.saturating_sub(free);
                let pct = if total > 0 {
                    (used as f64 / total as f64 * 100.0).clamp(0.0, 100.0)
                } else {
                    0.0
                };
                let mount = disk.mount_point().to_string_lossy().to_string();
                let name = disk.name().to_string_lossy().trim().to_string();
                let fs = disk.file_system().to_string_lossy().to_string();

                let read_sensor = if idx == 0 {
                    match read_bps {
                        Some(v) => SensorReading::ok(v, "B/s", SensorSource::Pdh),
                        None => SensorReading::missing("B/s", SensorAvailability::Unavailable, SensorSource::Pdh, None),
                    }
                } else {
                    SensorReading::missing("B/s", SensorAvailability::Unavailable, SensorSource::Pdh, None)
                };
                let write_sensor = if idx == 0 {
                    match write_bps {
                        Some(v) => SensorReading::ok(v, "B/s", SensorSource::Pdh),
                        None => SensorReading::missing("B/s", SensorAvailability::Unavailable, SensorSource::Pdh, None),
                    }
                } else {
                    SensorReading::missing("B/s", SensorAvailability::Unavailable, SensorSource::Pdh, None)
                };
                let activity_sensor = if idx == 0 {
                    match activity_pct {
                        Some(v) => SensorReading::ok(v.clamp(0.0, 100.0), "%", SensorSource::Pdh),
                        None => SensorReading::missing("%", SensorAvailability::Unavailable, SensorSource::Pdh, None),
                    }
                } else {
                    SensorReading::missing("%", SensorAvailability::Unavailable, SensorSource::Pdh, None)
                };

                StorageDriveMetrics {
                    mount_point: mount,
                    name: if name.is_empty() { "Local Disk".into() } else { name },
                    file_system: fs,
                    total_bytes: total,
                    used_bytes: used,
                    free_bytes: free,
                    usage_pct: SensorReading::ok(pct, "%", SensorSource::Sysinfo),
                    read_bps: read_sensor,
                    write_bps: write_sensor,
                    activity_pct: activity_sensor,
                    temperature_c: SensorReading::missing(
                        "°C",
                        SensorAvailability::Unavailable,
                        SensorSource::LibreHardwareMonitor,
                        Some("Requires optional LibreHardwareMonitor bridge".into()),
                    ),
                }
            })
            .collect()
    }
}

#[cfg(windows)]
struct PdhDiskCounters {
    query: isize,
    read_counter: isize,
    write_counter: isize,
    busy_counter: isize,
}

#[cfg(windows)]
impl PdhDiskCounters {
    fn new() -> Option<Self> {
        use windows::core::w;
        use windows::Win32::System::Performance::{
            PdhAddEnglishCounterW, PdhCloseQuery, PdhCollectQueryData, PdhOpenQueryW,
        };

        let mut query = 0isize;
        let mut read_counter = 0isize;
        let mut write_counter = 0isize;
        let mut busy_counter = 0isize;

        unsafe {
            if PdhOpenQueryW(None, 0, &mut query) != 0 {
                return None;
            }
            let r_ok = PdhAddEnglishCounterW(
                query,
                w!(r"\LogicalDisk(_Total)\Disk Read Bytes/sec"),
                0,
                &mut read_counter,
            ) == 0;
            let w_ok = PdhAddEnglishCounterW(
                query,
                w!(r"\LogicalDisk(_Total)\Disk Write Bytes/sec"),
                0,
                &mut write_counter,
            ) == 0;
            let b_ok = PdhAddEnglishCounterW(
                query,
                w!(r"\LogicalDisk(_Total)\% Disk Time"),
                0,
                &mut busy_counter,
            ) == 0;

            if !r_ok && !w_ok && !b_ok {
                let _ = PdhCloseQuery(query);
                return None;
            }
            let _ = PdhCollectQueryData(query);
        }

        Some(Self {
            query,
            read_counter,
            write_counter,
            busy_counter,
        })
    }

    fn read_double(counter: isize) -> Option<f64> {
        use windows::Win32::System::Performance::{
            PdhGetFormattedCounterValue, PDH_FMT_COUNTERVALUE, PDH_FMT_DOUBLE,
        };
        if counter == 0 {
            return None;
        }
        let mut val = PDH_FMT_COUNTERVALUE::default();
        unsafe {
            if PdhGetFormattedCounterValue(counter, PDH_FMT_DOUBLE, None, &mut val) == 0 {
                let v = val.Anonymous.doubleValue;
                if v.is_finite() && v >= 0.0 {
                    return Some(v);
                }
            }
        }
        None
    }

    fn sample(&mut self) -> (Option<f64>, Option<f64>, Option<f64>) {
        use windows::Win32::System::Performance::PdhCollectQueryData;
        unsafe {
            if PdhCollectQueryData(self.query) != 0 {
                return (None, None, None);
            }
        }
        (
            Self::read_double(self.read_counter),
            Self::read_double(self.write_counter),
            Self::read_double(self.busy_counter),
        )
    }
}

#[cfg(windows)]
impl Drop for PdhDiskCounters {
    fn drop(&mut self) {
        unsafe {
            let _ = windows::Win32::System::Performance::PdhCloseQuery(self.query);
        }
    }
}
