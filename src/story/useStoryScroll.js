import { useEffect } from 'react';
import { useMotionValue, useMotionValueEvent, useScroll } from 'framer-motion';
import { jumpTo } from '../lib/scrollLock';

// ---------------------------------------------------------------------
// Stable "1vh in px". CSS `vh` == large viewport on mobile, so it does NOT jump when the
// mobile URL bar shows/hides (window.innerHeight does). We measure a real 100vh element
// so JS and CSS scroll lengths always agree — and when viewport height genuinely changes
// (e.g. rotating a phone portrait <-> landscape), we preserve the current story-vh chapter
// position instead of letting pixel clamping or loop-wrap throw the visitor elsewhere.
// ---------------------------------------------------------------------
const viewportMetrics = { vhPx: typeof window !== 'undefined' ? window.innerHeight / 100 : 9 };

let probe = null;
let lastVh = 0;
let resizingUntil = 0;
let restoreRaf = 0;
const listeners = new Set();

export function isViewportResizing() {
  return performance.now() < resizingUntil;
}

function notifyListeners(vh) {
  listeners.forEach((fn) => fn(vh));
}

function trackScroll() {
  if (isViewportResizing()) return;
  lastVh = window.scrollY / Math.max(viewportMetrics.vhPx, 1);
}

function measure() {
  if (!probe) return;
  const h = probe.getBoundingClientRect().height;
  if (!(h > 0)) return;
  const oldVhPx = viewportMetrics.vhPx;
  const newVhPx = h / 100;
  if (Math.abs(newVhPx - oldVhPx) > 0.25 && lastVh > 0.5) {
    const savedVh = lastVh;
    resizingUntil = performance.now() + 240;
    viewportMetrics.vhPx = newVhPx;
    const targetY = savedVh * newVhPx;
    jumpTo(targetY);
    notifyListeners(savedVh);
    cancelAnimationFrame(restoreRaf);
    restoreRaf = requestAnimationFrame(() => {
      const y2 = savedVh * viewportMetrics.vhPx;
      if (Math.abs(window.scrollY - y2) > 2) jumpTo(y2);
      notifyListeners(savedVh);
    });
  } else {
    viewportMetrics.vhPx = newVhPx;
    trackScroll();
    notifyListeners(lastVh);
  }
}

function ensureProbe() {
  if (probe || typeof document === 'undefined') return;
  probe = document.createElement('div');
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText =
    'position:fixed;top:0;left:0;width:1px;height:100vh;visibility:hidden;pointer-events:none;z-index:-1;';
  document.body.appendChild(probe);
  const h = probe.getBoundingClientRect().height;
  if (h > 0) viewportMetrics.vhPx = h / 100;
  lastVh = window.scrollY / Math.max(viewportMetrics.vhPx, 1);
  window.addEventListener('scroll', trackScroll, { passive: true });
  window.addEventListener('resize', measure);
  window.addEventListener('orientationchange', measure);
}

function useViewportProbe() {
  useEffect(() => {
    ensureProbe();
  }, []);
}

// Scroll position expressed in story-vh (story starts at the top of the page)
export function scrollToStoryVh(scrollY) {
  return scrollY / Math.max(viewportMetrics.vhPx, 1);
}

export function storyVhToScroll(vh) {
  return vh * viewportMetrics.vhPx;
}

// MotionValue<number>: current scroll in story-vh. Cheap, no React re-renders.
export function useStoryVh() {
  useViewportProbe();
  const { scrollY } = useScroll();
  const storyVh = useMotionValue(typeof window !== 'undefined' ? scrollToStoryVh(window.scrollY) : 0);

  useMotionValueEvent(scrollY, 'change', (v) => {
    const vh = isViewportResizing() ? lastVh : scrollToStoryVh(v);
    if (!isViewportResizing()) lastVh = vh;
    storyVh.set(vh);
  });

  useEffect(() => {
    const onResizeVh = (vh) => storyVh.set(vh);
    listeners.add(onResizeVh);
    return () => listeners.delete(onResizeVh);
  }, [storyVh]);

  return storyVh;
}
