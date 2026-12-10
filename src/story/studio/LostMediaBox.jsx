import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { SHOWROOM_FLOOR_Y, DVD_W, DVD_H, DVD_D, DVD_CENTER_Z } from './showroomConfig';
import { isReducedMotion } from '../../lib/reducedMotion';
import { loadRawTexture } from '../../lib/rawTexture';
import logoUrl from '../../assets/logoyflbiale.avif?format=webp';

// =====================================================================
// S7 FLAGSHIP REVEAL: THE ATRIUM FLOOR *IS* THE 3D LOST MEDIA DVD BOX!
//  - Built as ONE single solid box (4.72 m x 6.67 m x 0.36 m, exact 1:1.41 DVD ratio)
//    with zero coplanar overlapping faces (no left-edge Z-fighting!).
//  - At dvdPull == 0: lies FLAT right underneath the Atrium floor (rotX = -PI/2):
//      * Its back face sits 4 mm below Atrium floor (zero Z-fighting).
//      * Its 36 cm black molded bottom edge at z = +0.92 IS the floor edge the camera rolls 180° past!
//      * Its giant front cover (/studio/lost-media-dvd-front.webp) IS the surface on the other side!
//  - As dvdPull goes 0 -> 1: the camera pulls far back into dark Lost Media space while the
//    giant DVD Box lifts smoothly from flat (-90°) to a sculptural 3/4 upright showcase!
//  - Full 360° drag-to-spin and 180° Front/Back flip revealing the official back tracklist & WARNING.
// =====================================================================

const RIM_COLOR = new THREE.Color(0.55, 0.85, 0.95);
const UI_FONT = '"Inter", sans-serif';

function makeTex(canvas) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

// (decoded off the main thread: lib/rawTexture)
function loadRawImageTex(url, onSettled) {
  loadRawTexture(url).then((tex) => {
    if (tex) {
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.anisotropy = 8;
    }
    onSettled(tex);
  });
}

function buildSpineTexture(logoImg) {
  const cSpine = document.createElement('canvas');
  cSpine.width = 128;
  cSpine.height = 1024;
  const sctx = cSpine.getContext('2d');
  sctx.fillStyle = '#090c0f';
  sctx.fillRect(0, 0, 128, 1024);
  sctx.strokeStyle = 'rgba(140, 217, 242, 0.28)';
  sctx.lineWidth = 2;
  sctx.strokeRect(14, 24, 100, 976);

  sctx.save();
  sctx.translate(64, 512);
  sctx.rotate(-Math.PI / 2);
  sctx.textAlign = 'center';
  sctx.fillStyle = '#e8f3f7';
  sctx.font = '700 44px "Antonio", sans-serif';
  sctx.fillText('YOUNG MULTI   —   LOST MEDIA', 0, 14);
  sctx.fillStyle = 'rgba(140, 217, 242, 0.78)';
  sctx.font = `600 16px ${UI_FONT}`;
  sctx.letterSpacing = '3px';
  sctx.fillText('YFL // DVD BOX EDITION', 0, -28);
  sctx.restore();

  if (logoImg) {
    const lw = 54;
    const lh = (logoImg.naturalHeight / Math.max(logoImg.naturalWidth, 1)) * lw;
    sctx.globalAlpha = 0.85;
    sctx.drawImage(logoImg, 64 - lw * 0.5, 924, lw, lh);
    sctx.globalAlpha = 1;
  }

  return makeTex(cSpine);
}

const DVD_VERT = /* glsl */ `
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

// Clearcoat DVD-case plastic sleeve shader (looks crisp both grazing flat close-up AND upright!)
const DVD_SLEEVE_FRAG = /* glsl */ `
  uniform sampler2D tMap;
  uniform float uHasMap;
  uniform float uGloss;
  uniform vec2 uLightUv;
  uniform vec3 uRim;
  varying vec3 vWorld;
  varying vec3 vN;
  varying vec2 vUv;

  vec3 toShowPos(vec3 w) { return vec3(-w.x, ${SHOWROOM_FLOOR_Y.toFixed(3)} - w.y, w.z); }
  vec3 toShowDir(vec3 d) { return vec3(-d.x, -d.y, d.z); }

  float h12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  float vn(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(h12(i), h12(i + vec2(1.0, 0.0)), u.x),
      mix(h12(i + vec2(0.0, 1.0)), h12(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  void main() {
    vec3 p = toShowPos(vWorld);
    vec3 n = normalize(toShowDir(vN));
    vec3 v = normalize(toShowPos(cameraPosition) - p);

    // Subtle polypropylene wrap wave so studio light glides smoothly across the cover surface
    float r1 = vn(vUv * vec2(4.2, 5.5));
    float r2 = vn(vUv * vec2(4.2, 5.5) + vec2(0.06, 0.0));
    float r3 = vn(vUv * vec2(4.2, 5.5) + vec2(0.0, 0.06));
    vec3 coatN = normalize(n + vec3((r2 - r1) * 0.30, (r3 - r1) * 0.30, 0.0) * uGloss);

    // Three-point clinical studio light (overhead key + camera-side fill so both flat & upright views read clearly!)
    vec3 Lkey = normalize(vec3(-0.32 + (uLightUv.x - 0.5) * 0.6, 0.68 + (uLightUv.y - 0.5) * 0.4, 0.72));
    vec3 Lcam = normalize(v + vec3(0.0, 0.25, 0.15));
    float key = max(dot(n, Lkey), 0.0);
    float camLit = max(dot(n, Lcam), 0.0);
    float fres = pow(1.0 - max(dot(coatN, v), 0.0), 3.0);

    vec3 Hkey = normalize(Lkey + v);
    vec3 Hcam = normalize(Lcam + v);
    float clearcoat = pow(max(dot(coatN, Hkey), 0.0), 62.0) * 0.52 * uGloss
                    + pow(max(dot(coatN, Hcam), 0.0), 34.0) * 0.16 * uGloss;

    vec3 albedo = uHasMap > 0.5 ? texture2D(tMap, vUv).rgb : vec3(0.022, 0.028, 0.034);
    vec2 e = min(vUv, 1.0 - vUv);
    float bev = 1.0 - smoothstep(0.002, 0.014, min(e.x, e.y));

    vec3 col = albedo * (0.42 + 0.56 * key + 0.34 * camLit);
    col += vec3(0.90, 0.96, 1.0) * clearcoat;
    col += uRim * (fres * 0.38 * uGloss + bev * 0.22);
    gl_FragColor = vec4(col, 1.0);
  }
`;

export default function LostMediaBox({ state }) {
  const groupRef = useRef();

  const [frontTex, setFrontTex] = useState(null);
  const [backTex, setBackTex] = useState(null);
  const [dvdSettled, setDvdSettled] = useState(false);
  const [logoImg, setLogoImg] = useState(null);
  const [fontsReady, setFontsReady] = useState(false);

  useEffect(() => {
    let live = true;
    let tFront = null;
    let tBack = null;
    let frontDone = false;
    let backDone = false;
    const checkDone = () => {
      if (live && frontDone && backDone) setDvdSettled(true);
    };

    loadRawImageTex('/studio/lost-media-dvd-front.webp', (tex) => {
      if (!live) {
        tex?.dispose();
        return;
      }
      if (tex) {
        tFront = tex;
        setFrontTex(tex);
      }
      frontDone = true;
      checkDone();
    });

    loadRawImageTex('/studio/lost-media-dvd-back.webp', (tex) => {
      if (!live) {
        tex?.dispose();
        return;
      }
      if (tex) {
        tBack = tex;
        setBackTex(tex);
      }
      backDone = true;
      checkDone();
    });

    const imLogo = new Image();
    imLogo.onload = () => live && setLogoImg(imLogo);
    imLogo.src = logoUrl;

    if (document.fonts) {
      Promise.all([
        document.fonts.load('700 44px "Antonio"'),
        document.fonts.load('600 16px "Inter"'),
        document.fonts.ready
      ])
        .then(() => live && setFontsReady(true))
        .catch(() => {});
    }
    return () => {
      live = false;
      tFront?.dispose();
      tBack?.dispose();
    };
  }, []);

  const spineTex = useMemo(() => {
    void fontsReady;
    return buildSpineTexture(logoImg);
  }, [logoImg, fontsReady]);
  useEffect(() => () => spineTex.dispose(), [spineTex]);

  // Compile the 4 ShaderMaterials ONCE — texture updates only swap uniforms (zero shader recompiles)
  const mats = useMemo(() => {
    const shared = {
      uLightUv: { value: new THREE.Vector2(0.5, 0.55) },
      uRim: { value: RIM_COLOR }
    };
    const makeMat = (gloss = 1.0) =>
      new THREE.ShaderMaterial({
        vertexShader: DVD_VERT,
        fragmentShader: DVD_SLEEVE_FRAG,
        uniforms: {
          ...shared,
          tMap: { value: null },
          uHasMap: { value: 0 },
          uGloss: { value: gloss }
        }
      });

    const front = makeMat(1.15);
    const back = makeMat(0.38);
    const spine = makeMat(0.90);
    const shell = makeMat(0.65);

    return {
      shared,
      front,
      back,
      spine,
      shell,
      // BoxGeometry faces: [+x right, -x left spine, +y top, -y bottom, +z front cover, -z back cover]
      boxMats: [shell, spine, shell, shell, front, back]
    };
  }, []);

  useEffect(() => {
    mats.front.uniforms.tMap.value = frontTex;
    mats.front.uniforms.uHasMap.value = frontTex ? 1 : 0;
  }, [mats, frontTex]);

  useEffect(() => {
    mats.back.uniforms.tMap.value = backTex;
    mats.back.uniforms.uHasMap.value = backTex ? 1 : 0;
  }, [mats, backTex]);

  useEffect(() => {
    mats.spine.uniforms.tMap.value = spineTex;
    mats.spine.uniforms.uHasMap.value = spineTex ? 1 : 0;
  }, [mats, spineTex]);

  // Signal after front/back uniforms are bound so Compositor's warmUp uploads them behind the preloader
  useEffect(() => {
    if (dvdSettled && state?.current) state.current.dvdReady = true;
  }, [dvdSettled, state]);

  useEffect(
    () => () => {
      mats.front.dispose();
      mats.back.dispose();
      mats.spine.dispose();
      mats.shell.dispose();
    },
    [mats]
  );

  // (rx / ry: the live part of the pose only, see below)
  const smoothPose = useRef({ rx: 0, ry: 0 });
  const wasVisible = useRef(false);

  useFrame((frame, dt) => {
    const s = state.current;
    const g = groupRef.current;
    if (!g) return;

    const j = s.studioJourney ?? s.dvdJourney ?? 0;
    const visible = Boolean(s.studioOn && j > 0.004);
    g.visible = visible;
    const appearing = visible && !wasVisible.current;
    wasVisible.current = visible;
    if (!visible) return;

    const d = Math.min(dt, 0.08);
    const time = frame.clock.elapsedTime;
    const p = s.pointer;
    const drag = s.merchDrag ?? { dx: 0, dy: 0 };
    const flip = s.dvdFlip ?? 0;

    // 1. Flat floor phase (j <= 0.50): lies strictly flat at rotX = -PI/2 directly under Atrium floor!
    //    Camera sweeps closely OVER the giant front cover at j = 0.50 (100% occluding the clinic behind it!).
    // 2. Continuous lift (j: 0.50 -> 0.97): seamlessly rises upright as camera pulls back to full 3D DVD Box!
    const standT = THREE.MathUtils.smoothstep(j, 0.50, 0.97);
    const holdT = THREE.MathUtils.smoothstep(j, 0.76, 1.0);
    const sp = smoothPose.current;

    const activeFlip = flip * holdT;

    // The pose = the scroll's part (lying flat under the clinic's floor -> standing up), set
    // exactly, + the live part (the pointer sway, dragging, the flip button), smoothed.
    const reduce = isReducedMotion();
    const baseRx = THREE.MathUtils.lerp(-Math.PI / 2, 0.03, standT);
    const baseRy = -0.14 * standT;
    const idleRx = reduce ? 0 : Math.sin(time * 0.48) * 0.016 - p.sy * 0.12;
    const idleRy = reduce ? 0 : Math.sin(time * 0.36) * 0.042 + p.sx * 0.24;
    const liveRx = (idleRx + drag.dy) * holdT;
    const liveRy = activeFlip * Math.PI + (idleRy + drag.dx) * holdT;

    if (appearing) {
      sp.rx = liveRx;
      sp.ry = liveRy;
    }
    const k = 1 - Math.exp(-d * 7.0);
    sp.rx += (liveRx - sp.rx) * k;
    sp.ry += (liveRy - sp.ry) * k;

    const bob = reduce ? 0 : Math.sin(time * 0.9) * 0.10 * holdT;
    const posY = THREE.MathUtils.lerp(-DVD_D * 0.5, 0.20, standT) + bob;
    g.position.set(0, posY, DVD_CENTER_Z);
    g.rotation.set(baseRx + sp.rx, baseRy + sp.ry, 0, 'YXZ');

    mats.shared.uLightUv.value.set(0.5 + p.sx * 0.42, 0.55 + p.sy * 0.35);
  });

  return (
    <group ref={groupRef} position={[0, -DVD_D * 0.5, DVD_CENTER_Z]} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
      <mesh material={mats.boxMats} renderOrder={2}>
        <boxGeometry args={[DVD_W, DVD_H, DVD_D]} />
      </mesh>
    </group>
  );
}
