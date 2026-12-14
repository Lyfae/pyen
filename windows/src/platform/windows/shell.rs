//! Launch at sign-in, and opening links.
//!
//! Sign-in uses the per-user Run key. No admin rights, no service, and the
//! entry is visible and switchable in Task Manager > Startup apps.

use windows::core::{w, HSTRING, PCWSTR};
use windows::Win32::System::Registry::{
    RegDeleteKeyValueW, RegGetValueW, RegSetKeyValueW, HKEY_CURRENT_USER, REG_SZ, RRF_RT_REG_SZ,
};

const RUN_KEY: PCWSTR = w!("Software\\Microsoft\\Windows\\CurrentVersion\\Run");
const VALUE: PCWSTR = w!("Pyen");
/// The entry's name up to 0.6.1, when the app was called Lumina.
const OLD_VALUE: PCWSTR = w!("Lumina");
pub const AUTOSTART_FLAG: &str = "--autostart";

fn command_line() -> Option<String> {
    let exe = std::env::current_exe().ok()?;
    Some(format!("\"{}\" {}", exe.display(), AUTOSTART_FLAG))
}

fn has_entry(value: PCWSTR) -> bool {
    let mut size = 0u32;
    unsafe {
        RegGetValueW(HKEY_CURRENT_USER, RUN_KEY, value, RRF_RT_REG_SZ, None, None, Some(&mut size))
            .is_ok()
            && size > 2
    }
}

pub fn autostart_enabled() -> bool {
    has_entry(VALUE)
}

/// Moves a sign-in entry made under the old name to this app, so a copy that was not
/// put in place by the installer does not keep starting the old one.
pub fn adopt_old_autostart() {
    if has_entry(OLD_VALUE) && (autostart_enabled() || set_autostart(true).is_ok()) {
        let _ = unsafe { RegDeleteKeyValueW(HKEY_CURRENT_USER, RUN_KEY, OLD_VALUE) };
    }
}

pub fn set_autostart(enabled: bool) -> Result<(), String> {
    unsafe {
        if enabled {
            let command = command_line().ok_or("could not resolve the Pyen executable path")?;
            let wide = HSTRING::from(command);
            let bytes = (wide.len() + 1) * 2;
            RegSetKeyValueW(
                HKEY_CURRENT_USER,
                RUN_KEY,
                VALUE,
                REG_SZ.0,
                Some(wide.as_ptr() as *const _),
                bytes as u32,
            )
            .ok()
            .map_err(|e| e.to_string())
        } else {
            let result = RegDeleteKeyValueW(HKEY_CURRENT_USER, RUN_KEY, VALUE);
            // Already absent counts as success.
            if result.is_ok() || !autostart_enabled() {
                Ok(())
            } else {
                Err(result.to_hresult().message())
            }
        }
    }
}

/// Opens a page in the default browser. Callers pass fixed URLs only.
pub fn open_url(url: &str) -> Result<(), String> {
    let status = unsafe {
        windows::Win32::UI::Shell::ShellExecuteW(
            None,
            w!("open"),
            &HSTRING::from(url),
            None,
            None,
            windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL,
        )
    };
    if status.0 as isize <= 32 {
        return Err("Could not open the page".into());
    }
    Ok(())
}
