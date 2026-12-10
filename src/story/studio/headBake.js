// The head's arrays, prepared the same way on either thread (headAsset.js on the main thread,
// studioPrep.worker.js off it): the dots file unpacked, and a mesh's node transform baked into
// its geometry (BufferGeometry.applyMatrix4: every vertex of the quantized model, ~0.1-0.2 s on a
// 2-core laptop). Same code, same inputs: the same numbers on both.
import * as THREE from 'three';

// MHD2: "MHD2" | u32 count | f32 min[3] | f32 max[3] | count x (i16 pos[3], i8 oct[2]), 8 B a
// dot (scripts/prepare-head.mjs). The file may be cut short (a Range request for the GPU tier's
// share): every whole record that arrived is used, in file order (the dots are stored shuffled,
// so a prefix is an even sample of the head)
export function parseDotsArrays(buf) {
  const view = new DataView(buf);
  const tag = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  if (tag !== 'MHD2') throw new Error('not a head dots file');
  const count = Math.min(view.getUint32(4, true), Math.floor((buf.byteLength - 32) / 8));
  const min = [0, 1, 2].map((i) => view.getFloat32(8 + i * 4, true));
  const max = [0, 1, 2].map((i) => view.getFloat32(20 + i * 4, true));
  const q = new Int16Array(buf, 32, count * 4);
  const o = new Int8Array(buf, 32, count * 8);
  const pos = new Float32Array(count * 3);
  const nrm = new Float32Array(count * 3);
  const rnd = new Float32Array(count);
  for (let k = 0; k < count; k++) {
    for (let d = 0; d < 3; d++) pos[k * 3 + d] = min[d] + ((q[k * 4 + d] + 32768) / 65535) * (max[d] - min[d]);
    // the normal: octahedron-decoded
    let x = o[k * 8 + 6] / 127;
    let y = o[k * 8 + 7] / 127;
    const z = 1 - Math.abs(x) - Math.abs(y);
    const t = Math.max(-z, 0);
    x += x >= 0 ? -t : t;
    y += y >= 0 ? -t : t;
    const l = Math.hypot(x, y, z) || 1;
    nrm[k * 3] = x / l;
    nrm[k * 3 + 1] = y / l;
    nrm[k * 3 + 2] = z / l;
    // a fixed per-dot random (golden-ratio sequence: even, and the same every load)
    rnd[k] = (k * 0.6180339887) % 1;
  }
  return { pos, nrm, rnd };
}

export function dotsGeometry({ pos, nrm, rnd }) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aNormal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('aRnd', new THREE.BufferAttribute(rnd, 1));
  return g;
}

// the attributes applyMatrix4 changes, and the bounds it recomputes
const BAKED = ['position', 'normal', 'tangent'];

// main thread: what the Worker needs to bake `geo` with `matrix` (copies of the arrays; the
// geometry keeps its own)
export function describeBake(geo, matrix, transfer) {
  const attrs = {};
  const buffers = new Map(); // an interleaved buffer is sent once, however many attributes use it
  for (const name of BAKED) {
    const a = geo.getAttribute(name);
    if (!a) continue;
    if (a.isInterleavedBufferAttribute) {
      if (!buffers.has(a.data)) {
        const array = a.data.array.slice();
        transfer.push(array.buffer);
        buffers.set(a.data, { id: buffers.size, array, stride: a.data.stride });
      }
      const b = buffers.get(a.data);
      attrs[name] = { buffer: b.id, itemSize: a.itemSize, offset: a.offset, normalized: a.normalized };
    } else {
      const array = a.array.slice();
      transfer.push(array.buffer);
      attrs[name] = { array, itemSize: a.itemSize, normalized: a.normalized };
    }
  }
  return {
    attrs,
    buffers: [...buffers.values()].map(({ array, stride }) => ({ array, stride })),
    matrix: matrix.toArray(),
    box: geo.boundingBox !== null,
    sphere: geo.boundingSphere !== null
  };
}

// worker: the same geometry rebuilt from those arrays, baked by three itself
export function runBake(d, transfer) {
  const g = new THREE.BufferGeometry();
  const ibs = d.buffers.map((b) => new THREE.InterleavedBuffer(b.array, b.stride));
  for (const name in d.attrs) {
    const a = d.attrs[name];
    g.setAttribute(
      name,
      a.buffer !== undefined
        ? new THREE.InterleavedBufferAttribute(ibs[a.buffer], a.itemSize, a.offset, a.normalized)
        : new THREE.BufferAttribute(a.array, a.itemSize, a.normalized)
    );
  }
  if (d.box) g.boundingBox = new THREE.Box3();
  if (d.sphere) g.boundingSphere = new THREE.Sphere();
  g.applyMatrix4(new THREE.Matrix4().fromArray(d.matrix));
  for (const b of d.buffers) transfer.push(b.array.buffer);
  for (const name in d.attrs) if (d.attrs[name].array) transfer.push(d.attrs[name].array.buffer);
  return {
    attrs: Object.fromEntries(Object.entries(d.attrs).map(([k, a]) => [k, a.array])),
    buffers: d.buffers.map((b) => b.array),
    box: g.boundingBox && { min: g.boundingBox.min.toArray(), max: g.boundingBox.max.toArray() },
    sphere: g.boundingSphere && { center: g.boundingSphere.center.toArray(), radius: g.boundingSphere.radius }
  };
}

// main thread: a clone of `geo` with the baked arrays and bounds put in (the clone has the very
// structure geo.clone().applyMatrix4() gives; only the numbers come from the Worker)
export function applyBake(geo, res) {
  const c = geo.clone();
  const seen = new Map();
  for (const name of BAKED) {
    const a = c.getAttribute(name);
    if (!a) continue;
    if (a.isInterleavedBufferAttribute) {
      if (!seen.has(a.data)) seen.set(a.data, seen.size);
      a.data.array.set(res.buffers[seen.get(a.data)]);
    } else a.array.set(res.attrs[name]);
  }
  if (res.box) {
    c.boundingBox.min.fromArray(res.box.min);
    c.boundingBox.max.fromArray(res.box.max);
  }
  if (res.sphere) {
    c.boundingSphere.center.fromArray(res.sphere.center);
    c.boundingSphere.radius = res.sphere.radius;
  }
  return c;
}
