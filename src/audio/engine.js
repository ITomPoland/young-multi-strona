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
  levelBuf: null
};

const cache = new Map();
const loaded = new Map();
const voices = new Map();
const activeMedia = new Set(); // tracks EVERY <audio> element so zero orphans can ever survive
const fadingMusic = new Set();
const fadingTracks = new Set();
const reversedCache = new WeakMap();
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

  // Transparent safety limiter
  g.limiter = ctx.createDynamicsCompressor();
  g.limiter.threshold.value = -3;
  g.limiter.knee.value = 6;
  g.limiter.ratio.value = 12;
  g.limiter.attack.value = 0.002;
  g.limiter.release.value = 0.18;

  g.meter = ctx.createAnalyser();
  g.meter.fftSize = 256;
  g.meter.smoothingTimeConstant = 0.65;

  g.master.connect(g.limiter);
  g.limiter.connect(g.meter);
  g.meter.connect(ctx.destination);

  // Shared world low-pass (bullet time, LOST MEDIA, menu, album open)
  g.fx = ctx.createBiquadFilter();
  g.fx.type = 'lowpass';
  g.fx.frequency.value = 20000;
  g.fx.Q.value = 0.7;
  g.fx.connect(g.master);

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

export function syncListener(camPos, camFwd, camUp, room) {
  if (!E.ctx || !E.on) return;
  const l = E.ctx.listener;
  const t = E.ctx.currentTime;
  if (l.positionX) {
    l.positionX.setTargetAtTime(camPos[0], t, 0.03);
    l.positionY.setTargetAtTime(camPos[1], t, 0.03);
    l.positionZ.setTargetAtTime(camPos[2], t, 0.03);
    l.forwardX.setTargetAtTime(camFwd[0], t, 0.03);
    l.forwardY.setTargetAtTime(camFwd[1], t, 0.03);
    l.forwardZ.setTargetAtTime(camFwd[2], t, 0.03);
    l.upX.setTargetAtTime(camUp[0], t, 0.03);
    l.upY.setTargetAtTime(camUp[1], t, 0.03);
    l.upZ.setTargetAtTime(camUp[2], t, 0.03);
  } else if (l.setPosition) {
    l.setPosition(camPos[0], camPos[1], camPos[2]);
    l.setOrientation(camFwd[0], camFwd[1], camFwd[2], camUp[0], camUp[1], camUp[2]);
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

function pickVariant(id, n) {
  if (n <= 1) return 0;
  const last = lastVariant.get(id) ?? -1;
  let v = Math.floor(Math.random() * (n - 1));
  if (v >= last) v += 1;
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

  if (o.pos) {
    // True 3D HRTF placement at the object's world coordinates
    const panner = makePanner(o.pos, { refDist: o.refDist ?? 3.5, rolloff: o.rolloff ?? 0.5 });
    g.connect(panner);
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
    g.connect(sp);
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
    g.connect(dest);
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

// ---------------------------------------------------------------- Multi-bed section crossfader + 3D spatialized music snippets
function ensureBed(id) {
  if (E.beds[id]) return E.beds[id];
  if (!hasTrack(id) || !E.graph) return null;
  const meta = E.manifest.sounds[id];
  try {
    const el = new Audio();
    el.crossOrigin = 'anonymous';
    el.preload = 'auto';
    // bed-merch (the box, then the TV room): the song last listened to in an album, if any
    // (album previews are mastered ~8 dB hotter than the beds: trimmed to sit in the same place)
    const pick = id === 'bed-merch' ? E.lastHeard : null;
    el.src = pick ? pick.url : urlOf(id, meta.variants[0]);
    el.loop = true;
    const node = E.ctx.createMediaElementSource(el);
    const hp = E.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 30;
    hp.Q.value = 0.6;
    const lp = E.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1800;
    lp.Q.value = 0.6;
    const g = E.ctx.createGain();
    g.gain.value = 0;
    const panner = makePanner([0, 0, -3], { refDist: 3.5, rolloff: 0.55 });
    node.connect(hp);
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
    const b = { id, el, node, hp, lp, g, panner, rv, silentFor: 0, dead: false, srcKey: pick ? pick.key : 'default', trim: pick ? 0.4 : 1 };
    E.beds[id] = b;
    playMediaSafe(b);
    return b;
  } catch {
    return null;
  }
}

// Smoothly crossfade any active section beds (bed-hero, bed-clinic, bed-merch)
function setBedsState(targets, dt = 1 / 60) {
  const mult = E.track ? 0.0 : E.music ? 0.1 : 1.0;
  for (const id of Object.keys(targets)) {
    const cfg = targets[id];
    let b = E.beds[id];
    // a new song was picked since this bed was made: swap it while it is silent (never mid-play)
    if (b && id === 'bed-merch' && b.srcKey !== (E.lastHeard?.key ?? 'default') && b.g.gain.value < 0.003) {
      delete E.beds[id];
      b.dead = true;
      killMedia(b);
      b = null;
    }
    const targetGain = (cfg?.gain ?? 0) * mult * (b?.trim ?? (id === 'bed-merch' && E.lastHeard ? 0.4 : 1));
    if (!b) {
      if (targetGain > 0.004) b = ensureBed(id);
      if (!b) continue;
    }
    b.targetGain = targetGain;
    if (targetGain > 0.004 && b.el.paused && E.on && !document.hidden) {
      playMediaSafe(b);
    }
    const tau = cfg.tau ?? 0.42;
    glide(b.g.gain, targetGain, tau, 0.002);
    glide(b.hp.frequency, cfg.hpHz ?? 30, tau, 0.01);
    glide(b.lp.frequency, cfg.lpHz ?? 2200, tau, 0.01);
    if (b.panner && cfg.pos) {
      setPannerPos(b.panner, cfg.pos, true);
      if (cfg.refDist != null && b.panner.refDistance !== cfg.refDist) b.panner.refDistance = cfg.refDist;
      if (cfg.rolloff != null && b.panner.rolloffFactor !== cfg.rolloff) b.panner.rolloffFactor = cfg.rolloff;
    }
    // Time-based silence auto-pause (1.8s regardless of 60Hz vs 144Hz refresh rate)
    if (targetGain < 0.002) {
      b.silentFor += Math.min(Math.max(dt, 0), 0.1);
      if (b.silentFor >= 1.8 && !b.el.paused) b.el.pause();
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
    setTimeout(() => killMedia(b), Math.max(80, fade * 4000));
  }
}

function musicPlay(id, { rate = 1, pos = null, refDist = 6.5, reverb = 0.35 } = {}) {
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
    el.loop = false;
    el.playbackRate = rate;
    el.preservesPitch = false;
    el.webkitPreservesPitch = false;
    const node = E.ctx.createMediaElementSource(el);
    const g = E.ctx.createGain();
    g.gain.value = 0;
    node.connect(g);

    let panner = null;
    let rvSend = null;
    if (pos) {
      panner = makePanner(pos, { refDist, rolloff: 0.42 });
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
    const rec = { id, el, node, g, panner, rvSend, dead: false, timer: null };
    E.music = rec;
    playMediaSafe(rec);
  } catch {
    E.music = null;
  }
}

function musicSetPos(pos) {
  if (E.music?.panner && pos) setPannerPos(E.music.panner, pos, true);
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
      // its exit: one whoosh only)
      if (E.albumOpen === Boolean(d.open)) break;
      E.albumOpen = Boolean(d.open);
      if (!E.albumOpen) E.selectedTrack = null;
      play('deep-whoosh', {
        bus: 'ui',
        gain: d.open ? 0.32 : 0.22,
        reverse: !d.open,
        rate: d.open ? 1.22 : 1.35,
        vary: 0.6,
        max: 2
      });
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
      if (loaded.has('ui-click')) {
        play('ui-click', { bus: 'ui', gain: 0.62, detune: d.on ? 240 : -320, max: 2 });
      } else {
        E.synth.toggle?.(Boolean(d.on));
      }
      break;
    case 'dvd-action':
      E.synth.dvdAction?.(d.action || 'flip', Boolean(d.on), spatialState.pointerPan * 0.6);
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
    if (!b.dead && (b.targetGain ?? 0) > 0.002 && b.el.paused) b.el.play().catch(() => {});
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
      for (const b of Object.values(E.beds)) b.el.pause();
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
  fadingMusic.clear();
  fadingTracks.clear();
  E.music = null;
  E.track = null;
  E.beds = {};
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
    if (instant && !E.albumOpen) ensureBed('bed-hero');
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
    hold(E.graph.master.gain, E.ctx.currentTime);
    E.graph.master.gain.setTargetAtTime(0, E.ctx.currentTime + 0.06, 0.06);
    clearTimeout(E.suspendTimer);
    E.suspendTimer = setTimeout(() => {
      if (!E.on) E.ctx.suspend().catch(() => {});
    }, 600);
  }
}

if (import.meta.env.DEV) window.__ymAudio = { E, loaded, voices, play, cue, music, log: devLog, driver: () => E.driver?.debug() };
