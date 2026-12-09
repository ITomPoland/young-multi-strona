// =====================================================================
// Re-packs Multi's head dots from MHD1 (12 B a dot) to MHD2 (8 B a dot).
//
//   node scripts/head-dots-v2.mjs [in=public/studio/multi-head-dots.bin] [out=public/studio/multi-head-dots-v2.bin]
//
// MHD1: "MHD1" | u32 count | f32 min[3] | f32 max[3] | count x (i16 pos[3], i16 nrm[3])
// MHD2: "MHD2" | u32 count | f32 min[3] | f32 max[3] | count x (i16 pos[3], i8 oct[2])
//   the normal octahedron-encoded into two signed bytes (~1 deg: invisible on a dot's light)
//
// The dots are stored in random order (area-weighted samples), so ANY prefix of the file is an
// even sample of the whole head: the studio fetches only as many as its GPU tier simulates
// (headAsset.js, an HTTP Range request) instead of all of them.
// prepare-head.mjs writes MHD2 directly; this is for a file baked before that.
// =====================================================================
import fs from 'node:fs';

const [, , inPath = 'public/studio/multi-head-dots.bin', outPath = 'public/studio/multi-head-dots-v2.bin'] = process.argv;

export function octEncode(x, y, z) {
  const l1 = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  let u = x / l1;
  let v = y / l1;
  if (z < 0) {
    const pu = (1 - Math.abs(v)) * (u >= 0 ? 1 : -1);
    const pv = (1 - Math.abs(u)) * (v >= 0 ? 1 : -1);
    u = pu;
    v = pv;
  }
  return [Math.round(Math.max(-1, Math.min(1, u)) * 127), Math.round(Math.max(-1, Math.min(1, v)) * 127)];
}

const src = fs.readFileSync(inPath);
const ab = src.buffer.slice(src.byteOffset, src.byteOffset + src.length);
const view = new DataView(ab);
const tag = String.fromCharCode(...new Uint8Array(ab, 0, 4));
if (tag !== 'MHD1') throw new Error(`${inPath}: expected MHD1, got ${tag}`);
const count = view.getUint32(4, true);
const q = new Int16Array(ab, 32, count * 6);

const out = Buffer.alloc(32 + count * 8);
out.write('MHD2', 0, 'ascii');
Buffer.from(ab, 4, 28).copy(out, 4); // count + bounds, unchanged
let maxErr = 0;
for (let k = 0; k < count; k++) {
  const o = 32 + k * 8;
  out.writeInt16LE(q[k * 6], o);
  out.writeInt16LE(q[k * 6 + 1], o + 2);
  out.writeInt16LE(q[k * 6 + 2], o + 4);
  const nx = q[k * 6 + 3] / 32767;
  const ny = q[k * 6 + 4] / 32767;
  const nz = q[k * 6 + 5] / 32767;
  const [u, v] = octEncode(nx, ny, nz);
  out.writeInt8(u, o + 6);
  out.writeInt8(v, o + 7);
  // (decode check, as headAsset.js does it)
  let dx = u / 127;
  let dy = v / 127;
  const dz = 1 - Math.abs(dx) - Math.abs(dy);
  const t = Math.max(-dz, 0);
  dx += dx >= 0 ? -t : t;
  dy += dy >= 0 ? -t : t;
  const l = Math.hypot(dx, dy, dz) || 1;
  const nl = Math.hypot(nx, ny, nz) || 1;
  const dot = (dx * nx + dy * ny + dz * nz) / (l * nl);
  maxErr = Math.max(maxErr, Math.acos(Math.min(1, dot)) * (180 / Math.PI));
}
fs.writeFileSync(outPath, out);
console.log(`${count.toLocaleString()} dots: ${(src.length / 1e6).toFixed(2)} MB -> ${(out.length / 1e6).toFixed(2)} MB (${outPath}), normal error max ${maxErr.toFixed(2)} deg`);
