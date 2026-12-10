import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { gpuClass, PERF_ON } from './gpuInfo';
import { createQuality, stepQuality, DITHER_MIN_DPR } from './qualityController';

// =====================================================================
// ADAPTIVE QUALITY. The story's cost is almost all per pixel (full-screen HDR passes, the
// glow, the dither), so the render resolution is the lever: it follows the frame rate
// (qualityController.js decides). It starts at the screen's own density, capped; an
// integrated GPU starts lower. The numbers land on state.current.perf for ?perf (PerfHud).
//
// Its floor is the dither's: a cell is max(2.2, 2.7 x dpr) render pixels (heroShaders.js), i.e.
// 2.7 CSS pixels at any dpr from 2.2 / 2.7 up. Below that the cells grow and the picture changes,
// so the resolution never goes there: the dithered image is the same at every level, only the
// raw parts (the head's dots, the album covers) get a little softer.
// =====================================================================

// An integrated chip starts here, not at the screen's density: an Intel HD 520 drew the hero at
// ~28 fps at 1.25 for the first seconds after PLAY until the adaptation had stepped it down;
// at 0.9 it holds 60 from the first frame (a faster iGPU climbs from here within seconds).
const INTEGRATED_START_DPR = 0.9;

export default function AdaptiveQuality({ state, maxDpr, minDpr = DITHER_MIN_DPR, startDpr }) {
  const gl = useThree((t) => t.gl);
  const setDpr = useThree((t) => t.setDpr);
  const q = useMemo(() => ({ c: null, settleAt: 0, t: 0, n: 0, sum: 0, worst: 0 }), []);

  useEffect(() => {
    const { integrated, name } = gpuClass(gl);
    const top = Math.max(1, Math.min(window.devicePixelRatio || 1, maxDpr));
    // (a phone passes its own start: its dither cell is finer, lib/ditherCell)
    const start = startDpr ? Math.min(top, Math.max(startDpr, minDpr)) : integrated ? Math.min(top, INTEGRATED_START_DPR) : top;
    q.c = createQuality({ start, top, min: minDpr });
    setDpr(start);
    state.current.perf = { fps: 0, ms: 0, worst: 0, dpr: start, glow: 2, gpu: name, integrated };
    // ?perf: a handle for measuring scripts (pin the resolution / glow, read the controller)
    if (PERF_ON) window.__ymQuality = { q, setDpr, gl, state };
  }, [gl, setDpr, maxDpr, minDpr, startDpr, state, q]);

  useFrame((_, delta) => {
    const c = q.c;
    const p = state.current.perf;
    if (!c || !p) return;
    // Live telemetry for ?perf independent of adaptation settle/pause windows
    const ms = delta * 1000;
    if (!document.hidden && ms > 0 && ms <= 250) {
      q.t += delta;
      q.n++;
      q.sum += ms;
      q.worst = Math.max(q.worst, ms);
      if (q.t >= 0.5 && q.n > 0) {
        const avg = q.sum / q.n;
        p.fps = 1000 / avg;
        p.ms = avg;
        p.worst = q.worst;
        q.t = q.n = q.sum = q.worst = 0;
      }
    }
    // Pause adaptation while the preloader runs (heavy 3D shader/texture warm-up) + 1.2s grace on reveal
    const started = Boolean(state.current.heroStart);
    if (started && !q.settleAt) q.settleAt = performance.now() + 1200;
    const paused = document.hidden || !state.current.active || !started || performance.now() < q.settleAt || q.pinned;
    if (stepQuality(c, delta, paused)) setDpr(c.dpr);
    if (c.fps > 0) {
      p.fps = c.fps;
      p.ms = c.ms;
      p.worst = c.worstMs;
    }
    p.dpr = c.dpr;
    p.glow = c.glow;
  });

  return null;
}
