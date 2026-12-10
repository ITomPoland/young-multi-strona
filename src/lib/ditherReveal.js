// DOM elements come and go the way the picture does: through the site's 4x4 Bayer dither, cell
// by cell in threshold order (the hero's type develops the same way in the compositor, the boot
// screen's display uses the same frames: index.html). A CSS mask steps through 17 frames: frame
// k shows the cells whose Bayer threshold is under k/16. The tile is 4 dither cells (~2.7 CSS px
// each, the hero's cell), anchored to the page so neighbouring elements share one grid.
import { DITHER_CELL } from './ditherCell';

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const CELL = DITHER_CELL;
const TILE = CELL * 4;
let frames = null;

function getFrames() {
  if (frames) return frames;
  // (the boot screen made the same frames already: reuse them)
  if (typeof window !== 'undefined' && window.__ditherFrames) return (frames = window.__ditherFrames);
  const c = document.createElement('canvas');
  c.width = c.height = 4;
  const ctx = c.getContext('2d');
  frames = [];
  for (let k = 0; k <= 16; k++) {
    ctx.clearRect(0, 0, 4, 4);
    ctx.fillStyle = '#000';
    for (let i = 0; i < 16; i++) if (BAYER[i] < k) ctx.fillRect(i % 4, (i / 4) | 0, 1, 1);
    frames.push(`url(${c.toDataURL()})`);
  }
  return frames;
}

function setFrame(el, k) {
  if (k >= 16) {
    el.style.maskImage = el.style.webkitMaskImage = '';
    return;
  }
  const f = getFrames()[k];
  el.style.maskImage = el.style.webkitMaskImage = f;
}

function prepare(el) {
  const r = el.getBoundingClientRect();
  const pos = `${(-r.left % TILE).toFixed(2)}px ${(-r.top % TILE).toFixed(2)}px`;
  el.style.maskSize = el.style.webkitMaskSize = `${TILE}px ${TILE}px`;
  el.style.maskRepeat = el.style.webkitMaskRepeat = 'repeat';
  el.style.maskPosition = el.style.webkitMaskPosition = pos;
  // (crisp cells: no smoothing of the 4 px tile)
  el.style.imageRendering = 'pixelated';
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// in: from nothing to the whole element; out: the other way. Resolves when done.
function run(el, { out = false, duration = 0.45, delay = 0 } = {}) {
  return new Promise((resolve) => {
    if (!el) return resolve();
    if (reducedMotion()) {
      el.classList.remove('dither-pre');
      el.style.visibility = out ? 'hidden' : '';
      return resolve();
    }
    prepare(el);
    setFrame(el, out ? 16 : 0);
    let t0 = 0;
    const step = (now) => {
      if (!t0) t0 = now + delay * 1000;
      const t = Math.min(Math.max((now - t0) / (duration * 1000), 0), 1);
      if (now >= t0) el.classList.remove('dither-pre');
      const k = Math.round((out ? 1 - t : t) * 16);
      setFrame(el, out && t >= 1 ? 0 : k);
      if (t < 1) requestAnimationFrame(step);
      else {
        if (out) el.style.visibility = 'hidden';
        resolve();
      }
    };
    requestAnimationFrame(step);
  });
}

export const ditherIn = (el, opts) => run(el, { ...opts, out: false });

// Scroll-linked: show `amount` (0..1) of the element through the same dither frames (17 steps;
// the style is written only when the step changes). 0 hides it.
export function ditherAt(el, amount) {
  if (!el) return;
  const k = Math.round(Math.min(Math.max(amount, 0), 1) * 16);
  if (el.__ditherK === k) return;
  if (el.__ditherK === undefined) prepare(el);
  el.__ditherK = k;
  el.classList.remove('dither-pre');
  el.style.visibility = k <= 0 ? 'hidden' : '';
  setFrame(el, k);
}
export const ditherOut = (el, opts) => run(el, { ...opts, out: true });
