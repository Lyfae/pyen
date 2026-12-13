//! Display enumeration through AppKit.
//!
//! The identifier is the display's ColorSync UUID, which follows the physical monitor
//! across reboots and ports. Rectangles are points with a top-left origin: macOS has no
//! single pixel space once displays have different scales.

use super::{finalize, MonitorInfo, Rect};
use objc2_app_kit::NSScreen;
use objc2_core_foundation::{CFRetained, CFString, CFUUID};
use objc2_core_graphics::{CGDirectDisplayID, CGDisplayBounds, CGMainDisplayID};
use objc2_foundation::{ns_string, NSNumber, NSRect};
use std::ptr::NonNull;

#[link(name = "ColorSync", kind = "framework")]
extern "C" {
    fn CGDisplayCreateUUIDFromDisplayID(display: CGDirectDisplayID) -> Option<NonNull<CFUUID>>;
}

fn display_uuid(display: CGDirectDisplayID) -> Option<String> {
    // SAFETY: the function follows the Create rule, so we own the returned reference.
    let uuid = unsafe { CFRetained::from_raw(CGDisplayCreateUUIDFromDisplayID(display)?) };
    CFUUID::new_string(None, Some(&uuid)).map(|s: CFRetained<CFString>| s.to_string())
}

/// Converts an AppKit rectangle (bottom-left origin) to our top-left space.
fn from_appkit(r: NSRect, primary_height: f64) -> Rect {
    Rect {
        x: r.origin.x.round() as i32,
        y: (primary_height - r.origin.y - r.size.height).round() as i32,
        width: r.size.width.round() as i32,
        height: r.size.height.round() as i32,
    }
}

/// Safe to call from any thread; the AppKit work is done on the main one.
pub fn enumerate() -> Vec<MonitorInfo> {
    dispatch2::run_on_main(|mtm| {
        let main = CGMainDisplayID();
        let primary_height = CGDisplayBounds(main).size.height;
        let separate_spaces = NSScreen::screensHaveSeparateSpaces(mtm);
        let mut monitors = Vec::new();
        for screen in NSScreen::screens(mtm).iter() {
            let Some(display) = screen
                .deviceDescription()
                .objectForKey(ns_string!("NSScreenNumber"))
                .and_then(|n| n.downcast::<NSNumber>().ok())
                .map(|n| n.unsignedIntValue())
            else {
                continue;
            };
            let bounds = from_appkit(screen.frame(), primary_height);
            if bounds.width <= 0 || bounds.height <= 0 {
                continue;
            }
            let scale = screen.backingScaleFactor();
            monitors.push(MonitorInfo {
                id: display_uuid(display)
                    .unwrap_or_else(|| format!("{display}-{}x{}", bounds.width, bounds.height)),
                name: screen.localizedName().to_string(),
                device: display.to_string(),
                index: 0,
                primary: display == main,
                bounds,
                work_area: from_appkit(screen.visibleFrame(), primary_height),
                scale,
                pixels: (
                    (bounds.width as f64 * scale).round() as i32,
                    (bounds.height as f64 * scale).round() as i32,
                ),
                has_notch: screen.safeAreaInsets().top > 0.0,
                own_menu_bar: separate_spaces || display == main,
            });
        }
        finalize(monitors)
    })
}
