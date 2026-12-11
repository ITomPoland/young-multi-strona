#!/usr/bin/env node
// =====================================================================
// AUDIO ENCODE: art/audio/ (raw WAV / MP3, outside git) -> public/audio/ (WebM/Opus + M4A/AAC)
// + public/audio/manifest.json, read by the engine (src/audio/engine.js).
//
//   node scripts/audio/encode.mjs            encode everything (only what changed)
//   node scripts/audio/encode.mjs --force    re-encode everything
//   node scripts/audio/encode.mjs --only=wall-burst,tower
//
// Per sound (SPEC below): trim the silence (one-shots), make loops seamless (the tail is
// crossfaded onto the head, equal power, then the loop points are exact), downmix ambiences to
// mono, normalise the loudness (EBU R128, measured; peaks <= -1 dBTP with a soft limiter),
// encode. Variants: <name>-a.wav, <name>-b.mp3 ... (any of wav / mp3 / flac / ogg / m4a / aiff).
// A sound with no source at all gets a generated placeholder (ffmpeg sine / noise) so the story
// can be tried out: it is marked `placeholder: true` in the manifest. The rapper's snippets go in
// art/audio/tracks/<name>.wav (`<name>@<seconds>` picks where the fragment starts, see SPEC).
// Needs ffmpeg + ffprobe on the PATH (libopus, aac).
// =====================================================================
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync, rmSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const SRC = join(ROOT, 'art/audio');
const TRACKS = join(SRC, 'tracks');
const PLACEHOLDERS = join(SRC, '_placeholders');
const TMP = join(SRC, '_tmp');
const OUT = join(ROOT, 'public/audio');
const SR = 48000;

const args = process.argv.slice(2);
const FORCE = args.includes('--force');
const ONLY = (args.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);

// ---------------------------------------------------------------------
// SPEC: one line per sound. Loudness targets (integrated LUFS): ambience ~ -30, SFX ~ -18,
// UI quieter, snippets ~ -16. The mix itself (how loud each plays) is in src/audio/soundMap.js.
//  kind:  'loop' (seamless, loop points in the manifest) | 'shot' (trimmed one-shot) | 'track'
//  mono:  downmix (ambiences, UI, small SFX): half the bytes
//  xf:    loop crossfade in seconds
//  kbps:  Opus bitrate (AAC gets ~1.6x)
//  ph:    placeholder recipe (ffmpeg lavfi) when there is no source yet
// ---------------------------------------------------------------------
const SFX = { kind: 'shot', lufs: -19, maxTp: -6, mono: false, kbps: 64 };
const SFX_M = { kind: 'shot', lufs: -21, maxTp: -8, mono: true, kbps: 48 }; // mono: crisp HRTF 3D point sources
const SUB = { kind: 'shot', lufs: -22, maxTp: -6, mono: false, kbps: 80, sub: true }; // sub-bass: minimal limiter drive
const UI = { kind: 'shot', lufs: -24, maxTp: -12, mono: true, kbps: 40 }; // SOTY headroom: never slams -1 dBTP!
const UI_HOVER = { kind: 'shot', lufs: -30, maxTp: -18, mono: true, kbps: 40 }; // Lusion/Igloo whisper hover
const LOOP_TEX = { kind: 'loop', lufs: -29, maxTp: -12, mono: true, xf: 0.45, kbps: 56 }; // Igloo velocity-driven mono loop
const ROOM_LOOP = { kind: 'loop', lufs: -31, maxTp: -15, mono: true, xf: 1.2, kbps: 48 }; // Igloo -32 LUFS room-tone

const SPEC = {
  // Boot sound gate ("Z dźwiękiem" — the only file loaded in index.html)
  'gate-insert': { ...SFX_M, lufs: -20, maxTp: -6, kbps: 44 },
  // Minimal tactile UI clicks, whisper hovers & precision switch toggle
  'ui-click': UI,
  'ui-hover': UI_HOVER,
  'ui-toggle': { ...UI, lufs: -25, maxTp: -13 },
  // S2-S3: Tiled room — wall charge riser, wall burst impact, bullet-time sub-drop
  'charge-riser': { ...SUB, lufs: -21 },
  'wall-burst': SUB,
  'bullet-time': { ...SUB, lufs: -24 },
  // S4 & Menu: dark low-pass cinematic sub-whoosh
  'deep-whoosh': { ...SUB, lufs: -22, kbps: 64 },
  // S5: Dark album tower — dark focus lock reveal & cavernous room-tone loop
  'album-reveal': { ...SFX_M, lufs: -20, maxTp: -5.5, kbps: 56 },
  'tower-sub-loop': ROOM_LOOP,
  // S5->S6->S7->S8: A24/Igloo architectural glass & pressure-shift world transitions
  'glass-pass': { ...SUB, lufs: -21, maxTp: -6, kbps: 80 },
  // S6: Clinic interactive crystalline particle texture (Igloo velocity-driven loop)
  'particles-loop': LOOP_TEX,
  // S8: CRT room — authentic 1990s Sony Trinitron channel static zap + thump
  'channel-switch': { ...SFX_M, lufs: -19, maxTp: -5 }
};
// Snippets & room beds: equal-power crossfaded seamless loops (ZERO fade-to-silence dips!)
// Beds are decoded as Web Audio AudioBuffers (`stream: false`) for sample-accurate 0 ms infinite looping!
const TRACK = { kind: 'track', lufs: -16, mono: false, kbps: 96, len: 24, xf: 1.2 };
const BED_TRACK = { kind: 'bed', lufs: -18, maxTp: -4, mono: false, kbps: 96, len: 60, xf: 2.0, loop: true };

const EXT = /\.(wav|mp3|flac|ogg|m4a|aiff?|webm)$/i;

// ---------------------------------------------------------------------
function run(cmd, argv, opts = {}) {
  const r = spawnSync(cmd, argv, { encoding: opts.binary ? 'buffer' : 'utf8', maxBuffer: 1 << 30 });
  if (r.error) throw r.error;
  if (r.status !== 0 && !opts.allowFail) {
    throw new Error(`${cmd} ${argv.join(' ')}\n${(r.stderr || '').toString().slice(-2000)}`);
  }
  return r;
}

function decode(file, channels) {
  const r = run('ffmpeg', ['-v', 'error', '-i', file, '-f', 'f32le', '-ac', String(channels), '-ar', String(SR), '-'], { binary: true });
  const buf = r.stdout;
  const f = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
  // de-interleave
  const n = Math.floor(f.length / channels);
  const out = [];
  for (let c = 0; c < channels; c++) {
    const ch = new Float32Array(n);
    for (let i = 0; i < n; i++) ch[i] = f[i * channels + c];
    out.push(ch);
  }
  return out;
}

function writeWav(file, chans) {
  const n = chans[0].length;
  const C = chans.length;
  const inter = new Float32Array(n * C);
  for (let c = 0; c < C; c++) {
    const ch = chans[c];
    for (let i = 0; i < n; i++) inter[i * C + c] = ch[i];
  }
  const data = Buffer.from(inter.buffer); // (little-endian on every machine this runs on)
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write('WAVE', 8);
  h.write('fmt ', 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(3, 20); // IEEE float
  h.writeUInt16LE(C, 22);
  h.writeUInt32LE(SR, 24);
  h.writeUInt32LE(SR * C * 4, 28);
  h.writeUInt16LE(C * 4, 32);
  h.writeUInt16LE(32, 34);
  h.write('data', 36);
  h.writeUInt32LE(data.length, 40);
  writeFileSync(file, Buffer.concat([h, data]));
}

const dbToLin = (db) => Math.pow(10, db / 20);

// trim leading / trailing silence (-60 dBFS), keep 4 ms before the first sound, fade the end
function trim(chans) {
  const n = chans[0].length;
  const th = dbToLin(-60);
  const loud = (i) => chans.some((c) => Math.abs(c[i]) > th);
  let a = 0;
  while (a < n && !loud(a)) a++;
  let b = n - 1;
  while (b > a && !loud(b)) b--;
  a = Math.max(0, a - Math.round(SR * 0.004));
  b = Math.min(n, b + Math.round(SR * 0.03));
  const out = chans.map((c) => c.slice(a, b));
  const fade = Math.min(Math.round(SR * 0.012), out[0].length >> 2);
  for (const c of out) {
    for (let i = 0; i < fade; i++) c[c.length - 1 - i] *= i / fade;
    const fi = Math.min(Math.round(SR * 0.002), c.length >> 3);
    for (let i = 0; i < fi; i++) c[i] *= i / fi;
  }
  return out;
}

// seamless loop: the last `xf` seconds fade out over the first `xf` seconds fading in
// (equal power), the result is `len - xf` long and wraps without a seam
function makeLoop(chans, xf) {
  const n = chans[0].length;
  const x = Math.min(Math.round(xf * SR), Math.floor(n / 3));
  const len = n - x;
  return chans.map((c) => {
    const out = c.slice(0, len);
    for (let i = 0; i < x; i++) {
      const t = (i + 0.5) / x;
      out[i] = c[i] * Math.sin((t * Math.PI) / 2) + c[len + i] * Math.cos((t * Math.PI) / 2);
    }
    return out;
  });
}

function measure(file) {
  const r = run('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af', 'ebur128=peak=true', '-f', 'null', '-'], { allowFail: true });
  const s = r.stderr.split('Summary:').pop() || '';
  const I = parseFloat((s.match(/I:\s+(-?[\d.]+) LUFS/) || [])[1]);
  const TP = parseFloat((s.match(/Peak:\s+(-?[\d.]+|-inf) dBFS/) || [])[1]);
  if (Number.isFinite(I) && I > -69) return { I, TP: Number.isFinite(TP) ? TP : 0 };
  // too short for the 400 ms gate: fall back on the RMS level as a loudness proxy
  const a = run('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af', 'astats=metadata=0', '-f', 'null', '-'], { allowFail: true });
  const rms = parseFloat((a.stderr.match(/Overall[\s\S]*?RMS level dB:\s+(-?[\d.]+)/) || [])[1]);
  const pk = parseFloat((a.stderr.match(/Overall[\s\S]*?Peak level dB:\s+(-?[\d.]+)/) || [])[1]);
  return { I: Number.isFinite(rms) ? rms : -30, TP: Number.isFinite(pk) ? pk : 0 };
}

function encode(wav, base, spec, gainDb) {
  // gain to the target, then a soft limiter (it may shave up to a few dB off the loudest
  // transients) so true peaks stay under -1 dBTP
  const af = `volume=${gainDb.toFixed(2)}dB,alimiter=limit=${dbToLin(-1.5).toFixed(4)}:attack=2:release=40:level=disabled`;
  const ch = spec.mono ? '1' : '2';
  const opus = join(OUT, `${base}.webm`);
  const aac = join(OUT, `${base}.m4a`);
  run('ffmpeg', ['-v', 'error', '-y', '-i', wav, '-af', af, '-ac', ch, '-ar', '48000', '-c:a', 'libopus', '-b:a', `${spec.kbps}k`, '-vbr', 'on', '-application', 'audio', '-map_metadata', '-1', opus]);
  run('ffmpeg', ['-v', 'error', '-y', '-i', wav, '-af', af, '-ac', ch, '-ar', '48000', '-c:a', 'aac', '-b:a', `${Math.round(spec.kbps * 1.6)}k`, '-movflags', '+faststart', '-map_metadata', '-1', aac]);
  return { webm: statSync(opus).size, m4a: statSync(aac).size };
}

// ---------------------------------------------------------------------
mkdirSync(OUT, { recursive: true });
mkdirSync(TMP, { recursive: true });
const manifestPath = join(OUT, 'manifest.json');
const old = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : { sounds: {} };
const manifest = { generated: new Date().toISOString(), formats: ['webm', 'm4a'], sounds: {} };

const srcFiles = existsSync(SRC) ? readdirSync(SRC).filter((f) => EXT.test(f)) : [];
const trackFiles = existsSync(TRACKS) ? readdirSync(TRACKS).filter((f) => EXT.test(f)) : [];

// name -> [{ variant, file }]
function variantsOf(name) {
  const re = new RegExp(`^${name.replace(/[-]/g, '\\-')}(?:-([a-z]))?\\.`, 'i');
  return srcFiles
    .map((f) => ({ f, m: f.match(re) }))
    .filter((x) => x.m)
    .map((x) => ({ variant: (x.m[1] || 'a').toLowerCase(), file: join(SRC, x.f) }))
    .sort((a, b) => a.variant.localeCompare(b.variant));
}

function placeholder(name, spec) {
  mkdirSync(PLACEHOLDERS, { recursive: true });
  const file = join(PLACEHOLDERS, `${name}-a.wav`);
  if (!existsSync(file) || FORCE) {
    const ph = spec.ph || {
      dur: spec.kind === 'loop' ? 8 : 1,
      lavfi: spec.kind === 'loop' ? 'anoisesrc=d=8:c=pink:a=0.3:r=48000' : 'sine=f=660:d=1:r=48000',
      af: spec.kind === 'loop' ? 'lowpass=f=800' : 'afade=t=out:st=0.05:d=0.9'
    };
    run('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', ph.lavfi, '-af', ph.af, '-ar', '48000', file]);
  }
  return [{ variant: 'a', file }];
}

function processOne(name, spec, sources, isPlaceholder) {
  const variants = [];
  let info = {};
  for (const { variant, file } of sources) {
    const base = `${name}-${variant}`;
    const mtime = statSync(file).mtimeMs;
    const prev = old.sounds?.[name]?.files?.[variant];
    const outOk = existsSync(join(OUT, `${base}.webm`)) && existsSync(join(OUT, `${base}.m4a`));
    const asked = ONLY.length ? ONLY.includes(name) : FORCE;
    const unchanged = prev && prev.mtime === mtime && outOk;
    if (!asked && (unchanged || (ONLY.length && prev && outOk))) {
      variants.push(variant);
      info[variant] = prev;
      continue;
    }
    let chans = decode(file, spec.mono ? 1 : 2);
    let start = 0;
    if (spec.kind === 'bed') {
      // Trim dead leading/trailing silence (e.g. bed-hero's 2.4s silent tail) so crossfade blends real audio!
      const n0 = chans[0].length;
      const th = dbToLin(-46);
      const loud = (i) => chans.some((c) => Math.abs(c[i]) > th);
      let a = 0;
      while (a < n0 && !loud(a)) a++;
      let b = n0 - 1;
      while (b > a && !loud(b)) b--;
      // Stay slightly inside the active body so existing micro-ramps never create an audible dip
      a = Math.min(b, a + Math.round(SR * 0.08));
      b = Math.max(a + Math.round(SR * 2), b - Math.round(SR * 0.12));
      const maxLen = Math.round((spec.len || 60) * SR);
      chans = chans.map((c) => c.slice(a, Math.min(b, a + maxLen)));
      chans = makeLoop(chans, spec.xf ?? 2.0);
    } else if (spec.kind === 'track') {
      // <name>@<seconds>.wav picks the start; seamless equal-power loop (no fade-to-silence dip!)
      const at = parseFloat((file.match(/@([\d.]+)\./) || [])[1]) || 0;
      start = Math.round(at * SR);
      const len = Math.round((spec.len || 20) * SR);
      chans = chans.map((c) => c.slice(start, start + len));
      chans = makeLoop(chans, spec.xf ?? 1.2);
    } else if (spec.kind === 'loop') {
      chans = makeLoop(chans, spec.xf ?? 1);
    } else {
      chans = trim(chans);
    }
    const tmp = join(TMP, `${base}.wav`);
    writeWav(tmp, chans);
    const { I, TP } = measure(tmp);
    let gain = spec.lufs - I;
    // SOTY headroom cap: short transients (<400ms) fool EBU R128 gating and would slam -1 dBTP
    // without an explicit maxTp ceiling (measured from Igloo Inc & Lusion v3: -12..-18 dBTP for UI)
    const tpCap = spec.maxTp ?? -1.5;
    const maxDrive = spec.maxTp != null ? 0 : spec.sub ? 1.5 : 3.5;
    gain = Math.min(gain, tpCap - TP + maxDrive);
    const bytes = encode(tmp, base, spec, gain);
    const dur = chans[0].length / SR;
    info[variant] = { mtime, dur: +dur.toFixed(4), bytes, lufsIn: +I.toFixed(1), gain: +gain.toFixed(1) };
    variants.push(variant);
    console.log(`  ${base.padEnd(24)} ${dur.toFixed(2).padStart(6)} s  ${I.toFixed(1)} LUFS -> ${spec.lufs}  ${(bytes.webm / 1024).toFixed(1)} KB webm${isPlaceholder ? '  (placeholder)' : ''}`);
  }
  const first = info[variants[0]];
  const entry = {
    variants,
    dur: first?.dur ?? 0,
    loop: spec.kind === 'loop' || spec.kind === 'bed' ? [0, first?.dur ?? 0] : null,
    mono: !!spec.mono,
    stream: spec.kind === 'track',
    placeholder: !!isPlaceholder,
    files: info
  };
  manifest.sounds[name] = entry;
}

console.log(`audio: ${SRC} -> ${OUT}`);
for (const [name, spec] of Object.entries(SPEC)) {
  let sources = variantsOf(name);
  let ph = false;
  if (!sources.length) {
    sources = placeholder(name, spec);
    ph = true;
  }
  processOne(name, spec, sources, ph);
}
// snippets: every file in art/audio/tracks/ (name before the optional @seconds)
for (const f of trackFiles) {
  const name = f.replace(/@.*$|\.[^.]+$/g, '');
  const spec = name.startsWith('bed-') || name === 'ambient-bed' ? BED_TRACK : SPEC[name] && SPEC[name].kind === 'track' ? SPEC[name] : TRACK;
  processOne(name, spec, [{ variant: 'a', file: join(TRACKS, f) }], false);
}

// drop outputs nobody refers to any more
const keep = new Set();
for (const [name, e] of Object.entries(manifest.sounds)) for (const v of e.variants) {
  keep.add(`${name}-${v}.webm`);
  keep.add(`${name}-${v}.m4a`);
}
for (const f of readdirSync(OUT)) if (/\.(webm|m4a)$/.test(f) && !keep.has(f)) rmSync(join(OUT, f));
rmSync(TMP, { recursive: true, force: true });

writeFileSync(manifestPath, JSON.stringify(manifest, null, 1) + '\n');
const total = Object.values(manifest.sounds).reduce((s, e) => s + Object.values(e.files).reduce((a, f) => a + f.bytes.webm, 0), 0);
const phs = Object.entries(manifest.sounds).filter(([, e]) => e.placeholder).map(([n]) => n);
console.log(`manifest: ${Object.keys(manifest.sounds).length} sounds, ${(total / 1024).toFixed(0)} KB (webm)`);
if (phs.length) console.log(`placeholders (no source in art/audio yet): ${phs.join(', ')}`);
