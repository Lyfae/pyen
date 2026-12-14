//! Launch at sign-in, and opening links.
//!
//! Sign-in uses a per-user LaunchAgent. No admin rights, and the entry is visible and
//! switchable in System Settings > General > Login Items.

use std::path::{Path, PathBuf};

pub const AUTOSTART_FLAG: &str = "--autostart";
// These ids keep the app's old name, like its bundle identifier, so data and entries carry over.
const AGENT_LABEL: &str = "com.lyfae.lumina.autostart";

fn agent_path() -> Option<PathBuf> {
    let home = std::env::var_os("HOME")?;
    Some(Path::new(&home).join("Library/LaunchAgents").join(format!("{AGENT_LABEL}.plist")))
}

fn xml_escape(text: &str) -> String {
    text.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;")
}

fn agent_plist(exe: &str) -> String {
    format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key><string>{AGENT_LABEL}</string>
    <key>AssociatedBundleIdentifiers</key><string>com.lyfae.lumina</string>
    <key>ProgramArguments</key>
    <array><string>{}</string><string>{AUTOSTART_FLAG}</string></array>
    <key>RunAtLoad</key><true/>
    <key>ProcessType</key><string>Interactive</string>
</dict>
</plist>
"#,
        xml_escape(exe)
    )
}

/// True when the app runs from somewhere that will not exist at the next sign-in:
/// the mounted disk image, or the random folder macOS uses for quarantined apps.
fn is_temporary_location(exe: &str) -> bool {
    exe.starts_with("/Volumes/") || exe.contains("/AppTranslocation/")
}

pub fn autostart_enabled() -> bool {
    agent_path().is_some_and(|p| p.is_file())
}

/// Closes a running copy of the app from before it was renamed. Both have the same bundle
/// identifier, so otherwise opening Pyen would only bring the old one forward. It saves
/// every change as it is made, so nothing is lost.
pub fn quit_old_app() {
    use objc2_app_kit::NSRunningApplication;
    use objc2_foundation::NSString;
    use std::time::{Duration, Instant};
    extern "C" {
        fn kill(pid: i32, signal: i32) -> i32;
    }
    const SIGTERM: i32 = 15;
    const SIGKILL: i32 = 9;
    let id = NSString::from_str("com.lyfae.lumina");
    for app in NSRunningApplication::runningApplicationsWithBundleIdentifier(&id).iter() {
        let name = app.executableURL().and_then(|u| u.lastPathComponent());
        let pid = app.processIdentifier();
        if pid <= 0 || name.is_none_or(|n| n.to_string() != "Lumina") {
            continue;
        }
        for signal in [SIGTERM, SIGKILL] {
            // SAFETY: plain system calls; signal 0 only asks whether the process exists.
            unsafe { kill(pid, signal) };
            let since = Instant::now();
            while unsafe { kill(pid, 0) } == 0 && since.elapsed() < Duration::from_secs(3) {
                std::thread::sleep(Duration::from_millis(50));
            }
            if unsafe { kill(pid, 0) } != 0 {
                break;
            }
        }
    }
}

/// True for a sign-in entry that starts the app under its old name, Lumina.
fn starts_old_app(plist: &str) -> bool {
    plist.contains("/Contents/MacOS/Lumina</string>")
}

/// Points a sign-in entry made by Lumina at this app. The entry holds a full path, and
/// that path ends in the old name.
pub fn adopt_old_autostart() {
    let old = agent_path().and_then(|p| std::fs::read_to_string(p).ok()).is_some_and(|t| starts_old_app(&t));
    if old {
        let _ = set_autostart(true);
    }
}

pub fn set_autostart(enabled: bool) -> Result<(), String> {
    let path = agent_path().ok_or("could not find your home folder")?;
    if !enabled {
        return match std::fs::remove_file(&path) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
            _ => Ok(()),
        };
    }
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let exe = exe.to_str().ok_or("could not resolve the Pyen executable path")?;
    if is_temporary_location(exe) {
        return Err("Move Pyen to the Applications folder first".into());
    }
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    // launchd reads the folder at the next sign-in. It is not loaded now, because that
    // would start a second copy immediately.
    std::fs::write(&path, agent_plist(exe)).map_err(|e| e.to_string())
}

/// Opens a page in the default browser. Callers pass fixed URLs only.
pub fn open_url(url: &str) -> Result<(), String> {
    match std::process::Command::new("/usr/bin/open").arg(url).status() {
        Ok(status) if status.success() => Ok(()),
        _ => Err("Could not open the page".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn plist_escapes_the_path_and_passes_the_flag() {
        let plist = agent_plist("/Apps/A & B/Pyen");
        assert!(plist.contains("<string>/Apps/A &amp; B/Pyen</string><string>--autostart</string>"));
    }

    #[test]
    fn only_entries_for_the_old_name_are_adopted() {
        assert!(starts_old_app(&agent_plist("/Applications/Lumina.app/Contents/MacOS/Lumina")));
        assert!(!starts_old_app(&agent_plist("/Applications/Pyen.app/Contents/MacOS/Pyen")));
    }

    #[test]
    fn disk_image_and_translocated_copies_are_refused() {
        assert!(is_temporary_location("/Volumes/Pyen/Pyen.app/Contents/MacOS/Pyen"));
        assert!(is_temporary_location("/private/var/folders/x/AppTranslocation/y/d/Pyen.app"));
        assert!(!is_temporary_location("/Applications/Pyen.app/Contents/MacOS/Pyen"));
    }
}
