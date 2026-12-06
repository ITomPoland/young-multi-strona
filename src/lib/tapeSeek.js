// Moving far along the story (the logo, the chapter rail): the page is a tape, so a long jump
// is the tape winding. Gliding there instead made the page play hundreds of vh of the story
// in a second (every scene between rendered at full speed: dropped frames, springs flung).
// Here a short move still glides; a long one asks the TapeSeek overlay (components/TapeSeek)
// to cover the screen in tracking noise, jump while it is covered, and clear on the target.
import { glideTo, jumpTo } from './scrollLock';
import { scrollToStoryVh, storyVhToScroll } from '../story/useStoryScroll';

const GLIDE_MAX_VH = 120; // up to this far: an ordinary glide

let handler = null;
let busy = false;
let pending = null;

// TapeSeek registers itself here; it calls done() once the picture is back
export function registerTapeSeek(fn) {
  handler = fn;
  return () => {
    if (handler === fn) handler = null;
  };
}

export function isSeeking() {
  return busy;
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// label: the chapter's name for the counter (optional)
export function seekToVh(vh, { label = '', glide = 1.4 } = {}) {
  if (busy) {
    // Queue the latest rapid chapter click instead of silently dropping it
    pending = { vh, label, glide };
    return;
  }
  const from = scrollToStoryVh(window.scrollY);
  const dist = Math.abs(vh - from);
  if (dist < 0.5) return;
  if (reducedMotion()) {
    jumpTo(storyVhToScroll(vh));
    return;
  }
  if (dist <= GLIDE_MAX_VH || !handler) {
    glideTo(storyVhToScroll(vh), { duration: glide });
    return;
  }
  busy = true;
  handler({
    from,
    to: vh,
    label,
    done: () => {
      busy = false;
      const next = pending;
      pending = null;
      if (next) seekToVh(next.vh, { label: next.label, glide: next.glide });
    }
  });
}
