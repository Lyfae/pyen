# Pyen for Windows and macOS

The Rust build of Pyen Studio (the folder keeps its original name): video, GIF, image and slideshow wallpapers on every
display, behind your desktop icons, with ambient music and playback that pauses itself
when nobody can see it.

It started as the Windows app and now also builds for macOS, where it is meant to
replace the older Swift app in `Sources/Lumina`. Everything is shared except the
files in `src/platform/<system>`.

It was called Lumina up to 0.6.1. Some names stay as they were so that nothing is lost in
an update: the app identifier `com.lyfae.lumina` (the data folder is named after it), the
`lumina.*` keys in the UI's local storage, and the `LUMINA_*` variables used by the checks.

## Requirements

- Windows 11. Developed and tested only on Windows 11 build 26300 (two displays,
  100% and 150% scaling). The code has a path for the older desktop layout used by
  Windows 10 and Windows 11 before 24H2, but that path has not been run.
- WebView2 runtime (preinstalled on Windows 11)
- To build: Rust 1.87+ with the MSVC toolchain. No Node, no .NET.

## Build and run on Windows

```powershell
cd windows
cargo run            # debug build
cargo build --release
```

The release executable is `target\release\Pyen.exe`. It is self-contained (the UI is
embedded) and can be copied anywhere.

To produce an installer, use the Tauri CLI: `cargo install tauri-cli --version "^2"`,
then `cargo tauri build`. That writes an NSIS installer under `target\release\bundle`.
`installer/hooks.nsh` makes it remove an installed Lumina first, keeping the library and
settings and carrying over Launch at sign-in.

Pyen lives in the notification area (system tray). Left-click the icon for Studio;
right-click for Music Widget, Pause Wallpapers and Quit.

## Build and run on macOS

Needs macOS 15 or later, Rust 1.87+ and the Xcode Command Line Tools.

```bash
cd windows
cargo run                          # debug build
npx @tauri-apps/cli@2 build        # Pyen.app and a DMG in target/release/bundle
```

`tauri.macos.conf.json` holds the Mac version number and bundle settings. The build is
ad-hoc signed, so a downloaded copy has to be allowed in System Settings > Privacy &
Security until it is signed with a Developer ID and notarized.

What differs on macOS:

| Piece | macOS |
|---|---|
| Desktop layer | A borderless window at the desktop window level, on every Space. No shell window to find or repair. |
| System watcher | Lock, display sleep, wake and display changes arrive as notifications. Window coverage is sampled once a second and needs no screen recording permission. |
| Power saving | Follows Low Power Mode. There is no remote-session setting. |
| Launch at sign-in | A LaunchAgent in `~/Library/LaunchAgents`. |
| Video | Looping MP4, MOV and M4V files play in AVPlayer (`src/platform/macos/native_video.rs`), drawn above the page. WebM, colour effects, bounce, play once, loop fade and frozen frames use the web engine, as on Windows. Switching between the two keeps the position. |
| GIFs | Converted once, in the background, to a video that AVPlayer plays (`src/platform/macos/gif_video.rs`). The GIF itself shows until the copy is ready. Copies are kept in `gif-videos` in the data folder, up to 1 GB, and go when the GIF leaves the library. GIFs with a colour effect, GIFs that do not repeat forever and very large ones stay with the web engine. |
| Formats | Decoded by AVFoundation or WebKit. Tested: H.264 MP4, HEVC MOV, VP9 WebM, GIF, HEIC, TIFF. MKV is refused. |
| Data | `~/Library/Application Support/com.lyfae.lumina`. On first launch the library, music and pinned wallpapers of the Swift app are copied over (`src/platform/macos/old_app.rs`); its settings are not, and its own data is only read. |
| Protected folders | macOS asks before Pyen may read Desktop, Documents, Downloads or external drives. |

Tested on one Mac (Apple Silicon, macOS 27, built-in display): the checks below, pause
and resume behind zoomed and fullscreen-size windows, and restoring a kept wallpaper at launch.
Low Power Mode paused the wallpaper when the Mac was unplugged.
Not exercised: more than one display, plugging displays in and out, lock, sleep, a real fullscreen Space, and an actual sign-in.

### Video power use on macOS

CPU of every Pyen process together, in percent of one core, on an M4 Pro (average of
three 24-second runs each, December 2026):

| Clip | Web engine | AVPlayer |
|---|---|---|
| 4K 30 fps HEVC | 10.6% | 4.7% |
| 1080p 30 fps H.264 | 9.0% | 4.0% |

A 960×540, 15 fps GIF, plugged in, three 20-second runs: 20.6% and 337 MB in the web
engine, 3.1% and 162 MB as a converted video. Both include the system's video decoder.
With a colour effect it stays in the web engine at about 25%.

Rules that keep it low: nothing is layered over the video unless brightness needs it, a
muted file's sound is not decoded, the 50 ms playhead timer runs only for effects that
need it, and AVPlayer may not keep the display awake.

### Video power use on Windows

Every Pyen process together (the app and its WebView2 processes), in percent of one
core, on an RTX 4090 desktop with Windows 11 build 26300, one video wallpaper on a
3840×2160 display, Studio closed (average of three 20-second runs each, December 2026):

| Clip (VP9 WebM, 30 fps) | CPU before 0.6.0 changes | CPU in 0.6.0 | GPU in 0.6.0 |
|---|---|---|---|
| 1080p | 6.8% | 6.7% | 4.8% (decode 4.1%) |
| 4K | 7.9% | 7.5% | 11.7% (decode 10.3%) |

The shared changes (no playhead timer for a plain loop, no brightness layer at zero)
make no measurable difference here, the same as on the Mac. Turning off `contain` and
`overflow` around the video and the layer's opacity transition was tried and saved about
0.4% of a core, within run-to-run noise, so `renderer.css` is unchanged. A paused wallpaper uses
no measurable CPU. WebView2 reports hardware overlays as supported (NV12 with
scaling), but whether the wallpaper actually gets one has not been checked with
PresentMon.

What does help on Windows is memory. A paused surface asks WebView2 for its low
memory target (`desktop::set_idle`). Debug builds, one 4K wallpaper paused by the user:

| Paused for 35–60 s | Before | With `set_idle` |
|---|---|---|
| Studio closed (two runs) | 640 MB working set, 494 MB private | 65 MB working set, 329 MB private |
| Studio closed, music widget playing | 762 MB working set, 596 MB private | 636 MB working set, 592 MB private |

With the widget open the gain is smaller, because the browser processes it shares stay
at the normal target. Resuming took under 10 ms with and without it, no frames were
dropped, CPU afterwards was the same, and music in the widget played on without a
stall through a 60 s pause. Not measured: a release build, and one display paused while
another plays.

## How it works

| Piece | Where | What it does |
|---|---|---|
| Desktop layer | `src/platform/windows/desktop.rs` | Finds Explorer's `WorkerW` window and parents one borderless surface per display into it, so wallpapers sit behind icons and app windows. Handles both the Windows 11 24H2+ layout and the older one. |
| Surfaces | `src/core.rs` | Creates, moves and destroys surfaces to match assignments and monitors. Recreates a surface that disappears (tested by closing one from outside and by restarting Explorer: the wallpaper was back and playing within about two seconds). A display with no wallpaper has no surface and costs nothing. |
| System watcher | `src/platform/windows/system.rs` | One hidden window that receives lock, display-power, sleep/resume, display-change and shell-restart notifications, and samples once a second which displays are covered by a maximized or fullscreen app. |
| Playback policy | `src/policy.rs` | Pure function: settings + system state -> play or pause, per display, with a reason shown in Studio. |
| Storage | `src/store.rs`, `src/model.rs` | One JSON file, written atomically with a backup. Tolerant load, record by record. |
| Commands | `src/commands.rs` | The only calls the UI can make. Every one validates its input. |
| Renderer | `ui/js/renderer.js` | Draws a wallpaper with `<video>`/`<img>` and CSS. The same class draws the desktop surface and the Studio preview. |
| Studio | `ui/js/studio.js`, `dialogs.js`, `music.js` | The gallery wall of displays, Library tray, live preview, crop, Adjust sheet, slideshow builder, settings. |
| Music | `ui/js/widget.js` | The floating widget is also the audio player; Studio's music bar is its remote control. |

Data lives in `%APPDATA%\com.lyfae.lumina\state.json`; the thumbnail cache is in
`%LOCALAPPDATA%\com.lyfae.lumina\thumbs`.

## Differences from the Swift macOS app

Deliberate:

- **Preview first, for real.** Clicking a library item stages it in the preview.
  Nothing reaches the desktop until Apply (or a double-click). In the Swift app a click applies
  immediately.
- **Pause when covered.** Windows has no "fullscreen space", so Pyen pauses a display
  when a maximized or fullscreen window covers it. Configurable: never, fullscreen
  only, or maximized and fullscreen.
- **Crop behaves the same for video and images**, and Fit/Stretch still work with a
  crop. Slideshows get brightness, opacity and colour adjustments too.
- **Start position and "Freeze on this frame"** are ordinary staged adjustments in the
  Adjust column instead of immediate actions inside crop mode.
- **Updates are never downloaded or run by the app.** The check reads the latest
  version number from GitHub and offers to open the release page.
- **No allowed-folders list.** That exists for the macOS sandbox. Here the UI can only
  load files you added through the picker or by dropping them on the window.
- **A real waveform** in the music widget, decoded from the track.

Not available yet:

- **Formats.** Playback uses WebView2's decoders. Tested: H.264 MP4 and VP9 WebM.
  MOV, M4V and MKV are accepted but only play when the codec inside is one WebView2
  supports; if not, Studio shows a message on that display. AVI, WMV, FLV, MPEG-TS,
  HEIC and TIFF are refused at import.
- **GIF speed.** GIFs play at their own speed.
- **Bounce** works by seeking backwards, which costs more CPU than on macOS and can be
  choppy with long-GOP videos.
- **Thermal throttling and performance profiles** (no public thermal state on Windows).
- **Low-power variant files** (`name-low.mp4`), the hidden video compressor, music
  favourites, artwork/metadata, and "show widget when Studio is minimized".

## What has been tested, and what has not

Tested on the one development machine (Windows 11 build 26300, two displays):

- Everything in the Checks section below. For 0.6.1, `cargo test` (17), `logic.mjs` (10), `e2e.mjs` (25) and `ui-flows.mjs` (39) passed
  with the test wallpapers kept on one display, so the two-display sync checks were
  skipped.
- A release build started with no Studio window restores a kept wallpaper and plays it.
- A display pauses while a maximized window covers it.
- Restarting Explorer: the wallpaper surface was rebuilt and playing within about two
  seconds.
- Launch at sign-in writes and removes its registry entry. An actual sign-in was not
  performed.

Implemented but not exercised: the pre-24H2 desktop layout, display connect/disconnect
and resolution changes, lock, display-off, battery saver, sleep/resume, the tray menu,
and real drag-and-drop onto Studio. Resuming after the covering window is restored was
not observed on the desktop. Desktop icons
were hidden on the test machine, so "behind the icons" was verified by capturing the
desktop layer, not by seeing icons on top. The 0.7.0 installer
was run over an installed and running Lumina 0.6.1 with a small library and Launch at
sign-in on: Lumina was closed and removed, the library file was unchanged, and the
sign-in entry pointed to Pyen. This was a silent install, on this machine only. It is not code-signed.

## Design

Studio's look is "The Hang": the window is a gallery wall. Each display hangs on it as
a framed work at its true relative size and arrangement, with its label lettered on
the wall underneath, saying what is on view and whether it is playing. The direction was chosen by the
owner from a set of sketched options produced with [Impeccable](https://impeccable.style)
(installed in `.claude/skills/impeccable`); the design system is recorded in
`DESIGN.md` and the product brief in `PRODUCT.md` at the repository root.

- **The wall leads.** No permanent side panels. The selected display's frame holds the
  live preview; under its label sit Apply to Wallpaper, Adjust, Crop and More.
- **Library** is a tray of edge-to-edge thumbnails along the bottom that expands to a
  full grid. **Adjust** is a sheet from the right, closed until asked for. **Music** is
  a popover in the header. While any of these is open the wall shows only the selected
  display, large, and the others shrink to small buttons.
- **Colour** does jobs: the deep green wall, near-black frames, and the accent as the
  picture light (selection ring and primary action). Text on accent-filled controls,
  and the accent used as text or as a line on light surfaces, reach 4.5:1 for all nine
  accents (checked in `checks/logic.mjs`).
- **Labels state the truth in place:** Staged, On view, or Paused with the reason.
- Dialogs hold keyboard focus and return it; the crop rectangle can be moved and
  resized from the keyboard; no button nests inside another.

To re-run Impeccable's rendered-page detector: start a debug build, then
`.claude/skills/impeccable/scripts/impeccable detect --cdp 9223 --target studio.html --json`.

## Checks

```powershell
cargo test                     # storage, model, policy, platform
node checks/logic.mjs          # crop maths, layout, version compare, accent contrast (10 checks)
```

End-to-end, against a running debug build with a throwaway profile:

```powershell
python checks/make_media.py C:\temp\pyen-media      # needs opencv-python, pillow
$env:LUMINA_DATA_DIR = 'C:\temp\pyen-profile'; cargo run
node checks/e2e.mjs C:\temp\pyen-media              # 31 checks, in another terminal
node checks/ui-flows.mjs                              # 39 checks driven through the UI itself (same running build)
# $env:LUMINA_TEST_DISPLAYS = '2' keeps the test wallpapers on display 2 only
```

Debug builds open a local DevTools port (127.0.0.1:9223) for these checks. Release
builds do not. In a debug build, `LUMINA_STUDIO_POS="x,y"` places the Studio window
(physical pixels). In any build, `LUMINA_TRACE=1` prints commands, surface changes and
system events to stderr.

`node checks/native-video.mjs` (macOS, needs ffmpeg, 26 checks) shows the same clip through
AVPlayer and the web engine, compares the pictures, and tests switching between them.

On macOS the same checks run with `LUMINA_DATA_DIR=<dir> cargo run`. WebKit has no
DevTools port, so debug builds serve a small stand-in (`src/debug_bridge.rs`).

## Security notes

- The UI is bundled and loaded from the app itself. The content security policy allows
  no inline script or style and no remote content; the only network destination is
  `api.github.com` for the update check.
- No shell, file-system or HTTP plugin is exposed to the UI. It can call the commands
  in `src/commands.rs` and nothing else.
- Local files are served to the UI one file at a time, only after you picked or
  dropped them. Paths in commands are checked against that list.
- Launch at sign-in uses the per-user `Run` registry key. No admin rights, no service.
