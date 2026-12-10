// =====================================================================
// ?perf&bench (dev server only): an automatic A/B of the album tower on the device itself.
// The page drives itself through the tower (and the tower -> glasses hand-over) a few times,
// each run with one thing switched off, at a pinned resolution, and posts the frame rate of
// every run to the dev server's log (vite.config.js: /__perf). Nothing to do on the phone but
// pass the sound gate and wait about a minute.
// =====================================================================
import { glideTo, jumpTo } from '../../lib/scrollLock';
import { storyVhToScroll } from '../useStoryScroll';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function post(data) {
  fetch('/__perf', { method: 'POST', body: JSON.stringify(data), keepalive: true }).catch(() => {});
}

// frames until `ms` has passed: fps, the worst frame, frames over 25 / 50 ms
function measure(ms) {
  return new Promise((resolve) => {
    const t0 = performance.now();
    let prev = t0;
    let n = 0;
    let worst = 0;
    let o25 = 0;
    let o50 = 0;
    const f = (t) => {
      const d = t - prev;
      prev = t;
      if (n > 0) {
        worst = Math.max(worst, d);
        if (d > 25) o25++;
        if (d > 50) o50++;
      }
      n++;
      if (t - t0 < ms) requestAnimationFrame(f);
      else resolve({ fps: Math.round(((n - 1) * 1000) / (t - t0)), worst: Math.round(worst), o25, o50 });
    };
    requestAnimationFrame(f);
  });
}

// everything of the world's scene except the tower: the room, the wall, the dust, the single
function setWorldHidden(scene, hide, saved) {
  if (hide) {
    for (const o of scene.children) {
      if (o.name === 'tower') continue;
      saved.push([o, o.visible]);
      o.visible = false;
    }
  } else {
    saved.forEach(([o, v]) => (o.visible = v));
    saved.length = 0;
  }
}

let started = false; // (React's dev double mount would run it twice at once)

export async function runBench(state) {
  if (started) return;
  started = true;
  // wait for the gate and the late scenes
  while (!state.current.heroStart) await sleep(300);
  await sleep(6000);
  const Q = window.__ymQuality;
  const story = window.__story;
  if (!Q?.q?.c || !story) {
    post({ kind: 'bench', msg: 'no handles (?perf in dev only)' });
    return;
  }
  window.__noSnap = true;
  Q.q.pinned = true;
  const c = Q.q.c;
  const glow0 = c.glow;
  const list = document.querySelector('.story-albums');
  const saved = [];

  // (a finger flicks much faster than the first bench's 53 vh/s glide: the speed effects
  // (the wider lens, the glitch) and the scroll speed itself are what this one compares)
  const runs = [
    { name: 'base', dpr: 1 },
    { name: 'no-speedfx', dpr: 1, speedFx: false },
    { name: 'no-list', dpr: 1, list: false },
    { name: 'base', dpr: 1.35 },
    { name: 'no-speedfx', dpr: 1.35, speedFx: false }
  ];
  const ranges = [
    { label: 'tower-slow', from: 470, to: 790, s: 6 },
    { label: 'tower-fast', from: 470, to: 790, s: 2 },
    { label: 'glasses-fast', from: 770, to: 900, s: 1.2 },
    { label: 'about-fast', from: 880, to: 1200, s: 2 },
    { label: 'about-back', from: 1200, to: 880, s: 2 }
  ];
  post({ kind: 'bench', msg: 'start' });
  for (const range of ranges) {
    for (const r of runs) {
      Q.setDpr(r.dpr);
      c.glow = r.glow ?? glow0;
      setWorldHidden(story.scene, r.room === false, saved);
      if (list) list.style.display = r.list === false ? 'none' : '';
      window.__noSpeedFx = r.speedFx === false;
      jumpTo(storyVhToScroll(range.from));
      await sleep(1500);
      glideTo(storyVhToScroll(range.to), { duration: range.s });
      const m = await measure(range.s * 1000);
      post({ kind: 'bench', msg: `${range.label.padEnd(13)} ${r.name.padEnd(11)} res ${r.dpr}  ${m.fps} fps  worst ${m.worst} ms  >25ms ${m.o25}  >50ms ${m.o50}` });
      setWorldHidden(story.scene, false, saved);
    }
  }
  if (list) list.style.display = '';
  window.__noSpeedFx = false;
  c.glow = glow0;
  Q.q.pinned = false;
  window.__noSnap = false;
  post({ kind: 'bench', msg: 'done' });
}
