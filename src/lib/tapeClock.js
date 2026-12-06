// The page is a tape: one vh of scroll = one second of tape. Shared by the tape counter on the
// timeline (components/TapeTimeline), the tape seek (components/TapeSeek) and the boot screen's
// language (index.html).
import { anchorVh, ECHO, REST_ZONES } from '../story/story.config';

// story-vh as a tape counter: 0:13:12
export function timecode(vh) {
  const s = Math.max(0, Math.round(vh));
  const m = Math.floor(s / 60);
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

// The tape's length: at ECHO.loop the frame IS the hero again (story-vh 0), so the counter
// rewinds there and the timeline's end meets its start (the page then wraps, EchoOverlay).
export const TAPE_END = ECHO.loop;

// Story-vh -> position on the tape (past the loop point the hero plays again: 0:00:xx)
export function tapeOf(storyVh) {
  return storyVh >= TAPE_END ? storyVh - TAPE_END : Math.max(0, storyVh);
}

// The chapters on the tape. `seek`: where a jump to the chapter lands (the menu's anchor, a
// curated beat). `vh`: where the chapter begins on the timeline: the start of the rest zone that
// anchor stands in (story.config REST_ZONES), so the display says MERCH as soon as the DVD box
// is there to look at, not only from the anchor half-way through it.
const zoneStart = (vh) => {
  const z = REST_ZONES.find(([a, b]) => vh >= a && vh <= b);
  return z ? z[0] : vh;
};
export const TAPE_CHAPTERS = [
  { id: 'hero', seek: 0 },
  { id: 'nowa-piosenka', seek: anchorVh('nowa-piosenka') },
  { id: 'dyskografia', seek: anchorVh('dyskografia') },
  { id: 'o-mnie', seek: anchorVh('o-mnie') },
  { id: 'merch', seek: anchorVh('merch') },
  { id: 'kontakt', seek: anchorVh('kontakt') }
].map((c) => ({ ...c, vh: zoneStart(c.seek) }));

// the chapter a tape position belongs to (a hair before its stop counts: a snap lands on it)
export function chapterIndexAt(t) {
  let idx = 0;
  for (let i = 1; i < TAPE_CHAPTERS.length; i++) if (t >= TAPE_CHAPTERS[i].vh - 1) idx = i;
  return idx;
}

export const chapterCode = (i) => `CH${String(i + 1).padStart(2, '0')}`;
