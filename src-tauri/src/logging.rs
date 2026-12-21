// ===== DEPENDENCIES / IMPORTS =====
use chrono::Utc;
use serde::Serialize;
use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::PathBuf;
use std::sync::Mutex;

// ===== TYPES / ENUMS / INTERFACES =====
#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum LogLevel {
    Info,
    Warn,
    Error,
}

#[derive(Debug, Serialize)]
struct LogEntry<'a> {
    timestamp: String,
    level: LogLevel,
    module: &'a str,
    message: &'a str,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<&'a str>,
}

// ===== CONFIGURATION =====
const MAX_LOG_BYTES: u64 = 2 * 1024 * 1024;
static LOG_LOCK: Mutex<()> = Mutex::new(());

// ===== CORE LOGIC =====
pub fn log_file_path() -> PathBuf {
    let base = dirs::data_local_dir().unwrap_or_else(|| PathBuf::from("."));
    base.join("NotchFlow").join("logs").join("notchflow.log")
}

pub fn write_log(level: LogLevel, module: &str, message: &str, error: Option<&str>) {
    let Ok(_guard) = LOG_LOCK.lock() else {
        return;
    };
    let path = log_file_path();
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }

    let needs_rotate = fs::metadata(&path)
        .map(|m| m.len() >= MAX_LOG_BYTES)
        .unwrap_or(false);

    let file = if needs_rotate {
        File::create(&path)
    } else {
        OpenOptions::new().create(true).append(true).open(&path)
    };

    let Ok(mut f) = file else {
        return;
    };

    let entry = LogEntry {
        timestamp: Utc::now().to_rfc3339(),
        level,
        module,
        message,
        error,
    };

    if let Ok(line) = serde_json::to_string(&entry) {
        let _ = writeln!(f, "{line}");
    }
}

pub fn info(module: &str, message: &str) {
    write_log(LogLevel::Info, module, message, None);
}

pub fn warn(module: &str, message: &str, error: Option<&str>) {
    write_log(LogLevel::Warn, module, message, error);
}

pub fn error(module: &str, message: &str, err: &str) {
    write_log(LogLevel::Error, module, message, Some(err));
}
