// ===== DEPENDENCIES / IMPORTS =====
use crate::sensors::types::{SensorAvailability, SensorReading, SensorSource};
use std::time::Instant;

// ===== CORE LOGIC =====
/// Pure frame-rate calculator with sanity bounds and wrap/reset protection.
pub fn compute_fps(prev_frames: u64, curr_frames: u64, elapsed_secs: f64) -> Option<f64> {
    if !elapsed_secs.is_finite() || elapsed_secs <= 0.05 || curr_frames < prev_frames {
        return None;
    }
    let delta = curr_frames - prev_frames;
    Some(((delta as f64) / elapsed_secs).clamp(0.0, 500.0))
}

/// Zero-admin desktop compositor frame-rate collector using Win32 DWM timing info.
/// Note: reports compositor presentation rate rather than injecting into game processes.
pub struct FpsCollector {
    last_sample: Option<(u64, Instant)>,
}

impl Default for FpsCollector {
    fn default() -> Self {
        Self::new()
    }
}

impl FpsCollector {
    pub fn new() -> Self {
        Self { last_sample: None }
    }

    pub fn collect(&mut self) -> SensorReading<f64> {
        let Some(curr_frames) = read_dwm_frame_count() else {
            return SensorReading::missing(
                "FPS",
                SensorAvailability::Unavailable,
                SensorSource::Win32Api,
                Some("DWM composition timing unavailable".into()),
            );
        };
        let now = Instant::now();
        let prev = self.last_sample.replace((curr_frames, now));
        match prev {
            Some((prev_frames, prev_time)) => {
                let elapsed = now.duration_since(prev_time).as_secs_f64();
                match compute_fps(prev_frames, curr_frames, elapsed) {
                    Some(fps) => SensorReading::ok(fps, "FPS", SensorSource::Win32Api),
                    None => SensorReading::missing(
                        "FPS",
                        SensorAvailability::TemporarilyFailed,
                        SensorSource::Win32Api,
                        Some("Insufficient frame delta".into()),
                    ),
                }
            }
            None => SensorReading::missing(
                "FPS",
                SensorAvailability::Unavailable,
                SensorSource::Win32Api,
                Some("Priming compositor frame counter".into()),
            ),
        }
    }
}

#[cfg(windows)]
fn read_dwm_frame_count() -> Option<u64> {
    use windows::Win32::Graphics::Dwm::{DwmGetCompositionTimingInfo, DWM_TIMING_INFO};

    let mut info = DWM_TIMING_INFO {
        cbSize: std::mem::size_of::<DWM_TIMING_INFO>() as u32,
        ..Default::default()
    };
    unsafe {
        if DwmGetCompositionTimingInfo(None, &mut info).is_ok() {
            // On Windows 11 with hwnd=None, cFramesDisplayed/cFramesComplete remain 0
            // while cFrame and cRefresh advance with compositor frames.
            if info.cFrame > 0 {
                return Some(info.cFrame);
            }
            if info.cRefresh > 0 {
                return Some(info.cRefresh);
            }
            if info.cFramesDisplayed > 0 {
                return Some(info.cFramesDisplayed);
            }
            if info.cFrameComplete > 0 {
                return Some(info.cFrameComplete);
            }
        }
    }
    None
}

#[cfg(not(windows))]
fn read_dwm_frame_count() -> Option<u64> {
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compute_fps_handles_normal_rates_zero_elapsed_clamp_and_reset() {
        assert_eq!(compute_fps(100, 160, 1.0), Some(60.0));
        assert_eq!(compute_fps(0, 288, 2.0), Some(144.0));
        assert_eq!(compute_fps(100, 200, 0.0), None);
        assert_eq!(compute_fps(100, 200, 0.01), None);
        assert_eq!(compute_fps(500, 100, 1.0), None);
        assert_eq!(compute_fps(0, 1000, 1.0), Some(500.0));
    }
}
