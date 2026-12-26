// ===== DEPENDENCIES / IMPORTS =====
use crate::sensors::types::HistoryPoint;
use crate::storage::layouts::{builtin_layouts, NotchLayout, DEFAULT_LAYOUT_ID};
use crate::storage::profiles::{builtin_profiles, NotchProfile};
use crate::storage::settings::AppSettings;
use crate::window::positions::EdgeOffset;
use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

// ===== TYPES / ENUMS / INTERFACES =====
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum HistoryRange {
    OneMin,
    FiveMin,
    ThirtyMin,
    OneHour,
    TwentyFourHours,
}

impl HistoryRange {
    pub fn duration_ms(self) -> i64 {
        match self {
            HistoryRange::OneMin => 60_000,
            HistoryRange::FiveMin => 300_000,
            HistoryRange::ThirtyMin => 1_800_000,
            HistoryRange::OneHour => 3_600_000,
            HistoryRange::TwentyFourHours => 86_400_000,
        }
    }

    pub fn bucket_ms(self) -> i64 {
        match self {
            HistoryRange::OneMin => 1_000,
            HistoryRange::FiveMin => 2_000,
            HistoryRange::ThirtyMin => 10_000,
            HistoryRange::OneHour => 20_000,
            HistoryRange::TwentyFourHours => 300_000,
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
pub struct HistorySummary {
    pub sample_count: usize,
    pub avg_cpu_pct: Option<f64>,
    pub max_cpu_pct: Option<f64>,
    pub avg_ram_pct: Option<f64>,
    pub max_ram_pct: Option<f64>,
    pub avg_gpu_pct: Option<f64>,
    pub max_gpu_pct: Option<f64>,
    pub max_cpu_temp_c: Option<f64>,
    pub max_gpu_temp_c: Option<f64>,
    pub peak_net_down_bps: Option<f64>,
    pub peak_net_up_bps: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AnalyticsPayload {
    pub range: HistoryRange,
    pub points: Vec<HistoryPoint>,
    pub summary: HistorySummary,
    pub retention_hours: u32,
    pub history_enabled: bool,
}

pub fn compute_history_summary(points: &[HistoryPoint]) -> HistorySummary {
    fn avg(iter: impl Iterator<Item = Option<f64>>) -> Option<f64> {
        let mut sum = 0.0;
        let mut count = 0usize;
        for v in iter.flatten() {
            if v.is_finite() {
                sum += v;
                count += 1;
            }
        }
        if count > 0 {
            Some(sum / count as f64)
        } else {
            None
        }
    }

    fn max_val(iter: impl Iterator<Item = Option<f64>>) -> Option<f64> {
        iter.flatten()
            .filter(|v| v.is_finite())
            .reduce(f64::max)
    }

    HistorySummary {
        sample_count: points.len(),
        avg_cpu_pct: avg(points.iter().map(|p| p.cpu_pct)),
        max_cpu_pct: max_val(points.iter().map(|p| p.cpu_pct)),
        avg_ram_pct: avg(points.iter().map(|p| p.ram_pct)),
        max_ram_pct: max_val(points.iter().map(|p| p.ram_pct)),
        avg_gpu_pct: avg(points.iter().map(|p| p.gpu_pct)),
        max_gpu_pct: max_val(points.iter().map(|p| p.gpu_pct)),
        max_cpu_temp_c: max_val(points.iter().map(|p| p.cpu_temp_c)),
        max_gpu_temp_c: max_val(points.iter().map(|p| p.gpu_temp_c)),
        peak_net_down_bps: max_val(points.iter().map(|p| p.net_down_bps)),
        peak_net_up_bps: max_val(points.iter().map(|p| p.net_up_bps)),
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct BlockedNetworkApp {
    pub app_key: String,
    pub display_name: String,
    pub exe_path: String,
    pub rule_hash: String,
    pub blocked_at_ms: i64,
}

pub struct Database {
    conn: Mutex<Connection>,
}

// ===== CONFIGURATION =====
const SCHEMA_VERSION_1: &str = "
CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    applied_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL,
    updated_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS monitor_positions (
    monitor_name TEXT NOT NULL,
    position TEXT NOT NULL,
    offset_x INTEGER NOT NULL DEFAULT 0,
    offset_y INTEGER NOT NULL DEFAULT 0,
    custom_x INTEGER,
    custom_y INTEGER,
    updated_at_ms INTEGER NOT NULL,
    PRIMARY KEY (monitor_name, position)
);

CREATE TABLE IF NOT EXISTS metric_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    recorded_at_ms INTEGER NOT NULL,
    cpu_pct REAL,
    ram_pct REAL,
    gpu_pct REAL,
    cpu_temp_c REAL,
    gpu_temp_c REAL,
    net_down_bps REAL,
    net_up_bps REAL
);

CREATE INDEX IF NOT EXISTS idx_metric_history_recorded_at
ON metric_history (recorded_at_ms);

CREATE TABLE IF NOT EXISTS profiles (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    updated_at_ms INTEGER NOT NULL
);
";

const SCHEMA_VERSION_2: &str = "
CREATE TABLE IF NOT EXISTS notch_layouts (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    is_builtin INTEGER NOT NULL DEFAULT 0,
    payload_json TEXT NOT NULL,
    updated_at_ms INTEGER NOT NULL
);
";

const SCHEMA_VERSION_4: &str = "
CREATE TABLE IF NOT EXISTS network_blocked_apps (
    app_key TEXT PRIMARY KEY,
    display_name TEXT NOT NULL,
    exe_path TEXT NOT NULL,
    rule_hash TEXT NOT NULL,
    blocked_at_ms INTEGER NOT NULL
);
";

// ===== CORE LOGIC =====
pub fn default_db_path() -> PathBuf {
    let base = dirs::data_local_dir().unwrap_or_else(|| PathBuf::from("."));
    base.join("NotchFlow").join("notchflow.db")
}

impl Database {
    pub fn open_at(path: &Path) -> Result<Self, String> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create DB directory: {e}"))?;
        }
        let conn = Connection::open(path).map_err(|e| format!("Failed to open SQLite DB: {e}"))?;
        let db = Self {
            conn: Mutex::new(conn),
        };
        db.migrate()?;
        Ok(db)
    }

    #[cfg(test)]
    pub fn open_in_memory() -> Result<Self, String> {
        let conn = Connection::open_in_memory()
            .map_err(|e| format!("Failed to open in-memory SQLite DB: {e}"))?;
        let db = Self {
            conn: Mutex::new(conn),
        };
        db.migrate()?;
        Ok(db)
    }

    fn migrate(&self) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.pragma_update(None, "journal_mode", "WAL")
            .unwrap_or(());
        conn.execute_batch(SCHEMA_VERSION_1)
            .map_err(|e| format!("Schema migration v1 failed: {e}"))?;

        let now = Utc::now().timestamp_millis();
        conn.execute(
            "INSERT OR IGNORE INTO schema_migrations (version, applied_at_ms) VALUES (?1, ?2)",
            params![1, now],
        )
        .map_err(|e| format!("Failed to record migration v1: {e}"))?;

        conn.execute_batch(SCHEMA_VERSION_2)
            .map_err(|e| format!("Schema migration v2 failed: {e}"))?;
        conn.execute(
            "INSERT OR IGNORE INTO schema_migrations (version, applied_at_ms) VALUES (?1, ?2)",
            params![2, now],
        )
        .map_err(|e| format!("Failed to record migration v2: {e}"))?;

        for layout in builtin_layouts() {
            if let Ok(json) = serde_json::to_string(&layout) {
                conn.execute(
                    "INSERT OR IGNORE INTO notch_layouts (id, name, is_builtin, payload_json, updated_at_ms)
                     VALUES (?1, ?2, ?3, ?4, ?5)",
                    params![
                        layout.id,
                        layout.name,
                        if layout.is_builtin { 1 } else { 0 },
                        json,
                        layout.updated_at_ms
                    ],
                )
                .map_err(|e| format!("Failed to seed builtin layout '{}': {e}", layout.id))?;
            }
        }

        // Migration v3: seed the 7 built-in profiles into the existing profiles table.
        conn.execute(
            "INSERT OR IGNORE INTO schema_migrations (version, applied_at_ms) VALUES (?1, ?2)",
            params![3, now],
        )
        .map_err(|e| format!("Failed to record migration v3: {e}"))?;

        for profile in builtin_profiles() {
            if let Ok(json) = serde_json::to_string(&profile) {
                conn.execute(
                    "INSERT OR IGNORE INTO profiles (id, name, payload_json, updated_at_ms)
                     VALUES (?1, ?2, ?3, ?4)",
                    params![profile.id, profile.name, json, profile.updated_at_ms],
                )
                .map_err(|e| format!("Failed to seed builtin profile '{}': {e}", profile.id))?;
            }
        }

        // Migration v4: persist NotchFlow-managed network firewall block records.
        conn.execute_batch(SCHEMA_VERSION_4)
            .map_err(|e| format!("Schema migration v4 failed: {e}"))?;
        conn.execute(
            "INSERT OR IGNORE INTO schema_migrations (version, applied_at_ms) VALUES (?1, ?2)",
            params![4, now],
        )
        .map_err(|e| format!("Failed to record migration v4: {e}"))?;
        Ok(())
    }

    pub fn load_settings(&self) -> Result<AppSettings, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let raw: Option<String> = conn
            .query_row(
                "SELECT value_json FROM app_settings WHERE key = ?1",
                params!["main"],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| format!("Failed to query settings: {e}"))?;

        let mut settings = match raw {
            Some(json) => serde_json::from_str::<AppSettings>(&json).unwrap_or_default(),
            None => AppSettings::default(),
        };

        let mut stmt = conn
            .prepare(
                "SELECT monitor_name, position, offset_x, offset_y, custom_x, custom_y
                 FROM monitor_positions",
            )
            .map_err(|e| format!("Failed to prepare monitor_positions query: {e}"))?;
        let rows = stmt
            .query_map([], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    EdgeOffset {
                        offset_x: row.get(2)?,
                        offset_y: row.get(3)?,
                        custom_x: row.get(4)?,
                        custom_y: row.get(5)?,
                        edge_ratio: None,
                    },
                ))
            })
            .map_err(|e| format!("Failed to query monitor_positions: {e}"))?;

        for row in rows.flatten() {
            let key = format!("{}::{}", row.0, row.1);
            let mut offset = row.2;
            if offset.edge_ratio.is_none() {
                offset.edge_ratio = settings
                    .position_offsets
                    .get(&key)
                    .and_then(|existing| existing.edge_ratio);
            }
            settings.position_offsets.insert(key, offset);
        }

        let _ = settings.validate_and_clamp();
        Ok(settings)
    }

    pub fn save_settings(&self, settings: &AppSettings) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = Utc::now().timestamp_millis();
        let json = serde_json::to_string(settings)
            .map_err(|e| format!("Failed to serialize settings: {e}"))?;

        let tx = conn
            .unchecked_transaction()
            .map_err(|e| format!("Failed to begin transaction: {e}"))?;

        tx.execute(
            "INSERT INTO app_settings (key, value_json, updated_at_ms)
             VALUES (?1, ?2, ?3)
             ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at_ms = excluded.updated_at_ms",
            params!["main", json, now],
        )
        .map_err(|e| format!("Failed to save settings: {e}"))?;

        for (compound_key, offset) in &settings.position_offsets {
            if let Some((monitor_name, position)) = compound_key.split_once("::") {
                tx.execute(
                    "INSERT INTO monitor_positions (monitor_name, position, offset_x, offset_y, custom_x, custom_y, updated_at_ms)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
                     ON CONFLICT(monitor_name, position) DO UPDATE SET
                        offset_x = excluded.offset_x,
                        offset_y = excluded.offset_y,
                        custom_x = excluded.custom_x,
                        custom_y = excluded.custom_y,
                        updated_at_ms = excluded.updated_at_ms",
                    params![
                        monitor_name,
                        position,
                        offset.offset_x,
                        offset.offset_y,
                        offset.custom_x,
                        offset.custom_y,
                        now
                    ],
                )
                .map_err(|e| format!("Failed to upsert monitor position: {e}"))?;
            }
        }

        tx.commit()
            .map_err(|e| format!("Failed to commit settings transaction: {e}"))?;
        Ok(())
    }

    pub fn insert_history_batch(&self, points: &[HistoryPoint]) -> Result<usize, String> {
        if points.is_empty() {
            return Ok(0);
        }
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tx = conn
            .unchecked_transaction()
            .map_err(|e| format!("Failed to begin history transaction: {e}"))?;

        {
            let mut stmt = tx
                .prepare(
                    "INSERT INTO metric_history
                     (recorded_at_ms, cpu_pct, ram_pct, gpu_pct, cpu_temp_c, gpu_temp_c, net_down_bps, net_up_bps)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                )
                .map_err(|e| format!("Failed to prepare history insert: {e}"))?;

            for p in points {
                stmt.execute(params![
                    p.timestamp_ms,
                    p.cpu_pct,
                    p.ram_pct,
                    p.gpu_pct,
                    p.cpu_temp_c,
                    p.gpu_temp_c,
                    p.net_down_bps,
                    p.net_up_bps
                ])
                .map_err(|e| format!("Failed to insert history point: {e}"))?;
            }
        }

        tx.commit()
            .map_err(|e| format!("Failed to commit history batch: {e}"))?;
        Ok(points.len())
    }

    pub fn query_recent_history(&self, limit: usize) -> Result<Vec<HistoryPoint>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT recorded_at_ms, cpu_pct, ram_pct, gpu_pct, cpu_temp_c, gpu_temp_c, net_down_bps, net_up_bps
                 FROM metric_history
                 ORDER BY recorded_at_ms DESC
                 LIMIT ?1",
            )
            .map_err(|e| format!("Failed to prepare history query: {e}"))?;

        let rows = stmt
            .query_map(params![limit as i64], |row| {
                Ok(HistoryPoint {
                    timestamp_ms: row.get(0)?,
                    cpu_pct: row.get(1)?,
                    ram_pct: row.get(2)?,
                    gpu_pct: row.get(3)?,
                    cpu_temp_c: row.get(4)?,
                    gpu_temp_c: row.get(5)?,
                    net_down_bps: row.get(6)?,
                    net_up_bps: row.get(7)?,
                })
            })
            .map_err(|e| format!("Failed to execute history query: {e}"))?;

        let mut out: Vec<HistoryPoint> = rows.filter_map(Result::ok).collect();
        out.reverse();
        Ok(out)
    }

    pub fn query_history_range(
        &self,
        since_ms: i64,
        bucket_ms: i64,
        max_points: usize,
    ) -> Result<Vec<HistoryPoint>, String> {
        let safe_bucket = bucket_ms.max(1);
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT
                    (recorded_at_ms / ?2) * ?2 AS bucket_ts,
                    AVG(cpu_pct),
                    AVG(ram_pct),
                    AVG(gpu_pct),
                    AVG(cpu_temp_c),
                    AVG(gpu_temp_c),
                    AVG(net_down_bps),
                    AVG(net_up_bps)
                 FROM metric_history
                 WHERE recorded_at_ms >= ?1
                 GROUP BY bucket_ts
                 ORDER BY bucket_ts ASC
                 LIMIT ?3",
            )
            .map_err(|e| format!("Failed to prepare range history query: {e}"))?;

        let rows = stmt
            .query_map(params![since_ms, safe_bucket, max_points as i64], |row| {
                Ok(HistoryPoint {
                    timestamp_ms: row.get(0)?,
                    cpu_pct: row.get(1)?,
                    ram_pct: row.get(2)?,
                    gpu_pct: row.get(3)?,
                    cpu_temp_c: row.get(4)?,
                    gpu_temp_c: row.get(5)?,
                    net_down_bps: row.get(6)?,
                    net_up_bps: row.get(7)?,
                })
            })
            .map_err(|e| format!("Failed to query history range: {e}"))?;

        Ok(rows.filter_map(Result::ok).collect())
    }

    pub fn clear_history(&self) -> Result<usize, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM metric_history", [])
            .map_err(|e| format!("Failed to clear history: {e}"))
    }

    pub fn prune_history_older_than(&self, cutoff_ms: i64) -> Result<usize, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "DELETE FROM metric_history WHERE recorded_at_ms < ?1",
            params![cutoff_ms],
        )
        .map_err(|e| format!("Failed to prune old history: {e}"))
    }

    pub fn list_blocked_network_apps(&self) -> Result<Vec<BlockedNetworkApp>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT app_key, display_name, exe_path, rule_hash, blocked_at_ms
                 FROM network_blocked_apps
                 ORDER BY blocked_at_ms DESC",
            )
            .map_err(|e| format!("Failed to prepare blocked apps query: {e}"))?;

        let rows = stmt
            .query_map([], |row| {
                Ok(BlockedNetworkApp {
                    app_key: row.get(0)?,
                    display_name: row.get(1)?,
                    exe_path: row.get(2)?,
                    rule_hash: row.get(3)?,
                    blocked_at_ms: row.get(4)?,
                })
            })
            .map_err(|e| format!("Failed to query blocked apps: {e}"))?;

        Ok(rows.filter_map(Result::ok).collect())
    }

    pub fn upsert_blocked_network_app(&self, app: &BlockedNetworkApp) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO network_blocked_apps (app_key, display_name, exe_path, rule_hash, blocked_at_ms)
             VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(app_key) DO UPDATE SET
               display_name = excluded.display_name,
               exe_path = excluded.exe_path,
               rule_hash = excluded.rule_hash,
               blocked_at_ms = excluded.blocked_at_ms",
            params![
                app.app_key,
                app.display_name,
                app.exe_path,
                app.rule_hash,
                app.blocked_at_ms
            ],
        )
        .map_err(|e| format!("Failed to save blocked app '{}': {e}", app.app_key))?;
        Ok(())
    }

    pub fn delete_blocked_network_app(&self, app_key: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "DELETE FROM network_blocked_apps WHERE app_key = ?1",
            params![app_key],
        )
        .map_err(|e| format!("Failed to delete blocked app '{app_key}': {e}"))?;
        Ok(())
    }

    pub fn clear_blocked_network_apps(&self) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM network_blocked_apps", [])
            .map_err(|e| format!("Failed to clear blocked apps: {e}"))?;
        Ok(())
    }

    pub fn list_layouts(&self) -> Result<Vec<NotchLayout>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT payload_json FROM notch_layouts
                 ORDER BY is_builtin DESC, updated_at_ms ASC, name ASC",
            )
            .map_err(|e| format!("Failed to prepare layout list query: {e}"))?;

        let rows = stmt
            .query_map([], |row| row.get::<_, String>(0))
            .map_err(|e| format!("Failed to query layouts: {e}"))?;

        let out = rows
            .filter_map(Result::ok)
            .filter_map(|raw| serde_json::from_str::<NotchLayout>(&raw).ok())
            .collect();
        Ok(out)
    }

    pub fn get_layout(&self, id: &str) -> Result<Option<NotchLayout>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let raw: Option<String> = conn
            .query_row(
                "SELECT payload_json FROM notch_layouts WHERE id = ?1",
                params![id],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| format!("Failed to fetch layout '{id}': {e}"))?;
        Ok(raw.and_then(|s| serde_json::from_str::<NotchLayout>(&s).ok()))
    }

    pub fn save_layout(&self, layout: &NotchLayout) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let json = serde_json::to_string(layout)
            .map_err(|e| format!("Failed to serialize layout: {e}"))?;
        conn.execute(
            "INSERT INTO notch_layouts (id, name, is_builtin, payload_json, updated_at_ms)
             VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(id) DO UPDATE SET
                name = excluded.name,
                payload_json = excluded.payload_json,
                updated_at_ms = excluded.updated_at_ms",
            params![
                layout.id,
                layout.name,
                if layout.is_builtin { 1 } else { 0 },
                json,
                layout.updated_at_ms
            ],
        )
        .map_err(|e| format!("Failed to save layout '{}': {e}", layout.id))?;
        Ok(())
    }

    pub fn delete_layout(&self, id: &str) -> Result<(), String> {
        if id == DEFAULT_LAYOUT_ID {
            return Err("The default layout cannot be deleted".into());
        }
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM notch_layouts WHERE id = ?1", params![id])
            .map_err(|e| format!("Failed to delete layout '{id}': {e}"))?;
        Ok(())
    }

    pub fn list_profiles(&self) -> Result<Vec<NotchProfile>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare("SELECT payload_json FROM profiles ORDER BY updated_at_ms ASC, name ASC")
            .map_err(|e| format!("Failed to prepare profiles query: {e}"))?;
        let rows = stmt
            .query_map([], |row| row.get::<_, String>(0))
            .map_err(|e| format!("Failed to query profiles: {e}"))?;
        Ok(rows
            .filter_map(Result::ok)
            .filter_map(|raw| serde_json::from_str::<NotchProfile>(&raw).ok())
            .collect())
    }

    pub fn get_profile(&self, id: &str) -> Result<Option<NotchProfile>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let raw: Option<String> = conn
            .query_row(
                "SELECT payload_json FROM profiles WHERE id = ?1",
                params![id],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| format!("Failed to fetch profile '{id}': {e}"))?;
        Ok(raw.and_then(|s| serde_json::from_str::<NotchProfile>(&s).ok()))
    }

    pub fn save_profile(&self, profile: &NotchProfile) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let json = serde_json::to_string(profile)
            .map_err(|e| format!("Failed to serialize profile: {e}"))?;
        conn.execute(
            "INSERT INTO profiles (id, name, payload_json, updated_at_ms)
             VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(id) DO UPDATE SET
                name = excluded.name,
                payload_json = excluded.payload_json,
                updated_at_ms = excluded.updated_at_ms",
            params![profile.id, profile.name, json, profile.updated_at_ms],
        )
        .map_err(|e| format!("Failed to save profile '{}': {e}", profile.id))?;
        Ok(())
    }

    pub fn delete_profile(&self, id: &str) -> Result<(), String> {
        let existing = self
            .get_profile(id)?
            .ok_or_else(|| format!("Profile '{id}' not found"))?;
        if existing.is_builtin {
            return Err("Built-in profiles cannot be deleted".into());
        }
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM profiles WHERE id = ?1", params![id])
            .map_err(|e| format!("Failed to delete profile '{id}': {e}"))?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::window::positions::NotchPosition;

    #[test]
    fn settings_and_monitor_positions_roundtrip() {
        let db = Database::open_in_memory().expect("in-memory db");
        let mut s = AppSettings {
            scale: 1.25,
            demo_mode: true,
            position: NotchPosition::TopCenter,
            ..Default::default()
        };
        s.set_current_offset(EdgeOffset {
            offset_x: 12,
            offset_y: 8,
            custom_x: None,
            custom_y: None,
            edge_ratio: Some(0.25),
        });
        db.save_settings(&s).expect("save settings");

        let loaded = db.load_settings().expect("load settings");
        assert_eq!(loaded.scale, 1.25);
        assert!(loaded.demo_mode);
        assert_eq!(loaded.position, NotchPosition::TopCenter);
        assert_eq!(loaded.current_offset().offset_x, 12);
        assert_eq!(loaded.current_offset().offset_y, 8);
        assert_eq!(loaded.current_offset().edge_ratio, Some(0.25));
    }

    #[test]
    fn history_batch_insert_query_and_prune() {
        let db = Database::open_in_memory().expect("in-memory db");
        let batch = vec![
            HistoryPoint {
                timestamp_ms: 1000,
                cpu_pct: Some(25.0),
                ram_pct: Some(50.0),
                gpu_pct: Some(10.0),
                cpu_temp_c: None,
                gpu_temp_c: None,
                net_down_bps: Some(1024.0),
                net_up_bps: Some(256.0),
            },
            HistoryPoint {
                timestamp_ms: 2000,
                cpu_pct: Some(40.0),
                ram_pct: Some(55.0),
                gpu_pct: Some(30.0),
                cpu_temp_c: Some(61.5),
                gpu_temp_c: Some(52.0),
                net_down_bps: Some(2048.0),
                net_up_bps: Some(512.0),
            },
        ];
        assert_eq!(db.insert_history_batch(&batch).expect("insert"), 2);
        let rows = db.query_recent_history(10).expect("query");
        assert_eq!(rows.len(), 2);
        assert_eq!(rows[0].timestamp_ms, 1000);
        assert_eq!(rows[1].cpu_temp_c, Some(61.5));

        let pruned = db.prune_history_older_than(1500).expect("prune");
        assert_eq!(pruned, 1);
        assert_eq!(db.query_recent_history(10).expect("query").len(), 1);
    }

    #[test]
    fn migration_v2_seeds_builtins_and_supports_layout_crud() {
        let db = Database::open_in_memory().expect("in-memory db");
        let list = db.list_layouts().expect("list layouts");
        assert_eq!(list.len(), 3);
        assert!(list.iter().any(|l| l.id == "default"));
        assert!(list.iter().any(|l| l.id == "minimal"));
        assert!(list.iter().any(|l| l.id == "full-vitals"));

        let mut custom = list[0].clone();
        custom.id = "gaming-custom".into();
        custom.name = "Gaming Focus".into();
        custom.is_builtin = false;
        custom.validate().expect("valid");
        db.save_layout(&custom).expect("save custom");

        let loaded = db.get_layout("gaming-custom").expect("get").expect("exists");
        assert_eq!(loaded.name, "Gaming Focus");

        assert!(db.delete_layout("default").is_err());
        db.delete_layout("gaming-custom").expect("delete custom");
        assert!(db.get_layout("gaming-custom").expect("get").is_none());
    }

    #[test]
    fn history_range_aggregation_summary_and_clear() {
        let db = Database::open_in_memory().expect("in-memory db");
        let batch = vec![
            HistoryPoint {
                timestamp_ms: 1000,
                cpu_pct: Some(20.0),
                ram_pct: Some(40.0),
                gpu_pct: None,
                cpu_temp_c: None,
                gpu_temp_c: None,
                net_down_bps: Some(1000.0),
                net_up_bps: Some(200.0),
            },
            HistoryPoint {
                timestamp_ms: 10_200,
                cpu_pct: Some(30.0),
                ram_pct: Some(50.0),
                gpu_pct: Some(10.0),
                cpu_temp_c: Some(55.0),
                gpu_temp_c: None,
                net_down_bps: Some(2000.0),
                net_up_bps: Some(400.0),
            },
            HistoryPoint {
                timestamp_ms: 10_800,
                cpu_pct: Some(50.0),
                ram_pct: Some(60.0),
                gpu_pct: Some(30.0),
                cpu_temp_c: Some(65.0),
                gpu_temp_c: None,
                net_down_bps: Some(4000.0),
                net_up_bps: Some(800.0),
            },
        ];
        db.insert_history_batch(&batch).expect("insert");

        // Filter out ts=1000 and bucket [10_000..19_999] into one averaged point.
        let agg = db.query_history_range(5_000, 10_000, 100).expect("agg");
        assert_eq!(agg.len(), 1);
        assert_eq!(agg[0].timestamp_ms, 10_000);
        assert_eq!(agg[0].cpu_pct, Some(40.0));
        assert_eq!(agg[0].ram_pct, Some(55.0));
        assert_eq!(agg[0].gpu_pct, Some(20.0));
        assert_eq!(agg[0].cpu_temp_c, Some(60.0));
        assert_eq!(agg[0].gpu_temp_c, None);

        let summary = compute_history_summary(&batch);
        assert_eq!(summary.sample_count, 3);
        assert_eq!(summary.max_cpu_pct, Some(50.0));
        assert_eq!(summary.max_cpu_temp_c, Some(65.0));
        assert_eq!(summary.max_gpu_temp_c, None);
        assert_eq!(summary.peak_net_down_bps, Some(4000.0));

        assert_eq!(db.clear_history().expect("clear"), 3);
        assert!(db.query_history_range(0, 1000, 100).expect("empty").is_empty());
    }

    #[test]
    fn migration_v3_seeds_seven_profiles_and_protects_builtins() {
        let db = Database::open_in_memory().expect("in-memory db");
        let list = db.list_profiles().expect("list profiles");
        assert_eq!(list.len(), 7);
        assert!(db.delete_profile("gaming").is_err());

        let mut custom = list[0].clone();
        custom.id = "my-custom-profile".into();
        custom.name = "My Work Profile".into();
        custom.is_builtin = false;
        custom.validate_and_clamp().expect("valid");
        db.save_profile(&custom).expect("save");
        assert!(db.get_profile("my-custom-profile").expect("get").is_some());

        db.delete_profile("my-custom-profile").expect("delete");
        assert!(db.get_profile("my-custom-profile").expect("get").is_none());
    }

    #[test]
    fn reopening_file_db_is_idempotent_and_preserves_settings() {
        let path = std::env::temp_dir().join(format!(
            "notchflow-idempotency-{}.db",
            chrono::Utc::now().timestamp_nanos_opt().unwrap_or(1)
        ));
        {
            let db = Database::open_at(&path).expect("open first");
            let s = AppSettings {
                scale: 1.3,
                ..Default::default()
            };
            db.save_settings(&s).expect("save");
            assert_eq!(db.list_layouts().unwrap().len(), 3);
            assert_eq!(db.list_profiles().unwrap().len(), 7);
        }
        {
            let db2 = Database::open_at(&path).expect("reopen");
            assert_eq!(db2.load_settings().unwrap().scale, 1.3);
            assert_eq!(db2.list_layouts().unwrap().len(), 3);
            assert_eq!(db2.list_profiles().unwrap().len(), 7);
        }
        let _ = std::fs::remove_file(&path);
        let _ = std::fs::remove_file(path.with_extension("db-wal"));
        let _ = std::fs::remove_file(path.with_extension("db-shm"));
    }

    #[test]
    fn blocked_network_apps_crud_roundtrip() {
        let db = Database::open_in_memory().expect("in-memory db");
        assert!(db.list_blocked_network_apps().expect("empty list").is_empty());

        let app1 = BlockedNetworkApp {
            app_key: r"c:\apps\chrome.exe".into(),
            display_name: "Chrome".into(),
            exe_path: r"C:\Apps\chrome.exe".into(),
            rule_hash: "abcdef0123456789".into(),
            blocked_at_ms: 1000,
        };
        let app2 = BlockedNetworkApp {
            app_key: r"c:\apps\discord.exe".into(),
            display_name: "Discord".into(),
            exe_path: r"C:\Apps\discord.exe".into(),
            rule_hash: "1122334455667788".into(),
            blocked_at_ms: 2000,
        };

        db.upsert_blocked_network_app(&app1).expect("insert app1");
        db.upsert_blocked_network_app(&app2).expect("insert app2");

        let listed = db.list_blocked_network_apps().expect("list two");
        assert_eq!(listed.len(), 2);
        assert_eq!(listed[0].app_key, app2.app_key);

        let mut updated = app1.clone();
        updated.display_name = "Google Chrome".into();
        updated.blocked_at_ms = 3000;
        db.upsert_blocked_network_app(&updated).expect("upsert app1");

        let listed_after = db.list_blocked_network_apps().expect("list after upsert");
        assert_eq!(listed_after.len(), 2);
        assert_eq!(listed_after[0].display_name, "Google Chrome");

        db.delete_blocked_network_app(&app2.app_key).expect("delete app2");
        assert_eq!(db.list_blocked_network_apps().unwrap().len(), 1);

        db.clear_blocked_network_apps().expect("clear all");
        assert!(db.list_blocked_network_apps().unwrap().is_empty());
    }
}
