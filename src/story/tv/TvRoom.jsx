import React, { useEffect, useMemo } from 'react';
import { createPortal, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { isReducedMotion } from '../../lib/reducedMotion';
import { loadRawTexture } from '../../lib/rawTexture';
import { soundCue } from '../../audio/sound';
import { createTeletext } from './teletext';
import { ECHO } from '../story.config';
import { markTvWarm } from '../storyReady';
import { detectHdrFboType } from '../fboType';

// =====================================================================
// S8: THE TV ROOM. The LOST MEDIA box with its price was a picture on an old CRT.
// A third scene (own camera), drawn by the Compositor while state.tvOn:
//  1. The seam: the camera starts so close that the glass covers the whole screen, and the
//     glass shows the studio's frame (state.worldTex) by SCREEN position: pixel-identical to
//     the frame before. Then the glass bulges, the CRT comes on (fisheye, scanlines, mask,
//     rounded corners) and the camera pulls back: a dark room lit only by the TV, an old set
//     on a worn painted cabinet, dirty tiles, PRL linoleum (Poly Haven, CC0: public/tv/), a
//     rabbit-ear antenna. The room is dithered like the hero; the glass stays sharp (it marks
//     its pixels raw: alpha 0.25), so the teletext reads.
//  2. Channel 1: teletext, page P100 KONTAKT (the contact; clickable through the DOM overlay,
//     which maps the pointer through the same fisheye: state.tvGlass / state.tvK).
//  3. Channel 2: the hero (the Compositor renders the hero frame into a texture), and the
//     camera flies back into the glass: where it fills the screen it IS the hero frame, the
//     director hands the screen back to the world, and the page loops.
// On phones the camera ends with the glass across the full width (teletext's 24-col page).
// =====================================================================

const clamp01 = (v) => Math.min(Math.max(v, 0), 1);
const smooth = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// metres: the Poly Haven models at their real size
const CAB_TOP = 1.181; // painted_wooden_cabinet
const TV_H = 0.457; // Television_01 (origin at its base centre, faces +z)
// its screen, measured on the mesh (4:3): our CRT glass sits just in front of it
const GLASS = { w: 0.299, h: 0.226, x: -0.0655, y: CAB_TOP + 0.259 };
const GLASS_Z = 0.187;
const TV_W = 0.6; // the set's width (measured: x -0.30 .. 0.30, centred on x = 0)
const BULGE = 0.018;
const WALL_Z = -0.42;
const TV_EXPOSURE = 3.4;
const CAM_LAMP = 0.55;
const FOV = 30;
const TAN_H = Math.tan((FOV / 2) * (Math.PI / 180));
const FISHEYE = 0.14;

const GLSL_TV_LIGHT = /* glsl */ `
  uniform vec3 uGlowCol;
  uniform float uGlowI;
  uniform vec3 uGlowPos;
  uniform vec3 uCamLight; // a weak camcorder lamp on the camera (found footage): the set reads
  uniform float uCamI;
  vec3 tvLight(vec3 p, vec3 n) {
    vec3 d = uGlowPos - p;
    float r = length(d);
    vec3 l = d / max(r, 1e-4);
    float lam = max(dot(n, l), 0.0);
    // mostly forward, with a soft halo round the set (it lights the wall behind a little)
    float front = mix(0.18, 1.0, smoothstep(-0.25, 0.55, -l.z));
    vec3 direct = uGlowCol * uGlowI * lam * front * 0.75 / (0.08 + r * r * 1.6);
    vec3 spill = uGlowCol * uGlowI * 0.05 / (1.0 + r * r * 1.5);
    vec3 dc = uCamLight - p;
    float rc = length(dc);
    vec3 lamp = vec3(0.78, 0.86, 0.9) * uCamI * max(dot(n, dc / max(rc, 1e-4)), 0.0) / (0.25 + rc * rc * 0.35);
    return direct + spill + lamp;
  }
`;

const WORLD_VERT = /* glsl */ `
  varying vec3 vWorld;
  varying vec3 vN;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    vN = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

// the models, the wall and the floor: their own textures (colour, normal, AO/rough/metal),
// lit only by the TV (diffuse + a soft specular), graded toward the story's cold grey
const PROP_FRAG = /* glsl */ `
  ${GLSL_TV_LIGHT}
  uniform sampler2D tDiff;
  uniform sampler2D tNor;
  uniform sampler2D tArm;
  uniform float uPlanar; // 0 = mesh UVs, 1 = wall (world xy), 2 = floor (world xz)
  uniform float uTile;   // metres per texture repeat (planar)
  uniform float uTint;   // colour -> the story's grey-teal
  uniform float uBright;
  uniform vec4 uCut;   // world x0, x1, y0, y1: the TV model's own screen is cut out here...
  uniform float uCutZ; // ...in front of this z (our CRT glass takes its place)
  varying vec3 vWorld;
  varying vec3 vN;
  varying vec2 vUv;

  vec3 perturb(vec3 n, vec3 pos, vec2 uv, vec3 m) {
    vec3 dp1 = dFdx(pos);
    vec3 dp2 = dFdy(pos);
    vec2 duv1 = dFdx(uv);
    vec2 duv2 = dFdy(uv);
    vec3 dp2perp = cross(dp2, n);
    vec3 dp1perp = cross(n, dp1);
    vec3 T = dp2perp * duv1.x + dp1perp * duv2.x;
    vec3 B = dp2perp * duv1.y + dp1perp * duv2.y;
    float invmax = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-12));
    return normalize(mat3(T * invmax, B * invmax, n) * m);
  }

  void main() {
    if (uCut.y > uCut.x && vWorld.z > uCutZ && vWorld.x > uCut.x && vWorld.x < uCut.y && vWorld.y > uCut.z && vWorld.y < uCut.w) discard;
    vec2 uv = vUv;
    if (uPlanar > 1.5) uv = vec2(vWorld.x, -vWorld.z) / uTile;
    else if (uPlanar > 0.5) uv = vWorld.xy / uTile;
    vec3 albedo = texture2D(tDiff, uv).rgb;
    vec3 arm = texture2D(tArm, uv).rgb;
    vec3 n = perturb(normalize(vN), vWorld, uv, texture2D(tNor, uv).rgb * 2.0 - 1.0);
    if (!gl_FrontFacing) n = -n;
    float lum = dot(albedo, vec3(0.299, 0.587, 0.114));
    albedo = mix(albedo, vec3(lum) * vec3(0.84, 0.98, 1.04), uTint);

    vec3 light = tvLight(vWorld, n);
    vec3 l = normalize(uGlowPos - vWorld);
    vec3 v = normalize(cameraPosition - vWorld);
    vec3 h = normalize(l + v);
    float rough = clamp(arm.g, 0.08, 1.0);
    float spec = pow(max(dot(n, h), 0.0), mix(80.0, 6.0, rough)) * (1.0 - rough) * (0.2 + 0.8 * arm.b);
    vec3 col = albedo * (light * arm.r + 0.035) * uBright + light * spec * 0.6;
    // the dark eats everything a few metres from the set
    col *= smoothstep(4.5, 0.7, length(vWorld - uGlowPos));
    gl_FragColor = vec4(col, 1.0);
  }
`;

const PLASTIC_FRAG = /* glsl */ `
  ${GLSL_TV_LIGHT}
  uniform vec3 uBase;
  uniform float uRim;
  varying vec3 vWorld;
  varying vec3 vN;
  void main() {
    vec3 n = normalize(vN);
    vec3 v = normalize(cameraPosition - vWorld);
    float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
    vec3 col = uBase + tvLight(vWorld, n) * uBase * 6.0;
    col += uGlowCol * uGlowI * fres * uRim * 0.05;
    // a soft top light so the silhouette reads in the dark
    col += uBase * max(n.y, 0.0) * 0.6 + vec3(0.02, 0.03, 0.035) * fres * 0.5;
    gl_FragColor = vec4(col, 1.0);
  }
`;

const GLASS_VERT = /* glsl */ `
  uniform float uBulge;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec3 p = position;
    vec2 n = uv * 2.0 - 1.0;
    p.z += uBulge * (1.0 - n.x * n.x) * (1.0 - n.y * n.y);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const GLASS_FRAG = /* glsl */ `
  uniform sampler2D tA; // channel 0: the studio frame (the LOST MEDIA box)
  uniform sampler2D tB; // channel 1: teletext
  uniform sampler2D tC; // channel 2: the hero frame
  uniform sampler2D tCW; // narrow screens: the same hero, landscape 4:3, without the type
  uniform float uWide;   // 1: tCW is there (and shown); fades to the upright frame on the dive
  uniform float uWideK;  // how much of the upright frame (with its type) is in the middle strip
  uniform vec2 uRes;
  uniform float uAspect; // the viewport's (C is rendered at it)
  uniform float uAspectA; // channel A's own (phones: widened towards 4:3 off the seam)
  uniform float uChan;   // 0..2, fractional while switching
  uniform float uMap;    // 0 = screen space (the seams), 1 = the glass's own picture
  uniform float uFill;   // tall phones: 0 = the whole frame as an upright strip, 1 = it covers the glass
  uniform float uCrt;    // CRT look 0..1 (0 at the seams)
  uniform float uK;      // fisheye
  uniform float uLines;  // scanlines over the glass height
  uniform float uTime;
  uniform float uDegauss; // 0 = idle, 0..1 = physical CRT degauss coil wave
  uniform vec4 uMagnet;   // xy = cursor glass UV (0..1), z = active strength, w = brush speed
  varying vec2 vUv;

  float h21(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  vec2 barrel(vec2 uv, float k) {
    vec2 p = uv * 2.0 - 1.0;
    p *= 1.0 + k * (p.yx * p.yx);
    return p * 0.5 + 0.5;
  }
  // a viewport-shaped picture laid into the 4:3 glass: wide screens "cover" it (the sides go).
  // Tall phones: at the seams the whole frame as an upright strip (it matches the screen 1:1);
  // pulled back it grows towards covering the glass (uFill), so the set never shows a thin
  // strip between black bars
  const float GA = 4.0 / 3.0;
  vec2 mapScaled(vec2 g, float sc, float a) {
    return vec2(0.5 + (g.x - 0.5) * GA / (a * sc), 0.5 + (g.y - 0.5) / sc);
  }
  vec2 coverMap(vec2 g, float a) {
    float sc = pow(max(GA / a, 1.0), uFill);
    return mapScaled(g, sc, a);
  }
  // what is left round it: the same picture covering the glass, soft and dark (like a vertical
  // video on a TV), never black
  vec3 sideFill(sampler2D t, vec2 g, float asp) {
    vec2 c = mapScaled(g, max(GA / asp, 1.0), asp);
    vec3 a = vec3(0.0);
    for (int i = 0; i < 6; i++) {
      float an = float(i) * 1.0472;
      a += texture2D(t, clamp(c + vec2(cos(an), sin(an)) * 0.035, 0.0, 1.0)).rgb;
    }
    return a / 6.0 * 0.42;
  }

  void main() {
    vec2 scr = gl_FragCoord.xy / uRes;
    vec2 g = barrel(vUv, uK * uCrt);

    // Physical CRT Degauss coil wave + local magnetic cursor attraction on the glass
    float degEnv = uDegauss > 0.001 ? sin(3.14159 * uDegauss) * exp(-uDegauss * 2.4) * uCrt : 0.0;
    float degRing = 0.0;
    vec2 degChroma = vec2(0.0);
    if (degEnv > 0.001) {
      vec2 dq = g - 0.5;
      float dr = length(dq);
      float front = uDegauss * 1.15;
      degRing = exp(-pow((dr - front) / 0.14, 2.0)) * degEnv;
      float osc = sin(uDegauss * 34.0 - dr * 16.0);
      // Damped horizontal + radial coil wobble
      g += normalize(dq + vec2(1e-4)) * osc * 0.018 * degEnv;
      g.x += sin(g.y * 18.0 + uDegauss * 42.0) * 0.012 * degEnv;
      degChroma = normalize(dq + vec2(1e-4)) * (0.018 * degEnv + 0.022 * degRing);
    }

    // Magnetic cursor spot on the CRT glass (subtle phosphor attraction + degauss halo)
    float magHalo = 0.0;
    vec2 magChroma = vec2(0.0);
    if (uMagnet.z > 0.005 && uCrt > 0.15) {
      vec2 md = (g - uMagnet.xy) * vec2(4.0 / 3.0, 1.0);
      float mDist = length(md);
      float mField = exp(-(mDist * mDist) / 0.022) * uMagnet.z * uCrt;
      float mSpeed = clamp(uMagnet.w, 0.0, 1.5);
      // Tiny pincushion pull towards the magnet (keeps teletext razor-sharp & readable)
      vec2 mDir = md / max(mDist, 1e-4);
      g -= mDir * vec2(0.75, 1.0) * (0.0045 + 0.004 * mSpeed) * mField * smoothstep(0.0, 0.06, mDist);
      magChroma = mDir * vec2(0.75, 1.0) * (0.0038 + 0.0045 * mSpeed) * mField;
      magHalo = exp(-pow((mDist - 0.085) / 0.055, 2.0)) * uMagnet.z * uCrt * (0.55 + 0.45 * mSpeed);
    }

    // channel switching: static, a rolling picture, a flash
    float t1 = clamp(uChan, 0.0, 1.0);
    float t2 = clamp(uChan - 1.0, 0.0, 1.0);
    float nz = max(pow(sin(3.14159 * t1), 0.6), pow(sin(3.14159 * t2), 0.6));
    vec2 gr = g;
    gr.y = fract(gr.y + nz * nz * 0.45 * sin(uTime * 5.3));
    gr.x += nz * 0.03 * sin(gr.y * 40.0 + uTime * 30.0);

    float aCh = uChan < 0.5 ? uAspectA : uAspect;
    vec2 cm = coverMap(gr, aCh);
    vec2 uvAC = mix(scr, cm, uMap);
    // (outside the picture: the soft fill, coming in with the glass mapping)
    float px = fwidth(cm.x) + 1e-4;
    float inX = smoothstep(-px, px, cm.x) * smoothstep(-px, px, 1.0 - cm.x);
    float inside = mix(1.0, inX, uMap);
    vec2 crtCh = degChroma + magChroma;
    vec3 col;
    if (uChan < 0.5) col = mix(sideFill(tA, gr, aCh), texture2D(tA, clamp(uvAC, 0.0, 1.0)).rgb, inside);
    else if (uChan < 1.5) {
      if (length(crtCh) > 0.0004) {
        col = vec3(
          texture2D(tB, clamp(gr + crtCh, 0.0, 1.0)).r,
          texture2D(tB, clamp(gr, 0.0, 1.0)).g,
          texture2D(tB, clamp(gr - crtCh, 0.0, 1.0)).b
        );
      } else {
        col = texture2D(tB, gr).rgb;
      }
    } else if (uWide > 0.5) {
      // narrow screens: the whole film fills the glass (4:3, no type); while diving in, the
      // middle strip turns into the real upright hero frame (same scale, so only the type
      // comes in), and the glass mapping hands it to the screen as before
      vec3 wide = texture2D(tCW, clamp(mix(scr, gr, uMap), 0.0, 1.0)).rgb;
      vec3 tall = texture2D(tC, clamp(uvAC, 0.0, 1.0)).rgb;
      col = mix(wide, tall, inside * uWideK);
      col = mix(tall, col, uMap);
    } else col = mix(sideFill(tC, gr, aCh), texture2D(tC, clamp(uvAC, 0.0, 1.0)).rgb, inside);

    float st = h21(floor(gl_FragCoord.xy / 2.0) + floor(uTime * 50.0) * 17.0);
    float band = smoothstep(0.9, 1.0, sin(gr.y * 9.0 + uTime * 11.0));
    col = mix(col, vec3(st) * (0.7 + 0.4 * band), clamp(nz * 1.1, 0.0, 0.95));

    // the CRT
    float lineP = 0.5 + 0.5 * sin(g.y * 3.14159 * 2.0 * uLines);
    col *= mix(1.0, 0.72 + 0.28 * lineP, uCrt);
    float m = mod(floor(gl_FragCoord.x), 3.0);
    vec3 mask = vec3(m < 0.5 ? 1.0 : 0.8, (m > 0.5 && m < 1.5) ? 1.0 : 0.8, m > 1.5 ? 1.0 : 0.8);
    col *= mix(vec3(1.0), mask, 0.55 * uCrt);
    vec2 q = g * 2.0 - 1.0;
    vec2 dd = abs(q) - vec2(0.86);
    float sdf = length(max(dd, 0.0)) + min(max(dd.x, dd.y), 0.0) - 0.14;
    float shape = 1.0 - smoothstep(-0.03, 0.0, sdf);
    float vig = 1.0 - smoothstep(0.45, 1.45, length(q * vec2(0.85, 1.0)));
    col *= mix(1.0, shape * mix(0.55, 1.0, vig), uCrt);
    col *= 1.0 + 0.1 * uCrt;
    // the curved glass catches the room + subtle phosphor degauss/magnet bloom
    vec2 vq = vUv * 2.0 - 1.0;
    float refl = smoothstep(1.1, 0.0, length(vq - vec2(-0.5, 0.6))) * 0.06;
    float rim = smoothstep(0.75, 1.0, max(abs(vq.x), abs(vq.y))) * 0.03;
    col += vec3(0.7, 0.82, 0.88) * (refl + rim) * uCrt;
    col += vec3(0.32, 0.78, 0.92) * magHalo * 0.14;
    col += vec3(0.55, 0.35, 0.95) * degRing * 0.28;
    gl_FragColor = vec4(col, 0.25); // (alpha < 0.5: the composite shows these pixels raw)
  }
`;

const GLOW_A = new THREE.Color(0.35, 0.55, 0.62);
const GLOW_B = new THREE.Color(0.32, 0.45, 0.95);
const GLOW_C = new THREE.Color(0.32, 0.5, 0.56);
const _look = new THREE.Vector3();
const _corner = new THREE.Vector3();

export default function TvRoom({ state }) {
  const { gl, size } = useThree();
  const tv = useMemo(() => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(FOV, 1, 0.01, 30);
    return { scene, camera };
  }, []);
  const ttx = useMemo(() => createTeletext(), []);
  const ttxTex = useMemo(() => {
    const t = new THREE.CanvasTexture(ttx.canvas);
    t.colorSpace = THREE.NoColorSpace;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    return t;
  }, [ttx]);

  const mats = useMemo(() => {
    const light = {
      uGlowCol: { value: new THREE.Color(0.35, 0.55, 0.62) },
      uGlowI: { value: 1 },
      uGlowPos: { value: new THREE.Vector3(GLASS.x, GLASS.y, GLASS_Z + 0.05) },
      uCamLight: { value: new THREE.Vector3() },
      uCamI: { value: 0 }
    };
    const mk = (frag, extra = {}) =>
      new THREE.ShaderMaterial({ vertexShader: WORLD_VERT, fragmentShader: frag, uniforms: { ...light, ...extra } });
    const prop = (planar, tile, tint, bright) =>
      mk(PROP_FRAG, {
        tDiff: { value: null },
        tNor: { value: null },
        tArm: { value: null },
        uPlanar: { value: planar },
        uTile: { value: tile },
        uTint: { value: tint },
        uBright: { value: bright },
        uCut: { value: new THREE.Vector4(0, 0, 0, 0) },
        uCutZ: { value: 0 }
      });
    return {
      light,
      prop,
      wall: prop(1, 2.26, 0.75, 2.6), // dirty_tiles: 2.26 m per repeat (dark red: lifted)
      floor: prop(2, 1.99, 0.7, 1.0), // old_linoleum_flooring_01: 1.99 m
      metal: mk(PLASTIC_FRAG, { uBase: { value: new THREE.Color(0.09, 0.1, 0.11) }, uRim: { value: 3 } }),
      knob: mk(PLASTIC_FRAG, { uBase: { value: new THREE.Color(0.04, 0.04, 0.042) }, uRim: { value: 1.5 } }),
      glass: new THREE.ShaderMaterial({
        vertexShader: GLASS_VERT,
        fragmentShader: GLASS_FRAG,
        uniforms: {
          tA: { value: null },
          tB: { value: ttxTex },
          tC: { value: null },
          uRes: { value: new THREE.Vector2(1, 1) },
          uAspect: { value: 1 },
          uAspectA: { value: 1 },
          tCW: { value: null },
          uWide: { value: 0 },
          uWideK: { value: 1 },
          uChan: { value: 0 },
          uMap: { value: 0 },
          uFill: { value: 0 },
          uCrt: { value: 0 },
          uK: { value: FISHEYE },
          uLines: { value: 160 },
          uTime: { value: 0 },
          uBulge: { value: 0 },
          uDegauss: { value: 0 },
          uMagnet: { value: new THREE.Vector4(0.5, 0.5, 0, 0) }
        }
      })
    };
  }, [ttxTex]);

  const geos = useMemo(() => ({ glass: new THREE.PlaneGeometry(GLASS.w, GLASS.h, 40, 30) }), []);

  // the Poly Haven set (CC0, public/tv/): loaded in the background, the page never waits for
  // it (the room is at the very end of the story); every mesh gets the TV-lit prop shader
  const [props, setProps] = React.useState(null);
  useEffect(() => {
    let alive = true;
    const raw = (t, repeat) => {
      if (!t) return t;
      t.colorSpace = THREE.NoColorSpace;
      t.anisotropy = 8;
      if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.needsUpdate = true;
      return t;
    };
    // (decoded off the main thread: lib/rawTexture; flipped like the old TextureLoader default)
    const tex = (f) => loadRawTexture(`/tv/textures/${f}`).then((t) => raw(t, true));
    const gltf = new GLTFLoader();
    const model = (f, tint, bright, cut) =>
      gltf.loadAsync(f).then((g) => {
        g.scene.traverse((o) => {
          if (!o.isMesh) return;
          const src = o.material;
          const m = mats.prop(0, 1, tint, bright);
          m.uniforms.tDiff.value = raw(src.map);
          m.uniforms.tNor.value = raw(src.normalMap);
          m.uniforms.tArm.value = raw(src.roughnessMap || src.metalnessMap);
          if (cut) {
            m.uniforms.uCut.value.set(GLASS.x - GLASS.w / 2, GLASS.x + GLASS.w / 2, GLASS.y - GLASS.h / 2, GLASS.y + GLASS.h / 2);
            m.uniforms.uCutZ.value = 0.12;
          }
          o.material = m;
          src.dispose();
        });
        return g.scene;
      });
    const loadedTextures = [];
    const loadedScenes = [];
    Promise.all([
      model('/tv/models/Television_01/Television_01_1k.gltf', 0.55, 1.25, true),
      model('/tv/models/painted_wooden_cabinet/painted_wooden_cabinet_1k.gltf', 0.6, 1.1),
      tex('dirty_tiles_diff_1k.webp'),
      tex('dirty_tiles_nor_gl_1k.webp'),
      tex('dirty_tiles_arm_1k.webp'),
      tex('old_linoleum_flooring_01_diff_1k.webp'),
      tex('old_linoleum_flooring_01_nor_gl_1k.webp'),
      tex('old_linoleum_flooring_01_arm_1k.webp')
    ])
      .then(([tvScene, cabScene, wd, wn, wa, fd, fn, fa]) => {
        const allTex = [wd, wn, wa, fd, fn, fa].filter(Boolean);
        if (!alive) {
          allTex.forEach((t) => t.dispose());
          [tvScene, cabScene].forEach((sc) =>
            sc?.traverse((o) => {
              if (!o.isMesh) return;
              o.geometry?.dispose();
              o.material?.dispose();
            })
          );
          return;
        }
        loadedTextures.push(...allTex);
        loadedScenes.push(tvScene, cabScene);
        mats.wall.uniforms.tDiff.value = wd;
        mats.wall.uniforms.tNor.value = wn;
        mats.wall.uniforms.tArm.value = wa;
        mats.floor.uniforms.tDiff.value = fd;
        mats.floor.uniforms.tNor.value = fn;
        mats.floor.uniforms.tArm.value = fa;
        setProps({ tv: tvScene, cabinet: cabScene });
      })
      .catch(() => {
        markTvWarm();
      });
    return () => {
      alive = false;
      loadedTextures.forEach((t) => t.dispose());
      loadedScenes.forEach((sc) =>
        sc?.traverse((o) => {
          if (!o.isMesh) return;
          o.geometry?.dispose();
          if (o.material?.uniforms) {
            o.material.uniforms.tDiff?.value?.dispose?.();
            o.material.uniforms.tNor?.value?.dispose?.();
            o.material.uniforms.tArm?.value?.dispose?.();
          }
          o.material?.dispose();
        })
      );
    };
  }, [mats]);

  // as soon as the room is complete: compile its shaders, then draw it once off screen, the
  // hidden parts too, so its model and textures are on the GPU before it first shows (a
  // compile alone leaves the uploads to that first frame: a hitch as S8 comes in)
  useEffect(() => {
    if (!props) return undefined;
    let live = true;
    const fboType = detectHdrFboType(gl);
    const draw = () => {
      if (!live) return;
      const rt = new THREE.WebGLRenderTarget(64, 64, { type: fboType });
      const shown = [];
      tv.scene.traverse((o) => {
        if (!o.visible) {
          o.visible = true;
          shown.push(o);
        }
      });
      const prev = gl.getRenderTarget();
      gl.setRenderTarget(rt);
      gl.render(tv.scene, tv.camera);
      gl.setRenderTarget(prev);
      shown.forEach((o) => (o.visible = false));
      rt.dispose();
      markTvWarm();
    };
    requestAnimationFrame(() => {
      // (the hidden parts too: else the off-screen draw below compiles them on this thread)
      const shown = [];
      tv.scene.traverse((o) => {
        if (!o.visible) {
          o.visible = true;
          shown.push(o);
        }
      });
      const prev = gl.getRenderTarget();
      const rt = new THREE.WebGLRenderTarget(1, 1, { type: fboType });
      gl.setRenderTarget(rt);
      const c = gl.compileAsync?.(tv.scene, tv.camera);
      gl.setRenderTarget(prev);
      rt.dispose();
      shown.forEach((o) => (o.visible = false));
      (c ? c.catch(() => {}) : Promise.resolve()).then(() => requestAnimationFrame(draw));
    });
    return () => {
      live = false;
    };
  }, [props, gl, tv]);

  // hand the scene + camera to the Compositor; the teletext's hit test to the DOM overlay
  useEffect(() => {
    const s = state.current;
    s.tv = tv;
    s.ttxHit = ttx.hitTest;
    if (!s.ttx) s.ttx = { hover: null, copied: null };
    return () => {
      if (s.tv === tv) s.tv = null;
    };
  }, [state, tv, ttx]);

  // teletext is drawn in VT323: redraw once the font is in
  const redraw = useMemo(() => ({ key: '', fontReady: false }), []);
  const fxRef = useMemo(
    () => ({
      degaussStart: -10,
      enteredChan1: false,
      lastLang: null,
      lastDegaussAt: 0,
      magU: 0.5,
      magV: 0.5,
      magStr: 0
    }),
    []
  );
  useEffect(() => {
    document.fonts?.load('40px "VT323"').then(() => {
      redraw.fontReady = true;
      redraw.key = '';
    });
  }, [redraw]);

  useEffect(
    () => () => {
      Object.values(mats).forEach((m) => m.dispose?.());
      Object.values(geos).forEach((g) => g.dispose());
      ttxTex.dispose();
    },
    [mats, geos, ttxTex]
  );

  const buf = useMemo(() => new THREE.Vector2(), []);
  const rayScratch = useMemo(() => ({ ro: new THREE.Vector3(), rd: new THREE.Vector3(), ndc: new THREE.Vector3() }), []);

  // the layout grid's safe area (between the header zone and the fan banner), measured with a
  // probe that uses the same CSS vars: the camera frames the TV inside it, not under the header
  const zone = useMemo(() => ({ top: 0, bottom: 0, side: 0 }), []);
  useEffect(() => {
    const probe = document.createElement('div');
    probe.setAttribute('aria-hidden', 'true');
    probe.style.cssText =
      'position:fixed;left:var(--grid-margin);width:1px;top:var(--safe-top);bottom:var(--safe-bottom);visibility:hidden;pointer-events:none;z-index:-1;';
    document.body.appendChild(probe);
    const measure = () => {
      const r = probe.getBoundingClientRect();
      const vh = window.visualViewport?.height ?? window.innerHeight;
      zone.top = r.top;
      zone.bottom = Math.max(0, vh - r.bottom);
      zone.side = r.left;
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(probe);
    const header = document.querySelector('.header-container');
    if (header) ro.observe(header);
    window.addEventListener('resize', measure);
    window.visualViewport?.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
      window.visualViewport?.removeEventListener('resize', measure);
      probe.remove();
    };
  }, [zone]);

  useFrame((frame, dt) => {
    const s = state.current;
    if (!s.tvOn) {
      fxRef.enteredChan1 = false;
      return;
    }
    const time = frame.clock.elapsedTime;
    const cam = tv.camera;
    const aspect = size.width / Math.max(size.height, 1);
    const pull = s.tvPull ?? 0;
    const dive = s.tvDive ?? 0;
    const chan = s.tvChan ?? 0;
    const p = s.pointer;

    // --- camera: from the glass (the seam) out to the room, and back in for the hero ---
    const d0 = 0.9 * Math.min(GLASS.h / 2 / TAN_H, GLASS.w / 2 / (TAN_H * aspect));
    const dWide = 1.55;
    // phones: the glass across the grid's full width (margin to margin), never overflowing vertically
    const W = Math.max(size.width, 1);
    const H = Math.max(size.height, 1);
    const safeH = Math.max(H - zone.top - zone.bottom, H * 0.4);
    const wideK = smooth(0.8, 1.15, aspect);
    // reading teletext: keep the full TV chassis (TV_H ~= 2x GLASS.h) inside safeH on every screen,
    // including short landscape phones (e.g. 844x390) while keeping teletext big and legible
    const read = s.tvRead ?? 0;
    // (on tall desktop OR short landscape phones like 844x390, zoom in enough for crisp teletext)
    const shortLandscape = H < 520 && aspect > 1.2;
    const readK = shortLandscape ? 0.64 : 0.46 + 0.16 * smooth(540, 780, H) * wideK;
    const dRead = GLASS.h / (((readK * safeH) / H) * 2 * TAN_H);
    const gridShare = Math.max((W - 2 * zone.side) / W, 0.8);
    const dNarrowW = GLASS.w / gridShare / (2 * TAN_H * aspect);
    // phones: out in the room the WHOLE set across the grid's width (never its sides cut off by
    // the screen); for the teletext it leans in until the glass spans the width
    const dNarrowTv = Math.max(TV_W / gridShare / (2 * TAN_H * aspect), dRead);
    const dNarrow = THREE.MathUtils.lerp(dNarrowTv, Math.max(dNarrowW, dRead), read);
    const d1 = THREE.MathUtils.lerp(dNarrow, THREE.MathUtils.lerp(Math.max(dWide, dRead), dRead, read), wideK);
    const out = smooth(0, 1, pull) * (1 - smooth(0, 1, dive));
    const d = d0 * Math.pow(d1 / d0, out);
    // the hold framing: the TV and its cabinet (wide) / the glass centred (narrow)
    // (narrow: the set centred while we see all of it, the glass centred for reading)
    const holdX = THREE.MathUtils.lerp(0.0, GLASS.x, read);
    const holdY = THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(CAB_TOP + TV_H * 0.5, GLASS.y, read),
      THREE.MathUtils.lerp(CAB_TOP + 0.17, GLASS.y + 0.01, read),
      wideK
    );
    // (the cursor sways the camera a little; hardly at all while reading, or the lines would
    // slide out from under the pointer)
    const hold = smooth(0.6, 1, pull) * (1 - smooth(0, 0.4, dive)) * (1 - 0.85 * (s.tvRead ?? 0));
    // centre the framing in the safe area rather than the screen (the header zone is taller
    // than the banner): lift the camera by that many pixels at this distance. Not at the seams
    // (out = 0), where the glass must fill the whole screen.
    const shiftPx = (zone.top - zone.bottom) / 2;
    const lift = ((shiftPx * 2 * d * TAN_H) / H) * out;
    _look.set(
      THREE.MathUtils.lerp(GLASS.x, holdX, out) + p.sx * 0.03 * hold,
      THREE.MathUtils.lerp(GLASS.y, holdY, out) + p.sy * 0.02 * hold + lift,
      GLASS_Z
    );
    // out in the room the camera does not just dolly straight back: it drifts a little round
    // to the side and up, so the cabinet and the room turn against the set (parallax) and the
    // move reads as one arc. Straight on at the seams (the glass must fill the screen 1:1) and
    // while reading (the page square to the eye).
    const swing = out * (1 - read);
    const yaw = 0.15 * swing;
    cam.position.set(_look.x + Math.sin(yaw) * d, _look.y + 0.05 * swing * d, GLASS_Z + Math.cos(yaw) * d);
    cam.up.set(0, 1, 0);
    cam.lookAt(_look);
    cam.fov = FOV;
    cam.aspect = aspect;
    cam.near = Math.max(0.004, d * 0.2);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();

    // the camcorder lamp rides on the camera, a little up and left; it comes up as we pull back
    mats.light.uCamLight.value.set(cam.position.x - 0.25, cam.position.y + 0.3, cam.position.z);
    mats.light.uCamI.value = CAM_LAMP * smooth(0.3, 0.9, pull) * (1 - smooth(0.0, 0.6, dive));

    // --- the glass ---
    gl.getDrawingBufferSize(buf);
    const u = mats.glass.uniforms;
    const crt = Math.min(smooth(0.02, 0.45, pull), 1 - smooth(0.55, 0.985, dive));
    u.uCrt.value = crt;
    u.uMap.value = Math.min(smooth(0.02, 0.5, pull), 1 - smooth(0.5, 0.99, dive));
    // tall phones: the picture grows to fill most of the glass while we are out in the room, and
    // is back to the exact strip before the glass mapping hands over to the screen
    u.uFill.value = 0.85 * smooth(0.1, 0.65, pull) * (1 - smooth(0.05, 0.48, dive));
    u.uBulge.value = BULGE * Math.min(smooth(0.0, 0.4, pull), 1 - smooth(0.5, 0.99, dive));
    u.uChan.value = chan;
    u.uTime.value = time;
    u.uRes.value.copy(buf);
    u.uAspect.value = aspect;
    u.uAspectA.value = s.tvAspectA ?? aspect;
    u.tA.value = s.worldTex ?? null;
    u.tC.value = s.heroTex ?? null;
    const wide = !!s.heroWideTex;
    u.tCW.value = s.heroWideTex ?? null;
    u.uWide.value = wide ? 1 : 0;
    u.uWideK.value = smooth(0.15, 0.6, dive);
    // (narrow screens: the box's channel is landscape already and the hero's is the whole film:
    // nothing is blown up to cover the glass any more)
    if (wide || (s.tvAspectA ?? aspect) >= 4 / 3 - 0.01) u.uFill.value = 0;

    // where the glass is on screen (CSS px), for the teletext's clicks; scanlines to suit
    const pts = [];
    for (const [cx, cy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      _corner.set(GLASS.x + (cx * GLASS.w) / 2, GLASS.y + (cy * GLASS.h) / 2, GLASS_Z).project(cam);
      pts.push((_corner.x * 0.5 + 0.5) * size.width, (0.5 - _corner.y * 0.5) * size.height);
    }
    s.tvGlass = pts;
    s.tvK = FISHEYE * crt;
    const curBulge = u.uBulge.value;
    const viewW = Math.max(size.width, 1);
    const viewH = Math.max(size.height, 1);
    // Exact analytical intersection with the bulged CRT glass z(u,v) = GLASS_Z + uBulge*(1-nx^2)*(1-ny^2)
    s.tvGlassUv = (cssX, cssY) => {
      const { ro, rd, ndc } = rayScratch;
      ro.copy(cam.position);
      ndc.set((cssX / viewW) * 2 - 1, 1 - (cssY / viewH) * 2, 0.5).unproject(cam);
      rd.copy(ndc).sub(ro).normalize();
      if (Math.abs(rd.z) < 1e-6) return [-1, -1];
      let zEst = GLASS_Z + curBulge * 0.5;
      let uHit = -1;
      let vHit = -1;
      for (let it = 0; it < 5; it++) {
        const t = (zEst - ro.z) / rd.z;
        const wx = ro.x + rd.x * t;
        const wy = ro.y + rd.y * t;
        uHit = (wx - GLASS.x) / GLASS.w + 0.5;
        vHit = (wy - GLASS.y) / GLASS.h + 0.5;
        const nx = Math.min(Math.max(uHit * 2 - 1, -1), 1);
        const ny = Math.min(Math.max(vHit * 2 - 1, -1), 1);
        zEst = GLASS_Z + curBulge * (1 - nx * nx) * (1 - ny * ny);
      }
      return [uHit, vHit];
    };
    const glassPxH = Math.abs(pts[5] - pts[1]) * (buf.y / Math.max(size.height, 1));
    u.uLines.value = THREE.MathUtils.clamp(glassPxH / 3.2, 70, 200);

    // --- Physical CRT Degauss wave (on S8 entry, PL<->ENG switch, or Teletext page jump) ---
    const reduce = isReducedMotion();
    const curLang = s.lang || 'pl';
    const nowMs = performance.now();
    const triggerDegauss = () => {
      if (reduce) return;
      fxRef.degaussStart = time;
      soundCue('degauss');
    };
    if (chan > 0.72 && chan < 1.25) {
      if (!fxRef.enteredChan1) {
        fxRef.enteredChan1 = true;
        fxRef.lastLang = curLang;
        triggerDegauss();
      } else if (fxRef.lastLang && fxRef.lastLang !== curLang) {
        fxRef.lastLang = curLang;
        triggerDegauss();
      }
    }
    const extDeg = s.ttx?.degaussAt ?? 0;
    if (extDeg && extDeg !== fxRef.lastDegaussAt) {
      fxRef.lastDegaussAt = extDeg;
      triggerDegauss();
    }
    const degEl = time - fxRef.degaussStart;
    u.uDegauss.value = !reduce && degEl >= 0 && degEl < 0.44 ? degEl / 0.44 : 0;

    // --- Magnetic CRT Cursor spot (using exact bulged glass intersection + global momentum brush) ---
    const b = s.brush;
    const dStep = Math.min(dt ?? 1 / 60, 0.05);
    let wantMag = 0;
    if (!reduce && !s.touch && crt > 0.2 && b && s.tvGlassUv) {
      const [gu, gv] = s.tvGlassUv(b.x * viewW, (1 - b.y) * viewH);
      if (gu >= -0.05 && gu <= 1.05 && gv >= -0.05 && gv <= 1.05) {
        const mk = 1 - Math.exp(-dStep * 14);
        fxRef.magU += (gu - fxRef.magU) * mk;
        fxRef.magV += (gv - fxRef.magV) * mk;
        wantMag = 1;
      }
    }
    fxRef.magStr += (wantMag - fxRef.magStr) * (1 - Math.exp(-dStep * 8));
    u.uMagnet.value.set(fxRef.magU, fxRef.magV, fxRef.magStr, b?.speed ?? 0);

    // --- the TV's light in the room (the picture's colour, subtle flicker & audio-reactive cathode glow) ---
    const L = mats.light;
    if (chan < 1) L.uGlowCol.value.copy(GLOW_A).lerp(GLOW_B, smooth(0.45, 0.55, chan));
    else L.uGlowCol.value.copy(GLOW_B).lerp(GLOW_C, smooth(1.45, 1.55, chan));
    const nz = Math.max(Math.sin(Math.PI * clamp01(chan)), Math.sin(Math.PI * clamp01(chan - 1)));
    const audioGlow = reduce ? 0 : (s.audioLvl ?? 0) * 0.22;
    const flicker = reduce ? 0 : Math.sin(time * 13.1) * 0.03 + Math.sin(time * 3.7) * 0.02 + nz * 0.5 + audioGlow;
    // (exposure: the room is dithered like the hero, so it has to sit in the dither's mid-tones)
    L.uGlowI.value = TV_EXPOSURE * (1 + flicker) * (0.4 + 0.6 * smooth(0.05, 0.5, pull));

    // --- teletext: redraw when something on the page changes ---
    if (chan > 0.3 && chan < 1.7) {
      // Switch to large 24x18 teletext grid on narrow portrait AND short mobile landscape (e.g. 844x390)
      const narrow = aspect < 0.9 || size.height < 520;
      const lang = curLang;
      const clock = new Intl.DateTimeFormat(lang === 'pl' ? 'pl-PL' : 'en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date());
      // (the page comes in like real teletext once the set has switched to it: scrubbed, or animated on P100/P200/P300 switch)
      const scrollBuild = Math.min(Math.max(((s.vh ?? 0) - (ECHO.chan1[1] - 6)) / 18, 0), 1);
      const pageId = s.ttx?.page || 100;
      const pageAge = s.ttx?.pageAt ? (nowMs - s.ttx.pageAt) / 360 : 1;
      const pageBuild = reduce ? 1 : Math.min(Math.max(pageAge, 0), 1);
      const build = Math.min(scrollBuild, pageBuild);
      const key = `${lang}|${narrow}|${clock}|${pageId}|${s.ttx?.hover}|${s.ttx?.copied}|${redraw.fontReady}|${build.toFixed(3)}`;
      if (key !== redraw.key) {
        redraw.key = key;
        ttx.draw({ narrow, clock, hover: s.ttx?.hover, copied: s.ttx?.copied, build, lang, pageId });
        ttxTex.needsUpdate = true;
      }
    }
  });

  return createPortal(
    <>
      {/* the room: PRL linoleum and the dirty tiled wall, lit only by the TV */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} material={mats.floor}>
        <planeGeometry args={[10, 10]} />
      </mesh>
      <mesh position={[0, 2.5, WALL_Z]} material={mats.wall}>
        <planeGeometry args={[10, 5]} />
      </mesh>

      {/* the worn cabinet and the old set on it */}
      {props && <primitive object={props.cabinet} />}
      {props && <primitive object={props.tv} position={[0, CAB_TOP, 0]} />}
      <mesh position={[GLASS.x, GLASS.y, GLASS_Z]} geometry={geos.glass} material={mats.glass} />

      {/* rabbit ears */}
      <mesh position={[0, CAB_TOP + TV_H + 0.015, -0.08]} material={mats.knob}>
        <sphereGeometry args={[0.03, 24, 12]} />
      </mesh>
      {[-1, 1].map((sd) => (
        <mesh key={sd} position={[sd * 0.1, CAB_TOP + TV_H + 0.21, -0.08]} rotation={[0, 0, -sd * 0.5]} material={mats.metal}>
          <cylinderGeometry args={[0.003, 0.005, 0.45, 8]} />
        </mesh>
      ))}
    </>,
    tv.scene
  );
}
