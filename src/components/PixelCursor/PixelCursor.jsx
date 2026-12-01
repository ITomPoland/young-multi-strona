// A bitmap cursor: a pixel arrow, and a pixel hand over anything you can click, drawn as
// pixel art (whole device pixels, so it stays sharp at any screen scale). It replaces the
// system cursor only on a real mouse (pointer: fine + hover); on touch it never mounts.
// It follows the pointer 1:1, no easing. With prefers-reduced-motion the hand does not
// press down on click.
import { useEffect, useRef, useState } from 'react';
import './PixelCursor.css';

// '#' outline, 'o' fill, '.' clear
const ARROW = {
  hot: [0, 0],
  rows: [
    '#...........',
    '##..........',
    '#o#.........',
    '#oo#........',
    '#ooo#.......',
    '#oooo#......',
    '#ooooo#.....',
    '#oooooo#....',
    '#ooooooo#...',
    '#oooooooo#..',
    '#ooooo#####.',
    '#oo#oo#.....',
    '#o#.#oo#....',
    '##..#oo#....',
    '#....#oo#...',
    '.....#oo#...',
    '......##....'
  ]
};

const HAND = {
  hot: [5, 0],
  rows: [
    '.....##..........',
    '....#oo#.........',
    '....#oo#.........',
    '....#oo#.........',
    '....#oo###.......',
    '....#oo#oo###....',
    '....#oo#oo#oo###.',
    '.##.#oo#oo#oo#oo#',
    '#oo##oo#oo#oo#oo#',
    '#ooo#ooooooooooo#',
    '#ooooooooooooooo#',
    '.#oooooooooooooo#',
    '.#oooooooooooooo#',
    '..#ooooooooooooo#',
    '..#oooooooooooo#.',
    '...#oooooooooo#..',
    '...############..'
  ]
};

const COLORS = { '#': '#0a0a0a', o: '#f4f4f0' };

// Things that take a click. Selectors from the site's own CSS that set cursor: pointer are
// added at runtime, plus anything with an inline cursor: pointer (the 3D teletext page).
const BASE_CLICKABLE =
  'a[href], button:not(:disabled), [role="button"], [role="link"], label[for], select, summary, input[type="checkbox"], input[type="radio"], input[type="submit"], input[type="button"]';

function pointerSelectorsFromCss() {
  const found = new Set();
  for (const sheet of document.styleSheets) {
    let rules;
    try {
      rules = sheet.cssRules;
    } catch {
      continue; // cross-origin sheet (fonts)
    }
    const walk = (list) => {
      for (const rule of list) {
        if (rule.cssRules && !rule.selectorText) walk(rule.cssRules);
        else if (rule.style?.cursor === 'pointer' && rule.selectorText) {
          for (const s of rule.selectorText.split(',')) {
            const sel = s.replace(/::?(before|after|placeholder|selection|marker)\b/g, '').trim();
            if (!sel) continue;
            try {
              document.querySelector(sel);
              found.add(sel);
            } catch {
              /* a selector the browser can't match on elements */
            }
          }
        }
      }
    };
    walk(rules);
  }
  return [...found];
}

function paint(canvas, sprite, scale) {
  const h = sprite.rows.length;
  const w = sprite.rows[0].length;
  canvas.width = w * scale.px;
  canvas.height = h * scale.px;
  canvas.style.width = `${(w * scale.px) / scale.dpr}px`;
  canvas.style.height = `${(h * scale.px) / scale.dpr}px`;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = COLORS[sprite.rows[y][x]];
      if (!c) continue;
      ctx.fillStyle = c;
      ctx.fillRect(x * scale.px, y * scale.px, scale.px, scale.px);
    }
  }
}

const FINE = '(hover: hover) and (pointer: fine)';

export default function PixelCursor() {
  const [enabled, setEnabled] = useState(() => typeof window !== 'undefined' && window.matchMedia(FINE).matches);
  const rootRef = useRef(null);
  const arrowRef = useRef(null);
  const handRef = useRef(null);

  useEffect(() => {
    const mq = window.matchMedia(FINE);
    const on = () => setEnabled(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  useEffect(() => {
    if (!enabled) return undefined;
    const root = rootRef.current;
    const html = document.documentElement;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

    // one art pixel = a whole number of device pixels. How many follows the screen: ~1 css px
    // on a small laptop / tablet (the system cursor's size), 2 on a desktop, 3 on a big
    // monitor or TV (the frame measured like a 16:9 picture, so ultrawide does not count)
    const scale = { dpr: 1, px: 0 };
    let hot = { arrow: ARROW.hot, hand: HAND.hot };
    const cssPerArt = () => {
      const frame = Math.min(window.innerWidth, (window.innerHeight * 16) / 9);
      return Math.min(Math.max(frame / 900, 1), 3);
    };
    const repaint = () => {
      const dpr = window.devicePixelRatio || 1;
      const px = Math.max(1, Math.round(cssPerArt() * dpr));
      if (px === scale.px && dpr === scale.dpr) return;
      scale.dpr = dpr;
      scale.px = px;
      paint(arrowRef.current, ARROW, scale);
      paint(handRef.current, HAND, scale);
      const u = scale.px / scale.dpr;
      root.style.setProperty('--art-px', `${u}px`);
      hot = { arrow: [ARROW.hot[0] * u, ARROW.hot[1] * u], hand: [HAND.hot[0] * u, HAND.hot[1] * u] };
    };
    repaint();
    const dprMq = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    dprMq.addEventListener('change', repaint);
    window.addEventListener('resize', repaint, { passive: true });

    let clickable = BASE_CLICKABLE;
    let sheetCount = -1;
    const refreshSelectors = () => {
      if (document.styleSheets.length === sheetCount) return;
      sheetCount = document.styleSheets.length;
      const extra = pointerSelectorsFromCss();
      clickable = [BASE_CLICKABLE, ...extra].join(', ');
    };
    refreshSelectors();

    const isClickable = (el) => {
      if (!el || el.nodeType !== 1) return false;
      if (el.closest(clickable)) return true;
      for (let n = el, i = 0; n && i < 6; n = n.parentElement, i++) if (n.style?.cursor === 'pointer') return true;
      return false;
    };

    html.classList.add('has-pixel-cursor');

    let x = -100;
    let y = -100;
    let hand = false;
    let raf = 0;
    let lastTarget = null;
    const render = () => {
      raf = 0;
      const h = hand ? hot.hand : hot.arrow;
      root.style.transform = `translate3d(${x - h[0]}px, ${y - h[1]}px, 0)`;
    };
    const setHand = (v) => {
      if (v === hand) return;
      hand = v;
      root.classList.toggle('is-hand', v);
    };
    const onMove = (e) => {
      if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') {
        root.classList.add('is-hidden');
        return;
      }
      x = e.clientX;
      y = e.clientY;
      root.classList.remove('is-hidden');
      if (e.target !== lastTarget) {
        lastTarget = e.target;
        refreshSelectors();
        setHand(isClickable(e.target));
      } else if (e.target?.style?.cursor === 'pointer' || hand) {
        // 3D hot spots change the canvas cursor without changing the target
        setHand(isClickable(e.target));
      }
      if (!raf) raf = requestAnimationFrame(render);
    };
    const onDown = (e) => {
      if (e.pointerType === 'touch') {
        root.classList.add('is-hidden');
        return;
      }
      if (!reduce.matches) root.classList.add('is-down');
    };
    const onUp = () => root.classList.remove('is-down');
    const onLeave = (e) => {
      if (!e.relatedTarget) root.classList.add('is-hidden');
    };
    // the menu overlay appears under a still mouse: re-check what is under it
    const recheck = () => {
      const el = document.elementFromPoint(x, y);
      lastTarget = el;
      setHand(isClickable(el));
    };
    const onClick = () => requestAnimationFrame(() => setTimeout(recheck, 30));

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onDown, { passive: true });
    window.addEventListener('pointerup', onUp, { passive: true });
    window.addEventListener('click', onClick, { passive: true });
    document.addEventListener('mouseout', onLeave);
    return () => {
      cancelAnimationFrame(raf);
      html.classList.remove('has-pixel-cursor');
      dprMq.removeEventListener('change', repaint);
      window.removeEventListener('resize', repaint);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('click', onClick);
      document.removeEventListener('mouseout', onLeave);
    };
  }, [enabled]);

  if (!enabled) return null;
  return (
    <div className="pixel-cursor is-hidden" ref={rootRef} aria-hidden="true">
      <canvas className="pixel-cursor__arrow" ref={arrowRef} />
      <canvas className="pixel-cursor__hand" ref={handRef} />
    </div>
  );
}
