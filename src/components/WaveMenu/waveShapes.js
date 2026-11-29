// The menu's wave: a shape that grows out of the hamburger. Its edge is a radius that
// changes with the angle (a few sines that drift in time), so it never reads as a circle
// or a wipe. It is drawn with an ordered (Bayer) dither in big pixels, like the site's
// dithered scenes and the teletext page in S8; the words sit on a smooth shape just
// behind the dithered band (blobPath -> clip-path).

const TAU = Math.PI * 2;

// Edge offset (-1..1) of the shape at angle a, time t. Frequencies are high enough that
// the quarter of the shape you see from a corner still has several bumps.
export function edgeNoise(a, t, seed = 0) {
  return (
    0.5 * Math.sin(5 * a + 1.1 * t + seed) +
    0.3 * Math.sin(9 * a - 0.8 * t + seed * 1.7) +
    0.2 * Math.sin(14 * a + 1.9 * t + seed * 2.3)
  );
}

// Distance from (x, y) to the farthest corner of the screen: the shape must pass it.
export function farthestCorner(x, y, w, h) {
  return Math.max(Math.hypot(x, y), Math.hypot(w - x, y), Math.hypot(x, h - y), Math.hypot(w - x, h - y));
}

// A closed smooth path (Catmull-Rom -> cubic Bézier) around (cx, cy).
export function blobPath(cx, cy, R, t, amp, seed = 0, n = 72) {
  if (R <= 0.5) return 'M0 0Z';
  const pts = new Array(n);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const r = R * (1 + amp * edgeNoise(a, t, seed));
    pts[i] = [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  }
  const f = (v) => v.toFixed(1);
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    d +=
      `C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ` +
      `${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return `${d}Z`;
}

// 8x8 Bayer matrix, thresholds 0..1
const BAYER = (() => {
  const m = [
    [0, 32, 8, 40, 2, 34, 10, 42],
    [48, 16, 56, 24, 50, 18, 58, 26],
    [12, 44, 4, 36, 14, 46, 6, 38],
    [60, 28, 52, 20, 62, 30, 54, 22],
    [3, 35, 11, 43, 1, 33, 9, 41],
    [51, 19, 59, 27, 49, 17, 57, 25],
    [15, 47, 7, 39, 13, 45, 5, 37],
    [63, 31, 55, 23, 61, 29, 53, 21]
  ];
  return m.map((row) => row.map((v) => (v + 0.5) / 64));
})();

// colours as little-endian RGBA words (0xAABBGGRR)
const INK = 0xff0b0b0b; // the menu's black
const HALO = 0xff655a3c; // #3c5a65: the hero's dithered teal, a band of pixels ahead of the ink

// Draws the dithered wave into a low-res ImageData (one pixel per cell).
export function drawDither(img, cols, rows, cell, cx, cy, R, t, amp, band) {
  const buf = new Uint32Array(img.data.buffer);
  const ox = cx / cell;
  const oy = cy / cell;
  const bandC = band / cell;
  const Rc = R / cell;
  for (let y = 0; y < rows; y++) {
    const by = BAYER[y & 7];
    const dy = y + 0.5 - oy;
    for (let x = 0; x < cols; x++) {
      const dx = x + 0.5 - ox;
      const d = Math.hypot(dx, dy);
      const edge = Rc * (1 + amp * edgeNoise(Math.atan2(dy, dx), t));
      const v = (edge - d) / bandC + 0.5;
      const th = by[x & 7];
      const i = y * cols + x;
      if (v > th) buf[i] = INK;
      else if (v > th - 0.35) buf[i] = HALO;
      else buf[i] = 0;
    }
  }
}
