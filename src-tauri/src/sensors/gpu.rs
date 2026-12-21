// ===== DEPENDENCIES / IMPORTS =====
use crate::sensors::types::{GpuMetrics, SensorAvailability, SensorReading, SensorSource};

// ===== TYPES / ENUMS / INTERFACES =====
#[derive(Debug, Clone)]
struct AdapterInfo {
    index: usize,
    name: String,
    vendor: String,
    vendor_id: u32,
    dedicated_vram_bytes: u64,
    shared_memory_bytes: u64,
}

#[cfg(windows)]
struct NvmlHandle {
    _lib: libloading::Library,
    device: *mut std::ffi::c_void,
    get_util: unsafe extern "C" fn(*mut std::ffi::c_void, *mut NvmlUtilization) -> i32,
    get_temp: unsafe extern "C" fn(*mut std::ffi::c_void, i32, *mut u32) -> i32,
    get_mem: unsafe extern "C" fn(*mut std::ffi::c_void, *mut NvmlMemory) -> i32,
    get_clock: unsafe extern "C" fn(*mut std::ffi::c_void, i32, *mut u32) -> i32,
    get_power: unsafe extern "C" fn(*mut std::ffi::c_void, *mut u32) -> i32,
    get_fan: unsafe extern "C" fn(*mut std::ffi::c_void, *mut u32) -> i32,
}

#[cfg(windows)]
unsafe impl Send for NvmlHandle {}
#[cfg(windows)]
unsafe impl Sync for NvmlHandle {}

#[cfg(windows)]
#[repr(C)]
struct NvmlUtilization {
    gpu: u32,
    memory: u32,
}

#[cfg(windows)]
#[repr(C)]
struct NvmlMemory {
    total: u64,
    free: u64,
    used: u64,
}

// ===== CORE LOGIC =====
pub struct GpuCollector {
    adapters: Vec<AdapterInfo>,
    #[cfg(windows)]
    nvml: Option<NvmlHandle>,
    #[cfg(windows)]
    pdh_gpu_util: Option<PdhGpuCounter>,
}

impl GpuCollector {
    pub fn new() -> Self {
        let mut collector = Self {
            adapters: Vec::new(),
            #[cfg(windows)]
            nvml: try_load_nvml(),
            #[cfg(windows)]
            pdh_gpu_util: PdhGpuCounter::new(),
        };
        collector.refresh_topology();
        collector
    }

    pub fn refresh_topology(&mut self) {
        self.adapters = enumerate_dxgi_adapters();
    }

    pub fn collect(&mut self) -> Vec<GpuMetrics> {
        if self.adapters.is_empty() {
            return Vec::new();
        }

        #[cfg(windows)]
        let pdh_total_util = self
            .pdh_gpu_util
            .as_mut()
            .and_then(|c| c.sample_total_utilization());
        #[cfg(not(windows))]
        let pdh_total_util: Option<f64> = None;

        self.adapters
            .iter()
            .map(|adapter| {
                let mut m = GpuMetrics {
                    index: adapter.index,
                    name: adapter.name.clone(),
                    vendor: adapter.vendor.clone(),
                    utilization: SensorReading::missing(
                        "%",
                        SensorAvailability::Unavailable,
                        SensorSource::Pdh,
                        None,
                    ),
                    temperature_c: SensorReading::missing(
                        "°C",
                        SensorAvailability::Unavailable,
                        SensorSource::LibreHardwareMonitor,
                        Some("Thermal sensor unavailable without NVML/LHM".into()),
                    ),
                    memory_utilization: SensorReading::missing(
                        "%",
                        SensorAvailability::Unavailable,
                        SensorSource::Dxgi,
                        None,
                    ),
                    vram_used_bytes: SensorReading::missing(
                        "B",
                        SensorAvailability::Unavailable,
                        SensorSource::Dxgi,
                        None,
                    ),
                    vram_total_bytes: if adapter.dedicated_vram_bytes > 0 {
                        SensorReading::ok(adapter.dedicated_vram_bytes, "B", SensorSource::Dxgi)
                    } else {
                        SensorReading::missing("B", SensorAvailability::Unavailable, SensorSource::Dxgi, None)
                    },
                    shared_memory_bytes: SensorReading::ok(
                        adapter.shared_memory_bytes,
                        "B",
                        SensorSource::Dxgi,
                    ),
                    core_clock_mhz: SensorReading::missing(
                        "MHz",
                        SensorAvailability::Unavailable,
                        SensorSource::Nvml,
                        None,
                    ),
                    memory_clock_mhz: SensorReading::missing(
                        "MHz",
                        SensorAvailability::Unavailable,
                        SensorSource::Nvml,
                        None,
                    ),
                    power_watts: SensorReading::missing(
                        "W",
                        SensorAvailability::Unavailable,
                        SensorSource::Nvml,
                        None,
                    ),
                    fan_speed_pct: SensorReading::missing(
                        "%",
                        SensorAvailability::Unsupported,
                        SensorSource::Nvml,
                        None,
                    ),
                };

                #[cfg(windows)]
                if adapter.vendor_id == 0x10DE {
                    if let Some(ref nvml) = self.nvml {
                        apply_nvml_readings(&mut m, nvml);
                        return m;
                    }
                }

                // Fallback for Intel/AMD or NVIDIA without NVML: use Windows PDH GPU Engine counter.
                if adapter.index == 0 {
                    if let Some(util) = pdh_total_util {
                        m.utilization = SensorReading::ok(util.clamp(0.0, 100.0), "%", SensorSource::Pdh);
                    }
                }

                m
            })
            .collect()
    }
}

fn vendor_name(vendor_id: u32) -> &'static str {
    match vendor_id {
        0x10DE => "NVIDIA",
        0x1002 | 0x1022 => "AMD",
        0x8086 => "Intel",
        _ => "Unknown",
    }
}

#[cfg(windows)]
fn enumerate_dxgi_adapters() -> Vec<AdapterInfo> {
    use windows::Win32::Graphics::Dxgi::{
        CreateDXGIFactory1, IDXGIFactory1, DXGI_ADAPTER_FLAG_SOFTWARE,
    };

    let Ok(factory) = (unsafe { CreateDXGIFactory1::<IDXGIFactory1>() }) else {
        return Vec::new();
    };

    let mut result = Vec::new();
    let mut idx = 0u32;
    loop {
        let Ok(adapter) = (unsafe { factory.EnumAdapters1(idx) }) else {
            break;
        };
        idx += 1;
        let Ok(desc) = (unsafe { adapter.GetDesc1() }) else {
            continue;
        };
        if (desc.Flags & DXGI_ADAPTER_FLAG_SOFTWARE.0 as u32) != 0 {
            continue;
        }
        let end = desc
            .Description
            .iter()
            .position(|&c| c == 0)
            .unwrap_or(desc.Description.len());
        let name = String::from_utf16_lossy(&desc.Description[..end])
            .trim()
            .to_string();

        result.push(AdapterInfo {
            index: result.len(),
            name,
            vendor: vendor_name(desc.VendorId).into(),
            vendor_id: desc.VendorId,
            dedicated_vram_bytes: desc.DedicatedVideoMemory as u64,
            shared_memory_bytes: desc.SharedSystemMemory as u64,
        });
    }
    result
}

#[cfg(not(windows))]
fn enumerate_dxgi_adapters() -> Vec<AdapterInfo> {
    Vec::new()
}

#[cfg(windows)]
fn try_load_nvml() -> Option<NvmlHandle> {
    unsafe {
        let lib = libloading::Library::new("nvml.dll").ok()?;
        let init: libloading::Symbol<unsafe extern "C" fn() -> i32> =
            lib.get(b"nvmlInit_v2\0").ok()?;
        if init() != 0 {
            return None;
        }
        let get_handle: libloading::Symbol<
            unsafe extern "C" fn(u32, *mut *mut std::ffi::c_void) -> i32,
        > = lib.get(b"nvmlDeviceGetHandleByIndex_v2\0").ok()?;
        let mut dev: *mut std::ffi::c_void = std::ptr::null_mut();
        if get_handle(0, &mut dev) != 0 || dev.is_null() {
            return None;
        }

        let get_util = *lib.get::<unsafe extern "C" fn(*mut std::ffi::c_void, *mut NvmlUtilization) -> i32>(
            b"nvmlDeviceGetUtilizationRates\0",
        ).ok()?;
        let get_temp = *lib.get::<unsafe extern "C" fn(*mut std::ffi::c_void, i32, *mut u32) -> i32>(
            b"nvmlDeviceGetTemperature\0",
        ).ok()?;
        let get_mem = *lib.get::<unsafe extern "C" fn(*mut std::ffi::c_void, *mut NvmlMemory) -> i32>(
            b"nvmlDeviceGetMemoryInfo\0",
        ).ok()?;
        let get_clock = *lib.get::<unsafe extern "C" fn(*mut std::ffi::c_void, i32, *mut u32) -> i32>(
            b"nvmlDeviceGetClockInfo\0",
        ).ok()?;
        let get_power = *lib.get::<unsafe extern "C" fn(*mut std::ffi::c_void, *mut u32) -> i32>(
            b"nvmlDeviceGetPowerUsage\0",
        ).ok()?;
        let get_fan = *lib.get::<unsafe extern "C" fn(*mut std::ffi::c_void, *mut u32) -> i32>(
            b"nvmlDeviceGetFanSpeed\0",
        ).ok()?;

        Some(NvmlHandle {
            _lib: lib,
            device: dev,
            get_util,
            get_temp,
            get_mem,
            get_clock,
            get_power,
            get_fan,
        })
    }
}

#[cfg(windows)]
fn apply_nvml_readings(m: &mut GpuMetrics, nvml: &NvmlHandle) {
    unsafe {
        let mut util = NvmlUtilization { gpu: 0, memory: 0 };
        if (nvml.get_util)(nvml.device, &mut util) == 0 {
            m.utilization = SensorReading::ok(util.gpu as f64, "%", SensorSource::Nvml);
            m.memory_utilization = SensorReading::ok(util.memory as f64, "%", SensorSource::Nvml);
        }

        let mut temp = 0u32;
        if (nvml.get_temp)(nvml.device, 0, &mut temp) == 0 {
            m.temperature_c = SensorReading::ok(temp as f64, "°C", SensorSource::Nvml);
        }

        let mut mem = NvmlMemory { total: 0, free: 0, used: 0 };
        if (nvml.get_mem)(nvml.device, &mut mem) == 0 && mem.total > 0 {
            m.vram_used_bytes = SensorReading::ok(mem.used, "B", SensorSource::Nvml);
            m.vram_total_bytes = SensorReading::ok(mem.total, "B", SensorSource::Nvml);
        }

        let mut core_clk = 0u32;
        if (nvml.get_clock)(nvml.device, 0, &mut core_clk) == 0 {
            m.core_clock_mhz = SensorReading::ok(core_clk as f64, "MHz", SensorSource::Nvml);
        }

        let mut mem_clk = 0u32;
        if (nvml.get_clock)(nvml.device, 2, &mut mem_clk) == 0 {
            m.memory_clock_mhz = SensorReading::ok(mem_clk as f64, "MHz", SensorSource::Nvml);
        }

        let mut power_mw = 0u32;
        if (nvml.get_power)(nvml.device, &mut power_mw) == 0 {
            m.power_watts = SensorReading::ok(power_mw as f64 / 1000.0, "W", SensorSource::Nvml);
        }

        let mut fan = 0u32;
        if (nvml.get_fan)(nvml.device, &mut fan) == 0 {
            m.fan_speed_pct = SensorReading::ok(fan as f64, "%", SensorSource::Nvml);
        }
    }
}

#[cfg(windows)]
struct PdhGpuCounter {
    query: isize,
    counter: isize,
    primed: bool,
}

#[cfg(windows)]
impl PdhGpuCounter {
    fn new() -> Option<Self> {
        use windows::core::w;
        use windows::Win32::System::Performance::{
            PdhAddEnglishCounterW, PdhCollectQueryData, PdhOpenQueryW,
        };

        let mut query = 0isize;
        let mut counter = 0isize;
        unsafe {
            if PdhOpenQueryW(None, 0, &mut query) != 0 {
                return None;
            }
            let path = w!(r"\GPU Engine(*engtype_3D)\Utilization Percentage");
            if PdhAddEnglishCounterW(query, path, 0, &mut counter) != 0 {
                let _ = windows::Win32::System::Performance::PdhCloseQuery(query);
                return None;
            }
            let _ = PdhCollectQueryData(query);
        }
        Some(Self {
            query,
            counter,
            primed: true,
        })
    }

    fn sample_total_utilization(&mut self) -> Option<f64> {
        use windows::Win32::System::Performance::{
            PdhCollectQueryData, PdhGetFormattedCounterArrayW, PDH_FMT_COUNTERVALUE_ITEM_W,
            PDH_FMT_DOUBLE, PDH_MORE_DATA,
        };

        if !self.primed {
            return None;
        }
        unsafe {
            if PdhCollectQueryData(self.query) != 0 {
                return None;
            }
            let mut buf_size = 0u32;
            let mut item_count = 0u32;
            let status = PdhGetFormattedCounterArrayW(
                self.counter,
                PDH_FMT_DOUBLE,
                &mut buf_size,
                &mut item_count,
                None,
            );
            if status != PDH_MORE_DATA || buf_size == 0 {
                return None;
            }
            let mut buf = vec![0u8; buf_size as usize];
            let status = PdhGetFormattedCounterArrayW(
                self.counter,
                PDH_FMT_DOUBLE,
                &mut buf_size,
                &mut item_count,
                Some(buf.as_mut_ptr() as *mut PDH_FMT_COUNTERVALUE_ITEM_W),
            );
            if status != 0 {
                return None;
            }
            let items = std::slice::from_raw_parts(
                buf.as_ptr() as *const PDH_FMT_COUNTERVALUE_ITEM_W,
                item_count as usize,
            );
            let total: f64 = items
                .iter()
                .map(|i| i.FmtValue.Anonymous.doubleValue)
                .filter(|v| v.is_finite() && *v >= 0.0)
                .sum();
            Some(total.clamp(0.0, 100.0))
        }
    }
}

#[cfg(windows)]
impl Drop for PdhGpuCounter {
    fn drop(&mut self) {
        unsafe {
            let _ = windows::Win32::System::Performance::PdhCloseQuery(self.query);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn vendor_name_and_dxgi_gpu_enumeration_never_panic() {
        assert_eq!(vendor_name(0x10DE), "NVIDIA");
        assert_eq!(vendor_name(0x1002), "AMD");
        assert_eq!(vendor_name(0x1022), "AMD");
        assert_eq!(vendor_name(0x8086), "Intel");
        assert_eq!(vendor_name(0x9999), "Unknown");

        let mut collector = GpuCollector::new();
        let _gpus = collector.collect();
    }
}
