// The pixel scan behind lib/inkMetrics' inkBox, shared with its worker (lib/ink.worker.js) so
// the page and the worker run the very same code: a text drawn into a 2D canvas, its ink found.

// draws `text` with its pen at (penX, base) on a w x h canvas and finds its ink (alpha >= half);
// `hash`: also a checksum of every pixel (the page compares one scan with the worker's)
function scanInk(canvas, ctx, decl, text, penX, base, w, h, hash) {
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
  let sum = 0;
  if (hash) for (let i = 0; i < px.length; i++) sum = (Math.imul(sum, 31) + px[i]) | 0;
  return { minX, maxX, minY, maxY, penX, base, clipped, sum };
}

// inkBox's measurement of `text` set in `decl` (its size SIZE px), per 1px of font size.
// `hash`: returns { out, sum } instead (sum: the checksum of the scan the box came from)
export function measureInk(canvas, ctx, decl, text, SIZE, hash = false) {
  ctx.font = decl;
  // The canvas is cut to measureText's own (padded, ~0.6% loose) box plus a margin, not to
  // generous fixed proportions: the scan reads ~3x fewer pixels (it was ~1.5 s of the boot on
  // a 2-core laptop). The pen stays on whole pixels, so the glyphs rasterise exactly as before;
  // if any ink touches the edge the old full-size canvas measures it instead.
  const tm = ctx.measureText(text);
  const m = Math.ceil(SIZE * 0.03) + 4;
  const tight = scanInk(
    canvas,
    ctx,
    decl,
    text,
    Math.ceil(Math.max(tm.actualBoundingBoxLeft, 0)) + m,
    Math.ceil(Math.max(tm.actualBoundingBoxAscent, 0)) + m,
    Math.ceil(Math.max(tm.actualBoundingBoxLeft, 0) + Math.max(tm.actualBoundingBoxRight, tm.width)) + m * 2,
    Math.ceil(Math.max(tm.actualBoundingBoxAscent, 0) + Math.max(tm.actualBoundingBoxDescent, 0)) + m * 2,
    hash
  );
  let s = tight;
  if (!s || s.clipped) {
    const pad = Math.ceil(SIZE * 0.3) + 4;
    s = scanInk(canvas, ctx, decl, text, pad, Math.round(SIZE * 1.25), Math.ceil(tm.width + pad * 2), Math.ceil(SIZE * 1.7) + 4, hash);
  }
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
  return hash ? { out, sum: s.sum } : out;
}

// Verify the PRIMARY family in `decl` (ignoring comma fallbacks like `, sans-serif`) is
// actually loaded in `fonts` (document.fonts, or a worker's); otherwise `fonts.check()` returns
// true for the fallback and would permanently poison the cache with Arial metrics.
export function primaryFontLoaded(fonts, decl) {
  const afterSize = decl.replace(/^.*?\b\d+(?:\.\d+)?(?:px|rem|em|pt|%)(?:\/[^\s]+)?\s+/i, '');
  const primary = afterSize.split(',')[0].trim();
  const family = primary.replace(/^["']|["']$/g, '').trim().toLowerCase();
  if (!family) return fonts.check(decl);
  for (const face of fonts) {
    if (face.status === 'loaded' && face.family.replace(/^["']|["']$/g, '').trim().toLowerCase() === family) {
      return true;
    }
  }
  return false;
}

// an @font-face src with its url()s made absolute (a worker resolves them against its own URL)
export const absoluteSrc = (src, base) =>
  src.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (_, q, u) => `url("${new URL(u, base).href}")`);
