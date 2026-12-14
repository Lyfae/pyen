//! Plays wallpaper videos with AVPlayer, on top of the wallpaper's web page.
//!
//! WebKit draws a `<video>` through its own web and GPU processes. An `AVPlayerLayer`
//! hands decoded frames straight to the window server instead, which costs well under
//! half the CPU. The page stays in charge: `ui/js/renderer.js` decides what plays and
//! when, and falls back to a `<video>` for anything this module does not do (colour
//! filters, bounce, play once, loop fade, frozen frames, WebM). GIFs play here as well,
//! from the copy `gif_video` makes.
//!
//! Layers, bottom to top:
//!   host view (one per wallpaper window, only while it has a video)
//!     root      black and opaque; its opacity is the crossfade
//!       clip    the on-screen box of the cropped source; its opacity is the user's
//!         AVPlayerLayer
//!       veil    brightness; exists only when brightness is not zero
//!
//! Everything here runs on the main thread.

use crate::model::FadeEasing;
use block2::RcBlock;
use objc2::{rc::Retained, runtime::Bool, MainThreadMarker, MainThreadOnly};
use objc2_app_kit::{NSAutoresizingMaskOptions, NSColor, NSView, NSWindow};
use objc2_av_foundation::{
    AVLayerVideoGravityResize, AVMediaTypeAudio, AVPlayerItem, AVPlayerItemStatus, AVPlayerLayer,
    AVPlayerLooper, AVPlayerLooperStatus, AVQueuePlayer,
};
use objc2_core_foundation::{CGPoint, CGRect, CGSize};
use objc2_core_media::{kCMTimeZero, CMTime};
use objc2_foundation::{NSString, NSURL};
use objc2_quartz_core::{
    kCAMediaTimingFunctionEaseIn, kCAMediaTimingFunctionEaseInEaseOut,
    kCAMediaTimingFunctionEaseOut, kCAMediaTimingFunctionLinear, CALayer, CAMediaTimingFunction,
    CATransaction,
};
use serde::{Deserialize, Serialize};
use std::cell::RefCell;
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

/// A box in points with a top-left origin, as the page lays it out.
#[derive(Deserialize, Clone, Copy, Debug, PartialEq)]
pub struct Box2 {
    x: f64,
    y: f64,
    w: f64,
    h: f64,
}

/// Everything about a video that can change while it plays.
#[derive(Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Look {
    paused: bool,
    speed: f32,
    volume: f32,
    opacity: f32,
    /// -1 (black) ..= 1 (white)
    veil: f64,
    /// Where the cropped source appears in the window.
    frame: Box2,
    /// The whole source, relative to `frame`.
    media: Box2,
    cropped: bool,
}

#[derive(Deserialize, Debug)]
#[serde(tag = "op", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum Op {
    /// Starts loading a video, hidden and paused. `at` is the first frame, in seconds, and
    /// counts on past the end as the loop would; `fraction` (0..=1 of the length) wins if given.
    Load { id: u32, path: String, at: f64, fraction: Option<f64> },
    Update { id: u32, look: Look },
    /// Crossfades. Showing also puts the video above any other.
    Fade { id: u32, visible: bool, seconds: f64, easing: FadeEasing },
    Seek { id: u32, seconds: f64 },
    Status { id: u32 },
    Unload { id: u32 },
}

#[derive(Serialize, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    /// "loading", "ready", "failed", or "gone" for an unknown id.
    state: &'static str,
    width: f64,
    height: f64,
    duration: f64,
    time: f64,
}

struct Video {
    player: Retained<AVQueuePlayer>,
    looper: Retained<AVPlayerLooper>,
    root: Retained<CALayer>,
    clip: Retained<CALayer>,
    picture: Retained<AVPlayerLayer>,
    veil: Option<Retained<CALayer>>,
    look: Option<Look>,
    /// First frame, as in `Op::Load`.
    start: (f64, Option<f64>),
    /// None until the first seek was issued; true once the player landed there.
    positioned: Option<Arc<AtomicBool>>,
}

struct Surface {
    view: Retained<NSView>,
    videos: HashMap<u32, Video>,
}

thread_local! {
    static SURFACES: RefCell<HashMap<String, Surface>> = RefCell::new(HashMap::new());
}

/// Drops every video of a window. Call before the window goes away, and when its page
/// starts over.
pub fn forget(label: &str) {
    if let Some(surface) = SURFACES.with_borrow_mut(|all| all.remove(label)) {
        for video in surface.videos.values() {
            video.stop();
        }
        surface.view.removeFromSuperview();
    }
}

pub fn run_in(
    mtm: MainThreadMarker,
    label: &str,
    window: &tauri::WebviewWindow,
    op: Op,
) -> Result<Status, String> {
    let raw = window.ns_window().map_err(|e| e.to_string())? as *const NSWindow;
    // SAFETY: Tauri owns this window and only destroys it on this thread.
    let window = unsafe { raw.as_ref() }.ok_or("no native window")?;
    run(mtm, label, window, op)
}

fn run(mtm: MainThreadMarker, label: &str, window: &NSWindow, op: Op) -> Result<Status, String> {
    if let Op::Load { id, path, at, fraction } = op {
        return SURFACES.with_borrow_mut(|all| {
            if !all.contains_key(label) {
                all.insert(label.to_string(), Surface::new(mtm, window)?);
            }
            let surface = all.get_mut(label).ok_or("no surface")?;
            if let Some(old) = surface.videos.insert(id, Video::load(mtm, surface.host()?, &path, (at, fraction))) {
                old.stop();
            }
            Ok(Status { state: "loading", ..Status::default() })
        });
    }
    if let Op::Unload { id } = op {
        let empty = SURFACES.with_borrow_mut(|all| {
            let surface = all.get_mut(label)?;
            if let Some(video) = surface.videos.remove(&id) {
                video.stop();
            }
            Some(surface.videos.is_empty())
        });
        if empty == Some(true) {
            forget(label);
        }
        return Ok(Status { state: "gone", ..Status::default() });
    }
    SURFACES.with_borrow_mut(|all| {
        let gone = || Status { state: "gone", ..Status::default() };
        let Some(surface) = all.get_mut(label) else { return Ok(gone()) };
        let host = surface.host()?;
        let (Op::Update { id, .. } | Op::Fade { id, .. } | Op::Seek { id, .. } | Op::Status { id }) = op
        else {
            return Ok(gone());
        };
        let Some(video) = surface.videos.get_mut(&id) else { return Ok(gone()) };
        match op {
            Op::Update { look, .. } => video.apply(look, host.bounds()),
            Op::Fade { visible, seconds, easing, .. } => video.fade(&host, visible, seconds, easing),
            Op::Seek { seconds, .. } => video.seek(seconds),
            _ => {}
        }
        Ok(video.status())
    })
}

impl Surface {
    fn new(mtm: MainThreadMarker, window: &NSWindow) -> Result<Surface, String> {
        let content = window.contentView().ok_or("the window has no content view")?;
        let view = NSView::initWithFrame(NSView::alloc(mtm), content.bounds());
        view.setAutoresizingMask(
            NSAutoresizingMaskOptions::ViewWidthSizable | NSAutoresizingMaskOptions::ViewHeightSizable,
        );
        // Setting the layer first makes this a layer-hosting view: the tree is ours.
        view.setLayer(Some(&CALayer::new()));
        view.setWantsLayer(true);
        content.addSubview(&view);
        Ok(Surface { view, videos: HashMap::new() })
    }

    fn host(&self) -> Result<Retained<CALayer>, String> {
        self.view.layer().ok_or_else(|| "the video view has no layer".to_string())
    }
}

/// Runs layer changes without Core Animation's default quarter-second animations.
fn instantly(change: impl FnOnce()) {
    animated(0.0, FadeEasing::Linear, change);
}

fn animated(seconds: f64, easing: FadeEasing, change: impl FnOnce()) {
    CATransaction::begin();
    if seconds > 0.0 {
        CATransaction::setAnimationDuration(seconds);
        // SAFETY: constant strings exported by QuartzCore.
        let curve = unsafe {
            match easing {
                FadeEasing::Linear => kCAMediaTimingFunctionLinear,
                FadeEasing::EaseIn => kCAMediaTimingFunctionEaseIn,
                FadeEasing::EaseInOut => kCAMediaTimingFunctionEaseInEaseOut,
                FadeEasing::EaseOut => kCAMediaTimingFunctionEaseOut,
            }
        };
        CATransaction::setAnimationTimingFunction(Some(&CAMediaTimingFunction::functionWithName(curve)));
    } else {
        CATransaction::setDisableActions(true);
    }
    change();
    CATransaction::commit();
}

/// Top-left `b` inside a parent of height `parent`, in Core Animation's bottom-left space.
fn flip(b: Box2, parent: f64) -> CGRect {
    CGRect::new(CGPoint::new(b.x, parent - b.y - b.h), CGSize::new(b.w, b.h))
}

impl Video {
    fn load(mtm: MainThreadMarker, host: Retained<CALayer>, path: &str, start: (f64, Option<f64>)) -> Video {
        let url = NSURL::fileURLWithPath(&NSString::from_str(path));
        // SAFETY: plain AVFoundation calls on the main thread with live objects.
        let (player, looper, picture) = unsafe {
            let item = AVPlayerItem::playerItemWithURL(&url, mtm);
            let player = AVQueuePlayer::new(mtm);
            // A wallpaper must never keep the display awake or wait on a network buffer.
            player.setPreventsDisplaySleepDuringVideoPlayback(false);
            player.setAutomaticallyWaitsToMinimizeStalling(false);
            player.setAllowsExternalPlayback(false);
            player.setMuted(true);
            // The looper queues copies of the item, so the loop point has no gap.
            let looper = AVPlayerLooper::playerLooperWithPlayer_templateItem(&player, &item);
            let picture = AVPlayerLayer::playerLayerWithPlayer(Some(&player));
            if let Some(gravity) = AVLayerVideoGravityResize {
                picture.setVideoGravity(gravity);
            }
            (player, looper, picture)
        };
        let root = CALayer::new();
        let clip = CALayer::new();
        instantly(|| {
            root.setFrame(host.bounds());
            root.setBackgroundColor(Some(&NSColor::blackColor().CGColor()));
            root.setOpaque(true);
            root.setOpacity(0.0);
            clip.addSublayer(&picture);
            root.addSublayer(&clip);
            host.addSublayer(&root);
        });
        Video {
            player,
            looper,
            root,
            clip,
            picture,
            veil: None,
            look: None,
            start,
            positioned: None,
        }
    }

    fn stop(&self) {
        // SAFETY: as in `load`.
        unsafe {
            self.player.setRate(0.0);
            self.looper.disableLooping();
            self.player.removeAllItems();
            self.picture.setPlayer(None);
        }
        instantly(|| self.root.removeFromSuperlayer());
    }

    fn apply(&mut self, look: Look, bounds: CGRect) {
        instantly(|| {
            self.root.setFrame(bounds);
            self.clip.setFrame(flip(look.frame, bounds.size.height));
            self.picture.setFrame(flip(look.media, look.frame.h));
            // Clipping costs a little on every frame, so only a cropped video pays for it.
            self.clip.setMasksToBounds(look.cropped);
            self.clip.setOpacity(look.opacity.clamp(0.0, 1.0));
            if look.veil.abs() < 0.001 {
                if let Some(veil) = self.veil.take() {
                    veil.removeFromSuperlayer();
                }
            } else {
                let veil = self.veil.get_or_insert_with(|| {
                    let veil = CALayer::new();
                    self.root.addSublayer(&veil);
                    veil
                });
                let white = if look.veil > 0.0 { 1.0 } else { 0.0 };
                let color = NSColor::colorWithWhite_alpha(white, look.veil.abs().min(1.0));
                veil.setFrame(CGRect::new(CGPoint::ZERO, bounds.size));
                veil.setBackgroundColor(Some(&color.CGColor()));
            }
        });
        self.look = Some(look);
        self.drive();
    }

    /// Makes the player match the current look: rate, volume and audio decoding.
    fn drive(&self) {
        let Some(look) = &self.look else { return };
        let silent = look.volume <= 0.001;
        let rate = if look.paused { 0.0 } else { look.speed.clamp(0.25, 4.0) };
        // SAFETY: as in `load`.
        unsafe {
            if self.player.isMuted() != silent {
                self.player.setMuted(silent);
            }
            if (self.player.volume() - look.volume).abs() > 0.001 {
                self.player.setVolume(look.volume.clamp(0.0, 1.0));
            }
            // Muting still decodes the sound; switching its track off does not. Each
            // looped copy has its own tracks, which appear once that copy has loaded.
            for item in self.looper.loopingPlayerItems(MainThreadMarker::from(&*self.player)).iter() {
                if item.status() != AVPlayerItemStatus::ReadyToPlay {
                    continue;
                }
                for track in item.tracks().iter() {
                    let audio = track.assetTrack().is_some_and(|t| {
                        AVMediaTypeAudio.is_some_and(|kind| *t.mediaType() == *kind)
                    });
                    if audio && track.isEnabled() == silent {
                        track.setEnabled(!silent);
                    }
                }
            }
            if self.positioned() && self.player.rate() != rate {
                self.player.setRate(rate);
            }
        }
    }

    fn positioned(&self) -> bool {
        self.positioned.as_ref().is_some_and(|done| done.load(Ordering::Acquire))
    }

    fn seek(&mut self, seconds: f64) {
        let done = self.positioned.get_or_insert_with(Default::default).clone();
        let landed = RcBlock::new(move |_finished: Bool| done.store(true, Ordering::Release));
        // SAFETY: as in `load`; the block only touches an atomic, so any thread may run it.
        unsafe {
            let target = CMTime::with_seconds(seconds.max(0.0), 600);
            self.player.seekToTime_toleranceBefore_toleranceAfter_completionHandler(
                target, kCMTimeZero, kCMTimeZero, &landed,
            );
        }
    }

    fn fade(&self, host: &CALayer, visible: bool, seconds: f64, easing: FadeEasing) {
        if visible {
            instantly(|| host.addSublayer(&self.root)); // moves it to the top
        }
        animated(seconds, easing, || self.root.setOpacity(if visible { 1.0 } else { 0.0 }));
    }

    fn status(&mut self) -> Status {
        // SAFETY: as in `load`.
        unsafe {
            let Some(item) = self.player.currentItem() else {
                let failed = self.looper.status() == AVPlayerLooperStatus::Failed;
                return Status { state: if failed { "failed" } else { "loading" }, ..Status::default() };
            };
            if item.status() == AVPlayerItemStatus::Failed
                || self.looper.status() == AVPlayerLooperStatus::Failed
            {
                return Status { state: "failed", ..Status::default() };
            }
            if item.status() != AVPlayerItemStatus::ReadyToPlay {
                return Status { state: "loading", ..Status::default() };
            }
            let duration = item.duration().seconds();
            if self.positioned.is_none() {
                let last = (duration - 0.05).max(0.0);
                let at = self.start.1.map_or(self.start.0, |f| f.clamp(0.0, 1.0) * last);
                let at = at.rem_euclid(duration);
                // An unknown length starts from the beginning.
                self.seek(if at.is_finite() { at.min(last) } else { 0.0 });
            }
            // Tracks of later copies load while the first one plays.
            self.drive();
            let size = item.presentationSize();
            Status {
                state: if self.positioned() && self.picture.isReadyForDisplay() { "ready" } else { "loading" },
                width: size.width,
                height: size.height,
                duration: if duration.is_finite() { duration } else { 0.0 },
                time: self.player.currentTime().seconds(),
            }
        }
    }
}
