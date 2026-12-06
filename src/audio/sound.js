// =====================================================================
// THE SOUND SWITCH: the only audio module in the main bundle (a few hundred bytes). It knows
// whether the visitor wants sound (the boot's gate: window.__sound, then the header toggle; kept
// in localStorage + sessionStorage 'ym-sound') and forwards cues to the engine, which is its own
// chunk (engine.js) and only loads after PLAY, in idle time, and only if sound is on.
// Everything here is a no-op until then: no file, no context, no error.
// =====================================================================
import { onHeroPlay } from '../story/storyReady';

const KEY = 'ym-sound';
const listeners = new Set();
let engine = null; // the loaded module
let loading = null;
let started = false;

function stored() {
  try {
    const v = sessionStorage.getItem(KEY) ?? localStorage.getItem(KEY);
    return v === '1';
  } catch {
    return false;
  }
}

export function isSoundOn() {
  return window.__sound ? Boolean(window.__sound.on) : stored();
}

export function subscribeSound(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function loadEngine() {
  if (!loading) {
    loading = import('./engine.js').then((m) => {
      engine = m;
      return m;
    });
  }
  return loading;
}

const idle = (f, timeout = 1500) =>
  window.requestIdleCallback ? window.requestIdleCallback(f, { timeout }) : setTimeout(f, 200);

// From a user gesture only (the toggle's click, the M key): it may create / resume the context.
export function setSoundOn(on) {
  window.__sound = { on };
  try {
    sessionStorage.setItem(KEY, on ? '1' : '0');
    localStorage.setItem(KEY, on ? '1' : '0');
  } catch {
    /* private mode */
  }
  if (on) {
    // the context must be created / resumed inside the gesture (Safari, iOS), before the chunk loads
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC && !window.__audioCtx) window.__audioCtx = new AC();
      window.__audioCtx?.resume?.();
      if (navigator.audioSession) navigator.audioSession.type = 'playback';
    } catch {
      /* no audio: stay silent */
    }
  }
  listeners.forEach((f) => f(on));
  if (on) loadEngine().then((m) => m.setOn(true, { fromToggle: true }));
  else engine?.setOn(false, { fromToggle: true });
}

export const toggleSound = () => setSoundOn(!isSoundOn());

// cues from the interface (no-ops while the engine is not loaded or sound is off)
export function sfx(name, opts) {
  if (engine && isSoundOn()) engine.play(name, opts);
}
export function soundCue(type, data) {
  if (engine && isSoundOn()) engine.cue(type, data);
}
export function getSoundLevel() {
  return engine && isSoundOn() ? engine.level() : 0;
}

// PLAY: the gate's choice is known. Start the engine a little after the hero's first seconds,
// in idle time, so nothing lands on the frames where Multi starts moving.
onHeroPlay(() => {
  if (started) return;
  started = true;
  listeners.forEach((f) => f(isSoundOn()));
  if (!isSoundOn()) return;
  setTimeout(() => idle(() => loadEngine().then((m) => m.setOn(true))), 1400);
});
