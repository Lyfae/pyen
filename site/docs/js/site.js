import { flapRow } from './flap.js';
import { WORKS, workById, play } from './works.js';

const narrow = window.matchMedia('(max-width: 700px)');
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
// `?still` holds the page in its settled state, for screenshots.
const still = new URLSearchParams(location.search).has('still');
const announce = document.getElementById('announce');
const say = (message) => {
  announce.textContent = message;
};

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

const departures = [...document.querySelectorAll('.dep')].map((el, index) => {
  const work = workById(el.dataset.work);
  const player = play(el.querySelector('canvas'), work, { maxPixels: 120_000, time: 8 + index * 9 });
  const status = rowOf(el.querySelector('.dep-status [data-flap]'));
  const key = el.querySelector('[data-cover]');
  const dep = {
    covered: false,
    apply(reason) {
      const paused = dep.covered || Boolean(reason);
      el.dataset.state = paused ? 'paused' : 'on';
      player.pause(paused);
      status.tone(paused ? 'amber' : '');
      status.set(paused ? 'Paused' : 'On view');
    },
  };
  key.addEventListener('click', () => {
    touched = true;
    dep.covered = !dep.covered;
    key.textContent = dep.covered ? 'Close the window' : 'Open a window';
    dep.apply();
    say(dep.covered ? `Display ${index + 1} is covered by a window. ${work.title} is paused.` : `Display ${index + 1} is visible again. ${work.title} is on view.`);
  });
  return { ...dep, dep, key };
});

// Show it once without being asked: a window opens over display 2, then closes.
let touched = false;
function selfDemo() {
  if (touched || still || reduced.matches || document.hidden || window.scrollY > 200) return;
  const { dep, key } = departures[1];
  key.click();
  touched = false;
  setTimeout(() => {
    if (!touched && dep.covered) key.click();
    touched = false;
  }, 4200);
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
  for (const { dep } of departures) dep.apply('away');
  setTimeout(() => {
    for (const { dep } of departures) dep.apply();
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
const agent = navigator.userAgent;
const here = /Windows NT/.test(agent) ? 'windows' : /Macintosh/.test(agent) && navigator.maxTouchPoints < 2 ? 'mac' : '';
for (const key of document.querySelectorAll('[data-get]')) {
  if (here) key.classList.toggle('primary', key.dataset.get === here);
  // The file downloads in place, so bring its first-launch steps into view.
  key.addEventListener('click', (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    document.getElementById(key.dataset.get).scrollIntoView();
  });
}
