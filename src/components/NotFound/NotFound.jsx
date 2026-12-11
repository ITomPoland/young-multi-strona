import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { tvBarrel } from '../../story/tv/teletext';
import { createTeletext404, TTX404_ACTIONS } from './teletext404';
import { hasWebGL } from '../../story/webgl';
import { useLanguage } from '../../i18n/LanguageContext';
import { isReducedMotion } from '../../lib/reducedMotion';
import { soundCue } from '../../audio/sound';
import './NotFound.css';

// =====================================================================
// 404 PAGE: THE SAME PRL CRT TV ROOM AS S8 KONTAKT, TUNED TO P404 (NO SIGNAL).
// Reuses the compressed WebP TV textures & glTF props from public/tv/ so the
// 404 belongs 100% to the Lost Media universe.
// =====================================================================

const CAB_TOP = 1.181;
const TV_H = 0.457;
const GLASS = { w: 0.299, h: 0.226, x: -0.0655, y: CAB_TOP + 0.259 };
const GLASS_Z = 0.187;
const TV_W = 0.6;
const BULGE = 0.018;
const WALL_Z = -0.42;
const TV_EXPOSURE = 3.6;
const CAM_LAMP = 0.52;
const FOV = 30;
const TAN_H = Math.tan((FOV / 2) * (Math.PI / 180));
const FISHEYE = 0.14;

const GLSL_TV_LIGHT = /* glsl */ `
  uniform vec3 uGlowCol;
  uniform float uGlowI;
  uniform vec3 uGlowPos;
  uniform vec3 uCamLight;
  uniform float uCamI;
  vec3 tvLight(vec3 p, vec3 n) {
    vec3 d = uGlowPos - p;
    float r = length(d);
    vec3 l = d / max(r, 1e-4);
    float lam = max(dot(n, l), 0.0);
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

const PROP_FRAG = /* glsl */ `
  ${GLSL_TV_LIGHT}
  uniform sampler2D tDiff;
  uniform sampler2D tNor;
  uniform sampler2D tArm;
  uniform float uPlanar;
  uniform float uTile;
  uniform float uTint;
  uniform float uBright;
  uniform vec4 uCut;
  uniform float uCutZ;
  varying vec3 vWorld;
  varying vec3 vN;
  varying vec2 vUv;

  float bayer4(vec2 p) {
    vec2 c = mod(floor(p), 4.0);
    int i = int(c.y) * 4 + int(c.x);
    if (i == 0) return 0.0/16.0; if (i == 1) return 8.0/16.0; if (i == 2) return 2.0/16.0; if (i == 3) return 10.0/16.0;
    if (i == 4) return 12.0/16.0; if (i == 5) return 4.0/16.0; if (i == 6) return 14.0/16.0; if (i == 7) return 6.0/16.0;
    if (i == 8) return 3.0/16.0; if (i == 9) return 11.0/16.0; if (i == 10) return 1.0/16.0; if (i == 11) return 9.0/16.0;
    if (i == 12) return 15.0/16.0; if (i == 13) return 7.0/16.0; if (i == 14) return 13.0/16.0; return 5.0/16.0;
  }

  void main() {
    if (uCutZ > 0.0 && vWorld.z > uCutZ && vWorld.x > uCut.x && vWorld.x < uCut.y && vWorld.y > uCut.z && vWorld.y < uCut.w) discard;
    vec2 uv = uPlanar > 1.5 ? vWorld.xz / uTile : uPlanar > 0.5 ? vWorld.xy / uTile : vUv;
    vec3 diff = texture2D(tDiff, uv).rgb;
    vec3 arm = texture2D(tArm, uv).rgb;
    vec3 nm = texture2D(tNor, uv).rgb * 2.0 - 1.0;
    vec3 n = normalize(vN);
    vec3 T = normalize(uPlanar > 0.5 ? vec3(1.0, 0.0, 0.0) : abs(n.y) < 0.99 ? cross(vec3(0.0, 1.0, 0.0), n) : vec3(1.0, 0.0, 0.0));
    vec3 B = cross(n, T);
    vec3 N = normalize(n + (T * nm.x + B * nm.y) * 0.55);
    float luma = dot(diff, vec3(0.299, 0.587, 0.114));
    vec3 cold = mix(diff, vec3(luma * 0.80, luma * 0.96, luma * 1.06), min(1.0, uTint + 0.25));
    vec3 lit = cold * uBright * (0.015 + tvLight(vWorld, N) * (0.45 + 0.55 * arm.r));
    vec3 V = normalize(cameraPosition - vWorld);
    vec3 L = normalize(uGlowPos - vWorld);
    float spec = pow(max(dot(N, normalize(L + V)), 0.0), mix(48.0, 6.0, arm.g));
    lit += uGlowCol * uGlowI * spec * (1.0 - arm.g) * 0.14 / (0.2 + dot(uGlowPos - vWorld, uGlowPos - vWorld));
    // Match S8 Kontakt's crisp Bayer 4x4 pixel-dither texture on the room and CRT bezel
    float b = bayer4(gl_FragCoord.xy / 3.0) - 0.5;
    vec3 dithered = floor(clamp(lit, 0.0, 1.0) * 5.0 + b * 0.95 + 0.5) / 5.0;
    gl_FragColor = vec4(mix(clamp(lit, 0.0, 1.0), dithered, 0.82), 1.0);
  }
`;

const METAL_FRAG = /* glsl */ `
  ${GLSL_TV_LIGHT}
  uniform vec3 uBase;
  varying vec3 vWorld;
  varying vec3 vN;
  void main() {
    vec3 n = normalize(vN);
    vec3 v = normalize(cameraPosition - vWorld);
    vec3 l = normalize(uGlowPos - vWorld);
    float spec = pow(max(dot(n, normalize(l + v)), 0.0), 28.0);
    vec3 col = uBase * (0.04 + tvLight(vWorld, n)) + uGlowCol * uGlowI * spec * 0.18;
    gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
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
  uniform sampler2D tPage;
  uniform float uK;
  uniform float uLines;
  uniform float uTime;
  uniform float uGlitch;
  varying vec2 vUv;

  float h21(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  vec2 barrel(vec2 uv, float k) {
    vec2 p = uv * 2.0 - 1.0;
    p *= 1.0 + k * (p.yx * p.yx);
    return p * 0.5 + 0.5;
  }

  void main() {
    vec2 g = barrel(vUv, uK);
    vec2 gr = g;
    // Periodic antenna glitch tear
    float tear = uGlitch * sin(gr.y * 28.0 + uTime * 35.0) * 0.025;
    gr.x += tear;
    vec3 col = vec3(
      texture2D(tPage, vec2(clamp(gr.x + uGlitch * 0.008, 0.0, 1.0), gr.y)).r,
      texture2D(tPage, gr).g,
      texture2D(tPage, vec2(clamp(gr.x - uGlitch * 0.008, 0.0, 1.0), gr.y)).b
    );
    float snow = h21(floor(gl_FragCoord.xy / 2.0) + floor(uTime * 48.0) * 19.0);
    col = mix(col, vec3(snow * 0.85, snow * 0.92, snow), 0.045 + uGlitch * 0.45);

    // CRT scanlines + RGB phosphor triad + curved tube mask
    float lineP = 0.5 + 0.5 * sin(g.y * 3.14159 * 2.0 * uLines);
    col *= 0.72 + 0.28 * lineP;
    float m = mod(floor(gl_FragCoord.x), 3.0);
    vec3 mask = vec3(m < 0.5 ? 1.0 : 0.82, (m > 0.5 && m < 1.5) ? 1.0 : 0.82, m > 1.5 ? 1.0 : 0.82);
    col *= mix(vec3(1.0), mask, 0.52);
    vec2 q = g * 2.0 - 1.0;
    vec2 dd = abs(q) - vec2(0.86);
    float sdf = length(max(dd, 0.0)) + min(max(dd.x, dd.y), 0.0) - 0.14;
    float shape = 1.0 - smoothstep(-0.03, 0.0, sdf);
    float vig = 1.0 - smoothstep(0.45, 1.45, length(q * vec2(0.85, 1.0)));
    col *= shape * mix(0.58, 1.0, vig) * 1.12;
    vec2 vq = vUv * 2.0 - 1.0;
    float refl = smoothstep(1.1, 0.0, length(vq - vec2(-0.5, 0.6))) * 0.06;
    float rim = smoothstep(0.75, 1.0, max(abs(vq.x), abs(vq.y))) * 0.03;
    col += vec3(0.72, 0.84, 0.9) * (refl + rim);
    gl_FragColor = vec4(col, 1.0);
  }
`;

// Inverse bilinear patch: screen CSS px -> (u, v) on CRT glass
function glassUv(x, y, q) {
  const [x00, y00, x10, y10, x01, y01, x11, y11] = q;
  let u = 0.5;
  let v = 0.5;
  for (let i = 0; i < 8; i++) {
    const px = (1 - u) * (1 - v) * x00 + u * (1 - v) * x10 + (1 - u) * v * x01 + u * v * x11;
    const py = (1 - u) * (1 - v) * y00 + u * (1 - v) * y10 + (1 - u) * v * y01 + u * v * y11;
    const dxu = (1 - v) * (x10 - x00) + v * (x11 - x01);
    const dyu = (1 - v) * (y10 - y00) + v * (y11 - y01);
    const dxv = (1 - u) * (x01 - x00) + u * (x11 - x10);
    const dyv = (1 - u) * (y01 - y00) + u * (y11 - y10);
    const det = dxu * dyv - dxv * dyu;
    if (Math.abs(det) < 1e-6) break;
    const ex = x - px;
    const ey = y - py;
    u += (ex * dyv - ey * dxv) / det;
    v += (dxu * ey - dyu * ex) / det;
  }
  return [u, v];
}

const GLOW_404 = new THREE.Color(0.45, 0.34, 0.72);
const GLOW_BLUE = new THREE.Color(0.26, 0.54, 0.88);
const _corner = new THREE.Vector3();

function Tv404Scene({ bridge, lang }) {
  const { gl, size, camera } = useThree();
  const ttx = useMemo(() => createTeletext404(), []);
  const ttxTex = useMemo(() => {
    const t = new THREE.CanvasTexture(ttx.canvas);
    t.colorSpace = THREE.NoColorSpace;
    t.minFilter = THREE.LinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = false;
    return t;
  }, [ttx]);

  const mats = useMemo(() => {
    const light = {
      uGlowCol: { value: GLOW_404.clone() },
      uGlowI: { value: TV_EXPOSURE },
      uGlowPos: { value: new THREE.Vector3(GLASS.x, GLASS.y, GLASS_Z + 0.04) },
      uCamLight: { value: new THREE.Vector3(0, GLASS.y, 1.5) },
      uCamI: { value: CAM_LAMP }
    };
    const fallbackTex = new THREE.DataTexture(new Uint8Array([32, 36, 40, 255]), 1, 1);
    fallbackTex.needsUpdate = true;
    const prop = (planar, tile, tint, bright) =>
      new THREE.ShaderMaterial({
        vertexShader: WORLD_VERT,
        fragmentShader: PROP_FRAG,
        uniforms: {
          ...light,
          tDiff: { value: fallbackTex },
          tNor: { value: fallbackTex },
          tArm: { value: fallbackTex },
          uPlanar: { value: planar },
          uTile: { value: tile },
          uTint: { value: tint },
          uBright: { value: bright },
          uCut: { value: new THREE.Vector4() },
          uCutZ: { value: 0 }
        }
      });
    return {
      light,
      fallbackTex,
      prop,
      wall: prop(1, 0.72, 0.35, 1.2),
      floor: prop(2, 1.6, 0.65, 1.3),
      metal: new THREE.ShaderMaterial({
        vertexShader: WORLD_VERT,
        fragmentShader: METAL_FRAG,
        uniforms: { ...light, uBase: { value: new THREE.Color(0.32, 0.35, 0.38) } }
      }),
      knob: new THREE.ShaderMaterial({
        vertexShader: WORLD_VERT,
        fragmentShader: METAL_FRAG,
        uniforms: { ...light, uBase: { value: new THREE.Color(0.11, 0.12, 0.13) } }
      }),
      glass: new THREE.ShaderMaterial({
        vertexShader: GLASS_VERT,
        fragmentShader: GLASS_FRAG,
        uniforms: {
          tPage: { value: ttxTex },
          uBulge: { value: BULGE },
          uK: { value: FISHEYE },
          uLines: { value: 140 },
          uTime: { value: 0 },
          uGlitch: { value: 0 }
        }
      })
    };
  }, [ttxTex]);

  const glassGeo = useMemo(() => new THREE.PlaneGeometry(GLASS.w, GLASS.h, 24, 18), []);
  const [props, setProps] = useState(null);
  const redraw = useMemo(() => ({ key: '', fontReady: false }), []);
  const startTime = useRef(0);

  useEffect(() => {
    bridge.current.hitTest = ttx.hitTest;
    let alive = true;
    document.fonts?.load('48px "VT323"').then(() => {
      if (alive) redraw.fontReady = true;
    });
    return () => {
      alive = false;
    };
  }, [bridge, ttx, redraw]);

  useEffect(() => {
    let alive = true;
    const raw = (t, repeat = false) => {
      if (!t) return mats.fallbackTex;
      t.colorSpace = THREE.NoColorSpace;
      t.anisotropy = 4;
      if (repeat) {
        t.wrapS = THREE.RepeatWrapping;
        t.wrapT = THREE.RepeatWrapping;
      }
      t.needsUpdate = true;
      return t;
    };
    const texLoader = new THREE.TextureLoader();
    const tex = (f) =>
      new Promise((ok) => texLoader.load(`/tv/textures/${f}`, (t) => ok(raw(t, true)), undefined, () => ok(null)));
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
            m.uniforms.uCut.value.set(
              GLASS.x - GLASS.w / 2,
              GLASS.x + GLASS.w / 2,
              GLASS.y - GLASS.h / 2,
              GLASS.y + GLASS.h / 2
            );
            m.uniforms.uCutZ.value = 0.12;
          }
          o.material = m;
          src.dispose();
        });
        return g.scene;
      });

    const loadedTex = [];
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
          return;
        }
        loadedTex.push(...allTex);
        loadedScenes.push(tvScene, cabScene);
        mats.wall.uniforms.tDiff.value = wd;
        mats.wall.uniforms.tNor.value = wn;
        mats.wall.uniforms.tArm.value = wa;
        mats.floor.uniforms.tDiff.value = fd;
        mats.floor.uniforms.tNor.value = fn;
        mats.floor.uniforms.tArm.value = fa;
        setProps({ tv: tvScene, cabinet: cabScene });
      })
      .catch(() => {});

    return () => {
      alive = false;
      loadedTex.forEach((t) => t.dispose());
      loadedScenes.forEach((sc) =>
        sc?.traverse((o) => {
          if (!o.isMesh) return;
          o.geometry?.dispose();
          o.material?.uniforms?.tDiff?.value?.dispose?.();
          o.material?.uniforms?.tNor?.value?.dispose?.();
          o.material?.uniforms?.tArm?.value?.dispose?.();
          o.material?.dispose?.();
        })
      );
    };
  }, [mats]);

  useEffect(
    () => () => {
      ttxTex.dispose();
      glassGeo.dispose();
      mats.fallbackTex.dispose();
      mats.wall.dispose();
      mats.floor.dispose();
      mats.metal.dispose();
      mats.knob.dispose();
      mats.glass.dispose();
    },
    [ttxTex, glassGeo, mats]
  );

  const buf = useMemo(() => new THREE.Vector2(), []);
  const rayScratch = useMemo(() => ({ ro: new THREE.Vector3(), rd: new THREE.Vector3(), ndc: new THREE.Vector3() }), []);
  const smoothPtr = useRef({ x: 0, y: 0 });

  useFrame((frame, dt) => {
    const reduce = isReducedMotion();
    const time = frame.clock.elapsedTime;
    if (startTime.current === 0) startTime.current = time;
    const elapsed = time - startTime.current;
    const aspect = size.width / Math.max(size.height, 1);

    // Smooth camera framing (closer on phones so 24-col teletext fills the width cleanly)
    const narrow = aspect < 0.9;
    const baseDist = narrow
      ? Math.max((GLASS.w / 0.88) / (2 * TAN_H * aspect), (GLASS.h / 0.65) / (2 * TAN_H))
      : Math.max(1.02, (TV_W * 1.45) / (2 * TAN_H * aspect));

    const b = bridge.current;
    const k = 1 - Math.exp(-Math.min(dt, 0.05) * 4.5);
    smoothPtr.current.x += ((reduce ? 0 : b.px) - smoothPtr.current.x) * k;
    smoothPtr.current.y += ((reduce ? 0 : b.py) - smoothPtr.current.y) * k;

    const sx = smoothPtr.current.x * (narrow ? 0.015 : 0.065);
    const sy = smoothPtr.current.y * (narrow ? 0.01 : 0.04);
    camera.fov = FOV;
    camera.aspect = aspect;
    camera.position.set(GLASS.x + sx, GLASS.y + sy, GLASS_Z + baseDist);
    camera.lookAt(GLASS.x, GLASS.y, GLASS_Z);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    mats.light.uCamLight.value.copy(camera.position);

    // Project CRT glass corners to CSS px + exact bulged-glass hit UV
    const pts = [];
    for (const [cx, cy] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1]
    ]) {
      _corner.set(GLASS.x + (cx * GLASS.w) / 2, GLASS.y + (cy * GLASS.h) / 2, GLASS_Z).project(camera);
      pts.push((_corner.x * 0.5 + 0.5) * size.width, (0.5 - _corner.y * 0.5) * size.height);
    }
    b.tvGlass = pts;
    const viewW = Math.max(size.width, 1);
    const viewH = Math.max(size.height, 1);
    b.tvGlassUv = (cssX, cssY) => {
      const { ro, rd, ndc } = rayScratch;
      ro.copy(camera.position);
      ndc.set((cssX / viewW) * 2 - 1, 1 - (cssY / viewH) * 2, 0.5).unproject(camera);
      rd.copy(ndc).sub(ro).normalize();
      if (Math.abs(rd.z) < 1e-6) return [-1, -1];
      let zEst = GLASS_Z + BULGE * 0.5;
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
        zEst = GLASS_Z + BULGE * (1 - nx * nx) * (1 - ny * ny);
      }
      return [uHit, vHit];
    };

    gl.getDrawingBufferSize(buf);
    const glassPxH = Math.abs(pts[5] - pts[1]) * (buf.y / Math.max(size.height, 1));
    const gu = mats.glass.uniforms;
    gu.uTime.value = reduce ? 0 : time;
    gu.uLines.value = THREE.MathUtils.clamp(glassPxH / 3.2, 70, 200);

    // Occasional brief antenna static glitch (disabled under prefers-reduced-motion)
    const cycle = time % 4.8;
    const glitch = reduce ? 0 : cycle > 4.55 ? Math.sin(((cycle - 4.55) / 0.25) * Math.PI) * 0.85 : 0;
    gu.uGlitch.value = glitch;

    // Room glow alternates subtly between warm red P404 banner and cool blue CTA
    mats.light.uGlowCol.value.copy(GLOW_404).lerp(GLOW_BLUE, reduce ? 0.45 : 0.45 + 0.15 * Math.sin(time * 0.9));
    mats.light.uGlowI.value = TV_EXPOSURE * (reduce ? 1 : 1 + Math.sin(time * 13.1) * 0.03 + glitch * 0.35);

    // Initial Teletext search build animation (instant under reduced motion)
    const build = reduce ? 1 : Math.min(elapsed / 1.1, 1);
    const clock = new Intl.DateTimeFormat(lang === 'pl' ? 'pl-PL' : 'en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    }).format(new Date());
    const key = `${lang}|${narrow}|${clock}|${b.hover}|${redraw.fontReady}|${build.toFixed(2)}`;
    if (key !== redraw.key) {
      redraw.key = key;
      ttx.draw({ narrow, clock, hover: b.hover, build, lang });
      ttxTex.needsUpdate = true;
    }
  });

  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} material={mats.floor}>
        <planeGeometry args={[10, 10]} />
      </mesh>
      <mesh position={[0, 2.5, WALL_Z]} material={mats.wall}>
        <planeGeometry args={[10, 5]} />
      </mesh>
      {props && <primitive object={props.cabinet} />}
      {props && <primitive object={props.tv} position={[0, CAB_TOP, 0]} />}
      <mesh position={[GLASS.x, GLASS.y, GLASS_Z]} geometry={glassGeo} material={mats.glass} />
      <mesh position={[0, CAB_TOP + TV_H + 0.015, -0.08]} material={mats.knob}>
        <sphereGeometry args={[0.03, 24, 12]} />
      </mesh>
      {[-1, 1].map((sd) => (
        <mesh
          key={sd}
          position={[sd * 0.1, CAB_TOP + TV_H + 0.21, -0.08]}
          rotation={[0, 0, -sd * 0.5]}
          material={mats.metal}
        >
          <cylinderGeometry args={[0.003, 0.005, 0.45, 8]} />
        </mesh>
      ))}
    </>
  );
}

export default function NotFound() {
  const { lang, t, toggleLang } = useLanguage();
  const [webgl] = useState(hasWebGL);
  const layerRef = useRef(null);
  const bridge = useRef({ px: 0, py: 0, hover: null, tvGlass: null, hitTest: null });
  const homeHref = `/${lang}`;

  useEffect(() => {
    const existing = document.querySelector('meta[name="robots"]');
    const meta = existing ?? document.createElement('meta');
    const previous = meta.getAttribute('content');
    meta.content = 'noindex';
    if (!existing) {
      meta.name = 'robots';
      document.head.appendChild(meta);
    }
    return () => {
      if (!existing) meta.remove();
      else if (previous === null) meta.removeAttribute('content');
      else meta.content = previous;
    };
  }, []);

  useEffect(() => {
    document.title = t.meta.notFoundTitle;
  }, [t.meta.notFoundTitle]);

  const actionAt = useCallback((e) => {
    const b = bridge.current;
    if ((!b.tvGlassUv && !b.tvGlass) || !b.hitTest) return null;
    const rect = layerRef.current?.getBoundingClientRect();
    const px = e.clientX - (rect?.left ?? 0);
    const py = e.clientY - (rect?.top ?? 0);
    const [u, v] = b.tvGlassUv ? b.tvGlassUv(px, py) : glassUv(px, py, b.tvGlass);
    if (u < 0 || u > 1 || v < 0 || v > 1) return null;
    const [gu, gv] = tvBarrel(u, v, FISHEYE);
    if (gu < 0 || gu > 1 || gv < 0 || gv > 1) return null;
    return b.hitTest(gu, 1 - gv);
  }, []);

  const runAction = useCallback(
    (id) => {
      const a = TTX404_ACTIONS[id];
      if (!a) return;
      soundCue('teletext', { kind: 'copy' });
      if (a.internal) {
        window.location.assign(homeHref);
        return;
      }
      if (a.toggleLang) {
        toggleLang();
        return;
      }
      if (a.href) {
        window.open(a.href, '_blank', 'noopener,noreferrer');
      }
    },
    [homeHref, toggleLang]
  );

  const onPointerMove = (e) => {
    const rect = layerRef.current?.getBoundingClientRect();
    if (rect && rect.width && rect.height) {
      bridge.current.px = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      bridge.current.py = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    }
    const id = actionAt(e);
    bridge.current.hover = id;
    if (layerRef.current) {
      layerRef.current.style.cursor = id ? 'pointer' : '';
    }
  };

  const onPointerLeave = () => {
    bridge.current.hover = null;
    bridge.current.px = 0;
    bridge.current.py = 0;
    if (layerRef.current) layerRef.current.style.cursor = '';
  };

  const onClick = (e) => {
    const id = actionAt(e);
    if (id) runAction(id);
  };

  return (
    <main className="nf-root">
      {webgl ? (
        <div
          ref={layerRef}
          className="nf-stage"
          onPointerMove={onPointerMove}
          onPointerLeave={onPointerLeave}
          onClick={onClick}
        >
          <Canvas
            flat
            linear
            dpr={[1, 1.5]}
            gl={{ antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false }}
            camera={{ position: [GLASS.x, GLASS.y, GLASS_Z + 1.15], fov: FOV, near: 0.02, far: 30 }}
          >
            <color attach="background" args={['#05070a']} />
            <Tv404Scene bridge={bridge} lang={lang} />
          </Canvas>
        </div>
      ) : (
        <div className="nf-fallback">
          <p className="nf-fallback-code">P404 · YFL·TXT</p>
          <h1 className="nf-fallback-title">404</h1>
          <p className="nf-fallback-msg">{t.notFound.message}</p>
          <a href={homeHref} className="nf-fallback-cta">
            {t.notFound.cta} ↗︎
          </a>
        </div>
      )}

      {/* Accessible screen-reader + keyboard controls mirroring every CRT Teletext target */}
      <nav className="nf-sr" aria-label="404">
        <h1>404 — {t.notFound.message}</h1>
        <a href={homeHref}>{t.notFound.cta}</a>
        <a href="https://sklep.yfl.pl/" target="_blank" rel="noopener noreferrer">
          SKLEP.YFL.PL
        </a>
        <a href="https://www.instagram.com/youngmulti/" target="_blank" rel="noopener noreferrer">
          Instagram
        </a>
        <a href="https://www.youtube.com/channel/UCiP6-9NHJ36BCxUWL-gNKYg" target="_blank" rel="noopener noreferrer">
          YouTube
        </a>
        <a href="https://open.spotify.com/artist/5CkZIA3WpaEFxp0wSjMzRI" target="_blank" rel="noopener noreferrer">
          Spotify
        </a>
        <button type="button" onClick={toggleLang}>
          {lang === 'pl' ? 'ENG' : 'PL'}
        </button>
      </nav>
    </main>
  );
}
