// Checks the AVPlayer backend (macOS only) against a running debug build.
//
//   LUMINA_DATA_DIR=<empty dir> cargo run
//   node checks/native-video.mjs        (needs ffmpeg)
//
// LUMINA_SHOTS=<dir> saves the compared pictures.
//
// The main idea: the same file is shown by AVPlayer and by the web engine, and the two
// windows must look alike. A hue shift too small to see is what forces the web engine.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { connect, sleep, targets } from './cdp.mjs';

const dir = mkdtempSync(join(tmpdir(), 'lumina-native-'));
const clip = (name, input, ...more) => {
  const file = join(dir, name);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', input, ...more, '-pix_fmt', 'yuv420p', file]);
  return file;
};
const tone = ['-f', 'lavfi', '-i', 'sine=frequency=440:duration=8', '-shortest'];
const still = clip('still.mp4', 'smptehdbars=s=1280x960:r=30:d=8', ...tone, '-c:v', 'h264_videotoolbox', '-b:v', '8M');
const moving = clip('moving.mov', 'testsrc2=s=1920x1080:r=30:d=8', '-c:v', 'hevc_videotoolbox', '-b:v', '8M', '-tag:v', 'hvc1');
const short = clip('short.mp4', 'testsrc2=s=640x360:r=30:d=1', '-c:v', 'h264_videotoolbox', '-b:v', '2M');
/// A GIF; `more` are output options such as ['-loop', '-1'] for one that plays once.
const gif = (name, input, filter = '', ...more) => {
  const file = join(dir, name);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', input, '-vf', `${filter}split[a][b];[a]palettegen[p];[b][p]paletteuse`, ...(more.length ? more : ['-loop', '0']), file]);
  return file;
};
const bars = gif('bars.gif', 'smptehdbars=s=640x480:r=10:d=1');
const odd = gif('odd.gif', 'smptehdbars=s=641x481:r=10:d=1');
const seeThrough = gif('see-through.gif', 'smptehdbars=s=640x480:r=10:d=1', "format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(lt(X,200),0,255)',");
const counting = gif('counting.gif', 'testsrc2=s=480x270:r=10:d=2');
const once = gif('once.gif', 'testsrc2=s=320x180:r=10:d=1', '', '-loop', '-1');
const still1 = gif('one-frame.gif', 'smptehdbars=s=320x240:r=1:d=1');
// Each frame asks for 0 ms, which browsers show for 100: 20 frames must last 2 seconds.
const hurried = join(dir, 'hurried.gif');
{
  const bytes = readFileSync(counting);
  for (let i = 0; i < bytes.length - 8; i++) {
    if (bytes[i] === 0x21 && bytes[i + 1] === 0xf9 && bytes[i + 2] === 4 && bytes[i + 7] === 0) bytes.writeUInt16LE(0, i + 4);
  }
  writeFileSync(hurried, bytes);
}
const gifs = [bars, odd, seeThrough, counting, once, still1, hurried];
const broken = join(dir, 'broken.mp4');
writeFileSync(broken, 'this is not a video');

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { ok ? pass++ : fail++; console.log(ok ? 'PASS' : 'FAIL', name, extra); };

/// Just enough PNG: 8-bit RGB or RGBA, not interlaced.
function decode(png) {
  const data = [];
  let w = 0, h = 0, n = 4;
  for (let at = 8; at < png.length; at += 12 + png.readUInt32BE(at)) {
    const type = png.toString('latin1', at + 4, at + 8);
    const body = png.subarray(at + 8, at + 8 + png.readUInt32BE(at));
    if (type === 'IHDR') { w = body.readUInt32BE(0); h = body.readUInt32BE(4); n = body[9] === 6 ? 4 : 3; }
    if (type === 'IDAT') data.push(body);
  }
  const raw = inflateSync(Buffer.concat(data));
  const stride = w * n;
  const out = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const a = x >= n ? out[y * stride + x - n] : 0;
      const b = y ? out[(y - 1) * stride + x] : 0;
      const c = x >= n && y ? out[(y - 1) * stride + x - n] : 0;
      const p = a + b - c;
      const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
      const guess = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter];
      out[y * stride + x] = raw[y * (stride + 1) + 1 + x] + guess;
    }
  }
  return { at: (u, v) => { const i = Math.floor(v * h) * stride + Math.floor(u * w) * n; return [out[i], out[i + 1], out[i + 2]]; } };
}
/// Share of a grid of points whose colour clearly differs. A point on a blurred edge may
/// match a spot a few pixels to either side.
function difference(one, two, tolerance = 14) {
  const [a, b] = [decode(one), decode(two)];
  let off = 0;
  for (let i = 0; i < 60; i++) for (let j = 0; j < 60; j++) {
    const p = a.at((i + 0.2) / 60, (j + 0.5) / 60);
    const near = [0, -0.003, 0.003].map((shift) => b.at((i + 0.2) / 60 + shift, (j + 0.5) / 60));
    if (!near.some((q) => p.every((v, k) => Math.abs(v - q[k]) <= tolerance))) off++;
  }
  return off / 3600;
}
/// Distance between two positions in an 8-second loop.
const apart = (x, y) => { const d = Math.abs(x - y) % 8; return Math.min(d, 8 - d); };

const s = await connect('studio.html');
const inv = (cmd, args = {}) => s.eval(`window.__TAURI__.core.invoke(${JSON.stringify(cmd)}, ${JSON.stringify(args)})`);
await inv('add_media', { paths: [still, moving, short, broken, ...gifs] });
const before = (await inv('get_state'));
await inv('set_settings', { settings: { ...before.data.settings, pauseWhenCovered: 'never', pauseOnBatterySaver: false,pauseOnBattery: false } });
const monitor = before.monitors[0].id;
const apply = async (file, extra = {}, wait = 1200) => {
  await inv('apply_assignment', { assignment: { monitorIdentifier: monitor, filePath: file, crossfadeDuration: 0.2, ...extra } });
  await sleep(wait);
};
const WEB = { hue: 0.6 };
/// What is on the surface: the live native videos, and what the page itself holds.
const probe = async () => {
  const w = await connect('wallpaper.html');
  return w.eval(`(async () => {
    const native = [];
    for (let id = 1; id <= 80; id++) {
      const status = await window.__TAURI__.core.invoke('native_video', { op: { op: 'status', id } });
      if (status.state !== 'gone') native.push({ id, ...status });
    }
    const video = document.querySelector('video');
    return { native, imgs: document.querySelectorAll('.lr-frame img').length, canvases: document.querySelectorAll('.lr-frame canvas').length, videos: document.querySelectorAll('video').length, webTime: video?.currentTime, layers: document.querySelectorAll('.lr-layer').length };
  })()`);
};
const picture = async () => (await connect('wallpaper.html')).capture();
const health = async () => (await inv('get_state')).status.health[monitor];

// 1. same picture from both engines, for every look AVPlayer handles
const looks = {
  fill: {}, fit: { scaling: 'fit' }, stretch: { scaling: 'stretch' },
  crop: { cropRect: { x: 0.1, y: 0.3, width: 0.4, height: 0.6 } },
  'crop + fit': { scaling: 'fit', cropRect: { x: 0.5, y: 0, width: 0.3, height: 0.5 } },
  darker: { brightness: -0.2 }, lighter: { brightness: 0.2 }, 'half opacity': { opacity: 0.5 },
};
let first = null;
for (const [name, look] of Object.entries(looks)) {
  await apply(still, look);
  const a = await probe();
  const native = await picture();
  await apply(still, { ...look, ...WEB });
  const b = await probe();
  // macOS leaves web video out of a window capture, so ask the page for its picture.
  const web = readFileSync(await (await connect('wallpaper.html')).screenshot(join(dir, 'web.png')));
  // The window blends a white veil in the display's wide colour range, the page's own
  // picture in sRGB, so strong colours come out a little apart.
  const diff = difference(native, web, name === 'lighter' ? 36 : 14);
  if (process.env.LUMINA_SHOTS) { writeFileSync(join(process.env.LUMINA_SHOTS, `${name}-native.png`), native); writeFileSync(join(process.env.LUMINA_SHOTS, `${name}-web.png`), web); }
  first ??= native;
  check(`${name}: both engines draw the same picture`, a.native.length === 1 && a.videos === 0 && b.native.length === 0 && b.videos === 1 && diff < 0.02, `differs at ${(diff * 100).toFixed(1)}% of points`);
}
await apply(still, { scaling: 'fit' });
check('the comparison can tell two looks apart', difference(first, await picture()) > 0.1);

// 2. playing, pausing, speed
await inv('set_user_paused', { paused: true });
await apply(moving, { loopFadeEnabled: true }); await apply(moving); await apply(moving, WEB);
check('switching engines while paused still shows the video', (await probe()).layers === 1);
await inv('set_user_paused', { paused: false });
await apply(moving);
let a = await probe(); await sleep(1000); let b = await probe();
check('plays', Math.abs(b.native[0].time - a.native[0].time) > 0.5, `${a.native[0].time.toFixed(2)} -> ${b.native[0].time.toFixed(2)}`);
await inv('set_user_paused', { paused: true }); await sleep(400);
a = await probe(); await sleep(700); b = await probe();
check('Pause all holds the frame', a.native[0].time === b.native[0].time);
await apply(moving, { playbackSpeed: 2, opacity: 0.8 }, 500); b = await probe();
check('changing a setting while paused does not start it', b.native[0].time === a.native[0].time && b.native[0].id === a.native[0].id);
await inv('set_user_paused', { paused: false }); await sleep(400);
await apply(moving, { playbackSpeed: 0.5 }, 300);
let t0 = Date.now(); a = await probe(); await sleep(1500); b = await probe();
const rate = (b.native[0].time - a.native[0].time) / ((Date.now() - t0) / 1000);
check('speed applies without reloading', Math.abs(rate - 0.5) < 0.12 && a.native[0].id === b.native[0].id, `rate=${rate.toFixed(2)}`);

// 3. switching engines mid-play carries the playhead over
await apply(moving, {}, 3000);
a = await probe(); t0 = Date.now();
await apply(moving, { saturation: 1.5 }, 900); b = await probe();
let expected = a.native[0].time + (Date.now() - t0) / 1000;
check('adding a colour effect keeps the position', b.videos === 1 && !b.native.length && apart(b.webTime, expected) < 0.9, `${b.webTime.toFixed(2)} vs ${expected.toFixed(2)}`);
a = b; t0 = Date.now();
await apply(moving, {}, 900); b = await probe();
expected = a.webTime + (Date.now() - t0) / 1000;
check('removing it keeps the position too', b.native.length === 1 && !b.videos && apart(b.native[0].time, expected) < 0.9, `${b.native[0]?.time.toFixed(2)} vs ${expected.toFixed(2)}`);
for (const [name, look] of Object.entries({ bounce: { loopMode: 'bounce' }, 'play once': { loopMode: 'once' }, 'loop fade': { loopFadeEnabled: true }, 'frozen frame': { useStaticVideoFrame: true, videoFrameTime: 0.5 } })) {
  await apply(moving, look, 800); b = await probe();
  check(`${name} uses the web engine`, b.videos === 1 && b.native.length === 0);
}

// 4. looping, and swapping media
await apply(short);
let lowest = 9, highest = 0, wraps = 0, last = 0;
for (let i = 0; i < 40; i++) { const t = (await probe()).native[0].time; if (t < last) wraps++; last = t; lowest = Math.min(lowest, t); highest = Math.max(highest, t); await sleep(60); }
check('loops again and again', wraps >= 2 && highest <= 1.05, `wraps=${wraps} range=${lowest.toFixed(2)}..${highest.toFixed(2)}`);
for (let i = 0; i < 6; i++) await apply([moving, still, short][i % 3], i % 2 ? WEB : {}, 60);
await sleep(2500); b = await probe();
check('rapid changes leave exactly one video', b.native.length + b.videos === 1 && b.layers === 1, JSON.stringify({ native: b.native.length, web: b.videos }));
await apply(short, {}, 1500);
check('a working video reports no problem', !(await health()));

// 5. GIFs play from a video copy, and look and move as they do in the page
/// Waits until a GIF has moved to AVPlayer and its <img> is gone.
const moved = async (limit = 8000) => {
  const since = Date.now();
  for (;;) {
    const now = await probe();
    if ((now.native.length === 1 && !now.imgs) || Date.now() - since > limit) return now;
    await sleep(100);
  }
};
await apply(bars, {}, 150); b = await probe();
check('a new GIF shows at once, before its copy exists', b.imgs === 1 && b.layers >= 1, JSON.stringify(b));
for (const [name, file, look] of [['plain', bars, {}], ['fit', bars, { scaling: 'fit' }], ['crop', bars, looks.crop], ['darker', bars, looks.darker], ['half opacity', bars, { opacity: 0.5 }], ['odd size', odd, {}], ['see-through', seeThrough, { scaling: 'fit' }]]) {
  await apply(file, look, 600); a = await moved(); await sleep(400);
  const native = await picture();
  await apply(file, { ...look, ...WEB }); b = await probe();
  const web = readFileSync(await (await connect('wallpaper.html')).screenshot(join(dir, 'web.png')));
  const diff = difference(native, web);
  if (process.env.LUMINA_SHOTS) { writeFileSync(join(process.env.LUMINA_SHOTS, `gif-${name}-native.png`), native); writeFileSync(join(process.env.LUMINA_SHOTS, `gif-${name}-web.png`), web); }
  check(`GIF, ${name}: both engines draw the same picture`, a.native.length === 1 && !a.imgs && !a.videos && b.imgs === 1 && !b.native.length && diff < 0.03, `differs at ${(diff * 100).toFixed(1)}% of points`);
}
for (const file of [counting, hurried]) {
  await apply(file, { playbackSpeed: 3 }, 600); a = await moved();
  const length = a.native[0]?.duration;
  a = await probe(); t0 = Date.now(); await sleep(1500); b = await probe();
  const speed = ((b.native[0].time - a.native[0].time + length) % length) / ((Date.now() - t0) / 1000);
  check(`${file === hurried ? 'a GIF without delays' : 'a GIF'} keeps its own speed`, Math.abs(length - 10) < 0.02 && Math.abs(speed - 1) < 0.15, `length=${length} speed=${speed.toFixed(2)}`);
}
await inv('set_user_paused', { paused: true }); await sleep(400);
a = await probe(); await sleep(700); b = await probe();
check('a paused GIF holds its frame', a.native.length === 1 && a.native[0].time === b.native[0].time);
await inv('set_user_paused', { paused: false }); await sleep(600); b = await probe();
check('and carries on from there', b.native[0].time > a.native[0].time && b.native[0].time - a.native[0].time < 1.5);
for (const [name, file] of [['plays once', once], ['has one frame', still1]]) {
  await apply(file, {}, 2500); b = await probe();
  check(`a GIF that ${name} stays with the web engine`, b.imgs === 1 && !b.native.length && !(await health()), JSON.stringify(b));
}

// 6. failure, and cleaning up
await apply(broken, {}, 2500); b = await probe();
check('a broken file is reported and leaves nothing behind', !!(await health()) && b.native.length === 0, await health());
await apply(short); b = await probe();
check('the next good video recovers', b.native.length === 1 && !(await health()));
await inv('clear_monitor', { monitorId: monitor }).catch(() => inv('clear_monitor', { monitor }));
await sleep(800);
check('clearing removes the surface', !(await targets()).some((t) => t.url === 'wallpaper.html'));

await inv('set_settings', { settings: before.data.settings });
for (const path of [still, moving, short, broken, ...gifs]) await inv('remove_media', { path });
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
