// The studio's heavy maths, off the main thread (see studioWorker.js): the head's geometry baked
// and its dots unpacked (headBake.js), the particle targets (studioTargets.js). The very same
// functions as on the main thread, run on the same inputs, so the same numbers come out to the
// last bit; on the main thread they froze the page for ~0.7 s while the hero was already playing.
import * as THREE from 'three';
import { buildStudioTargets } from './studioTargets';
import { parseDotsArrays, runBake } from './headBake';

// all packHeadParticles reads of a geometry: its attributes (a whole BufferGeometry would pull
// half of three into this file)
function geometry(src) {
  if (!src) return null;
  const attrs = {
    position: new THREE.BufferAttribute(src.pos, 3),
    aNormal: new THREE.BufferAttribute(src.nor, 3),
    aRnd: src.rnd ? new THREE.BufferAttribute(src.rnd, 1) : undefined
  };
  return { getAttribute: (name) => attrs[name] };
}

function targets({ count, head, visor, fit, mask, pad }) {
  const fitMat = new THREE.Matrix4().fromArray(fit);
  const out = buildStudioTargets(geometry(head), geometry(visor), fitMat, count, mask, pad);
  return [out, [out.target0, out.target1, out.target2, out.target3, out.meta].map((a) => a.buffer)];
}

function head({ geos, dots }) {
  const transfer = [];
  const baked = geos.map((d) => d && runBake(d, transfer));
  const arrays = parseDotsArrays(dots);
  transfer.push(arrays.pos.buffer, arrays.nrm.buffer, arrays.rnd.buffer);
  return [{ geos: baked, dots: arrays }, transfer];
}

self.onmessage = (e) => {
  const { id, kind } = e.data;
  try {
    const [out, transfer] = kind === 'head' ? head(e.data) : targets(e.data);
    self.postMessage({ id, ...out }, transfer);
  } catch (err) {
    self.postMessage({ id, error: String(err) });
  }
};
