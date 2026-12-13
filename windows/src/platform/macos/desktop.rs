//! Placing a window in the desktop layer: behind every app window and behind the
//! desktop icons, in front of the system wallpaper.
//!
//! macOS supports this directly: a borderless window at the desktop window level. There
//! is no shell window to parent to and nothing outside Lumina can destroy our surfaces,
//! so the "host" the shared code tracks is a constant that is always alive.
//!
//! `attach` and `position` touch AppKit and must run on the main thread, which is where
//! `sync_walls` already runs.

use crate::monitors::Rect;
use objc2::MainThreadMarker;
use objc2_app_kit::{NSWindow, NSWindowCollectionBehavior};
use objc2_core_graphics::{
    CGDisplayBounds, CGMainDisplayID, CGWindowLevelForKey, CGWindowLevelKey,
};
use objc2_foundation::{NSPoint, NSRect, NSSize};
use tauri::WebviewWindow;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct DesktopHost {
    pub hwnd: isize,
    pub fallback: bool,
}

/// The native handle `attach` and `position` work on: the NSWindow pointer.
pub fn native_handle(window: &WebviewWindow) -> Result<isize, String> {
    window.ns_window().map(|p| p as isize).map_err(|e| e.to_string())
}

pub fn is_alive(raw: isize) -> bool {
    raw != 0
}

pub fn find_host() -> Option<DesktopHost> {
    Some(DesktopHost { hwnd: 1, fallback: false })
}

fn ns_window(raw: isize) -> Result<&'static NSWindow, String> {
    MainThreadMarker::new().ok_or("wallpaper windows can only be changed on the main thread")?;
    // SAFETY: `raw` came from `native_handle` on a window that Tauri still owns: the
    // core forgets a wall before destroying its window, both on this thread.
    unsafe { (raw as *const NSWindow).as_ref() }.ok_or_else(|| "no native window".to_string())
}

pub fn attach(window: isize, host: DesktopHost, bounds: Rect) -> Result<(), String> {
    let ns = ns_window(window)?;
    ns.setLevel(CGWindowLevelForKey(CGWindowLevelKey::DesktopWindowLevelKey) as isize);
    ns.setCollectionBehavior(
        NSWindowCollectionBehavior::CanJoinAllSpaces
            | NSWindowCollectionBehavior::Stationary
            | NSWindowCollectionBehavior::IgnoresCycle,
    );
    ns.setIgnoresMouseEvents(true);
    ns.setCanHide(false);
    position(window, host, bounds)?;
    ns.orderFrontRegardless();
    // Back of its own level, so Finder's icons always stay on top.
    ns.orderBack(None);
    Ok(())
}

/// Moves a surface to `bounds` (points, top-left origin).
pub fn position(window: isize, _host: DesktopHost, bounds: Rect) -> Result<(), String> {
    let primary_height = CGDisplayBounds(CGMainDisplayID()).size.height;
    let frame = NSRect::new(
        NSPoint::new(bounds.x as f64, primary_height - bounds.bottom() as f64),
        NSSize::new(bounds.width as f64, bounds.height as f64),
    );
    ns_window(window)?.setFrame_display(frame, true);
    Ok(())
}

/// Windows hands a paused surface's memory back to the system here. WebKit has no
/// equivalent setting, so nothing to do.
pub fn set_idle(_window: &WebviewWindow, _idle: impl FnOnce() -> bool + Send + 'static) {}

pub fn is_attached(window: isize, _host: DesktopHost) -> bool {
    is_alive(window)
}
