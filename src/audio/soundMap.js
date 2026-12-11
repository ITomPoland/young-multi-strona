// =====================================================================
// THE 3D SOUND MAP (SOTY Architecture: Igloo × Overworld × Lusion × Santioni):
//  - 3 distinct smooth atmospheric song beds across sections:
//      Hero (S0-S2)       : bed-hero   (Red Alabaster slowed dark intro)
//      Clinic "O mnie" S6 : bed-clinic (Ballada o samotności dreamy bed)
//      Merch S7 + CRT S8  : bed-merch  (9 żyć dark bed -> TV speaker)
//      Discography S5     : tower-sub-loop room-tone + 5 live 3D album covers!
//  - Velocity-driven real-sample loops (particles-loop in Clinic, tower-sub-loop
//    room-tone in Tower & weighted air turn in Merch)
//  - Cinematic architectural glass-pass world transitions (S5->S6->S7->S8->S0)
//  - Asymmetric `at` / `atBack` timing with buffer reversal on scroll-back!
// =====================================================================
import {
  BEATS,
  CHAPTER_RANGES,
  FIRST_ALBUM_VH,
  ALBUM_STEP_VH,
  REVEAL,
  MERCH,
  ECHO,
  STORY_CHAPTERS
} from '../story/story.config';

const [turn0] = CHAPTER_RANGES.turn;
const album = (i) => FIRST_ALBUM_VH + i * ALBUM_STEP_VH;
const mid = ([a, b]) => (a + b) / 2;

export const SPEED = {
  slow: 18,
  fast: 320
};

export const BUS_GAIN = { sfx: 0.92, ui: 0.72, music: 0.92, reverb: 0.88 };

export const SOUNDS = [
  // ---------------------------------------------------------------- S2-S3: Tiled Room
  {
    id: 'charge-riser',
    kind: 'shot',
    bus: 'sfx',
    gain: 0.85,
    anchor: 'wall',
    refDist: 3.5,
    rolloff: 0.4,
    reverb: 0.35,
    at: BEATS.charge[0] + 6,
    dir: 'fwd',
    hyst: 15,
    prio: 7,
    quick: 0.9,
    cooldown: 1.4
  },
  {
    id: 'wall-burst',
    kind: 'shot',
    bus: 'sfx',
    gain: 0.98,
    cuts: ['charge-riser'],
    anchor: 'wall',
    refDist: 3.5,
    rolloff: 0.45,
    reverb: 0.42,
    // Forward: shatters right at BEATS.burst (115 vh).
    // Backward: fires early at 163 vh while tiles fly back together so the reversed impact
    // lands RIGHT as the wall snaps shut at 115 vh (not after it's already repaired!).
    at: BEATS.burst,
    atBack: BEATS.burst + 48,
    dir: 'both',
    back: 'reverse',
    hyst: 14,
    prio: 10,
    quick: 0.75,
    cooldown: 0.8
  },
  {
    id: 'bullet-time',
    kind: 'shot',
    bus: 'sfx',
    gain: 0.82,
    anchor: 'heroTile',
    refDist: 2.5,
    rolloff: 0.3,
    reverb: 0.28,
    at: BEATS.burst + 16,
    dir: 'fwd',
    hyst: 20,
    prio: 8,
    quick: 1.0,
    cooldown: 1.8
  },

  // ---------------------------------------------------------------- S5: Dark Album Tower (all 5 albums)
  ...[0, 1, 2, 3, 4].map((i) => ({
    id: 'album-reveal',
    key: `album-reveal-${i}`,
    vary: 0.38,
    kind: 'shot',
    bus: 'sfx',
    gain: 0.88,
    anchor: 'album',
    albumIdx: i,
    refDist: 4.8,
    rolloff: 0.55,
    reverb: 0.54,
    at: album(i) - 10,
    atBack: i === 4 ? album(i) + 6 : album(i) + 10,
    dir: 'both',
    back: 'same',
    hyst: 12,
    prio: 5,
    cooldown: 0.28
  })),

  // ---------------------------------------------------------------- S8: CRT TV Room (authentic 1990s Sony Trinitron zap)
  {
    id: 'channel-switch',
    vary: 0.35,
    key: 'channel-switch-1',
    kind: 'shot',
    bus: 'sfx',
    gain: 0.86,
    anchor: 'tv',
    refDist: 1.5,
    rolloff: 0.65,
    reverb: 0.36,
    at: mid(ECHO.chan1),
    dir: 'both',
    back: 'same',
    hyst: 8,
    prio: 6,
    cooldown: 0.3
  },
  {
    id: 'channel-switch',
    vary: 0.35,
    key: 'channel-switch-2',
    kind: 'shot',
    bus: 'sfx',
    gain: 0.86,
    anchor: 'tv',
    refDist: 1.5,
    rolloff: 0.65,
    reverb: 0.36,
    at: mid(ECHO.chan2),
    dir: 'both',
    back: 'same',
    hyst: 8,
    prio: 6,
    cooldown: 0.3
  },

  // ---------------------------------------------------------------- UI / Gate
  { id: 'ui-hover', kind: 'ui', bus: 'ui', gain: 0.72, note: 'velvet low-mid whisper hover (3-variant shuffle bag)' },
  { id: 'ui-click', kind: 'ui', bus: 'ui', gain: 0.68, note: 'matte ceramic tactile UI click' },
  { id: 'ui-toggle', kind: 'ui', bus: 'ui', gain: 0.72, note: 'precision hardware switch for DŹWIĘK toggle' },
  { id: 'gate-insert', kind: 'ui', bus: 'ui', gain: 0.95, note: 'played by index.html boot on Z dźwiękiem' }
];

export const FX_ZONES = [
  // Keep bullet-time dreamy without killing 1.5–3 kHz HRTF localization cues on the flying heroTile!
  { id: 'bullet', hz: 2400, ramps: [BEATS.burst + 4, BEATS.caught, turn0, turn0 + 34] },
  // Only warm/muffle LOST MEDIA once you push past album(4) into Multi's sunglasses glass lens
  { id: 'lost-media', hz: 3200, ramps: [album(4) + 2, REVEAL.switch + 4, REVEAL.pull[0] + 10, REVEAL.pull[0] + 24] }
];
export const FX_EVENTS = { menu: 1200, album: 1600, seek: 580 };

// Scroll-coupled 3D transitions: instead of fire-and-forget 1.5s clips that ignore scroll speed,
// every world crossing rides the camera's exact vh progress, scroll velocity, and 3D portal position!
// Stop halfway -> suspends quietly waiting for you. Scroll slowly -> deep & stretched. Scroll fast -> bright & surging!
export const TRANSITIONS = [
  { key: 'tr-whip', id: 'deep-whoosh', variant: 0, range: [turn0 + 4, turn0 + 96], anchor: 'wall', refDist: 3.4, rolloff: 0.65, reverb: 0.6, gain: 0.88, lp: [340, 3200], rate: [0.65, 1.38] },
  { key: 'tr-clinic', id: 'glass-pass', variant: 0, range: [REVEAL.switch - 4, REVEAL.pull[1]], anchor: 'head', refDist: 1.4, rolloff: 0.75, reverb: 0.56, gain: 0.84, lp: [420, 6200], rate: [0.62, 1.35] },
  { key: 'tr-merch', id: 'glass-pass', variant: 1, range: [MERCH.plunge[0], MERCH.journey[0] + 130], anchor: 'dvd', refDist: 14.0, rolloff: 0.55, reverb: 0.52, gain: 0.88, lp: [280, 3200], rate: [0.6, 1.32] },
  { key: 'tr-crt', id: 'glass-pass', variant: 0, range: [ECHO.pull[0], ECHO.pull[1]], anchor: 'tv', refDist: 1.4, rolloff: 0.7, reverb: 0.44, gain: 0.82, lp: [420, 5600], rate: [0.65, 1.35] },
  { key: 'tr-dive', id: 'glass-pass', variant: 1, range: [ECHO.dive[0], ECHO.land], anchor: 'tv', refDist: 1.4, rolloff: 0.7, reverb: 0.5, gain: 0.84, lp: [300, 4200], rate: [0.7, 1.42] }
];

// Fast-triggering 3D spatialized songs (calibrated refDist to match real Three.js camera distances!):
// - Single starts early (129 vh, zero dwell) as the tile flies off the wall, locks onto the thumbnail
//   tile in 3D space (~0.75m -> refDist 0.72m), and sweeps past your ear into the hole as S4 turn begins!
// - Discography covers sit ~5.2m from camera (-> refDist 4.6m for crisp presence & clear orbit sweep);
//   LOST MEDIA stays full-strength when resting on album(4) (810 vh) and bridges smoothly into the glasses lens!
export const SNIPPETS = [
  { id: 'chrome-baby', zone: [BEATS.burst + 14, turn0 + 28], rate: 0.88, dwell: 0, anchor: 'heroTile', refDist: 0.72, rolloff: 1.1, reverb: 0.44 },
  { id: 'nowa-fala', zone: [album(0) - 22, album(0) + 22], dwell: 0.12, anchor: 'album', albumIdx: 0, refDist: 4.6, rolloff: 0.85, reverb: 0.46 },
  { id: 'trapstar', zone: [album(1) - 22, album(1) + 22], dwell: 0.12, anchor: 'album', albumIdx: 1, refDist: 4.6, rolloff: 0.85, reverb: 0.46 },
  { id: 'trap-after-death', zone: [album(2) - 22, album(2) + 22], dwell: 0.12, anchor: 'album', albumIdx: 2, refDist: 4.6, rolloff: 0.85, reverb: 0.46 },
  { id: 'toxic', zone: [album(3) - 22, album(3) + 22], dwell: 0.12, anchor: 'album', albumIdx: 3, refDist: 4.6, rolloff: 0.85, reverb: 0.46 },
  { id: 'lost-media-teaser', zone: [album(4) - 22, REVEAL.pull[0] + 12], dwell: 0.12, anchor: 'album', albumIdx: 4, refDist: 4.6, rolloff: 0.85, reverb: 0.5 }
];
export const SNIPPET_DWELL_S = 0.12;

function extent(e) {
  if (e.at != null) return [Math.min(e.at, e.atBack ?? e.at), Math.max(e.at, e.atBack ?? e.at)];
  return null;
}
export const CHAPTER_EDGES = STORY_CHAPTERS.map((c) => CHAPTER_RANGES[c.id]);
const CHAPTER_LOOPS = {
  dissolve: ['bed-hero'],
  turn: ['tower-sub-loop'],
  albums: ['tower-sub-loop', 'particles-loop', 'bed-clinic'],
  reveal: ['particles-loop', 'tower-sub-loop', 'bed-clinic', 'bed-merch'],
  merch: ['tower-sub-loop', 'bed-merch'],
  echo: ['bed-merch', 'bed-hero']
};
export function chapterIndex(vh) {
  const i = CHAPTER_EDGES.findIndex(([a, b]) => vh >= a && vh < b);
  return i < 0 ? (vh < 0 ? 0 : CHAPTER_EDGES.length - 1) : i;
}
export function soundsForChapters(i0, i1) {
  const last = CHAPTER_EDGES.length - 1;
  const clampI = (i) => Math.min(Math.max(i, 0), last);
  const c0 = clampI(i0);
  const c1 = clampI(i1);
  const a = CHAPTER_EDGES[c0][0];
  const b = CHAPTER_EDGES[c1][1];
  const out = new Set();
  for (const e of SOUNDS) {
    const x = extent(e);
    if (x && x[1] >= a && x[0] <= b) out.add(e.id);
  }
  for (let i = c0; i <= c1; i++) {
    const loops = CHAPTER_LOOPS[STORY_CHAPTERS[i]?.id];
    if (loops) for (const lid of loops) out.add(lid);
  }
  return [...out];
}
export const UI_PRELOAD = [
  'bed-hero',
  'ui-hover',
  'ui-click',
  'ui-toggle',
  'deep-whoosh',
  'charge-riser',
  'wall-burst',
  'bullet-time',
  'glass-pass'
];
