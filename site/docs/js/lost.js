import { flapRow } from './flap.js';

for (const el of document.querySelectorAll('[data-flap]')) flapRow(el, Number(el.dataset.flap));
