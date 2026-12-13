//! Brings the library, music and pinned wallpapers over from the earlier Swift app, once.
//!
//! That app kept everything in user defaults. This only ever reads them, so the old app
//! keeps working. Its settings are not carried over: the two apps' options differ.
//!
//! A file that is gone is looked up through the bookmark the old app saved, which follows
//! a moved or renamed file. If that fails too it is skipped, unless it is on a drive that
//! is not connected right now.

use crate::model::{is_audio_path, AppData, Assignment, LibraryItem, MediaType};
use crate::monitors::MonitorInfo;
use objc2::AnyThread;
use objc2_foundation::{
    NSData, NSDataBase64DecodingOptions, NSString, NSURLBookmarkResolutionOptions, NSUserDefaults,
    NSURL,
};
use serde_json::Value;
use std::path::Path;

/// The released app, then builds run straight from its source folder.
const DOMAINS: &[&str] = &["com.lumina.studio", "Lumina"];

/// What one defaults domain of the old app holds.
#[derive(Default)]
pub struct OldData {
    /// Library records, in the old app's assignment format.
    library: Vec<Value>,
    /// Display name plus the first 8 characters of its UUID -> assignment.
    assignments: Vec<(String, Value)>,
    favorites: Vec<String>,
    tracks: Vec<String>,
    current_track: Option<String>,
    track_favorites: Vec<String>,
    volume: Option<f64>,
}

#[derive(Debug, PartialEq, Default)]
pub struct Imported {
    pub wallpapers: usize,
    pub tracks: usize,
    pub pinned: usize,
    pub skipped: usize,
}

pub fn read() -> Vec<OldData> {
    DOMAINS.iter().filter_map(|domain| read_domain(domain)).collect()
}

fn read_domain(domain: &str) -> Option<OldData> {
    let defaults =
        NSUserDefaults::initWithSuiteName(NSUserDefaults::alloc(), Some(&NSString::from_str(domain)))?;
    let json = |key: &str| -> Value {
        defaults
            .dataForKey(&NSString::from_str(key))
            .and_then(|data| serde_json::from_slice(&data.to_vec()).ok())
            .unwrap_or_default()
    };
    let strings = |key: &str| -> Vec<String> {
        defaults
            .stringArrayForKey(&NSString::from_str(key))
            .map(|list| list.iter().map(|s| s.to_string()).collect())
            .unwrap_or_default()
    };
    let records = |key: &str| match json(key) {
        Value::Object(map) => map.into_iter().collect(),
        _ => Vec::new(),
    };
    // 0.5.0 moved the player's state into one record; earlier versions used single keys.
    let audio = json("Lumina.Preferences.v2.audio");
    let mut track_favorites = strings("Lumina.AmbientAudio.Favorites");
    track_favorites.extend(string_list(&audio["favoriteTrackPaths"]));
    Some(OldData {
        library: records("Lumina.LibraryItems.v1").into_iter().map(|(_, v)| v).collect(),
        assignments: records("Lumina.MonitorAssignments.v1"),
        favorites: strings("Lumina.FavoriteWallpapers"),
        tracks: strings("Lumina.AmbientAudio.Library"),
        current_track: audio["trackPath"].as_str().map(str::to_string).or_else(|| {
            defaults
                .stringForKey(&NSString::from_str("Lumina.AmbientAudio.TrackPath"))
                .map(|s| s.to_string())
        }),
        track_favorites,
        volume: audio["volume"].as_f64(),
    })
}

fn string_list(value: &Value) -> Vec<String> {
    value.as_array().into_iter().flatten().filter_map(|v| v.as_str().map(str::to_string)).collect()
}

/// Adds everything usable to `data`. What is already there stays as it is.
pub fn merge(data: &mut AppData, old: Vec<OldData>, monitors: &[MonitorInfo], now: u64) -> Imported {
    let mut done = Imported::default();
    let fresh_music = data.music.tracks.is_empty();
    for source in old {
        let favorites: Vec<String> = source.favorites.iter().map(|p| expand(p)).collect();
        let mut found: Vec<String> = Vec::new();
        for record in &source.library {
            let Some(stored) = record["filePath"].as_str().map(expand) else { continue };
            match locate(&stored, record["bookmarkData"].as_str()) {
                Some(path) if MediaType::from_path(Path::new(&path)) != MediaType::Unknown => {
                    let favorite = favorites.contains(&stored) || favorites.contains(&path);
                    if add_to_library(data, &path, favorite, now) {
                        found.push(path);
                    }
                }
                _ => done.skipped += 1,
            }
        }
        done.wallpapers += found.len();

        for (display, record) in source.assignments {
            if let Some(mut assignment) = pinned(record) {
                // Only a connected display's full identifier is known, so every pin waits
                // under the part the old app saved until its display is there.
                let tail = display.rsplit('-').next().unwrap_or_default().to_lowercase();
                if tail.len() == 8 {
                    assignment.monitor_identifier = tail.clone();
                    data.pending_pins.entry(tail).or_insert(assignment);
                }
            }
        }
        done.pinned += data.claim_pending_pins(monitors).len();

        let before = data.music.tracks.len();
        // The track that was loaded is not always in the old playlist.
        for track in source.tracks.iter().chain(&source.current_track) {
            match locate(&expand(track), None).filter(|p| is_audio_path(Path::new(p))) {
                Some(path) => data.music.tracks.push(path),
                None => done.skipped += 1,
            }
        }
        data.music.favorites.extend(source.track_favorites.iter().map(|p| expand(p)));
        if fresh_music && data.music.current.is_none() {
            data.music.current = source.current_track.as_deref().map(expand);
            if let Some(volume) = source.volume {
                data.music.volume = volume;
            }
        }
        data.music.sanitize(); // removes duplicates and a current track that did not make it
        done.tracks += data.music.tracks.len().saturating_sub(before);
    }
    done
}

fn add_to_library(data: &mut AppData, path: &str, favorite: bool, now: u64) -> bool {
    if let Some(item) = data.library.iter_mut().find(|i| i.path.eq_ignore_ascii_case(path)) {
        item.favorite |= favorite;
        return false;
    }
    data.library.push(LibraryItem {
        path: path.to_string(),
        media_type: MediaType::from_path(Path::new(path)),
        favorite,
        added_at: now,
        missing: false,
    });
    true
}

/// A "Keep on startup" wallpaper in the new format, if its media can still be found.
fn pinned(mut record: Value) -> Option<Assignment> {
    if record["keepOnStartup"] != true {
        return None;
    }
    // Swift writes a rectangle as [[x, y], [width, height]].
    let edge = |i: usize, j: usize| record["cropRect"][i][j].as_f64();
    let crop = match (edge(0, 0), edge(0, 1), edge(1, 0), edge(1, 1)) {
        (Some(x), Some(y), Some(width), Some(height)) => {
            serde_json::json!({ "x": x, "y": y, "width": width, "height": height })
        }
        _ => serde_json::json!({}),
    };
    let muted = record["isMuted"] == true;
    let slides: Vec<String> = string_list(&record["slideshowItems"])
        .iter()
        .filter_map(|p| locate(&expand(p), None))
        .collect();
    let was_slideshow = record["slideshowItems"].as_array().is_some_and(|s| !s.is_empty());
    // A slideshow also names its first picture as the file; here it is one or the other.
    let file = record["filePath"]
        .as_str()
        .filter(|_| !was_slideshow)
        .and_then(|p| locate(&expand(p), record["bookmarkData"].as_str()));
    let fields = record.as_object_mut()?;
    fields.insert("cropRect".into(), crop);
    fields.insert("slideshowItems".into(), slides.into());
    fields.insert("filePath".into(), file.into());
    if muted {
        fields.insert("audioVolume".into(), 0.0.into());
    }
    let mut assignment: Assignment = serde_json::from_value(record).ok()?;
    assignment.sanitize();
    assignment.has_media().then_some(assignment)
}

/// The old app shortened the home folder to `~`.
fn expand(path: &str) -> String {
    match (path.strip_prefix("~/"), std::env::var("HOME")) {
        (Some(rest), Ok(home)) => format!("{home}/{rest}"),
        _ => path.to_string(),
    }
}

fn exists(path: &str) -> bool {
    // A folder macOS has not let us into yet is an error too, but not a missing file.
    !matches!(std::fs::metadata(path), Err(e) if e.kind() == std::io::ErrorKind::NotFound)
}

fn locate(path: &str, bookmark: Option<&str>) -> Option<String> {
    if !path.starts_with('/') {
        return None;
    }
    if exists(path) {
        return Some(path.to_string());
    }
    if let Some(moved) = bookmark.and_then(resolve).filter(|p| exists(p) && !p.contains("/.Trash/")) {
        return Some(moved);
    }
    // "/Volumes/Drive/..." with no such drive: it may come back.
    let drive = path.strip_prefix("/Volumes/")?.split('/').next()?;
    (!exists(&format!("/Volumes/{drive}"))).then(|| path.to_string())
}

fn resolve(bookmark: &str) -> Option<String> {
    let data = NSData::initWithBase64EncodedString_options(
        NSData::alloc(),
        &NSString::from_str(bookmark),
        NSDataBase64DecodingOptions::empty(),
    )?;
    // SAFETY: a null "is stale" pointer is allowed.
    let url = unsafe {
        NSURL::URLByResolvingBookmarkData_options_relativeToURL_bookmarkDataIsStale_error(
            &data,
            NSURLBookmarkResolutionOptions::WithoutUI | NSURLBookmarkResolutionOptions::WithoutMounting,
            None,
            std::ptr::null_mut(),
        )
    }
    .ok()?;
    url.path().map(|p| p.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::{CropRect, Music};
    use crate::monitors::Rect;
    use serde_json::json;

    fn files(name: &str, list: &[&str]) -> (std::path::PathBuf, Vec<String>) {
        let dir = std::env::temp_dir().join(format!("lumina-old-{name}-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let paths = list
            .iter()
            .map(|f| {
                let p = dir.join(f);
                std::fs::write(&p, b"x").unwrap();
                p.to_string_lossy().to_string()
            })
            .collect();
        (dir, paths)
    }

    fn monitor(id: &str) -> MonitorInfo {
        MonitorInfo { id: id.into(), bounds: Rect::default(), ..MonitorInfo::default() }
    }

    #[test]
    fn library_and_music_come_over_once() {
        let (dir, p) = files("library", &["a.mp4", "b.png", "c.txt", "song.mp3", "loaded.mp3"]);
        let gone = dir.join("gone.mp4").to_string_lossy().to_string();
        let old = || OldData {
            library: vec![
                json!({ "filePath": p[0] }),
                json!({ "filePath": p[1], "bookmarkData": "not a bookmark" }),
                json!({ "filePath": p[2] }),
                json!({ "filePath": gone, "bookmarkData": "AAAA" }),
                json!({ "filePath": "/Volumes/Unplugged Drive 7/z.mov" }),
            ],
            favorites: vec![p[1].clone()],
            tracks: vec![p[3].clone()],
            current_track: Some(p[4].clone()),
            track_favorites: vec![p[3].clone()],
            volume: Some(0.25),
            ..OldData::default()
        };
        let mut data = AppData::default();
        let done = merge(&mut data, vec![old()], &[], 5);
        assert_eq!(done, Imported { wallpapers: 3, tracks: 2, pinned: 0, skipped: 2 });
        assert!(data.library.iter().any(|i| i.path == p[1] && i.favorite));
        assert_eq!(data.music.current.as_deref(), Some(p[4].as_str()));
        assert_eq!((data.music.volume, data.music.favorites.len()), (0.25, 1));

        let before = data.clone();
        let again = merge(&mut data, vec![old()], &[], 9);
        assert_eq!((again.wallpapers, again.tracks), (0, 0));
        assert_eq!(data, before);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn existing_music_choices_win() {
        let (dir, p) = files("music", &["mine.mp3", "old.mp3"]);
        let music = Music {
            tracks: vec![p[0].clone()],
            current: Some(p[0].clone()),
            volume: 0.9,
            ..Music::default()
        };
        let mut data = AppData { music, ..AppData::default() };
        let old = OldData { current_track: Some(p[1].clone()), volume: Some(0.1), ..OldData::default() };
        merge(&mut data, vec![old], &[], 0);
        assert_eq!(data.music.current.as_deref(), Some(p[0].as_str()));
        assert_eq!((data.music.volume, data.music.tracks.len()), (0.9, 2));
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn pinned_wallpapers_find_their_display() {
        let (dir, p) = files("pinned", &["a.mp4", "s1.png", "s2.png"]);
        let old = OldData {
            assignments: vec![
                (
                    "Studio-Display-37D8832A".into(),
                    json!({ "filePath": p[0], "keepOnStartup": true, "isMuted": true, "audioVolume": 0.7,
                            "cropRect": [[0.1, 0.2], [0.5, 0.6]], "scaling": "fit" }),
                ),
                (
                    "Other-AAAAAAAA".into(),
                    json!({ "filePath": p[1], "keepOnStartup": true,
                            "slideshowItems": [p[1], "/nowhere/x.png", p[2]] }),
                ),
                ("Third-BBBBBBBB".into(), json!({ "filePath": p[0], "keepOnStartup": false })),
                ("Absent-CCCCCCCC".into(), json!({ "filePath": p[0], "keepOnStartup": true })),
            ],
            ..OldData::default()
        };
        let monitors =
            [monitor("37D8832A-2D66-02CA"), monitor("AAAAAAAA-1"), monitor("BBBBBBBB-1")];
        let mut data = AppData::default();
        assert_eq!(merge(&mut data, vec![old], &monitors, 0).pinned, 2);
        let first = &data.assignments["37D8832A-2D66-02CA"];
        assert_eq!(first.crop_rect, CropRect { x: 0.1, y: 0.2, width: 0.5, height: 0.6 });
        assert_eq!((first.audio_volume, first.media_type), (0.0, MediaType::Video));
        let second = &data.assignments["AAAAAAAA-1"];
        assert_eq!((second.slideshow_items.len(), second.file_path.is_none()), (2, true));

        // The display that was not connected gets its wallpaper when it is.
        assert_eq!(data.pending_pins.keys().collect::<Vec<_>>(), ["cccccccc"]);
        assert_eq!(data.claim_pending_pins(&[monitor("CCCCCCCC-1")]), ["CCCCCCCC-1"]);
        assert_eq!(data.assignments["CCCCCCCC-1"].file_path.as_deref(), Some(p[0].as_str()));
        std::fs::remove_dir_all(dir).unwrap();
    }
}
