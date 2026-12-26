// ===== DEPENDENCIES / IMPORTS =====
use crate::alerts::notifier;
use crate::alerts::types::{AlertEvent, AlertMetric, AlertSeverity};
use crate::logging;
use crate::sensors::net_processes::{
    self, NetworkActionResult, NetworkProcessSnapshot,
};
use crate::sensors::ram_cleaner::{
    clean_ram_demo, execute_ram_clean, RamCleanResult, RamCleanTrigger,
};
use crate::sensors::types::{HardwareSnapshot, HistoryPoint};
use crate::storage::db::{compute_history_summary, AnalyticsPayload, HistoryRange};
use crate::storage::layouts::{NotchLayout, DEFAULT_LAYOUT_ID};
use crate::storage::profiles::{self, NotchProfile};
use crate::storage::settings::AppSettings;
use crate::window::positions::{EdgeOffset, MonitorInfo, NotchPosition};
use crate::window::{analytics, autostart, fullscreen, hit_test, positions, studio, topmost};
use crate::AppState;
use chrono::Utc;
use std::collections::BTreeMap;
use std::sync::Arc;
use std::time::Instant;
use tauri::{AppHandle, Emitter, State};

// ===== CORE LOGIC =====
#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> Result<AppSettings, String> {
    let guard = state
        .settings
        .lock()
        .unwrap_or_else(|e| e.into_inner());
    Ok(guard.clone())
}

#[tauri::command]
pub fn update_settings(
    app: AppHandle,
    state: State<'_, AppState>,
    mut settings: AppSettings,
) -> Result<AppSettings, String> {
    settings.validate_and_clamp()?;

    let prev_autostart = get_settings_snapshot(&state).start_with_windows;
    if prev_autostart != settings.start_with_windows {
        if let Err(err) = autostart::set_enabled(settings.start_with_windows) {
            logging::warn("commands", "Failed to toggle autostart", Some(&err));
            return Err(err);
        }
    }

    state.save_and_sync_settings(settings.clone())?;
    apply_runtime_window_settings(&app, &settings);

    let _ = app.emit("settings://updated", &settings);
    Ok(settings)
}

#[tauri::command]
pub async fn get_snapshot(state: State<'_, AppState>) -> Result<Option<HardwareSnapshot>, String> {
    let guard = state.latest_snapshot.read().await;
    Ok(guard.clone())
}

#[tauri::command]
pub fn get_monitors(app: AppHandle) -> Vec<MonitorInfo> {
    positions::list_monitors(&app)
}

#[tauri::command]
pub fn set_position(
    app: AppHandle,
    state: State<'_, AppState>,
    position: NotchPosition,
    monitor_name: Option<String>,
) -> Result<AppSettings, String> {
    let updated = state.update_settings(|s| {
        s.position = position;
        if monitor_name.is_some() {
            s.monitor_name = monitor_name;
        }
    })?;
    apply_runtime_window_settings(&app, &updated);
    let _ = app.emit("settings://updated", &updated);
    Ok(updated)
}

#[tauri::command]
pub fn set_custom_position(
    app: AppHandle,
    state: State<'_, AppState>,
    x: i32,
    y: i32,
) -> Result<AppSettings, String> {
    let updated = state.update_settings(|s| {
        s.position = NotchPosition::CustomFloating;
        s.set_current_offset(EdgeOffset {
            offset_x: 0,
            offset_y: 0,
            custom_x: Some(x),
            custom_y: Some(y),
            edge_ratio: None,
        });
    })?;
    apply_runtime_window_settings(&app, &updated);
    let _ = app.emit("settings://updated", &updated);
    Ok(updated)
}

#[tauri::command]
pub fn set_edge_ratio(
    app: AppHandle,
    state: State<'_, AppState>,
    ratio: f64,
) -> Result<AppSettings, String> {
    let clamped = if ratio.is_finite() {
        ratio.clamp(0.0, 1.0)
    } else {
        0.5
    };
    let updated = state.update_settings(|s| {
        let mut current = s.current_offset();
        current.edge_ratio = Some(clamped);
        s.set_current_offset(current);
    })?;
    let _ = app.emit("settings://updated", &updated);
    Ok(updated)
}

#[tauri::command]
pub fn set_notch_dragging(dragging: bool) {
    hit_test::set_dragging(dragging);
}

#[tauri::command]
pub fn reset_position(app: AppHandle, state: State<'_, AppState>) -> Result<AppSettings, String> {
    let updated = state.reset_position()?;
    apply_runtime_window_settings(&app, &updated);
    let _ = app.emit("settings://updated", &updated);
    Ok(updated)
}

#[tauri::command]
pub fn update_hit_rect(rect: hit_test::HitRect) {
    hit_test::update_hit_rect(rect);
}

#[tauri::command]
pub fn update_popover_hit_rect(rect: Option<hit_test::HitRect>) {
    hit_test::update_popover_hit_rect(rect);
}

#[tauri::command]
pub async fn get_network_processes(
    state: State<'_, AppState>,
) -> Result<NetworkProcessSnapshot, String> {
    let demo_mode = get_settings_snapshot(&state).demo_mode;
    let manager = Arc::clone(&state.net_processes);
    tokio::task::spawn_blocking(move || manager.snapshot(demo_mode))
        .await
        .map_err(|e| format!("Network process snapshot task failed: {e}"))
}

#[tauri::command]
pub async fn kill_network_process(
    state: State<'_, AppState>,
    app_key: String,
) -> Result<NetworkActionResult, String> {
    let demo_mode = get_settings_snapshot(&state).demo_mode;
    let manager = Arc::clone(&state.net_processes);
    tokio::task::spawn_blocking(move || manager.kill_app(&app_key, demo_mode))
        .await
        .map_err(|e| format!("Kill process task failed: {e}"))?
}

#[tauri::command]
pub async fn disconnect_network_process(
    state: State<'_, AppState>,
    app_key: String,
) -> Result<NetworkActionResult, String> {
    let demo_mode = get_settings_snapshot(&state).demo_mode;
    let manager = Arc::clone(&state.net_processes);
    tokio::task::spawn_blocking(move || manager.disconnect_app(&app_key, demo_mode))
        .await
        .map_err(|e| format!("Disconnect process task failed: {e}"))?
}

#[tauri::command]
pub async fn unblock_network_process(
    state: State<'_, AppState>,
    app_key: String,
) -> Result<NetworkActionResult, String> {
    let demo_mode = get_settings_snapshot(&state).demo_mode;
    let manager = Arc::clone(&state.net_processes);
    tokio::task::spawn_blocking(move || manager.unblock_app(&app_key, demo_mode))
        .await
        .map_err(|e| format!("Unblock process task failed: {e}"))?
}

#[tauri::command]
pub fn relaunch_as_admin(app: AppHandle) -> Result<(), String> {
    net_processes::relaunch_as_admin()?;
    app.exit(0);
    Ok(())
}

#[tauri::command]
pub async fn open_studio(app: AppHandle) -> Result<(), String> {
    studio::open_studio(&app)
}

#[tauri::command]
pub fn toggle_demo_mode(app: AppHandle, state: State<'_, AppState>) -> Result<AppSettings, String> {
    let updated = state.update_settings(|s| {
        s.demo_mode = !s.demo_mode;
    })?;
    state.set_demo_mode(updated.demo_mode);
    let _ = app.emit("settings://updated", &updated);
    Ok(updated)
}

#[tauri::command]
pub fn set_keep_open(
    app: AppHandle,
    state: State<'_, AppState>,
    keep_open: bool,
) -> Result<AppSettings, String> {
    let updated = state.update_settings(|s| {
        s.keep_expanded = keep_open;
    })?;
    let _ = app.emit("settings://updated", &updated);
    Ok(updated)
}

#[tauri::command]
pub fn get_autostart() -> bool {
    autostart::is_enabled()
}

#[tauri::command]
pub fn set_autostart(
    app: AppHandle,
    state: State<'_, AppState>,
    enable: bool,
) -> Result<bool, String> {
    autostart::set_enabled(enable)?;
    let updated = state.update_settings(|s| {
        s.start_with_windows = enable;
    })?;
    let _ = app.emit("settings://updated", &updated);
    Ok(enable)
}

#[tauri::command]
pub fn list_layouts(state: State<'_, AppState>) -> Result<Vec<NotchLayout>, String> {
    state.db.list_layouts()
}

#[tauri::command]
pub fn save_layout(
    app: AppHandle,
    state: State<'_, AppState>,
    mut layout: NotchLayout,
) -> Result<Vec<NotchLayout>, String> {
    layout.validate()?;
    state.db.save_layout(&layout)?;
    let list = state.db.list_layouts()?;
    let _ = app.emit("layouts://updated", &list);
    Ok(list)
}

#[tauri::command]
pub fn delete_layout(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<Vec<NotchLayout>, String> {
    state.db.delete_layout(&id)?;
    let list = state.db.list_layouts()?;
    if get_settings_snapshot(&state).active_layout_id == id {
        let updated = state.update_settings(|s| {
            s.active_layout_id = DEFAULT_LAYOUT_ID.into();
        })?;
        let _ = app.emit("settings://updated", &updated);
    }
    let _ = app.emit("layouts://updated", &list);
    Ok(list)
}

#[tauri::command]
pub fn set_active_layout(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<AppSettings, String> {
    if state.db.get_layout(&id)?.is_none() {
        return Err(format!("Layout '{id}' not found"));
    }
    let updated = state.update_settings(|s| {
        s.active_layout_id = id;
    })?;
    let _ = app.emit("settings://updated", &updated);
    Ok(updated)
}

#[tauri::command]
pub async fn open_analytics(app: AppHandle) -> Result<(), String> {
    analytics::open_analytics(&app)
}

#[tauri::command]
pub async fn get_analytics_history(
    state: State<'_, AppState>,
    range: HistoryRange,
) -> Result<AnalyticsPayload, String> {
    let cfg = get_settings_snapshot(&state);
    let now = Utc::now().timestamp_millis();
    let since = now - range.duration_ms();
    let bucket = range.bucket_ms();

    let ring_points: Vec<HistoryPoint> = {
        let ring = state.live_ring.read().await;
        ring.iter()
            .filter(|p| p.timestamp_ms >= since)
            .cloned()
            .collect()
    };

    let points = if cfg.demo_mode {
        ring_points
    } else {
        let db_points = state.db.query_history_range(since, bucket, 360)?;
        let mut merged: BTreeMap<i64, HistoryPoint> = BTreeMap::new();
        for p in db_points {
            let key = (p.timestamp_ms / bucket) * bucket;
            merged.insert(key, p);
        }
        // Overlay fresh in-memory samples so 1m/5m graphs update even before batch flush.
        for p in ring_points {
            let key = (p.timestamp_ms / bucket) * bucket;
            merged.entry(key).or_insert(p);
        }
        merged.into_values().collect()
    };

    let summary = compute_history_summary(&points);
    Ok(AnalyticsPayload {
        range,
        points,
        summary,
        retention_hours: cfg.history_retention_hours,
        history_enabled: cfg.history_enabled,
    })
}

#[tauri::command]
pub async fn clear_history(state: State<'_, AppState>) -> Result<usize, String> {
    let deleted = state.db.clear_history()?;
    let mut ring = state.live_ring.write().await;
    ring.clear();
    Ok(deleted)
}

#[tauri::command]
pub fn list_profiles(state: State<'_, AppState>) -> Result<Vec<NotchProfile>, String> {
    state.db.list_profiles()
}

#[tauri::command]
pub fn save_profile(
    app: AppHandle,
    state: State<'_, AppState>,
    mut profile: NotchProfile,
) -> Result<Vec<NotchProfile>, String> {
    profile.validate_and_clamp()?;
    state.db.save_profile(&profile)?;
    let list = state.db.list_profiles()?;
    let _ = app.emit("profiles://updated", &list);
    Ok(list)
}

#[tauri::command]
pub fn delete_profile(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<Vec<NotchProfile>, String> {
    state.db.delete_profile(&id)?;
    let list = state.db.list_profiles()?;
    if get_settings_snapshot(&state).active_profile_id == id {
        let updated = state.update_settings(|s| {
            s.active_profile_id = "custom".into();
        })?;
        let _ = app.emit("settings://updated", &updated);
    }
    let _ = app.emit("profiles://updated", &list);
    Ok(list)
}

#[tauri::command]
pub fn apply_profile(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<AppSettings, String> {
    let profile = state
        .db
        .get_profile(&id)?
        .ok_or_else(|| format!("Profile '{id}' not found"))?;

    let mut layout = profile.layout.clone();
    layout.validate()?;
    state.db.save_layout(&layout)?;

    let updated = state.update_settings(|s| {
        s.active_profile_id = profile.id.clone();
        s.active_layout_id = layout.id.clone();
        s.position = profile.position;
        s.sensor_colors = profile.sensor_colors.clone();
        s.appearance = profile.appearance.clone();
        s.polling_interval_ms = profile.polling_interval_ms;
        s.ui_refresh_ms = profile.ui_refresh_ms;
        s.temp_unit = profile.temp_unit;
        s.network_unit = profile.network_unit;
        s.alerts = profile.alerts.clone();
    })?;

    apply_runtime_window_settings(&app, &updated);
    if let Ok(layouts) = state.db.list_layouts() {
        let _ = app.emit("layouts://updated", &layouts);
    }
    if let Ok(list) = state.db.list_profiles() {
        let _ = app.emit("profiles://updated", &list);
    }
    let _ = app.emit("settings://updated", &updated);
    Ok(updated)
}

#[tauri::command]
pub fn export_profile_json(state: State<'_, AppState>, id: String) -> Result<String, String> {
    let profile = state
        .db
        .get_profile(&id)?
        .ok_or_else(|| format!("Profile '{id}' not found"))?;
    profiles::export_profile_json(&profile)
}

#[tauri::command]
pub fn import_profile_json(
    app: AppHandle,
    state: State<'_, AppState>,
    raw_json: String,
) -> Result<NotchProfile, String> {
    let mut profile = profiles::import_profile_json(&raw_json)?;
    if let Some(existing) = state.db.get_profile(&profile.id)? {
        if existing.is_builtin {
            profile.id = format!("{}-imported-{}", profile.id, Utc::now().timestamp());
        }
    }
    profile.validate_and_clamp()?;
    state.db.save_profile(&profile)?;
    if let Ok(list) = state.db.list_profiles() {
        let _ = app.emit("profiles://updated", &list);
    }
    Ok(profile)
}

#[tauri::command]
pub async fn get_recent_alerts(state: State<'_, AppState>) -> Result<Vec<AlertEvent>, String> {
    let buf = state.recent_alerts.read().await;
    Ok(buf.iter().rev().cloned().collect())
}

#[tauri::command]
pub async fn clear_recent_alerts(state: State<'_, AppState>) -> Result<(), String> {
    let mut buf = state.recent_alerts.write().await;
    buf.clear();
    Ok(())
}

#[tauri::command]
pub async fn trigger_test_alert(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<AlertEvent, String> {
    let now = Utc::now().timestamp_millis();
    let event = AlertEvent {
        id: format!("test-alert-{now}"),
        rule_id: "rule-cpu-temp".into(),
        metric: AlertMetric::CpuTemp,
        severity: AlertSeverity::Warning,
        current_value: 83.0,
        threshold: 80.0,
        unit: "°C".into(),
        title: "NotchFlow Warning: Test Alert".into(),
        message: "Alert pipeline verified — notch expanded temporarily.".into(),
        temp_expand_notch: true,
        duration_secs: 6,
        triggered_at_ms: now,
    };
    notifier::dispatch(&event, true, false);
    {
        let mut buf = state.recent_alerts.write().await;
        if buf.len() >= 50 {
            buf.pop_front();
        }
        buf.push_back(event.clone());
    }
    let _ = app.emit("alerts://triggered", &event);
    Ok(event)
}

#[tauri::command]
pub async fn clean_ram(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<RamCleanResult, String> {
    let cfg = get_settings_snapshot(&state);
    {
        let mut cleaner = state
            .ram_cleaner
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        cleaner.try_begin(
            RamCleanTrigger::Manual,
            Instant::now(),
            cfg.ram_auto_clean_cooldown_secs,
        )?;
    }

    let cleaner_arc = Arc::clone(&state.ram_cleaner);
    let demo_mode = cfg.demo_mode;
    let join_res = tokio::task::spawn_blocking(move || {
        if demo_mode {
            clean_ram_demo(RamCleanTrigger::Manual)
        } else {
            execute_ram_clean(RamCleanTrigger::Manual)
        }
    })
    .await;

    let result = match join_res {
        Ok(res) => {
            let mut cleaner = cleaner_arc.lock().unwrap_or_else(|e| e.into_inner());
            cleaner.finish(RamCleanTrigger::Manual, Instant::now());
            res
        }
        Err(err) => {
            let mut cleaner = cleaner_arc.lock().unwrap_or_else(|e| e.into_inner());
            cleaner.release_without_timestamp();
            return Err(format!("RAM clean task failed: {err}"));
        }
    };

    logging::info(
        "ram_cleaner",
        &format!(
            "Manual RAM clean finished: freed={} bytes, trimmed={}, standby_purged={}, elevated={}, duration_ms={}",
            result.freed_bytes,
            result.trimmed_processes,
            result.standby_purged,
            result.elevated,
            result.duration_ms
        ),
    );
    let _ = app.emit("ram://cleaned", &result);
    Ok(result)
}

// ===== HELPERS =====
fn get_settings_snapshot(state: &State<'_, AppState>) -> AppSettings {
    state
        .settings
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .clone()
}

pub fn apply_runtime_window_settings(app: &AppHandle, settings: &AppSettings) {
    topmost::apply_always_on_top(app, settings.always_on_top);
    fullscreen::set_fullscreen_behavior(app, settings.resolved_fullscreen_behavior());
    hit_test::set_force_click_through(settings.click_through_mode);
    studio::sync_theme(app, settings.studio_theme);
    analytics::sync_theme(app, settings.studio_theme);

    let offset = settings.current_offset();
    let _ = positions::place_notch(
        app,
        settings.position,
        settings.monitor_name.as_deref(),
        settings.scale,
        &offset,
        fullscreen::is_fullscreen_active(),
    );
}
