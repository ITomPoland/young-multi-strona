#!/usr/bin/env node
// =====================================================================
// BATCH TRACK PREPARER: official 30s Apple Music / iTunes previews
// (or local masters dropped into art/audio/raw/<albumId>/<idx>.wav)
//   -> smart RMS + transient hook detector (picks the punchiest 14 s!)
//   -> EBU R128 loudness normalisation (-16 LUFS) + silky crossfades
//   -> public/audio/tracks/<albumId>/<index>.webm & .m4a (lazy-loaded
//      per track in AlbumScene) + public/audio/tracks/manifest.json
//   -> flagship album snippets + slowed dark `ambient-bed` loop into
//      art/audio/tracks/ (picked up automatically by scripts/audio/encode.mjs).
//
// Usage:
//   node scripts/audio/prepare-tracks.mjs              (only new/changed)
//   node scripts/audio/prepare-tracks.mjs --force      (re-slice & re-encode all)
//   node scripts/audio/prepare-tracks.mjs --len=14     (custom snippet length in s)
// =====================================================================
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const RAW_DIR = join(ROOT, 'art/audio/raw');
const CACHE_DIR = join(ROOT, 'art/audio/_previews');
const ART_TRACKS = join(ROOT, 'art/audio/tracks');
const OUT_TRACKS = join(ROOT, 'public/audio/tracks');
const TMP_DIR = join(ROOT, 'art/audio/_tmp_tracks');

const args = process.argv.slice(2);
const FORCE = args.includes('--force');
const LEN_ARG = args.find((a) => a.startsWith('--len='));
const SNIPPET_LEN = LEN_ARG ? Math.max(6, Math.min(26, parseFloat(LEN_ARG.slice(6)) || 14)) : 14;
const SR = 48000;

// Official Apple Music / iTunes collection IDs for Young Multi (artistId: 1038907874)
const COLLECTIONS = {
  'nowa-fala': [1316959644, 1038907873], // Nowa Fala (19) + Nie wiem single (1)
  trapstar: [1441642897],
  'trap-after-death': [1611461234],
  toxic: [1596310022],
  'lost-media': [
    6831251837, // Red Alabaster (Intro)
    1756480303, // Power Up
    6844637311, // CHROME BABY
    6836876495, // Za każdym ra2em (feat. Jula)
    1724756553, // Młody Manson (feat. Szpaku, Lucassi)
    1769355593, // AK47
    1845163826, // Gdzie mój dom?
    6845812459 //  the album itself (out 11.12.2026): last, so the tracks above keep their single previews
  ]
};

// Tracklists mirroring src/data/albums.js (order = 0-based index used by AlbumScene)
const ALBUM_TRACKS = {
  'nowa-fala': [
    'Nowy sezon', 'Skrrrt (feat. Beteo)', 'Diamenty (feat. Bedoes)', 'Plotki', 'Więcej',
    'Nowa Fala', 'Pytasz mnie (feat. Merghani)', 'Dron (feat. Nocny Sosa)', 'Beast Mode', 'Trap',
    'Kim ty jesteś?', 'Pusta szklanka', 'Warszawa nocą (feat. TXNSHI)', 'Czemu nie wierzyłeś',
    'Plecak', 'Pogba', 'Lifestyle', 'Ona dzwoni (feat. Merghani)',
    'Hollywood (feat. Young Jacob, Raff J.R)', 'Nie wiem'
  ],
  trapstar: [
    'Self Made', 'Podziały (feat. Peja)', 'Ronaldinho', 'Córka tatusia', 'Trap II',
    'Plan', 'Błysk flesza', 'Skrzydła', 'Kosmita (feat. Żabson)', 'Jeden dzień',
    'Noc rozliczenia', 'High Life', 'Kiedy odejdę (feat. Bedoes)'
  ],
  'trap-after-death': [
    '9 żyć', 'Skate 3', 'Torba', 'Modelki (feat. Aleshen)', 'Trotyl',
    'Trap Forteca (feat. Simpson)', 'Fck Fame (feat. A.M, Skengdo)', 'Fake Freestyle',
    'Drip (feat. Co Cash)', 'Tsunami', '10K (feat. Matiskater)', 'K4FLE! (feat. Żabson)'
  ],
  toxic: [
    'Bez serca (feat. Miszel, Matiskater)', 'Ballada o samotności (vlone)', 'Toxic Luv (feat. White 2115)',
    'Przekręt (feat. Trill Pem)', '48100', 'Oscar (feat. White Widow)', 'Mam już dość', 'Beksa',
    'Bardzo boli', 'Fanta (feat. Waima)', 'Nigdy nie śpię', 'Ziomeczki ziomy', 'S3N!', 'Sól',
    'Wolność', 'Blik', 'Trill', 'Toast'
  ],
  'lost-media': [
    'Red Alabaster (Intro)',
    'H0rcruX',
    'shadow!',
    'Baldwin (ja wiem)',
    '10B',
    'Power Up',
    'CHROME BABY',
    'Lost Media (Interlude)',
    'Kolejny upadek',
    'Gourmet',
    'Za każdym ra2em (feat. Jula)',
    'Młody Manson (feat. Szpaku, Lucassi)',
    'pokaż prawdę mi',
    'AK47',
    'JB',
    'Ibuprom albo kush',
    'nostalgia c0re </3',
    'designer s€x',
    'Gdzie mój dom?',
    '2015 (Outro)'
  ]
};

// Flagship tracks used for the 3D Tower covers (S5), Single bullet-time (S3), and dark ambient bed
const FLAGSHIPS = [
  { id: 'nowa-fala', album: 'nowa-fala', trackIdx: 5, len: 18, style: 'clean' },          // Nowa Fala
  { id: 'trapstar', album: 'trapstar', trackIdx: 5, len: 18, style: 'clean' },            // Plan
  { id: 'trap-after-death', album: 'trap-after-death', trackIdx: 0, len: 18, style: 'clean' }, // 9 żyć
  { id: 'toxic', album: 'toxic', trackIdx: 2, len: 18, style: 'clean' },                  // Toxic Luv
  { id: 'chrome-baby', album: 'lost-media', trackIdx: 6, len: 18, style: 'clean' },       // CHROME BABY (S3 single)
  { id: 'lost-media-teaser', album: 'lost-media', trackIdx: 5, len: 18, style: 'clean' }, // Power Up (3D tower cover!)
  { id: 'bed-hero', album: 'lost-media', trackIdx: 0, len: 24, style: 'bed' },            // Red Alabaster (Intro) -> Hero 3D wall
  { id: 'bed-clinic', album: 'lost-media', trackIdx: 18, len: 24, style: 'bed' },         // Gdzie mój dom? -> Clinic 3D capsule
  { id: 'bed-merch', album: 'lost-media', trackIdx: 13, len: 24, style: 'clean' }         // AK47 full-range -> muffled live in Merch (520 Hz), opens crystal-clear (16 kHz) in CRT room!
];

// --------------------------------------------------------------------- helpers
function run(cmd, argv, opts = {}) {
  const r = spawnSync(cmd, argv, { encoding: opts.binary ? 'buffer' : 'utf8', maxBuffer: 1 << 29 });
  if (r.error) throw r.error;
  if (r.status !== 0 && !opts.allowFail) {
    throw new Error(`${cmd} ${argv.join(' ')}\n${(r.stderr || '').toString().slice(-1500)}`);
  }
  return r;
}

function normTitle(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/\(.*?\)|\[.*?\]/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ł/g, 'l')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function scoreMatch(wanted, candidate) {
  const a = normTitle(wanted);
  const b = normTitle(candidate);
  if (!a || !b) return 0;
  if (a === b) return 100;
  if (b.startsWith(a) || a.startsWith(b)) return 88;
  if (b.includes(a) || a.includes(b)) return 75;
  const wa = new Set(a.split(' '));
  const wb = new Set(b.split(' '));
  let hit = 0;
  for (const w of wa) if (wb.has(w)) hit++;
  return (hit / Math.max(wa.size, wb.size)) * 70;
}

// Fetch all songs for a list of iTunes collection IDs
async function fetchCollectionSongs(ids) {
  const songs = [];
  for (const id of ids) {
    const url = `https://itunes.apple.com/lookup?id=${id}&country=PL&entity=song&limit=50`;
    const r = await fetch(url);
    if (!r.ok) throw new Error(`iTunes HTTP ${r.status} for ${id}`);
    const data = await r.json();
    for (const item of data.results || []) {
      if (item.wrapperType === 'track' && item.previewUrl) {
        songs.push({
          trackName: item.trackName,
          previewUrl: item.previewUrl,
          trackId: item.trackId,
          trackNumber: item.trackNumber
        });
      }
    }
  }
  return songs;
}

async function downloadFile(url, dest) {
  if (existsSync(dest) && statSync(dest).size > 4000) return;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Download failed ${r.status}: ${url}`);
  const ab = await r.arrayBuffer();
  writeFileSync(dest, Buffer.from(ab));
}

// Local master override lookup: art/audio/raw/<albumId>/<0-based-idx>.*
function findLocalOverride(albumId, idx) {
  const dir = join(RAW_DIR, albumId);
  if (!existsSync(dir)) return null;
  const files = readdirSync(dir);
  const hit = files.find((f) => new RegExp(`^${idx}(?:@|\\.|_|\\s|-)`, 'i').test(f));
  return hit ? join(dir, hit) : null;
}

// --------------------------------------------------------------------- smart hook finder
// Decodes to 16 kHz mono and finds the highest-energy + punchiest `winSec` window
// (avoiding edge fades of 30 s previews, snapping start slightly to a musical onset).
function findBestHook(file, winSec) {
  const ASR = 16000;
  const r = run('ffmpeg', ['-v', 'error', '-i', file, '-f', 'f32le', '-ac', '1', '-ar', String(ASR), '-'], { binary: true });
  const buf = r.stdout;
  const x = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
  const totalSec = x.length / ASR;
  if (totalSec <= winSec + 1.0) return { start: 0, dur: Math.min(winSec, totalSec), totalSec };

  const stepSec = 0.25;
  const stepN = Math.round(stepSec * ASR);
  const frames = Math.floor(x.length / stepN);
  const rmsArr = new Float32Array(frames);
  const punchArr = new Float32Array(frames);

  for (let f = 0; f < frames; f++) {
    let sumSq = 0;
    let diffSq = 0;
    const base = f * stepN;
    let prev = x[base];
    for (let i = 0; i < stepN; i++) {
      const v = x[base + i];
      sumSq += v * v;
      const d = v - prev;
      diffSq += d * d;
      prev = v;
    }
    rmsArr[f] = Math.sqrt(sumSq / stepN);
    punchArr[f] = Math.sqrt(diffSq / stepN);
  }

  // Normalize metrics to 0..1
  let maxR = 1e-6;
  let maxP = 1e-6;
  for (let f = 0; f < frames; f++) {
    if (rmsArr[f] > maxR) maxR = rmsArr[f];
    if (punchArr[f] > maxP) maxP = punchArr[f];
  }

  const winF = Math.max(1, Math.round(winSec / stepSec));
  // Skip first 0.75 s and last 1.25 s (preview fades / intros)
  const minF = Math.min(Math.round(0.75 / stepSec), Math.max(0, frames - winF - 1));
  const maxF = Math.max(minF, frames - winF - Math.round(1.25 / stepSec));

  let bestF = minF;
  let bestScore = -1;
  for (let f = minF; f <= maxF; f++) {
    let rSum = 0;
    let pSum = 0;
    for (let k = 0; k < winF; k++) {
      rSum += rmsArr[f + k] / maxR;
      pSum += punchArr[f + k] / maxP;
    }
    // Favor strong RMS + crisp drums/vocals, plus a tiny bonus for hitting an energetic entry
    const entryBoost = (rmsArr[f] / maxR) * 0.12;
    const score = (rSum / winF) * 0.65 + (pSum / winF) * 0.35 + entryBoost;
    if (score > bestScore) {
      bestScore = score;
      bestF = f;
    }
  }

  // Nudge start up to 0.5 s earlier if a strong onset leads right into bestF
  let startF = bestF;
  for (let back = 1; back <= 2 && bestF - back >= minF; back++) {
    if (punchArr[bestF - back] > punchArr[startF] * 1.15) startF = bestF - back;
  }
  const start = +(startF * stepSec).toFixed(2);
  return { start, dur: Math.min(winSec, totalSec - start), totalSec };
}

function measureLufs(file) {
  const r = run('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af', 'ebur128=peak=true', '-f', 'null', '-'], { allowFail: true });
  const s = r.stderr.split('Summary:').pop() || '';
  const I = parseFloat((s.match(/I:\s+(-?[\d.]+) LUFS/) || [])[1]);
  const TP = parseFloat((s.match(/Peak:\s+(-?[\d.]+|-inf) dBFS/) || [])[1]);
  return { I: Number.isFinite(I) && I > -69 ? I : -18, TP: Number.isFinite(TP) ? TP : -1 };
}

const dbToLin = (db) => Math.pow(10, db / 20);

function sliceAndEncodeTrack(srcFile, outBase, { start, dur, targetLufs = -16, kbps = 72 }) {
  const fadeIn = 0.45;
  const fadeOut = 0.85;
  const fadeOutSt = Math.max(0.5, dur - fadeOut);
  const tmpWav = join(TMP_DIR, `${outBase.replace(/[\\/]/g, '_')}.wav`);

  run('ffmpeg', [
    '-v', 'error', '-y',
    '-ss', String(start), '-t', String(dur),
    '-i', srcFile,
    '-af', `afade=t=in:st=0:d=${fadeIn}:curve=qsin,afade=t=out:st=${fadeOutSt.toFixed(3)}:d=${fadeOut}:curve=qsin`,
    '-ac', '2', '-ar', String(SR),
    tmpWav
  ]);

  const { I, TP } = measureLufs(tmpWav);
  const gain = Math.min(targetLufs - I, -1.5 - TP + 3.0);
  const af = `volume=${gain.toFixed(2)}dB,alimiter=limit=${dbToLin(-1.5).toFixed(4)}:attack=2:release=40:level=disabled`;

  const opus = `${outBase}.webm`;
  const aac = `${outBase}.m4a`;
  run('ffmpeg', ['-v', 'error', '-y', '-i', tmpWav, '-af', af, '-ac', '2', '-ar', String(SR), '-c:a', 'libopus', '-b:a', `${kbps}k`, '-vbr', 'on', '-application', 'audio', '-map_metadata', '-1', opus]);
  run('ffmpeg', ['-v', 'error', '-y', '-i', tmpWav, '-af', af, '-ac', '2', '-ar', String(SR), '-c:a', 'aac', '-b:a', `${Math.round(kbps * 1.5)}k`, '-movflags', '+faststart', '-map_metadata', '-1', aac]);

  return {
    dur: +dur.toFixed(2),
    start,
    webm: statSync(opus).size,
    m4a: statSync(aac).size
  };
}

// Render stylized WAV for art/audio/tracks/ (picked up by scripts/audio/encode.mjs)
function renderFlagshipWav(srcFile, destWav, { start, dur, style }) {
  const fadeIn = 0.5;
  const fadeOut = 1.0;
  const fadeOutSt = Math.max(0.5, dur - fadeOut);
  let af;
  if (style === 'bed') {
    // Igloo Inc × LOST MEDIA dark background loop: slowed 0.84x, warm deep low-pass (~520 Hz),
    // gentle analog saturation, dark stereo hall reflection, seamless 2.0 s crossfade loop
    const rawDur = Math.min(dur, 26);
    af = [
      `asetrate=${Math.round(SR * 0.84)}`,
      `aresample=${SR}`,
      'highpass=f=32',
      'lowpass=f=540',
      'asoftclip=type=tanh:threshold=0.75',
      'aecho=0.8:0.75:65|115:0.35|0.22',
      'lowpass=f=480',
      `afade=t=in:st=0:d=1.2:curve=qsin`,
      `afade=t=out:st=${Math.max(2, rawDur - 1.5).toFixed(2)}:d=1.5:curve=qsin`
    ].join(',');
    run('ffmpeg', ['-v', 'error', '-y', '-ss', String(start), '-t', String(rawDur), '-i', srcFile, '-af', af, '-ac', '2', '-ar', String(SR), destWav]);
    return;
  }
  if (style === 'lost') {
    // LOST MEDIA teaser: slight pitch-down (0.94x), warm vintage band-pass + subtle vibrato wobble
    af = [
      `asetrate=${Math.round(SR * 0.94)}`,
      `aresample=${SR}`,
      'vibrato=f=1.4:d=0.06',
      'highpass=f=70',
      'lowpass=f=4200',
      `afade=t=in:st=0:d=${fadeIn}:curve=qsin`,
      `afade=t=out:st=${fadeOutSt.toFixed(3)}:d=${fadeOut}:curve=qsin`
    ].join(',');
  } else {
    af = `afade=t=in:st=0:d=${fadeIn}:curve=qsin,afade=t=out:st=${fadeOutSt.toFixed(3)}:d=${fadeOut}:curve=qsin`;
  }
  run('ffmpeg', ['-v', 'error', '-y', '-ss', String(start), '-t', String(dur), '-i', srcFile, '-af', af, '-ac', '2', '-ar', String(SR), destWav]);
}

// --------------------------------------------------------------------- main
mkdirSync(CACHE_DIR, { recursive: true });
mkdirSync(ART_TRACKS, { recursive: true });
mkdirSync(OUT_TRACKS, { recursive: true });
mkdirSync(TMP_DIR, { recursive: true });

const manifestPath = join(OUT_TRACKS, 'manifest.json');
const prevManifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : { tracks: {} };
const manifest = { generated: new Date().toISOString(), formats: ['webm', 'm4a'], tracks: {} };
const resolvedSources = {}; // `${albumId}:${idx}` -> local preview/master path

console.log('=== 1. Fetching official Apple Music / iTunes 30s previews ===');
for (const [albumId, collIds] of Object.entries(COLLECTIONS)) {
  const apiSongs = await fetchCollectionSongs(collIds);
  const albumOut = join(OUT_TRACKS, albumId);
  mkdirSync(albumOut, { recursive: true });
  const list = ALBUM_TRACKS[albumId];
  console.log(`\n[${albumId}] (${apiSongs.length} API songs for ${list.filter(Boolean).length} revealed tracks)`);

  for (let i = 0; i < list.length; i++) {
    const title = list[i];
    if (!title) continue;
    const key = `${albumId}/${i}`;
    let srcFile = findLocalOverride(albumId, i);
    let sourceKind = 'local';

    if (!srcFile) {
      let best = null;
      let bestScore = 0;
      for (const s of apiSongs) {
        const sc = scoreMatch(title, s.trackName);
        if (sc > bestScore) {
          bestScore = sc;
          best = s;
        }
      }
      if (!best || bestScore < 45) {
        console.log(`  ! MISS [${i + 1}] ${title} (best score ${bestScore.toFixed(0)})`);
        continue;
      }
      srcFile = join(CACHE_DIR, `${albumId}-${String(i + 1).padStart(2, '0')}-${best.trackId}.m4a`);
      await downloadFile(best.previewUrl, srcFile);
      sourceKind = `itunes:${best.trackId}`;
    }

    resolvedSources[`${albumId}:${i}`] = srcFile;
    const outBase = join(albumOut, String(i));
    const mtime = statSync(srcFile).mtimeMs;
    const prev = prevManifest.tracks?.[key];
    const ok = existsSync(`${outBase}.webm`) && existsSync(`${outBase}.m4a`);

    if (!FORCE && prev && prev.mtime === mtime && prev.len === SNIPPET_LEN && ok) {
      manifest.tracks[key] = prev;
      console.log(`  = [${String(i + 1).padStart(2, '0')}] ${title.padEnd(36)} (cached ${prev.dur}s @ ${prev.start}s)`);
      continue;
    }

    const hook = findBestHook(srcFile, SNIPPET_LEN);
    const enc = sliceAndEncodeTrack(srcFile, outBase, { start: hook.start, dur: hook.dur });
    manifest.tracks[key] = {
      title,
      source: sourceKind,
      mtime,
      len: SNIPPET_LEN,
      start: enc.start,
      dur: enc.dur,
      webm: enc.webm,
      m4a: enc.m4a
    };
    console.log(
      `  ✓ [${String(i + 1).padStart(2, '0')}] ${title.padEnd(36)} cut ${enc.start.toFixed(1)}s+${enc.dur.toFixed(1)}s  ${(enc.webm / 1024).toFixed(0)} KB`
    );
  }
}

writeFileSync(manifestPath, JSON.stringify(manifest, null, 1) + '\n');
const totalKb = Object.values(manifest.tracks).reduce((s, t) => s + (t.webm || 0), 0) / 1024;
console.log(`\nPer-track manifest: ${Object.keys(manifest.tracks).length} tracks (${(totalKb / 1024).toFixed(2)} MB total webm, lazy-loaded 1 at a time)`);

console.log('\n=== 2. Building flagship 3D Tower snippets + dark ambient-bed ===');
for (const f of FLAGSHIPS) {
  const srcFile = resolvedSources[`${f.album}:${f.trackIdx}`];
  if (!srcFile) {
    console.log(`  ! Skipping ${f.id} (source missing)`);
    continue;
  }
  const destWav = join(ART_TRACKS, `${f.id}.wav`);
  const hook = findBestHook(srcFile, f.len);
  renderFlagshipWav(srcFile, destWav, { start: f.style === 'bed' ? 0 : hook.start, dur: hook.dur, style: f.style });
  console.log(`  ✓ art/audio/tracks/${f.id}.wav (${f.style}, ${hook.dur.toFixed(1)}s @ ${f.style === 'bed' ? 0 : hook.start}s)`);
}

console.log('\n=== 3. Running scripts/audio/encode.mjs to update public/audio/manifest.json ===');
run('node', [join(ROOT, 'scripts/audio/encode.mjs')]);
rmSync(TMP_DIR, { recursive: true, force: true });
console.log('Done! All tracks & flagship snippets are live.');
