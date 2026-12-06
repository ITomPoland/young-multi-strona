// Moving far along the story (the logo, the chapter rail): the page is a tape, so a long jump
// is the tape winding. Gliding there instead made the page play hundreds of vh of the story
// in a second (every scene between rendered at full speed: dropped frames, springs flung).
// Here a short move still glides; a long one asks the TapeSeek overlay (components/TapeSeek)
// to cover the screen in tracking noise, jump while it is covered, and clear on the target.
import { glideTo, jumpTo } from './scrollLock';
import { scrollToStoryVh, storyVhToScroll } from '../story/useStoryScroll';

const GLIDE_MAX_VH = 120; // up to this far: an ordinary glide

let handler = null;
let redirectHandler = null;
let busy = false;
let pending = null;
const targetListeners = new Set();

// Subscribe to seek target vh so late 3D scenes can mount immediately under the noise cover
export function subscribeSeekTarget(fn) {
  targetListeners.add(fn);
  return () => targetListeners.delete(fn);
}

// TapeSeek registers itself here; it calls done() once the picture is back
export function registerTapeSeek(fn, onRedirect = null) {
  handler = fn;
  redirectHandler = onRedirect;
  return () => {
    if (handler === fn) {
      handler = null;
      redirectHandler = null;
    }
  };
}

export function isSeeking() {
  return busy;
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// label: the chapter's name for the counter (optional)
export function seekToVh(vh, { label = '', glide = 1.4 } = {}) {
  targetListeners.forEach((fn) => fn(vh));
  if (busy) {
    // Redirect the active seek immediately while under cover instead of waiting for a full cycle
    if (redirectHandler?.({ to: vh, label })) {
      pending = null;
      return;
    }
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
