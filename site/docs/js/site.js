import { flapRow, playful } from './flap.js';
import { WORKS, workById, play } from './works.js';

const narrow = window.matchMedia('(max-width: 700px)');
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
// `?still` holds the page in its settled state, for screenshots.
const still = new URLSearchParams(location.search).has('still');
const announce = document.getElementById('announce');
const say = (message) => {
  announce.textContent = message;
};

const agent = navigator.userAgent;
const here = /Windows NT/.test(agent) ? 'windows' : /Macintosh/.test(agent) && navigator.maxTouchPoints < 2 ? 'mac' : '';

// ---- Flap rows ------------------------------------------------------------------

const rows = new Map();

function upgrade(el) {
  if (el.hasAttribute('data-plain-narrow') && narrow.matches) return null;
  const row = flapRow(el, Number(el.dataset.flap));
  if (el.dataset.tone) row.tone(el.dataset.tone);
  rows.set(el, row);
  return row;
}

for (const el of document.querySelectorAll('[data-flap]')) upgrade(el);
const rowOf = (el) => rows.get(el);
if (!still) playful(document);

// The headline is laid out as board rows: two wide ones, or four on a phone.
const headline = document.getElementById('headline');
const headlineText = headline.textContent.trim();
let headlineRows = [];

function buildHeadline() {
  const lines = (narrow.matches ? headline.dataset.narrow : headline.dataset.wide).split('|');
  const cols = narrow.matches ? 10 : 16;
  headline.textContent = '';
  const spoken = document.createElement('span');
  spoken.className = 'vh';
  spoken.textContent = headlineText;
  headline.append(spoken);
  headlineRows = lines.map((line) => {
    const el = document.createElement('span');
    el.setAttribute('aria-hidden', 'true');
    el.textContent = line;
    headline.append(el);
    return { row: flapRow(el, cols), line };
  });
}
buildHeadline();
narrow.addEventListener('change', buildHeadline);

// Rows cascade into place the first time they are seen. Until then they hold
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
for (const board of document.querySelectorAll('.band .board')) arrivals.observe(board);

document.fonts.ready.then(() => {
  const hero = [...document.querySelectorAll('.departures [data-flap]')].map((el) => ({ row: rowOf(el), line: rowOf(el).text }));
  arrive([...headlineRows, ...hero], 260);
});

// ---- Hero: the departures board ---------------------------------------------------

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
  const status = rowOf(el.querySelector('.dep-status [data-flap]'));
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
      status.tone(dep.paused ? 'amber' : '');
      status.set(dep.paused ? 'Paused' : 'On view');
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
  sizeKey.textContent = full ? 'Shrink the window' : 'Maximize the window';
  win.querySelector('.win-size').setAttribute('aria-label', full ? 'Shrink the window' : 'Maximize the window');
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

function setWindow(next) {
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
  say(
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
  if (touched || calm() || document.hidden || window.scrollY > 200) return;
  const steps = [['open', 0], ['full', 2200], ['none', 6800]];
  for (const [state, delay] of steps) setTimeout(() => !touched && setWindow(state), delay);
}
setTimeout(selfDemo, 3600);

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

const hungTitles = [...document.querySelectorAll('#screens [data-title]')].map(rowOf);
for (const figure of document.querySelectorAll('.rail .hung')) {
  const index = Number(figure.dataset.row);
  let at = WORKS.findIndex((work) => work.id === figure.dataset.work);
  const player = play(figure.querySelector('canvas'), WORKS[at], { maxPixels: 420_000, time: 14 + index * 11 });
  figure.querySelector('[data-change]').addEventListener('click', () => {
    at = (at + 1) % WORKS.length;
    player.set(WORKS[at]);
    hungTitles[index].set(WORKS[at].title);
    say(`Display ${index + 1} now shows ${WORKS[at].title}.`);
  });
}

// ---- Apply: preview first -----------------------------------------------------------

const preview = play(document.getElementById('preview-canvas'), WORKS[0], { maxPixels: 260_000 });
const desktop = play(document.getElementById('desktop-canvas'), WORKS[0], { maxPixels: 520_000 });
const previewTitle = rowOf(document.getElementById('preview-title'));
const previewStatus = rowOf(document.getElementById('preview-status'));
const desktopTitle = rowOf(document.getElementById('desktop-title'));
const applyKey = document.getElementById('apply-key');
const applyHint = document.getElementById('apply-hint');
const library = document.querySelector('.library');
let staged = WORKS[0];
let live = WORKS[0];

function syncApply() {
  const pending = staged !== live;
  applyKey.disabled = !pending;
  previewStatus.tone(pending ? 'amber' : '');
  previewStatus.set(pending ? 'Staged' : 'In sync');
  applyHint.textContent = pending ? `${staged.title} is staged. The desktop still shows ${live.title}.` : 'Pick one to stage it.';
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
  play(canvas, work, { maxPixels: 60_000, time: 20 + i * 7 }).pause(true);
  button.addEventListener('click', () => {
    staged = work;
    preview.set(work);
    previewTitle.set(work.title);
    syncApply();
  });
});

applyKey.addEventListener('click', () => {
  live = staged;
  desktop.set(live);
  desktopTitle.set(live.title);
  syncApply();
  applyHint.textContent = `${live.title} is on the desktop.`;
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
    return [name, { cores: Number(table.dataset.cores), machine: table.dataset.machine, items: new Map(items) }];
  }),
);
const usage = document.querySelector('.usage');
const usageKeys = usage.querySelector('.usage-keys');
const usageNote = document.getElementById('usage-note');
const systems = document.querySelector('.usage-systems');
const reading = (name) => rowOf(usage.querySelector(`[data-reading="${name}"]`));
let system = here || 'windows';
let scenario = 'video-4k';

// A bar of a hundred slats is one core, like the figure above it; Pyen lights its share.
const tiles = usage.querySelector('.tiles');
for (let i = 0; i < 100; i++) tiles.append(document.createElement('i'));
function lightTiles(share) {
  for (let i = 0; i < 100; i++) {
    const tile = tiles.children[i];
    tile.style.setProperty('--lit', `${Math.max(0, Math.min(1, share - i)) * 100}%`);
    tile.style.transitionDelay = `${i * 8}ms`;
  }
}

function read({ aloud = false } = {}) {
  const { items, cores, machine } = measured[system];
  const figure = items.get(scenario);
  for (const name of ['cpu', 'memory', 'gpu']) reading(name).set(figure[name], { even: true });
  usage.querySelector('[data-gpu]').hidden = !figure.gpu;
  const share = parseFloat(figure.cpu);
  lightTiles(share);
  const whole = share / cores;
  const part = share === 0 ? 'next to nothing' : whole < 0.05 ? 'less than 0.1%' : `about ${whole.toFixed(1)}%`;
  usage.querySelector('.tiles-note').textContent = `The bar is one processor core. ${machine}, so this is ${part} of the whole processor.`;
  usageNote.textContent = figure.note;
  for (const key of usageKeys.children) key.setAttribute('aria-pressed', String(key.dataset.scenario === scenario));
  for (const row of duelRows.children) row.setAttribute('aria-pressed', String(row.dataset.scenario === scenario));
  showDuel(scenario);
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
  card.addEventListener('click', () => {
    clearTimeout(intent);
    show(!flipped);
  });
  return show;
});

// Mac and Windows as paired bars, on one scale for each metric.
const duel = document.querySelector('.duel');
const duelRows = duel.querySelector('.duel-rows');
const duelFlap = (name) => rowOf(duel.querySelector(`[data-duel="${name}"]`));
let metric = 'cpu';

for (const [id, { label }] of measured.windows.items) {
  const row = document.createElement('button');
  row.type = 'button';
  row.className = 'duel-row';
  row.dataset.scenario = id;
  const name = document.createElement('span');
  name.className = 'duel-name';
  name.textContent = label;
  const bars = document.createElement('span');
  bars.className = 'duel-bars';
  for (const side of SYSTEMS) {
    const line = document.createElement('span');
    line.dataset.side = side;
    const who = document.createElement('span');
    who.className = 'vh';
    who.textContent = side === 'mac' ? ' Mac ' : ' Windows ';
    const bar = document.createElement('i');
    const value = document.createElement('span');
    value.className = 'duel-value';
    line.append(who, bar, value);
    bars.append(line);
  }
  row.append(name, bars);
  row.addEventListener('pointerenter', () => soonDuel(id));
  row.addEventListener('focus', () => showDuel(id));
  row.addEventListener('click', () => pickScenario(id));
  duelRows.append(row);
}
duelRows.addEventListener('pointerleave', () => soonDuel(scenario));

// The readout waits for the mouse to settle on a row.
let duelIntent = 0;
function soonDuel(id) {
  clearTimeout(duelIntent);
  duelIntent = setTimeout(() => showDuel(id), 90);
}

function showDuel(id) {
  clearTimeout(duelIntent);
  duelFlap('label').set(measured.windows.items.get(id).label, { even: true });
  for (const side of SYSTEMS) duelFlap(side).set(measured[side].items.get(id)[metric], { even: true });
}

function drawDuel() {
  const value = (side, id) => measured[side].items.get(id)[metric];
  const max = Math.max(...SYSTEMS.flatMap((side) => [...measured[side].items.keys()].map((id) => parseFloat(value(side, id)))));
  for (const row of duelRows.children) {
    for (const line of row.querySelectorAll('[data-side]')) {
      const text = value(line.dataset.side, row.dataset.scenario);
      line.style.setProperty('--part', parseFloat(text) / max);
      line.querySelector('.duel-value').textContent = text;
    }
  }
  for (const key of duel.querySelectorAll('[data-metric]')) key.setAttribute('aria-pressed', String(key.dataset.metric === metric));
  showDuel(scenario);
}
for (const key of duel.querySelectorAll('[data-metric]')) {
  key.addEventListener('click', () => {
    metric = key.dataset.metric;
    drawDuel();
    say(metric === 'cpu' ? 'Comparing CPU, as a share of one core.' : 'Comparing memory.');
  });
}

function pickSystem(name, options) {
  system = name;
  for (const key of systems.children) key.setAttribute('aria-pressed', String(key.dataset.system === name));
  read(options);
  for (const show of versus) show();
}
for (const key of systems.children) key.addEventListener('click', () => pickSystem(key.dataset.system, { aloud: true }));
for (const el of [systems, usage, document.querySelector('.versus-row'), duel]) el.hidden = false;
document.querySelector('.figures').open = false;
drawDuel();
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
  // The file downloads in place, so bring its first-launch steps into view.
  key.addEventListener('click', (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    document.getElementById(key.dataset.get).scrollIntoView();
  });
}
