// =====================================================================
// THE AUDIO ENGINE (its own chunk, loaded by sound.js after PLAY). A small Web Audio graph,
// no library:
//
//   amb ── ambTone (low-pass, follows the scroll speed) ─┐
//   sfx ── sfxComp (tightens the transients when fast) ──┼── fx (shared low-pass: bullet time,
//   music ───────────────────────────────────────────────┘    LOST MEDIA, menu, album, tape seek)
//   ui ─────────────────────────────────────────────────────┐        │
//                                                           master (mute) ── limiter ── meter ── out
//
// (ui skips the fx filter on purpose: the menu muffles the world, not its own buttons.)
// One AudioContext (the boot's window.__audioCtx). Short sounds are decoded whole
// (decodeAudioData), loops are AudioBufferSourceNodes with explicit loopStart / loopEnd, the
// snippets stream through <audio> + MediaElementAudioSourceNode. Files load lazily from the
// manifest (scripts/audio/encode.mjs): the UI set first, then the current chapter ± 1.
// A missing file, a refused decode, no Web Audio at all: everything just stays quiet.
// =====================================================================
import { BUS_GAIN, FX_EVENTS, UI_PRELOAD } from './soundMap';
import { createScrollDriver } from './scrollDriver';
import { installUiSounds } from './uiSounds';

const E = {
  ctx: null,
  on: false,
  graph: null,
  manifest: null,
  fmt: 'webm',
  driver: null,
  uninstallUi: null,
  fxEvents: {}, // event filter states (menu, album, seek): id -> Hz
  fxScroll: 20000, // the scroll's own filter state (driver)
  suspendTimer: 0,
  windVoice: null,
  music: null,
  levelBuf: null
};

const cache = new Map(); // id -> Promise<{ bufs, meta } | null>
const loaded = new Map(); // id -> { bufs, meta } (sync access for the driver)
const voices = new Map(); // id -> Set<voice>
const reversedCache = new WeakMap();
const lastVariant = new Map();
const devLog = []; // dev: what played (window.__ymAudio.log)

// ---------------------------------------------------------------- graph
function buildGraph(ctx) {
  const g = {};
  g.master = ctx.createGain();
  g.master.gain.value = 0;
  // soft limiter: catches the sum, never pumps on normal levels
  g.limiter = ctx.createDynamicsCompressor();
  g.limiter.threshold.value = -4;
  g.limiter.knee.value = 4;
  g.limiter.ratio.value = 16;
  g.limiter.attack.value = 0.002;
  g.limiter.release.value = 0.2;
  g.meter = ctx.createAnalyser();
  g.meter.fftSize = 256;
  g.meter.smoothingTimeConstant = 0.6;
  g.master.connect(g.limiter);
  g.limiter.connect(g.meter);
  g.meter.connect(ctx.destination);

  g.fx = ctx.createBiquadFilter();
  g.fx.type = 'lowpass';
  g.fx.frequency.value = 20000;
  g.fx.Q.value = 0.8;
  g.fx.connect(g.master);

  g.amb = ctx.createGain();
  g.ambTone = ctx.createBiquadFilter();
  g.ambTone.type = 'lowpass';
  g.ambTone.frequency.value = 6000;
  g.ambTone.Q.value = 0.5;
  g.amb.connect(g.ambTone);
  g.ambTone.connect(g.fx);

  g.sfx = ctx.createGain();
  g.sfxComp = ctx.createDynamicsCompressor();
  g.sfxComp.threshold.value = -14;
  g.sfxComp.knee.value = 8;
  g.sfxComp.ratio.value = 3;
  g.sfxComp.attack.value = 0.004;
  g.sfxComp.release.value = 0.18;
  g.sfx.connect(g.sfxComp);
  g.sfxComp.connect(g.fx);

  g.music = ctx.createGain();
  g.music.connect(g.fx);

  g.ui = ctx.createGain();
  g.ui.connect(g.master);

  for (const b of ['amb', 'sfx', 'ui', 'music']) g[b].gain.value = BUS_GAIN[b];
  return g;
}

export const bus = (name) => E.graph?.[name] ?? null;
export const getCtx = () => E.ctx;
export const isOn = () => E.on;

// set an AudioParam smoothly from now (cheap to call every frame: skips tiny changes)
const lastSet = new WeakMap();
export function glide(param, value, tau = 0.1, eps = 0.004) {
  if (!E.ctx || !param) return;
  const prev = lastSet.get(param);
  if (prev !== undefined && Math.abs(prev - value) <= eps * Math.max(1, Math.abs(prev))) return;
  lastSet.set(param, value);
  param.setTargetAtTime(value, E.ctx.currentTime, tau);
}

// freeze a param where it is right now (so a new ramp starts from the real value)
function hold(param, t) {
  if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(t);
  else {
    const v = param.value;
    param.cancelScheduledValues(t);
    param.setValueAtTime(v, t);
  }
  lastSet.delete(param);
}

// ---------------------------------------------------------------- loading
function pickFormat() {
  const a = document.createElement('audio');
  return a.canPlayType('audio/webm; codecs="opus"') ? 'webm' : 'm4a';
}

export function urlOf(id, variant) {
  const m = E.manifest?.sounds?.[id];
  const f = m?.files?.[variant];
  if (!f) return null;
  return `/audio/${id}-${variant}.${E.fmt}?v=${Math.round(f.mtime || 0).toString(36)}`;
}

export function load(id) {
  if (cache.has(id)) return cache.get(id);
  const meta = E.manifest?.sounds?.[id];
  if (!meta || meta.stream || !E.ctx) return Promise.resolve(null);
  const p = Promise.all(
    meta.variants.map((v) => {
      const url = urlOf(id, v);
      if (!url) return null;
      return fetch(url)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status))))
        .then((ab) => new Promise((res, rej) => E.ctx.decodeAudioData(ab, res, rej)))
        .catch(() => null);
    })
  ).then((list) => {
    const bufs = list.filter(Boolean);
    const res = bufs.length ? { bufs, meta } : null;
    if (res) loaded.set(id, res);
    return res;
  });
  cache.set(id, p);
  return p;
}
export const getLoaded = (id) => loaded.get(id) || null;

// one file at a time, in idle time (decoding runs off the main thread; fetching does not)
const queue = [];
let pumping = false;
const idle = (f) => (window.requestIdleCallback ? window.requestIdleCallback(f, { timeout: 1200 }) : setTimeout(f, 50));
export function want(ids, front = false) {
  if (!E.manifest) return;
  for (const id of ids) {
    if (cache.has(id) || queue.includes(id) || !E.manifest.sounds[id]) continue;
    if (front) queue.unshift(id);
    else queue.push(id);
  }
  pump();
}
function pump() {
  if (pumping || !queue.length) return;
  pumping = true;
  idle(() => {
    const id = queue.shift();
    load(id).finally(() => {
      pumping = false;
      pump();
    });
  });
}

// ---------------------------------------------------------------- buffers
export function reversedOf(buf) {
  let r = reversedCache.get(buf);
  if (r) return r;
  r = E.ctx.createBuffer(buf.numberOfChannels, buf.length, buf.sampleRate);
  const n = buf.length;
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const s = buf.getChannelData(c);
    const d = r.getChannelData(c);
    for (let i = 0; i < n; i++) d[i] = s[n - 1 - i];
  }
  reversedCache.set(buf, r);
  return r;
}

// a short loopable grain around `at` seconds: the "paused tape" a held scrub drones on
export function freezeGrain(buf, at, win = 0.34, xf = 0.12) {
  const sr = buf.sampleRate;
  const W = Math.min(Math.round(win * sr), buf.length);
  const X = Math.min(Math.round(xf * sr), W >> 1);
  const start = Math.max(0, Math.min(buf.length - W, Math.round(at * sr) - (W >> 1)));
  const len = W - X;
  const out = E.ctx.createBuffer(buf.numberOfChannels, len, sr);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const s = buf.getChannelData(c);
    const d = out.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = s[start + i];
    for (let i = 0; i < X; i++) {
      const t = (i + 0.5) / X;
      d[i] = s[start + i] * Math.sin((t * Math.PI) / 2) + s[start + len + i] * Math.cos((t * Math.PI) / 2);
    }
  }
  return out;
}

function pickVariant(id, n) {
  if (n <= 1) return 0;
  const last = lastVariant.get(id) ?? -1;
  let v = Math.floor(Math.random() * (n - 1));
  if (v >= last) v += 1;
  lastVariant.set(id, v);
  return v;
}

// ---------------------------------------------------------------- voices
// o: bus, dest, gain, rate, detune, offset, variant, reverse, buffer, loop, fadeIn, tail, max,
//    jitter (random detune in cents + gain in dB, so repeats never sound like a machine)
export function play(id, o = {}) {
  const ctx = E.ctx;
  if (!ctx || !E.on || ctx.state !== 'running') return null;
  const L = loaded.get(id);
  if (!L && !o.buffer) {
    want([id], true);
    return null;
  }
  const now = ctx.currentTime + (o.delay || 0);
  const n = L ? L.bufs.length : 1;
  const vi = o.variant != null ? o.variant % n : pickVariant(id, n);
  let buf = o.buffer || L.bufs[vi];
  if (o.reverse && !o.buffer) buf = reversedOf(buf);

  let set = voices.get(id);
  if (!set) voices.set(id, (set = new Set()));
  const max = o.max ?? 3;
  if (set.size >= max) {
    let oldest = null;
    for (const v of set) if (!oldest || v.t0 < oldest.t0) oldest = v;
    oldest?.stop(0.04);
  }

  const src = ctx.createBufferSource();
  src.buffer = buf;
  const rate = o.rate ?? 1;
  src.playbackRate.value = rate;
  const jit = o.jitter ?? 0;
  src.detune.value = (o.detune || 0) + (jit ? (Math.random() * 2 - 1) * jit * 40 : 0);
  if (o.loop) {
    src.loop = true;
    const lp = L?.meta?.loop;
    src.loopStart = o.loopStart ?? lp?.[0] ?? 0;
    src.loopEnd = o.loopEnd ?? (lp?.[1] || buf.duration);
  }
  const g = ctx.createGain();
  const level = (o.gain ?? 1) * (jit ? Math.pow(10, ((Math.random() * 2 - 1) * jit * 1.5) / 20) : 1);
  if (o.fadeIn) {
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(level, now + o.fadeIn);
  } else g.gain.setValueAtTime(level, now);
  src.connect(g);
  g.connect(o.dest || bus(o.bus || 'sfx'));
  const offset = Math.max(0, Math.min(o.offset || 0, buf.duration - 0.005));
  src.start(now, offset);
  if (o.tail != null && !o.loop) {
    // cut short (a fast flick): fade out after `tail` seconds of the sound
    const t = now + Math.max(0.05, o.tail) / rate;
    g.gain.setTargetAtTime(0, t, 0.07);
    src.stop(t + 0.5);
  }

  const v = {
    id,
    src,
    g,
    t0: now,
    stopped: false,
    stop(fade = 0.08) {
      if (v.stopped) return;
      v.stopped = true;
      const t = ctx.currentTime;
      hold(g.gain, t);
      g.gain.linearRampToValueAtTime(0, t + fade);
      try {
        src.stop(t + fade + 0.02);
      } catch {
        /* already stopped */
      }
    }
  };
  set.add(v);
  if (import.meta.env.DEV && devLog.push([Math.round(performance.now()), id, +(o.gain ?? 1).toFixed(2), o.tail ?? '', o.reverse ? 'rev' : '']) > 400) devLog.shift();
  src.onended = () => {
    set.delete(v);
    src.disconnect();
    g.disconnect();
  };
  return v;
}

export function stopAll(id, fade = 0.1) {
  voices.get(id)?.forEach((v) => v.stop(fade));
}

// ---------------------------------------------------------------- filter states
function applyFx(tau = 0.12) {
  if (!E.graph) return;
  let hz = E.fxScroll;
  for (const k in E.fxEvents) hz = Math.min(hz, E.fxEvents[k]);
  glide(E.graph.fx.frequency, hz, tau, 0.01);
}
export function setScrollFx(hz) {
  E.fxScroll = hz;
  applyFx(0.08);
}
function setFxEvent(id, on) {
  if (on) E.fxEvents[id] = FX_EVENTS[id];
  else delete E.fxEvents[id];
  applyFx(on ? 0.1 : 0.25);
}

// ---------------------------------------------------------------- snippets (<audio> streamed)
function musicPlay(id, { rate = 1 } = {}) {
  const meta = E.manifest?.sounds?.[id];
  if (!meta || !E.graph) return;
  if (E.music?.id === id) return;
  musicStop();
  try {
    const el = new Audio();
    el.crossOrigin = 'anonymous';
    el.preload = 'auto';
    el.src = urlOf(id, meta.variants[0]);
    el.loop = false;
    el.playbackRate = rate;
    el.preservesPitch = false;
    el.webkitPreservesPitch = false;
    const node = E.ctx.createMediaElementSource(el);
    const g = E.ctx.createGain();
    g.gain.value = 0;
    node.connect(g);
    g.connect(E.graph.music);
    g.gain.setTargetAtTime(1, E.ctx.currentTime, 0.2); // ~0.6 s in
    glide(E.graph.amb.gain, BUS_GAIN.amb * 0.45, 0.25); // the room ducks under it
    el.play().catch(() => {});
    E.music = { id, el, node, g };
  } catch {
    E.music = null;
  }
}
function musicStop(fade = 0.18) {
  const m = E.music;
  if (!m) return;
  E.music = null;
  m.g.gain.setTargetAtTime(0, E.ctx.currentTime, fade);
  glide(E.graph.amb.gain, BUS_GAIN.amb, 0.4);
  setTimeout(() => {
    m.el.pause();
    m.node.disconnect();
    m.g.disconnect();
  }, fade * 5000);
}
export const music = { play: musicPlay, stop: musicStop, current: () => E.music?.id ?? null };

// ---------------------------------------------------------------- cues from the interface
export function cue(type, d = {}) {
  if (!E.graph) return;
  switch (type) {
    case 'menu':
      // the wave pours out of the hamburger; rolling back in it plays reversed
      play('menu-wave', { bus: 'ui', gain: d.open ? 0.7 : 0.55, reverse: !d.open, rate: d.open ? 1 : 1.12, max: 2 });
      setFxEvent('menu', d.open);
      break;
    case 'album':
      play('album-open', { bus: 'sfx', gain: 0.8, reverse: !d.open, rate: d.open ? 1 : 1.1, max: 2 });
      setFxEvent('album', d.open);
      if (d.open) musicStop();
      break;
    case 'seek-start': {
      // the tape winds: the whir rises while the noise covers the picture, the world sinks
      E.windVoice?.stop(0.05);
      E.windVoice = play('tape-wind', { bus: 'ui', loop: true, gain: 0.8, rate: d.forward ? 1.45 : 1.2, reverse: !d.forward, fadeIn: 0.14, max: 3 });
      setFxEvent('seek', true);
      E.driver?.freeze(true);
      musicStop(0.08);
      break;
    }
    case 'seek-rate':
      // the counter's run (0..1 eased speed): the whir speeds up and slows with it
      if (E.windVoice) glide(E.windVoice.src.playbackRate, (d.forward ? 1.1 : 0.95) + d.k * 0.9, 0.06, 0.01);
      break;
    case 'seek-end':
      E.windVoice?.stop(0.09);
      E.windVoice = null;
      play('vcr-stop', { bus: 'ui', gain: 0.8 });
      setFxEvent('seek', false);
      E.driver?.freeze(false);
      break;
    case 'teletext':
      if (d.kind === 'copy') {
        play('teletext-beep', { bus: 'ui', gain: 0.7, rate: 1.26, max: 4 });
        play('teletext-beep', { bus: 'ui', gain: 0.7, rate: 1.5, delay: 0.09, max: 4 });
      } else play('teletext-beep', { bus: 'ui', gain: 0.45, jitter: 0.4, max: 3 });
      break;
    case 'barrel':
      // the tracklist barrel clicks past a track
      play('ui-hover', { bus: 'ui', gain: 0.28, rate: 1.25, jitter: 0.5, max: 3 });
      break;
    case 'toggle':
      play('ui-click', { bus: 'ui', gain: 0.7, detune: d.on ? 250 : -350, max: 2 });
      break;
    default:
  }
}

// ---------------------------------------------------------------- level meter
export function level() {
  const m = E.graph?.meter;
  if (!m || !E.on || E.ctx?.state !== 'running') return 0;
  if (!E.levelBuf) E.levelBuf = new Float32Array(m.fftSize);
  m.getFloatTimeDomainData(E.levelBuf);
  let sum = 0;
  for (let i = 0; i < E.levelBuf.length; i++) sum += E.levelBuf[i] * E.levelBuf[i];
  const rms = Math.sqrt(sum / E.levelBuf.length);
  // -54 dBFS .. -6 dBFS -> 0..1
  const db = 20 * Math.log10(rms + 1e-9);
  return Math.min(Math.max((db + 54) / 48, 0), 1);
}

// ---------------------------------------------------------------- lifecycle
let wiredGlobal = false;
let gestureWait = null;

// a context the browser holds suspended (autoplay rules, Safari's "interrupted" after a call or
// another tab's audio): resume on the next real gesture. Never on scroll or wheel.
function resumeOnGesture() {
  if (gestureWait || !E.ctx) return;
  const evs = ['pointerdown', 'keydown', 'touchend'];
  gestureWait = () => {
    if (E.on && !document.hidden) E.ctx.resume().catch(() => {});
    evs.forEach((ev) => window.removeEventListener(ev, gestureWait, true));
    gestureWait = null;
  };
  evs.forEach((ev) => window.addEventListener(ev, gestureWait, true));
}

function wireGlobal() {
  if (wiredGlobal) return;
  wiredGlobal = true;
  document.addEventListener('visibilitychange', () => {
    if (!E.ctx) return;
    if (document.hidden) {
      E.music?.el.pause();
      E.ctx.suspend().catch(() => {});
    } else if (E.on) {
      E.ctx.resume().then(() => E.music?.el.play().catch(() => {}), () => resumeOnGesture());
      if (E.ctx.state !== 'running') resumeOnGesture();
    }
  });
  E.ctx.addEventListener?.('statechange', () => {
    const s = E.ctx.state;
    if ((s === 'interrupted' || s === 'suspended') && E.on && !document.hidden) {
      // (try at once: Safari allows it after some interruptions; else wait for a gesture)
      E.ctx.resume().catch(() => {});
      resumeOnGesture();
    }
  });
}

async function boot() {
  if (E.graph) return true;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  try {
    E.ctx = window.__audioCtx || new AC();
    window.__audioCtx = E.ctx;
  } catch {
    return false;
  }
  E.graph = buildGraph(E.ctx);
  E.fmt = pickFormat();
  wireGlobal();
  try {
    const r = await fetch('/audio/manifest.json', { cache: 'no-cache' });
    E.manifest = r.ok ? await r.json() : { sounds: {} };
  } catch {
    E.manifest = { sounds: {} };
  }
  E.driver = createScrollDriver({ play, load, getLoaded, want, glide, bus, reversedOf, freezeGrain, setScrollFx, stopAll, music, getCtx, isOn });
  E.uninstallUi = installUiSounds(play);
  want(UI_PRELOAD);
  return true;
}

export async function setOn(on, { fromToggle = false } = {}) {
  if (on) {
    E.on = true;
    if (!(await boot()) || !E.on) return;
    clearTimeout(E.suspendTimer);
    if (navigator.audioSession) {
      try {
        navigator.audioSession.type = 'playback';
      } catch {
        /* not settable */
      }
    }
    if (E.ctx.state !== 'running') E.ctx.resume().catch(() => resumeOnGesture());
    if (E.ctx.state !== 'running') resumeOnGesture();
    hold(E.graph.master.gain, E.ctx.currentTime);
    E.graph.master.gain.setTargetAtTime(1, E.ctx.currentTime, 0.35);
    E.driver.start();
    if (fromToggle) cue('toggle', { on: true });
  } else {
    if (!E.graph) {
      E.on = false;
      return;
    }
    if (fromToggle) cue('toggle', { on: false });
    E.on = false;
    E.driver.stop();
    musicStop(0.05);
    hold(E.graph.master.gain, E.ctx.currentTime);
    E.graph.master.gain.setTargetAtTime(0, E.ctx.currentTime + 0.06, 0.06);
    clearTimeout(E.suspendTimer);
    E.suspendTimer = setTimeout(() => {
      if (!E.on) E.ctx.suspend().catch(() => {});
    }, 600);
  }
}

// dev: inspect from the console (window.__ymAudio)
if (import.meta.env.DEV) window.__ymAudio = { E, loaded, voices, play, cue, music, log: devLog, driver: () => E.driver?.debug() };
