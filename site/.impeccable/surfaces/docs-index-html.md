---
version: 1
slug: "docs-index-html"
primary_target: "docs/index.html"
related_targets: []
---

# Landing page (docs/index.html)

Mode: Persuade. Audience: desk enthusiasts with one or more monitors, on Mac or Windows. Job: understand what Lumina is in seconds and get it. Actions: Download for Mac; Download for Windows (both direct links to the GitHub release files). Both platforms presented equally (owner's answer). Proof: the page's own live demo wallpapers and working board; a real Studio screenshot if captured. Constraints: static files, no remote requests, demo media drawn in code and labelled as such, no invented claims. The app's own look (The Hang, in the Lumina repo) is not this page's world; the owner chose a separate, more abstract world for marketing.

## Direction contract

THESIS: The page is a station departure board for your screens: one row per display, saying what is showing and whether it is running. It refuses the dark product-shot hero with feature cards.

OWN-WORLD: Dark brushed steel concourse frame; matte black split-flap panels; white condensed capitals in fixed cells with a hinge line; amber for paused or staged rows and for the primary key; dim red for unavailable; small green, amber and grey row lamps. Controls are flat keys set into the steel. Live wallpaper screens are black-bezelled monitors.

STORY: The visitor reads "Live wallpapers on every display", sees three rows with live screens, watches one flip to PAUSED when a window covers it, and understands: one wallpaper per display, stopped when unseen, nothing applied until they say. They download for Mac or Windows and follow the first-launch steps.

FIRST VIEWPORT: Nav plate on steel. One black board: the headline in two rows of large flaps across the full width; under it one line of copy with both actions at the right; then the departures table, each row a live screen tile, display number, title, kind and status in flaps, a lamp and a "cover it" key.

Signature interaction and motion: the flap cascade. Columns never move, only flaps. States restyle a row without breaking the grid. Covering a screen pauses its canvas and flips its row; staging then applying flips STAGED to ON VIEW. Reduced motion collapses a cascade to one update.

FORM: split-flap concourse board, a dealt challenger chosen by the owner over the assigned direction; seed:e33783da7bcd3d7f.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.

## Each release

- The download links, version and file sizes in `docs/index.html` name v0.6.1. Update them when a new version ships.
- Claims to recheck against the release notes: the pause table, "tested on" lines, signing steps.

## Name

- The product is being renamed from Lumina to Pyen (short for Pye Engine, after the owner's PyeGuy name). The site is meant for pyen.app.
- The app, its installers and the GitHub repo are still called Lumina. Until a Pyen release ships, the first-launch steps and the note above the downloads say so. Remove that note, and fix the steps and links, with that release.

## Unresolved

- Hosting is Vercel, serving `docs/` through `vercel.json`. The domain is bought; no Vercel project exists yet.
