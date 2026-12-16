import { flapRow, playful } from './flap.js?v=16';
import { WORKS, workById, play } from './works.js?v=16';

const narrow = window.matchMedia('(max-width: 700px)');
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
// `?still` holds the page in its settled state, for screenshots.
const still = new URLSearchParams(location.search).has('still');
// A still page (for screenshots) shows every section as it finally looks.
if (still) document.documentElement.dataset.still = '';
const announce = document.getElementById('announce');
const say = (message) => {
  announce.textContent = message;
};

const agent = navigator.userAgent;
const here = /Windows NT/.test(agent) ? 'windows' : /Macintosh/.test(agent) && navigator.maxTouchPoints < 2 ? 'mac' : '';

// ---- Flap rows ------------------------------------------------------------------

const rows = new Map();

function upgrade(el) {
  const row = flapRow(el, Number(el.dataset.flap));
  if (el.dataset.tone) row.tone(el.dataset.tone);
  rows.set(el, row);
  return row;
}

for (const el of document.querySelectorAll('[data-flap]')) upgrade(el);
const rowOf = (el) => rows.get(el);
if (!still) playful(document);

// ---- Hero: the night desk -----------------------------------------------------------

// The film starts once the page has painted its still, and never under reduced motion.
// A phone gets the smaller cut. Pausing is the visitor's to choose and is kept.
const film = document.querySelector('.hero-film');
const filmKey = document.querySelector('.film-toggle');
const wantsFilm = () => !reduced.matches && !still && sessionStorage.getItem('pyen.film') !== 'off';
function showFilm(on) {
  filmKey.setAttribute('aria-pressed', String(!on));
  filmKey.textContent = on ? 'Pause the film' : 'Play the film';
  if (!on) return void film.pause();
  if (!film.src) film.src = narrow.matches ? film.dataset.srcNarrow : film.dataset.srcWide;
  film.play().then(() => film.classList.add('playing')).catch(() => {});
}
filmKey.addEventListener('click', () => {
  const on = filmKey.getAttribute('aria-pressed') === 'true';
  sessionStorage.setItem('pyen.film', on ? 'on' : 'off');
  showFilm(on);
});
if (wantsFilm()) addEventListener('load', () => showFilm(true), { once: true });
else showFilm(false);
// Off screen, the film stops drawing too.
new IntersectionObserver(([entry]) => {
  if (filmKey.getAttribute('aria-pressed') === 'true' || !film.src) return;
  if (entry.isIntersecting) film.play().catch(() => {});
  else film.pause();
}).observe(film);

// The recordings of the real Studio load as they come near, play while on screen, and
// follow the same choice as the film. Each has its own pause.
for (const fig of document.querySelectorAll('.app-clip')) {
  const video = fig.querySelector('video');
  const key = fig.querySelector('.clip-toggle');
  let near = false;
  const show = (on) => {
    key.setAttribute('aria-pressed', String(!on));
    key.textContent = on ? 'Pause the recording' : 'Play the recording';
    if (!on) return void video.pause();
    if (!near) return;
    if (!video.src) video.src = video.dataset.src;
    video.play().catch(() => {});
  };
  key.addEventListener('click', () => show(key.getAttribute('aria-pressed') === 'true'));
  show(!reduced.matches && !still);
  new IntersectionObserver(([entry]) => {
    near = entry.isIntersecting;
    if (key.getAttribute('aria-pressed') === 'true') return;
    if (near) show(true);
    else video.pause();
  }, { rootMargin: '120px 0px' }).observe(video);
}

// Past the hero, the header stays in reach on a strip of its own.
const header = document.querySelector('.plate.top');
new IntersectionObserver(([entry]) => header.classList.toggle('stuck', !entry.isIntersecting), { rootMargin: '-72px 0px 0px' }).observe(document.querySelector('.hero-copy'));

// ---- The menu -----------------------------------------------------------------------

// The section being read is lit in the menu, and a line slides along to it.
const nav = document.getElementById('sections');
const navLine = nav.querySelector('.nav-line');
const places = [...document.querySelectorAll('main > section[id]')].map((section) => ({
  start: section.firstElementChild,
  link: header.querySelector(`:scope > .key[href="#${section.id}"], nav a[href="#${section.id}"]`),
  top: section.id === 'top',
}));
let litLink = null;

function placeLine() {
  const lit = litLink && nav.contains(litLink);
  navLine.classList.toggle('on', Boolean(lit));
  if (lit) {
    navLine.style.setProperty('--x', `${litLink.offsetLeft}px`);
    navLine.style.setProperty('--w', litLink.offsetWidth);
  }
}
function readPlace() {
  const line = innerHeight * 0.45;
  let now = null;
  for (const place of places) {
    if (place.start.getBoundingClientRect().top > line) break;
    // A section with no link of its own belongs to the one before it.
    if (place.link || place.top) now = place.link;
  }
  if (scrollY > 0 && scrollY + innerHeight >= document.documentElement.scrollHeight - 2) now = places.at(-1).link;
  if (now === litLink) return;
  litLink?.removeAttribute('aria-current');
  litLink = now;
  litLink?.setAttribute('aria-current', 'true');
  placeLine();
}
let placeQueued = false;
function queuePlace() {
  if (placeQueued) return;
  placeQueued = true;
  requestAnimationFrame(() => { placeQueued = false; readPlace(); });
}
addEventListener('scroll', queuePlace, { passive: true });
addEventListener('resize', queuePlace);
new ResizeObserver(placeLine).observe(nav);
readPlace();

// On phones and in narrow windows the same list opens from a button, as a stack of small
// displays: each section has a wallpaper of its own. They are made the first time the menu
// opens, and play only while it is open.
const menuKey = header.querySelector('.menu-key');
header.classList.add('has-menu');
let menuScreens = null;
function setMenu(open) {
  if (open === header.classList.contains('open')) return;
  if (open) {
    menuScreens ??= [...nav.querySelectorAll('[data-work]')].map((link, index) => {
      const canvas = document.createElement('canvas');
      canvas.setAttribute('aria-hidden', 'true');
      link.prepend(canvas);
      link.style.setProperty('--order', index);
      return play(canvas, workById(link.dataset.work), { maxPixels: 90_000, time: 14 + index * 9 });
    });
  }
  for (const screen of menuScreens ?? []) screen.pause(!open);
  header.classList.toggle('open', open);
  menuKey.setAttribute('aria-expanded', String(open));
}
menuKey.addEventListener('click', () => setMenu(!header.classList.contains('open')));
header.addEventListener('click', (event) => { if (event.target.closest('a')) setMenu(false); });
document.addEventListener('pointerdown', (event) => { if (!header.contains(event.target)) setMenu(false); });
header.addEventListener('focusout', (event) => { if (event.relatedTarget && !header.contains(event.relatedTarget)) setMenu(false); });
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || !header.classList.contains('open')) return;
  setMenu(false);
  menuKey.focus();
});
window.matchMedia('(max-width: 1000px)').addEventListener('change', () => setMenu(false));

// ---- The mark: Pyen's split-flap P --------------------------------------------------

// The top half of the P falls into place once, as the page arrives, and again when the
// pointer comes back to it after a rest.
const flapTop = document.querySelector('.mark-flap');
let flapRest = 0;
function fall() {
  if (reduced.matches || still || performance.now() < flapRest) return;
  flapRest = performance.now() + 1600;
  flapTop.animate(
    [{ transform: 'rotateX(-100deg)', filter: 'brightness(0.4)' }, { transform: 'rotateX(14deg)', offset: 0.72 }, { transform: 'rotateX(0)' }],
    { duration: 720, easing: 'cubic-bezier(0.3, 0, 0.4, 1)', fill: 'backwards', delay: 120 },
  );
}
document.fonts.ready.then(fall);
document.querySelector('.brand').addEventListener('pointerenter', fall);

// The readings cascade into place the first time they are seen. Until then they hold
// their real text, so nothing is ever blank if the cascade does not run.
function arrive(list, delay = 0) {
  if (reduced.matches || still) return;
  for (const { row } of list) row.scramble();
  setTimeout(() => {
    for (const { row, line } of list) row.set(line);
  }, delay);
}

const arrivals = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      arrivals.unobserve(entry.target);
      const list = [...entry.target.querySelectorAll('[data-flap]')]
        .map((el) => ({ row: rowOf(el), line: rowOf(el)?.text }))
        .filter((item) => item.row);
      arrive(list, 120);
    }
  },
  { threshold: 0.35 },
);
for (const panel of document.querySelectorAll('.meter')) arrivals.observe(panel);

// ---- Pauses: a desktop you can cover -------------------------------------------------

// One display at a time is on the big screen. Each keeps its own window: none, open or
// full. As in the app, only a window that fills the screen pauses a wallpaper.
const desk = document.getElementById('desk');
const win = desk.querySelector('.win');
const openKey = desk.querySelector('[data-do="open"]');
const sizeKey = win.querySelector('.key');
const calm = () => reduced.matches || still;
const SIZE_MS = 380; // matches .win in the stylesheet

const departures = [...document.querySelectorAll('.dep')].map((el, index) => {
  const work = workById(el.dataset.work);
  const player = play(el.querySelector('canvas'), work, { maxPixels: 120_000, time: 8 + index * 9 });
  const status = el.querySelector('.dep-state');
  const frames = el.querySelector('.dep-frames b');
  const dep = {
    el,
    work,
    player,
    number: index + 1,
    window: 'none',
    paused: false,
    at: [0, 0], // how far its window has been dragged
    apply(reason) {
      dep.paused = dep.window === 'full' || Boolean(reason);
      el.dataset.state = dep.paused ? 'paused' : 'on';
      player.pause(dep.paused);
      if (dep === shown) stage.pause(dep.paused);
      status.textContent = dep.paused ? 'Paused' : 'On view';
    },
    count() {
      frames.textContent = player.frames.toLocaleString('en');
    },
  };
  el.addEventListener('click', () => showDisplay(dep));
  return dep;
});
let shown = departures[0];
const stage = play(desk.querySelector('canvas'), shown.work, { time: shown.player.time });
setInterval(() => departures.forEach((dep) => dep.count()), 100);

/// Puts the window on the big screen into the state its display is in.
function drawWindow() {
  const full = shown.window === 'full';
  win.hidden = shown.window === 'none';
  openKey.hidden = !win.hidden;
  win.classList.toggle('full', full);
  win.style.setProperty('--x', `${shown.at[0]}px`);
  win.style.setProperty('--y', `${shown.at[1]}px`);
  shown.el.dataset.window = shown.window;
  const { label, items } = { label: here === 'mac' ? 'Mac' : 'PC', items: measured[here || 'windows'].items };
  win.querySelector('.win-lead').textContent = full ? 'Wallpaper paused' : 'Wallpaper still playing';
  win.querySelector('.win-text').textContent = full
    ? `You can\u2019t see it, so Pyen stopped drawing it. On our test ${label}, that takes a 4K video from ${items.get('video-4k').cpu} of one processor core to ${items.get('paused').cpu}.`
    : 'You can still see it around this window, so it keeps going.';
  sizeKey.textContent = full ? 'Restore the window' : 'Maximize the window';
  win.querySelector('.win-size').setAttribute('aria-label', full ? 'Restore the window' : 'Maximize the window');
}

function showDisplay(dep) {
  if (dep === shown) return;
  shown = dep;
  for (const { el } of departures) el.querySelector('.tile').setAttribute('aria-pressed', String(el === dep.el));
  desk.setAttribute('aria-label', `Display ${dep.number}, a demo desktop`);
  stage.set(dep.work);
  stage.time = dep.player.time;
  stage.pause(dep.paused);
  win.classList.add('at-once');
  drawWindow();
  void win.offsetWidth;
  win.classList.remove('at-once');
  say(`Display ${dep.number}, ${dep.work.title}, is on the big screen.`);
}

function setWindow(next, { quiet = false } = {}) {
  const dep = shown;
  const before = dep.window;
  if (next === before) return;
  const appear = [{ transform: 'translate(var(--x), var(--y)) scale(0.7)', opacity: 0 }, {}];
  dep.window = next;
  if (next === 'none') {
    dep.at = [0, 0];
    dep.apply();
    const done = () => dep === shown && drawWindow();
    dep.el.dataset.window = 'none';
    if (calm()) done();
    else win.animate(appear, { duration: 180, direction: 'reverse', easing: 'ease-out' }).onfinish = done;
  } else {
    drawWindow();
    if (before === 'none' && !calm()) win.animate(appear, { duration: 260, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
    // The wallpaper stops once the window has finished growing over it.
    if (next === 'full') setTimeout(() => departures.forEach((each) => each.apply()), calm() ? 0 : SIZE_MS);
    else dep.apply();
  }
  if (!quiet) say(
    next === 'full'
      ? `The window fills display ${dep.number}. ${dep.work.title} is paused.`
      : next === 'open'
        ? `A window is open on display ${dep.number}. ${dep.work.title} is still playing.`
        : `The window is closed. ${dep.work.title} is playing.`,
  );
}

desk.addEventListener('click', (event) => {
  const action = event.target.closest('[data-do]')?.dataset.do;
  if (!action) return;
  if (action === 'open') {
    setWindow('open');
    sizeKey.focus({ preventScroll: true });
  } else if (action === 'size') setWindow(shown.window === 'full' ? 'open' : 'full');
  else {
    setWindow('none');
    openKey.hidden = false;
    openKey.focus({ preventScroll: true });
  }
});

// The window moves by its title bar, and stays on the desktop.
const bar = win.querySelector('.win-bar');
bar.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 || event.target.closest('button') || shown.window !== 'open') return;
  const [x, y] = shown.at;
  const box = win.getBoundingClientRect();
  const room = desk.getBoundingClientRect();
  bar.setPointerCapture(event.pointerId);
  win.classList.add('at-once');
  const move = (next) => {
    const dx = Math.min(room.right - box.right, Math.max(room.left - box.left, next.clientX - event.clientX));
    const dy = Math.min(room.bottom - box.bottom, Math.max(room.top - box.top, next.clientY - event.clientY));
    shown.at = [x + dx, y + dy];
    win.style.setProperty('--x', `${shown.at[0]}px`);
    win.style.setProperty('--y', `${shown.at[1]}px`);
  };
  bar.addEventListener('pointermove', move);
  bar.addEventListener(
    'lostpointercapture',
    () => {
      bar.removeEventListener('pointermove', move);
      win.classList.remove('at-once');
    },
    { once: true },
  );
});
bar.addEventListener('dblclick', (event) => {
  if (!event.target.closest('button')) setWindow(shown.window === 'full' ? 'open' : 'full');
});
// A window dragged on a wide page may not fit a narrow one.
window.addEventListener('resize', () => {
  for (const dep of departures) dep.at = [0, 0];
  win.style.setProperty('--x', '0px');
  win.style.setProperty('--y', '0px');
});

// Shown once without being asked, unless the visitor gets there first.
let touched = false;
const concourse = document.querySelector('.concourse');
for (const type of ['pointerenter', 'pointerdown', 'focusin']) concourse.addEventListener(type, () => (touched = true), { once: true });
function selfDemo() {
  if (touched || calm() || document.hidden) return;
  const steps = [['open', 600], ['full', 2800], ['none', 7400]];
  for (const [state, delay] of steps) setTimeout(() => !touched && setWindow(state, { quiet: true }), delay);
}
const demoSeen = new IntersectionObserver(([entry]) => {
  if (!entry.isIntersecting) return;
  demoSeen.disconnect();
  selfDemo();
}, { threshold: 0.6 });
demoSeen.observe(document.getElementById('desk'));

// Coming back to the tab: everything was paused while you were away.
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    hiddenAt = Date.now();
    return;
  }
  if (!hiddenAt || Date.now() - hiddenAt < 1500) return;
  for (const dep of departures) dep.apply('away');
  setTimeout(() => {
    for (const dep of departures) dep.apply();
  }, 1400);
});

// ---- Screens: each display changes on its own -------------------------------------

const hungTitles = [...document.querySelectorAll('#screens [data-title]')];
const onScreens = [];
for (const figure of document.querySelectorAll('#screens .screen')) {
  const index = Number(figure.dataset.row);
  let at = WORKS.findIndex((work) => work.id === figure.dataset.work);
  onScreens[index] = at;
  const canvas = figure.querySelector('canvas');
  const player = play(canvas, WORKS[at], { maxPixels: 420_000, time: 14 + index * 11 });
  // These are the display's own settings, so they stay when its wallpaper changes.
  player.rate = Number(figure.dataset.rate || 1);
  if (figure.dataset.brightness) canvas.style.filter = `brightness(${figure.dataset.brightness})`;
  figure.querySelector('[data-change]').addEventListener('click', () => {
    do at = (at + 1) % WORKS.length;
    while (onScreens.includes(at));
    onScreens[index] = at;
    player.set(WORKS[at]);
    hungTitles[index].textContent = WORKS[at].title;
    say(`Display ${index + 1} now shows ${WORKS[at].title}.`);
  });
}

// ---- Apply: preview first -----------------------------------------------------------

const preview = play(document.getElementById('preview-canvas'), WORKS[0], { maxPixels: 260_000 });
const desktop = play(document.getElementById('desktop-canvas'), WORKS[0], { maxPixels: 520_000 });
const previewTitle = document.getElementById('preview-title');
const previewStatus = document.getElementById('preview-status');
const desktopTitle = document.getElementById('desktop-title');
const applyKey = document.getElementById('apply-key');
const applyHint = document.getElementById('apply-hint');
const library = document.querySelector('.library');
let staged = WORKS[0];
let live = WORKS[0];

function syncApply() {
  const pending = staged !== live;
  applyKey.disabled = !pending;
  previewStatus.dataset.state = pending ? 'paused' : 'on';
  previewStatus.textContent = pending ? 'Staged' : 'In sync';
  applyHint.textContent = pending ? `Previewing ${staged.title}. Your desktop is still showing ${live.title}.` : 'Pick a wallpaper to try it in the preview.';
  for (const button of library.children) button.setAttribute('aria-pressed', String(button.dataset.work === staged.id));
}

WORKS.forEach((work, i) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.work = work.id;
  button.setAttribute('aria-label', `${work.title}, ${work.kind.toLowerCase()}`);
  const canvas = document.createElement('canvas');
  button.append(canvas);
  library.append(button);
  // Library thumbnails are stills, as they are in Studio.
  const still = 20 + i * 7;
  play(canvas, work, { maxPixels: 60_000, time: still }).pause(true);
  button.addEventListener('click', () => {
    if (staged !== work) preview.time = still;
    staged = work;
    preview.set(work);
    previewTitle.textContent = work.title;
    syncApply();
  });
});

applyKey.addEventListener('click', () => {
  live = staged;
  desktop.time = preview.time;
  desktop.set(live);
  desktopTitle.textContent = live.title;
  syncApply();
  applyHint.textContent = `Done. ${live.title} is now on your desktop.`;
  say(`${live.title} applied to the desktop.`);
});

syncApply();

// ---- Resources: the measurements, one at a time --------------------------------------

// The tables in the page are the only copy of the numbers.
const SYSTEMS = ['mac', 'windows'];
const measured = Object.fromEntries(
  SYSTEMS.map((name) => {
    const table = document.getElementById(`figures-${name}`);
    const items = [...table.querySelectorAll('tbody tr')].map((tr) => {
      const [label, cpu, memory, gpu = ''] = [...tr.cells].map((cell) => cell.textContent.trim());
      return [tr.dataset.scenario, { note: tr.dataset.note, label, cpu, memory, gpu }];
    });
    return [name, { items: new Map(items) }];
  }),
);
const usage = document.querySelector('.usage');
const usageKeys = usage.querySelector('.usage-keys');
const usageNote = document.getElementById('usage-note');
const systems = document.querySelector('.usage-systems');
const reading = (name) => rowOf(usage.querySelector(`[data-reading="${name}"]`));
let system = here || 'windows';
let scenario = 'video-4k';

// A thousand tiles are one core, like the figure above them, so a tile is 0.1%: the
// smallest step the figure has. They fill column by column; ten make 1%.
const tiles = usage.querySelector('.tiles');
for (let i = 0; i < 1000; i++) tiles.append(document.createElement('i'));
function lightTiles(count) {
  [...tiles.children].forEach((tile, i) => {
    tile.classList.toggle('on', i < count);
    tile.style.transitionDelay = i < count ? `${Math.floor(i / 10) * 12}ms` : '0ms';
  });
}

function read({ aloud = false } = {}) {
  const { items } = measured[system];
  const figure = items.get(scenario);
  for (const name of ['cpu', 'memory']) reading(name).set(figure[name], { even: true });
  reading('gpu').set(figure.gpu || 'N/A', { even: true });
  usage.querySelector('[data-gpu] dt span').textContent = figure.gpu ? 'its busiest part' : 'not separable on a Mac';
  const count = Math.round(parseFloat(figure.cpu) * 10);
  lightTiles(count);
  usage.querySelector('.tiles-note').textContent = `This grid is one processor core, split into 1,000 tiles. Pyen is lighting ${count || 'none'} of them.`;
  usageNote.textContent = figure.note;
  for (const key of usageKeys.children) key.setAttribute('aria-pressed', String(key.dataset.scenario === scenario));
  if (aloud) say(`${figure.label}: CPU ${figure.cpu} of one core, memory ${figure.memory}${figure.gpu ? `, GPU ${figure.gpu}` : ''}.`);
}

function pickScenario(id) {
  scenario = id;
  read({ aloud: true });
}

for (const [id, { label }] of measured.windows.items) {
  const key = document.createElement('button');
  key.type = 'button';
  key.className = 'key';
  key.dataset.scenario = id;
  key.textContent = label;
  key.addEventListener('click', () => pickScenario(id));
  usageKeys.append(key);
}

// What changes when you do something: each card flips between two measurements.
// A mouse flips it by hovering, anything else by pressing.
const versus = [...document.querySelectorAll('.versus')].map((card, index) => {
  const { from, to } = card.dataset;
  const players = [...card.querySelectorAll('canvas')].map((canvas) => play(canvas, workById(canvas.dataset.work), { maxPixels: 90_000, time: 12 + index * 8 }));
  for (const player of players) if ('still' in player.canvas.dataset) player.pause(true); // a photo does not move
  const cpu = rowOf(card.querySelector('[data-versus="cpu"]'));
  const [memoryFrom, memoryTo] = card.querySelector('[data-versus="memory"]').children;
  let flipped = false;
  let intent = 0;
  const show = (next = flipped) => {
    flipped = next;
    const { items } = measured[system];
    card.setAttribute('aria-pressed', String(flipped));
    cpu.set(items.get(flipped ? to : from).cpu, { even: true });
    memoryFrom.textContent = `${items.get(from).memory} of memory`;
    memoryTo.textContent = `${items.get(to).memory} of memory`;
    players[0].pause(flipped && to === 'paused');
  };
  // A short pause first, so a mouse passing over does not set everything off.
  const soon = (next, delay) => {
    clearTimeout(intent);
    intent = setTimeout(() => flipped !== next && show(next), delay);
  };
  card.addEventListener('pointerenter', (event) => event.pointerType === 'mouse' && soon(true, 80));
  card.addEventListener('pointerleave', (event) => event.pointerType === 'mouse' && soon(false, 160));
  let hovering = false;
  card.addEventListener('pointerenter', (event) => (hovering = event.pointerType === 'mouse'));
  card.addEventListener('pointerleave', () => (hovering = false));
  card.addEventListener('click', () => {
    clearTimeout(intent);
    show(hovering ? true : !flipped);
  });
  return show;
});

function pickSystem(name, options) {
  system = name;
  for (const key of systems.children) key.setAttribute('aria-pressed', String(key.dataset.system === name));
  read(options);
  for (const show of versus) show();
}
for (const key of systems.children) key.addEventListener('click', () => pickSystem(key.dataset.system, { aloud: true }));
for (const el of [systems, usage, document.querySelector('.versus-row')]) el.hidden = false;
document.querySelector('.figures').open = false;
pickSystem(system);

// ---- Studio: the same ranges and the same maths as the app's Adjust sheet --------------

const tuner = document.querySelector('.tuner');
const tunerCanvas = document.getElementById('tuner-canvas');
const tunerVeil = tunerCanvas.nextElementSibling;
const tunerReset = document.getElementById('tuner-reset');
const tuned = play(tunerCanvas, workById('tide'), { maxPixels: 420_000, time: 31 });
const sliders = [...tuner.querySelectorAll('input')];
const signed = (n) => `${n > 0 ? '+' : ''}${n}`;
const READOUT = {
  brightness: (v) => `${signed(Math.round(v * 100))}%`,
  saturation: (v) => v.toFixed(2),
  hue: (v) => `${signed(v)}°`,
  speed: (v) => `${v.toFixed(2)}x`,
};

function tune() {
  const value = {};
  for (const input of sliders) {
    value[input.name] = Number(input.value);
    const text = READOUT[input.name](value[input.name]);
    input.previousElementSibling.textContent = text;
    input.setAttribute('aria-valuetext', text);
  }
  tunerCanvas.style.filter = `saturate(${value.saturation}) hue-rotate(${value.hue}deg)`;
  // Brightness is a black or white veil over the picture.
  tunerVeil.style.background = value.brightness < 0 ? '#000' : '#fff';
  tunerVeil.style.opacity = String(Math.abs(value.brightness) * 2);
  tuned.rate = value.speed;
  tunerReset.disabled = sliders.every((input) => input.value === input.defaultValue);
}

tuner.addEventListener('input', tune);
tunerReset.addEventListener('click', () => {
  for (const input of sliders) input.value = input.defaultValue;
  tune();
  sliders[0].focus();
  say('Adjustments reset.');
});
tune();

// ---- Downloads ------------------------------------------------------------------------

// On a Mac or a Windows PC, the key for the other system steps back.
for (const key of document.querySelectorAll('[data-get]')) {
  if (here) key.classList.toggle('primary', key.dataset.get === here);
  key.addEventListener('click', (event) => {
    say(`Pyen 0.7.0 for ${key.dataset.get === 'mac' ? 'Mac' : 'Windows'} is downloading. Its first-launch steps are below.`);
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    // The file downloads in place, so bring its first-launch steps into view.
    document.getElementById(key.dataset.get).scrollIntoView({ behavior: 'instant', block: 'start' });
  });
}
