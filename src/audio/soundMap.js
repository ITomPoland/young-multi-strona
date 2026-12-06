// =====================================================================
// THE SOUND MAP: every sound of the site, where it sits on the story (story.config.js), how it
// plays and how it answers HOW you scroll. One table; the engine (engine.js) and the scroll
// driver (scrollDriver.js) only read it. Files: public/audio/<id>-<variant>.webm|m4a, made by
// scripts/audio/encode.mjs from art/audio/<id>-a.wav ... (names = docs/audio/ELEVENLABS.md).
//
// kind
//   bed        always on under the page (a loop). Its gain / tone / rate follow the scroll SPEED.
//   amb        an ambience loop. Its gain is a function of the scroll POSITION: equal-power fades
//              in and out of each zone (so neighbouring rooms crossfade), smoothed, the same both ways.
//              zones: [inFrom, inTo, outFrom, outTo, level?] in story-vh.
//   scrub      a one-shot that belongs to a transition: it is played BY the scroll inside `range`
//              (its playhead follows the scroll's progress; backwards = the reversed sound). Stop
//              half-way and it settles into a held, decaying, filtered drone (a paused tape); when
//              you move again (or SmoothScroll's snap finishes the move) it carries on from there.
//   scrubLoop  a loop heard only inside `range`; its pitch follows the progress (+ speed), held the
//              same way as a scrub when you stop.
//   shot       a one-shot fired when the scroll CROSSES `at`. dir: 'fwd' | 'back' | 'both'
//              (back: plays `back` = 'same' | 'reverse'). Once per direction: it re-arms only after
//              the scroll has gone `hyst` vh back past it. Fast flicks: `quick` = seconds it is cut
//              to, `prio` decides which one plays when several beats are crossed at once.
//   ui         fired by the interface (engine events), not by the scroll.
//
// bus: amb | sfx | ui | music. gain: linear mix level (the files are loudness-normalised).
// Speed response (SPEED below): slow scrolling = closer, darker, quieter; fast = the tape whirs,
// brighter, transients compressed, long one-shots cut short, no stacking.
// =====================================================================
import {
  BEATS,
  CHAPTER_RANGES,
  FIRST_ALBUM_VH,
  ALBUM_STEP_VH,
  ORBIT_START_VH,
  REVEAL,
  ABOUT,
  MERCH,
  ECHO,
  STORY_CHAPTERS
} from '../story/story.config';

const [turn0] = CHAPTER_RANGES.turn;
const album = (i) => FIRST_ALBUM_VH + i * ALBUM_STEP_VH;
const mid = ([a, b]) => (a + b) / 2;
const morphSteps = ABOUT.chapters.map(([a]) => a + 3); // ABOUT.morph steps are [a - 10, a + 16]

// how scroll speed (story-vh per second, smoothed) maps to 0..1
export const SPEED = {
  slow: 18, // under this: "very slow" (intimate)
  fast: 320, // over this: "very fast" (a flick: the tape whirs)
  move: 1.5 // under this (raw, per frame) the scroll counts as stopped: scrubs go into their held state
};

// mix of the buses (before the master limiter)
export const BUS_GAIN = { amb: 0.9, sfx: 0.85, ui: 0.55, music: 0.9 };

export const SOUNDS = [
  // ---------------------------------------------------------------- beds (speed)
  { id: 'tape-hiss', kind: 'bed', bus: 'amb', gain: 0.55, note: 'VHS hiss under the whole page; louder + brighter with speed' },
  { id: 'tape-wind', kind: 'bed', bus: 'sfx', gain: 0.42, speedOnly: true, note: 'the tape whirring: only when you scroll fast (gain, rate, low-pass follow the speed); also the tape seek' },

  // ---------------------------------------------------------------- ambiences (position)
  {
    id: 'hero-room',
    kind: 'amb',
    bus: 'amb',
    gain: 0.85,
    // the tiled room: from the hero through the burst and the bullet time (muffled there by the fx
    // filter) until the tower takes over; back in as the camera dives into the TV (= the hero)
    zones: [
      [-1, 0, ORBIT_START_VH - 20, ORBIT_START_VH + 30],
      [ECHO.dive[1] - 40, ECHO.loop, 1e6, 1e6]
    ]
  },
  { id: 'tower', kind: 'amb', bus: 'amb', gain: 0.8, zones: [[ORBIT_START_VH - 20, ORBIT_START_VH + 30, REVEAL.switch - 12, REVEAL.pull[0] + 10]] },
  {
    id: 'clinic',
    kind: 'amb',
    bus: 'amb',
    gain: 0.75,
    // the clinic round the capsule, and under the DVD box (the floor IS the box) at a lower level
    zones: [
      [REVEAL.switch - 4, REVEAL.pull[1], MERCH.plunge[0], MERCH.plunge[1]],
      [MERCH.plunge[0], MERCH.plunge[1], MERCH.uiOut[0], ECHO.seam + 10, 0.45]
    ]
  },
  { id: 'crt-room', kind: 'amb', bus: 'amb', gain: 0.9, zones: [[ECHO.seam, ECHO.pull[1] - 10, ECHO.dive[0], ECHO.dive[1] - 5]] },

  // ---------------------------------------------------------------- S1-S2: dust, cracks, burst
  { id: 'dust-pull', kind: 'scrub', bus: 'sfx', gain: 0.75, range: [14, 97], note: 'Multi to dust, drawn into the grout (HERO_TR_END_VH)' },
  { id: 'cracks-charge', kind: 'scrub', bus: 'sfx', gain: 0.8, range: BEATS.charge, note: 'the grout lights, the cracks grow up to the burst' },
  { id: 'wall-burst', kind: 'shot', bus: 'sfx', gain: 1, at: BEATS.burst, dir: 'both', back: 'reverse', hyst: 10, prio: 10, quick: 0.7, cooldown: 0.8 },

  // ---------------------------------------------------------------- S3-S4: bullet time, whip
  { id: 'bullet-time', kind: 'shot', bus: 'sfx', gain: 0.9, at: BEATS.burst + 18, dir: 'fwd', hyst: 20, prio: 8, quick: 1.1, cooldown: 2 },
  { id: 'whip-hole', kind: 'shot', bus: 'sfx', gain: 0.9, at: turn0 + 30, dir: 'both', back: 'same', hyst: 15, prio: 7, cooldown: 0.5 },

  // ---------------------------------------------------------------- S5: the tower
  ...[0, 1, 2, 3].map((i) => ({ id: 'panel-lock', key: `panel-lock-${i}`, kind: 'shot', bus: 'sfx', gain: 0.65, at: album(i) - 6, dir: 'both', back: 'same', hyst: 12, prio: 3, cooldown: 0.25 })),
  { id: 'lost-media-glitch', kind: 'shot', bus: 'sfx', gain: 0.85, at: album(4) - 14, dir: 'both', back: 'same', hyst: 12, prio: 6, quick: 0.8, cooldown: 0.6 },
  { id: 'album-open', kind: 'ui', bus: 'sfx', gain: 0.8, note: 'AlbumScene opens (forward) / closes (reversed)' },

  // ---------------------------------------------------------------- S6: lens, clinic, scan
  { id: 'lens-reveal', kind: 'shot', bus: 'sfx', gain: 0.75, at: REVEAL.switch + 3, dir: 'fwd', hyst: 15, prio: 6, cooldown: 1 },
  { id: 'capsule-seal', kind: 'shot', bus: 'sfx', gain: 0.75, at: REVEAL.scan[0] - 6, dir: 'fwd', hyst: 12, prio: 5, cooldown: 1 },
  { id: 'laser-scan', kind: 'scrubLoop', bus: 'sfx', gain: 0.6, range: REVEAL.scan, rate: [0.85, 1.25], note: 'pitch follows the laser down the head' },
  { id: 'particles', kind: 'scrub', bus: 'sfx', gain: 0.6, range: [REVEAL.scan[0] + 4, REVEAL.scan[1] + 6], note: 'the head falls into dots behind the laser' },
  ...morphSteps.map((at, i) => ({ id: 'morph', key: `morph-${i}`, variant: i, kind: 'shot', bus: 'sfx', gain: 0.7, at, dir: 'both', back: 'reverse', hyst: 10, prio: 4, cooldown: 0.4 })),

  // ---------------------------------------------------------------- S7: the DVD box
  { id: 'dvd-flip', kind: 'scrub', bus: 'sfx', gain: 0.8, range: [MERCH.plunge[0] + 6, MERCH.plunge[1] - 6], note: 'over the box edge and the cover' },
  { id: 'dvd-case', kind: 'shot', bus: 'sfx', gain: 0.8, at: MERCH.uiIn[0] + 6, dir: 'fwd', hyst: 15, prio: 5, cooldown: 0.6 },

  // ---------------------------------------------------------------- S8: CRT, teletext, back in
  { id: 'crt-pull', kind: 'scrub', bus: 'sfx', gain: 0.7, range: ECHO.pull, note: 'PLACEHOLDER until an ElevenLabs file: the pull-back from the glass into the room' },
  { id: 'channel-switch', key: 'channel-switch-1', variant: 0, kind: 'shot', bus: 'sfx', gain: 0.8, at: mid(ECHO.chan1), dir: 'both', back: 'same', hyst: 8, prio: 6, cooldown: 0.3 },
  { id: 'channel-switch', key: 'channel-switch-2', variant: 1, kind: 'shot', bus: 'sfx', gain: 0.8, at: mid(ECHO.chan2), dir: 'both', back: 'same', hyst: 8, prio: 6, cooldown: 0.3 },
  { id: 'teletext-beep', kind: 'ui', bus: 'ui', gain: 0.7, note: 'hover a teletext line / copy an e-mail (two beeps)' },
  { id: 'dive-in', kind: 'scrub', bus: 'sfx', gain: 0.85, range: ECHO.dive, note: 'into the glass, back to the hero' },

  // ---------------------------------------------------------------- tape seek + UI
  { id: 'vcr-stop', kind: 'ui', bus: 'ui', gain: 0.8, note: 'the end of a tape seek (logo, chapter jumps)' },
  { id: 'ui-hover', kind: 'ui', bus: 'ui', gain: 0.35, note: 'pointer onto a button / link (mouse only, throttled)' },
  { id: 'ui-click', kind: 'ui', bus: 'ui', gain: 0.6, note: 'clicks; the sound toggle (pitched up = on, down = off)' },
  { id: 'menu-wave', kind: 'ui', bus: 'ui', gain: 0.7, note: 'the menu wave out of the hamburger (forward) / back in (reversed)' },
  { id: 'gate-insert', kind: 'ui', bus: 'ui', gain: 1, note: 'played by the boot (index.html) on "Z dźwiękiem", not by the engine' }
];

// filter states of the shared "fx" low-pass, by scroll position: [from, to] ramps in story-vh
// (cutoff in Hz; the lowest one wins, together with the event states: menu, album, tape seek)
export const FX_ZONES = [
  // bullet time: the world goes under water as time slows, opens up with the whip
  { id: 'bullet', hz: 650, ramps: [BEATS.burst + 4, BEATS.caught, turn0, turn0 + 34] },
  // LOST MEDIA: the corrupted tape
  { id: 'lost-media', hz: 2600, ramps: [album(4) - 20, album(4) - 8, album(4) + 4, REVEAL.switch + 8] }
];
export const FX_EVENTS = { menu: 900, album: 1500, seek: 420 };

// the rapper's snippets (art/audio/tracks/ -> manifest, streamed): one at a time, only after
// ~0.3 s of rest in their zone (not while flying past), 0.6 s in, the ambience ducks under them
export const SNIPPETS = [
  { id: 'za-kazdym-razem', zone: [BEATS.textIn[1] + 12, turn0 - 20], rate: 0.88 }, // slowed + muffled (bullet time)
  { id: 'nowa-fala', zone: [album(0) - 1.5, album(0) + 1.5] },
  { id: 'trapstar', zone: [album(1) - 1.5, album(1) + 1.5] },
  { id: 'trap-after-death', zone: [album(2) - 1.5, album(2) + 1.5] },
  { id: 'toxic', zone: [album(3) - 1.5, album(3) + 1.5] },
  { id: 'lost-media-teaser', zone: [album(4) - 1.5, album(4) + 4] }
];
export const SNIPPET_DWELL_S = 0.3;

// which sounds a stretch of the story needs (to load chapter N+1 when N starts, N-1 for going back)
function extent(e) {
  if (e.zones) return [Math.min(...e.zones.map((z) => z[0])), Math.max(...e.zones.map((z) => Math.min(z[3], 2000)))];
  if (e.range) return e.range;
  if (e.at != null) return [e.at, e.at];
  return null;
}
export const CHAPTER_EDGES = STORY_CHAPTERS.map((c) => CHAPTER_RANGES[c.id]);
export function chapterIndex(vh) {
  const i = CHAPTER_EDGES.findIndex(([a, b]) => vh >= a && vh < b);
  return i < 0 ? (vh < 0 ? 0 : CHAPTER_EDGES.length - 1) : i;
}
export function soundsForChapters(i0, i1) {
  const last = CHAPTER_EDGES.length - 1;
  const clampI = (i) => Math.min(Math.max(i, 0), last);
  const a = CHAPTER_EDGES[clampI(i0)][0];
  const b = CHAPTER_EDGES[clampI(i1)][1];
  const out = new Set();
  for (const e of SOUNDS) {
    const x = extent(e);
    if (x && x[1] >= a && x[0] <= b) out.add(e.id);
  }
  return [...out];
}
export const UI_PRELOAD = ['ui-hover', 'ui-click', 'menu-wave', 'tape-hiss', 'tape-wind', 'vcr-stop', 'teletext-beep', 'album-open'];
