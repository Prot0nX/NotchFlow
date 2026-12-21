// ===== DEPENDENCIES / IMPORTS =====
use crate::logging;
use crate::storage::settings::ThemeMode;
use crate::AppState;
use tauri::window::{Color, Effect, EffectsBuilder};
use tauri::{AppHandle, Emitter, Manager, Theme, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

// ===== CONFIGURATION =====
const STUDIO_LABEL: &str = "studio";
const DARK_BG: Color = Color(8, 13, 13, 255);
const LIGHT_BG: Color = Color(244, 246, 250, 255);

// ===== CORE LOGIC =====
/// Opens the unified Customization Studio & Analytics window on a subsequent turn of the main
/// event loop. Building a WebView2 window synchronously inside a tray menu callback or sync
/// Tauri command causes a re-entrant deadlock on Windows that leaves the window completely blank.
/// Pattern adapted from vinzdg/codenotch/windows/src/settings_window.rs (MIT License).
pub fn open_studio(app: &AppHandle) -> Result<(), String> {
    open_studio_tab(app, None)
}

/// Opens the unified Studio window focused on an optional tab (e.g. `"analytics"`).
pub fn open_studio_tab(app: &AppHandle, tab: Option<&str>) -> Result<(), String> {
    let handle = app.clone();
    let target_tab = tab.map(|t| t.to_string());
    std::thread::Builder::new()
        .name("notchflow-open-studio".into())
        .spawn(move || {
            let app = handle.clone();
            let _ = handle.run_on_main_thread(move || {
                if let Err(err) = open_studio_now(&app, target_tab.as_deref()) {
                    logging::error("window.studio", "Failed to open Studio window", &err);
                }
            });
        })
        .map_err(|e| format!("Failed to dispatch Studio open task: {e}"))?;
    Ok(())
}

/// Synchronizes the native Windows titlebar and window background with `studio_theme`.
pub fn sync_theme(app: &AppHandle, mode: ThemeMode) {
    if let Some(win) = app.get_webview_window(STUDIO_LABEL) {
        apply_window_theme(&win, mode);
    }
}

pub fn apply_window_theme(win: &WebviewWindow, mode: ThemeMode) {
    match mode {
        ThemeMode::Dark => {
            let _ = win.set_theme(Some(Theme::Dark));
            let _ = win.set_background_color(Some(DARK_BG));
        }
        ThemeMode::Light => {
            let _ = win.set_theme(Some(Theme::Light));
            let _ = win.set_background_color(Some(LIGHT_BG));
        }
        ThemeMode::System => {
            let _ = win.set_theme(None);
        }
    }
}

fn current_studio_theme(app: &AppHandle) -> ThemeMode {
    app.try_state::<AppState>()
        .map(|s| {
            s.settings
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .studio_theme
        })
        .unwrap_or(ThemeMode::Dark)
}

fn theme_to_window_props(mode: ThemeMode) -> (Option<Theme>, Color) {
    match mode {
        ThemeMode::Light => (Some(Theme::Light), LIGHT_BG),
        ThemeMode::Dark => (Some(Theme::Dark), DARK_BG),
        ThemeMode::System => (None, DARK_BG),
    }
}

fn sanitize_tab(tab: Option<&str>) -> Option<&'static str> {
    match tab {
        Some("analytics") => Some("analytics"),
        Some("design") | Some("layout") | Some("appearance") | Some("position") => Some("design"),
        Some("system") | Some("profiles") | Some("alerts") | Some("monitoring") | Some("behavior") => {
            Some("system")
        }
        _ => None,
    }
}

fn open_studio_now(app: &AppHandle, tab: Option<&str>) -> Result<(), String> {
    let mode = current_studio_theme(app);
    let valid_tab = sanitize_tab(tab);

    if let Some(existing) = app.get_webview_window(STUDIO_LABEL) {
        apply_window_theme(&existing, mode);
        let _ = existing.unminimize();
        let _ = existing.show();
        let _ = existing.set_focus();
        if let Some(tab_id) = valid_tab {
            let _ = app.emit_to(STUDIO_LABEL, "studio://navigate", tab_id);
        }
        return Ok(());
    }

    let url_path = match valid_tab {
        Some(tab_id) => format!("studio.html?tab={tab_id}"),
        None => "studio.html".to_string(),
    };

    let (win_theme, bg_color) = theme_to_window_props(mode);
    let win = WebviewWindowBuilder::new(app, STUDIO_LABEL, WebviewUrl::App(url_path.into()))
        .title("NotchFlow Studio")
        .inner_size(1280.0, 760.0)
        .min_inner_size(960.0, 620.0)
        .center()
        .maximized(true)
        .resizable(true)
        .visible(true)
        .decorations(true)
        .theme(win_theme)
        .background_color(bg_color)
        .effects(EffectsBuilder::new().effect(Effect::Mica).build())
        .build()
        .map_err(|e| format!("Failed to create Studio window: {e}"))?;

    let _ = win.set_focus();
    logging::info("window.studio", "Unified Studio window opened");
    Ok(())
}
