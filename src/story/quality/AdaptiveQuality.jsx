import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { gpuClass } from './gpuInfo';
import { createQuality, stepQuality } from './qualityController';

// =====================================================================
// ADAPTIVE QUALITY. The story's cost is almost all per pixel (full-screen HDR passes, the
// glow, the dither), so the render resolution is the lever: it follows the frame rate
// (qualityController.js decides). It starts at the screen's own density, capped; an
// integrated GPU starts lower. The numbers land on state.current.perf for ?perf (PerfHud).
// =====================================================================

export default function AdaptiveQuality({ state, maxDpr, minDpr = 0.6 }) {
  const gl = useThree((t) => t.gl);
  const setDpr = useThree((t) => t.setDpr);
  const q = useMemo(() => ({ c: null, settleAt: 0 }), []);

  useEffect(() => {
    const { integrated, name } = gpuClass(gl);
    const top = Math.max(1, Math.min(window.devicePixelRatio || 1, maxDpr));
    const start = integrated ? Math.min(top, 1.25) : top;
    q.c = createQuality({ start, top, min: minDpr });
    setDpr(start);
    state.current.perf = { fps: 0, ms: 0, worst: 0, dpr: start, glow: 2, gpu: name, integrated };
  }, [gl, setDpr, maxDpr, minDpr, state, q]);

  useFrame((_, delta) => {
    const c = q.c;
    const p = state.current.perf;
    if (!c || !p) return;
    // Pause while the preloader runs (heavy 3D shader/texture warm-up) + 1.2s grace on reveal
    const started = Boolean(state.current.heroStart);
    if (started && !q.settleAt) q.settleAt = performance.now() + 1200;
    const paused = document.hidden || !state.current.active || !started || performance.now() < q.settleAt;
    if (stepQuality(c, delta, paused)) setDpr(c.dpr);
    p.fps = c.fps;
    p.ms = c.ms;
    p.worst = c.worstMs;
    p.dpr = c.dpr;
    p.glow = c.glow;
  });

  return null;
}
