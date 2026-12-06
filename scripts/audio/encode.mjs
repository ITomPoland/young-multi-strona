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
const AMB = { kind: 'loop', lufs: -30, mono: true, xf: 1.2, kbps: 40 };
const SFX = { kind: 'shot', lufs: -18, mono: false, kbps: 64 };
const SFX_M = { kind: 'shot', lufs: -18, mono: true, kbps: 48 };
const UI = { kind: 'shot', lufs: -26, mono: true, kbps: 40 };

const SPEC = {
  // entrance
  'gate-insert': { ...SFX_M, lufs: -20, kbps: 40 }, // the only file the boot loads (~10 KB)
  'tape-hiss': { ...AMB, lufs: -36, xf: 1.5, kbps: 32 },
  // S1-S2
  'hero-room': AMB,
  'dust-pull': { ...SFX, lufs: -22 },
  'cracks-charge': { ...SFX, lufs: -20 },
  'wall-burst': { ...SFX, kbps: 80 },
  // S3-S4
  'bullet-time': { ...SFX, kbps: 80 },
  'whip-hole': SFX,
  // S5
  tower: { ...AMB, lufs: -29 },
  'panel-lock': { ...SFX_M, lufs: -22 },
  'lost-media-glitch': SFX,
  'album-open': { ...SFX, lufs: -20 },
  // S6
  'lens-reveal': SFX,
  clinic: AMB,
  'capsule-seal': SFX_M,
  'laser-scan': { kind: 'loop', lufs: -22, mono: true, xf: 0.25, kbps: 40 },
  particles: SFX,
  morph: { ...SFX, lufs: -20 },
  // S7
  'dvd-flip': SFX,
  'dvd-case': SFX_M,
  // S8
  'crt-room': AMB,
  'crt-pull': {
    ...SFX,
    lufs: -22,
    // placeholder: a low airy pull-back (brown noise swelling under a falling band-pass)
    ph: { dur: 3, lavfi: 'anoisesrc=d=3:c=brown:a=0.6:r=48000', af: 'bandpass=f=420:w=500,afade=t=in:d=1.4:curve=qsin,afade=t=out:st=2.1:d=0.9,asetrate=48000*0.9,aresample=48000' }
  },
  'channel-switch': SFX_M,
  'teletext-beep': UI,
  'dive-in': SFX,
  // tape seek + UI
  'tape-wind': { kind: 'loop', lufs: -20, mono: true, xf: 0.25, kbps: 40 },
  'vcr-stop': { ...SFX_M, lufs: -20 },
  'ui-hover': { ...UI, lufs: -32 },
  'ui-click': UI,
  'menu-wave': { ...SFX, lufs: -22 },
  // the rapper's snippets (art/audio/tracks/), streamed through <audio>: stereo, -16 LUFS
  // 'za-kazdym-razem': { kind: 'track', lufs: -16, mono: false, kbps: 96, len: 15 },
};
const TRACK = { kind: 'track', lufs: -16, mono: false, kbps: 96, len: 20 };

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
    if (spec.kind === 'track') {
      // <name>@<seconds>.wav picks the start; `len` seconds with 0.5 s fades
      const at = parseFloat((file.match(/@([\d.]+)\./) || [])[1]) || 0;
      start = Math.round(at * SR);
      const len = Math.round((spec.len || 20) * SR);
      chans = chans.map((c) => c.slice(start, start + len));
      const f = Math.round(0.5 * SR);
      for (const c of chans) for (let i = 0; i < f && i < c.length; i++) {
        c[i] *= i / f;
        c[c.length - 1 - i] *= i / f;
      }
    } else if (spec.kind === 'loop') {
      chans = makeLoop(chans, spec.xf ?? 1);
    } else {
      chans = trim(chans);
    }
    const tmp = join(TMP, `${base}.wav`);
    writeWav(tmp, chans);
    const { I, TP } = measure(tmp);
    let gain = spec.lufs - I;
    // a little limiting is fine (it is what a fast flick does anyway); more and it pumps
    gain = Math.min(gain, -1 - TP + 6);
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
    loop: spec.kind === 'loop' ? [0, first?.dur ?? 0] : null,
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
  const spec = SPEC[name] && SPEC[name].kind === 'track' ? SPEC[name] : TRACK;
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
