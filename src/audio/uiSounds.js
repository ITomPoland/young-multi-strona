// UI sounds by delegation: one listener for the whole page.
// Hover: feather-quiet procedural crystalline tick (stereo-panned to pointer X, mouse only).
// Click: dry matte ceramic tactile click (ui-click, subtly panned to pointer X).
import { spatialState } from './spatialBridge';

const SEL = 'a[href], button, [role="button"], summary, label[for]';
const HOVER_GAP_MS = 85;

export function installUiSounds(play, synth) {
  let lastEl = null;
  let lastT = 0;
  let movedT = 0;
  const move = (e) => {
    movedT = performance.now();
    if (e.clientX != null) spatialState.pointerPan = (e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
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
    const pan = e.clientX ? (e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1 : spatialState.pointerX;
    synth.hover(pan);
  };
  const out = (e) => {
    if (lastEl && !lastEl.contains(e.relatedTarget)) lastEl = null;
  };
  const click = (e) => {
    if (!target(e)) return;
    const pan = e.clientX ? ((e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1) * 0.35 : 0;
    play('ui-click', { bus: 'ui', pan, gain: 0.55, jitter: 0.35, max: 3 });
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
