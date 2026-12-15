<p align="center">
  <img src="windows/icons/icon.png" width="160" height="160" alt="Pyen Studio">
</p>

<h1 align="center">Pyen Studio</h1>

<p align="center">
  <strong>Live wallpapers for Mac and Windows — every display, your way.</strong>
</p>

<p align="center">
  <a href="https://github.com/Lyfae/pyen/releases/latest"><img src="https://img.shields.io/github/v/release/Lyfae/pyen?color=3b82f6&label=Download" alt="Latest release"></a>
  <img src="https://img.shields.io/badge/macOS-15%2B-1e293b" alt="macOS 15+">
  <img src="https://img.shields.io/badge/Windows-11-1e293b" alt="Windows 11">
  <img src="https://img.shields.io/badge/license-MIT-22c55e" alt="MIT License">
</p>

<p align="center">
  <a href="https://github.com/Lyfae/pyen/releases/latest"><strong>Download for Mac or Windows →</strong></a>
</p>

---

Pyen lives in your menu bar (Mac) or notification area (Windows) and turns each display into its own canvas. Drop in a video, GIF, or photo slideshow, preview it live, then apply when it looks right — with ambient music and battery-smart playback that knows when to pause.

No subscription. No account. Just your wallpapers.

Pyen is short for Pye Engine. Up to version 0.6.1 it was called Lumina. Website: [pyen.app](https://pyen.app)

---

## Install

### Mac

1. Download **[Pyen from Releases](https://github.com/Lyfae/pyen/releases/latest)** (`Pyen-x.y.z.dmg`)
2. Open the DMG and drag **Pyen** into **Applications**
3. Open Pyen — you’ll see it in the menu bar (no Dock icon)

**First launch tip:** if macOS blocks the app, right-click **Pyen** → **Open**, or allow it under **System Settings → Privacy & Security**.

### Windows

1. Download **[Pyen from Releases](https://github.com/Lyfae/pyen/releases/latest)** (`Pyen_x.y.z_x64-setup.exe`) and run it
2. Open **Pyen** from the Start menu. It appears in the notification area; click its icon to open Studio

**First launch tip:** the installer is not code-signed, so Windows SmartScreen may warn you. Click **More info → Run anyway**.

To build it yourself you need Windows 11 and [Rust](https://rustup.rs) 1.87 or later with the MSVC toolchain:

```powershell
git clone https://github.com/Lyfae/pyen.git
cd pyen\windows
cargo build --release
```

Then run `target\release\Pyen.exe`. Details, limits and what has been tested are in the [Windows README](windows/README.md).

---

## Get started

1. Click the Pyen icon in the menu bar (Mac) or notification area (Windows) to open **Pyen Studio**
2. Pick a display
3. Add a video, GIF, or image to your library
4. Click a thumbnail to preview it
5. Adjust crop, brightness, speed, and effects
6. Click **Apply to Wallpaper**. A thumbnail click only stages the preview; nothing reaches the desktop until you Apply.

**Handy extras**

- **Keep on startup** — restore that wallpaper after reboot  
- **Music Widget** — floating mini-player with a scrubbable waveform  

---

## What you can do

**Wallpapers**
- Video, animated GIF, and still images on every monitor
- Independent crop, speed, volume, and effects per display
- Preview first, then apply — nothing goes live until you say so

**Editing**
- Brightness, color, opacity, and crop with a live preview
- Slideshows with fade or cut, plus optional Ken Burns motion

**Music**
- Ambient tracks in the background while you work

**Power-aware**
- Mac: pauses a display that is covered by a zoomed or fullscreen window, and when the Mac is locked, the display sleeps, or Low Power Mode is on. Looping MP4 and MOV wallpapers play in the Mac's own video player to save power
- Windows: pauses a display that is covered by a maximized or fullscreen app, and when the PC is locked, the display is off, or battery saver is on

---

## Mac and Windows

From 0.6.0 both apps are built from one Rust code base in [`windows/`](windows/README.md) (the folder keeps its original name), with the interface drawn by WebView2 on Windows and WebKit on the Mac. Studio is laid out as a gallery wall, with each display hung as a framed work at its true relative size. The earlier Swift Mac app, up to 0.4.3, is still in `Sources/Lumina`.

On Windows, video formats are limited to what WebView2 can decode (H.264 MP4 and VP9 WebM are tested), and the installer is not code-signed yet. What differs from the Swift app is listed in the [Rust app's README](windows/README.md#differences-from-the-swift-macos-app).

---

## What's in this repository

| Folder | What it is |
|---|---|
| [`windows/`](windows/README.md) | The app for Mac and Windows: Rust, with Studio's interface in `windows/ui` |
| [`site/`](site/docs) | The website at [pyen.app](https://pyen.app). Vercel serves `site/docs` (set in `vercel.json`); `site/design/3d` renders the desk in Blender and `site/promo` is the promo video |
| `Sources/Lumina` | The earlier Swift Mac app, up to 0.4.3 |

Some names still say Lumina on purpose: the app identifier `com.lyfae.lumina` names the data folder, so keeping it is what carries everyone's library and settings over.

To preview the site locally, serve `site/docs`, for example with `python -m http.server 4173 --directory site/docs`.

---

## Requirements

- **Mac:** macOS 15 Sequoia or later; Apple Silicon recommended for the current release builds  
- **Windows:** Windows 11 (developed and tested on one Windows 11 machine with two displays; Windows 10 is untested)  

---

## Questions & changes

Want help or an idea considered? Reach out to me ([@Lyfae](https://github.com/Lyfae)).

Prefer to change the code yourself? Fork the repo and open a pull request.

Release notes are on the [Releases](https://github.com/Lyfae/pyen/releases) page and in **Settings → Version & Status** inside the app.

---

## License

[MIT](LICENSE) — free to use and share.
