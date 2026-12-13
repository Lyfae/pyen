//! What the playback policy needs to know about the machine. The watcher that fills
//! this in is platform code; the types and the cover debounce are shared.

use crate::monitors::MonitorInfo;
use serde::Serialize;
use std::collections::BTreeMap;

#[cfg_attr(windows, path = "platform/windows/system.rs")]
#[cfg_attr(target_os = "macos", path = "platform/macos/system.rs")]
mod platform;
pub use platform::start;

/// A cover must be seen on this many consecutive samples before it pauses playback,
/// so Alt+Tab, Task View and window animations do not cause a pause/resume flicker.
const COVER_CONFIRM_SAMPLES: u8 = 2;

#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum CoverKind {
    Maximized,
    Fullscreen,
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct Cover {
    pub kind: CoverKind,
    /// Executable name of the covering app, for the status readout.
    pub app: String,
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct SystemState {
    pub locked: bool,
    pub display_off: bool,
    pub on_battery: bool,
    pub battery_saver: bool,
    pub remote_session: bool,
    /// Monitor id -> what is covering it.
    pub covered: BTreeMap<String, Cover>,
}

pub enum SysEvent {
    /// Explorer restarted: the desktop host and all wallpaper windows are gone.
    #[cfg_attr(not(windows), allow(dead_code))]
    ShellRestarted,
    /// Monitor set, geometry, or work area changed.
    Displays(Vec<MonitorInfo>),
    /// The machine resumed from sleep.
    Resumed,
    State(SystemState),
    /// Fired with every sample so the owner can run cheap health checks.
    Tick,
}

/// Requires a cover to persist across samples before reporting it; clearing is immediate.
fn confirm_covers(
    pending: &mut BTreeMap<String, (Cover, u8)>,
    seen: BTreeMap<String, Cover>,
) -> BTreeMap<String, Cover> {
    pending.retain(|id, _| seen.contains_key(id));
    let mut confirmed = BTreeMap::new();
    for (id, cover) in seen {
        let entry = pending.entry(id.clone()).or_insert((cover.clone(), 0));
        entry.0 = cover.clone();
        entry.1 = entry.1.saturating_add(1);
        if entry.1 >= COVER_CONFIRM_SAMPLES {
            confirmed.insert(id, cover);
        }
    }
    confirmed
}

#[cfg(test)]
mod tests {
    use super::*;

    fn cover() -> Cover {
        Cover { kind: CoverKind::Maximized, app: "app.exe".into() }
    }

    #[test]
    fn cover_needs_two_samples_and_clears_at_once() {
        let mut pending = BTreeMap::new();
        let seen = BTreeMap::from([("m1".to_string(), cover())]);
        assert!(confirm_covers(&mut pending, seen.clone()).is_empty());
        assert_eq!(confirm_covers(&mut pending, seen.clone()).len(), 1);
        assert!(confirm_covers(&mut pending, BTreeMap::new()).is_empty());
        // After clearing, the count starts again.
        assert!(confirm_covers(&mut pending, seen).is_empty());
    }
}
