// =====================================================================
// ?perf (dev server only): what each pass of the frame costs ON THE GPU, measured with WebGL2
// timer queries (EXT_disjoint_timer_query_webgl2). A strong desktop holds 60 fps everywhere, so
// the frame rate alone never shows how much headroom is left, or which pass eats it; this does.
// Nothing here changes what is drawn: the queries only bracket the existing draws.
// Results come back a few frames late; PerfHud's beacon collects them once a second (take()).
// Also counts draw calls / triangles / points of the whole frame (all its render() calls).
// =====================================================================
import { PERF_ON } from './gpuInfo';

let timer = null;

export function getGpuTimer(renderer) {
  if (!import.meta.env.DEV || !PERF_ON || !renderer) return null;
  if (timer) return timer;
  const gl = renderer.getContext();
  const ext = gl.getExtension?.('EXT_disjoint_timer_query_webgl2');
  if (!ext) {
    timer = { ok: false, begin() {}, end() {}, frameStart() {}, frameEnd() {}, mark() {}, collect: () => null, take: () => null };
    return timer;
  }
  // (three resets its counters on every render() call; a frame here is many of them)
  renderer.info.autoReset = false;
  const free = [];
  const pending = [];
  const acc = new Map(); // label -> [sum ms, samples]
  let open = null;
  // a second, independent tally for the bench's measuring windows (take() resets the first)
  let win = null;
  let frames = 0;
  let calls = 0;
  let tris = 0;
  let points = 0;
  const poll = () => {
    const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
    while (pending.length) {
      const p = pending[0];
      if (!gl.getQueryParameter(p.q, gl.QUERY_RESULT_AVAILABLE)) break;
      pending.shift();
      if (!disjoint) {
        const ms = gl.getQueryParameter(p.q, gl.QUERY_RESULT) / 1e6;
        const a = acc.get(p.label) ?? [0, 0];
        a[0] += ms;
        a[1]++;
        acc.set(p.label, a);
        if (win) {
          const b = win.acc.get(p.label) ?? [0, 0];
          b[0] += ms;
          b[1]++;
          win.acc.set(p.label, b);
        }
      }
      free.push(p.q);
    }
    // (a lost batch: never let the list grow without bound)
    if (pending.length > 400) pending.splice(0, pending.length - 400).forEach((p) => free.push(p.q));
  };
  const end = () => {
    if (!open) return;
    gl.endQuery(ext.TIME_ELAPSED_EXT);
    pending.push(open);
    open = null;
  };
  timer = {
    ok: true,
    // one query at a time (they cannot nest): a begin closes the one before
    begin(label) {
      end();
      const q = free.pop() ?? gl.createQuery();
      gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
      open = { label, q };
    },
    end,
    frameStart() {
      poll();
    },
    // (reset here, not at the start: the particle sim steps in an earlier useFrame)
    frameEnd() {
      end();
      frames++;
      calls += renderer.info.render.calls;
      tris += renderer.info.render.triangles;
      points += renderer.info.render.points;
      if (win) {
        win.frames++;
        win.calls += renderer.info.render.calls;
      }
      renderer.info.reset();
    },
    // bench (bench.js): open a window, then read it (GPU ms per frame, per pass: ms x share)
    mark() {
      win = { acc: new Map(), frames: 0, calls: 0 };
    },
    collect() {
      const w = win;
      win = null;
      if (!w || !w.frames) return null;
      let total = 0;
      const passes = [];
      for (const [label, [sum]] of w.acc) {
        total += sum;
        passes.push([label, sum / w.frames]);
      }
      passes.sort((a, b) => b[1] - a[1]);
      return {
        gpuMs: total / w.frames,
        calls: Math.round(w.calls / w.frames),
        top: passes.slice(0, 4).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(' ')
      };
    },
    // per pass: average GPU ms on the frames that ran it, and on how many of the frames it ran
    take() {
      if (!frames) return null;
      const passes = {};
      let total = 0;
      for (const [label, [sum, n]] of acc) {
        passes[label] = { ms: +(sum / n).toFixed(2), of: +(n / frames).toFixed(2) };
        total += sum;
      }
      const out = {
        frames,
        gpuMs: +(total / frames).toFixed(2),
        calls: Math.round(calls / frames),
        tris: Math.round(tris / frames),
        points: Math.round(points / frames),
        passes
      };
      acc.clear();
      frames = calls = tris = points = 0;
      return out;
    }
  };
  if (typeof window !== 'undefined') window.__ymGpu = timer;
  return timer;
}
