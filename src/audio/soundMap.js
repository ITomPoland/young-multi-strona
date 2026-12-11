// =====================================================================
// THE 3D SOUND MAP:
//  - 3 distinct smooth atmospheric song beds across sections:
//      Hero (S0-S2)       : bed-hero   (Red Alabaster slowed dark intro)
//      Clinic "O mnie" S6 : bed-clinic (Ballada o samotności dreamy bed)
//      Merch S7 + CRT S8  : bed-merch  (9 żyć dark bed -> TV speaker)
//      Discography S5     : silent bed, 5 live 3D playing album covers!
//  - Fast fly-through triggers for Single & Discography albums
//  - Asymmetric `at` / `atBack` timing so reverse transitions (like
//    wall-burst reassembling!) fire BEFORE the animation completes!
// =====================================================================
import {
  BEATS,
  CHAPTER_RANGES,
  FIRST_ALBUM_VH,
  ALBUM_STEP_VH,
  REVEAL,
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

export const BUS_GAIN = { sfx: 0.92, ui: 0.62, music: 0.92, reverb: 0.68 };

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

  // ---------------------------------------------------------------- S4: Whip through the hole
  {
    id: 'deep-whoosh',
    vary: 0.6, // (+-semitones: one file, never the same twice)
    kind: 'shot',
    bus: 'sfx',
    gain: 0.86,
    anchor: 'wall',
    refDist: 4.5,
    rolloff: 0.35,
    reverb: 0.55,
    at: turn0 + 18,
    atBack: turn0 + 68,
    dir: 'both',
    back: 'same',
    hyst: 15,
    prio: 7,
    quick: 0.65,
    cooldown: 0.6
  },

  // ---------------------------------------------------------------- S5: Dark Album Tower (all 5 albums)
  ...[0, 1, 2, 3, 4].map((i) => ({
    id: 'panel-lock',
    key: `panel-lock-${i}`,
    vary: 0.35,
    kind: 'shot',
    bus: 'sfx',
    gain: 0.42,
    anchor: 'album',
    albumIdx: i,
    refDist: 5.5,
    rolloff: 0.55,
    reverb: 0.5,
    at: album(i) - 10,
    atBack: i === 4 ? album(i) + 6 : album(i) + 10,
    dir: 'both',
    back: 'same',
    hyst: 12,
    prio: 4,
    cooldown: 0.24
  })),

  // ---------------------------------------------------------------- S8: CRT TV Room (gentle realistic volume)
  {
    id: 'channel-switch',
    vary: 0.5,
    key: 'channel-switch-1',
    kind: 'shot',
    bus: 'sfx',
    gain: 0.36,
    anchor: 'tv',
    refDist: 0.9,
    rolloff: 0.65,
    reverb: 0.32,
    at: mid(ECHO.chan1),
    dir: 'both',
    back: 'same',
    hyst: 8,
    prio: 6,
    cooldown: 0.3
  },
  {
    id: 'channel-switch',
    vary: 0.5,
    key: 'channel-switch-2',
    kind: 'shot',
    bus: 'sfx',
    gain: 0.36,
    anchor: 'tv',
    refDist: 0.9,
    rolloff: 0.65,
    reverb: 0.32,
    at: mid(ECHO.chan2),
    dir: 'both',
    back: 'same',
    hyst: 8,
    prio: 6,
    cooldown: 0.3
  },

  // ---------------------------------------------------------------- UI / Gate
  { id: 'ui-click', kind: 'ui', bus: 'ui', gain: 0.56, note: 'matte ceramic tactile UI click' },
  { id: 'gate-insert', kind: 'ui', bus: 'ui', gain: 0.95, note: 'played by index.html boot on Z dźwiękiem' }
];

export const FX_ZONES = [
  { id: 'bullet', hz: 760, ramps: [BEATS.burst + 4, BEATS.caught, turn0, turn0 + 34] },
  { id: 'lost-media', hz: 3600, ramps: [album(4) - 20, album(4) - 8, album(4) + 4, REVEAL.switch + 8] }
];
export const FX_EVENTS = { menu: 850, album: 1600, seek: 520 };

// Fast-triggering 3D spatialized songs:
// - Single starts early (139 vh, zero dwell) as soon as you enter bullet-time
// - Discography covers have wide ±24 vh zones and trigger almost immediately in flight so you
//   feel like you're gliding past live playing 3D albums!
export const SNIPPETS = [
  { id: 'chrome-baby', zone: [BEATS.burst + 24, turn0 - 8], rate: 0.88, dwell: 0, anchor: 'heroTile', refDist: 3.0, reverb: 0.32 },
  { id: 'nowa-fala', zone: [album(0) - 22, album(0) + 22], dwell: 0.12, anchor: 'album', albumIdx: 0, refDist: 6.5, reverb: 0.36 },
  { id: 'trapstar', zone: [album(1) - 22, album(1) + 22], dwell: 0.12, anchor: 'album', albumIdx: 1, refDist: 6.5, reverb: 0.36 },
  { id: 'trap-after-death', zone: [album(2) - 22, album(2) + 22], dwell: 0.12, anchor: 'album', albumIdx: 2, refDist: 6.5, reverb: 0.36 },
  { id: 'toxic', zone: [album(3) - 22, album(3) + 22], dwell: 0.12, anchor: 'album', albumIdx: 3, refDist: 6.5, reverb: 0.36 },
  { id: 'lost-media-teaser', zone: [album(4) - 22, REVEAL.switch - 4], dwell: 0.12, anchor: 'album', albumIdx: 4, refDist: 6.5, reverb: 0.4 }
];
export const SNIPPET_DWELL_S = 0.12;

function extent(e) {
  if (e.at != null) return [Math.min(e.at, e.atBack ?? e.at), Math.max(e.at, e.atBack ?? e.at)];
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
export const UI_PRELOAD = ['ui-click', 'deep-whoosh', 'charge-riser', 'wall-burst', 'bullet-time'];
