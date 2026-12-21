// ===== DEPENDENCIES / IMPORTS =====
#[cfg(windows)]
const RUN_SUBKEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
#[cfg(windows)]
const VALUE_NAME: &str = "NotchFlow";

// ===== CORE LOGIC =====
#[cfg(windows)]
pub fn is_enabled() -> bool {
    use windows::core::HSTRING;
    use windows::Win32::System::Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_SZ};

    let subkey = HSTRING::from(RUN_SUBKEY);
    let val = HSTRING::from(VALUE_NAME);
    let mut size = 0u32;
    unsafe { RegGetValueW(HKEY_CURRENT_USER, &subkey, &val, RRF_RT_REG_SZ, None, None, Some(&mut size)) }
        .is_ok()
}

#[cfg(windows)]
pub fn set_enabled(enable: bool) -> Result<(), String> {
    use windows::core::HSTRING;
    use windows::Win32::System::Registry::{
        RegCloseKey, RegDeleteValueW, RegOpenKeyExW, RegSetValueExW, HKEY, HKEY_CURRENT_USER,
        KEY_SET_VALUE, REG_SZ,
    };

    let subkey = HSTRING::from(RUN_SUBKEY);
    let name = HSTRING::from(VALUE_NAME);
    let mut hkey = HKEY::default();

    unsafe {
        RegOpenKeyExW(HKEY_CURRENT_USER, &subkey, 0, KEY_SET_VALUE, &mut hkey)
            .ok()
            .map_err(|e| format!("Failed to open HKCU Run key: {e}"))?;

        let result = if enable {
            let exe = std::env::current_exe().map_err(|e| e.to_string())?;
            let command = format!("\"{}\" --autostart", exe.display());
            let wide: Vec<u16> = command.encode_utf16().chain(std::iter::once(0)).collect();
            let bytes = std::slice::from_raw_parts(wide.as_ptr() as *const u8, wide.len() * 2);
            RegSetValueExW(hkey, &name, 0, REG_SZ, Some(bytes))
                .ok()
                .map_err(|e| format!("Failed to write autostart value: {e}"))
        } else {
            let status = RegDeleteValueW(hkey, &name);
            // ERROR_FILE_NOT_FOUND (2) is fine when already disabled.
            if status.is_ok() || status.0 == 2 {
                Ok(())
            } else {
                Err(format!("Failed to delete autostart value: {}", status.0))
            }
        };

        let _ = RegCloseKey(hkey);
        result
    }
}

#[cfg(not(windows))]
pub fn is_enabled() -> bool {
    false
}

#[cfg(not(windows))]
pub fn set_enabled(_enable: bool) -> Result<(), String> {
    Ok(())
}
