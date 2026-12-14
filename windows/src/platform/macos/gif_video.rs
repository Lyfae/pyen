//! Turns GIF wallpapers into video files that AVPlayer can play.
//!
//! WebKit decodes and redraws an animated GIF on the CPU for every frame, which costs
//! several times as much as a 4K video. So a GIF is converted once, in the background,
//! and the copy is kept in a cache folder. The page shows the GIF itself until the copy
//! is ready, and keeps doing so for anything `convert` turns down.
//!
//! The page never learns where the copy is: it names the GIF, and `cached` finds the file.

use crate::commands::fnv1a;
use objc2::{rc::autoreleasepool, rc::Retained, runtime::AnyObject, AnyThread};
use objc2_av_foundation::*;
use objc2_core_foundation::{CFDictionary, CFRetained, CFString, CFURL, CGPoint, CGRect, CGSize};
use objc2_core_graphics::{
    kCGColorSpaceSRGB, CGBitmapContextCreate, CGColorSpace, CGContext, CGImage, CGImageAlphaInfo,
    CGImageByteOrderInfo, CGInterpolationQuality,
};
use objc2_core_media::{kCMTimeZero, CMTime};
use objc2_core_video::{
    kCVPixelBufferHeightKey, kCVPixelBufferPixelFormatTypeKey, kCVPixelBufferWidthKey,
    kCVPixelFormatType_32BGRA, CVPixelBuffer, CVPixelBufferGetBaseAddress,
    CVPixelBufferGetBytesPerRow, CVPixelBufferLockBaseAddress, CVPixelBufferLockFlags,
    CVPixelBufferPool, CVPixelBufferUnlockBaseAddress,
};
use objc2_foundation::{NSDictionary, NSNumber, NSString, NSURL};
use objc2_image_io::{
    kCGImagePropertyGIFDelayTime, kCGImagePropertyGIFDictionary, kCGImagePropertyGIFLoopCount,
    kCGImagePropertyGIFUnclampedDelayTime, CGImageSource,
};
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::ptr::NonNull;
use std::sync::{Mutex, PoisonError};
use std::time::{Duration, Instant, UNIX_EPOCH};

/// Changing how files are made must change this, so that old copies are made again.
const VERSION: u32 = 1;
/// Going back to the start costs the player a little, so a short GIF is repeated in its
/// copy until the copy is about this long.
const MIN_SECONDS: f64 = 10.0;
/// GIF delays are whole hundredths of a second; this is a multiple of 100.
const TIMESCALE: i32 = 600;
const MAX_SIDE: usize = 4096;
/// Width x height x frames. About 2,000 frames of 1080p.
const MAX_PIXELS: usize = 4_000_000_000;
/// All copies together. The oldest go first.
const MAX_CACHE_BYTES: u64 = 1 << 30;
/// An encoder that accepts nothing for this long has hung.
const ENCODER_PATIENCE: Duration = Duration::from_secs(20);

/// Held while the cache folder changes: one conversion at a time (two displays may ask for
/// the same GIF at once), and no cleaning up while one is being written.
static BUSY: Mutex<()> = Mutex::new(());

/// File name of the copy of a GIF: which file it is, then which state of that file. A
/// replaced GIF gets a new name, and both parts can be matched separately in `prune`.
fn cache_name(path: &str, bytes: u64, modified_ns: u128) -> String {
    let state = fnv1a(&format!("{VERSION}|{bytes}|{modified_ns}"));
    format!("{:016x}-{state:016x}.mp4", fnv1a(&path.to_lowercase()))
}

fn cache_file(dir: &Path, path: &str) -> Option<PathBuf> {
    let meta = std::fs::metadata(path).ok()?;
    let modified = meta.modified().ok()?.duration_since(UNIX_EPOCH).ok()?;
    Some(dir.join(cache_name(path, meta.len(), modified.as_nanos())))
}

/// The finished copy of a GIF, if there is one.
pub fn cached(dir: &Path, path: &str) -> Option<PathBuf> {
    cache_file(dir, path).filter(|f| f.is_file())
}

/// Makes the copy unless it exists. Blocks until it is done; never call on the main thread.
pub fn prepare(dir: &Path, path: &str) -> Result<(), String> {
    let _turn = BUSY.lock().unwrap_or_else(PoisonError::into_inner);
    let target = cache_file(dir, path).ok_or("the file is missing")?;
    if target.is_file() {
        return Ok(());
    }
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    // Written under another name and then renamed, so a crash cannot leave half a video.
    let unfinished = target.with_extension("part");
    let _ = std::fs::remove_file(&unfinished);
    let result = autoreleasepool(|_| convert(Path::new(path), &unfinished))
        .and_then(|()| std::fs::rename(&unfinished, &target).map_err(|e| e.to_string()));
    if result.is_err() {
        let _ = std::fs::remove_file(&unfinished);
    }
    result
}

/// Deletes copies of GIFs that are not in `wanted`, outdated copies, leftovers of a crash,
/// and the oldest copies beyond the size limit. A GIF on an unplugged drive keeps its copy.
/// `wanted` is asked once no conversion is running, so the answer is up to date.
pub fn prune(dir: &Path, wanted: impl FnOnce() -> Vec<String>) {
    let _turn = BUSY.lock().unwrap_or_else(PoisonError::into_inner);
    prune_to(dir, &wanted(), MAX_CACHE_BYTES);
}

fn prune_to(dir: &Path, wanted: &[String], max_bytes: u64) {
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    let owners: HashSet<String> =
        wanted.iter().map(|p| format!("{:016x}", fnv1a(&p.to_lowercase()))).collect();
    let current: HashSet<PathBuf> = wanted.iter().filter_map(|p| cache_file(dir, p)).collect();
    let present: HashSet<String> = current
        .iter()
        .filter_map(|f| Some(f.file_name()?.to_str()?.split_once('-')?.0.to_string()))
        .collect();
    let mut kept = Vec::new();
    for entry in entries.flatten() {
        let file = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        let owner = name.split('-').next().unwrap_or_default();
        let finished = name.ends_with(".mp4");
        let outdated = present.contains(owner) && !current.contains(&file);
        if !finished || !owners.contains(owner) || outdated {
            let _ = std::fs::remove_file(&file);
        } else if let Ok(meta) = entry.metadata() {
            kept.push((meta.modified().unwrap_or(UNIX_EPOCH), meta.len(), file));
        }
    }
    kept.sort();
    let mut total: u64 = kept.iter().map(|k| k.1).sum();
    // The newest copy stays even if it is over the limit by itself.
    for (_, bytes, file) in kept.iter().rev().skip(1).rev() {
        if total <= max_bytes {
            break;
        }
        if std::fs::remove_file(file).is_ok() {
            total -= bytes;
        }
    }
}

/// How long a frame stays on screen. Browsers show a frame that asks for 10 ms or less
/// (often 0, "as fast as possible") for 100 ms, and GIFs are made with that in mind.
fn frame_seconds(stored: f64) -> f64 {
    if !stored.is_finite() || stored < 0.011 {
        0.1
    } else {
        stored.min(655.35)
    }
}

/// How often the GIF is repeated in its copy.
fn repeats(seconds: f64, frames: usize) -> usize {
    let wanted = (MIN_SECONDS / seconds).ceil().max(1.0) as usize;
    wanted.min((600 / frames.max(1)).max(1))
}

type Dictionary = NSDictionary<NSString, AnyObject>;

/// Reads a number from the GIF part of an ImageIO property dictionary.
fn gif_number(properties: &CFDictionary, keys: &[&'static CFString]) -> Option<f64> {
    // SAFETY: CFDictionary and NSDictionary (and their strings and numbers) are the same
    // objects, and ImageIO's property dictionaries have string keys.
    unsafe {
        let all = &*(properties as *const CFDictionary).cast::<Dictionary>();
        let key = |k: &'static CFString| &*(k as *const CFString).cast::<NSString>();
        let gif = all.objectForKey(key(kCGImagePropertyGIFDictionary))?;
        let gif = &*(gif.downcast_ref::<NSDictionary>()? as *const NSDictionary).cast::<Dictionary>();
        keys.iter().find_map(|k| {
            Some(gif.objectForKey(key(k))?.downcast::<NSNumber>().ok()?.doubleValue())
        })
    }
}

fn frame_at(source: &CGImageSource, index: usize) -> Option<CFRetained<CGImage>> {
    // SAFETY: a live source, and no options.
    unsafe { source.image_at_index(index, None) }
}

fn convert(from: &Path, to: &Path) -> Result<(), String> {
    let url = NSURL::fileURLWithPath(&NSString::from_str(&from.to_string_lossy()));
    // SAFETY: NSURL and CFURL are the same object; no options are passed.
    let source = unsafe { CGImageSource::with_url(&*Retained::as_ptr(&url).cast::<CFURL>(), None) }
        .ok_or("the GIF could not be read")?;
    // SAFETY: as above.
    let frames = unsafe { source.count() };
    if frames < 2 {
        return Err("the GIF has one frame".into());
    }
    // A GIF that stops after a few rounds has to be left to the web engine.
    // SAFETY: as above.
    let rounds = unsafe { source.properties(None) }
        .and_then(|p| gif_number(&p, &[unsafe { kCGImagePropertyGIFLoopCount }]));
    if rounds != Some(0.0) {
        return Err("the GIF does not repeat forever".into());
    }
    let first = frame_at(&source, 0).ok_or("the GIF has no first frame")?;
    let (width, height) = (CGImage::width(Some(&first)), CGImage::height(Some(&first)));
    let pixels = width.saturating_mul(height).saturating_mul(frames);
    if width < 1 || height < 1 || width.max(height) > MAX_SIDE || pixels > MAX_PIXELS {
        return Err("the GIF is too large to convert".into());
    }
    let delays: Vec<f64> = (0..frames)
        .map(|i| {
            // SAFETY: as above; the keys are constants exported by ImageIO.
            let stored = unsafe { source.properties_at_index(i, None) }.and_then(|p| {
                gif_number(&p, unsafe {
                    &[kCGImagePropertyGIFUnclampedDelayTime, kCGImagePropertyGIFDelayTime]
                })
            });
            frame_seconds(stored.unwrap_or(0.0))
        })
        .collect();

    let (out_w, out_h) = encoded_size(width, height);
    let mut encoder = Encoder::new(to, out_w, out_h)?;
    let mut at = 0.0;
    for _ in 0..repeats(delays.iter().sum(), frames) {
        for (i, seconds) in delays.iter().enumerate() {
            autoreleasepool(|_| {
                let image = frame_at(&source, i).ok_or("a frame could not be read")?;
                encoder.add(&image, at)
            })?;
            at += seconds;
        }
    }
    encoder.finish(at)
}

/// Video stores colour at half the resolution, which smears the hard edges GIFs are full
/// of. Doubling a GIF keeps one colour sample for each of its pixels. Large ones are left
/// alone: their pixels are hardly enlarged on screen. Video sizes must be even.
fn encoded_size(width: usize, height: usize) -> (usize, usize) {
    if width * height <= 1280 * 720 && width.max(height) * 2 <= MAX_SIDE {
        (width * 2, height * 2)
    } else {
        (width.next_multiple_of(2), height.next_multiple_of(2))
    }
}

struct Encoder {
    writer: Retained<AVAssetWriter>,
    input: Retained<AVAssetWriterInput>,
    adaptor: Retained<AVAssetWriterInputPixelBufferAdaptor>,
    pool: Retained<CVPixelBufferPool>,
    space: CFRetained<CGColorSpace>,
    width: usize,
    height: usize,
}

impl Encoder {
    fn new(to: &Path, width: usize, height: usize) -> Result<Encoder, String> {
        let url = NSURL::fileURLWithPath(&NSString::from_str(&to.to_string_lossy()));
        // SAFETY: documented AVFoundation calls with the value types each key expects. The
        // settings are checked first, because unsupported ones would raise an exception.
        unsafe {
            let missing = || "this macOS lacks a video setting".to_string();
            let (kind, codec, container) = (
                AVMediaTypeVideo.ok_or_else(missing)?,
                AVVideoCodecTypeHEVC.ok_or_else(missing)?,
                AVFileTypeMPEG4.ok_or_else(missing)?,
            );
            let writer = AVAssetWriter::assetWriterWithURL_fileType_error(&url, container)
                .map_err(|e| e.localizedDescription().to_string())?;
            // sRGB like the GIF, so the player shows the same colours as the web engine.
            let color: Retained<Dictionary> = NSDictionary::from_slices(
                &[
                    AVVideoColorPrimariesKey.ok_or_else(missing)?,
                    AVVideoTransferFunctionKey.ok_or_else(missing)?,
                    AVVideoYCbCrMatrixKey.ok_or_else(missing)?,
                ],
                &[
                    AVVideoColorPrimaries_ITU_R_709_2.ok_or_else(missing)?.as_ref(),
                    AVVideoTransferFunction_IEC_sRGB.ok_or_else(missing)?.as_ref(),
                    AVVideoYCbCrMatrix_ITU_R_709_2.ok_or_else(missing)?.as_ref(),
                ],
            );
            let compression: Retained<Dictionary> = NSDictionary::from_slices(
                &[AVVideoQualityKey.ok_or_else(missing)?],
                &[NSNumber::new_f64(0.75).as_ref()],
            );
            let settings: Retained<Dictionary> = NSDictionary::from_slices(
                &[
                    AVVideoCodecKey.ok_or_else(missing)?,
                    AVVideoWidthKey.ok_or_else(missing)?,
                    AVVideoHeightKey.ok_or_else(missing)?,
                    AVVideoColorPropertiesKey.ok_or_else(missing)?,
                    AVVideoCompressionPropertiesKey.ok_or_else(missing)?,
                ],
                &[
                    codec.as_ref(),
                    NSNumber::new_usize(width).as_ref(),
                    NSNumber::new_usize(height).as_ref(),
                    color.as_ref(),
                    compression.as_ref(),
                ],
            );
            if !writer.canApplyOutputSettings_forMediaType(Some(&settings), kind) {
                return Err("this Mac cannot encode the video".into());
            }
            let input = AVAssetWriterInput::assetWriterInputWithMediaType_outputSettings(kind, Some(&settings));
            input.setExpectsMediaDataInRealTime(false);
            input.setMediaTimeScale(TIMESCALE);
            let cf = |key: &'static CFString| &*(key as *const CFString).cast::<NSString>();
            let buffers: Retained<Dictionary> = NSDictionary::from_slices(
                &[
                    cf(kCVPixelBufferPixelFormatTypeKey),
                    cf(kCVPixelBufferWidthKey),
                    cf(kCVPixelBufferHeightKey),
                ],
                &[
                    NSNumber::new_u32(kCVPixelFormatType_32BGRA).as_ref(),
                    NSNumber::new_usize(width).as_ref(),
                    NSNumber::new_usize(height).as_ref(),
                ],
            );
            let adaptor = AVAssetWriterInputPixelBufferAdaptor::initWithAssetWriterInput_sourcePixelBufferAttributes(
                AVAssetWriterInputPixelBufferAdaptor::alloc(),
                &input,
                Some(&buffers),
            );
            if !writer.canAddInput(&input) {
                return Err("the video writer refused its input".into());
            }
            writer.addInput(&input);
            if !writer.startWriting() {
                return Err(failure(&writer));
            }
            writer.startSessionAtSourceTime(kCMTimeZero);
            let pool = adaptor.pixelBufferPool().ok_or("no buffers for the video")?;
            let space = CGColorSpace::with_name(Some(kCGColorSpaceSRGB)).ok_or("no sRGB")?;
            Ok(Encoder { writer, input, adaptor, pool, space, width, height })
        }
    }

    /// Adds a frame that appears `at` seconds into the video.
    fn add(&mut self, image: &CGImage, at: f64) -> Result<(), String> {
        let since = Instant::now();
        // SAFETY: plain calls on live objects; this thread is the only user of the writer.
        while !unsafe { self.input.isReadyForMoreMediaData() } {
            if unsafe { self.writer.status() } != AVAssetWriterStatus::Writing {
                return Err(failure(&self.writer));
            }
            if since.elapsed() > ENCODER_PATIENCE {
                return Err("the video encoder stopped responding".into());
            }
            std::thread::sleep(Duration::from_millis(2));
        }
        let buffer = self.draw(image)?;
        let time = unsafe { CMTime::new((at * TIMESCALE as f64).round() as i64, TIMESCALE) };
        // SAFETY: the input is ready, and times only grow.
        if unsafe { self.adaptor.appendPixelBuffer_withPresentationTime(&buffer, time) } {
            Ok(())
        } else {
            Err(failure(&self.writer))
        }
    }

    fn draw(&self, image: &CGImage) -> Result<CFRetained<CVPixelBuffer>, String> {
        let mut raw = std::ptr::null_mut();
        // SAFETY: the pool returns a buffer we own, which stays locked while it is drawn to
        // and is as large as the context says.
        unsafe {
            CVPixelBufferPool::create_pixel_buffer(None, &self.pool, NonNull::from(&mut raw));
            let buffer = CFRetained::from_raw(NonNull::new(raw).ok_or("out of video buffers")?);
            let flags = CVPixelBufferLockFlags(0);
            if CVPixelBufferLockBaseAddress(&buffer, flags) != 0 {
                return Err("a video buffer could not be locked".into());
            }
            let context = CGBitmapContextCreate(
                CVPixelBufferGetBaseAddress(&buffer),
                self.width,
                self.height,
                8,
                CVPixelBufferGetBytesPerRow(&buffer),
                Some(&self.space),
                CGImageAlphaInfo::PremultipliedFirst.0 | CGImageByteOrderInfo::Order32Little.0,
            );
            let whole = CGRect::new(CGPoint::ZERO, CGSize::new(self.width as f64, self.height as f64));
            // See-through parts show the wallpaper window's black, as they do on the page.
            CGContext::set_rgb_fill_color(context.as_deref(), 0.0, 0.0, 0.0, 1.0);
            CGContext::fill_rect(context.as_deref(), whole);
            // Doubled pixels must be exact copies; the player smooths when it enlarges.
            CGContext::set_interpolation_quality(context.as_deref(), CGInterpolationQuality::None);
            CGContext::draw_image(context.as_deref(), whole, Some(image));
            CVPixelBufferUnlockBaseAddress(&buffer, flags);
            context.map(|_| buffer).ok_or_else(|| "a frame could not be drawn".to_string())
        }
    }

    /// Ends the video `at` seconds in, which gives the last frame its full time.
    fn finish(self, at: f64) -> Result<(), String> {
        let (tx, rx) = std::sync::mpsc::channel();
        let done = block2::RcBlock::new(move || {
            let _ = tx.send(());
        });
        // SAFETY: as in `add`; the block only sends on a channel, so any thread may run it.
        unsafe {
            self.input.markAsFinished();
            let end = CMTime::new((at * TIMESCALE as f64).round() as i64, TIMESCALE);
            self.writer.endSessionAtSourceTime(end);
            self.writer.finishWritingWithCompletionHandler(&done);
        }
        rx.recv_timeout(ENCODER_PATIENCE).map_err(|_| "the video was never finished")?;
        // SAFETY: as above.
        match unsafe { self.writer.status() } {
            AVAssetWriterStatus::Completed => Ok(()),
            _ => Err(failure(&self.writer)),
        }
    }
}

impl Drop for Encoder {
    fn drop(&mut self) {
        // SAFETY: cancelling is allowed only while writing.
        unsafe {
            if self.writer.status() == AVAssetWriterStatus::Writing {
                self.writer.cancelWriting();
            }
        }
    }
}

fn failure(writer: &AVAssetWriter) -> String {
    // SAFETY: a plain getter.
    unsafe { writer.error() }
        .map(|e| e.localizedDescription().to_string())
        .unwrap_or_else(|| "the video could not be written".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn frames_last_as_long_as_in_a_browser() {
        for (stored, shown) in [
            (0.0, 0.1), // "as fast as possible"
            (0.01, 0.1),
            (0.02, 0.02), // 50 a second is the fastest browsers go
            (0.03, 0.03),
            (0.07, 0.07),
            (2.5, 2.5),
            (-1.0, 0.1),
            (f64::NAN, 0.1),
        ] {
            assert_eq!(frame_seconds(stored), shown, "{stored}");
        }
    }

    #[test]
    fn short_gifs_are_repeated_whole() {
        assert_eq!(repeats(3.0, 45), 4);
        assert_eq!(repeats(12.0, 100), 1);
        assert_eq!(repeats(0.04, 2), 250);
        assert_eq!(repeats(0.1, 5), 100);
        assert_eq!(repeats(9.0, 450), 1, "many frames are not doubled for one more second");
    }

    #[test]
    fn the_copy_follows_the_file() {
        let name = cache_name("/a/cat.gif", 100, 5);
        assert_eq!(name, cache_name("/A/Cat.GIF", 100, 5), "the disk ignores case");
        assert_ne!(name, cache_name("/a/dog.gif", 100, 5));
        assert_ne!(name, cache_name("/a/cat.gif", 101, 5));
        assert_ne!(name, cache_name("/a/cat.gif", 100, 6));
        assert_eq!(name.split('-').next(), cache_name("/a/cat.gif", 1, 1).split('-').next());
    }

    #[test]
    fn video_sizes_are_even() {
        assert_eq!(encoded_size(480, 271), (960, 542));
        assert_eq!(encoded_size(1920, 1081), (1920, 1082));
        assert_eq!(encoded_size(3001, 100), (3002, 100));
    }

    #[test]
    fn pruning_keeps_what_is_still_wanted() {
        let dir = std::env::temp_dir().join(format!("lumina-gifs-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let gif = dir.join("here.gif");
        std::fs::write(&gif, "gif").unwrap();
        let (here, away) = (gif.to_string_lossy().to_string(), "/Volumes/away/x.gif".to_string());
        let cache = dir.join("cache");
        std::fs::create_dir_all(&cache).unwrap();
        let put = |name: &str| {
            let file = cache.join(name);
            std::fs::write(&file, "1234567890").unwrap();
            std::thread::sleep(Duration::from_millis(15)); // so ages differ
            file
        };
        let unplugged = put(&cache_name(&away, 1, 1));
        let outdated = put(&cache_name(&here, 999, 1));
        let removed = put(&cache_name("/gone.gif", 1, 1));
        let half = put(&cache_name(&here, 3, 1).replace(".mp4", ".part"));
        let current = put(cache_file(&cache, &here).unwrap().file_name().unwrap().to_str().unwrap());
        let wanted = [here, away];
        prune_to(&cache, &wanted, 1000);
        assert!(unplugged.exists() && current.exists());
        assert!(!outdated.exists() && !removed.exists() && !half.exists());
        prune_to(&cache, &wanted, 5);
        assert!(!unplugged.exists(), "the oldest goes first");
        assert!(current.exists(), "the newest always stays");
        std::fs::remove_dir_all(dir).unwrap();
    }
}
