---
version: 1
slug: "docs-index-html"
primary_target: "docs/index.html"
related_targets: []
---

# Landing page (docs/index.html)

Mode: Persuade. Audience: desk enthusiasts with one or more monitors, on Mac or Windows. Job: understand what Lumina is in seconds and get it. Actions: Download for Mac; Download for Windows (both direct links to the GitHub release files). Both platforms presented equally (owner's answer). Proof: the page's own live demo wallpapers and working board; a real Studio screenshot if captured. Constraints: static files, no remote requests, demo media drawn in code and labelled as such, no invented claims. The app's own look (The Hang, in the Lumina repo) is not this page's world; the owner chose a separate, more abstract world for marketing.

## Direction contract

Revised December 2026 at the owner's request: the all-board page read as clever but not enticing, and did not feel like a professional launch. The owner chose "Your desk, at night" from three directions.

THESIS: Show the desire first. A cinematic, rendered night desk (walnut, aluminium, felt, four monitors in a tight arc, three landscape and one portrait, each playing its own wallpaper) fills the first screen; the visitor sees their own desk, better. Pinned by the owner in December 2026: the split-flap boards are gone as page structure. The flap survives in two places only, Pyen's mark (its top leaf falls into place on arrival) and the live CPU, memory and GPU readings, where numbers flipping carry real information.

WORLD: A dark room lit by its screens and one lamp. Ground ink #08090c; text paper #f1ede6, secondary mist #aeb0b8; lamp #f2b56b for the primary action, focus and selection; aurora #7fdccf for "playing", lamp for "paused". Materials carry the page: every demo screen stands on the rendered walnut desk edge (`media/desk-edge.webp`) on a brushed-aluminium stand, panels are cut from the rendered felt (`media/felt.webp`), and the downloads sit on the lamp-lit walnut top (`media/walnut-top.webp`). Barlow Condensed 700 in sentence case for display, Barlow for text, pill keys. No all-caps labels, no eyebrows, no coloured glows.

FIRST VIEWPORT: The rendered film, full bleed, with the headline, one line of copy, both downloads and a pause control in its dark lower band. A still poster paints first; the film fades in after load, not under reduced motion, and pauses off screen.

STORY: Desire (hero film) -> every screen its own (rain close-up, then four screens in an arc on the desk) -> nothing changes until you apply -> try the pause yourself (the desktop demo) -> what it costs (measured tiles) -> Studio (Studio close-up, then the tuner) -> Put Pyen on your desk (downloads and first-launch steps, on walnut).

ASSETS: `design/3d/desk.py` builds and renders the scene in Blender 5 (hero loop, studio and rain stills); `design/3d/textures.py` renders the walnut and felt surfaces from the same materials (`design/3d/materials.py`); `design/3d/encode.sh` makes `docs/media`. The screens play the promo project's demo clips and a real Studio screenshot, so nothing shown is invented. The page says the desk is rendered.

## Each release

- The download links, version and file sizes in `docs/index.html` name v0.7.0. Update them when a new version ships.
- Claims to recheck against the release notes: the pause table, "tested on" lines, signing steps.

## Name

- The product was renamed from Lumina to Pyen (short for Pye Engine, after the owner's PyeGuy name) in 0.7.0. The site is at pyen.app; the GitHub repo is still Lyfae/Lumina.

## Unresolved

- Hosting is Vercel, serving `docs/` through `vercel.json`. The site is live at https://pyen.app; pushing `master` deploys it.

## Real app footage (Dec 14)
- `docs/media/studio-apply.*` and `studio-adjust.*`: recorded from the real Pyen Studio (Windows debug build, throwaway profile, pausing behind windows turned off so no other program's name shows). Frames come from Studio's own WebView, never the screen; the pointer is drawn in and the caption says so.
- `design/3d/studio-live.png`: a 16:9 capture of the real Studio, used on the left monitor of the Studio close-up.
- Shown as `.app-clip` windows under the apply demo and in Studio; same playback rules as the hero film (poster first, plays only on screen, own pause, still under reduced motion).

