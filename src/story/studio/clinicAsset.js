import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
// (explicit URLs: the loader's own `new URL(.., import.meta.url)` points nowhere once Vite has
// pre-bundled three in dev, and the worker then waits forever on an HTML page)
import dracoJsUrl from 'three/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js?url';
import dracoWasmUrl from 'three/examples/jsm/libs/draco/gltf/draco_decoder.wasm?url';
import labelUrl from '../../assets/NowafalaCover.avif?format=webp';
import { loadRawTexture } from '../../lib/rawTexture';

// =====================================================================
// "O MNIE": the LOST MEDIA clinic (scripts/clinic/build-clinic.py, then pack.py), in head space
// (the head at the origin, the floor at y = -0.68 = the back of the DVD box):
//   /studio/clinic/clinic.glb          (Draco) ClinicRoom + Capsule (lightmap UVs), ClinicWires,
//                                      Screen_0..2 (the CRTs' glass), Tube (the fluorescent)
//   /studio/clinic/room.webp           the props' baked colour + light
//   /studio/clinic/capsule.webp        the capsule's metal, baked
//   /studio/clinic/floor-light.webp    the light on the floor (stored at half)
//   /studio/clinic/concrete.webp       the floor's concrete, tiled
//   /studio/pad-dots.bin               dots on the real gamepad, coloured by its texture
// + the Nowa Fala cover for the vinyl's label (the dots read it)
// Missing files: resolves to null (the studio runs without the room).
// =====================================================================

let pending = null;
const TIMEOUT_MS = 15000; // never hold the studio (and the preloader) hostage

// raw values like every other picture in the story, decoded off the main thread (lib/rawTexture:
// flipY is baked in at load: glTF UVs keep the picture as is; tiled and plain pictures flip)
function tex(url, { repeat = false, flipY = repeat } = {}) {
  return loadRawTexture(url, { flipY }).then((t) => {
    if (!t) throw new Error(`missing ${url}`);
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  });
}

function parsePad(buf) {
  const view = new DataView(buf);
  const tag = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  if (tag !== 'PAD1') throw new Error('not a pad dots file');
  const n = view.getUint32(4, true);
  const lo = [0, 1, 2].map((i) => view.getFloat32(8 + i * 4, true));
  const hi = [0, 1, 2].map((i) => view.getFloat32(20 + i * 4, true));
  const q = new Int16Array(buf, 32, n * 3);
  const rgb = new Uint8Array(buf, 32 + n * 6, n * 3);
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  for (let k = 0; k < n * 3; k++) {
    const d = k % 3;
    pos[k] = lo[d] + ((q[k] + 32768) / 65535) * (hi[d] - lo[d]);
    col[k] = rgb[k] / 255;
  }
  return { n, pos, col };
}

export function loadClinicAsset(base = '/studio') {
  if (pending) return pending;
  const load = (async () => {
    try {
      const draco = new DRACOLoader();
      draco.setDecoderPath({ js: dracoJsUrl, wasm: dracoWasmUrl });
      const loader = new GLTFLoader();
      loader.setDRACOLoader(draco);
      const [gltf, room, capsule, floorLight, concrete, padBuf, label] = await Promise.all([
        loader.loadAsync(`${base}/clinic/clinic.glb`),
        tex(`${base}/clinic/room.webp`),
        tex(`${base}/clinic/capsule.webp`),
        // (the floor's light texture is a plain picture of the slab, v up = to the back)
        tex(`${base}/clinic/floor-light.webp`, { flipY: true }),
        tex(`${base}/clinic/concrete.webp`, { repeat: true }),
        fetch(`${base}/pad-dots.bin`).then((r) => {
          if (!r.ok) throw new Error(`pad ${r.status}`);
          return r.arrayBuffer();
        }),
        tex(labelUrl, { flipY: true })
      ]);
      draco.dispose();
      gltf.scene.updateMatrixWorld(true);
      const geo = {};
      gltf.scene.traverse((o) => {
        if (!o.isMesh) return;
        const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
        o.geometry.dispose();
        geo[o.name] = g;
      });
      if (!geo.ClinicRoom || !geo.Capsule) throw new Error('clinic.glb: no room');
      return { geo, tex: { room, capsule, floorLight, concrete }, label, pad: parsePad(padBuf) };
    } catch (e) {
      if (import.meta.env.DEV) console.info('[studio] clinic not available:', e.message);
      return null;
    }
  })();
  pending = Promise.race([
    load,
    new Promise((resolve) => {
      setTimeout(() => {
        if (import.meta.env.DEV) console.info('[studio] clinic: timed out, running without it');
        resolve(null);
      }, TIMEOUT_MS);
    })
  ]);
  return pending;
}
