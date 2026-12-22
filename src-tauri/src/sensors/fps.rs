use crate::sensors::types::SensorReading;
#[cfg(not(windows))]
use crate::sensors::types::{SensorAvailability, SensorSource};
use std::collections::{HashMap, VecDeque};

const MEASURE_WINDOW_SECS: f64 = 1.0;
// ETW real-time ProcessTrace buffers can trail wall-clock QPC by ~1.5-2.5s on low-traffic desktops.
const STALE_AFTER_SECS: f64 = 3.5;
const ACTIVE_SPAN_MIN_SECS: f64 = 0.15;
const MAX_FPS_CLAMP: f64 = 1000.0;

pub fn compute_fps(prev_frames: u64, curr_frames: u64, elapsed_secs: f64) -> Option<f64> {
    if !elapsed_secs.is_finite() || elapsed_secs <= 0.05 || curr_frames < prev_frames {
        return None;
    }
    let delta = curr_frames - prev_frames;
    Some(((delta as f64) / elapsed_secs).clamp(0.0, 500.0))
}

/// Computes FPS over the trailing 1-second window ending at the newest timestamp,
/// returning 0.0 once the stream has been idle longer than `STALE_AFTER_SECS`.
pub fn compute_window_fps(timestamps: &VecDeque<f64>, now_secs: f64) -> f64 {
    let Some(&newest) = timestamps.back() else {
        return 0.0;
    };
    if now_secs - newest > STALE_AFTER_SECS {
        return 0.0;
    }

    let cutoff = newest - MEASURE_WINDOW_SECS;
    let mut first: Option<f64> = None;
    let mut count: usize = 0;

    for &ts in timestamps {
        if ts >= cutoff && ts <= newest + 0.05 {
            if first.is_none() {
                first = Some(ts);
            }
            count += 1;
        }
    }

    match (first, count) {
        (_, 0) => 0.0,
        (_, 1) => 1.0,
        (Some(oldest), n) => {
            let span = newest - oldest;
            let raw = if span >= ACTIVE_SPAN_MIN_SECS {
                ((n - 1) as f64) / span
            } else {
                (n as f64) / MEASURE_WINDOW_SECS
            };
            raw.clamp(0.0, MAX_FPS_CLAMP)
        }
        _ => 0.0,
    }
}

#[derive(Default)]
struct FrameTracker {
    per_pid: HashMap<u32, VecDeque<f64>>,
    dwm_frames: VecDeque<f64>,
}

impl FrameTracker {
    fn record_pid(&mut self, pid: u32, ts_secs: f64) {
        let entry = self.per_pid.entry(pid).or_default();
        entry.push_back(ts_secs);
        if entry.len() > 2000 {
            entry.pop_front();
        }
    }

    fn record_dwm(&mut self, ts_secs: f64) {
        self.dwm_frames.push_back(ts_secs);
        if self.dwm_frames.len() > 2000 {
            self.dwm_frames.pop_front();
        }
    }

    fn prune_and_sample(&mut self, now_secs: f64, fg_pid: Option<u32>, self_pid: u32) -> f64 {
        let cutoff = now_secs - (STALE_AFTER_SECS + MEASURE_WINDOW_SECS);

        self.per_pid.retain(|&pid, queue| {
            if pid == self_pid {
                return false;
            }
            while queue.front().is_some_and(|&ts| ts < cutoff) {
                queue.pop_front();
            }
            !queue.is_empty()
        });

        while self.dwm_frames.front().is_some_and(|&ts| ts < cutoff) {
            self.dwm_frames.pop_front();
        }

        if let Some(pid) = fg_pid {
            if pid != self_pid {
                if let Some(queue) = self.per_pid.get(&pid) {
                    let fg_fps = compute_window_fps(queue, now_secs);
                    if queue.len() >= 2 && fg_fps > 0.0 {
                        return fg_fps;
                    }
                }
            }
        }

        // Browsers and Electron apps present from a GPU child process whose PID differs
        // from the foreground window's main PID, so fall back to the most active presenter.
        let mut best_fps = 0.0_f64;
        for queue in self.per_pid.values() {
            let fps = compute_window_fps(queue, now_secs);
            if fps > best_fps {
                best_fps = fps;
            }
        }
        if best_fps > 0.0 {
            return best_fps;
        }

        if !self.dwm_frames.is_empty() {
            return compute_window_fps(&self.dwm_frames, now_secs);
        }

        0.0
    }
}

pub struct FpsCollector {
    #[cfg(windows)]
    backend: windows_impl::FpsBackend,
}

impl Default for FpsCollector {
    fn default() -> Self {
        Self::new()
    }
}

impl FpsCollector {
    pub fn new() -> Self {
        Self {
            #[cfg(windows)]
            backend: windows_impl::FpsBackend::Uninit,
        }
    }

    pub fn collect(&mut self) -> SensorReading<f64> {
        #[cfg(windows)]
        {
            self.backend.collect()
        }
        #[cfg(not(windows))]
        {
            SensorReading::missing(
                "FPS",
                SensorAvailability::Unsupported,
                SensorSource::Win32Api,
                Some("FPS monitoring is only supported on Windows".into()),
            )
        }
    }
}

#[cfg(windows)]
mod windows_impl {
    use super::{FrameTracker, MAX_FPS_CLAMP};
    use crate::sensors::types::{SensorAvailability, SensorReading, SensorSource};
    use std::ffi::c_void;
    use std::sync::{Arc, Mutex};
    use std::thread::{self, JoinHandle};
    use std::time::{Duration, Instant};
    use windows::core::{GUID, Interface, PCWSTR, PWSTR};
    use windows::Win32::Foundation::ERROR_SUCCESS;
    use windows::Win32::Graphics::Direct3D::{
        D3D_DRIVER_TYPE_HARDWARE, D3D_DRIVER_TYPE_WARP, D3D_FEATURE_LEVEL_11_0,
    };
    use windows::Win32::Graphics::Direct3D11::{
        D3D11CreateDevice, D3D11_CREATE_DEVICE_BGRA_SUPPORT, D3D11_SDK_VERSION, ID3D11Device,
    };
    use windows::Win32::Graphics::Dxgi::{
        IDXGIDevice, IDXGIOutput1, IDXGIOutputDuplication, DXGI_ERROR_ACCESS_LOST,
        DXGI_ERROR_WAIT_TIMEOUT, DXGI_OUTDUPL_FRAME_INFO,
    };
    use windows::Win32::System::Diagnostics::Etw::{
        CloseTrace, ControlTraceW, EnableTraceEx2, OpenTraceW, ProcessTrace, StartTraceW,
        CONTROLTRACE_HANDLE, EVENT_CONTROL_CODE_ENABLE_PROVIDER, EVENT_RECORD,
        EVENT_TRACE_CONTROL_FLUSH, EVENT_TRACE_CONTROL_STOP, EVENT_TRACE_LOGFILEW,
        EVENT_TRACE_PROPERTIES, EVENT_TRACE_REAL_TIME_MODE, PROCESS_TRACE_MODE_EVENT_RECORD,
        PROCESS_TRACE_MODE_RAW_TIMESTAMP, PROCESS_TRACE_MODE_REAL_TIME, TRACE_LEVEL_VERBOSE,
        WNODE_FLAG_TRACED_GUID,
    };
    use windows::Win32::System::Performance::{QueryPerformanceCounter, QueryPerformanceFrequency};
    use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId};

    const SESSION_NAME: &str = "NotchFlowFpsTrace";

    // Microsoft-Windows-DXGI {CA11C036-0102-4A2D-A6AD-F03CFED5D3C9}
    const DXGI_PROVIDER: GUID = GUID::from_u128(0xca11c036_0102_4a2d_a6ad_f03cfed5d3c9);
    // Microsoft-Windows-D3D9 {783ACA0A-790E-4D7F-8451-AA850511C6B9}
    const D3D9_PROVIDER: GUID = GUID::from_u128(0x783aca0a_790e_4d7f_8451_aa850511c6b9);
    // Microsoft-Windows-Dwm-Core {9E9BBA3C-2E38-40CB-99F4-9E8281425164}
    const DWM_CORE_PROVIDER: GUID = GUID::from_u128(0x9e9bba3c_2e38_40cb_99f4_9e8281425164);

    const DXGI_PRESENT_START: u16 = 42;
    const DXGI_PRESENT_MPO_START: u16 = 55;
    const D3D9_PRESENT_START: u16 = 1;
    const DWM_SCHEDULE_PRESENT_START: u16 = 46;

    struct EtwSharedState {
        tracker: Mutex<FrameTracker>,
        qpc_freq: f64,
    }

    pub(super) enum FpsBackend {
        Uninit,
        Etw(EtwSession),
        DxgiDupl(DxgiDuplCollector),
        Failed { next_retry: Instant, reason: String },
    }

    impl FpsBackend {
        pub(super) fn collect(&mut self) -> SensorReading<f64> {
            match self {
                FpsBackend::Uninit => {
                    *self = init_backend();
                    self.collect_ready()
                }
                FpsBackend::Failed { next_retry, reason } => {
                    if Instant::now() >= *next_retry {
                        *self = init_backend();
                        self.collect_ready()
                    } else {
                        SensorReading::missing(
                            "FPS",
                            SensorAvailability::Unavailable,
                            SensorSource::Win32Api,
                            Some(reason.clone()),
                        )
                    }
                }
                _ => self.collect_ready(),
            }
        }

        fn collect_ready(&mut self) -> SensorReading<f64> {
            match self {
                FpsBackend::Etw(session) => session.collect(),
                FpsBackend::DxgiDupl(dupl) => dupl.collect(),
                FpsBackend::Failed { reason, .. } => SensorReading::missing(
                    "FPS",
                    SensorAvailability::Unavailable,
                    SensorSource::Win32Api,
                    Some(reason.clone()),
                ),
                FpsBackend::Uninit => SensorReading::missing(
                    "FPS",
                    SensorAvailability::Unavailable,
                    SensorSource::Win32Api,
                    Some("FPS collector not initialized".into()),
                ),
            }
        }
    }

    fn init_backend() -> FpsBackend {
        match EtwSession::start() {
            Ok(session) => FpsBackend::Etw(session),
            Err(etw_err) => match DxgiDuplCollector::new() {
                Ok(dupl) => FpsBackend::DxgiDupl(dupl),
                Err(dupl_err) => FpsBackend::Failed {
                    next_retry: Instant::now() + Duration::from_secs(10),
                    reason: format!("ETW ({etw_err}) and DXGI duplication ({dupl_err}) unavailable"),
                },
            },
        }
    }

    fn qpc_frequency() -> f64 {
        let mut freq: i64 = 0;
        unsafe {
            let _ = QueryPerformanceFrequency(&mut freq);
        }
        if freq > 0 { freq as f64 } else { 10_000_000.0 }
    }

    fn qpc_now_secs(qpc_freq: f64) -> f64 {
        let mut counter: i64 = 0;
        unsafe {
            let _ = QueryPerformanceCounter(&mut counter);
        }
        (counter as f64) / qpc_freq
    }

    struct EtwPropsBuffer {
        buf: Vec<u8>,
        session_wide: Vec<u16>,
    }

    impl EtwPropsBuffer {
        fn new(session_name: &str) -> Self {
            let session_wide: Vec<u16> = session_name.encode_utf16().chain(Some(0)).collect();
            let props_size = std::mem::size_of::<EVENT_TRACE_PROPERTIES>();
            let name_bytes = session_wide.len() * std::mem::size_of::<u16>();
            let total_size = props_size + name_bytes;
            let mut buf = vec![0u8; total_size];

            unsafe {
                let props = buf.as_mut_ptr() as *mut EVENT_TRACE_PROPERTIES;
                (*props).Wnode.BufferSize = total_size as u32;
                (*props).Wnode.Flags = WNODE_FLAG_TRACED_GUID;
                (*props).Wnode.ClientContext = 1; // QPC clock resolution
                (*props).LogFileMode = EVENT_TRACE_REAL_TIME_MODE;
                (*props).LoggerNameOffset = props_size as u32;
                (*props).BufferSize = 4;
                (*props).MinimumBuffers = 2;
                (*props).MaximumBuffers = 8;
                (*props).FlushTimer = 1;

                let name_dst = buf.as_mut_ptr().add(props_size) as *mut u16;
                std::ptr::copy_nonoverlapping(session_wide.as_ptr(), name_dst, session_wide.len());
            }

            Self { buf, session_wide }
        }

        fn as_mut_ptr(&mut self) -> *mut EVENT_TRACE_PROPERTIES {
            self.buf.as_mut_ptr() as *mut EVENT_TRACE_PROPERTIES
        }

        fn name_pcwstr(&self) -> PCWSTR {
            PCWSTR(self.session_wide.as_ptr())
        }
    }

    pub(super) struct EtwSession {
        session_handle: CONTROLTRACE_HANDLE,
        state: Arc<EtwSharedState>,
        self_pid: u32,
        started_at: Instant,
        _worker: JoinHandle<()>,
    }

    // CONTROLTRACE_HANDLE is a plain u64 kernel handle; EtwSession is owned by the single sensor engine.
    unsafe impl Send for EtwSession {}

    impl EtwSession {
        fn start() -> Result<Self, String> {
            // Stop any orphaned session left by an unclean exit before starting a fresh one.
            stop_named_session(SESSION_NAME);

            let mut props = EtwPropsBuffer::new(SESSION_NAME);
            let mut session_handle = CONTROLTRACE_HANDLE::default();
            let err = unsafe {
                StartTraceW(&mut session_handle, props.name_pcwstr(), props.as_mut_ptr())
            };
            if err != ERROR_SUCCESS {
                return Err(format!("StartTraceW error {}", err.0));
            }

            let providers = [
                (DXGI_PROVIDER, 0x0000_0000_0000_0002u64),
                (D3D9_PROVIDER, u64::MAX),
                (DWM_CORE_PROVIDER, 0x0000_0000_0002_0000u64 | 0x0000_0000_0000_0008u64),
            ];
            for (guid, keyword) in providers {
                let enable_err = unsafe {
                    EnableTraceEx2(
                        session_handle,
                        &guid,
                        EVENT_CONTROL_CODE_ENABLE_PROVIDER.0,
                        TRACE_LEVEL_VERBOSE as u8,
                        keyword,
                        0,
                        0,
                        None,
                    )
                };
                if enable_err != ERROR_SUCCESS && guid == DXGI_PROVIDER {
                    stop_named_session(SESSION_NAME);
                    return Err(format!("EnableTraceEx2(DXGI) error {}", enable_err.0));
                }
            }

            let state = Arc::new(EtwSharedState {
                tracker: Mutex::new(FrameTracker::default()),
                qpc_freq: qpc_frequency(),
            });
            let worker_state = Arc::clone(&state);
            let worker = thread::Builder::new()
                .name("notchflow-fps-etw".into())
                .spawn(move || run_etw_consumer(worker_state))
                .map_err(|e| format!("spawn ETW thread: {e}"))?;

            Ok(Self {
                session_handle,
                state,
                self_pid: std::process::id(),
                started_at: Instant::now(),
                _worker: worker,
            })
        }

        fn collect(&self) -> SensorReading<f64> {
            if self.started_at.elapsed() < Duration::from_millis(250) {
                return SensorReading::missing(
                    "FPS",
                    SensorAvailability::Unavailable,
                    SensorSource::Win32Api,
                    Some("Priming ETW frame counter".into()),
                );
            }
            let mut flush_props = EtwPropsBuffer::new(SESSION_NAME);
            unsafe {
                let _ = ControlTraceW(
                    self.session_handle,
                    PCWSTR::null(),
                    flush_props.as_mut_ptr(),
                    EVENT_TRACE_CONTROL_FLUSH,
                );
            }
            let now_secs = qpc_now_secs(self.state.qpc_freq);
            let fg_pid = foreground_pid();
            let fps = {
                let mut guard = self.state.tracker.lock().unwrap_or_else(|e| e.into_inner());
                guard.prune_and_sample(now_secs, fg_pid, self.self_pid)
            };
            SensorReading::ok(fps, "FPS", SensorSource::Win32Api)
        }
    }

    impl Drop for EtwSession {
        fn drop(&mut self) {
            stop_named_session(SESSION_NAME);
        }
    }

    fn stop_named_session(name: &str) {
        let mut props = EtwPropsBuffer::new(name);
        unsafe {
            let _ = ControlTraceW(
                CONTROLTRACE_HANDLE::default(),
                props.name_pcwstr(),
                props.as_mut_ptr(),
                EVENT_TRACE_CONTROL_STOP,
            );
        }
    }

    fn run_etw_consumer(state: Arc<EtwSharedState>) {
        let mut session_wide: Vec<u16> = SESSION_NAME.encode_utf16().chain(Some(0)).collect();
        let ctx_ptr = Arc::into_raw(state) as *mut c_void;

        let mut logfile = EVENT_TRACE_LOGFILEW::default();
        logfile.LoggerName = PWSTR(session_wide.as_mut_ptr());
        logfile.Anonymous1.ProcessTraceMode = PROCESS_TRACE_MODE_REAL_TIME
            | PROCESS_TRACE_MODE_EVENT_RECORD
            | PROCESS_TRACE_MODE_RAW_TIMESTAMP;
        logfile.Anonymous2.EventRecordCallback = Some(etw_event_callback);
        logfile.Context = ctx_ptr;

        let trace_handle = unsafe { OpenTraceW(&mut logfile) };
        if trace_handle.Value != u64::MAX {
            let handles = [trace_handle];
            unsafe {
                let _ = ProcessTrace(&handles, None, None);
                let _ = CloseTrace(trace_handle);
            }
        }

        // Balance Arc::into_raw after ProcessTrace exits.
        unsafe {
            let _ = Arc::from_raw(ctx_ptr as *const EtwSharedState);
        }
    }

    unsafe extern "system" fn etw_event_callback(record: *mut EVENT_RECORD) {
        if record.is_null() {
            return;
        }
        let rec = &*record;
        if rec.UserContext.is_null() {
            return;
        }

        let provider = rec.EventHeader.ProviderId;
        let event_id = rec.EventHeader.EventDescriptor.Id;

        let is_dxgi_present = provider == DXGI_PROVIDER
            && (event_id == DXGI_PRESENT_START || event_id == DXGI_PRESENT_MPO_START);
        let is_d3d9_present = provider == D3D9_PROVIDER && event_id == D3D9_PRESENT_START;
        let is_dwm_present =
            provider == DWM_CORE_PROVIDER && event_id == DWM_SCHEDULE_PRESENT_START;

        if !is_dxgi_present && !is_d3d9_present && !is_dwm_present {
            return;
        }

        let state = &*(rec.UserContext as *const EtwSharedState);
        let ts_secs = (rec.EventHeader.TimeStamp as f64) / state.qpc_freq;
        if let Ok(mut guard) = state.tracker.lock() {
            if is_dwm_present {
                guard.record_dwm(ts_secs);
            } else {
                guard.record_pid(rec.EventHeader.ProcessId, ts_secs);
            }
        }
    }

    fn foreground_pid() -> Option<u32> {
        unsafe {
            let hwnd = GetForegroundWindow();
            if hwnd.0.is_null() {
                return None;
            }
            let mut pid: u32 = 0;
            GetWindowThreadProcessId(hwnd, Some(&mut pid));
            if pid > 0 { Some(pid) } else { None }
        }
    }

    pub(super) struct DxgiDuplCollector {
        _device: ID3D11Device,
        duplication: Option<IDXGIOutputDuplication>,
        last_sample: Option<Instant>,
    }

    // D3D11 device + IDXGIOutputDuplication are only accessed from the single sensor engine task.
    unsafe impl Send for DxgiDuplCollector {}

    impl DxgiDuplCollector {
        fn new() -> Result<Self, String> {
            let (device, duplication) = create_duplication()?;
            Ok(Self {
                _device: device,
                duplication: Some(duplication),
                last_sample: None,
            })
        }

        fn collect(&mut self) -> SensorReading<f64> {
            if self.duplication.is_none() {
                match create_duplication() {
                    Ok((device, dupl)) => {
                        self._device = device;
                        self.duplication = Some(dupl);
                        self.last_sample = Some(Instant::now());
                        return SensorReading::missing(
                            "FPS",
                            SensorAvailability::Unavailable,
                            SensorSource::Dxgi,
                            Some("Re-initializing DXGI desktop duplication".into()),
                        );
                    }
                    Err(err) => {
                        return SensorReading::missing(
                            "FPS",
                            SensorAvailability::TemporarilyFailed,
                            SensorSource::Dxgi,
                            Some(err),
                        );
                    }
                }
            }

            let now = Instant::now();
            let dupl = self.duplication.as_ref().unwrap();
            let mut frame_info = DXGI_OUTDUPL_FRAME_INFO::default();
            let mut resource = None;

            let hr = unsafe { dupl.AcquireNextFrame(0, &mut frame_info, &mut resource) };
            let frames = match hr {
                Ok(()) => {
                    drop(resource);
                    unsafe {
                        let _ = dupl.ReleaseFrame();
                    }
                    frame_info.AccumulatedFrames as u64
                }
                Err(e) if e.code() == DXGI_ERROR_WAIT_TIMEOUT => 0,
                Err(e) if e.code() == DXGI_ERROR_ACCESS_LOST => {
                    self.duplication = None;
                    self.last_sample = None;
                    return SensorReading::missing(
                        "FPS",
                        SensorAvailability::TemporarilyFailed,
                        SensorSource::Dxgi,
                        Some("DXGI desktop duplication access lost".into()),
                    );
                }
                Err(e) => {
                    return SensorReading::missing(
                        "FPS",
                        SensorAvailability::TemporarilyFailed,
                        SensorSource::Dxgi,
                        Some(format!("AcquireNextFrame failed: {}", e.code())),
                    );
                }
            };

            let Some(prev) = self.last_sample.replace(now) else {
                return SensorReading::missing(
                    "FPS",
                    SensorAvailability::Unavailable,
                    SensorSource::Dxgi,
                    Some("Priming DXGI frame counter".into()),
                );
            };

            let elapsed = now.duration_since(prev).as_secs_f64();
            if !elapsed.is_finite() || elapsed <= 0.05 {
                return SensorReading::missing(
                    "FPS",
                    SensorAvailability::TemporarilyFailed,
                    SensorSource::Dxgi,
                    Some("Insufficient sample interval".into()),
                );
            }

            let fps = ((frames as f64) / elapsed).clamp(0.0, MAX_FPS_CLAMP);
            SensorReading::ok(fps, "FPS", SensorSource::Dxgi)
        }
    }

    fn create_duplication() -> Result<(ID3D11Device, IDXGIOutputDuplication), String> {
        let mut device: Option<ID3D11Device> = None;
        let feature_levels = [D3D_FEATURE_LEVEL_11_0];

        let mut hr = unsafe {
            D3D11CreateDevice(
                None,
                D3D_DRIVER_TYPE_HARDWARE,
                None,
                D3D11_CREATE_DEVICE_BGRA_SUPPORT,
                Some(&feature_levels),
                D3D11_SDK_VERSION,
                Some(&mut device),
                None,
                None,
            )
        };
        if hr.is_err() {
            hr = unsafe {
                D3D11CreateDevice(
                    None,
                    D3D_DRIVER_TYPE_WARP,
                    None,
                    D3D11_CREATE_DEVICE_BGRA_SUPPORT,
                    Some(&feature_levels),
                    D3D11_SDK_VERSION,
                    Some(&mut device),
                    None,
                    None,
                )
            };
        }
        hr.map_err(|e| format!("D3D11CreateDevice failed: {}", e.code()))?;
        let device = device.ok_or_else(|| "D3D11CreateDevice returned null device".to_string())?;

        let dxgi_device: IDXGIDevice = device
            .cast()
            .map_err(|e| format!("IDXGIDevice cast failed: {}", e.code()))?;
        let adapter = unsafe { dxgi_device.GetAdapter() }
            .map_err(|e| format!("GetAdapter failed: {}", e.code()))?;
        let output = unsafe { adapter.EnumOutputs(0) }
            .map_err(|e| format!("EnumOutputs(0) failed: {}", e.code()))?;
        let output1: IDXGIOutput1 = output
            .cast()
            .map_err(|e| format!("IDXGIOutput1 cast failed: {}", e.code()))?;
        let duplication = unsafe { output1.DuplicateOutput(&device) }
            .map_err(|e| format!("DuplicateOutput failed: {}", e.code()))?;

        Ok((device, duplication))
    }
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

    #[test]
    fn compute_window_fps_measures_steady_60_and_144_fps_streams() {
        let mut q60 = VecDeque::new();
        for i in 0..60u64 {
            q60.push_back(100.0 + (i as f64) / 60.0);
        }
        let fps60 = compute_window_fps(&q60, 101.0);
        assert!((fps60 - 60.0).abs() < 1.5, "expected ~60 FPS, got {fps60}");

        let mut q144 = VecDeque::new();
        for i in 0..144u64 {
            q144.push_back(200.0 + (i as f64) / 144.0);
        }
        let fps144 = compute_window_fps(&q144, 201.0);
        assert!((fps144 - 144.0).abs() < 2.0, "expected ~144 FPS, got {fps144}");
    }

    #[test]
    fn frame_tracker_prefers_foreground_pid_and_ignores_self() {
        let mut tracker = FrameTracker::default();
        for i in 0..60u64 {
            let ts = 100.0 + (i as f64) / 60.0;
            tracker.record_pid(100, ts);
            tracker.record_pid(200, ts);
        }
        for i in 0..120u64 {
            let ts = 100.0 + (i as f64) / 120.0;
            tracker.record_pid(300, ts);
        }
        let now = 101.0;

        // Foreground PID 200 (60 FPS) takes precedence over background PID 300 (120 FPS).
        let fg_fps = tracker.prune_and_sample(now, Some(200), 100);
        assert!((fg_fps - 60.0).abs() < 1.5, "expected ~60 FPS, got {fg_fps}");

        // When foreground PID has no direct presents (e.g., browser main process), fall back to most active non-self presenter.
        let child_gpu_fps = tracker.prune_and_sample(now, Some(999), 100);
        assert!(
            (child_gpu_fps - 120.0).abs() < 2.0,
            "expected ~120 FPS, got {child_gpu_fps}"
        );

        // Self PID (100) is always ignored.
        let self_fg_fps = tracker.prune_and_sample(now, Some(100), 100);
        assert!(
            (self_fg_fps - 120.0).abs() < 2.0,
            "expected ~120 FPS (ignoring self), got {self_fg_fps}"
        );
    }

    #[test]
    fn compute_window_fps_handles_etw_delivery_lag_and_stale_streams() {
        let mut q75 = VecDeque::new();
        for i in 0..75u64 {
            q75.push_back(100.0 + (i as f64) / 75.0);
        }
        // Simulate ~2s ETW real-time buffer delivery lag.
        let delayed_fps = compute_window_fps(&q75, 103.0);
        assert!(
            (delayed_fps - 75.0).abs() < 1.5,
            "expected ~75 FPS under 2s ETW lag, got {delayed_fps}"
        );

        // Once idle beyond STALE_AFTER_SECS, rate drops to 0.
        let stale_fps = compute_window_fps(&q75, 105.0);
        assert_eq!(stale_fps, 0.0);
    }
}
