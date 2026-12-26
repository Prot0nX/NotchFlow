// ===== DEPENDENCIES / IMPORTS =====
use crate::logging;
pub use crate::storage::db::BlockedNetworkApp;
use crate::storage::db::Database;
use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Instant;
use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};

// ===== CONFIGURATION =====
const PROTECTED_NETWORK_PROCESS_NAMES: &[&str] = &[
    "system",
    "system idle process",
    "registry",
    "memory compression",
    "ntoskrnl.exe",
    "smss.exe",
    "csrss.exe",
    "wininit.exe",
    "services.exe",
    "lsass.exe",
    "lsaiso.exe",
    "svchost.exe",
    "dwm.exe",
    "winlogon.exe",
    "fontdrvhost.exe",
    "notchflow.exe",
];

const MIN_RATE_ELAPSED_SECS: f64 = 0.15;
const RULE_PREFIX_OUT: &str = "NotchFlow_Block_Out_";
const RULE_PREFIX_IN: &str = "NotchFlow_Block_In_";

// ===== TYPES / ENUMS / INTERFACES =====
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct NetworkProcessEntry {
    pub app_key: String,
    pub display_name: String,
    pub exe_name: String,
    pub exe_path: Option<String>,
    pub pids: Vec<u32>,
    pub download_bps: f64,
    pub upload_bps: f64,
    pub total_download_bytes: u64,
    pub total_upload_bytes: u64,
    pub active_connections: u32,
    pub is_protected: bool,
    pub is_blocked: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct NetworkProcessSnapshot {
    pub elevated: bool,
    pub etw_active: bool,
    pub processes: Vec<NetworkProcessEntry>,
    pub blocked_apps: Vec<NetworkProcessEntry>,
    pub timestamp_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct NetworkActionResult {
    pub success: bool,
    pub message: String,
    pub affected_pids: u32,
    pub dropped_connections: u32,
    pub firewall_applied: bool,
}

#[derive(Debug, Clone)]
struct AppTrafficAccum {
    display_name: String,
    exe_name: String,
    exe_path: Option<String>,
    total_rx: u64,
    total_tx: u64,
    is_protected: bool,
}

#[derive(Debug, Default)]
struct DemoNetworkState {
    initialized: bool,
    killed: HashSet<String>,
    blocked: HashMap<String, BlockedNetworkApp>,
    tick: u64,
}

#[derive(Debug, Clone)]
struct RawProcessSample {
    pid: u32,
    exe_name: String,
    exe_path: Option<String>,
    rx_delta: u64,
    tx_delta: u64,
    connections: u32,
}

pub struct NetworkProcessManager {
    db: Arc<Database>,
    elevated: bool,
    etw_active: Arc<AtomicBool>,
    pid_counters: Arc<Mutex<HashMap<u32, (u64, u64)>>>,
    app_totals: Mutex<HashMap<String, AppTrafficAccum>>,
    last_sample_time: Mutex<Option<Instant>>,
    blocked_apps: Mutex<HashMap<String, BlockedNetworkApp>>,
    sys: Mutex<System>,
    demo_state: Mutex<DemoNetworkState>,
}

// ===== HELPERS =====
pub fn is_network_protected_process(pids: &[u32], current_pid: u32, exe_name: &str) -> bool {
    if pids
        .iter()
        .any(|&pid| pid == 0 || pid == 4 || pid == current_pid)
    {
        return true;
    }
    let normalized = exe_name.trim().to_ascii_lowercase();
    PROTECTED_NETWORK_PROCESS_NAMES.contains(&normalized.as_str())
}

pub fn normalize_app_key(exe_name: &str, exe_path: Option<&str>) -> String {
    if let Some(path) = exe_path {
        let trimmed = path.trim();
        if !trimmed.is_empty() {
            return trimmed.to_ascii_lowercase();
        }
    }
    exe_name.trim().to_ascii_lowercase()
}

pub fn format_display_name(exe_name: &str) -> String {
    let trimmed = exe_name.trim();
    let stripped = if trimmed.len() > 4 && trimmed[trimmed.len() - 4..].eq_ignore_ascii_case(".exe")
    {
        &trimmed[..trimmed.len() - 4]
    } else {
        trimmed
    };
    if stripped.is_empty() {
        return trimmed.to_string();
    }
    let mut chars = stripped.chars();
    match chars.next() {
        Some(first) if first.is_ascii_lowercase() => {
            format!("{}{}", first.to_ascii_uppercase(), chars.as_str())
        }
        _ => stripped.to_string(),
    }
}

/// Deterministic FNV-1a 64-bit hex hash used to construct collision-free firewall rule names.
pub fn compute_rule_hash(exe_path: &str) -> String {
    let mut hash: u64 = 0xcbf29ce484222325;
    for byte in exe_path.trim().to_ascii_lowercase().as_bytes() {
        hash ^= u64::from(*byte);
        hash = hash.wrapping_mul(0x100000001b3);
    }
    format!("{hash:016x}")
}

pub fn firewall_rule_names(rule_hash: &str) -> (String, String) {
    (
        format!("{RULE_PREFIX_OUT}{rule_hash}"),
        format!("{RULE_PREFIX_IN}{rule_hash}"),
    )
}

/// Validates an executable path before passing it directly to `netsh advfirewall`.
pub fn validate_firewall_exe_path(exe_path: &str) -> Result<String, String> {
    let trimmed = exe_path.trim();
    if trimmed.is_empty() {
        return Err("Executable path is empty".into());
    }
    if trimmed
        .chars()
        .any(|c| matches!(c, '\r' | '\n' | '\0' | '"'))
    {
        return Err("Executable path contains forbidden characters".into());
    }
    if !Path::new(trimmed).is_file() {
        return Err(format!("Executable file does not exist: {trimmed}"));
    }
    Ok(trimmed.to_string())
}

fn group_process_samples(
    samples: Vec<RawProcessSample>,
    app_totals: &mut HashMap<String, AppTrafficAccum>,
    blocked_apps: &HashMap<String, BlockedNetworkApp>,
    elapsed_secs: Option<f64>,
    current_pid: u32,
) -> (Vec<NetworkProcessEntry>, Vec<NetworkProcessEntry>) {
    struct ActiveGroup {
        display_name: String,
        exe_name: String,
        exe_path: Option<String>,
        pids: Vec<u32>,
        rx_delta: u64,
        tx_delta: u64,
        connections: u32,
        is_protected: bool,
    }

    let mut groups: HashMap<String, ActiveGroup> = HashMap::new();

    for s in samples {
        if s.connections == 0 && s.rx_delta == 0 && s.tx_delta == 0 {
            continue;
        }
        let key = normalize_app_key(&s.exe_name, s.exe_path.as_deref());
        let prot = is_network_protected_process(&[s.pid], current_pid, &s.exe_name);
        let group = groups.entry(key).or_insert_with(|| ActiveGroup {
            display_name: format_display_name(&s.exe_name),
            exe_name: s.exe_name.clone(),
            exe_path: s.exe_path.clone(),
            pids: Vec::new(),
            rx_delta: 0,
            tx_delta: 0,
            connections: 0,
            is_protected: false,
        });
        if group.exe_path.is_none() && s.exe_path.is_some() {
            group.exe_path = s.exe_path.clone();
        }
        if !group.pids.contains(&s.pid) {
            group.pids.push(s.pid);
        }
        group.rx_delta = group.rx_delta.saturating_add(s.rx_delta);
        group.tx_delta = group.tx_delta.saturating_add(s.tx_delta);
        group.connections = group.connections.saturating_add(s.connections);
        group.is_protected |= prot;
    }

    // Update cumulative session totals for every app that observed traffic deltas.
    for (key, g) in &groups {
        let accum = app_totals
            .entry(key.clone())
            .or_insert_with(|| AppTrafficAccum {
                display_name: g.display_name.clone(),
                exe_name: g.exe_name.clone(),
                exe_path: g.exe_path.clone(),
                total_rx: 0,
                total_tx: 0,
                is_protected: g.is_protected,
            });
        accum.total_rx = accum.total_rx.saturating_add(g.rx_delta);
        accum.total_tx = accum.total_tx.saturating_add(g.tx_delta);
        if accum.exe_path.is_none() && g.exe_path.is_some() {
            accum.exe_path = g.exe_path.clone();
        }
        accum.is_protected |= g.is_protected;
    }

    let rate_divisor = elapsed_secs.filter(|&e| e >= MIN_RATE_ELAPSED_SECS);
    let mut active_entries: Vec<NetworkProcessEntry> = Vec::new();
    let mut seen_keys: HashSet<String> = HashSet::new();

    for (key, g) in groups {
        seen_keys.insert(key.clone());
        let (total_rx, total_tx) = app_totals
            .get(&key)
            .map(|a| (a.total_rx, a.total_tx))
            .unwrap_or((g.rx_delta, g.tx_delta));
        let download_bps = rate_divisor
            .map(|d| (g.rx_delta as f64) / d)
            .unwrap_or(0.0);
        let upload_bps = rate_divisor
            .map(|d| (g.tx_delta as f64) / d)
            .unwrap_or(0.0);
        let is_blocked = blocked_apps.contains_key(&key);

        if is_blocked {
            // Blocked apps are shown in the dedicated blocked_apps section.
            continue;
        }

        active_entries.push(NetworkProcessEntry {
            app_key: key,
            display_name: g.display_name,
            exe_name: g.exe_name,
            exe_path: g.exe_path,
            pids: g.pids,
            download_bps,
            upload_bps,
            total_download_bytes: total_rx,
            total_upload_bytes: total_tx,
            active_connections: g.connections,
            is_protected: g.is_protected,
            is_blocked: false,
        });
    }

    // Keep previously seen apps with session traffic even if momentarily idle.
    for (key, accum) in app_totals.iter() {
        if seen_keys.contains(key) || blocked_apps.contains_key(key) {
            continue;
        }
        if accum.total_rx == 0 && accum.total_tx == 0 {
            continue;
        }
        active_entries.push(NetworkProcessEntry {
            app_key: key.clone(),
            display_name: accum.display_name.clone(),
            exe_name: accum.exe_name.clone(),
            exe_path: accum.exe_path.clone(),
            pids: Vec::new(),
            download_bps: 0.0,
            upload_bps: 0.0,
            total_download_bytes: accum.total_rx,
            total_upload_bytes: accum.total_tx,
            active_connections: 0,
            is_protected: accum.is_protected,
            is_blocked: false,
        });
    }

    let mut blocked_entries: Vec<NetworkProcessEntry> = blocked_apps
        .values()
        .map(|b| {
            let exe_name = Path::new(&b.exe_path)
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or(&b.display_name)
                .to_string();
            let (total_rx, total_tx) = app_totals
                .get(&b.app_key)
                .map(|a| (a.total_rx, a.total_tx))
                .unwrap_or((0, 0));
            NetworkProcessEntry {
                app_key: b.app_key.clone(),
                display_name: b.display_name.clone(),
                exe_name,
                exe_path: Some(b.exe_path.clone()),
                pids: Vec::new(),
                download_bps: 0.0,
                upload_bps: 0.0,
                total_download_bytes: total_rx,
                total_upload_bytes: total_tx,
                active_connections: 0,
                is_protected: false,
                is_blocked: true,
            }
        })
        .collect();

    // Default stable ordering; frontend further orders by direction & sort mode.
    active_entries.sort_by(|a, b| {
        (b.total_download_bytes + b.total_upload_bytes)
            .cmp(&(a.total_download_bytes + a.total_upload_bytes))
            .then_with(|| b.active_connections.cmp(&a.active_connections))
            .then_with(|| a.display_name.cmp(&b.display_name))
    });
    blocked_entries.sort_by(|a, b| a.display_name.cmp(&b.display_name));

    (active_entries, blocked_entries)
}

fn build_demo_entries(tick: u64) -> Vec<NetworkProcessEntry> {
    let wave = ((tick % 5) as f64) * 0.12 + 0.8;
    vec![
        NetworkProcessEntry {
            app_key: r"c:\program files\google\chrome\application\chrome.exe".into(),
            display_name: "Chrome".into(),
            exe_name: "chrome.exe".into(),
            exe_path: Some(r"C:\Program Files\Google\Chrome\Application\chrome.exe".into()),
            pids: vec![4120, 4288, 5104, 6012],
            download_bps: 2_450_000.0 * wave,
            upload_bps: 185_000.0 * wave,
            total_download_bytes: 482_344_960 + tick * 2_400_000,
            total_upload_bytes: 46_137_344 + tick * 180_000,
            active_connections: 28,
            is_protected: false,
            is_blocked: false,
        },
        NetworkProcessEntry {
            app_key: r"c:\users\demo\appdata\local\discord\app-1.0\discord.exe".into(),
            display_name: "Discord".into(),
            exe_name: "discord.exe".into(),
            exe_path: Some(r"C:\Users\Demo\AppData\Local\Discord\app-1.0\Discord.exe".into()),
            pids: vec![7200, 7480],
            download_bps: 420_000.0 * wave,
            upload_bps: 910_000.0 * wave,
            total_download_bytes: 128_974_848 + tick * 420_000,
            total_upload_bytes: 215_400_000 + tick * 910_000,
            active_connections: 12,
            is_protected: false,
            is_blocked: false,
        },
        NetworkProcessEntry {
            app_key: r"c:\program files (x86)\steam\steam.exe".into(),
            display_name: "Steam".into(),
            exe_name: "steam.exe".into(),
            exe_path: Some(r"C:\Program Files (x86)\Steam\steam.exe".into()),
            pids: vec![8840],
            download_bps: 5_120_000.0 * wave,
            upload_bps: 64_000.0 * wave,
            total_download_bytes: 1_245_000_000 + tick * 5_100_000,
            total_upload_bytes: 18_874_368 + tick * 60_000,
            active_connections: 9,
            is_protected: false,
            is_blocked: false,
        },
        NetworkProcessEntry {
            app_key: r"c:\users\demo\appdata\roaming\telegram desktop\telegram.exe".into(),
            display_name: "Telegram".into(),
            exe_name: "telegram.exe".into(),
            exe_path: Some(r"C:\Users\Demo\AppData\Roaming\Telegram Desktop\Telegram.exe".into()),
            pids: vec![9512],
            download_bps: 92_000.0 * wave,
            upload_bps: 310_000.0 * wave,
            total_download_bytes: 64_500_000 + tick * 90_000,
            total_upload_bytes: 94_200_000 + tick * 310_000,
            active_connections: 6,
            is_protected: false,
            is_blocked: false,
        },
        NetworkProcessEntry {
            app_key: r"c:\windows\system32\svchost.exe".into(),
            display_name: "Svchost".into(),
            exe_name: "svchost.exe".into(),
            exe_path: Some(r"C:\Windows\System32\svchost.exe".into()),
            pids: vec![1104, 1280, 1492],
            download_bps: 18_000.0,
            upload_bps: 6_500.0,
            total_download_bytes: 22_020_096 + tick * 18_000,
            total_upload_bytes: 5_242_880 + tick * 6_500,
            active_connections: 5,
            is_protected: true,
            is_blocked: false,
        },
    ]
}

// ===== CORE LOGIC =====
impl NetworkProcessManager {
    pub fn new(db: Arc<Database>) -> Self {
        let elevated = platform::is_process_elevated();
        let pid_counters = Arc::new(Mutex::new(HashMap::new()));
        let etw_active = Arc::new(AtomicBool::new(false));

        if elevated {
            platform::start_etw_collector(Arc::clone(&pid_counters), Arc::clone(&etw_active));
        }

        Self {
            db,
            elevated,
            etw_active,
            pid_counters,
            app_totals: Mutex::new(HashMap::new()),
            last_sample_time: Mutex::new(None),
            blocked_apps: Mutex::new(HashMap::new()),
            sys: Mutex::new(System::new()),
            demo_state: Mutex::new(DemoNetworkState::default()),
        }
    }

    pub fn init_blocked_apps(&self, persist_blocks: bool) {
        let persisted = match self.db.list_blocked_network_apps() {
            Ok(list) => list,
            Err(err) => {
                logging::warn(
                    "net_processes",
                    "Failed to load persisted blocked network apps",
                    Some(&err),
                );
                return;
            }
        };

        if persisted.is_empty() {
            return;
        }

        if persist_blocks {
            if let Ok(mut guard) = self.blocked_apps.lock() {
                for app in persisted {
                    guard.insert(app.app_key.clone(), app);
                }
            }
        } else {
            // Prior session exited unexpectedly or persistence is disabled; remove stale rules.
            if self.elevated {
                for app in &persisted {
                    let _ = platform::delete_firewall_rules(&app.rule_hash);
                }
            }
            if let Err(err) = self.db.clear_blocked_network_apps() {
                logging::warn(
                    "net_processes",
                    "Failed to clear stale blocked network apps table",
                    Some(&err),
                );
            }
        }
    }

    pub fn snapshot(&self, demo_mode: bool) -> NetworkProcessSnapshot {
        if demo_mode {
            return self.demo_snapshot();
        }

        let now = Instant::now();
        let elapsed_secs = {
            let mut last_guard = self.last_sample_time.lock().unwrap_or_else(|e| e.into_inner());
            let elapsed = last_guard.map(|prev| now.duration_since(prev).as_secs_f64());
            *last_guard = Some(now);
            elapsed
        };

        // Drain ETW byte deltas accumulated since the previous snapshot.
        let etw_deltas: HashMap<u32, (u64, u64)> = {
            let mut guard = self.pid_counters.lock().unwrap_or_else(|e| e.into_inner());
            std::mem::take(&mut *guard)
        };

        let socket_counts = platform::enumerate_socket_counts();
        let mut active_pids: HashSet<u32> = socket_counts.keys().copied().collect();
        active_pids.extend(etw_deltas.keys().copied());

        let mut samples = Vec::with_capacity(active_pids.len());
        {
            let mut sys = self.sys.lock().unwrap_or_else(|e| e.into_inner());
            let pid_list: Vec<Pid> = active_pids.iter().map(|&p| Pid::from_u32(p)).collect();
            if !pid_list.is_empty() {
                let kind = ProcessRefreshKind::nothing().with_exe(UpdateKind::OnlyIfNotSet);
                sys.refresh_processes_specifics(ProcessesToUpdate::Some(&pid_list), true, kind);
            }

            for pid in active_pids {
                let (rx_delta, tx_delta) = etw_deltas.get(&pid).copied().unwrap_or((0, 0));
                let connections = socket_counts.get(&pid).copied().unwrap_or(0);
                let (exe_name, exe_path) = if pid == 0 {
                    ("System Idle Process".to_string(), None)
                } else if pid == 4 {
                    ("System".to_string(), None)
                } else if let Some(proc_info) = sys.process(Pid::from_u32(pid)) {
                    let name = proc_info.name().to_string_lossy().to_string();
                    let path = proc_info.exe().map(|p| p.to_string_lossy().to_string());
                    (name, path)
                } else {
                    continue;
                };

                samples.push(RawProcessSample {
                    pid,
                    exe_name,
                    exe_path,
                    rx_delta,
                    tx_delta,
                    connections,
                });
            }
        }

        let blocked_snapshot = self
            .blocked_apps
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .clone();

        let (processes, blocked_apps) = {
            let mut totals = self.app_totals.lock().unwrap_or_else(|e| e.into_inner());
            group_process_samples(
                samples,
                &mut totals,
                &blocked_snapshot,
                elapsed_secs,
                std::process::id(),
            )
        };

        NetworkProcessSnapshot {
            elevated: self.elevated,
            etw_active: self.etw_active.load(Ordering::SeqCst),
            processes,
            blocked_apps,
            timestamp_ms: Utc::now().timestamp_millis(),
        }
    }

    pub fn kill_app(&self, app_key: &str, demo_mode: bool) -> Result<NetworkActionResult, String> {
        let normalized_key = app_key.trim().to_ascii_lowercase();
        if normalized_key.is_empty() {
            return Err("Invalid application identifier".into());
        }

        if demo_mode {
            return self.demo_kill_app(&normalized_key);
        }

        let current_pid = std::process::id();
        let pids_to_kill: Vec<u32> = {
            let mut sys = self.sys.lock().unwrap_or_else(|e| e.into_inner());
            let kind = ProcessRefreshKind::nothing().with_exe(UpdateKind::OnlyIfNotSet);
            sys.refresh_processes_specifics(ProcessesToUpdate::All, true, kind);

            let mut matched = Vec::new();
            for (pid, proc_info) in sys.processes() {
                let raw_pid = pid.as_u32();
                let name = proc_info.name().to_string_lossy().to_string();
                let path = proc_info.exe().map(|p| p.to_string_lossy().to_string());
                let key = normalize_app_key(&name, path.as_deref());
                if key == normalized_key {
                    if is_network_protected_process(&[raw_pid], current_pid, &name) {
                        return Err(format!("Process '{name}' is protected and cannot be terminated"));
                    }
                    matched.push(raw_pid);
                }
            }
            matched
        };

        if pids_to_kill.is_empty() {
            return Err("No running processes found for this application".into());
        }

        let killed = platform::terminate_pids(&pids_to_kill);
        if killed == 0 {
            return Err(
                "Unable to terminate process (try running NotchFlow as Administrator)".into(),
            );
        }

        logging::info(
            "net_processes",
            &format!("Terminated {killed} process(es) for {normalized_key}"),
        );

        Ok(NetworkActionResult {
            success: true,
            message: format!("Terminated {killed} process(es)"),
            affected_pids: killed,
            dropped_connections: 0,
            firewall_applied: false,
        })
    }

    pub fn disconnect_app(
        &self,
        app_key: &str,
        demo_mode: bool,
    ) -> Result<NetworkActionResult, String> {
        let normalized_key = app_key.trim().to_ascii_lowercase();
        if normalized_key.is_empty() {
            return Err("Invalid application identifier".into());
        }

        if demo_mode {
            return self.demo_disconnect_app(&normalized_key);
        }

        if !self.elevated {
            return Err("Administrator privileges are required to disconnect applications".into());
        }

        let current_pid = std::process::id();
        let (display_name, exe_path, pids_to_drop) = {
            let mut sys = self.sys.lock().unwrap_or_else(|e| e.into_inner());
            let kind = ProcessRefreshKind::nothing().with_exe(UpdateKind::OnlyIfNotSet);
            sys.refresh_processes_specifics(ProcessesToUpdate::All, true, kind);

            let mut matched_pids = Vec::new();
            let mut found_path: Option<String> = None;
            let mut found_name: Option<String> = None;

            for (pid, proc_info) in sys.processes() {
                let raw_pid = pid.as_u32();
                let name = proc_info.name().to_string_lossy().to_string();
                let path = proc_info.exe().map(|p| p.to_string_lossy().to_string());
                let key = normalize_app_key(&name, path.as_deref());
                if key == normalized_key {
                    if is_network_protected_process(&[raw_pid], current_pid, &name) {
                        return Err(format!("Process '{name}' is protected and cannot be blocked"));
                    }
                    matched_pids.push(raw_pid);
                    if found_path.is_none() {
                        found_path = path;
                    }
                    if found_name.is_none() {
                        found_name = Some(format_display_name(&name));
                    }
                }
            }

            // Fallback to cached metadata if the process closed between poll and click.
            if found_path.is_none() {
                let totals = self.app_totals.lock().unwrap_or_else(|e| e.into_inner());
                if let Some(accum) = totals.get(&normalized_key) {
                    if accum.is_protected {
                        return Err("This system process is protected and cannot be blocked".into());
                    }
                    found_path = accum.exe_path.clone();
                    if found_name.is_none() {
                        found_name = Some(accum.display_name.clone());
                    }
                }
            }

            (
                found_name.unwrap_or_else(|| normalized_key.clone()),
                found_path,
                matched_pids,
            )
        };

        let raw_exe_path = exe_path
            .ok_or_else(|| "Executable path is unavailable for this application".to_string())?;
        let valid_exe_path = validate_firewall_exe_path(&raw_exe_path)?;
        let rule_hash = compute_rule_hash(&valid_exe_path);

        platform::add_firewall_block_rules(&valid_exe_path, &rule_hash)?;
        let dropped = platform::drop_tcp_connections_for_pids(&pids_to_drop);

        let record = BlockedNetworkApp {
            app_key: normalized_key.clone(),
            display_name,
            exe_path: valid_exe_path,
            rule_hash,
            blocked_at_ms: Utc::now().timestamp_millis(),
        };

        if let Err(err) = self.db.upsert_blocked_network_app(&record) {
            logging::warn(
                "net_processes",
                "Failed to persist blocked app record",
                Some(&err),
            );
        }

        {
            let mut blocked = self.blocked_apps.lock().unwrap_or_else(|e| e.into_inner());
            blocked.insert(normalized_key.clone(), record);
        }

        logging::info(
            "net_processes",
            &format!("Disconnected {normalized_key} (dropped {dropped} TCP connection(s))"),
        );

        Ok(NetworkActionResult {
            success: true,
            message: format!("Blocked via firewall and dropped {dropped} connection(s)"),
            affected_pids: pids_to_drop.len() as u32,
            dropped_connections: dropped,
            firewall_applied: true,
        })
    }

    pub fn unblock_app(
        &self,
        app_key: &str,
        demo_mode: bool,
    ) -> Result<NetworkActionResult, String> {
        let normalized_key = app_key.trim().to_ascii_lowercase();
        if normalized_key.is_empty() {
            return Err("Invalid application identifier".into());
        }

        if demo_mode {
            return self.demo_unblock_app(&normalized_key);
        }

        if !self.elevated {
            return Err("Administrator privileges are required to unblock applications".into());
        }

        let rule_hash = {
            let blocked = self.blocked_apps.lock().unwrap_or_else(|e| e.into_inner());
            blocked
                .get(&normalized_key)
                .map(|b| b.rule_hash.clone())
                .unwrap_or_else(|| compute_rule_hash(&normalized_key))
        };

        platform::delete_firewall_rules(&rule_hash)?;

        {
            let mut blocked = self.blocked_apps.lock().unwrap_or_else(|e| e.into_inner());
            blocked.remove(&normalized_key);
        }
        if let Err(err) = self.db.delete_blocked_network_app(&normalized_key) {
            logging::warn(
                "net_processes",
                "Failed to delete blocked app record",
                Some(&err),
            );
        }

        logging::info("net_processes", &format!("Unblocked {normalized_key}"));

        Ok(NetworkActionResult {
            success: true,
            message: "Firewall block rules removed".into(),
            affected_pids: 0,
            dropped_connections: 0,
            firewall_applied: false,
        })
    }

    pub fn cleanup_on_exit(&self, persist_blocks: bool) {
        platform::stop_etw_collector(&self.etw_active);

        if persist_blocks {
            return;
        }

        let to_remove: Vec<BlockedNetworkApp> = {
            let mut guard = self.blocked_apps.lock().unwrap_or_else(|e| e.into_inner());
            guard.drain().map(|(_, v)| v).collect()
        };

        if self.elevated {
            for app in &to_remove {
                if let Err(err) = platform::delete_firewall_rules(&app.rule_hash) {
                    logging::warn(
                        "net_processes",
                        &format!("Failed to delete firewall rule on exit for {}", app.display_name),
                        Some(&err),
                    );
                }
            }
        }

        if let Err(err) = self.db.clear_blocked_network_apps() {
            logging::warn(
                "net_processes",
                "Failed to clear blocked network apps on exit",
                Some(&err),
            );
        }
    }

    fn demo_snapshot(&self) -> NetworkProcessSnapshot {
        let mut state = self.demo_state.lock().unwrap_or_else(|e| e.into_inner());
        state.initialized = true;
        state.tick = state.tick.saturating_add(1);

        let all = build_demo_entries(state.tick);
        let mut processes = Vec::new();
        let mut blocked_apps = Vec::new();

        for entry in all {
            if state.killed.contains(&entry.app_key) {
                continue;
            }
            if state.blocked.contains_key(&entry.app_key) {
                blocked_apps.push(NetworkProcessEntry {
                    download_bps: 0.0,
                    upload_bps: 0.0,
                    active_connections: 0,
                    pids: Vec::new(),
                    is_blocked: true,
                    ..entry
                });
            } else {
                processes.push(entry);
            }
        }

        NetworkProcessSnapshot {
            elevated: true,
            etw_active: true,
            processes,
            blocked_apps,
            timestamp_ms: Utc::now().timestamp_millis(),
        }
    }

    fn demo_kill_app(&self, app_key: &str) -> Result<NetworkActionResult, String> {
        let entries = build_demo_entries(0);
        let target = entries
            .iter()
            .find(|e| e.app_key == app_key)
            .ok_or_else(|| "Demo application not found".to_string())?;
        if target.is_protected {
            return Err(format!(
                "Process '{}' is protected and cannot be terminated",
                target.exe_name
            ));
        }

        let mut state = self.demo_state.lock().unwrap_or_else(|e| e.into_inner());
        state.killed.insert(app_key.to_string());
        Ok(NetworkActionResult {
            success: true,
            message: format!("Terminated {} demo process(es)", target.pids.len()),
            affected_pids: target.pids.len() as u32,
            dropped_connections: 0,
            firewall_applied: false,
        })
    }

    fn demo_disconnect_app(&self, app_key: &str) -> Result<NetworkActionResult, String> {
        let entries = build_demo_entries(0);
        let target = entries
            .iter()
            .find(|e| e.app_key == app_key)
            .ok_or_else(|| "Demo application not found".to_string())?;
        if target.is_protected {
            return Err(format!(
                "Process '{}' is protected and cannot be blocked",
                target.exe_name
            ));
        }

        let exe_path = target.exe_path.clone().unwrap_or_default();
        let mut state = self.demo_state.lock().unwrap_or_else(|e| e.into_inner());
        state.blocked.insert(
            app_key.to_string(),
            BlockedNetworkApp {
                app_key: app_key.to_string(),
                display_name: target.display_name.clone(),
                rule_hash: compute_rule_hash(&exe_path),
                exe_path,
                blocked_at_ms: Utc::now().timestamp_millis(),
            },
        );
        Ok(NetworkActionResult {
            success: true,
            message: format!("Blocked {} in demo mode", target.display_name),
            affected_pids: target.pids.len() as u32,
            dropped_connections: target.active_connections,
            firewall_applied: true,
        })
    }

    fn demo_unblock_app(&self, app_key: &str) -> Result<NetworkActionResult, String> {
        let mut state = self.demo_state.lock().unwrap_or_else(|e| e.into_inner());
        state.blocked.remove(app_key);
        Ok(NetworkActionResult {
            success: true,
            message: "Unblocked in demo mode".into(),
            affected_pids: 0,
            dropped_connections: 0,
            firewall_applied: false,
        })
    }
}

pub fn relaunch_as_admin() -> Result<(), String> {
    platform::relaunch_as_admin()
}

pub fn wait_for_parent_exit_if_requested() {
    let mut args = std::env::args().skip(1);
    while let Some(arg) = args.next() {
        if arg == "--wait-pid" {
            if let Some(pid_str) = args.next() {
                if let Ok(pid) = pid_str.parse::<u32>() {
                    platform::wait_for_pid_exit(pid, 3000);
                }
            }
            break;
        }
    }
}

// ===== WINDOWS IMPLEMENTATION =====
#[cfg(windows)]
mod platform {
    use super::firewall_rule_names;
    use crate::logging;
    use std::collections::{HashMap, HashSet};
    use std::ffi::c_void;
    use std::mem::size_of;
    use std::os::windows::process::CommandExt;
    use std::process::Command;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::{Arc, Mutex, OnceLock};
    use windows::core::{GUID, PCWSTR, PWSTR};
    use windows::Win32::Foundation::{
        CloseHandle, ERROR_INSUFFICIENT_BUFFER, ERROR_SUCCESS, HANDLE,
    };
    use windows::Win32::NetworkManagement::IpHelper::{
        GetExtendedTcpTable, GetExtendedUdpTable, SetTcpEntry, MIB_TCP6TABLE_OWNER_PID,
        MIB_TCPROW_LH, MIB_TCPROW_OWNER_PID, MIB_TCPTABLE_OWNER_PID, MIB_TCP_STATE_DELETE_TCB,
        MIB_TCP_STATE_LISTEN, MIB_UDP6TABLE_OWNER_PID, MIB_UDPTABLE_OWNER_PID,
        TCP_TABLE_OWNER_PID_ALL, UDP_TABLE_OWNER_PID,
    };
    use windows::Win32::Networking::WinSock::{AF_INET, AF_INET6};
    use windows::Win32::Security::{
        GetTokenInformation, TokenElevation, TOKEN_ELEVATION, TOKEN_QUERY,
    };
    use windows::Win32::System::Diagnostics::Etw::{
        ControlTraceW, EnableTraceEx2, OpenTraceW, ProcessTrace, StartTraceW, CONTROLTRACE_HANDLE,
        EVENT_CONTROL_CODE_ENABLE_PROVIDER, EVENT_RECORD, EVENT_TRACE_CONTROL_STOP,
        EVENT_TRACE_LOGFILEW, EVENT_TRACE_PROPERTIES, EVENT_TRACE_REAL_TIME_MODE,
        PROCESS_TRACE_MODE_EVENT_RECORD, PROCESS_TRACE_MODE_REAL_TIME,
    };
    use windows::Win32::System::Threading::{
        GetCurrentProcess, OpenProcess, OpenProcessToken, TerminateProcess, WaitForSingleObject,
        PROCESS_SYNCHRONIZE, PROCESS_TERMINATE,
    };
    use windows::Win32::UI::Shell::ShellExecuteW;
    use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    const WNODE_FLAG_TRACED_GUID: u32 = 0x0002_0000;
    const TRACE_LEVEL_INFORMATION: u8 = 4;
    const ETW_SESSION_NAME: &str = "NotchFlowNetTrace";

    // Microsoft-Windows-Kernel-Network: {7dd42a49-5329-4832-8dfd-43d979153a88}
    const KERNEL_NETWORK_GUID: GUID = GUID::from_u128(0x7dd42a49_5329_4832_8dfd_43d979153a88);

    // Event IDs from Microsoft-Windows-Kernel-Network
    const EVT_TCPV4_SEND: u16 = 10;
    const EVT_TCPV4_RECV: u16 = 11;
    const EVT_TCPV6_SEND: u16 = 26;
    const EVT_TCPV6_RECV: u16 = 27;
    const EVT_UDPV4_SEND: u16 = 42;
    const EVT_UDPV4_RECV: u16 = 43;
    const EVT_UDPV6_SEND: u16 = 58;
    const EVT_UDPV6_RECV: u16 = 59;

    static ETW_COUNTERS: OnceLock<Arc<Mutex<HashMap<u32, (u64, u64)>>>> = OnceLock::new();

    struct OwnedHandle(HANDLE);
    impl Drop for OwnedHandle {
        fn drop(&mut self) {
            if !self.0.is_invalid() {
                unsafe {
                    let _ = CloseHandle(self.0);
                }
            }
        }
    }

    fn to_wide_null(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    fn alloc_trace_properties(session_wide: &[u16]) -> (Vec<u64>, u32) {
        let props_size = size_of::<EVENT_TRACE_PROPERTIES>();
        let name_bytes = session_wide.len() * size_of::<u16>();
        let total_bytes = props_size + name_bytes + 16;
        let qwords = (total_bytes + 7) / 8;
        let mut buf = vec![0u64; qwords];
        let props_ptr = buf.as_mut_ptr() as *mut EVENT_TRACE_PROPERTIES;
        unsafe {
            (*props_ptr).Wnode.BufferSize = (qwords * 8) as u32;
            (*props_ptr).Wnode.Flags = WNODE_FLAG_TRACED_GUID;
            (*props_ptr).Wnode.ClientContext = 1; // QPC timestamps
            (*props_ptr).LogFileMode = EVENT_TRACE_REAL_TIME_MODE;
            (*props_ptr).LoggerNameOffset = props_size as u32;
            let dst = (buf.as_mut_ptr() as *mut u8).add(props_size) as *mut u16;
            std::ptr::copy_nonoverlapping(session_wide.as_ptr(), dst, session_wide.len());
        }
        (buf, (qwords * 8) as u32)
    }

    unsafe extern "system" fn event_record_callback(record: *mut EVENT_RECORD) {
        if record.is_null() {
            return;
        }
        let rec = &*record;
        if rec.EventHeader.ProviderId != KERNEL_NETWORK_GUID {
            return;
        }
        let id = rec.EventHeader.EventDescriptor.Id;
        let is_send = matches!(
            id,
            EVT_TCPV4_SEND | EVT_TCPV6_SEND | EVT_UDPV4_SEND | EVT_UDPV6_SEND
        );
        let is_recv = matches!(
            id,
            EVT_TCPV4_RECV | EVT_TCPV6_RECV | EVT_UDPV4_RECV | EVT_UDPV6_RECV
        );
        if !is_send && !is_recv {
            return;
        }
        if rec.UserData.is_null() || rec.UserDataLength < 8 {
            return;
        }

        let data = std::slice::from_raw_parts(rec.UserData as *const u8, rec.UserDataLength as usize);
        let payload_pid = u32::from_le_bytes([data[0], data[1], data[2], data[3]]);
        let size = u32::from_le_bytes([data[4], data[5], data[6], data[7]]) as u64;
        if size == 0 {
            return;
        }

        let pid = if payload_pid != 0 {
            payload_pid
        } else {
            rec.EventHeader.ProcessId
        };
        if let Some(counters) = ETW_COUNTERS.get() {
            if let Ok(mut map) = counters.try_lock() {
                let entry = map.entry(pid).or_insert((0, 0));
                if is_recv {
                    entry.0 = entry.0.saturating_add(size);
                } else {
                    entry.1 = entry.1.saturating_add(size);
                }
            }
        }
    }

    pub fn is_process_elevated() -> bool {
        let mut token_raw = HANDLE::default();
        if unsafe { OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token_raw) }.is_err() {
            return false;
        }
        let token = OwnedHandle(token_raw);
        let mut elevation = TOKEN_ELEVATION::default();
        let mut return_len = 0u32;
        let ok = unsafe {
            GetTokenInformation(
                token.0,
                TokenElevation,
                Some(&mut elevation as *mut TOKEN_ELEVATION as *mut c_void),
                size_of::<TOKEN_ELEVATION>() as u32,
                &mut return_len,
            )
        };
        ok.is_ok() && elevation.TokenIsElevated != 0
    }

    pub fn start_etw_collector(
        counters: Arc<Mutex<HashMap<u32, (u64, u64)>>>,
        active: Arc<AtomicBool>,
    ) {
        let _ = ETW_COUNTERS.set(counters);
        let session_wide = to_wide_null(ETW_SESSION_NAME);

        // Stop any stale session left over from a prior crash.
        let (mut stop_buf, _) = alloc_trace_properties(&session_wide);
        unsafe {
            let _ = ControlTraceW(
                CONTROLTRACE_HANDLE::default(),
                PCWSTR(session_wide.as_ptr()),
                stop_buf.as_mut_ptr() as *mut EVENT_TRACE_PROPERTIES,
                EVENT_TRACE_CONTROL_STOP,
            );
        }

        let (mut start_buf, _) = alloc_trace_properties(&session_wide);
        let mut session_handle = CONTROLTRACE_HANDLE::default();
        let start_err = unsafe {
            StartTraceW(
                &mut session_handle,
                PCWSTR(session_wide.as_ptr()),
                start_buf.as_mut_ptr() as *mut EVENT_TRACE_PROPERTIES,
            )
        };
        if start_err != ERROR_SUCCESS {
            logging::warn(
                "net_processes",
                "Failed to start ETW network trace session",
                Some(&format!("Win32 error {}", start_err.0)),
            );
            return;
        }

        let enable_err = unsafe {
            EnableTraceEx2(
                session_handle,
                &KERNEL_NETWORK_GUID,
                EVENT_CONTROL_CODE_ENABLE_PROVIDER.0,
                TRACE_LEVEL_INFORMATION,
                u64::MAX,
                0,
                0,
                None,
            )
        };
        if enable_err != ERROR_SUCCESS {
            logging::warn(
                "net_processes",
                "Failed to enable Microsoft-Windows-Kernel-Network ETW provider",
                Some(&format!("Win32 error {}", enable_err.0)),
            );
            stop_etw_collector(&active);
            return;
        }

        active.store(true, Ordering::SeqCst);
        let active_flag = Arc::clone(&active);

        let _ = std::thread::Builder::new()
            .name("notchflow-net-etw".into())
            .spawn(move || {
                let mut logger_name = to_wide_null(ETW_SESSION_NAME);
                let mut logfile = EVENT_TRACE_LOGFILEW::default();
                logfile.LoggerName = PWSTR(logger_name.as_mut_ptr());
                logfile.Anonymous1.ProcessTraceMode =
                    PROCESS_TRACE_MODE_REAL_TIME | PROCESS_TRACE_MODE_EVENT_RECORD;
                logfile.Anonymous2.EventRecordCallback = Some(event_record_callback);

                let trace_handle = unsafe { OpenTraceW(&mut logfile) };
                if trace_handle.Value == u64::MAX {
                    active_flag.store(false, Ordering::SeqCst);
                    return;
                }

                let handles = [trace_handle];
                let _ = unsafe { ProcessTrace(&handles, None, None) };
                active_flag.store(false, Ordering::SeqCst);
            });
    }

    pub fn stop_etw_collector(active: &AtomicBool) {
        if !active.swap(false, Ordering::SeqCst) {
            return;
        }
        let session_wide = to_wide_null(ETW_SESSION_NAME);
        let (mut stop_buf, _) = alloc_trace_properties(&session_wide);
        unsafe {
            let _ = ControlTraceW(
                CONTROLTRACE_HANDLE::default(),
                PCWSTR(session_wide.as_ptr()),
                stop_buf.as_mut_ptr() as *mut EVENT_TRACE_PROPERTIES,
                EVENT_TRACE_CONTROL_STOP,
            );
        }
    }

    fn count_tcp_family(family: u32, counts: &mut HashMap<u32, u32>) {
        let mut size = 0u32;
        let first = unsafe {
            GetExtendedTcpTable(None, &mut size, false, family, TCP_TABLE_OWNER_PID_ALL, 0)
        };
        if first != ERROR_INSUFFICIENT_BUFFER.0 && first != ERROR_SUCCESS.0 {
            return;
        }
        if size == 0 {
            return;
        }
        let mut buf = vec![0u8; size as usize + 64];
        let res = unsafe {
            GetExtendedTcpTable(
                Some(buf.as_mut_ptr() as *mut c_void),
                &mut size,
                false,
                family,
                TCP_TABLE_OWNER_PID_ALL,
                0,
            )
        };
        if res != ERROR_SUCCESS.0 {
            return;
        }

        if family == AF_INET.0 as u32 {
            let table = unsafe { &*(buf.as_ptr() as *const MIB_TCPTABLE_OWNER_PID) };
            let rows = unsafe {
                std::slice::from_raw_parts(table.table.as_ptr(), table.dwNumEntries as usize)
            };
            for row in rows {
                if row.dwState != MIB_TCP_STATE_LISTEN.0 as u32
                    && row.dwState != MIB_TCP_STATE_DELETE_TCB.0 as u32
                {
                    *counts.entry(row.dwOwningPid).or_insert(0) += 1;
                }
            }
        } else {
            let table = unsafe { &*(buf.as_ptr() as *const MIB_TCP6TABLE_OWNER_PID) };
            let rows = unsafe {
                std::slice::from_raw_parts(table.table.as_ptr(), table.dwNumEntries as usize)
            };
            for row in rows {
                if row.dwState != MIB_TCP_STATE_LISTEN.0 as u32
                    && row.dwState != MIB_TCP_STATE_DELETE_TCB.0 as u32
                {
                    *counts.entry(row.dwOwningPid).or_insert(0) += 1;
                }
            }
        }
    }

    fn count_udp_family(family: u32, counts: &mut HashMap<u32, u32>) {
        let mut size = 0u32;
        let first = unsafe {
            GetExtendedUdpTable(None, &mut size, false, family, UDP_TABLE_OWNER_PID, 0)
        };
        if first != ERROR_INSUFFICIENT_BUFFER.0 && first != ERROR_SUCCESS.0 {
            return;
        }
        if size == 0 {
            return;
        }
        let mut buf = vec![0u8; size as usize + 64];
        let res = unsafe {
            GetExtendedUdpTable(
                Some(buf.as_mut_ptr() as *mut c_void),
                &mut size,
                false,
                family,
                UDP_TABLE_OWNER_PID,
                0,
            )
        };
        if res != ERROR_SUCCESS.0 {
            return;
        }

        if family == AF_INET.0 as u32 {
            let table = unsafe { &*(buf.as_ptr() as *const MIB_UDPTABLE_OWNER_PID) };
            let rows = unsafe {
                std::slice::from_raw_parts(table.table.as_ptr(), table.dwNumEntries as usize)
            };
            for row in rows {
                *counts.entry(row.dwOwningPid).or_insert(0) += 1;
            }
        } else {
            let table = unsafe { &*(buf.as_ptr() as *const MIB_UDP6TABLE_OWNER_PID) };
            let rows = unsafe {
                std::slice::from_raw_parts(table.table.as_ptr(), table.dwNumEntries as usize)
            };
            for row in rows {
                *counts.entry(row.dwOwningPid).or_insert(0) += 1;
            }
        }
    }

    pub fn enumerate_socket_counts() -> HashMap<u32, u32> {
        let mut counts = HashMap::new();
        count_tcp_family(AF_INET.0 as u32, &mut counts);
        count_tcp_family(AF_INET6.0 as u32, &mut counts);
        count_udp_family(AF_INET.0 as u32, &mut counts);
        count_udp_family(AF_INET6.0 as u32, &mut counts);
        counts
    }

    pub fn drop_tcp_connections_for_pids(target_pids: &[u32]) -> u32 {
        if target_pids.is_empty() {
            return 0;
        }
        let pid_set: HashSet<u32> = target_pids.iter().copied().collect();
        let mut size = 0u32;
        let first = unsafe {
            GetExtendedTcpTable(
                None,
                &mut size,
                false,
                AF_INET.0 as u32,
                TCP_TABLE_OWNER_PID_ALL,
                0,
            )
        };
        if (first != ERROR_INSUFFICIENT_BUFFER.0 && first != ERROR_SUCCESS.0) || size == 0 {
            return 0;
        }

        let mut buf = vec![0u8; size as usize + 64];
        let res = unsafe {
            GetExtendedTcpTable(
                Some(buf.as_mut_ptr() as *mut c_void),
                &mut size,
                false,
                AF_INET.0 as u32,
                TCP_TABLE_OWNER_PID_ALL,
                0,
            )
        };
        if res != ERROR_SUCCESS.0 {
            return 0;
        }

        let table = unsafe { &*(buf.as_ptr() as *const MIB_TCPTABLE_OWNER_PID) };
        let rows: &[MIB_TCPROW_OWNER_PID] = unsafe {
            std::slice::from_raw_parts(table.table.as_ptr(), table.dwNumEntries as usize)
        };

        let mut dropped = 0u32;
        for row in rows {
            if !pid_set.contains(&row.dwOwningPid) {
                continue;
            }
            if row.dwState == MIB_TCP_STATE_LISTEN.0 as u32
                || row.dwState == MIB_TCP_STATE_DELETE_TCB.0 as u32
            {
                continue;
            }
            let mut tcp_row = MIB_TCPROW_LH::default();
            tcp_row.Anonymous.dwState = MIB_TCP_STATE_DELETE_TCB.0 as u32;
            tcp_row.dwLocalAddr = row.dwLocalAddr;
            tcp_row.dwLocalPort = row.dwLocalPort;
            tcp_row.dwRemoteAddr = row.dwRemoteAddr;
            tcp_row.dwRemotePort = row.dwRemotePort;

            if unsafe { SetTcpEntry(&tcp_row) } == ERROR_SUCCESS.0 {
                dropped = dropped.saturating_add(1);
            }
        }
        dropped
    }

    pub fn terminate_pids(pids: &[u32]) -> u32 {
        let mut killed = 0u32;
        for &pid in pids {
            if let Ok(raw) = unsafe { OpenProcess(PROCESS_TERMINATE, false, pid) } {
                let handle = OwnedHandle(raw);
                if unsafe { TerminateProcess(handle.0, 1) }.is_ok() {
                    killed = killed.saturating_add(1);
                }
            }
        }
        killed
    }

    fn run_netsh(args: &[String]) -> Result<(), String> {
        let output = Command::new("netsh")
            .creation_flags(CREATE_NO_WINDOW)
            .args(args)
            .output()
            .map_err(|e| format!("Failed to invoke netsh: {e}"))?;
        if output.status.success() {
            Ok(())
        } else {
            let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
            let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
            let detail = if !stderr.is_empty() { stderr } else { stdout };
            Err(format!("netsh failed: {detail}"))
        }
    }

    pub fn add_firewall_block_rules(exe_path: &str, rule_hash: &str) -> Result<(), String> {
        let (out_name, in_name) = firewall_rule_names(rule_hash);
        // Remove any duplicate rules with the same name first.
        let _ = run_netsh(&[
            "advfirewall".into(),
            "firewall".into(),
            "delete".into(),
            "rule".into(),
            format!("name={out_name}"),
        ]);
        let _ = run_netsh(&[
            "advfirewall".into(),
            "firewall".into(),
            "delete".into(),
            "rule".into(),
            format!("name={in_name}"),
        ]);

        run_netsh(&[
            "advfirewall".into(),
            "firewall".into(),
            "add".into(),
            "rule".into(),
            format!("name={out_name}"),
            "dir=out".into(),
            "action=block".into(),
            format!("program={exe_path}"),
            "enable=yes".into(),
        ])?;

        if let Err(err) = run_netsh(&[
            "advfirewall".into(),
            "firewall".into(),
            "add".into(),
            "rule".into(),
            format!("name={in_name}"),
            "dir=in".into(),
            "action=block".into(),
            format!("program={exe_path}"),
            "enable=yes".into(),
        ]) {
            let _ = run_netsh(&[
                "advfirewall".into(),
                "firewall".into(),
                "delete".into(),
                "rule".into(),
                format!("name={out_name}"),
            ]);
            return Err(err);
        }

        Ok(())
    }

    pub fn delete_firewall_rules(rule_hash: &str) -> Result<(), String> {
        let (out_name, in_name) = firewall_rule_names(rule_hash);
        let out_res = run_netsh(&[
            "advfirewall".into(),
            "firewall".into(),
            "delete".into(),
            "rule".into(),
            format!("name={out_name}"),
        ]);
        let in_res = run_netsh(&[
            "advfirewall".into(),
            "firewall".into(),
            "delete".into(),
            "rule".into(),
            format!("name={in_name}"),
        ]);
        if out_res.is_ok() || in_res.is_ok() {
            Ok(())
        } else {
            out_res
        }
    }

    pub fn relaunch_as_admin() -> Result<(), String> {
        let exe = std::env::current_exe()
            .map_err(|e| format!("Failed to locate executable: {e}"))?;
        let exe_wide = to_wide_null(&exe.to_string_lossy());
        let verb_wide = to_wide_null("runas");
        let args_wide = to_wide_null(&format!("--wait-pid {}", std::process::id()));

        let res = unsafe {
            ShellExecuteW(
                None,
                PCWSTR(verb_wide.as_ptr()),
                PCWSTR(exe_wide.as_ptr()),
                PCWSTR(args_wide.as_ptr()),
                PCWSTR::null(),
                SW_SHOWNORMAL,
            )
        };
        if (res.0 as isize) > 32 {
            Ok(())
        } else {
            Err("Administrator elevation was cancelled or denied".into())
        }
    }

    pub fn wait_for_pid_exit(pid: u32, timeout_ms: u32) {
        if let Ok(raw) = unsafe { OpenProcess(PROCESS_SYNCHRONIZE, false, pid) } {
            let handle = OwnedHandle(raw);
            unsafe {
                let _ = WaitForSingleObject(handle.0, timeout_ms);
            }
        }
    }
}

// ===== NON-WINDOWS STUBS =====
#[cfg(not(windows))]
mod platform {
    use std::collections::HashMap;
    use std::sync::atomic::AtomicBool;
    use std::sync::{Arc, Mutex};

    pub fn is_process_elevated() -> bool {
        false
    }
    pub fn start_etw_collector(
        _counters: Arc<Mutex<HashMap<u32, (u64, u64)>>>,
        _active: Arc<AtomicBool>,
    ) {
    }
    pub fn stop_etw_collector(_active: &AtomicBool) {}
    pub fn enumerate_socket_counts() -> HashMap<u32, u32> {
        HashMap::new()
    }
    pub fn drop_tcp_connections_for_pids(_target_pids: &[u32]) -> u32 {
        0
    }
    pub fn terminate_pids(_pids: &[u32]) -> u32 {
        0
    }
    pub fn add_firewall_block_rules(_exe_path: &str, _rule_hash: &str) -> Result<(), String> {
        Err("Firewall blocking is only supported on Windows".into())
    }
    pub fn delete_firewall_rules(_rule_hash: &str) -> Result<(), String> {
        Ok(())
    }
    pub fn relaunch_as_admin() -> Result<(), String> {
        Err("UAC elevation is only supported on Windows".into())
    }
    pub fn wait_for_pid_exit(_pid: u32, _timeout_ms: u32) {}
}

// ===== TESTS =====
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn protected_process_detection_covers_system_and_self() {
        let self_pid = 12345;
        assert!(is_network_protected_process(&[0], self_pid, "anything.exe"));
        assert!(is_network_protected_process(&[4], self_pid, "System"));
        assert!(is_network_protected_process(&[self_pid], self_pid, "myapp.exe"));
        assert!(is_network_protected_process(&[888], self_pid, "svchost.exe"));
        assert!(is_network_protected_process(&[888], self_pid, "LSASS.EXE"));
        assert!(is_network_protected_process(&[888], self_pid, "NotchFlow.exe"));
        assert!(!is_network_protected_process(&[888], self_pid, "chrome.exe"));
        assert!(!is_network_protected_process(&[888, 889], self_pid, "discord.exe"));
    }

    #[test]
    fn rule_hash_is_deterministic_and_case_insensitive() {
        let h1 = compute_rule_hash(r"C:\Program Files\Google\Chrome\chrome.exe");
        let h2 = compute_rule_hash(r"c:\program files\google\chrome\chrome.exe");
        assert_eq!(h1, h2);
        assert_eq!(h1.len(), 16);
        let (out_name, in_name) = firewall_rule_names(&h1);
        assert!(out_name.starts_with(RULE_PREFIX_OUT));
        assert!(in_name.starts_with(RULE_PREFIX_IN));
    }

    #[test]
    fn firewall_path_validation_rejects_injection_and_missing_files() {
        assert!(validate_firewall_exe_path("").is_err());
        assert!(validate_firewall_exe_path("C:\\app\"evil.exe").is_err());
        assert!(validate_firewall_exe_path("C:\\app\nevil.exe").is_err());
        assert!(validate_firewall_exe_path("C:\\nonexistent\\path\\missing_12345.exe").is_err());

        let current_exe = std::env::current_exe().expect("current exe");
        assert!(validate_firewall_exe_path(&current_exe.to_string_lossy()).is_ok());
    }

    #[test]
    fn group_process_samples_aggregates_pids_traffic_and_rates() {
        let samples = vec![
            RawProcessSample {
                pid: 100,
                exe_name: "chrome.exe".into(),
                exe_path: Some(r"C:\Apps\Chrome.exe".into()),
                rx_delta: 2000,
                tx_delta: 500,
                connections: 3,
            },
            RawProcessSample {
                pid: 101,
                exe_name: "chrome.exe".into(),
                exe_path: Some(r"c:\apps\chrome.exe".into()),
                rx_delta: 3000,
                tx_delta: 1500,
                connections: 4,
            },
            RawProcessSample {
                pid: 200,
                exe_name: "svchost.exe".into(),
                exe_path: Some(r"C:\Windows\System32\svchost.exe".into()),
                rx_delta: 100,
                tx_delta: 50,
                connections: 2,
            },
        ];

        let mut totals = HashMap::new();
        let blocked = HashMap::new();
        let (active, blocked_out) =
            group_process_samples(samples, &mut totals, &blocked, Some(2.0), 9999);

        assert!(blocked_out.is_empty());
        assert_eq!(active.len(), 2);

        let chrome = active.iter().find(|e| e.exe_name == "chrome.exe").unwrap();
        assert_eq!(chrome.pids.len(), 2);
        assert_eq!(chrome.active_connections, 7);
        assert_eq!(chrome.total_download_bytes, 5000);
        assert_eq!(chrome.total_upload_bytes, 2000);
        assert_eq!(chrome.download_bps, 2500.0);
        assert_eq!(chrome.upload_bps, 1000.0);
        assert!(!chrome.is_protected);

        let svchost = active.iter().find(|e| e.exe_name == "svchost.exe").unwrap();
        assert!(svchost.is_protected);
    }

    #[test]
    fn demo_mode_supports_kill_disconnect_and_unblock() {
        let db = Arc::new(Database::open_in_memory().expect("in-memory db"));
        let manager = NetworkProcessManager {
            db,
            elevated: false,
            etw_active: Arc::new(AtomicBool::new(false)),
            pid_counters: Arc::new(Mutex::new(HashMap::new())),
            app_totals: Mutex::new(HashMap::new()),
            last_sample_time: Mutex::new(None),
            blocked_apps: Mutex::new(HashMap::new()),
            sys: Mutex::new(System::new()),
            demo_state: Mutex::new(DemoNetworkState::default()),
        };

        let snap1 = manager.snapshot(true);
        assert!(snap1.elevated);
        assert_eq!(snap1.processes.len(), 5);
        assert!(snap1.blocked_apps.is_empty());

        let svchost_key = r"c:\windows\system32\svchost.exe";
        assert!(manager.kill_app(svchost_key, true).is_err());
        assert!(manager.disconnect_app(svchost_key, true).is_err());

        let discord_key = r"c:\users\demo\appdata\local\discord\app-1.0\discord.exe";
        manager.disconnect_app(discord_key, true).expect("disconnect");
        let snap2 = manager.snapshot(true);
        assert_eq!(snap2.blocked_apps.len(), 1);
        assert_eq!(snap2.blocked_apps[0].app_key, discord_key);
        assert!(!snap2.processes.iter().any(|p| p.app_key == discord_key));

        manager.unblock_app(discord_key, true).expect("unblock");
        let snap3 = manager.snapshot(true);
        assert!(snap3.blocked_apps.is_empty());
        assert!(snap3.processes.iter().any(|p| p.app_key == discord_key));

        let steam_key = r"c:\program files (x86)\steam\steam.exe";
        manager.kill_app(steam_key, true).expect("kill steam");
        let snap4 = manager.snapshot(true);
        assert!(!snap4.processes.iter().any(|p| p.app_key == steam_key));
    }
}
