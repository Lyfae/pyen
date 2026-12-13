//! Display enumeration.
//!
//! Each monitor gets a stable identifier (which survives reboots and cable re-plugs)
//! plus the friendly name the system shows in its own settings.

use serde::Serialize;
use std::collections::HashMap;

#[cfg_attr(windows, path = "platform/windows/monitors.rs")]
#[cfg_attr(target_os = "macos", path = "platform/macos/monitors.rs")]
mod platform;
pub use platform::enumerate;

#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq, Default)]
pub struct Rect {
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
}

impl Rect {
    pub fn right(&self) -> i32 {
        self.x + self.width
    }
    pub fn bottom(&self) -> i32 {
        self.y + self.height
    }
    /// True when `self` fully contains `other`, allowing `slack` pixels on every edge.
    pub fn contains(&self, other: &Rect, slack: i32) -> bool {
        self.x <= other.x + slack
            && self.y <= other.y + slack
            && self.right() >= other.right() - slack
            && self.bottom() >= other.bottom() - slack
    }
}

#[derive(Serialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MonitorInfo {
    /// Stable identifier used as the key for saved wallpaper assignments.
    pub id: String,
    /// Friendly name, e.g. "LG ULTRAGEAR" or "Display 2".
    pub name: String,
    /// System device name, e.g. `\\.\DISPLAY1` (Windows) or the display number (macOS).
    pub device: String,
    pub index: usize,
    pub primary: bool,
    /// Position and size in the desktop coordinate space: physical pixels on Windows,
    /// points on macOS. Both have a top-left origin.
    pub bounds: Rect,
    pub work_area: Rect,
    pub scale: f64,
    /// Native resolution, for display in the UI.
    pub pixels: (i32, i32),
    /// The display has a camera notch, which fullscreen windows stay below.
    #[cfg(target_os = "macos")]
    #[serde(skip)]
    pub has_notch: bool,
    /// The display shows a menu bar of its own. Without "Displays have separate Spaces"
    /// only the main one does.
    #[cfg(target_os = "macos")]
    #[serde(skip)]
    pub own_menu_bar: bool,
}

/// Puts displays in a predictable order, numbers them, and makes names and ids usable.
fn finalize(mut monitors: Vec<MonitorInfo>) -> Vec<MonitorInfo> {
    // Primary first, then left-to-right, top-to-bottom, so "Display 1" is predictable.
    monitors.sort_by(|a, b| {
        b.primary
            .cmp(&a.primary)
            .then(a.bounds.x.cmp(&b.bounds.x))
            .then(a.bounds.y.cmp(&b.bounds.y))
    });

    // Two identical monitors on a dock can report the same path on some drivers; keep ids unique.
    let mut seen: HashMap<String, usize> = HashMap::new();
    for (i, m) in monitors.iter_mut().enumerate() {
        m.index = i;
        if m.name.trim().is_empty() {
            m.name = format!("Display {}", i + 1);
        }
        let n = seen.entry(m.id.clone()).or_insert(0);
        *n += 1;
        if *n > 1 {
            m.id = format!("{}#{}", m.id, n);
        }
    }
    monitors
}
