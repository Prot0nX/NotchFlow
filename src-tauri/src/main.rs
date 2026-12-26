// ===== DEPENDENCIES / IMPORTS =====
#![cfg_attr(all(not(debug_assertions), windows), windows_subsystem = "windows")]

mod alerts;
mod commands;
mod logging;
mod sensors;
mod storage;
mod window;

use alerts::types::AlertEvent;
use sensors::engine;
use sensors::net_processes::{self, NetworkProcessManager};
use sensors::ram_cleaner::RamCleanerState;
use sensors::types::{HardwareSnapshot, HistoryPoint};
use std::collections::VecDeque;
use std::sync::{Arc, Mutex};
use storage::db::{self, Database};
use storage::settings::AppSettings;
use tauri::Manager;
use tokio::sync::RwLock;
use window::positions::{EdgeOffset, NotchPosition};

// ===== TYPES / ENUMS / INTERFACES =====
pub struct AppState {
    pub db: Arc<Database>,
    pub settings: Mutex<AppSettings>,
    pub async_settings: Arc<RwLock<AppSettings>>,
    pub latest_snapshot: Arc<RwLock<Option<HardwareSnapshot>>>,
    pub live_ring: Arc<RwLock<VecDeque<HistoryPoint>>>,
    pub recent_alerts: Arc<RwLock<VecDeque<AlertEvent>>>,
    pub ram_cleaner: Arc<Mutex<RamCleanerState>>,
    pub net_processes: Arc<NetworkProcessManager>,
}

impl AppState {
    pub fn save_and_sync_settings(&self, settings: AppSettings) -> Result<(), String> {
        self.db.save_settings(&settings)?;
        {
            let mut guard = self.settings.lock().unwrap_or_else(|e| e.into_inner());
            *guard = settings.clone();
        }
        let async_ref = Arc::clone(&self.async_settings);
        tauri::async_runtime::spawn(async move {
            let mut guard = async_ref.write().await;
            *guard = settings;
        });
        Ok(())
    }

    pub fn update_settings<F>(&self, mutate: F) -> Result<AppSettings, String>
    where
        F: FnOnce(&mut AppSettings),
    {
        let mut next = self
            .settings
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .clone();
        mutate(&mut next);
        next.validate_and_clamp()?;
        self.save_and_sync_settings(next.clone())?;
        Ok(next)
    }

    pub fn set_demo_mode(&self, enabled: bool) {
        let async_ref = Arc::clone(&self.async_settings);
        tauri::async_runtime::spawn(async move {
            let mut guard = async_ref.write().await;
            guard.demo_mode = enabled;
        });
    }

    pub fn reset_position(&self) -> Result<AppSettings, String> {
        self.update_settings(|s| {
            s.position = NotchPosition::RightEdge;
            s.monitor_name = None;
            s.set_current_offset(EdgeOffset::default());
        })
    }
}

// ===== INITIALIZATION =====
fn main() {
    net_processes::wait_for_parent_exit_if_requested();

    let db_path = db::default_db_path();
    let database = match Database::open_at(&db_path) {
        Ok(d) => Arc::new(d),
        Err(err) => {
            logging::error("main", "Failed to open SQLite database", &err);
            panic!("Unable to initialize NotchFlow database: {err}");
        }
    };

    let mut initial_settings = database.load_settings().unwrap_or_default();
    initial_settings.start_with_windows = window::autostart::is_enabled();

    let async_settings = Arc::new(RwLock::new(initial_settings.clone()));
    let latest_snapshot: Arc<RwLock<Option<HardwareSnapshot>>> = Arc::new(RwLock::new(None));
    let live_ring: Arc<RwLock<VecDeque<HistoryPoint>>> =
        Arc::new(RwLock::new(VecDeque::with_capacity(300)));
    let recent_alerts: Arc<RwLock<VecDeque<AlertEvent>>> =
        Arc::new(RwLock::new(VecDeque::with_capacity(50)));
    let ram_cleaner = Arc::new(Mutex::new(RamCleanerState::new()));
    let net_processes = Arc::new(NetworkProcessManager::new(Arc::clone(&database)));
    net_processes.init_blocked_apps(initial_settings.persist_network_blocks);

    let state = AppState {
        db: Arc::clone(&database),
        settings: Mutex::new(initial_settings.clone()),
        async_settings: Arc::clone(&async_settings),
        latest_snapshot: Arc::clone(&latest_snapshot),
        live_ring: Arc::clone(&live_ring),
        recent_alerts: Arc::clone(&recent_alerts),
        ram_cleaner: Arc::clone(&ram_cleaner),
        net_processes: Arc::clone(&net_processes),
    };

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            let _ = window::studio::open_studio(app);
        }))
        .manage(state)
        .invoke_handler(tauri::generate_handler![
            commands::get_settings,
            commands::update_settings,
            commands::get_snapshot,
            commands::get_monitors,
            commands::set_position,
            commands::set_custom_position,
            commands::set_edge_ratio,
            commands::set_notch_dragging,
            commands::reset_position,
            commands::update_hit_rect,
            commands::update_popover_hit_rect,
            commands::get_network_processes,
            commands::kill_network_process,
            commands::disconnect_network_process,
            commands::unblock_network_process,
            commands::relaunch_as_admin,
            commands::open_studio,
            commands::toggle_demo_mode,
            commands::set_keep_open,
            commands::get_autostart,
            commands::set_autostart,
            commands::list_layouts,
            commands::save_layout,
            commands::delete_layout,
            commands::set_active_layout,
            commands::open_analytics,
            commands::get_analytics_history,
            commands::clear_history,
            commands::list_profiles,
            commands::save_profile,
            commands::delete_profile,
            commands::apply_profile,
            commands::export_profile_json,
            commands::import_profile_json,
            commands::get_recent_alerts,
            commands::clear_recent_alerts,
            commands::trigger_test_alert,
            commands::clean_ram,
        ])
        .setup(move |app| {
            let handle = app.handle().clone();
            logging::info("main", "NotchFlow starting up");

            if let Err(err) = window::tray::setup_tray(&handle) {
                logging::warn("tray", "Failed to create system tray", Some(&err));
            }

            commands::apply_runtime_window_settings(&handle, &initial_settings);
            if let Some(notch_win) = handle.get_webview_window("notch") {
                let _ = notch_win.show();
                if initial_settings.always_on_top {
                    window::topmost::reassert_topmost(&notch_win);
                } else {
                    window::topmost::clear_topmost(&notch_win);
                }
            }

            window::topmost::start_watchdog(handle.clone());
            window::fullscreen::start_watcher(handle.clone());
            window::hit_test::start_poller(handle.clone());

            engine::spawn_engine(
                handle,
                Arc::clone(&database),
                Arc::clone(&async_settings),
                Arc::clone(&latest_snapshot),
                Arc::clone(&live_ring),
                Arc::clone(&recent_alerts),
                Arc::clone(&ram_cleaner),
            );

            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building NotchFlow")
        .run(|app_handle, event| {
            if let tauri::RunEvent::Exit = event {
                let state = app_handle.state::<AppState>();
                let persist = state
                    .settings
                    .lock()
                    .map(|s| s.persist_network_blocks)
                    .unwrap_or(false);
                state.net_processes.cleanup_on_exit(persist);
            }
        });
}
