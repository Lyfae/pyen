// Split-flap rows. A row is an element with a fixed number of cells; `set(text)`
// makes each cell that has to change step through the character drum until it
// lands. One clock drives every row, and nothing runs once all rows have settled.

const DRUM = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,:-/&';
const STEP_MS = 46; // one flap
const STAGGER_MS = 22; // each cell starts a little after the one before
const MAX_STEPS = 11; // a far-away target takes a short cut round the drum

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
const moving = new Set();
let running = false;

function tick(now) {
  running = false;
  for (const cell of [...moving]) {
    if (now < cell.next) continue;
    cell.steps -= 1;
    const at = cell.steps === 0 ? cell.goal : DRUM[(DRUM.indexOf(cell.goal) - cell.steps + DRUM.length * 4) % DRUM.length];
    cell.show(at);
    cell.next = now + STEP_MS;
    if (cell.steps === 0) moving.delete(cell);
  }
  run();
}

function run() {
  if (running || !moving.size || document.hidden) return;
  running = true;
  requestAnimationFrame(tick);
}

document.addEventListener('visibilitychange', run);

function makeCell() {
  const el = document.createElement('span');
  el.className = 'c';
  const glyph = document.createElement('span');
  glyph.className = 'g';
  el.append(glyph);
  let flip = false;
  const cell = {
    el,
    char: ' ',
    goal: ' ',
    steps: 0,
    next: 0,
    show(ch) {
      cell.char = ch;
      glyph.textContent = ch === ' ' ? '' : ch;
      // Two identical animations, alternated, restart the flap without a reflow.
      flip = !flip;
      el.classList.toggle('fa', flip);
      el.classList.toggle('fb', !flip);
    },
    put(ch) {
      cell.char = ch;
      cell.goal = ch;
      cell.steps = 0;
      moving.delete(cell);
      glyph.textContent = ch === ' ' ? '' : ch;
    },
  };
  return cell;
}

function clean(text) {
  return [...String(text).toUpperCase()].map((ch) => (DRUM.includes(ch) ? ch : ' ')).join('');
}

/// Turns `el` into a flap row of `length` cells. The element's readable text is
/// kept in a visually hidden child, so assistive technology reads words, not cells.
export function flapRow(el, length, { align = 'left' } = {}) {
  const spoken = document.createElement('span');
  spoken.className = 'vh';
  const strip = document.createElement('span');
  strip.className = 'cells';
  strip.setAttribute('aria-hidden', 'true');
  const cells = Array.from({ length }, makeCell);
  strip.append(...cells.map((cell) => cell.el));
  const initial = el.textContent.trim();
  el.textContent = '';
  el.append(spoken, strip);
  el.classList.add('flap');

  const row = {
    el,
    text: '',
    /// Shows `text`. `instant` skips the cascade (first paint, reduced motion).
    set(text, { instant = false, say = text } = {}) {
      row.text = text;
      spoken.textContent = say;
      let shown = clean(text).slice(0, length);
      shown = align === 'right' ? shown.padStart(length) : shown.padEnd(length);
      const now = performance.now();
      let order = 0;
      cells.forEach((cell, i) => {
        const goal = shown[i];
        if (instant || reduced.matches) {
          cell.put(goal);
          return;
        }
        if (cell.goal === goal && cell.steps === 0 && cell.char === goal) return;
        const from = DRUM.indexOf(cell.char);
        const distance = (DRUM.indexOf(goal) - from + DRUM.length) % DRUM.length;
        cell.goal = goal;
        cell.steps = Math.max(1, Math.min(distance, MAX_STEPS - (i % 3)));
        cell.next = now + order * STAGGER_MS;
        order += 1;
        moving.add(cell);
      });
      run();
    },
    /// Fills the row with scrambled characters, ready to cascade into real text.
    scramble() {
      if (reduced.matches) return;
      cells.forEach((cell, i) => cell.put(DRUM[1 + ((i * 7 + length * 3) % 26)]));
    },
    tone(name) {
      el.dataset.tone = name || '';
    },
  };
  row.set(initial, { instant: true });
  return row;
}
