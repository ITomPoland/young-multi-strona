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
const cache = new Map();
let canvas = null;

// Verify the PRIMARY family in `decl` (ignoring comma fallbacks like `, sans-serif`) is
// actually loaded in `document.fonts`; otherwise `document.fonts.check()` returns true for
// the fallback and would permanently poison the cache with Arial metrics.
function isPrimaryFontLoaded(decl) {
  if (!document.fonts) return false;
  const afterSize = decl.replace(/^.*?\b\d+(?:\.\d+)?(?:px|rem|em|pt|%)(?:\/[^\s]+)?\s+/i, '');
  const primary = afterSize.split(',')[0].trim();
  const family = primary.replace(/^["']|["']$/g, '').trim().toLowerCase();
  if (!family) return document.fonts.check(decl);
  for (const face of document.fonts) {
    if (face.status === 'loaded' && face.family.replace(/^["']|["']$/g, '').trim().toLowerCase() === family) {
      return true;
    }
  }
  return false;
}

// draws `text` with its pen at (penX, base) on a w x h canvas and finds its ink (alpha >= half)
function scanInk(ctx, decl, text, penX, base, w, h) {
  if (!(w > 0 && h > 0)) return null;
  canvas.width = w;
  canvas.height = h;
  ctx.font = decl; // (resizing resets the context)
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#000';
  ctx.fillText(text, penX, base);

  const px = new Uint32Array(ctx.getImageData(0, 0, w, h).data.buffer);
  let minX = w;
  let maxX = -1;
  let minY = h;
  let maxY = -1;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    // alpha is the top byte (little-endian RGBA); half coverage = the glyph's edge.
    // A row's first ink from the left, then its last from the right (the same box as testing
    // every pixel, without walking through the middle of each letter)
    let x = 0;
    while (x < w && px[row + x] >>> 24 < 128) x++;
    if (x === w) continue;
    if (x < minX) minX = x;
    let r = w - 1;
    while (px[row + r] >>> 24 < 128) r--;
    if (r > maxX) maxX = r;
    if (y < minY) minY = y;
    maxY = y;
  }
  // any coverage at all on the border: the ink may run past it
  let clipped = false;
  for (let x = 0; x < w && !clipped; x++) clipped = px[x] >>> 24 > 0 || px[(h - 1) * w + x] >>> 24 > 0;
  for (let y = 0; y < h && !clipped; y++) clipped = px[y * w] >>> 24 > 0 || px[y * w + w - 1] >>> 24 > 0;
  return { minX, maxX, minY, maxY, penX, base, clipped };
}

export function inkBox(text, font, size = 1000) {
  const SIZE = Math.round(size * 100) / 100;
  const decl = font(SIZE);
  const key = `${decl}|${text}`;
  if (cache.has(key)) return cache.get(key);

  if (!canvas) canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.font = decl;
  // The canvas is cut to measureText's own (padded, ~0.6% loose) box plus a margin, not to
  // generous fixed proportions: the scan reads ~3x fewer pixels (it was ~1.5 s of the boot on
  // a 2-core laptop). The pen stays on whole pixels, so the glyphs rasterise exactly as before;
  // if any ink touches the edge the old full-size canvas measures it instead.
  const tm = ctx.measureText(text);
  const m = Math.ceil(SIZE * 0.03) + 4;
  const tight = scanInk(
    ctx,
    decl,
    text,
    Math.ceil(Math.max(tm.actualBoundingBoxLeft, 0)) + m,
    Math.ceil(Math.max(tm.actualBoundingBoxAscent, 0)) + m,
    Math.ceil(Math.max(tm.actualBoundingBoxLeft, 0) + Math.max(tm.actualBoundingBoxRight, tm.width)) + m * 2,
    Math.ceil(Math.max(tm.actualBoundingBoxAscent, 0) + Math.max(tm.actualBoundingBoxDescent, 0)) + m * 2
  );
  let s = tight;
  if (!s || s.clipped) {
    const pad = Math.ceil(SIZE * 0.3) + 4;
    s = scanInk(ctx, decl, text, pad, Math.round(SIZE * 1.25), Math.ceil(tm.width + pad * 2), Math.ceil(SIZE * 1.7) + 4);
  }
  canvas.width = canvas.height = 1; // free the bitmap
  const { minX, maxX, minY, maxY, penX, base } = s;

  const out =
    maxX < 0
      ? { left: 0, width: 0, asc: 0, desc: 0 }
      : {
          left: (penX - minX) / SIZE,
          width: (maxX + 1 - minX) / SIZE,
          asc: (base - minY) / SIZE,
          desc: (maxY + 1 - base) / SIZE
        };
  // only trust it once the real primary font is loaded (otherwise it measured the fallback)
  if (isPrimaryFontLoaded(decl)) cache.set(key, out);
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
