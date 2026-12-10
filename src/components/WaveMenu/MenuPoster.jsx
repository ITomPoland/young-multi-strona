// The menu's composition: the five chapters set as one block of type, locked to the layout
// grid (Shift+G / ?grid shows it).
//   - every word's ink (not its glyph box) starts exactly on a column line
//   - wide screens: three lines; the second words of lines 2 and 3 start on the middle column
//     line, so they stand on one vertical; tall screens: one word a line
//   - each size fills whole columns: a word's ink ends on a column line as well (the first
//     line spans every column when the height allows; if not, it gives up whole columns)
//   - the space between lines (cap bottom to cap top) equals the column gutter
//   - the last line's caps stand on the bottom edge of the safe area
// Every word has data-reveal: WaveMenu marks it .is-in when the wave passes it.
import { useLayoutEffect, useRef, useState } from 'react';
import { inkBox, fitToWidth, TITLE_FONT } from '../../lib/inkMetrics';

const FONT = TITLE_FONT; // (700 Antonio: the face WaveMenu's prewarm asks lib/inkMetrics' worker for)

let ctx = null;
const metrics = {};
// a label's real ink (pixel-scanned, see lib/inkMetrics) per 1px of font size, plus the cap
// height and where the baseline sits in a line-height: 1 box (font metrics: how the DOM
// lays the line out)
function ink(s) {
  const key = s.toUpperCase();
  if (metrics[key]) return metrics[key];
  const b = inkBox(key, FONT);
  if (!ctx) ctx = document.createElement('canvas').getContext('2d');
  ctx.font = FONT(1000);
  const h = ctx.measureText('H');
  const out = {
    left: b.left, // >0 when the ink starts left of the pen
    width: b.width,
    cap: inkBox('H', FONT).asc,
    base: (1 - (h.fontBoundingBoxAscent + h.fontBoundingBoxDescent) / 1000) / 2 + h.fontBoundingBoxAscent / 1000
  };
  if (document.fonts?.check(FONT(1000))) metrics[key] = out;
  return out;
}

// lines of [id, first column]; n = column count (spans: the size groups in fit())
const wideRows = (n) => [
  [['nowa-piosenka', 0]],
  [
    ['albumy', 0],
    ['o-mnie', n / 2]
  ],
  [
    ['merch', 0],
    ['kontakt', n / 2]
  ]
];
const tallRows = () => ['nowa-piosenka', 'albumy', 'o-mnie', 'merch', 'kontakt'].map((id) => [[id, 0]]);

export default function MenuPoster({ items, currentId, onPick, onLayout, vw, vh }) {
  const boxRef = useRef(null);
  const gutterRef = useRef(null);
  const [placed, setPlaced] = useState([]);
  const labelOf = Object.fromEntries(items.map((i) => [i.id, i.label]));

  useLayoutEffect(() => {
    const box = boxRef.current;
    let alive = true;
    const fit = () => {
      // (the fonts' promise can land after the poster is gone: the prewarm copy unmounts fast)
      if (!alive || !gutterRef.current) return;
      const W = box.clientWidth;
      const H = box.clientHeight;
      const g = gutterRef.current.getBoundingClientRect().width;
      const n = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--grid-cols'), 10) || 4;
      const col = (W - (n - 1) * g) / n;
      const colX = (c) => c * (col + g);
      const spanW = (s) => s * col + (s - 1) * g;
      const rows = vw / vh < 0.8 || n < 8 ? tallRows() : wideRows(n);

      // A size group: lines that share one font size (lines 2 and 3 of the wide block, so
      // their second words stand on the same vertical) and a span in whole columns. A
      // group's size makes its widest word exactly as wide as the span, so the ink ends on
      // a column line too.
      const groups =
        rows.length === 3
          ? [
              { rows: [0], s: n },
              { rows: [1, 2], s: n / 2 }
            ]
          : rows.map((_, r) => ({ rows: [r], s: n }));
      const fsOf = (gp) =>
        Math.min(...gp.rows.flatMap((r) => rows[r].map(([id]) => spanW(gp.s) / ink(labelOf[id]).width)));
      const cap = ink('H').cap;
      const gaps = g * (rows.length - 1);
      const height = () => groups.reduce((h, gp) => h + gp.rows.length * fsOf(gp) * cap, 0) + gaps;
      // too tall for the safe area: the biggest type gives up one column at a time
      while (height() > H) {
        const big = groups.filter((gp) => gp.s > 1).sort((a, b) => fsOf(b) - fsOf(a))[0];
        if (!big) break;
        big.s -= 1;
      }
      const k = Math.min(1, (H - gaps) / (height() - gaps)); // (only if even one column is too big)
      const fs = [];
      for (const gp of groups) {
        let f = Math.round(fsOf(gp) * k * 100) / 100;
        if (k === 1) {
          // the group's widest word, fitted at its real size so its ink ends on the line
          const words = gp.rows.flatMap((r) => rows[r].map(([id]) => labelOf[id].toUpperCase()));
          const widest = words.reduce((a, b) => (inkBox(b, FONT).width > inkBox(a, FONT).width ? b : a));
          f = fitToWidth(widest, FONT, spanW(gp.s));
        }
        for (const r of gp.rows) fs[r] = f;
      }

      // stack from the bottom: caps on the safe area's bottom edge, a gutter between lines
      const out = [];
      let baseline = H;
      for (let r = rows.length - 1; r >= 0; r--) {
        for (const [id, c] of rows[r]) {
          const left = inkBox(labelOf[id].toUpperCase(), FONT, fs[r]).left;
          out.push({ id, fs: fs[r], left: colX(c) + left * fs[r], top: baseline - ink(labelOf[id]).base * fs[r] });
        }
        baseline -= fs[r] * inkBox('H', FONT, fs[r]).asc + g;
      }
      // Visual top-to-bottom, left-to-right DOM order so keyboard Tab matches reading order
      out.sort((a, b) => a.top - b.top || a.left - b.left);
      setPlaced(out);
    };
    fit();
    document.fonts?.load(FONT(1000)).then(fit);
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    return () => {
      alive = false;
      ro.disconnect();
    };
    // re-fit when viewport or language (items) changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vw, vh, items]);

  // the wave needs the words' new positions (when they appear, after a resize)
  useLayoutEffect(() => {
    if (placed.length) onLayout?.();
  }, [placed, onLayout]);

  return (
    <div className="wm-poster" ref={boxRef}>
      <span className="wm-poster__gutter" ref={gutterRef} aria-hidden="true" />
      {placed.map(({ id, fs, left, top }) => {
        const current = currentId === id;
        return (
          <button
            key={id}
            type="button"
            className={`wm-item${current ? ' is-current' : ''}`}
            data-reveal=""
            style={{ left, top, fontSize: fs }}
            onClick={() => onPick(items.find((i) => i.id === id))}
            aria-current={current ? 'location' : undefined}
          >
            <span className="wm-item__mask">
              <span className="wm-item__text">{labelOf[id]}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
