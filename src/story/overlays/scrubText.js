import { useCallback, useEffect, useRef } from 'react';
import { useMotionValueEvent } from 'framer-motion';

// =====================================================================
// Text that comes and goes with the scroll (scrubbed: it plays backwards too). One move per
// chapter, each taken from what happens in that chapter (markup helpers: TextMask.jsx):
//
//  S3  useDebris       the title is debris of the wall blown apart in slow motion: its letters
//                      drift in from the sides, turned and at odd depths, and settle into the
//                      word as the camera lands; on the way out they blow apart again
//  S3  usePixelReveal  the meta resolves out of big pixels, like the dithered world it sits in
//  S6  useScanReveal   a scan line runs down the text and lays it bare (the head is scanned)
//  S7  useTapeReveal   a tape head runs across each line and records it in; on the way out it
//                      wipes it, leaving an echo for a moment
//  (S5's split-flap titles live in AlbumsOverlay; S8's teletext builds itself in teletext.js)
//
// All write styles straight onto the elements (no React renders while scrolling) and respect
// prefers-reduced-motion (then things are simply there or not).
// =====================================================================

const clamp01 = (v) => Math.min(Math.max(v, 0), 1);
const prog = (v, r) => (r ? clamp01((v - r[0]) / (r[1] - r[0])) : 0);
const easeOutCubic = (t) => 1 - (1 - t) ** 3;
const easeInCubic = (t) => t * t * t;
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
// item i of n, staggered across the progress p (each item takes 1, the next starts s later)
const stag = (p, i, n, s) => clamp01(p * (1 + s * (n - 1)) - s * i);
// a fixed pseudo-random number in [0, 1) for (a, b): the same every frame
const rnd = (a, b) => {
  const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// the shared plumbing: (re)measure on mount, font load and resize; apply on every scroll change
function useScrub(ref, storyVh, opts, measure, apply) {
  const o = useRef(opts); // (the latest options, read while scrolling: no re-subscribing)
  o.current = opts;
  const run = useCallback((v) => apply(v, o.current), [apply]);
  useEffect(() => {
    const root = ref.current;
    if (!root) return undefined;
    const redo = () => {
      measure(root, o.current);
      run(storyVh.get());
    };
    redo();
    document.fonts?.ready.then(redo).catch(() => {});
    const ro = new ResizeObserver(redo);
    ro.observe(root);
    return () => ro.disconnect();
  }, [ref, storyVh, measure, run]);
  useMotionValueEvent(storyVh, 'change', run);
}

// ---------------------------------------------------------------- S3: debris

export function useDebris(ref, storyVh, opts) {
  const chars = useRef([]); // [{ el, dx, dy, rot, z, order }]
  const measure = useCallback((root, { seed = 1 }) => {
    const els = [...root.querySelectorAll('[data-ch]')];
    els.forEach((el) => (el.style.transform = 'none'));
    const box = root.getBoundingClientRect();
    const mid = box.left + box.width / 2;
    chars.current = els.map((el, i) => {
      const r = el.getBoundingClientRect();
      const side = Math.sign(r.left + r.width / 2 - mid) || (rnd(seed, i) < 0.5 ? -1 : 1);
      return {
        el,
        // out to its own side (the wall blew outward from the middle), a little up or down
        dx: side * (1 + rnd(seed, i + 10) * 2.6),
        dy: (rnd(seed, i + 20) - 0.5) * 1.6,
        rot: (rnd(seed, i + 30) - 0.5) * 110,
        z: 0.55 + rnd(seed, i + 40) * 0.9, // (nearer or further than the word)
        order: rnd(seed, i + 50) // they don't settle in reading order
      };
    });
  }, []);
  const apply = useCallback((v, { inRange, outRange = null }) => {
    const cs = chars.current;
    if (!cs.length) return;
    const still = reducedMotion();
    const pin = prog(v, inRange);
    const pout = prog(v, outRange);
    cs.forEach(({ el, dx, dy, rot, z, order }) => {
      if (still) {
        el.style.transform = 'none';
        el.style.opacity = pin > 0 && pout < 1 ? '1' : '0';
        return;
      }
      // slow motion: they fly in fast and take their time to settle (each from its own moment)
      const a = easeOutCubic(clamp01(pin * 1.35 - order * 0.35));
      const b = easeInCubic(clamp01(pout * 1.35 - order * 0.35));
      const off = 1 - a + b * 1.6; // (out: further than they came from)
      const s = 1 + (z - 1) * Math.min(off, 1);
      el.style.transform =
        off <= 0.0005
          ? 'none'
          : `translate3d(${(dx * off).toFixed(3)}em, ${(dy * off).toFixed(3)}em, 0) rotate(${(rot * off).toFixed(2)}deg) scale(${s.toFixed(3)})`;
      el.style.opacity = String(Math.min(clamp01(a * 3), 1 - clamp01(b * 1.4)));
    });
  }, []);
  useScrub(ref, storyVh, opts, measure, apply);
}

// ---------------------------------------------------------------- S3: pixels

// the block sizes a line passes through on its way to sharp (SVG filters: <PixelFilters />)
export const PIXEL_STEPS = [14, 10, 7, 5, 3];

export function usePixelReveal(ref, storyVh, opts) {
  const items = useRef([]);
  const measure = useCallback((root) => {
    items.current = [...root.querySelectorAll('[data-px]')];
  }, []);
  const apply = useCallback((v, { inRange, outRange = null, stagger = 0.4 }) => {
    const els = items.current;
    const n = els.length;
    if (!n) return;
    const still = reducedMotion();
    const pin = prog(v, inRange);
    const pout = prog(v, outRange);
    els.forEach((el, i) => {
      const a = stag(pin, i, n, stagger);
      const b = outRange ? stag(pout, n - 1 - i, n, stagger) : 0; // (out: bottom line first)
      const k = b > 0 ? b : 1 - a; // 0 = sharp, 1 = gone
      if (still) {
        el.style.filter = 'none';
        el.style.opacity = k >= 1 ? '0' : '1';
        return;
      }
      if (k <= 0) {
        el.style.filter = 'none';
        el.style.opacity = '1';
      } else if (k >= 1) {
        el.style.opacity = '0';
      } else {
        const step = Math.min(PIXEL_STEPS.length - 1, Math.floor(k * PIXEL_STEPS.length));
        el.style.filter = `url(#px-${PIXEL_STEPS[step]})`;
        el.style.opacity = String(clamp01((1 - k) * 4));
      }
    });
  }, []);
  useScrub(ref, storyVh, opts, measure, apply);
}

// ---------------------------------------------------------------- S6: scan line

export function useScanReveal(ref, storyVh, opts) {
  const line = useRef(null);
  const measure = useCallback((root) => {
    line.current = root.querySelector('[data-scan]');
  }, []);
  const apply = useCallback((v, { inRange, outRange = null }) => {
    const root = ref.current;
    if (!root) return;
    const still = reducedMotion();
    const a = easeInOutCubic(prog(v, inRange));
    const b = easeInOutCubic(prog(v, outRange));
    let top = 0;
    let bottom = 0;
    let at = -1; // the scan line's position (0..1 down the text), -1 = none
    if (still) {
      bottom = a > 0 && b < 1 ? 0 : 100;
    } else if (b > 0) {
      top = b * 100; // out: the scan goes on down and takes the text with it
      at = b < 1 ? b : -1;
    } else {
      bottom = (1 - a) * 100; // in: laid bare from the top down
      at = a > 0 && a < 1 ? a : -1;
    }
    root.style.clipPath = top || bottom ? `inset(${top.toFixed(2)}% -2em ${bottom.toFixed(2)}% -2em)` : 'none';
    if (line.current) {
      line.current.style.opacity = at < 0 ? '0' : String(Math.min(1, Math.sin(Math.PI * at) * 2.5));
      line.current.style.top = `${(Math.max(at, 0) * 100).toFixed(2)}%`;
    }
  }, [ref]);
  useScrub(ref, storyVh, opts, measure, apply);
}

// ---------------------------------------------------------------- S7: tape head

export function useTapeReveal(ref, storyVh, opts) {
  const items = useRef([]); // [{ el, head }]
  const measure = useCallback((root) => {
    items.current = [...root.querySelectorAll('[data-tape]')].map((el) => ({ el, head: el.querySelector('[data-head]') }));
  }, []);
  const apply = useCallback((v, { inRange, outRange = null, stagger = 0.35 }) => {
    const its = items.current;
    const n = its.length;
    if (!n) return;
    const still = reducedMotion();
    const pin = prog(v, inRange);
    const pout = prog(v, outRange);
    its.forEach(({ el, head }, i) => {
      const a = easeInOutCubic(stag(pin, i, n, stagger));
      const b = outRange ? easeInOutCubic(stag(pout, i, n, stagger)) : 0;
      let clip = 'none';
      let at = -1;
      let echo = 0;
      let echoDir = 1;
      if (still) {
        clip = a > 0 && b < 1 ? 'none' : 'inset(0 100% 0 0)';
      } else if (b > 0) {
        // out: the head wipes it from the left; what's left smears to the right for a moment
        clip = b >= 1 ? 'inset(0 100% 0 0)' : `inset(-0.4em -6em -0.4em ${(b * 100).toFixed(2)}%)`;
        at = b < 1 ? b : -1;
        echo = Math.sin(Math.PI * b);
        echoDir = 1;
      } else if (a < 1) {
        // in: the head records it from the left, with the same cyan tape echo trailing into place
        clip = a <= 0 ? 'inset(0 100% 0 0)' : `inset(-0.4em ${((1 - a) * 100).toFixed(2)}% -0.4em -6em)`;
        at = a > 0 ? a : -1;
        echo = a > 0 ? Math.sin(Math.PI * a) : 0;
        echoDir = -1;
      }
      el.style.clipPath = clip;
      el.style.textShadow = echo > 0.01
        ? [1, 2, 3].map((k) => `${(echoDir * k * 0.45 * echo).toFixed(3)}em 0 0 rgba(140, 217, 242, ${((0.42 - k * 0.12) * echo).toFixed(3)})`).join(', ')
        : '';
      if (head) {
        head.style.opacity = at < 0 ? '0' : '1';
        head.style.left = `${(Math.max(at, 0) * 100).toFixed(2)}%`;
      }
    });
  }, []);
  useScrub(ref, storyVh, opts, measure, apply);
}
