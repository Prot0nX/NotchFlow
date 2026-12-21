// ===== DEPENDENCIES / IMPORTS =====
use crate::storage::settings::ThemeMode;
use crate::window::studio;
use tauri::AppHandle;

// ===== CORE LOGIC =====
/// Analytics is merged into the unified Studio window as a first-class tab.
/// Calling `open_analytics` focuses the single Studio window on the `analytics` tab.
pub fn open_analytics(app: &AppHandle) -> Result<(), String> {
    studio::open_studio_tab(app, Some("analytics"))
}

/// Kept as a no-op compatibility hook since Analytics lives inside the Studio window.
pub fn sync_theme(_app: &AppHandle, _mode: ThemeMode) {}
