// ===== DEPENDENCIES / IMPORTS =====
use crate::window::{analytics, positions, studio};
use crate::AppState;
use tauri::menu::{MenuBuilder, MenuItemBuilder};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Emitter, Manager};

// ===== CORE LOGIC =====
pub fn setup_tray(app: &AppHandle) -> Result<(), String> {
    let show_hide = MenuItemBuilder::with_id("toggle_visibility", "Show / Hide Notch")
        .build(app)
        .map_err(|e| e.to_string())?;
    let keep_open = MenuItemBuilder::with_id("toggle_keep_open", "Toggle Keep Expanded")
        .build(app)
        .map_err(|e| e.to_string())?;
    let demo_mode = MenuItemBuilder::with_id("toggle_demo", "Toggle Demo Mode")
        .build(app)
        .map_err(|e| e.to_string())?;
    let open_settings = MenuItemBuilder::with_id("open_studio", "Open Customization Studio")
        .build(app)
        .map_err(|e| e.to_string())?;
    let open_analytics = MenuItemBuilder::with_id("open_analytics", "Open Analytics Dashboard")
        .build(app)
        .map_err(|e| e.to_string())?;
    let reset_pos = MenuItemBuilder::with_id("reset_position", "Reset Position")
        .build(app)
        .map_err(|e| e.to_string())?;
    let quit = MenuItemBuilder::with_id("quit", "Quit NotchFlow")
        .build(app)
        .map_err(|e| e.to_string())?;

    let menu = MenuBuilder::new(app)
        .items(&[
            &show_hide,
            &keep_open,
            &demo_mode,
            &open_settings,
            &open_analytics,
            &reset_pos,
            &quit,
        ])
        .build()
        .map_err(|e| e.to_string())?;

    let mut builder = TrayIconBuilder::with_id("notchflow-tray")
        .tooltip("NotchFlow — Hardware Monitor")
        .menu(&menu)
        .on_menu_event(|app, event| handle_menu_event(app, event.id().as_ref()));

    if let Some(icon) = app.default_window_icon().cloned() {
        builder = builder.icon(icon);
    }

    builder.build(app).map_err(|e| e.to_string())?;
    Ok(())
}

fn handle_menu_event(app: &AppHandle, id: &str) {
    match id {
        "toggle_visibility" => {
            if let Some(win) = app.get_webview_window("notch") {
                if win.is_visible().unwrap_or(false) {
                    let _ = win.hide();
                } else {
                    let _ = win.show();
                }
            }
        }
        "toggle_keep_open" => {
            let state = app.state::<AppState>();
            let updated = state.update_settings(|s| {
                s.keep_expanded = !s.keep_expanded;
            });
            if let Ok(settings) = updated {
                let _ = app.emit("settings://updated", settings);
            }
        }
        "toggle_demo" => {
            let state = app.state::<AppState>();
            let updated = state.update_settings(|s| {
                s.demo_mode = !s.demo_mode;
            });
            if let Ok(settings) = updated {
                state.set_demo_mode(settings.demo_mode);
                let _ = app.emit("settings://updated", settings);
            }
        }
        "open_studio" => {
            let _ = studio::open_studio(app);
        }
        "open_analytics" => {
            let _ = analytics::open_analytics(app);
        }
        "reset_position" => {
            let state = app.state::<AppState>();
            if let Ok(settings) = state.reset_position() {
                let _ = positions::place_notch(
                    app,
                    settings.position,
                    settings.monitor_name.as_deref(),
                    settings.scale,
                    &positions::EdgeOffset::default(),
                    false,
                );
                let _ = app.emit("settings://updated", settings);
            }
        }
        "quit" => {
            app.exit(0);
        }
        _ => {}
    }
}
