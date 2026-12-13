//! System watcher for macOS: one thread that turns system notifications into the
//! `SystemState` the playback policy is computed from.
//!
//! Lock, display sleep, wake and display changes arrive as notifications. Window
//! coverage and power have no cheap global event, so they are sampled: once a second
//! while a wallpaper is live, every few seconds otherwise.

use super::{confirm_covers, Cover, CoverKind, SysEvent, SystemState};
use crate::monitors::{self, MonitorInfo, Rect};
use block2::RcBlock;
use objc2::rc::autoreleasepool;
use objc2::runtime::AnyObject;
use objc2_app_kit::{
    NSApplicationDidChangeScreenParametersNotification, NSWorkspace,
    NSWorkspaceDidWakeNotification, NSWorkspaceScreensDidSleepNotification,
    NSWorkspaceScreensDidWakeNotification, NSWorkspaceSessionDidBecomeActiveNotification,
    NSWorkspaceSessionDidResignActiveNotification,
};
use objc2_core_foundation::{CFRetained, CFString, CFType};
use objc2_core_graphics::{CGWindowListCopyWindowInfo, CGWindowListOption};
use objc2_foundation::{
    ns_string, NSArray, NSDictionary, NSDistributedNotificationCenter, NSNotification,
    NSNotificationCenter, NSNumber, NSProcessInfo, NSString,
};
use std::collections::BTreeMap;
use std::ptr::NonNull;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError, Sender};
use std::sync::Arc;
use std::time::{Duration, Instant};

const SAMPLE: Duration = Duration::from_millis(1000);
const IDLE_SAMPLE: Duration = Duration::from_millis(5000);
/// Several change notifications arrive during one reconfiguration; act once it settles.
const DISPLAY_SETTLE: Duration = Duration::from_millis(700);
/// Window layer of the menu bar (`kCGMainMenuWindowLevel`).
const MENU_BAR_LAYER: i32 = 24;

#[derive(Clone, Copy)]
enum Signal {
    Locked(bool),
    /// Another user's session is in front (fast user switching).
    SessionAway(bool),
    DisplayOff(bool),
    Resumed,
    ScreensChanged,
}

pub fn start(sampling: Arc<AtomicBool>, callback: impl Fn(SysEvent) + Send + 'static) {
    let (tx, rx) = channel();
    std::thread::Builder::new()
        .name("lumina-system".into())
        .spawn(move || {
            dispatch2::run_on_main(move |_| observe(tx));
            run(sampling, rx, callback);
        })
        .expect("failed to start system watcher thread");
}

/// Subscribes to the notifications we need. They live as long as the app does.
fn observe(tx: Sender<Signal>) {
    let on = |center: &NSNotificationCenter, name: &NSString, signal: Signal| {
        let tx = tx.clone();
        let block = RcBlock::new(move |_: NonNull<NSNotification>| {
            let _ = tx.send(signal);
        });
        // SAFETY: no queue is given, so the block runs on the posting (main) thread,
        // and it only sends a Copy value through a channel.
        let token =
            unsafe { center.addObserverForName_object_queue_usingBlock(Some(name), None, None, &block) };
        std::mem::forget(token);
    };

    let distributed = NSDistributedNotificationCenter::defaultCenter();
    on(&distributed, ns_string!("com.apple.screenIsLocked"), Signal::Locked(true));
    on(&distributed, ns_string!("com.apple.screenIsUnlocked"), Signal::Locked(false));

    let workspace = NSWorkspace::sharedWorkspace().notificationCenter();
    // SAFETY: these are constant strings exported by AppKit.
    unsafe {
        on(&workspace, NSWorkspaceScreensDidSleepNotification, Signal::DisplayOff(true));
        on(&workspace, NSWorkspaceScreensDidWakeNotification, Signal::DisplayOff(false));
        on(&workspace, NSWorkspaceSessionDidResignActiveNotification, Signal::SessionAway(true));
        on(&workspace, NSWorkspaceSessionDidBecomeActiveNotification, Signal::SessionAway(false));
        on(&workspace, NSWorkspaceDidWakeNotification, Signal::Resumed);
        // Also fires when the Dock or menu bar changes the usable area.
        on(
            &NSNotificationCenter::defaultCenter(),
            NSApplicationDidChangeScreenParametersNotification,
            Signal::ScreensChanged,
        );
    }
}

fn run(sampling: Arc<AtomicBool>, rx: Receiver<Signal>, callback: impl Fn(SysEvent)) {
    let mut state = SystemState::default();
    read_power(&mut state);
    let mut monitors = monitors::enumerate();
    callback(SysEvent::Displays(monitors.clone()));
    callback(SysEvent::State(state.clone()));

    let mut pending: BTreeMap<String, (Cover, u8)> = BTreeMap::new();
    let (mut screen_locked, mut session_away) = (false, false);
    let mut next_sample = Instant::now();
    let mut displays_due: Option<Instant> = None;

    loop {
        let due = displays_due.map_or(next_sample, |d| d.min(next_sample));
        let signal = match rx.recv_timeout(due.saturating_duration_since(Instant::now())) {
            Ok(signal) => Some(signal),
            Err(RecvTimeoutError::Timeout) => None,
            Err(RecvTimeoutError::Disconnected) => return,
        };
        let mut next = state.clone();
        match signal {
            Some(Signal::Locked(v)) => screen_locked = v,
            Some(Signal::SessionAway(v)) => session_away = v,
            Some(Signal::DisplayOff(v)) => next.display_off = v,
            Some(Signal::Resumed) => {
                read_power(&mut next);
                callback(SysEvent::Resumed);
            }
            Some(Signal::ScreensChanged) => displays_due = Some(Instant::now() + DISPLAY_SETTLE),
            None => {}
        }
        next.locked = screen_locked || session_away;

        let now = Instant::now();
        if displays_due.is_some_and(|d| now >= d) {
            displays_due = None;
            let current = monitors::enumerate();
            if current != monitors {
                monitors = current;
                pending.clear();
                callback(SysEvent::Displays(monitors.clone()));
            }
        }

        let sample = now >= next_sample;
        if sample {
            let live = sampling.load(Ordering::Relaxed);
            next_sample = now + if live { SAMPLE } else { IDLE_SAMPLE };
            read_power(&mut next);
            if live && !next.locked && !next.display_off {
                next.covered = confirm_covers(&mut pending, sample_covers(&monitors));
            } else {
                pending.clear();
                next.covered.clear();
            }
        }
        if next != state {
            state = next.clone();
            callback(SysEvent::State(next));
        }
        if sample {
            callback(SysEvent::Tick);
        }
    }
}

#[link(name = "IOKit", kind = "framework")]
extern "C" {
    fn IOPSCopyPowerSourcesInfo() -> Option<NonNull<CFType>>;
    fn IOPSGetProvidingPowerSourceType(snapshot: &CFType) -> Option<NonNull<CFString>>;
}

fn read_power(state: &mut SystemState) {
    // SAFETY: the snapshot follows the Copy rule; the type string is borrowed from it
    // (a constant) and only read while the snapshot is alive.
    state.on_battery = unsafe {
        IOPSCopyPowerSourcesInfo().is_some_and(|info| {
            let info = CFRetained::from_raw(info);
            IOPSGetProvidingPowerSourceType(&info)
                .is_some_and(|kind| kind.as_ref().to_string() == "Battery Power")
        })
    };
    state.battery_saver = NSProcessInfo::processInfo().isLowPowerModeEnabled();
}

/// One on-screen window, front to back.
struct OnScreen {
    layer: i32,
    bounds: Rect,
    app: String,
}

fn on_screen_windows() -> Vec<OnScreen> {
    autoreleasepool(|_| {
        // Only on-screen windows of the current space are listed, so minimized, hidden
        // and other-space windows never count. Needs no screen recording permission:
        // window titles, which would, are not read.
        let Some(list) = CGWindowListCopyWindowInfo(
            CGWindowListOption::OptionOnScreenOnly | CGWindowListOption::ExcludeDesktopElements,
            0,
        ) else {
            return Vec::new();
        };
        // SAFETY: CFArray and NSArray are toll-free bridged, and this API documents an
        // array of dictionaries with string keys.
        let list: &NSArray<NSDictionary<NSString, AnyObject>> =
            unsafe { &*(CFRetained::as_ptr(&list).as_ptr() as *const _) };
        list.iter()
            .filter_map(|window| {
                let number = |key: &NSString| {
                    window.objectForKey(key)?.downcast::<NSNumber>().ok().map(|n| n.doubleValue())
                };
                if number(ns_string!("kCGWindowAlpha")).unwrap_or(1.0) < 0.99 {
                    return None; // see-through overlay: the desktop is still visible
                }
                let rect = window.objectForKey(ns_string!("kCGWindowBounds"))?;
                let rect = rect.downcast_ref::<NSDictionary>()?;
                let side = |key: &NSString| {
                    rect.objectForKey(key)?
                        .downcast::<NSNumber>()
                        .ok()
                        .map(|n| n.doubleValue().round() as i32)
                };
                Some(OnScreen {
                    layer: number(ns_string!("kCGWindowLayer"))? as i32,
                    bounds: Rect {
                        x: side(ns_string!("X"))?,
                        y: side(ns_string!("Y"))?,
                        width: side(ns_string!("Width"))?,
                        height: side(ns_string!("Height"))?,
                    },
                    app: window
                        .objectForKey(ns_string!("kCGWindowOwnerName"))
                        .and_then(|n| n.downcast::<NSString>().ok())
                        .map(|n| n.to_string())
                        .unwrap_or_default(),
                })
            })
            .collect()
    })
}

fn sample_covers(monitors: &[MonitorInfo]) -> BTreeMap<String, Cover> {
    find_covers(monitors, &on_screen_windows())
}

/// Which displays are hidden by a single app window, and by whom.
fn find_covers(monitors: &[MonitorInfo], windows: &[OnScreen]) -> BTreeMap<String, Cover> {
    let mut found = BTreeMap::new();
    for monitor in monitors {
        // A fullscreen window fills the display, except below a camera notch, where it has
        // the same size as a zoomed one. There the missing menu bar tells them apart. A
        // display without a menu bar of its own goes by the main display's: the two
        // share one space, so fullscreen on either hides it.
        let has_menu_bar = windows.iter().any(|w| {
            w.layer == MENU_BAR_LAYER
                && (!monitor.own_menu_bar
                    || (w.bounds.width == monitor.bounds.width
                        && w.bounds.x == monitor.bounds.x
                        && w.bounds.y == monitor.bounds.y))
        });
        let below_notch = monitor.has_notch && !has_menu_bar;
        let cover = windows.iter().filter(|w| w.layer == 0).find_map(|w| {
            let kind = if w.bounds.contains(&monitor.bounds, 1) {
                CoverKind::Fullscreen
            } else if w.bounds.contains(&monitor.work_area, 2) {
                if below_notch { CoverKind::Fullscreen } else { CoverKind::Maximized }
            } else {
                return None;
            };
            Some(Cover { kind, app: w.app.clone() })
        });
        if let Some(cover) = cover {
            found.insert(monitor.id.clone(), cover);
        }
    }
    found
}

#[cfg(test)]
mod tests {
    use super::*;

    const SCREEN: Rect = Rect { x: 0, y: 0, width: 1512, height: 982 };
    const USABLE: Rect = Rect { x: 0, y: 38, width: 1512, height: 944 };

    fn monitor() -> MonitorInfo {
        MonitorInfo {
            id: "m1".into(),
            name: "Built-in".into(),
            device: "1".into(),
            index: 0,
            primary: true,
            bounds: SCREEN,
            work_area: USABLE,
            scale: 2.0,
            pixels: (3024, 1964),
            has_notch: true,
            own_menu_bar: true,
        }
    }

    fn window(layer: i32, bounds: Rect) -> OnScreen {
        OnScreen { layer, bounds, app: "App".into() }
    }

    fn kind(windows: &[OnScreen]) -> Option<CoverKind> {
        find_covers(&[monitor()], windows).get("m1").map(|c| c.kind)
    }

    #[test]
    fn tells_fullscreen_from_zoomed() {
        let menu_bar = || window(MENU_BAR_LAYER, Rect { height: 38, ..SCREEN });
        assert_eq!(kind(&[menu_bar(), window(0, USABLE)]), Some(CoverKind::Maximized));
        assert_eq!(kind(&[window(0, USABLE)]), Some(CoverKind::Fullscreen), "below the notch");
        assert_eq!(kind(&[window(0, SCREEN)]), Some(CoverKind::Fullscreen));
    }

    #[test]
    fn zoomed_is_not_fullscreen_without_a_menu_bar_of_its_own() {
        let on = |m: MonitorInfo, windows: &[OnScreen]| {
            find_covers(&[m], windows).get("m1").map(|c| c.kind)
        };
        // An external display: a fullscreen window would fill it.
        let external = || MonitorInfo { has_notch: false, ..monitor() };
        assert_eq!(on(external(), &[window(0, USABLE)]), Some(CoverKind::Maximized));
        assert_eq!(on(external(), &[window(0, SCREEN)]), Some(CoverKind::Fullscreen));
        // A notched display beside the main one, with one space across both.
        let shared = || MonitorInfo { own_menu_bar: false, ..monitor() };
        let main_bar = || window(MENU_BAR_LAYER, Rect { x: 1512, y: 0, width: 2560, height: 25 });
        assert_eq!(on(shared(), &[main_bar(), window(0, USABLE)]), Some(CoverKind::Maximized));
        assert_eq!(on(shared(), &[window(0, USABLE)]), Some(CoverKind::Fullscreen));
        // With separate spaces, another display's menu bar says nothing about this one.
        assert_eq!(on(monitor(), &[main_bar(), window(0, USABLE)]), Some(CoverKind::Fullscreen));
    }

    #[test]
    fn ordinary_windows_and_overlays_do_not_cover() {
        let half = Rect { width: 756, ..USABLE };
        assert_eq!(kind(&[window(0, half)]), None);
        assert_eq!(kind(&[window(25, SCREEN)]), None, "system overlay layers are not apps");
    }
}
