// =====================================================================
// 3D ROOM ACOUSTICS: procedural stereo ConvolverNode impulse responses
// (0 KB download, generated once in ~2 ms) that place every 3D sound
// inside the actual space on screen:
//   - tiled  (S0-S3): crisp ceramic chamber reflections
//   - tower  (S5)   : vast dark cavernous cylinder void
//   - clinic (S6)   : cool, sterile, glassy bright atrium
//   - merch  (S7)   : dark architectural showroom
//   - crt    (S8)   : small, intimate, warm room around the TV
// =====================================================================

// Deterministic PRNG so the impulse responses sound identical on every visit
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Build a clean stereo impulse response with distinct early reflections + smooth diffuse tail
function buildIR(ctx, { duration, decay, preDelay = 0.008, earlyCount = 14, earlySpread = 0.045, damp = 0.55, seed = 42 }) {
  const sr = ctx.sampleRate;
  const len = Math.max(1, Math.floor(duration * sr));
  const buf = ctx.createBuffer(2, len, sr);
  const rand = mulberry32(seed);
  const preN = Math.floor(preDelay * sr);

  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);

    // 1. Discrete early reflections (stereo decorrelated -> instant 3D sense of walls)
    for (let k = 0; k < earlyCount; k++) {
      const t = preDelay + Math.pow((k + 0.3 + rand() * 0.6) / earlyCount, 1.35) * earlySpread;
      const idx = Math.floor(t * sr);
      if (idx < len) {
        const amp = (0.52 / Math.sqrt(k + 1)) * (rand() < 0.5 ? -1 : 1) * (0.75 + rand() * 0.4);
        data[idx] += amp;
      }
    }

    // 2. Smooth exponential diffuse tail with gentle one-pole low-pass damping
    let lp = 0;
    const alpha = 1 - damp;
    for (let i = preN; i < len; i++) {
      const t = (i - preN) / (len - preN);
      const env = Math.pow(1 - t, decay) * Math.min(1, (i - preN) / (sr * 0.018));
      const white = (rand() * 2 - 1) * 0.24;
      lp += alpha * (white - lp);
      data[i] += lp * env;
    }

    // Peak-normalize gently so wet send levels stay predictable across spaces
    let max = 0;
    for (let i = 0; i < len; i++) {
      const v = Math.abs(data[i]);
      if (v > max) max = v;
    }
    if (max > 0) {
      const norm = 0.7 / max;
      for (let i = 0; i < len; i++) data[i] *= norm;
    }
  }
  return buf;
}

// Per-room acoustic profiles: [tightWet, hallWet, toneHz]
const ROOM_PROFILES = {
  tiled:  { tight: 0.36, hall: 0.08, hz: 4400 }, // reflective ceramic chamber
  tower:  { tight: 0.12, hall: 0.48, hz: 2200 }, // monumental dark cylinder void
  clinic: { tight: 0.32, hall: 0.30, hz: 6800 }, // cold sterile glass atrium
  merch:  { tight: 0.20, hall: 0.26, hz: 2600 }, // inverted dark showroom
  crt:    { tight: 0.26, hall: 0.05, hz: 1750 }  // small warm room with CRT
};

export function createRoomReverb(ctx, dest, glide) {
  const input = ctx.createGain();
  input.gain.value = 1;

  // High-pass reverb input at 110 Hz so sub-bass stays razor-tight and never muddies the room
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 110;
  hp.Q.value = 0.6;
  input.connect(hp);

  const tone = ctx.createBiquadFilter();
  tone.type = 'lowpass';
  tone.frequency.value = 4400;
  tone.Q.value = 0.5;
  hp.connect(tone);

  const tightConv = ctx.createConvolver();
  tightConv.buffer = buildIR(ctx, { duration: 0.85, decay: 2.8, preDelay: 0.006, earlyCount: 16, earlySpread: 0.036, damp: 0.35, seed: 101 });
  const tightGain = ctx.createGain();
  tightGain.gain.value = ROOM_PROFILES.tiled.tight;
  tone.connect(tightConv);
  tightConv.connect(tightGain);
  tightGain.connect(dest);

  const hallConv = ctx.createConvolver();
  hallConv.buffer = buildIR(ctx, { duration: 2.35, decay: 2.3, preDelay: 0.022, earlyCount: 18, earlySpread: 0.075, damp: 0.55, seed: 707 });
  const hallGain = ctx.createGain();
  hallGain.gain.value = ROOM_PROFILES.tiled.hall;
  tone.connect(hallConv);
  hallConv.connect(hallGain);
  hallGain.connect(dest);

  let currentRoom = 'tiled';

  return {
    input,
    setRoom(room) {
      if (room === currentRoom) return;
      const p = ROOM_PROFILES[room] || ROOM_PROFILES.tiled;
      currentRoom = room;
      glide(tightGain.gain, p.tight, 0.35, 0.004);
      glide(hallGain.gain, p.hall, 0.35, 0.004);
      glide(tone.frequency, p.hz, 0.35, 0.01);
    },
    currentRoom: () => currentRoom
  };
}
