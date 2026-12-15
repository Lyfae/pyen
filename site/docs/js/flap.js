// Split-flap rows. A row is an element with a fixed number of cells; `set(text)`
// makes each cell that has to change step through the character drum until it
// lands. One clock drives every row, and nothing runs once all rows have settled.

const DRUM = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,:-/&%';
const STEP_MS = 50; // one flap: three frames at 60 Hz, so every flap lasts equally long
const STAGGER_MS = 25; // each cell starts a little after the one before
const MAX_STEPS = 11; // a far-away target takes a short cut round the drum
const EVEN_STEPS = 5; // for rows whose changes should all take the same time
const REST_MS = 1500; // a flap that has just moved ignores the mouse for this long

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
const moving = new Set();
const cellOf = new WeakMap();
let running = false;

function tick(now) {
  running = false;
  for (const cell of [...moving]) {
    if (now + 4 < cell.next) continue; // 4 ms: the frame that is due counts
    cell.steps -= 1;
    const at = cell.steps === 0 ? cell.goal : DRUM[(DRUM.indexOf(cell.goal) - cell.steps + DRUM.length * 4) % DRUM.length];
    cell.show(at, cell.steps === 0);
    // Keep to the beat instead of adding each frame's delay to the next flap.
    cell.next = Math.max(cell.next + STEP_MS, now + STEP_MS / 2);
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
    rest: 0, // when the mouse may move it again
    show(ch, home) {
      cell.char = ch;
      glyph.textContent = ch === ' ' ? '' : ch;
      // Two identical animations, alternated, restart the flap without a reflow.
      flip = !flip;
      el.classList.toggle('fa', flip);
      el.classList.toggle('fb', !flip);
      el.classList.toggle('home', home); // the last flap settles instead of snapping
    },
    put(ch) {
      cell.char = ch;
      cell.goal = ch;
      cell.steps = 0;
      moving.delete(cell);
      glyph.textContent = ch === ' ' ? '' : ch;
    },
  };
  cellOf.set(el, cell);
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
    /// Shows `text`. `instant` skips the cascade (first paint, reduced motion); `even`
    /// gives every changing cell the same number of flaps.
    set(text, { instant = false, even = false, say = text } = {}) {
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
        // Already there, or already on its way: leave it alone.
        if (cell.goal === goal && (cell.steps > 0 || cell.char === goal)) return;
        const from = DRUM.indexOf(cell.char);
        const distance = (DRUM.indexOf(goal) - from + DRUM.length) % DRUM.length;
        cell.goal = goal;
        cell.steps = even ? EVEN_STEPS : Math.max(1, Math.min(distance, MAX_STEPS - (i % 3)));
        cell.next = now + order * STAGGER_MS;
        cell.rest = cell.next + cell.steps * STEP_MS + REST_MS;
        order += 1;
        moving.add(cell);
      });
      run();
    },
    /// Fills the row with scrambled characters, ready to cascade into real text.
    scramble() {
      if (reduced.matches) return;
      cells.forEach((cell, i) => cell.put(DRUM[27 + ((i * 7 + length * 3) % 10)]));
    },
    tone(name) {
      el.dataset.tone = name || '';
    },
  };
  row.set(initial, { instant: true });
  return row;
}

/// Flips a settled cell and lets it fall home again, so the row still says what it
/// said. One step turns over the same letter; more run through a few others first.
function flutter(el, delay, steps) {
  const cell = cellOf.get(el);
  const now = performance.now();
  if (!cell || moving.has(cell) || now < cell.rest) return;
  cell.rest = now + delay + steps * STEP_MS + REST_MS;
  // Two identical glows, alternated, restart without a reflow for every flap.
  const again = el.classList.contains('lit-a');
  el.style.setProperty('--after', `${Math.round(delay)}ms`);
  el.classList.toggle('lit-a', !again);
  el.classList.toggle('lit-b', again);
  if (reduced.matches) return;
  cell.goal = cell.char;
  cell.steps = steps;
  cell.next = now + delay;
  moving.add(cell);
}

/// Boards answer the mouse: a flap turns over once under the pointer, and pressing a board sends
/// a wave across every flap on it from where you pressed.
export function playful(root) {
  root.addEventListener('pointerover', (event) => {
    if (event.pointerType !== 'mouse') return;
    const el = event.target.closest?.('.c');
    if (!el || el.closest('button')) return; // a button's flaps have their own job
    flutter(el, 0, 1);
    run();
  });
  root.addEventListener('click', (event) => {
    if (event.target.closest('button, a, input, summary')) return;
    const board = event.target.closest('.board');
    if (!board) return;
    for (const el of board.querySelectorAll('.c')) {
      const box = el.getBoundingClientRect();
      const away = Math.hypot(box.x + box.width / 2 - event.clientX, box.y + box.height / 2 - event.clientY);
      flutter(el, away * 0.9, 5);
    }
    run();
  });
}
