// ===== DEPENDENCIES / IMPORTS =====
use crate::alerts::types::{AlertEvent, AlertSeverity};

// ===== CORE LOGIC =====
/// Dispatches sound and native Windows toast notifications without blocking the UI.
/// Toast text is passed exclusively via environment variables and XML-escaped to prevent
/// command injection or malformed XML.
pub fn dispatch(event: &AlertEvent, play_sound: bool, windows_toast: bool) {
    if play_sound {
        play_alert_beep(event.severity);
    }
    if windows_toast {
        let title = event.title.clone();
        let body = event.message.clone();
        std::thread::Builder::new()
            .name("notchflow-toast".into())
            .spawn(move || {
                send_windows_toast(&title, &body);
            })
            .ok();
    }
}

#[cfg(windows)]
fn play_alert_beep(severity: AlertSeverity) {
    use windows::Win32::System::Diagnostics::Debug::MessageBeep;
    use windows::Win32::UI::WindowsAndMessaging::{MB_ICONEXCLAMATION, MB_ICONHAND};
    let kind = match severity {
        AlertSeverity::Warning => MB_ICONEXCLAMATION,
        AlertSeverity::Critical => MB_ICONHAND,
    };
    unsafe {
        let _ = MessageBeep(kind);
    }
}

#[cfg(not(windows))]
fn play_alert_beep(_severity: AlertSeverity) {}

#[cfg(windows)]
fn send_windows_toast(title: &str, body: &str) {
    use std::os::windows::process::CommandExt;
    use std::process::Command;

    // Constant PowerShell script; user-visible strings arrive strictly through env vars.
    const SCRIPT: &str = r#"
[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
$t = [System.Security.SecurityElement]::Escape($env:NF_TOAST_TITLE)
$b = [System.Security.SecurityElement]::Escape($env:NF_TOAST_BODY)
$xml = New-Object Windows.Data.Xml.Dom.XmlDocument
$xml.LoadXml("<toast><visual><binding template='ToastGeneric'><text>$t</text><text>$b</text></binding></visual></toast>")
$toast = [Windows.UI.Notifications.ToastNotification]::new($xml)
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('NotchFlow').Show($toast)
"#;

    let _ = Command::new("powershell.exe")
        .args(["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", SCRIPT])
        .env("NF_TOAST_TITLE", title)
        .env("NF_TOAST_BODY", body)
        .creation_flags(0x0800_0000) // CREATE_NO_WINDOW
        .output();
}

#[cfg(not(windows))]
fn send_windows_toast(_title: &str, _body: &str) {}
