import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { loadRawTexture } from '../../lib/rawTexture';
import { parseDotsArrays, dotsGeometry, describeBake, applyBake } from './headBake';
import { callStudioWorker } from './studioWorker';

const IDENTITY = new THREE.Matrix4();

// =====================================================================
// Multi's real head, prepared by scripts/prepare-head.mjs:
//   /studio/multi-head.glb       the solid head (simplified)
//   /studio/multi-head-dots-v2.bin  the dots, sampled on the full-resolution model
//   /studio/multi-portrait.webp  the photo, projected onto both from the front (PHOTO_FIT)
// (Published with the owner's consent.) If the files are ever missing,
// loadHeadAsset() resolves to null and the studio keeps its placeholder head.
//
// HEAD_FIT places the model (in its own coordinates) on the studio head: centre of the
// head at the origin, metres, face to +Z, eyes at EYE_Y, the code-built shield in front.
// In dev it can be tuned live: window.__headFit (then call window.__applyHeadFit()).
// =====================================================================

// Measured on the Meshy model: its visor spans y ~0.0..0.33 with its front at z ~0.72, lips
// just below, chin ~-0.25. Scale 0.25 gives a real-size head (dread tips to chin ~27 cm, a
// ~9 cm tall shield). The glass is part of the model's file (MultiVisor), so it fits by itself.
export const HEAD_FIT = {
  scale: 0.25, // model units -> metres
  position: [0, 0.008 - 0.25 * 0.21, 0.115 - 0.25 * 0.72], // metres, after scaling
  rotation: [0, 0, 0] // radians (X, Y, Z)
};

// The photo's projection onto the head (head space: metres, eyes at EYE_Y, face to +Z):
// photo pixel = (cx + x * k, cy - (y - EYE_Y) * k), orthographic along -Z (a long lens).
// The model was generated from this portrait (2000 px) and lines up with it seen from the front:
// model (x, y) -> (914 + 1580 x, 1107 - 1580 y) (scripts/prepare-head.mjs, PHOTO_REG), so with
// HEAD_FIT (scale 0.25, y offset -0.0445): k = 1580 / 0.25, cy = 1107 - (0.0445 + EYE_Y) k.
export const PHOTO_FIT = { cx: 914, cy: 775, k: 6320, size: 2000 };

// (raw values like every other picture in the story, decoded off the main thread: the 2000 px
// portrait was a ~100 ms+ synchronous decode in the frame that uploaded it; no photo: the head
// keeps its plain shading)
function loadPhoto(url) {
  return loadRawTexture(url).then((t) => {
    if (!t) return null;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = 8;
    return t;
  });
}

// The meshes' transforms baked and the dots unpacked in the studio's Worker (~0.2 s that froze
// the live hero); null where there is no Worker: the caller then does it here, the same way
function bakeOffThread(meshes, dotsBuf) {
  const transfer = [];
  const geos = meshes.map((o) => (o.matrixWorld.equals(IDENTITY) ? null : describeBake(o.geometry, o.matrixWorld, transfer)));
  const dots = dotsBuf.slice(0);
  transfer.push(dots);
  return callStudioWorker('head', { geos, dots }, transfer).catch(() => null);
}

// maxDots: how many dots the studio's particle sim can use (its GPU tier): only that share of
// the file is fetched (a phone: ~0.7 MB of the 2.1 MB)
export async function loadHeadAsset(base = '/studio', maxDots = Infinity) {
  try {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const [gltf, dotsBuf, photo] = await Promise.all([
      loader.loadAsync(`${base}/multi-head.glb`),
      fetch(
        `${base}/multi-head-dots-v2.bin`,
        Number.isFinite(maxDots) ? { headers: { Range: `bytes=0-${32 + Math.ceil(maxDots) * 8 - 1}` } } : undefined
      ).then((r) => {
        if (!r.ok) throw new Error(`dots ${r.status}`);
        return r.arrayBuffer();
      }),
      loadPhoto(`${base}/multi-portrait.webp`)
    ]);
    // Bake node quantization transform (KHR_mesh_quantization) back into model-space geometry
    gltf.scene.updateMatrixWorld(true);
    const meshes = [];
    gltf.scene.traverse((o) => {
      if (o.isMesh) meshes.push(o);
    });
    const baked = await bakeOffThread(meshes, dotsBuf);
    // MultiHead: the head; MultiVisor: Multi's own visor, cut out by the script (the lens)
    let head = null;
    let visor = null;
    let visorInfo = null;
    meshes.forEach((o, i) => {
      const geo = o.matrixWorld.equals(IDENTITY)
        ? o.geometry
        : baked
          ? applyBake(o.geometry, baked.geos[i])
          : o.geometry.clone().applyMatrix4(o.matrixWorld);
      if (geo !== o.geometry) o.geometry.dispose();
      if (o.name === 'MultiVisor') {
        visor = geo;
        visorInfo = o.userData?.visor ?? null;
      } else if (!head) head = geo;
    });
    if (!head) throw new Error('no mesh in multi-head.glb');
    return { head, visor: visorInfo ? visor : null, visorInfo, dots: dotsGeometry(baked ? baked.dots : parseDotsArrays(dotsBuf)), photo };
  } catch (e) {
    if (import.meta.env.DEV) {
      console.info('[studio] head download failed, trying again:', e.message);
      window.__headErr = e.message; // (?perf: the beacon reports it)
    }
    return null;
  }
}
