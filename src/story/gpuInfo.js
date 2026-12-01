// =====================================================================
// What kind of GPU draws the story: a laptop's integrated chip (Intel UHD / Iris, AMD's APU
// graphics, a phone's GPU) gets fewer dots and starts at a lower resolution; the adaptive
// quality (AdaptiveQuality.jsx) then settles it on the frame rate itself.
// =====================================================================

let cached = null;

export function gpuClass(gl) {
  if (cached) return cached;
  let name = '';
  try {
    const ctx = gl.getContext ? gl.getContext() : gl;
    const ext = ctx.getExtension('WEBGL_debug_renderer_info');
    name = String(ctx.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : ctx.RENDERER) || '');
  } catch {
    /* unknown: treat as discrete */
  }
  const n = name.toLowerCase();
  const touch = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
  // AMD's integrated "Radeon(TM) Graphics" / "Vega N" (no RX / Pro model number)
  const amdApu = /radeon\(tm\) graphics|radeon graphics|radeon vega \d|vega \d+ graphics/.test(n);
  const integrated =
    touch || /intel|uhd|iris|hd graphics|mali|adreno|powervr|swiftshader|llvmpipe|microsoft basic/.test(n) || amdApu;
  cached = { name, integrated };
  return cached;
}

// ?perf in the address: show the adaptive quality's read-out (PerfHud)
export const PERF_ON = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('perf');
