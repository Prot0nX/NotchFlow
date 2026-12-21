// ===== DEPENDENCIES / IMPORTS =====
use crate::sensors::types::{
    CpuMetrics, GpuMetrics, NetworkInterfaceMetrics, RamMetrics, StorageDriveMetrics,
    SystemInfoMetrics,
};

// ===== TYPES / ENUMS / INTERFACES =====
/// Modular boundary isolating hardware collection backends (OS APIs, DXGI, NVML, LHM, Demo).
pub trait HardwareCollector: Send + Sync {
    fn collect_cpu_and_ram(&mut self) -> (CpuMetrics, RamMetrics);
    fn collect_gpus(&mut self) -> Vec<GpuMetrics>;
    fn collect_network(&mut self) -> Vec<NetworkInterfaceMetrics>;
    fn collect_storage(&mut self) -> Vec<StorageDriveMetrics>;
    fn collect_system(&mut self) -> SystemInfoMetrics;
    fn refresh_topology(&mut self) {}
}
