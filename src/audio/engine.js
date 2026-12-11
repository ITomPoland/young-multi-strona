// =====================================================================
// 3D SPATIAL WEB AUDIO ENGINE (lazy chunk loaded by sound.js after PLAY)
//
//   3D sources (HRTF PannerNode at Three.js world pos)
//     ├── dry  ──▶ sfx / music ──▶ fx (low-pass) ──┐
//     └── send ──▶ roomReverb (ConvolverNode IR) ──┼──▶ master ──▶ limiter ──▶ meter ──▶ out
//   UI (crisp ceramic clicks + procedural synth) ──┘
//
// ctx.listener follows the active Three.js camera every frame (World,
// Studio/Clinic/Merch, or TvRoom), and roomReverb morphs between real
// acoustic profiles for each room. Zero external audio libraries.
// =====================================================================
import { BUS_GAIN, FX_EVENTS, UI_PRELOAD } from './soundMap';
import { createRoomReverb } from './roomReverb';
import { createMicroSynth } from './synth';
import { createScrollDriver } from './scrollDriver';
import { installUiSounds } from './uiSounds';
import { spatialState } from './spatialBridge';

const E = {
  ctx: null,
  on: false,
  graph: null,
  reverb: null,
  synth: null,
  manifest: null,
  fmt: 'webm',
  driver: null,
  uninstallUi: null,
  fxEvents: {},
  fxScroll: 20000,
  suspendTimer: 0,
  albumOpen: false,
  selectedTrack: null,
  music: null,
  track: null,
  trackManifest: null,
  trackManifestLoading: null,
  beds: {},
  loops: {},
  levelBuf: null
};

const cache = new Map();
const loaded = new Map();
const voices = new Map();
const activeMedia = new Set(); // tracks EVERY <audio> element so zero orphans can ever survive
const fadingMusic = new Set();
const fadingTracks = new Set();
const reversedCache = new WeakMap();
const loopedCache = new WeakMap();
const variantBags = new Map(); // Fisher-Yates shuffle bag per sound id (Overworld Audio pattern)
const lastVariant = new Map();
const devLog = [];
let bootPromise = null;

function killMedia(rec) {
  if (!rec) return;
  rec.dead = true;
  if (rec.timer) {
    clearTimeout(rec.timer);
    rec.timer = null;
  }
  activeMedia.delete(rec);
  try {
    rec.el.pause();
    rec.el.removeAttribute('src');
    rec.el.load();
  } catch {
    /* ignore */
  }
  try {
    rec.node?.disconnect();
    rec.hp?.disconnect();
    rec.lp?.disconnect();
    rec.g?.disconnect();
    rec.panner?.disconnect();
    rec.rv?.disconnect();
    rec.rvSend?.disconnect();
  } catch {
    /* ignore */
  }
}

function playMediaSafe(rec) {
  activeMedia.add(rec);
  const p = rec.el.play();
  if (p && p.then) {
    p.then(
      () => {
        if (rec.dead || !E.on || document.hidden) rec.el.pause();
      },
      () => {}
    );
  }
}

// ---------------------------------------------------------------- graph
function buildGraph(ctx) {
  const g = {};
  g.master = ctx.createGain();
  g.master.gain.value = 0;

  // Mobile-aware safety limiter (Overworld Audio pattern: tighter ceiling on coarse/mobile speakers)
  const isMobile = typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)')?.matches);
  g.limiter = ctx.createDynamicsCompressor();
  g.limiter.threshold.value = isMobile ? -3 : -1.5;
  g.limiter.knee.value = isMobile ? 2 : 5;
  g.limiter.ratio.value = 16;
  g.limiter.attack.value = 0.003;
  g.limiter.release.value = 0.22;

  g.meter = ctx.createAnalyser();
  g.meter.fftSize = 256;
  g.meter.smoothingTimeConstant = 0.65;

  g.master.connect(g.limiter);
  g.limiter.connect(g.meter);
  g.meter.connect(ctx.destination);

  // Shared world dual-filter (Overworld Audio pattern: LPF + HPF muffle removes sub-bass mud
  // behind open menu, album preview tracks, and seek scrubbing)
  g.fx = ctx.createBiquadFilter();
  g.fx.type = 'lowpass';
  g.fx.frequency.value = 20000;
  g.fx.Q.value = 0.7;

  g.fxHp = ctx.createBiquadFilter();
  g.fxHp.type = 'highpass';
  g.fxHp.frequency.value = 10;
  g.fxHp.Q.value = 0.7;

  g.fx.connect(g.fxHp);
  g.fxHp.connect(g.master);

  // World SFX bus
  g.sfx = ctx.createGain();
  g.sfx.gain.value = BUS_GAIN.sfx;
  g.sfxComp = ctx.createDynamicsCompressor();
  g.sfxComp.threshold.value = -14;
  g.sfxComp.knee.value = 8;
  g.sfxComp.ratio.value = 3;
  g.sfxComp.attack.value = 0.004;
  g.sfxComp.release.value = 0.16;
  g.sfx.connect(g.sfxComp);
  g.sfxComp.connect(g.fx);

  // Streamed music bus (snippets + optional ambient-bed)
  g.music = ctx.createGain();
  g.music.gain.value = BUS_GAIN.music;
  g.music.connect(g.fx);

  // 3D room reverb return bus
  g.reverb = ctx.createGain();
  g.reverb.gain.value = BUS_GAIN.reverb;
  g.reverb.connect(g.fx);

  // Crisp UI bus (bypasses world fx filter so menu clicks stay bright)
  g.ui = ctx.createGain();
  g.ui.gain.value = BUS_GAIN.ui;
  g.ui.connect(g.master);

  return g;
}

export const bus = (name) => E.graph?.[name] ?? null;
export const getCtx = () => E.ctx;
export const isOn = () => E.on;

const lastSet = new WeakMap();
export function glide(param, value, tau = 0.1, eps = 0.004) {
  if (!E.ctx || !param) return;
  const prev = lastSet.get(param);
  if (prev !== undefined && Math.abs(prev - value) <= eps * Math.max(1, Math.abs(prev))) return;
  lastSet.set(param, value);
  param.setTargetAtTime(value, E.ctx.currentTime, tau);
}

function hold(param, t) {
  if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(t);
  else {
    const v = param.value;
    param.cancelScheduledValues(t);
    param.setValueAtTime(v, t);
  }
  lastSet.delete(param);
}

// ---------------------------------------------------------------- 3D listener & panners
function setPannerPos(panner, pos, smooth = false) {
  if (!panner || !pos) return;
  const t = E.ctx.currentTime;
  if (panner.positionX) {
    if (smooth) {
      panner.positionX.setTargetAtTime(pos[0], t, 0.035);
      panner.positionY.setTargetAtTime(pos[1], t, 0.035);
      panner.positionZ.setTargetAtTime(pos[2], t, 0.035);
    } else {
      panner.positionX.setValueAtTime(pos[0], t);
      panner.positionY.setValueAtTime(pos[1], t);
      panner.positionZ.setValueAtTime(pos[2], t);
    }
  } else if (panner.setPosition) {
    panner.setPosition(pos[0], pos[1], pos[2]);
  }
}

function makePanner(pos, { refDist = 3.5, rolloff = 0.5, maxDist = 45 } = {}) {
  const p = E.ctx.createPanner();
  p.panningModel = 'HRTF';
  p.distanceModel = 'inverse';
  p.refDistance = refDist;
  p.maxDistance = maxDist;
  p.rolloffFactor = rolloff;
  setPannerPos(p, pos, false);
  return p;
}

let lastListenerRoom = null;
export function syncListener(camPos, camFwd, camUp, room) {
  if (!E.ctx || !E.on) return;
  const l = E.ctx.listener;
  const t = E.ctx.currentTime;
  const roomChanged = lastListenerRoom !== null && room !== lastListenerRoom;
  lastListenerRoom = room;
  if (l.positionX) {
    if (roomChanged) {
      // Snap listener cleanly across world <-> studio <-> CRT coordinate-space boundaries
      l.positionX.setValueAtTime(camPos[0], t);
      l.positionY.setValueAtTime(camPos[1], t);
      l.positionZ.setValueAtTime(camPos[2], t);
      l.forwardX.setValueAtTime(camFwd[0], t);
      l.forwardY.setValueAtTime(camFwd[1], t);
      l.forwardZ.setValueAtTime(camFwd[2], t);
      l.upX.setValueAtTime(camUp[0], t);
      l.upY.setValueAtTime(camUp[1], t);
      l.upZ.setValueAtTime(camUp[2], t);
    } else {
      l.positionX.setTargetAtTime(camPos[0], t, 0.03);
      l.positionY.setTargetAtTime(camPos[1], t, 0.03);
      l.positionZ.setTargetAtTime(camPos[2], t, 0.03);
      l.forwardX.setTargetAtTime(camFwd[0], t, 0.03);
      l.forwardY.setTargetAtTime(camFwd[1], t, 0.03);
      l.forwardZ.setTargetAtTime(camFwd[2], t, 0.03);
      l.upX.setTargetAtTime(camUp[0], t, 0.03);
      l.upY.setTargetAtTime(camUp[1], t, 0.03);
      l.upZ.setTargetAtTime(camUp[2], t, 0.03);
    }
  } else if (l.setPosition) {
    l.setPosition(camPos[0], camPos[1], camPos[2]);
    l.setOrientation(camFwd[0], camFwd[1], camFwd[2], camUp[0], camUp[1], camUp[2]);
  }
  // Never let a fading track from a previous 3D coordinate space jump into the left/right ear at a room seam!
  if (roomChanged && fadingMusic.size) {
    const front = [camPos[0] + camFwd[0] * 1.8, camPos[1] + camFwd[1] * 1.8, camPos[2] + camFwd[2] * 1.8];
    for (const old of fadingMusic) {
      if (old.panner) setPannerPos(old.panner, front, false);
    }
  }
  E.reverb?.setRoom(room);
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

export function hasTrack(id) {
  return Boolean(E.manifest?.sounds?.[id]);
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

// Create a zero-click equal-power seamless loop from any one-shot buffer (for scroll-coupled transitions!)
function loopedOf(buf) {
  let r = loopedCache.get(buf);
  if (r) return r;
  const sr = buf.sampleRate;
  const n = buf.length;
  // Trim the leading/trailing quiet edges (first 12% and last 14%) and equal-power crossfade 28%
  const a = Math.floor(n * 0.12);
  const b = Math.floor(n * 0.86);
  const span = b - a;
  if (span < sr * 0.35) {
    loopedCache.set(buf, buf);
    return buf;
  }
  const xf = Math.floor(span * 0.3);
  const outLen = span - xf;
  r = E.ctx.createBuffer(buf.numberOfChannels, outLen, sr);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const s = buf.getChannelData(c);
    const d = r.getChannelData(c);
    for (let i = 0; i < outLen; i++) d[i] = s[a + i];
    for (let i = 0; i < xf; i++) {
      const t = (i + 0.5) / xf;
      d[i] = s[a + i] * Math.sin((t * Math.PI) / 2) + s[a + outLen + i] * Math.cos((t * Math.PI) / 2);
    }
  }
  loopedCache.set(buf, r);
  return r;
}

// Fisher-Yates Shuffle Bag (Overworld Audio): plays every variant once before any repeat
// and guarantees no boundary repeat when refilling the bag.
function pickVariant(id, n) {
  if (n <= 1) return 0;
  let bag = variantBags.get(id);
  if (!bag || !bag.length) {
    bag = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [bag[i], bag[j]] = [bag[j], bag[i]];
    }
    const last = lastVariant.get(id);
    if (bag[n - 1] === last) {
      const j = Math.floor(Math.random() * (n - 1));
      [bag[n - 1], bag[j]] = [bag[j], bag[n - 1]];
    }
    variantBags.set(id, bag);
  }
  const v = bag.pop();
  lastVariant.set(id, v);
  return v;
}

// ---------------------------------------------------------------- voices (with 3D HRTF + room reverb)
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
  // (vary: +-semitones of random pitch, so a sound heard often never repeats exactly)
  src.detune.value = (o.detune || 0) + (jit ? (Math.random() * 2 - 1) * jit * 35 : 0) + (o.vary ? (Math.random() * 2 - 1) * o.vary * 100 : 0);

  const g = ctx.createGain();
  const level = (o.gain ?? 1) * (jit ? Math.pow(10, ((Math.random() * 2 - 1) * jit * 1.4) / 20) : 1);
  if (o.fadeIn) {
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(level, now + o.fadeIn);
  } else g.gain.setValueAtTime(level, now);

  src.connect(g);

  const dest = o.dest || bus(o.bus || 'sfx');
  const extras = [];
  let head = g;
  if (o.lpHz != null) {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = o.lpHz;
    lp.Q.value = 0.7;
    head.connect(lp);
    head = lp;
    extras.push(lp);
  }

  if (o.pos) {
    // True 3D HRTF placement at the object's world coordinates
    const panner = makePanner(o.pos, { refDist: o.refDist ?? 3.5, rolloff: o.rolloff ?? 0.5 });
    head.connect(panner);
    panner.connect(dest);
    extras.push(panner);
    // Send into the 3D room acoustics so the sound lives inside the walls
    if (E.reverb && (o.reverb ?? 0) > 0) {
      const rvSend = ctx.createGain();
      rvSend.gain.value = o.reverb;
      panner.connect(rvSend);
      rvSend.connect(E.reverb.input);
      extras.push(rvSend);
    }
  } else if (o.pan != null && ctx.createStereoPanner) {
    const sp = ctx.createStereoPanner();
    sp.pan.value = Math.max(-0.7, Math.min(0.7, o.pan));
    head.connect(sp);
    sp.connect(dest);
    extras.push(sp);
    if (E.reverb && (o.reverb ?? 0) > 0) {
      const rvSend = ctx.createGain();
      rvSend.gain.value = o.reverb;
      sp.connect(rvSend);
      rvSend.connect(E.reverb.input);
      extras.push(rvSend);
    }
  } else {
    head.connect(dest);
  }

  const offset = Math.max(0, Math.min(o.offset || 0, buf.duration - 0.005));
  src.start(now, offset);
  if (o.tail != null) {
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
        /* stopped */
      }
    }
  };
  set.add(v);
  if (import.meta.env.DEV && devLog.push([Math.round(performance.now()), id, +(o.gain ?? 1).toFixed(2), o.pos ? '3D' : '2D']) > 300) devLog.shift();
  src.onended = () => {
    set.delete(v);
    src.disconnect();
    g.disconnect();
    for (const n of extras) n.disconnect();
  };
  return v;
}

export function stopAll(id, fade = 0.08) {
  voices.get(id)?.forEach((v) => v.stop(fade));
}

// ---------------------------------------------------------------- filter states (LPF + HPF)
function applyFx(tau = 0.12) {
  if (!E.graph) return;
  let hz = E.fxScroll;
  let hpHz = 10;
  for (const k in E.fxEvents) {
    hz = Math.min(hz, E.fxEvents[k]);
    // Dual-filter muffle (Overworld Audio): high-pass out sub-bass mud behind open UI / album previews
    hpHz = Math.max(hpHz, k === 'seek' ? 260 : 210);
  }
  glide(E.graph.fx.frequency, hz, tau, 0.01);
  if (E.graph.fxHp) glide(E.graph.fxHp.frequency, hpHz, tau, 0.01);
}

// ---------------------------------------------------------------- 3D HRTF real-sample loops & scroll-coupled transitions
// Decoded AudioBufferSourceNode loops: true sample-accurate zero-gap wrap, random start offset,
// TRUE 3D HRTF PannerNode (anchored in Three.js world space!) with asymmetric Attack/Release smoothing,
// filter/rate/reverb modulation, and automatic idle cleanup.
function killLoop(key) {
  const L = E.loops[key];
  if (!L) return;
  delete E.loops[key];
  try {
    L.src?.stop();
  } catch {
    /* already stopped */
  }
  try {
    L.src?.disconnect();
    L.hp?.disconnect();
    L.lp?.disconnect();
    L.g?.disconnect();
    L.panner?.disconnect();
    L.sp?.disconnect();
    L.rv?.disconnect();
  } catch {
    /* ignore */
  }
}

export function setLoop(key, id, opts = {}, dt = 1 / 60) {
  const ctx = E.ctx;
  if (!ctx || !E.on || !E.graph || ctx.state !== 'running') return;
  const targetGain = Math.max(0, opts.gain ?? 0);
  let L = E.loops[key];

  if (!L) {
    if (targetGain <= 0.002) return;
    const entry = loaded.get(id);
    if (!entry) {
      want([id], true);
      return;
    }
    const vi = opts.variant != null ? opts.variant % entry.bufs.length : 0;
    const rawBuf = entry.bufs[vi];
    const buf = opts.seamless ? loopedOf(rawBuf) : rawBuf;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = opts.hpHz ?? 20;
    hp.Q.value = 0.65;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = opts.lpHz ?? 18000;
    lp.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.value = 0;
    const dest = bus(opts.bus || 'sfx');
    let panner = null;
    let sp = null;
    src.connect(hp);
    hp.connect(lp);
    lp.connect(g);
    let outNode = g;
    if (opts.pos) {
      // TRUE 3D HRTF spatialization inside the Three.js scene!
      panner = makePanner(opts.pos, { refDist: opts.refDist ?? 1.8, rolloff: opts.rolloff ?? 1.0 });
      g.connect(panner);
      panner.connect(dest);
      outNode = panner;
    } else if (ctx.createStereoPanner) {
      sp = ctx.createStereoPanner();
      sp.pan.value = Math.max(-0.7, Math.min(0.7, opts.pan ?? 0));
      g.connect(sp);
      sp.connect(dest);
      outNode = sp;
    } else {
      g.connect(dest);
    }
    let rv = null;
    if (E.reverb && (opts.reverb ?? 0) > 0) {
      rv = ctx.createGain();
      rv.gain.value = opts.reverb;
      outNode.connect(rv);
      rv.connect(E.reverb.input);
    }
    // Start loops at a random offset so they never feel mechanical
    src.start(ctx.currentTime, Math.random() * Math.max(0.01, buf.duration - 0.05));
    L = { id, src, hp, lp, g, panner, sp, rv, currentVol: 0, silentFor: 0 };
    E.loops[key] = L;
  }

  // Igloo Inc asymmetric Attack / Release lerp (frame-rate independent)
  const attack = opts.attack ?? 0.18;
  const release = opts.release ?? 0.05;
  const rate = targetGain > L.currentVol ? attack : release;
  const alpha = 1 - Math.pow(1 - Math.min(0.95, rate), Math.min(dt, 0.1) * 60);
  L.currentVol += (targetGain - L.currentVol) * alpha;
  if (L.currentVol < 0.0008 && targetGain < 0.001) L.currentVol = 0;

  glide(L.g.gain, L.currentVol, 0.03, 0.0005);
  if (opts.lpHz != null) glide(L.lp.frequency, opts.lpHz, 0.06, 0.01);
  if (opts.hpHz != null) glide(L.hp.frequency, opts.hpHz, 0.06, 0.01);
  if (opts.rate != null) glide(L.src.playbackRate, opts.rate, 0.06, 0.005);
  if (L.panner && opts.pos) {
    setPannerPos(L.panner, opts.pos, true);
    if (opts.refDist != null && L.panner.refDistance !== opts.refDist) L.panner.refDistance = opts.refDist;
    if (opts.rolloff != null && L.panner.rolloffFactor !== opts.rolloff) L.panner.rolloffFactor = opts.rolloff;
  } else if (L.sp && opts.pan != null) {
    glide(L.sp.pan, Math.max(-0.7, Math.min(0.7, opts.pan)), 0.06, 0.005);
  }
  if (L.rv && opts.reverb != null) glide(L.rv.gain, opts.reverb, 0.08, 0.005);

  if (L.currentVol <= 0.001 && targetGain <= 0.001) {
    L.silentFor += Math.min(Math.max(dt, 0), 0.1);
    if (L.silentFor >= 1.6) killLoop(key);
  } else {
    L.silentFor = 0;
  }
}

export function stopAllLoops(fade = 0.1) {
  for (const key of Object.keys(E.loops)) {
    const L = E.loops[key];
    if (L && E.ctx) {
      L.g.gain.setTargetAtTime(0, E.ctx.currentTime, fade);
      setTimeout(() => killLoop(key), Math.max(60, fade * 3500));
    } else {
      killLoop(key);
    }
  }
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

// ---------------------------------------------------------------- Multi-bed section crossfader + 3D spatialized music snippets
// True sample-accurate zero-gap Web Audio AudioBufferSourceNode loops for Hero / Clinic / Merch / CRT!
// Eliminates both fade-to-silence dips and Chrome/Safari HTML <audio loop> seek gaps forever.
const customBedBufs = new Map();
const customBedPending = new Map();

function loadCustomBedBuf(key, url) {
  if (customBedBufs.has(key)) return customBedBufs.get(key);
  if (!customBedPending.has(key) && E.ctx) {
    const p = fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status))))
      .then((ab) => new Promise((res, rej) => E.ctx.decodeAudioData(ab, res, rej)))
      .then((raw) => {
        const buf = loopedOf(raw);
        customBedBufs.set(key, buf);
        return buf;
      })
      .catch(() => null)
      .finally(() => customBedPending.delete(key));
    customBedPending.set(key, p);
  }
  return null;
}

function killBed(b) {
  if (!b) return;
  b.dead = true;
  if (b.el) {
    killMedia(b);
    return;
  }
  try {
    b.src?.stop();
  } catch {
    /* already stopped */
  }
  try {
    b.src?.disconnect();
    b.hp?.disconnect();
    b.lp?.disconnect();
    b.g?.disconnect();
    b.panner?.disconnect();
    b.rv?.disconnect();
  } catch {
    /* ignore */
  }
}

function ensureBed(id, initPos = null) {
  if (E.beds[id]) return E.beds[id];
  if (!hasTrack(id) || !E.graph || !E.ctx) return null;
  const pick = id === 'bed-merch' ? E.lastHeard : null;
  let buf = null;
  if (pick) {
    buf = loadCustomBedBuf(pick.key, pick.url);
    if (!buf) return null; // decoding asynchronously; will spawn seamlessly on the next tick
  } else {
    const entry = loaded.get(id);
    if (!entry) {
      load(id);
      return null;
    }
    buf = entry.bufs[0];
  }
  try {
    const src = E.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const hp = E.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 30;
    hp.Q.value = 0.6;
    const lp = E.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2200;
    lp.Q.value = 0.6;
    const g = E.ctx.createGain();
    g.gain.value = 0;
    const panner = makePanner(initPos || [0, 0, -3], { refDist: 3.5, rolloff: 0.55 });
    src.connect(hp);
    hp.connect(lp);
    lp.connect(g);
    g.connect(panner);
    panner.connect(E.graph.music);
    let rv = null;
    if (E.reverb) {
      rv = E.ctx.createGain();
      rv.gain.value = 0.34;
      panner.connect(rv);
      rv.connect(E.reverb.input);
    }
    src.start(E.ctx.currentTime, 0);
    // Album previews are mastered ~4-6 dB hotter than beds: trim slightly so E.lastHeard sits in the same pocket
    const b = {
      id,
      src,
      hp,
      lp,
      g,
      panner,
      rv,
      silentFor: 0,
      dead: false,
      srcKey: pick ? pick.key : 'default',
      trim: pick ? 0.56 : 1
    };
    E.beds[id] = b;
    return b;
  } catch {
    return null;
  }
}

// Smoothly crossfade any active section beds (bed-hero, bed-clinic, bed-merch)
let lastBedRoom = null;
function setBedsState(targets, dt = 1 / 60, room = null) {
  const mult = E.track ? 0.0 : E.music ? 0.14 : 1.0;
  const roomChanged = room != null && lastBedRoom !== null && room !== lastBedRoom;
  if (room != null) lastBedRoom = room;
  for (const id of Object.keys(targets)) {
    const cfg = targets[id];
    let b = E.beds[id];
    // a new song was picked since this bed was made: swap it while it is silent (never mid-play)
    if (b && id === 'bed-merch' && b.srcKey !== (E.lastHeard?.key ?? 'default') && b.g.gain.value < 0.004) {
      delete E.beds[id];
      killBed(b);
      b = null;
    }
    const targetGain = (cfg?.gain ?? 0) * mult * (b?.trim ?? (id === 'bed-merch' && E.lastHeard ? 0.56 : 1));
    if (!b) {
      if (targetGain > 0.004) b = ensureBed(id, cfg?.pos);
      if (!b) continue;
    }
    b.targetGain = targetGain;
    const tau = cfg.tau ?? 0.42;
    glide(b.g.gain, targetGain, tau, 0.002);
    glide(b.hp.frequency, cfg.hpHz ?? 30, tau, 0.01);
    glide(b.lp.frequency, cfg.lpHz ?? 2200, tau, 0.01);
    if (b.panner && cfg.pos) {
      setPannerPos(b.panner, cfg.pos, !roomChanged);
      if (cfg.refDist != null && b.panner.refDistance !== cfg.refDist) b.panner.refDistance = cfg.refDist;
      if (cfg.rolloff != null && b.panner.rolloffFactor !== cfg.rolloff) b.panner.rolloffFactor = cfg.rolloff;
    }
    if (b.rv && cfg.reverb != null) glide(b.rv.gain, cfg.reverb, tau, 0.005);
    // Free silent AudioBufferSourceNode after 2.2s idle (respawns instantly from cached AudioBuffer)
    if (targetGain < 0.002) {
      b.silentFor += Math.min(Math.max(dt, 0), 0.1);
      if (b.silentFor >= 2.2) {
        delete E.beds[id];
        killBed(b);
      }
    } else {
      b.silentFor = 0;
    }
  }
}

function stopAllBeds(fade = 0.14) {
  for (const id of Object.keys(E.beds)) {
    const b = E.beds[id];
    delete E.beds[id];
    b.dead = true;
    b.g.gain.setTargetAtTime(0, E.ctx.currentTime, fade);
    setTimeout(() => killBed(b), Math.max(80, fade * 4000));
  }
}

function musicPlay(id, { rate = 1, pos = null, refDist = 2.8, rolloff = 0.95, reverb = 0.45 } = {}) {
  const meta = E.manifest?.sounds?.[id];
  if (!meta || !E.graph) return;
  if (E.music?.id === id) return;
  // Gently accelerate any already-fading older track (no hard click, never 3+ tracks stacked)
  const now = E.ctx.currentTime;
  for (const old of [...fadingMusic]) {
    clearTimeout(old.timer);
    hold(old.g.gain, now);
    old.g.gain.setTargetAtTime(0, now, 0.04);
    old.timer = setTimeout(() => {
      fadingMusic.delete(old);
      killMedia(old);
    }, 200);
  }
  musicStop(0.16);
  try {
    const el = new Audio();
    el.crossOrigin = 'anonymous';
    el.preload = 'auto';
    el.src = urlOf(id, meta.variants[0]);
    el.loop = true;
    el.playbackRate = rate;
    el.preservesPitch = false;
    el.webkitPreservesPitch = false;
    const node = E.ctx.createMediaElementSource(el);
    // Air-absorption filter: farther in 3D space = warmer/darker; right in front of the cover = open & crisp!
    // Collapse spatialized point-sources to mono before HRTF PannerNode so 3D object tracking (tile / cover)
    // localizes razor-sharply instead of being smeared by wide stereo music channels!
    const lp = E.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 18000;
    lp.Q.value = 0.65;
    if (pos) {
      lp.channelCount = 1;
      lp.channelCountMode = 'explicit';
    }
    const g = E.ctx.createGain();
    g.gain.value = 0;
    node.connect(lp);
    lp.connect(g);

    let panner = null;
    let rvSend = null;
    if (pos) {
      panner = makePanner(pos, { refDist, rolloff });
      g.connect(panner);
      panner.connect(E.graph.music);
      if (E.reverb && reverb > 0) {
        rvSend = E.ctx.createGain();
        rvSend.gain.value = reverb;
        panner.connect(rvSend);
        rvSend.connect(E.reverb.input);
      }
    } else {
      g.connect(E.graph.music);
    }

    g.gain.setTargetAtTime(1, E.ctx.currentTime, 0.14);
    const rec = { id, el, node, lp, g, panner, rvSend, refDist, baseReverb: reverb, dead: false, timer: null };
    E.music = rec;
    playMediaSafe(rec);
  } catch {
    E.music = null;
  }
}

// Live 3D distance-coupled air absorption + direct-to-reverberant ratio (the #1 human 3D distance cue!)
// Pass `snap = true` on coordinate-space room switches (e.g. Tower -> Studio glasses seam) so the
// panner moves in exact lockstep with the listener with ZERO 40ms cross-ear sweep!
function musicSetPos(pos, camPos, gainMul = 1, snap = false) {
  const m = E.music;
  if (!m?.panner || !pos) return;
  setPannerPos(m.panner, pos, !snap);
  if (m.g) glide(m.g.gain, Math.max(0, Math.min(1, gainMul)), 0.12, 0.005);
  if (camPos && m.lp) {
    const dx = pos[0] - camPos[0];
    const dy = pos[1] - camPos[1];
    const dz = pos[2] - camPos[2];
    const dist = Math.hypot(dx, dy, dz);
    const ref = Math.max(m.refDist ?? 2.0, 0.4);
    // Relative to each 3D object's real scale: close (< ref) = crisp 18kHz, far (4.2x ref) = absorbed 1900Hz + wetter room tail
    const far01 = Math.min(1, Math.max(0, (dist - ref * 0.85) / (ref * 3.35)));
    const hz = 18000 * Math.pow(1900 / 18000, far01);
    glide(m.lp.frequency, hz, 0.08, 0.01);
    if (m.rvSend) glide(m.rvSend.gain, (m.baseReverb ?? 0.45) * (0.62 + far01 * 1.15), 0.08, 0.005);
  }
}

function musicStop(tau = 0.28) {
  const m = E.music;
  if (!m) return;
  E.music = null;
  m.dead = true;
  fadingMusic.add(m);
  const t = E.ctx.currentTime;
  hold(m.g.gain, t);
  m.g.gain.setTargetAtTime(0, t, tau);
  m.timer = setTimeout(() => {
    fadingMusic.delete(m);
    killMedia(m);
  }, Math.round(tau * 4500) + 80);
}

// Per-track audition inside AlbumScene (lazy-loads /audio/tracks/manifest.json once,
// streams full-range crisp stereo directly to master + subtle 3D room reverb send)
function ensureTrackManifest() {
  if (E.trackManifest) return Promise.resolve(E.trackManifest);
  if (!E.trackManifestLoading) {
    E.trackManifestLoading = fetch('/audio/tracks/manifest.json', { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : { tracks: {} }))
      .catch(() => ({ tracks: {} }))
      .then((m) => {
        E.trackManifest = m;
        return m;
      });
  }
  return E.trackManifestLoading;
}

function trackStop(tau = 0.22) {
  const tr = E.track;
  if (!tr) return;
  E.track = null;
  // a song listened to for a while is remembered: it plays from the TV later (bed-merch: the box
  // hears it through the screen, the room opens it up: the visitor's own pick, not the default)
  if (tr.t0 != null && E.ctx.currentTime - tr.t0 >= 3) E.lastHeard = { key: tr.key, url: tr.url };
  tr.dead = true;
  fadingTracks.add(tr);
  const t = E.ctx.currentTime;
  hold(tr.g.gain, t);
  tr.g.gain.setTargetAtTime(0, t, tau);
  tr.timer = setTimeout(() => {
    fadingTracks.delete(tr);
    killMedia(tr);
  }, Math.round(tau * 4500) + 80);
}

let trackReq = 0;
function trackPlay(albumId, trackIdx) {
  const key = `${albumId}/${trackIdx}`;
  if (E.track?.key === key) return;
  const req = ++trackReq;
  ensureTrackManifest().then((man) => {
    if (req !== trackReq || !E.on || !E.graph) return;
    const entry = man?.tracks?.[key];
    if (!entry) {
      trackStop(0.2);
      return;
    }
    const now = E.ctx.currentTime;
    for (const old of [...fadingTracks]) {
      clearTimeout(old.timer);
      hold(old.g.gain, now);
      old.g.gain.setTargetAtTime(0, now, 0.04);
      old.timer = setTimeout(() => {
        fadingTracks.delete(old);
        killMedia(old);
      }, 200);
    }
    trackStop(0.16);
    try {
      const el = new Audio();
      el.crossOrigin = 'anonymous';
      el.preload = 'auto';
      el.src = `/audio/tracks/${key}.${E.fmt}?v=${Math.round(entry.mtime || 0).toString(36)}`;
      el.loop = true;
      const node = E.ctx.createMediaElementSource(el);
      const g = E.ctx.createGain();
      g.gain.value = 0;
      node.connect(g);
      // Direct to master (bypasses world 1600 Hz album muffle so the song sounds studio-clean)
      g.connect(E.graph.master);
      let rvSend = null;
      if (E.reverb) {
        rvSend = E.ctx.createGain();
        rvSend.gain.value = 0.22;
        g.connect(rvSend);
        rvSend.connect(E.reverb.input);
      }
      g.gain.setTargetAtTime(0.82, E.ctx.currentTime, 0.2);
      const rec = { key, el, node, g, rvSend, dead: false, timer: null, t0: E.ctx.currentTime, url: el.src };
      E.track = rec;
      playMediaSafe(rec);
    } catch {
      E.track = null;
    }
  });
}

export const music = {
  play: musicPlay,
  stop: musicStop,
  setPos: musicSetPos,
  setBeds: setBedsState,
  current: () => E.music?.id ?? null,
  isAlbumOpen: () => E.albumOpen
};

// ---------------------------------------------------------------- UI / event cues
export function cue(type, d = {}) {
  if (!E.graph || !E.synth) return;
  switch (type) {
    case 'menu':
      play('deep-whoosh', {
        bus: 'ui',
        gain: d.open ? 0.44 : 0.3,
        reverse: !d.open,
        rate: d.open ? 1.08 : 1.25,
        vary: 0.6,
        max: 2
      });
      setFxEvent('menu', d.open);
      break;
    case 'album':
      // (closing is cued twice: at once by the overlay, then by the scene as it unmounts after
      // its exit: one transition only)
      if (E.albumOpen === Boolean(d.open)) break;
      E.albumOpen = Boolean(d.open);
      if (!E.albumOpen) E.selectedTrack = null;
      if (loaded.has('glass-pass')) {
        play('glass-pass', {
          bus: 'ui',
          variant: 0,
          gain: d.open ? 0.34 : 0.24,
          reverse: !d.open,
          rate: d.open ? 1.4 : 1.55,
          lpHz: 2800,
          max: 2
        });
      } else {
        play('deep-whoosh', {
          bus: 'ui',
          gain: d.open ? 0.32 : 0.22,
          reverse: !d.open,
          rate: d.open ? 1.22 : 1.35,
          vary: 0.6,
          max: 2
        });
      }
      setFxEvent('album', d.open);
      if (d.open) musicStop(0.18);
      else {
        trackReq++;
        trackStop(0.22);
      }
      break;
    case 'album-track':
      if (d.hidden || d.trackIdx == null) {
        E.selectedTrack = { albumId: d.albumId ?? null, trackIdx: null, hidden: true };
        trackReq++;
        trackStop(0.2);
      } else {
        E.selectedTrack = { albumId: d.albumId, trackIdx: d.trackIdx, hidden: false };
        trackPlay(d.albumId, d.trackIdx);
      }
      break;
    case 'seek-start':
      setFxEvent('seek', true);
      E.driver?.freeze(true);
      musicStop(0.16);
      E.synth.tapeWind?.(true, d.forward !== false); // the motor whirs for the whole wind
      break;
    case 'seek-end':
      setFxEvent('seek', false);
      E.driver?.freeze(false);
      E.synth.tapeWind?.(false); // ...and STOP clunks
      break;
    case 'tape-scrub':
      E.synth.tapeScrub?.(Math.min(1, Math.max(0, d.speed || 0)));
      break;
    case 'teletext':
      E.synth.teletext(d.kind || 'hover', spatialState.pointerPan * 0.6);
      break;
    case 'barrel':
      E.synth.barrel(spatialState.pointerPan * 0.6);
      break;
    case 'toggle':
      if (loaded.has('ui-toggle')) {
        play('ui-toggle', { bus: 'ui', gain: 0.72, detune: d.on ? 180 : -260, max: 2 });
      } else if (loaded.has('ui-click')) {
        play('ui-click', { bus: 'ui', gain: 0.62, detune: d.on ? 240 : -320, max: 2 });
      } else {
        E.synth.toggle?.(Boolean(d.on));
      }
      break;
    case 'dvd-action':
      // Silky architectural pressure turn using glass-pass (replaces plastic triangle oscillator)
      if (loaded.has('glass-pass')) {
        play('glass-pass', {
          bus: 'ui',
          variant: 1,
          gain: 0.32,
          rate: 1.75,
          reverse: !d.on,
          lpHz: 1150,
          pan: spatialState.pointerPan * 0.45,
          max: 2
        });
      } else {
        E.synth.dvdAction?.(d.action || 'flip', Boolean(d.on), spatialState.pointerPan * 0.6);
      }
      break;
    case 'degauss':
      E.synth.degauss?.();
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
  const db = 20 * Math.log10(rms + 1e-9);
  return Math.min(Math.max((db + 56) / 48, 0), 1);
}

// ---------------------------------------------------------------- lifecycle
let wiredGlobal = false;
let gestureWait = null;

function resumeActiveMedia() {
  if (!E.on || document.hidden) return;
  if (E.music && !E.music.dead && E.music.el.paused) E.music.el.play().catch(() => {});
  if (E.track && !E.track.dead && E.track.el.paused) E.track.el.play().catch(() => {});
  for (const b of Object.values(E.beds)) {
    if (!b.dead && b.el && (b.targetGain ?? 0) > 0.002 && b.el.paused) b.el.play().catch(() => {});
  }
}

function resumeOnGesture() {
  if (gestureWait || !E.ctx) return;
  const evs = ['pointerdown', 'keydown', 'touchend'];
  gestureWait = () => {
    if (E.on && !document.hidden) {
      E.ctx.resume().then(resumeActiveMedia, () => {});
      resumeActiveMedia();
    }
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
      E.track?.el.pause();
      for (const b of Object.values(E.beds)) b.el?.pause();
      E.ctx.suspend().catch(() => {});
    } else if (E.on) {
      E.ctx.resume().then(
        () => resumeActiveMedia(),
        () => resumeOnGesture()
      );
      if (E.ctx.state !== 'running') resumeOnGesture();
    }
  });
  E.ctx.addEventListener?.('statechange', () => {
    const s = E.ctx.state;
    if ((s === 'interrupted' || s === 'suspended') && E.on && !document.hidden) {
      E.ctx.resume().catch(() => {});
      resumeOnGesture();
    }
  });
}

function disposeEngine() {
  E.on = false;
  E.albumOpen = false;
  clearTimeout(E.suspendTimer);
  E.driver?.stop();
  E.synth?.stopMotion();
  E.uninstallUi?.();
  E.uninstallUi = null;
  for (const rec of [...activeMedia]) killMedia(rec);
  for (const b of Object.values(E.beds)) killBed(b);
  fadingMusic.clear();
  fadingTracks.clear();
  E.music = null;
  E.track = null;
  E.beds = {};
  for (const key of Object.keys(E.loops)) killLoop(key);
  for (const set of voices.values()) for (const v of set) v.stop(0.02);
  voices.clear();
  try {
    E.graph?.master.disconnect();
  } catch {
    /* ignore */
  }
  E.graph = null;
  E.driver = null;
  bootPromise = null;
}

function boot() {
  if (E.graph) return Promise.resolve(true);
  if (bootPromise) return bootPromise;
  bootPromise = (async () => {
    // Kill any previous HMR engine instance sharing window.__audioCtx before booting a new one
    if (typeof window !== 'undefined' && typeof window.__ymAudioDispose === 'function') {
      window.__ymAudioDispose();
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try {
      E.ctx = window.__audioCtx || new AC();
      window.__audioCtx = E.ctx;
    } catch {
      return false;
    }
    E.graph = buildGraph(E.ctx);
    E.reverb = createRoomReverb(E.ctx, E.graph.reverb, glide);
    E.synth = createMicroSynth(E.ctx, {
      uiBus: E.graph.ui,
      sfxBus: E.graph.sfx,
      reverbInput: E.reverb.input,
      glide
    });
    E.fmt = pickFormat();
    wireGlobal();
    try {
      const r = await fetch('/audio/manifest.json', { cache: 'no-cache' });
      E.manifest = r.ok ? await r.json() : { sounds: {} };
    } catch {
      E.manifest = { sounds: {} };
    }
    E.driver = createScrollDriver({
      play,
      stopAll,
      setLoop,
      stopAllLoops,
      getLoaded,
      want,
      glide,
      bus,
      setScrollFx,
      syncListener,
      synth: E.synth,
      music,
      getCtx,
      isOn
    });
    E.uninstallUi = installUiSounds(play, E.synth);
    if (typeof window !== 'undefined') window.__ymAudioDispose = disposeEngine;
    want(UI_PRELOAD);
    return true;
  })().catch(() => {
    bootPromise = null;
    return false;
  });
  return bootPromise;
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => disposeEngine());
}

export function syncUiState(uiState) {
  if (!uiState) return;
  E.albumOpen = Boolean(uiState.albumOpen);
  E.selectedTrack = uiState.track ? { ...uiState.track } : null;
  if (E.graph) {
    setFxEvent('album', E.albumOpen);
    setFxEvent('menu', Boolean(uiState.menuOpen));
    setFxEvent('seek', Boolean(uiState.seeking));
  }
  E.driver?.freeze(Boolean(uiState.seeking));
}

export const syncAlbumState = syncUiState;

export async function setOn(on, { fromToggle = false, instant = false, albumState = null } = {}) {
  if (on) {
    E.on = true;
    if (albumState) {
      E.albumOpen = Boolean(albumState.albumOpen);
      E.selectedTrack = albumState.track ? { ...albumState.track } : null;
    }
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
    E.graph.master.gain.setTargetAtTime(1, E.ctx.currentTime, instant ? 0.22 : 0.35);
    setFxEvent('album', E.albumOpen);
    setFxEvent('menu', Boolean(albumState?.menuOpen));
    setFxEvent('seek', Boolean(albumState?.seeking));
    E.driver.freeze(Boolean(albumState?.seeking));
    // Prime Hero bed right away so music blooms simultaneously with the gate sound!
    if (instant && !E.albumOpen) load('bed-hero');
    E.driver.start();
    if (E.albumOpen) {
      musicStop(0.06);
      if (E.selectedTrack && !E.selectedTrack.hidden && E.selectedTrack.trackIdx != null) {
        trackPlay(E.selectedTrack.albumId, E.selectedTrack.trackIdx);
      } else {
        trackReq++;
        trackStop(0.06);
      }
    }
    if (fromToggle) cue('toggle', { on: true });
  } else {
    if (!E.graph) {
      E.on = false;
      return;
    }
    if (fromToggle) cue('toggle', { on: false });
    E.on = false;
    E.driver.stop();
    E.synth?.stopMotion();
    musicStop(0.06);
    trackReq++;
    trackStop(0.06);
    stopAllBeds(0.08);
    stopAllLoops(0.08);
    hold(E.graph.master.gain, E.ctx.currentTime);
    E.graph.master.gain.setTargetAtTime(0, E.ctx.currentTime + 0.06, 0.06);
    clearTimeout(E.suspendTimer);
    E.suspendTimer = setTimeout(() => {
      if (!E.on) E.ctx.suspend().catch(() => {});
    }, 600);
  }
}

if (import.meta.env.DEV) window.__ymAudio = { E, loaded, voices, play, cue, music, log: devLog, driver: () => E.driver?.debug() };
