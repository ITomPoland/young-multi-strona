// YOUNG / MULTI lockup drawn into a canvas, composited by the story's compositor pass.
// The texture covers the screen 1:1, so the lockup is laid out in screen px on the layout
// grid (index.css; Shift+G / ?grid shows it) and scaled into the canvas:
//   - each word's ink (not its glyph box) starts and ends on column lines, on spans that
//     are symmetric about the centre (Multi stands in the middle of the frame)
//   - landscape: MULTI is always one column narrower each side than YOUNG (the same span
//     looked uneven: YOUNG's Y opens wide at the top, MULTI's M stands square, so equal
//     ink widths read as MULTI being the wider word); portrait: the same span
//   - between the two words (ink to ink): one gutter
//   - behind Multi (landscape): the pair is as big as the frame allows (full width when the
//     height lets it), centred in the room between the header row (the logo mark's top) and
//     the bottom of the safe area; on 16:9 / 16:10 it fills that room, so YOUNG's top stays
//     level with the logo mark
//   - in front of Multi (portrait, phones held either way): low over his body, above the
//     scroll cue, kept inside the safe area

import { readGrid, colX, spanW } from '../../lib/gridMetrics';
import { inkBox, fitToWidth } from '../../lib/inkMetrics';

// Portrait / narrow screens put the typography IN FRONT of Multi (he fills the frame there),
// landscape keeps it sandwiched BEHIND him.
const TEXT_FRONT_MAX_ASPECT = 1.0;
// Phones in landscape are still phones: Multi fills the frame there too.
const PHONE_SHORT_SIDE_PX = 500;
export const isTextFront = (w, h) =>
  w / Math.max(h, 1) < TEXT_FRONT_MAX_ASPECT || Math.min(w, h) <= PHONE_SHORT_SIDE_PX;

const YOUNG_FONT = (px) => `700 ${px}px "Antonio", sans-serif`;
const MULTI_FONT = (px) => `400 ${px}px "Bernoru", "Antonio", sans-serif`;

export function renderTypographyCanvas(width, height, grid = readGrid()) {
  const canvas = document.createElement('canvas');
  const aspect = Math.max(width / Math.max(height, 1), 0.42);
  const cw = 2048;
  const ch = Math.max(768, Math.round(cw / aspect));
  canvas.width = cw;
  canvas.height = ch;

  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.clearRect(0, 0, cw, ch);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  // real ink boxes (pixel-scanned, see lib/inkMetrics), per 1px of font size
  const ink = (text, font) => {
    const b = inkBox(text, font);
    return { left: b.left, w: b.width, asc: b.asc, desc: b.desc };
  };
  const Y = ink('YOUNG', YOUNG_FONT);
  const M = ink('MULTI', MULTI_FONT);

  const n = grid.cols;
  const g = grid.gutter;
  const safeH = grid.bottom - grid.top;
  const pair = (sY, sM) => {
    const fy = spanW(grid, sY) / Y.w;
    const fm = spanW(grid, sM) / M.w;
    return { sY, sM, fy, fm, h: fy * (Y.asc + Y.desc) + g + fm * (M.asc + M.desc) };
  };

  // the same test as the compositor's layer order (isTextFront): type in front of Multi sits
  // low over his body, type behind him stands in the middle of the frame
  const front = isTextFront(width, height);
  let lock;
  let top;
  if (front && aspect >= TEXT_FRONT_MAX_ASPECT) {
    // a phone turned sideways: in front of Multi, so low over his body like on a phone held
    // upright, above the scroll cue, as wide as the short frame allows (never under the header)
    const cue = document.querySelector('.tt-hero-bar')?.getBoundingClientRect().height || 28;
    const floor = grid.bottom - cue - g;
    const cap = Math.min(floor - grid.top, height * 0.46);
    for (let s = n - (n % 2); s >= 2 && !lock; s -= 2) {
      const p = pair(s, Math.max(2, s - 2));
      if (p.h <= cap) lock = p;
    }
    if (!lock) {
      const p = pair(2, 2);
      const k = (cap - g) / (p.h - g);
      lock = { ...p, fy: p.fy * k, fm: p.fm * k, h: cap, k };
    }
    top = Math.max(floor - lock.h, grid.top);
  } else if (front) {
    // === STACKED POSTER LOCKUP (phones, tablets in portrait): over Multi's body ===
    // (his face is in the upper third on portrait crops); never taller than ~30% of the screen
    lock = pair(n, n);
    const cap = Math.min(safeH, height * 0.3);
    if (lock.h > cap) {
      for (let s = n - 2; s >= 2; s -= 2) {
        lock = pair(s, s);
        if (lock.h <= cap) break;
      }
    }
    // Fluid anchor: 0.42 aspect (tall phone) -> block centre at 66%; 1.0 (square) -> 58%
    const t = Math.min(Math.max((aspect - 0.42) / 0.58, 0), 1);
    const centerY = height * (0.66 - 0.08 * t);
    top = Math.min(Math.max(centerY - lock.h / 2, grid.top), grid.bottom - lock.h);
  } else {
    // === LANDSCAPE LOCKUP (behind Multi): the biggest pair of spans that fits between the
    //     header row's top line (the logo mark's top) and the bottom of the safe area ===
    const top0 = grid.inkTop ?? grid.top;
    const roomH = grid.bottom - top0;
    for (let sY = n - (n % 2); sY >= 2 && !lock; sY -= 2) {
      const p = pair(sY, Math.max(2, sY - 2));
      if (p.h <= roomH) lock = p;
    }
    if (!lock) {
      // (a tiny, very wide window: even two columns are too tall)
      const p = pair(2, 2);
      const k = (roomH - g) / (p.h - g);
      lock = { ...p, fy: p.fy * k, fm: p.fm * k, h: roomH, k };
    }
    // in the middle of the room the frame leaves: on 16:9 / 16:10 the pair fills it, so YOUNG's
    // cap line still sits on the header row; near-square screens no longer leave the bottom
    // half empty (what is left over is split above and below)
    top = top0 + Math.max(0, roomH - lock.h) * 0.5;
  }

  // screen px -> canvas px. The words are fitted again at the size they are drawn in the
  // canvas (glyph advances round to whole pixels), so their ink ends on the column lines
  const sx = cw / Math.max(width, 1);
  const sy = ch / Math.max(height, 1);
  const fyC = lock.k ? lock.fy * sx : fitToWidth('YOUNG', YOUNG_FONT, spanW(grid, lock.sY) * sx);
  const fmC = lock.k ? lock.fm * sx : fitToWidth('MULTI', MULTI_FONT, spanW(grid, lock.sM) * sx);
  const y = inkBox('YOUNG', YOUNG_FONT, fyC);
  const m = inkBox('MULTI', MULTI_FONT, fmC);
  const youngX = colX(grid, (n - lock.sY) / 2) * sx + y.left * fyC;
  const multiX = colX(grid, (n - lock.sM) / 2) * sx + m.left * fmC;
  const youngBase = top * sy + y.asc * fyC;
  const multiBase = youngBase + y.desc * fyC + g * sy + m.asc * fmC;

  ctx.font = YOUNG_FONT(fyC);
  ctx.fillText('YOUNG', youngX, youngBase);
  ctx.font = MULTI_FONT(fmC);
  ctx.fillText('MULTI', multiX, multiBase);

  return canvas;
}
