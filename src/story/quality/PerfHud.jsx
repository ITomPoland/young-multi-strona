import { useEffect, useRef } from 'react';
import { CHAPTER_RANGES } from '../story.config';

// =====================================================================
// ?perf: a small read-out of what the adaptive quality sees, to check a machine section by
// section: fps and frame time (the average and the worst frame of the last half second), the
// render resolution (x the CSS pixels), the glow level, the GPU and where in the story we are.
// =====================================================================

// "ANGLE (NVIDIA, NVIDIA GeForce RTX 2070 SUPER (0x...) Direct3D11 ...)" -> the model's name
const gpuLabel = (name) =>
  name
    .replace(/^ANGLE \(/, '')
    .split(/ \(0x| Direct3D| OpenGL| Metal|, D3D/)[0]
    .replace(/^[^,]+, /, '')
    .slice(0, 48);

function chapterAt(vh) {
  for (const [id, [a, b]] of Object.entries(CHAPTER_RANGES)) if (vh >= a && vh < b) return id;
  return '-';
}

export default function PerfHud({ state }) {
  const ref = useRef(null);
  useEffect(() => {
    let raf;
    let last = 0;
    const tick = (t) => {
      raf = requestAnimationFrame(tick);
      if (t - last < 250 || !ref.current) return;
      last = t;
      const s = state.current;
      const p = s.perf;
      if (!p) return;
      const vh = s.vh ?? 0;
      const dots = s.simCount ? `${Math.round(s.simCount / 1000)}k` : '-';
      ref.current.textContent =
        `${p.fps.toFixed(0).padStart(3)} fps  ${p.ms.toFixed(1)} ms  (worst ${p.worst.toFixed(0)})\n` +
        `res ${p.dpr.toFixed(2)}x  glow ${p.glow}  dots ${dots}\n` +
        `${chapterAt(vh)}  vh ${vh.toFixed(0)}\n` +
        `${p.integrated ? 'iGPU' : 'GPU'}: ${gpuLabel(p.gpu)}`;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [state]);
  return <pre ref={ref} className="perf-hud" aria-hidden="true" />;
}
