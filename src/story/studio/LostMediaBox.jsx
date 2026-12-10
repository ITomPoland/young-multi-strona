import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { SHOWROOM_FLOOR_Y, DVD_W, DVD_H, DVD_D, DVD_CENTER_Z } from './showroomConfig';
import { isReducedMotion } from '../../lib/reducedMotion';
import { loadRawTexture } from '../../lib/rawTexture';
import logoUrl from '../../assets/logoyflbiale.avif?format=webp';
import { LOST_MEDIA_OUT } from '../../data/lostMedia';

// =====================================================================
// S7 FLAGSHIP REVEAL: THE ATRIUM FLOOR *IS* THE 3D LOST MEDIA DVD BOX!
//  - Built at exact Atrium-floor scale (4.72 m x 6.67 m x 0.36 m) — exact 1:1.41 DVD ratio!
//  - At dvdPull == 0: lies FLAT right underneath the Atrium floor (rotX = -PI/2):
//      * Its back face sits 4 mm below Atrium floor (zero Z-fighting).
//      * Its 36 cm black molded bottom edge at z = +0.92 IS the floor edge the camera rolls 180° past!
//      * Its giant front cover (official /studio/lost-media-dvd-front.jpg) IS the surface on the other side!
//  - As dvdPull goes 0 -> 1: the camera pulls far back into dark Lost Media space while the
//    giant DVD Box lifts smoothly from flat (-90°) to a sculptural 3/4 upright showcase!
//  - Full 360° drag-to-spin, 180° Front/Back flip (revealing official back tracklist & WARNING!),
//    and hinged DVD-case open revealing the spinning iridescent LOST MEDIA CD & Clinical Booklet!
// =====================================================================

const RIM_COLOR = new THREE.Color(0.55, 0.85, 0.95);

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
function loadRawImageTex(url, onLoad) {
  loadRawTexture(url).then((tex) => {
    if (!tex) return;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = 8;
    onLoad(tex, tex.image);
  });
}

function drawBarcode(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  let cx = x;
  let seed = 88421;
  while (cx < x + w) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const barW = 2 + ((seed >>> 24) % 4);
    const gap = 2 + ((seed >>> 16) % 4);
    if (cx + barW <= x + w) ctx.fillRect(cx, y, barW, h);
    cx += barW + gap;
  }
}

// The booklet's copy follows the page language (/pl or /eng)
const BOOKLET_COPY = {
  pl: {
    header: 'OŚRODEK TERAPII WSPOMNIEŃ // BOOKLET',
    subtitle: 'WSPOMNIENIA I EMOCJE  ·  YOUNG MULTI  ·  2026',
    more: LOST_MEDIA_OUT ? '—   + 13 POZOSTAŁYCH NAGRAŃ' : '—   + POZOSTAŁE NAGRANIA (11.12.2026)',
    warnLabel: '! UWAGA',
    warnBody: 'SKONSULTUJ SIĘ Z LEKARZEM, [UTAJNIONO]',
    origin: 'YOUNG FAMILY LABEL · POLSKA'
  },
  eng: {
    header: 'MEMORY THERAPY CENTRE // BOOKLET',
    subtitle: 'MEMORIES AND EMOTIONS  ·  YOUNG MULTI  ·  2026',
    more: LOST_MEDIA_OUT ? '—   + 13 MORE TRACKS' : '—   + MORE TRACKS (11.12.2026)',
    warnLabel: '! WARNING',
    warnBody: 'CONSULT A DOCTOR, MR. [REDACTED]',
    origin: 'YOUNG FAMILY LABEL · POLAND'
  }
};

// Small print in Inter (the site's UI face), titles in Antonio: no Courier anywhere
const UI_FONT = '"Inter", sans-serif';

function buildCaseDetails(logoImg, lang) {
  const copy = BOOKLET_COPY[lang] || BOOKLET_COPY.pl;
  // 1. Molded DVD Spine (128 x 1024)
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

  // 2. Inside Clinical Booklet (768 x 1088)
  const cBook = document.createElement('canvas');
  cBook.width = 768;
  cBook.height = 1088;
  const bctx = cBook.getContext('2d');
  bctx.fillStyle = '#0a0e12';
  bctx.fillRect(0, 0, 768, 1088);
  bctx.strokeStyle = 'rgba(140, 217, 242, 0.24)';
  bctx.lineWidth = 2;
  bctx.strokeRect(32, 32, 704, 1024);

  bctx.fillStyle = 'rgba(140, 217, 242, 0.88)';
  bctx.font = `600 18px ${UI_FONT}`;
  bctx.letterSpacing = '3px';
  bctx.fillText(copy.header, 64, 92);
  bctx.letterSpacing = '0px';
  bctx.fillStyle = '#eef5f8';
  bctx.font = '700 72px "Antonio", sans-serif';
  bctx.fillText('LOST MEDIA', 64, 182);
  bctx.fillStyle = 'rgba(220, 236, 242, 0.55)';
  bctx.font = `500 17px ${UI_FONT}`;
  bctx.letterSpacing = '2px';
  bctx.fillText(copy.subtitle, 64, 222);
  bctx.letterSpacing = '0px';

  bctx.fillStyle = 'rgba(140, 217, 242, 0.35)';
  bctx.fillRect(64, 248, 640, 2);

  // The released singles at their album positions (Spotify's 20-track listing) + the rest
  const tracks = [
    '01  RED ALABASTER (INTRO)',
    '06  POWER UP',
    '07  CHROME BABY',
    '11  ZA KAŻDYM RA2EM (FEAT. JULA)',
    '12  MŁODY MANSON',
    '14  AK47',
    '19  GDZIE MÓJ DOM?',
    copy.more
  ];
  const named = tracks.length - 1;
  tracks.forEach((t, i) => {
    bctx.fillStyle = i < named ? '#eaf4f8' : 'rgba(140, 217, 242, 0.85)';
    bctx.font = i < named ? '700 30px "Antonio", sans-serif' : `600 19px ${UI_FONT}`;
    bctx.fillText(t, 64, 318 + i * 62);
    bctx.fillStyle = 'rgba(220, 236, 242, 0.10)';
    bctx.fillRect(64, 336 + i * 62, 640, 1);
  });

  bctx.fillStyle = '#b91c22';
  bctx.fillRect(64, 832, 220, 44);
  bctx.fillStyle = '#ffffff';
  bctx.font = `700 19px ${UI_FONT}`;
  bctx.fillText(copy.warnLabel, 86, 861);
  bctx.fillStyle = '#eef5f8';
  bctx.fillRect(284, 832, 420, 44);
  bctx.fillStyle = '#0b0e11';
  bctx.font = `600 15px ${UI_FONT}`;
  bctx.fillText(copy.warnBody, 298, 860);

  drawBarcode(bctx, 64, 928, 220, 66, 'rgba(232, 242, 246, 0.8)');
  bctx.fillStyle = 'rgba(220, 236, 242, 0.55)';
  bctx.font = `500 16px ${UI_FONT}`;
  bctx.letterSpacing = '2px';
  bctx.textAlign = 'right';
  bctx.fillText(copy.origin, 704, 982);

  return { spine: makeTex(cSpine), booklet: makeTex(cBook) };
}

const DVD_VERT = /* glsl */ `
  varying vec3 vWorld;
  varying vec3 vLocal;
  varying vec3 vN;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vLocal = position;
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

// Spinning iridescent grooved LOST MEDIA CD seated inside the hinged DVD Box
const CD_FRAG = /* glsl */ `
  uniform sampler2D tCover;
  uniform float uHasCover;
  uniform float uSpin;
  uniform float uRadius;
  uniform vec3 uRim;
  varying vec3 vWorld;
  varying vec3 vLocal;
  varying vec3 vN;

  vec3 toShowPos(vec3 w) { return vec3(-w.x, ${SHOWROOM_FLOOR_Y.toFixed(3)} - w.y, w.z); }
  vec3 toShowDir(vec3 d) { return vec3(-d.x, -d.y, d.z); }

  void main() {
    float r = length(vLocal.xy) / max(uRadius, 0.001);
    if (r < 0.13) discard;

    vec3 p = toShowPos(vWorld);
    vec3 n = normalize(toShowDir(vN));
    vec3 v = normalize(toShowPos(cameraPosition) - p);
    float ang = atan(vLocal.y, vLocal.x);
    float worldAng = ang - uSpin;
    float viewAng = atan(v.y, v.x);

    float isLabel = 1.0 - smoothstep(0.35, 0.375, r);
    float isHub = 1.0 - smoothstep(0.22, 0.245, r);
    float innerRim = exp(-pow((r - 0.142) / 0.018, 2.0));
    float ring = 1.0 - smoothstep(0.008, 0.026, abs(r - 0.385));
    float outerRim = exp(-pow((r - 0.985) / 0.018, 2.0));

    float grooves = 0.5 + 0.5 * sin(r * 175.0);
    float aniso = pow(abs(cos(worldAng - viewAng + 0.65)), 14.0);
    float phase = worldAng * 2.2 + r * 11.0 + dot(n, v) * 4.8;
    vec3 irid = 0.5 + 0.5 * cos(phase + vec3(0.0, 1.9, 3.6));

    vec3 disc = vec3(0.042, 0.052, 0.064) * (0.82 + 0.32 * grooves)
              + mix(vec3(0.84, 0.95, 1.0), irid, 0.52) * aniso * 0.88
              + uRim * (ring * 0.58 + outerRim * 0.25);

    vec2 luv = vLocal.xy / (uRadius * 0.76) + 0.5;
    vec3 cover = uHasCover > 0.5 ? texture2D(tCover, clamp(luv, 0.0, 1.0)).rgb : vec3(0.10, 0.18, 0.22);
    // Clamping hub looks like smoked glass polycarbonate catching reflections
    vec3 hubCol = vec3(0.05, 0.08, 0.10) + irid * aniso * 0.45 + uRim * innerRim * 0.65;
    vec3 col = mix(disc, cover * 1.12, isLabel * (1.0 - isHub));
    col = mix(col, hubCol, isHub * 0.88);

    gl_FragColor = vec4(col, 1.0);
  }
`;

export default function LostMediaBox({ state }) {
  const groupRef = useRef();
  const doorRef = useRef();
  const discRef = useRef();

  const [frontTex, setFrontTex] = useState(null);
  const [backTex, setBackTex] = useState(null);
  const [logoImg, setLogoImg] = useState(null);
  const [fontsReady, setFontsReady] = useState(false);
  const [lang, setLang] = useState(() => state?.current?.lang || 'pl');
  const langRef = useRef(lang);

  useEffect(() => {
    let live = true;
    let tFront = null;
    let tBack = null;

    loadRawImageTex('/studio/lost-media-dvd-front.webp', (tex) => {
      if (!live) {
        tex.dispose();
        return;
      }
      tFront = tex;
      setFrontTex(tex);
    });

    loadRawImageTex('/studio/lost-media-dvd-back.webp', (tex) => {
      if (!live) {
        tex.dispose();
        return;
      }
      tBack = tex;
      setBackTex(tex);
    });

    const imLogo = new Image();
    imLogo.onload = () => live && setLogoImg(imLogo);
    imLogo.src = logoUrl;

    if (document.fonts) {
      Promise.all([
        document.fonts.load('700 72px "Antonio"'),
        document.fonts.load('600 18px "Inter"'),
        document.fonts.load('500 17px "Inter"'),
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

  const details = useMemo(() => {
    void fontsReady;
    return buildCaseDetails(logoImg, lang);
  }, [logoImg, fontsReady, lang]);
  useEffect(
    () => () => {
      details.spine.dispose();
      details.booklet.dispose();
    },
    [details]
  );

  const cdRadius = DVD_W * 0.41; // 1.93 m (proportional to 4.72 m wide room-scale DVD case!)

  // Compile the 6 ShaderMaterials ONCE — texture/language swaps only update uniforms (zero shader recompiles)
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
    const back = makeMat(1.10);
    const spine = makeMat(0.90);
    const booklet = makeMat(0.30);
    const shell = makeMat(0.65);
    const disc = new THREE.ShaderMaterial({
      vertexShader: DVD_VERT,
      fragmentShader: CD_FRAG,
      side: THREE.DoubleSide,
      uniforms: {
        tCover: { value: null },
        uHasCover: { value: 0 },
        uSpin: { value: 0 },
        uRadius: { value: cdRadius },
        uRim: { value: RIM_COLOR }
      }
    });

    return {
      shared,
      front,
      back,
      spine,
      booklet,
      shell,
      disc,
      backShellMats: [shell, spine, shell, shell, shell, back],
      doorMats: [shell, shell, shell, shell, front, booklet]
    };
  }, [cdRadius]);

  useEffect(() => {
    mats.front.uniforms.tMap.value = frontTex;
    mats.front.uniforms.uHasMap.value = frontTex ? 1 : 0;
    mats.disc.uniforms.tCover.value = frontTex;
    mats.disc.uniforms.uHasCover.value = frontTex ? 1 : 0;
  }, [mats, frontTex]);

  useEffect(() => {
    mats.back.uniforms.tMap.value = backTex;
    mats.back.uniforms.uHasMap.value = backTex ? 1 : 0;
  }, [mats, backTex]);

  useEffect(() => {
    mats.spine.uniforms.tMap.value = details.spine;
    mats.spine.uniforms.uHasMap.value = details.spine ? 1 : 0;
    mats.booklet.uniforms.tMap.value = details.booklet;
    mats.booklet.uniforms.uHasMap.value = details.booklet ? 1 : 0;
  }, [mats, details]);

  useEffect(
    () => () => {
      mats.front.dispose();
      mats.back.dispose();
      mats.spine.dispose();
      mats.booklet.dispose();
      mats.shell.dispose();
      mats.disc.dispose();
    },
    [mats]
  );

  // (rx / ry: the live part of the pose only, see below)
  const smoothPose = useRef({ rx: 0, ry: 0, open: 0, shiftX: 0, spinAngle: 0 });
  const wasVisible = useRef(false);

  useFrame((frame, dt) => {
    const s = state.current;
    // PL <-> ENG switch while on the page: redraw the booklet in the new language
    const l = s.lang || 'pl';
    if (l !== langRef.current) {
      langRef.current = l;
      setLang(l);
    }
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
    const open = s.dvdOpen ?? 0;

    // 1. Flat floor phase (j <= 0.50): lies strictly flat at rotX = -PI/2 directly under Atrium floor!
    //    Camera sweeps closely OVER the giant front cover at j = 0.50 (100% occluding the clinic behind it!).
    // 2. Continuous lift (j: 0.50 -> 0.97): seamlessly rises upright as camera pulls back to full 3D DVD Box!
    const standT = THREE.MathUtils.smoothstep(j, 0.50, 0.97);
    const holdT = THREE.MathUtils.smoothstep(j, 0.76, 1.0);
    const sp = smoothPose.current;

    const targetOpen = open * holdT;
    const activeFlip = flip * holdT;

    // The pose = the scroll's part (lying flat under the clinic's floor -> standing up), set
    // exactly, + the live part (the pointer sway, dragging, the flip / open buttons), smoothed.
    // The scroll's part must never be smoothed: lagging behind it, the box was caught still
    // tilted as it landed back on the floor (scrolling up from S7) and snapped flat in a frame.
    const reduce = isReducedMotion();
    const baseRx = THREE.MathUtils.lerp(-Math.PI / 2, 0.03, standT);
    const baseRy = (open > 0.5 ? 0.06 : -0.14) * standT;
    const idleRx = reduce ? 0 : Math.sin(time * 0.48) * 0.016 - p.sy * 0.12;
    const idleRy = reduce ? 0 : Math.sin(time * 0.36) * 0.042 + p.sx * 0.24;
    const liveRx = (idleRx + drag.dy) * holdT;
    const liveRy = activeFlip * Math.PI + (idleRy + drag.dx) * holdT;
    const targetShiftX = open * holdT * 1.15;

    // (coming back into view, e.g. after the page has looped, it starts exactly where it
    // belongs: no old pose carried into a new pass)
    if (appearing) {
      sp.rx = liveRx;
      sp.ry = liveRy;
      sp.shiftX = targetShiftX;
      sp.open = targetOpen;
    }
    const k = 1 - Math.exp(-d * 7.0);
    sp.rx += (liveRx - sp.rx) * k;
    sp.ry += (liveRy - sp.ry) * k;
    sp.open += (targetOpen - sp.open) * (1 - Math.exp(-d * 6.0));
    sp.shiftX += (targetShiftX - sp.shiftX) * k;

    // Base upright position of the whole rig
    const bob = reduce ? 0 : Math.sin(time * 0.9) * 0.10 * holdT;
    const posY = THREE.MathUtils.lerp(-DVD_D * 0.5, 0.20, standT) + bob;
    g.position.set(sp.shiftX, posY, DVD_CENTER_Z);
    g.rotation.set(baseRx + sp.rx, baseRy + sp.ry, 0, 'YXZ');

    const spinSpeed = reduce ? 0 : 0.85 * Math.max(sp.open, 0.0);
    sp.spinAngle += spinSpeed * d;
    if (discRef.current) {
      discRef.current.rotation.z = -sp.spinAngle;
    }

    mats.shared.uLightUv.value.set(0.5 + p.sx * 0.42, 0.55 + p.sy * 0.35);
    mats.disc.uniforms.uSpin.value = sp.spinAngle;

    if (doorRef.current) {
      doorRef.current.rotation.y = -sp.open * 2.02;
    }
  });

  return (
    <group ref={groupRef} position={[0, -DVD_D * 0.5, DVD_CENTER_Z]} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
      {/* Molded black polypropylene back tray + official back cover & spine (z: -0.18 -> +0.12) */}
      <mesh position={[0, 0, -0.03]} material={mats.backShellMats} renderOrder={2}>
        <boxGeometry args={[DVD_W, DVD_H, DVD_D - 0.06]} />
      </mesh>
      {/* Rounded DVD spine outer strip (full 36 cm thickness along left hinge) */}
      <mesh position={[-DVD_W * 0.5, 0, 0]} material={mats.spine} renderOrder={3}>
        <boxGeometry args={[0.10, DVD_H, DVD_D]} />
      </mesh>
      {/* Molded central CD rosette spindle seated flush under the closed front cover */}
      <mesh position={[0.10, 0, 0.108]} rotation={[Math.PI / 2, 0, 0]} material={mats.shell} renderOrder={3}>
        <cylinderGeometry args={[0.30, 0.36, 0.04, 28]} />
      </mesh>

      {/* Hinged front cover pivoting around the left spine (-DVD_W/2): z: +0.13 -> +0.18 (exact 1 cm DVD case seam!) */}
      <group ref={doorRef} position={[-DVD_W * 0.5, 0, DVD_D * 0.5 - 0.025]}>
        <mesh position={[DVD_W * 0.5, 0, 0]} material={mats.doorMats} renderOrder={4}>
          <boxGeometry args={[DVD_W, DVD_H, 0.05]} />
        </mesh>
      </group>

      {/* Seated CD inside the tray */}
      <mesh ref={discRef} position={[0.10, 0, 0.124]} material={mats.disc} renderOrder={5}>
        <circleGeometry args={[cdRadius, 96]} />
      </mesh>
    </group>
  );
}
