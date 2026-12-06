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
// UI audio state mirrored outside the engine so mute/unmute (or enabling sound while
// an overlay/menu/seek is already active) never leaves stale filters or loses track state.
const uiState = { albumOpen: false, track: null, menuOpen: false, seeking: false };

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
  if (on) loadEngine().then((m) => m.setOn(true, { fromToggle: true, albumState: uiState }));
  else engine?.setOn(false, { fromToggle: true });
}

export const toggleSound = () => setSoundOn(!isSoundOn());

// cues from the interface (no-ops while the engine is not loaded or sound is off)
export function sfx(name, opts) {
  if (engine && isSoundOn()) engine.play(name, opts);
}
export function soundCue(type, data) {
  if (type === 'album') {
    uiState.albumOpen = Boolean(data?.open);
    if (!uiState.albumOpen) uiState.track = null;
    if (engine && !isSoundOn()) engine.syncUiState?.(uiState);
  } else if (type === 'album-track') {
    uiState.track =
      data?.hidden || data?.trackIdx == null
        ? { albumId: data?.albumId ?? null, trackIdx: null, hidden: true }
        : { albumId: data.albumId, trackIdx: data.trackIdx, hidden: false };
    if (engine && !isSoundOn()) engine.syncUiState?.(uiState);
  } else if (type === 'menu') {
    uiState.menuOpen = Boolean(data?.open);
    if (engine && !isSoundOn()) engine.syncUiState?.(uiState);
  } else if (type === 'seek-start') {
    uiState.seeking = true;
    if (engine && !isSoundOn()) engine.syncUiState?.(uiState);
  } else if (type === 'seek-end') {
    uiState.seeking = false;
    if (engine && !isSoundOn()) engine.syncUiState?.(uiState);
  }
  if (engine && isSoundOn()) engine.cue(type, data);
}
export function getSoundLevel() {
  return engine && isSoundOn() ? engine.level() : 0;
}

// The engine's chunk is fetched while the boot's sound gate is up (Preloader), so a pick of
// "Z dźwiękiem" finds it in memory: its set-up (the graph, the rooms' reverb impulses, ~0.1 s
// of main thread on a 2-core laptop) then runs during the gate's confirm blink, before PLAY,
// and never on the hero's first frames (it used to land right on them, the chunk still loading).
export function prefetchEngine() {
  loadEngine().catch(() => {
    loading = null;
  });
}

// Start the engine IMMEDIATELY when the user picks "Z dźwiękiem" in the boot gate
// (simultaneously with the cassette insert sound — zero 1.7s post-PLAY silence!).
// (in its own task: the click's own work, the AudioContext, is painted first)
function startIfOn() {
  if (started) return;
  if (!isSoundOn()) return;
  started = true;
  listeners.forEach((f) => f(true));
  if (engine) engine.setOn(true, { instant: true, albumState: uiState });
  else loadEngine().then((m) => m.setOn(true, { instant: true, albumState: uiState }));
}

if (typeof window !== 'undefined') {
  const onGate = (e) => {
    const on = Boolean(e.detail?.on);
    listeners.forEach((f) => f(on));
    if (on) startIfOn();
  };
  window.addEventListener('ym:sound-gate', onGate);
  if (import.meta.hot) {
    import.meta.hot.dispose(() => window.removeEventListener('ym:sound-gate', onGate));
  }
}

// Fallback on PLAY (e.g. if the boot gate was already passed or skipped)
onHeroPlay(() => {
  listeners.forEach((f) => f(isSoundOn()));
  if (isSoundOn()) startIfOn();
});
