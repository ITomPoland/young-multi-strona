// =====================================================================
// The adaptive quality's decisions (AdaptiveQuality.jsx feeds it frame intervals), kept apart
// from React so they can be checked with made-up frame times.
//  - too slow (under ~52 fps over two half-second windows): resolution steps down at once
//  - smooth (~58+ fps for 4 s): it steps back up, but never to a level that just failed
//    (that ceiling relaxes after RELAX s, so one heavy moment does not cap it for good)
//  - at the bottom of the range the glow goes from 16 taps to 8
// Thresholds are absolute fps: a 60 Hz screen's 16.7 ms counts as smooth, the same on
// 60 / 120 / 144 Hz screens (no GPU timer needed).
// =====================================================================

// the lowest resolution at which the dither's cells keep their size (AdaptiveQuality.jsx)
export const DITHER_MIN_DPR = 0.82;

const SLOW_MS = 1000 / 52;
const FAST_MS = 1000 / 58;
const WINDOW = 0.5; // s
const DOWN = 0.85; // resolution factor per step
const UP = 1.1;
const RELAX = 30; // s until a failed level may be tried again (doubling with each failure, to 4 min)
const SETTLE = 2.5; // s after start (compiles, uploads) before anything is measured
const HITCH_MS = 100; // a frame this long is a stall, not a slow GPU (see stepQuality)

export function createQuality({ start, top, min }) {
  return { dpr: start, top, ceil: top, min, glow: 2, fails: 0, t: 0, n: 0, sum: 0, worst: 0, slow: 0, fast: 0, age: 0, relax: 0, fps: 0, ms: 0, worstMs: 0 };
}

// one frame; `skip`: not a steady frame (hidden tab, story off screen). Returns true when the
// resolution changed
export function stepQuality(c, delta, skip = false) {
  const ms = delta * 1000;
  c.age += delta;
  // (a single frame over HITCH_MS is the main thread stalling, a scene mounting or a texture
  // going up, not the GPU being too slow for the resolution: a phone lost its sharpness to the
  // loading stalls of its first seconds. It is left out, and so is the window it fell in)
  if (skip || ms > HITCH_MS || c.age < SETTLE) {
    c.t = c.n = c.sum = c.worst = 0;
    return false;
  }
  c.t += delta;
  c.n++;
  c.sum += ms;
  c.worst = Math.max(c.worst, ms);
  if (c.relax > 0) c.relax -= delta;
  else c.ceil = c.top;
  if (c.t < WINDOW) return false;

  const avg = c.sum / c.n;
  c.fps = 1000 / avg;
  c.ms = avg;
  c.worstMs = c.worst;
  c.t = c.n = c.sum = c.worst = 0;

  let changed = false;
  if (avg > SLOW_MS) {
    c.fast = 0;
    if (++c.slow >= 2) {
      c.slow = 0;
      if (c.dpr > c.min + 0.001) {
        c.ceil = c.dpr / UP; // (this level failed: don't climb straight back to it)
        c.relax = Math.min(RELAX * 2 ** c.fails, 240);
        c.fails++;
        c.dpr = Math.max(c.min, c.dpr * DOWN);
        changed = true;
      } else if (c.glow > 1) {
        c.glow = 1;
        c.relax = RELAX;
      }
    }
  } else if (avg < FAST_MS) {
    c.slow = 0;
    if (++c.fast >= 8) {
      c.fast = 0;
      if (c.glow < 2) {
        if (c.relax <= 0) c.glow = 2;
      } else if (c.dpr * UP <= c.ceil + 0.001) {
        c.dpr = Math.min(c.ceil, c.dpr * UP);
        changed = true;
      }
    }
  } else {
    c.slow = Math.max(c.slow - 1, 0);
    c.fast = 0;
  }
  return changed;
}
