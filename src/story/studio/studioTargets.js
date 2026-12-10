// The particle targets of the studio: the head's dots (packed, sorted back to front) and the
// three "O mnie" shapes (the pad, the vinyl, the YFL logo), as the sim's RGBA float textures.
// Plain maths on arrays, no DOM: run in studioPrep.worker.js, or on the main thread where a
// Worker cannot be made. One function for both, so both give the very same numbers.
import { packHeadParticles, packShapeTexture } from './particleSim';
import { makeShapes, PAD_FEATURE_Z } from './aboutShapes';

// the pad's dots from the real model (clinicAsset: pad-dots.bin), spread over every particle:
// each takes one of the model's dots (shuffled), a hair of jitter; w codes its colour for the
// shader (grey plastic: its brightness; the red buttons: 2 + brightness)
export function padFromModel(pad, count) {
  const pos = new Float32Array(count * 3);
  const w = new Float32Array(count);
  let a = 0x9e3779b9;
  const rand = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let k = 0; k < count; k++) {
    const i = Math.floor(rand() * pad.n);
    for (let d = 0; d < 3; d++) pos[k * 3 + d] = pad.pos[i * 3 + d] + (rand() - 0.5) * 0.0024;
    const r = pad.col[i * 3];
    const g = pad.col[i * 3 + 1];
    const b = pad.col[i * 3 + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    w[k] = r > 0.22 && r > g * 1.5 && r > b * 1.5 ? 2 + lum : lum;
  }
  return { pos, w };
}

// `logo`: the logo's picture or its logoMask(); `pad`: the clinic's pad dots ({ n, pos, col }) or null
export function buildStudioTargets(headGeo, visorGeo, fitMatrix, count, logo, pad) {
  const { target0, meta } = packHeadParticles(headGeo, visorGeo, fitMatrix, count);
  const sh = makeShapes(count, logo, 11);
  const padFeatZ = PAD_FEATURE_Z * 0.86;
  const realPad = pad ? padFromModel(pad, count) : null;
  const target1 = realPad
    ? packShapeTexture(realPad.pos, count, 0.86, (_x, _y, _z, k) => realPad.w[k])
    : packShapeTexture(sh.pad, count, 0.86, (_x, _y, z) => (z > padFeatZ ? 1.0 : z > padFeatZ * 0.7 ? 0.5 : 0.0));
  const target2 = packShapeTexture(sh.vinyl, count, 0.86, (x, y) => Math.hypot(x, y));
  const target3 = packShapeTexture(sh.logo, count, 0.86);
  return { target0, target1, target2, target3, meta };
}
