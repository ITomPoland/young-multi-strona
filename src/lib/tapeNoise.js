// VHS tracking noise in the site's dither (big pixels, the hero's three tones): bands of random
// heights tear in across the picture, each from its own side at its own moment, a brighter bar
// rolls down like a slipping tape, the head-switching strip glows at the bottom. One low-res
// canvas, one pixel per dither cell. `cov` 0..1 is how much of it is torn in (>1: all of it).
// Used by the tape seek (full cover, components/TapeSeek) and the timeline's search (a few
// bands at high drag speed, components/TapeTimeline).

// little-endian RGBA words: the hero's dither tones (#080A0C, #284650, #C2D6E0)
const C0 = 0xff0c0a08;
const C1 = 0xff504628;
const C2 = 0xffe0d6c2;

const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);

const clamp01 = (v) => Math.min(Math.max(v, 0), 1);

// the bands the noise comes in by: random heights, each with its own moment and side
function makeBands(rows) {
  const out = [];
  let y = 0;
  while (y < rows) {
    const h = 1 + Math.floor(Math.random() * Math.random() * 10);
    out.push({ y0: y, y1: Math.min(rows, y + h), at: Math.random(), left: Math.random() < 0.5, lum: Math.random() * 0.2 - 0.1 });
    y += h;
  }
  return out;
}

export function createTapeNoise(canvas) {
  let cols = 0;
  let rows = 0;
  let ctx = null;
  let img = null;
  let buf = null;
  let bands = [];

  const resize = () => {
    const cell = window.innerWidth < 700 ? 5 : 7;
    cols = Math.ceil(window.innerWidth / cell);
    rows = Math.ceil(window.innerHeight / cell);
    canvas.width = cols;
    canvas.height = rows;
    ctx = canvas.getContext('2d');
    img = ctx.createImageData(cols, rows);
    buf = new Uint32Array(img.data.buffer);
    bands = makeBands(rows);
  };
  resize();

  // t: seconds (drives the rolling bar)
  const draw = (cov, t) => {
    const roll = ((t * 0.85) % 1.3) - 0.15;
    const bottom = rows - Math.max(2, Math.round(rows * 0.035)); // the head-switching strip
    for (const b of bands) {
      // how far across this band is torn in (0..1), from its own side, a ragged edge
      const f = clamp01((cov - b.at * 0.65) / 0.35);
      for (let y = b.y0; y < b.y1; y++) {
        const row = y * cols;
        const edge = f >= 1 ? cols + 1 : f * cols + (Math.random() - 0.5) * cols * 0.05 * (1 - f);
        const yn = y / rows;
        const bar = Math.exp(-((yn - roll) * (yn - roll)) * 60) * 0.42;
        // mostly the dark tone (a display has to read on it), the rolling bar and the
        // head-switching strip at the bottom bright
        const lum = 0.08 + b.lum * 0.6 + bar + (y >= bottom ? 0.34 : 0);
        const firstRow = y === b.y0 && f < 1;
        const by = (y & 3) * 4;
        for (let x = 0; x < cols; x++) {
          const covered = b.left ? x < edge : x > cols - edge;
          if (!covered) {
            buf[row + x] = 0;
            continue;
          }
          const r = Math.random();
          if (firstRow && r < 0.7) {
            buf[row + x] = C2; // the bright tracking line on a band's leading row
            continue;
          }
          const v = lum + (r - 0.5) * 0.5 + (BAYER4[by + (x & 3)] - 0.5) * 0.3;
          buf[row + x] = r > 0.995 ? C2 : v < 0.3 ? C0 : v < 0.64 ? C1 : C2;
        }
      }
    }
    ctx.putImageData(img, 0, 0);
  };

  const clear = () => {
    buf.fill(0);
    ctx.putImageData(img, 0, 0);
  };

  // new bands (a new search looks different)
  const shuffle = () => {
    bands = makeBands(rows);
  };

  return { draw, clear, resize, shuffle };
}
