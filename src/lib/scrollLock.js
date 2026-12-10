// One switch for the page scroll. SmoothScroll registers its Lenis instance here; anything
// that needs the wheel for itself (the album scene's tracklist) locks the page while open.
// Locking stops Lenis and blocks the native wheel / touch / scroll keys. It never sets
// overflow: hidden on <html>: that breaks position: sticky and the story would scroll away.
let lenis = null;
let locks = 0;

const KEYS = new Set([' ', 'PageDown', 'PageUp', 'Home', 'End', 'ArrowDown', 'ArrowUp']);
const block = (e) => {
  if (e.cancelable) e.preventDefault();
};
const blockKeys = (e) => {
  const el = e.target;
  const tag = el?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el?.isContentEditable) return;
  // Allow Space to activate focused buttons (e.g. boot sound gate, modal close/controls)
  if (e.key === ' ' && el?.closest?.('button, [role="button"]')) return;
  if (KEYS.has(e.key)) e.preventDefault();
};

export function registerLenis(instance) {
  lenis = instance;
  if (import.meta.env.DEV) window.__lenis = instance;
}

export function lockScroll() {
  locks += 1;
  if (locks === 1) {
    lenis?.stop();
    window.addEventListener('wheel', block, { passive: false });
    window.addEventListener('touchmove', block, { passive: false });
    window.addEventListener('keydown', blockKeys);
  }
}

export function unlockScroll() {
  locks = Math.max(0, locks - 1);
  if (locks === 0) {
    lenis?.start();
    window.removeEventListener('wheel', block);
    window.removeEventListener('touchmove', block);
    window.removeEventListener('keydown', blockKeys);
  }
}

// Instant jump (no smooth glide): Lenis is told too, or it would ease back to its old target.
// Every jump (no glide: the tape seek, the menu, reduced motion) bumps this. The 3D scenes
// read it to drop their springs' momentum and start from where the page now is, instead of
// flying in from where it was (story/StoryDirector, studio/Studio).
let jumpEpoch = 0;
export function getJumpEpoch() {
  return jumpEpoch;
}

export function jumpTo(y) {
  jumpEpoch++;
  if (lenis) lenis.scrollTo(y, { immediate: true, force: true });
  else window.scrollTo({ top: y, behavior: 'auto' });
}

// Move the page by dy WITHOUT losing the glide in progress (the endless loop's wrap): the
// same frame is shown before and after, and Lenis keeps easing toward its (shifted) target.
export function shiftScroll(dy) {
  if (lenis) {
    const remaining = lenis.targetScroll - lenis.animatedScroll;
    const y = lenis.animatedScroll + dy;
    lenis.scrollTo(y, { immediate: true, force: true });
    if (Math.abs(remaining) > 0.5) lenis.scrollTo(y + remaining, { force: true });
  } else {
    window.scrollTo({ top: window.scrollY + dy, behavior: 'auto' });
  }
}

// true while something holds the page still (the album scene's tracklist)
export function isScrollLocked() {
  return locks > 0;
}

// Glide (smoothly) to a page position: the S5 discography list takes you to an album
export function glideTo(y, { duration = 1.4, onComplete } = {}) {
  if (lenis) lenis.scrollTo(y, { duration, force: true, onComplete });
  else {
    window.scrollTo({ top: y, behavior: 'smooth' });
    if (onComplete) setTimeout(onComplete, duration * 1000);
  }
}

// The story snap (SmoothScroll) runs when a scroll comes to rest. Something that moved the page
// itself (the timeline's search, let go) asks for it here: the page then finishes a transition
// exactly as it would after the wheel.
let storySnap = null;
export function registerStorySnap(fn) {
  storySnap = fn;
}
export function requestStorySnap() {
  storySnap?.();
}

export function getLenis() {
  return lenis;
}
