// Demo wallpapers for the landing page. Every one is drawn here, in code, for this
// page; none is a real user's wallpaper. Each `draw(ctx, w, h, t)` paints one frame
// at time `t` (seconds) and is cheap enough to run in several frames at once.

const TAU = Math.PI * 2;

// Deterministic pseudo-random number from an integer, so "random" placement is
// the same on every frame and every visit.
function rnd(i) {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function vertical(ctx, h, stops, y0 = 0) {
  const g = ctx.createLinearGradient(0, y0, 0, h);
  for (const [at, colour] of stops) g.addColorStop(at, colour);
  return g;
}

function glow(ctx, x, y, r, inner, outer) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, inner);
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

function dusk(ctx, w, h, t) {
  const horizon = h * 0.6;
  ctx.fillStyle = vertical(ctx, horizon, [
    [0, '#1a1642'],
    [0.45, '#6a2c6c'],
    [0.8, '#ee6c3c'],
    [1, '#f9c45c'],
  ]);
  ctx.fillRect(0, 0, w, horizon);

  // Long clouds, drifting.
  for (let i = 0; i < 6; i++) {
    const y = horizon * (0.18 + rnd(i) * 0.55);
    const len = w * (0.25 + rnd(i + 9) * 0.35);
    const x = ((rnd(i + 3) * w + t * (4 + rnd(i + 5) * 6)) % (w + len)) - len;
    ctx.fillStyle = `rgba(255, ${150 + i * 12}, ${120 + i * 8}, ${0.1 + rnd(i + 2) * 0.12})`;
    ctx.beginPath();
    ctx.ellipse(x + len / 2, y, len / 2, h * 0.012 + rnd(i + 7) * h * 0.012, 0, 0, TAU);
    ctx.fill();
  }

  const sx = w * 0.64;
  const sy = horizon - h * 0.045;
  glow(ctx, sx, sy, h * 0.42, 'rgba(255, 222, 150, 0.55)', 'rgba(255, 190, 110, 0)');
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, w, horizon);
  ctx.clip();
  ctx.fillStyle = '#fff1c4';
  ctx.beginPath();
  ctx.arc(sx, sy, h * 0.085, 0, TAU);
  ctx.fill();
  ctx.restore();

  // Far shore.
  ctx.fillStyle = '#3b1f4d';
  ctx.beginPath();
  ctx.moveTo(0, horizon);
  for (let x = 0; x <= w; x += w / 48) {
    const u = x / w;
    ctx.lineTo(x, horizon - h * (0.018 + 0.03 * Math.abs(Math.sin(u * 5.1 + 1)) * (1 - u) + 0.012 * Math.sin(u * 19)));
  }
  ctx.lineTo(w, horizon);
  ctx.fill();

  ctx.fillStyle = vertical(ctx, h, [[0, '#4a2356'], [0.35, '#231a44'], [1, '#0d1030']], horizon);
  ctx.fillRect(0, horizon, w, h - horizon);

  // The sun's path on the water: short bright strokes that shimmer.
  for (let i = 0; i < 46; i++) {
    const u = i / 46;
    const y = horizon + (h - horizon) * (u * u * 0.96 + 0.015);
    const spread = w * (0.03 + u * 0.2);
    const wobble = Math.sin(t * (0.9 + rnd(i) * 1.4) + i * 1.7);
    const len = spread * (0.35 + 0.65 * Math.abs(wobble));
    const x = sx + wobble * spread * 0.18 - len / 2;
    ctx.fillStyle = `rgba(255, ${205 - u * 60}, ${130 - u * 30}, ${0.75 - u * 0.5})`;
    ctx.fillRect(x, y, len, Math.max(1, h * (0.003 + u * 0.007)));
  }
}

function tide(ctx, w, h, t) {
  ctx.fillStyle = '#06323d';
  ctx.fillRect(0, 0, w, h);
  const colours = [
    [38, 196, 190], [242, 86, 150], [255, 214, 170], [20, 120, 150],
    [250, 130, 110], [70, 220, 180], [200, 70, 140],
  ];
  const size = Math.max(w, h);
  ctx.globalCompositeOperation = 'lighter';
  colours.forEach(([r, g, b], i) => {
    const x = w * (0.5 + 0.42 * Math.sin(t * (0.07 + i * 0.013) + i * 2.1));
    const y = h * (0.5 + 0.42 * Math.cos(t * (0.09 + i * 0.011) + i * 1.3));
    const rad = size * (0.26 + 0.1 * Math.sin(t * 0.2 + i));
    glow(ctx, x, y, rad, `rgba(${r}, ${g}, ${b}, 0.6)`, `rgba(${r}, ${g}, ${b}, 0)`);
  });
  // Light through the surface: thin bright arcs.
  ctx.lineWidth = Math.max(1, size * 0.003);
  for (let i = 0; i < 9; i++) {
    const x = w * rnd(i + 20) + Math.sin(t * 0.3 + i) * w * 0.04;
    const y = h * rnd(i + 40) + Math.cos(t * 0.25 + i * 2) * h * 0.04;
    const r = size * (0.06 + rnd(i + 60) * 0.12);
    const a = t * 0.15 + i;
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.05 + 0.05 * Math.sin(t * 0.8 + i * 3)})`;
    ctx.beginPath();
    ctx.arc(x, y, r, a, a + 1.6);
    ctx.stroke();
  }
  ctx.globalCompositeOperation = 'source-over';
}

function dunes(ctx, w, h, t) {
  ctx.fillStyle = vertical(ctx, h, [[0, '#f6d77a'], [0.4, '#f29c4a'], [1, '#c2412f']]);
  ctx.fillRect(0, 0, w, h);
  glow(ctx, w * 0.25, h * 0.22, h * 0.5, 'rgba(255, 246, 214, 0.75)', 'rgba(255, 240, 190, 0)');
  const ridges = [
    ['#e9853f', 0.42], ['#d9652f', 0.52], ['#b9432c', 0.62], ['#8a2c2b', 0.72], ['#5a1d2a', 0.82], ['#2c1022', 0.92],
  ];
  ridges.forEach(([colour, base], k) => {
    const drift = t * (0.015 + k * 0.012);
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w + 1; x += w / 72) {
      const u = x / w + drift;
      const y = base + 0.05 * Math.sin(u * 3.1 + k * 1.9) + 0.025 * Math.sin(u * 7.3 + k) + 0.008 * Math.sin(u * 23 + k * 4);
      ctx.lineTo(x, h * y);
    }
    ctx.lineTo(w, h);
    ctx.fill();
  });
}

function rain(ctx, w, h, t) {
  ctx.fillStyle = vertical(ctx, h, [[0, '#0a1130'], [0.7, '#1b1c4a'], [1, '#2a1a44']]);
  ctx.fillRect(0, 0, w, h);
  const size = Math.max(w, h);
  ctx.globalCompositeOperation = 'lighter';
  const lamps = [[255, 170, 80], [90, 160, 255], [255, 90, 140], [120, 230, 200], [255, 220, 130]];
  for (let i = 0; i < 26; i++) {
    const [r, g, b] = lamps[i % lamps.length];
    const x = w * rnd(i + 100);
    const y = h * (0.35 + rnd(i + 200) * 0.6);
    const rad = size * (0.02 + rnd(i + 300) * 0.055);
    const a = 0.18 + 0.12 * Math.sin(t * (0.4 + rnd(i) * 0.8) + i);
    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${a})`;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, TAU);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = 'rgba(200, 215, 255, 0.34)';
  ctx.lineWidth = Math.max(1, size * 0.0016);
  ctx.beginPath();
  for (let i = 0; i < 90; i++) {
    const speed = 0.55 + rnd(i + 400) * 0.6;
    const len = h * (0.04 + rnd(i + 500) * 0.07);
    const y = ((rnd(i + 600) + t * speed) % 1.15) * h - len;
    const x = w * rnd(i + 700) - (y / h) * w * 0.05;
    ctx.moveTo(x, y);
    ctx.lineTo(x - len * 0.12, y + len);
  }
  ctx.stroke();
}

function aurora(ctx, w, h, t) {
  ctx.fillStyle = vertical(ctx, h, [[0, '#040b1c'], [0.75, '#0a2030'], [1, '#0e2a2c']]);
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 70; i++) {
    const a = 0.25 + 0.5 * Math.abs(Math.sin(t * (0.3 + rnd(i) * 0.9) + i));
    ctx.fillStyle = `rgba(235, 240, 255, ${a})`;
    const s = Math.max(1, h * 0.0035 * (0.5 + rnd(i + 5)));
    ctx.fillRect(w * rnd(i + 800), h * 0.7 * rnd(i + 900), s, s);
  }
  ctx.globalCompositeOperation = 'lighter';
  const curtains = [
    ['rgba(70, 240, 150, 0.55)', 0.2, 0.9],
    ['rgba(150, 100, 255, 0.4)', 0.12, 1.4],
    ['rgba(60, 200, 230, 0.4)', 0.28, 0.6],
  ];
  curtains.forEach(([colour, top, speed], k) => {
    const g = ctx.createLinearGradient(0, h * top, 0, h * 0.82);
    g.addColorStop(0, 'rgba(0, 0, 0, 0)');
    g.addColorStop(0.35, colour);
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.85);
    for (let x = 0; x <= w + 1; x += w / 60) {
      const u = x / w;
      const y = top + 0.1 * Math.sin(u * 4 + t * 0.12 * speed + k * 2) + 0.05 * Math.sin(u * 11 - t * 0.2 * speed + k);
      ctx.lineTo(x, h * y);
    }
    ctx.lineTo(w, h * 0.85);
    ctx.fill();
  });
  ctx.globalCompositeOperation = 'source-over';
  // Treeline.
  ctx.fillStyle = '#03090d';
  ctx.beginPath();
  ctx.moveTo(0, h);
  for (let i = 0; i <= 90; i++) {
    const x = (i / 90) * w;
    const peak = i % 2 ? 0.035 + rnd(i + 30) * 0.06 : 0;
    ctx.lineTo(x, h * (0.9 - peak + 0.02 * Math.sin(i * 0.21)));
  }
  ctx.lineTo(w, h);
  ctx.fill();
}

// A slideshow of three stills with a slow zoom, fading from one to the next.
// The stills are its own, so it never looks like one of the other wallpapers.
function ridge(ctx, w, h, base, height, seed, points) {
  ctx.beginPath();
  ctx.moveTo(0, h);
  for (let i = 0; i <= points; i++) ctx.lineTo((i / points) * w, h * (base - height * (i % 2 ? 0.55 + rnd(seed + i) * 0.45 : rnd(seed + i) * 0.35)));
  ctx.lineTo(w, h);
  ctx.fill();
}

function peaks(ctx, w, h) {
  ctx.fillStyle = vertical(ctx, h, [[0, '#8fb9d8'], [0.5, '#d9e3e6'], [0.75, '#f6d9cc']]);
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#b3c4d6';
  ridge(ctx, w, h, 0.72, 0.42, 4, 9);
  ctx.fillStyle = vertical(ctx, h, [[0.3, '#ffffff'], [0.62, '#7d97b3'], [1, '#48627f']], h * 0.2);
  ridge(ctx, w, h, 0.85, 0.5, 23, 7);
  ctx.fillStyle = '#23384f';
  ridge(ctx, w, h, 0.98, 0.2, 51, 34);
}

function forest(ctx, w, h) {
  ctx.fillStyle = vertical(ctx, h, [[0, '#e9efcf'], [0.6, '#a9c69a'], [1, '#5c8a66']]);
  ctx.fillRect(0, 0, w, h);
  glow(ctx, w * 0.3, h * 0.25, h * 0.6, 'rgba(255, 252, 220, 0.9)', 'rgba(255, 252, 220, 0)');
  ['#94b78f', '#5f9070', '#2f6650', '#12382e'].forEach((colour, i) => {
    ctx.fillStyle = colour;
    ridge(ctx, w, h, 0.66 + i * 0.12, 0.2 + i * 0.05, 70 + i * 40, 44 - i * 8);
  });
}

function city(ctx, w, h) {
  ctx.fillStyle = vertical(ctx, h, [[0, '#2a1238'], [0.6, '#8a2f5d'], [1, '#f08a6a']]);
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#ffe9cf';
  ctx.beginPath();
  ctx.arc(w * 0.76, h * 0.26, h * 0.1, 0, TAU);
  ctx.fill();
  for (let row = 0; row < 2; row++) {
    for (let i = 0; i < 16; i++) {
      const tall = h * (row ? 0.18 + rnd(i + 200) * 0.3 : 0.35 + rnd(i + 160) * 0.35);
      const x = (i / 16) * w;
      ctx.fillStyle = row ? '#150b22' : '#4d2150';
      ctx.fillRect(x, h - tall, w / 16 + 1, tall);
      if (!row) continue;
      ctx.fillStyle = '#ffc45e';
      for (let n = 0; n < 18; n++) {
        if (rnd(i * 31 + n) < 0.5) continue;
        const y = h - tall + h * 0.025 + Math.floor(n / 3) * h * 0.06;
        if (y < h) ctx.fillRect(x + w * (0.01 + (n % 3) * 0.017), y, w * 0.009, h * 0.028);
      }
    }
  }
}

const SLIDES = [peaks, forest, city];
const SLIDE_SECONDS = 5;
const FADE_SECONDS = 1.2;

function slide(ctx, w, h, index, age, alpha) {
  const zoom = 1.04 + 0.05 * (age / (SLIDE_SECONDS + FADE_SECONDS));
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(w / 2, h / 2);
  ctx.scale(zoom, zoom);
  ctx.translate(-w / 2, -h / 2);
  SLIDES[index % SLIDES.length](ctx, w, h);
  ctx.restore();
}

function slideshow(ctx, w, h, t) {
  const index = Math.floor(t / SLIDE_SECONDS);
  const age = t - index * SLIDE_SECONDS;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  slide(ctx, w, h, index, age, 1);
  const left = SLIDE_SECONDS - age;
  if (left < FADE_SECONDS) slide(ctx, w, h, index + 1, -left, 1 - left / FADE_SECONDS);
}

export const WORKS = [
  { id: 'dusk', title: 'Dusk over water', kind: 'Video', draw: dusk },
  { id: 'tide', title: 'Tide pool', kind: 'Video', draw: tide },
  { id: 'dunes', title: 'Dune field', kind: 'GIF', draw: dunes },
  { id: 'rain', title: 'Night rain', kind: 'Video', draw: rain },
  { id: 'aurora', title: 'Northern lights', kind: 'Video', draw: aurora },
  { id: 'slides', title: 'Three stills', kind: 'Slideshow', draw: slideshow },
];

export const workById = (id) => WORKS.find((work) => work.id === id);

// ---- Players ------------------------------------------------------------------
// One shared clock drives every canvas. A canvas is only painted while it is on
// screen, the tab is visible and nothing has paused it, which is the product's own
// rule: a wallpaper nobody can see should cost nothing.

const players = new Set();
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
const FADE = 350; // ms
let ticking = false;
let last = 0;

function frame(now) {
  ticking = false;
  if (document.hidden) return;
  if (now - last >= 30) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    for (const p of players) {
      // A canvas that has never been painted gets its first frame even off screen.
      const playing = p.visible && !p.paused && !reduced.matches;
      if (playing) p.time += dt * p.rate;
      if (p.dirty || playing) p.paint();
    }
  }
  schedule();
}

function schedule() {
  if (ticking) return;
  for (const p of players) {
    if (p.dirty || (p.visible && !p.paused && !reduced.matches)) {
      ticking = true;
      requestAnimationFrame(frame);
      return;
    }
  }
}

document.addEventListener('visibilitychange', schedule);
reduced.addEventListener('change', schedule);

const seen = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    const p = entry.target.player;
    if (p) {
      p.visible = entry.isIntersecting;
      if (p.visible) p.dirty = true;
    }
  }
  schedule();
});

const sized = new ResizeObserver((entries) => {
  for (const entry of entries) {
    const p = entry.target.player;
    if (p) p.resize();
  }
  schedule();
});

/// Plays `work` in `canvas`. `maxPixels` caps the backing store so a full-window
/// canvas on a 4K screen does not cost 8 million pixels a frame.
export function play(canvas, work, { maxPixels = 900_000, time = 20 } = {}) {
  const ctx = canvas.getContext('2d');
  const p = {
    canvas,
    work,
    time,
    rate: 1,
    paused: false,
    visible: false,
    dirty: true,
    frames: 0, // drawn while playing
    resize() {
      const box = canvas.getBoundingClientRect();
      if (!box.width || !box.height) return;
      let scale = Math.min(window.devicePixelRatio || 1, 2);
      const pixels = box.width * box.height * scale * scale;
      if (pixels > maxPixels) scale *= Math.sqrt(maxPixels / pixels);
      const w = Math.max(2, Math.round(box.width * scale));
      const h = Math.max(2, Math.round(box.height * scale));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      p.dirty = true;
    },
    paint() {
      p.dirty = false;
      if (!p.paused) p.frames += 1;
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      p.work.draw(ctx, canvas.width, canvas.height, p.time);
      // A change of wallpaper dissolves from the last frame of the old one.
      if (p.fade) {
        const k = (performance.now() - p.fade.at) / FADE;
        if (k >= 1) p.fade = null;
        else {
          ctx.globalAlpha = 1 - k * k * (3 - 2 * k);
          ctx.drawImage(p.fade.from, 0, 0, canvas.width, canvas.height);
          ctx.globalAlpha = 1;
          p.dirty = true;
        }
      }
    },
    set(next) {
      if (next === p.work) return;
      if (!reduced.matches && canvas.width > 2) {
        const from = p.fade?.from || document.createElement('canvas');
        from.width = canvas.width;
        from.height = canvas.height;
        from.getContext('2d').drawImage(canvas, 0, 0);
        p.fade = { from, at: performance.now() };
      }
      p.work = next;
      p.dirty = true;
      schedule();
    },
    pause(on) {
      p.paused = on;
      p.dirty = true;
      schedule();
    },
    stop() {
      players.delete(p);
      seen.unobserve(canvas);
      sized.unobserve(canvas);
    },
  };
  canvas.player = p;
  players.add(p);
  p.resize();
  seen.observe(canvas);
  sized.observe(canvas);
  return p;
}
