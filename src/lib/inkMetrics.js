// The real ink box of a string: drawn into a canvas and scanned pixel by pixel.
// measureText's actualBoundingBox* is not enough for grid work: for Antonio it reports the
// font's padded glyph boxes, ~0.6% of the size off on each side (a few px at display sizes).
// Measure at the size the text will really be set in: the browser rounds every glyph's
// advance to a whole pixel, so a word at 240px is not 0.24 x the same word at 1000px (with
// spaces it can be ~0.6% off). fitToWidth() finds that size.
// Values are per 1px of font size:
//   left  ink starts this far LEFT of the pen (negative: to the right), like actualBoundingBoxLeft
//   width ink width;  asc / desc: ink above / below the baseline
// `font` builds a CSS font string for a size: (px) => `700 ${px}px Antonio`.
import { measureInk, primaryFontLoaded, absoluteSrc } from './inkScan';

const cache = new Map();
let canvas = null;

const isPrimaryFontLoaded = (decl) => !!document.fonts && primaryFontLoaded(document.fonts, decl);

function context() {
  if (!canvas) canvas = document.createElement('canvas');
  return canvas.getContext('2d', { willReadFrequently: true });
}

export function inkBox(text, font, size = 1000) {
  const SIZE = Math.round(size * 100) / 100;
  const decl = font(SIZE);
  const key = `${decl}|${text}`;
  if (cache.has(key)) return cache.get(key);
  const ahead = fromWorker(key, decl);
  if (ahead) return ahead;

  const ctx = context();
  const out = measureInk(canvas, ctx, decl, text, SIZE);
  canvas.width = canvas.height = 1; // free the bitmap
  // only trust it once the real primary font is loaded (otherwise it measured the fallback)
  if (isPrimaryFontLoaded(decl)) cache.set(key, out);
  return out;
}

// ---------- the big scans, ahead of time in a worker ----------
// A word measured at 1000px is a few Mpx of canvas: ~0.1 s apiece on a 2-core laptop (the
// menu's off-screen prewarm alone froze the boot for ~0.7 s). A user that can wait for them asks
// with preloadInk(); a worker draws and scans them with the very same code (lib/inkScan) on an
// OffscreenCanvas, with the page's own font files, and the page only looks them up. (The worker
// is slower than the page: ~0.15-0.5 s a word, so it only pays where the answer can wait.) A worker result is used once the page has that font loaded too (as for its own
// scans), and only after the worker's 'H' matched the page's own pixel for pixel: if its raster
// is not the page's (another engine, another rasteriser), the page measures everything itself,
// as before.
const CALIBRATE = 'H';
const ahead = new Map(); // key -> the worker's box
const asked = new Map(); // key -> settles when the worker has answered
let worker = null;
let off = typeof document === 'undefined';
let calib = null; // the worker's 'H' at 1000px: { key, out, sum }
let trusted; // undefined until checked against the page's own 'H'
let nextId = 0;
const waiting = new Map(); // request id -> resolve

// the page's web fonts for the worker: same-origin @font-face rules as they are, cross-origin
// sheets (Google Fonts: their rules are not readable here) by URL, which the worker fetches
function fontSources() {
  const faces = [];
  const css = [];
  const walk = (rules, base) => {
    for (const r of rules) {
      if (r instanceof CSSFontFaceRule) {
        const st = r.style;
        faces.push({
          family: st.getPropertyValue('font-family').trim().replace(/^["']|["']$/g, ''),
          src: absoluteSrc(st.getPropertyValue('src'), base),
          weight: st.getPropertyValue('font-weight'),
          style: st.getPropertyValue('font-style'),
          unicodeRange: st.getPropertyValue('unicode-range')
        });
      } else if (r.cssRules) walk(r.cssRules, base);
    }
  };
  for (const sheet of document.styleSheets) {
    let rules = null;
    try {
      rules = sheet.cssRules;
    } catch {
      /* cross-origin */
    }
    if (rules) walk(rules, sheet.href || document.baseURI);
    else if (sheet.href) css.push(sheet.href);
  }
  return { faces, css };
}

function stopWorker() {
  off = true;
  worker?.terminate();
  worker = null;
  ahead.clear();
  for (const done of waiting.values()) done();
  waiting.clear();
}

function ask(text, font, hash = false) {
  const decl = font(1000);
  const key = `${decl}|${text}`;
  if (!asked.has(key)) {
    const id = nextId++;
    asked.set(key, new Promise((done) => waiting.set(id, done)));
    worker.postMessage({ id, key, text, decl, size: 1000, hash });
  }
  return asked.get(key);
}

function startWorker() {
  if (worker || off) return !off;
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || !document.fonts) {
    off = true;
    return false;
  }
  try {
    worker = new Worker(new URL('./ink.worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      if (data.out) {
        if (data.sum !== undefined) calib = data;
        else ahead.set(data.key, data.out);
      }
      waiting.get(data.id)?.();
      waiting.delete(data.id);
    };
    worker.onerror = stopWorker;
    worker.postMessage({ fonts: fontSources() });
    ask(CALIBRATE, TITLE_FONT, true);
    return true;
  } catch {
    stopWorker();
    return false;
  }
}

// Scan these [text, font] pairs (at 1000px, inkBox's default size) in the worker, ahead of the
// inkBox calls that will want them. Settles when the worker has answered them all (or is off);
// never rejects. The page's inkBox works as before either way.
export function preloadInk(list) {
  if (!startWorker()) return Promise.resolve();
  return Promise.all(list.filter(([text, font]) => !cache.has(`${font(1000)}|${text}`)).map(([text, font]) => ask(text, font))).then(
    () => {}
  );
}

function fromWorker(key, decl) {
  const out = ahead.get(key);
  if (!out || !isPrimaryFontLoaded(decl)) return null;
  if (trusted === undefined) {
    const cDecl = TITLE_FONT(1000);
    if (!calib || !isPrimaryFontLoaded(cDecl)) return null;
    // the page's own 'H' (which it needs anyway): the same pixels, or no worker at all
    const ctx = context();
    const mine = measureInk(canvas, ctx, cDecl, CALIBRATE, 1000, true);
    canvas.width = canvas.height = 1;
    cache.set(calib.key, mine.out);
    trusted = mine.sum === calib.sum && JSON.stringify(mine.out) === JSON.stringify(calib.out);
    if (!trusted) stopWorker();
  }
  if (!trusted) return null;
  ahead.delete(key);
  cache.set(key, out);
  return out;
}

// The font size (px) at which `text`'s ink is exactly `target` px wide, measured at the real
// size (never wider than the target, so the ink stays inside its column line).
export function fitToWidth(text, font, target) {
  let fs = target / Math.max(inkBox(text, font).width, 1e-6);
  for (let i = 0; i < 5; i++) {
    const w = inkBox(text, font, fs).width * fs;
    if (w <= target && target - w < 0.6) break;
    fs = Math.round(fs * ((target - (w > target ? 0.3 : 0)) / w) * 100) / 100;
  }
  return Math.round(fs * 100) / 100;
}

// The display face (Antonio 700), the one the big titles are set in
export const TITLE_FONT = (px) => `700 ${px}px Antonio`;

// How far (in em) to shift a left-aligned line so its first letter's INK starts on the box
// edge, not its glyph box (Antonio's capitals sit ~0.03em in from the pen): use it as
// margin-left. (Measured at 1000px: an em ratio, size-independent within a fraction of a px.)
export function inkLeftEm(text, font = TITLE_FONT) {
  const ch = [...String(text).trimStart()][0];
  return ch ? inkBox(ch, font).left : 0;
}

// The small UI face (Inter 500): labels, the tape counter's chapter names
export const UI_FONT = (px) => `500 ${px}px Inter`;

// How far (in em) a right-aligned line's last letter's INK stops short of its advance (its right
// side bearing): pull the line right by this (plus any trailing letter-spacing, which CSS adds
// after the last letter too) so the ink ends on the column line, not the glyph box.
export function inkRightEm(text, font = TITLE_FONT) {
  const chars = [...String(text).trimEnd()];
  const ch = chars[chars.length - 1];
  if (!ch) return 0;
  const box = inkBox(ch, font);
  if (!canvas) canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  ctx.font = font(1000);
  return ctx.measureText(ch).width / 1000 - (box.width - box.left);
}
