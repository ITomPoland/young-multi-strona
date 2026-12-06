// UI sounds by delegation: one listener for the whole page instead of a handler per button.
// Hover: mouse only (a touch has no hover), once per element, throttled, quiet, and only when
// the pointer moves onto it (scrolling a button under a resting pointer is not a hover). Click: any
// button / link. Elements that make their own sound (the sound toggle, the teletext page) or
// should stay silent carry data-sfx="off" (on themselves or an ancestor).
const SEL = 'a[href], button, [role="button"], summary, label[for]';
const HOVER_GAP_MS = 70;

export function installUiSounds(play) {
  let lastEl = null;
  let lastT = 0;
  let movedT = 0; // the pointer itself moved (not the page scrolling a button under a resting pointer)
  const move = () => {
    movedT = performance.now();
  };
  const target = (e) => {
    const el = e.target?.closest?.(SEL);
    if (!el || el.closest('[data-sfx="off"]') || el.disabled) return null;
    return el;
  };
  const over = (e) => {
    if (e.pointerType && e.pointerType !== 'mouse') return;
    const el = target(e);
    if (!el || el === lastEl) return;
    lastEl = el;
    const t = performance.now();
    if (t - movedT > 120 || t - lastT < HOVER_GAP_MS) return;
    lastT = t;
    play('ui-hover', { bus: 'ui', gain: 0.35, jitter: 0.5, max: 2 });
  };
  const out = (e) => {
    if (lastEl && !lastEl.contains(e.relatedTarget)) lastEl = null;
  };
  const click = (e) => {
    if (!target(e)) return;
    play('ui-click', { bus: 'ui', gain: 0.6, jitter: 0.4, max: 3 });
  };
  document.addEventListener('pointermove', move, { capture: true, passive: true });
  document.addEventListener('pointerover', over, { capture: true, passive: true });
  document.addEventListener('pointerout', out, { capture: true, passive: true });
  document.addEventListener('click', click, { capture: true, passive: true });
  return () => {
    document.removeEventListener('pointermove', move, { capture: true });
    document.removeEventListener('pointerover', over, { capture: true });
    document.removeEventListener('pointerout', out, { capture: true });
    document.removeEventListener('click', click, { capture: true });
  };
}
