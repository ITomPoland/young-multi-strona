// UI sounds by delegation: one listener for the whole page.
// Hover: Lusion/Igloo-style feather-quiet velvet whisper (ui-hover, 3-variant shuffle bag, panned to pointer X).
// Click: dry matte ceramic tactile click (ui-click, subtly panned to pointer X) + Overworld 200ms post-click hover mute.
import { spatialState } from './spatialBridge';

const SEL = 'a[href], button, [role="button"], summary, label[for]';
const HOVER_GAP_MS = 90;
const POST_CLICK_MUTE_MS = 200;

export function installUiSounds(play, synth) {
  let lastEl = null;
  let lastT = 0;
  let movedT = 0;
  let hoverMuteUntil = 0;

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
    if (t < hoverMuteUntil || t - movedT > 140 || t - lastT < HOVER_GAP_MS) return;
    lastT = t;
    const pan = e.clientX ? ((e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1) * 0.5 : spatialState.pointerPan * 0.5;
    if (!play('ui-hover', { bus: 'ui', pan, gain: 0.72, jitter: 0.14, max: 2 })) {
      synth.hover?.(pan);
    }
  };
  const out = (e) => {
    if (lastEl && !lastEl.contains(e.relatedTarget)) lastEl = null;
  };
  const click = (e) => {
    if (!target(e)) return;
    // Overworld pattern: suppress stray hover ticks for 200ms after click while UI/modals transition
    hoverMuteUntil = performance.now() + POST_CLICK_MUTE_MS;
    const pan = e.clientX ? ((e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1) * 0.35 : 0;
    play('ui-click', { bus: 'ui', pan, gain: 0.68, jitter: 0.22, max: 3 });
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
