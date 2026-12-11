import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { MeshSurfaceSampler } from 'three/examples/jsm/math/MeshSurfaceSampler.js';
import { makeGlasses, HEAD_TOP, HEAD_BOTTOM, EYE_Y, GLSL_LENS_INSIDE, LENS_PLANE, LENS_BULGE } from './headParts';
import { loadHeadAsset, HEAD_FIT, PHOTO_FIT } from './headAsset';
import { gpuClass } from '../quality/gpuInfo';
import { getGpuTimer } from '../quality/gpuTimer';
import { ABOUT } from '../story.config';
import { logoMask } from './aboutShapes';
import { buildStudioTargets } from './studioTargets';
import { callStudioWorker } from './studioWorker';
import { createParticleSim, SHAPE_CENTER } from './particleSim';
import Clinic, { CAP_R, GLASS_Y0, GLASS_Y1 } from './Clinic';
import { loadClinicAsset } from './clinicAsset';
import InvertedShowroom from './InvertedShowroom';
import MerchBackdropType from './MerchBackdropType';
import { ATRIUM_FLOOR_Y, SHOWROOM_FLOOR_Y, DVD_CENTER_Z } from './showroomConfig';
import { updateParticleAudio } from '../../audio/spatialBridge';
import { isReducedMotion } from '../../lib/reducedMotion';
import logoUrl from '../../assets/logoyflbiale.avif?format=webp';

// =====================================================================
// S6: THE STUDIO. The tower was a reflection in Multi's sunglasses.
// A second scene (its own camera), drawn by the Compositor instead of the world once
// state.studioOn; the world is rendered into a texture (state.worldTex) that the lens shows.
//
//  1. The seam: the camera starts a centimetre off the lens, so the lens covers the whole
//     screen, and the lens shows the world texture by SCREEN position: pixel-identical to
//     the frame before. Then the picture bulges, darkens at the rim, a glint crosses it.
//  2. The pull-back: distance grows geometrically (a constant zoom speed) on an expo-out of
//     the scroll, softened by a spring in time; the lens mapping morphs from screen space to
//     the whole world squeezed into the glass (a convex mirror); dolly zoom, a roll that
//     unwinds, a 3/4 arc. The head "notices" the camera and turns to it as it arrives.
//  3. The scan: a laser line runs down the head; above it the head is dots (from the hero's
//     dust: the story closes its loop), below it still the solid head. The glasses stay.
//  4. Hold: the head follows the cursor, the cursor pushes the dots away, they flow back.
// The key light is a spot on the face: the shoulders (and the cut edges of the bust) sink
// into the dark studio.
//
// The real head (scripts/prepare-head.mjs: the Meshy model + Multi's Balenciaga shield as a
// clean glass, outline traced on the portrait) is loaded by headAsset.js, the portrait is
// projected onto it from the front. There is no stand-in head: until it is in, no head is drawn.
// See docs/storytelling/STAN-S6.md.
// =====================================================================

const clamp01 = (v) => Math.min(Math.max(v, 0), 1);
const smooth = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const DEG = Math.PI / 180;

const D0 = 0.011; // metres off the lens at the seam
const D1 = 1.0; // metres off the head at the end (the real head + fur collar in frame)
const END_YAW = 26 * DEG; // the 3/4 view
const END_PITCH = -5 * DEG;
const FOV0 = 54; // degrees, at the seam
const RIM = new THREE.Color(0.55, 0.85, 0.95); // the studio's turquoise rim light
const HY_END = 0.056; // the reflection's final scale: metres of glass per unit of the world's NDC (vertical)
const VISOR_POINTS = 10000;
// living GPGPU particles, by GPU (the dots file has 260k: no duplicates). The sim and the dots
// cost per particle, every frame: a laptop's integrated chip gets fewer, a bit bigger
const SIM_SIZE_DESKTOP = 480; // 230,400 on a discrete GPU
const SIM_SIZE_INTEGRATED = 352; // 123,904 on an integrated one (Intel UHD / Iris, AMD APU)
const SIM_SIZE_MOBILE = 288; // 82,944 on touch / mobile
const DOT_PX = { [SIM_SIZE_DESKTOP]: 4.1, [SIM_SIZE_INTEGRATED]: 4.7, [SIM_SIZE_MOBILE]: 5.3 };

// ---------------- shaders ----------------
const HEAD_VERT = /* glsl */ `
  varying vec3 vWorld;
  varying vec3 vN;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    vN = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

// Multi's photo, projected onto the head from the front (head space, see PHOTO_FIT).
// uFitM: model -> head space (the model's fit); the projection must not follow the camera.
const GLSL_PHOTO = /* glsl */ `
  uniform sampler2D tPhoto;
  uniform float uHasPhoto;
  uniform vec4 uPhotoFit; // cx, cy (px), k (px per metre), size (px)
  vec2 photoUv(vec3 h) {
    vec2 px = vec2(uPhotoFit.x + h.x * uPhotoFit.z, uPhotoFit.y - (h.y - ${EYE_Y.toFixed(4)}) * uPhotoFit.z);
    return vec2(px.x / uPhotoFit.w, 1.0 - px.y / uPhotoFit.w);
  }
  // how much of this surface the photo saw: facing the front, inside the frame
  float photoW(vec3 hn, vec2 uv) {
    float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
    return smoothstep(0.05, 0.5, hn.z) * inside * uHasPhoto;
  }
  // the key is a spot on the face: the shoulders sink into the dark studio (and with them the
  // edges where the bust is cut off). Head space: an ellipse round the face
  float spotK(vec3 h) {
    float r = length(vec2(h.x / 0.17, (h.y - 0.01) / 0.2));
    return 1.0 - 0.985 * smoothstep(0.62, 1.18, r);
  }
`;

const SKIN_VERT = /* glsl */ `
  uniform mat4 uFitM;
  uniform float uCapR;
  uniform float uCapOn;
  varying vec3 vWorld;
  varying vec3 vN;
  varying vec3 vHead;
  varying vec3 vHeadN;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    // the capsule's glass (axis = world y): the fur collar and the shoulders reach past it.
    // Anything beyond R0 is pressed softly in (like fur against a pane), never past R1
    if (uCapOn > 0.5) {
      float r = length(w.xz);
      float R1 = uCapR - 0.014;
      float R0 = R1 - 0.06;
      if (r > R0) {
        float rr = R0 + (R1 - R0) * (1.0 - exp(-(r - R0) / (R1 - R0)));
        w.xz *= rr / r;
      }
    }
    vWorld = w.xyz;
    vN = normalize(mat3(modelMatrix) * normal);
    vHead = (uFitM * vec4(position, 1.0)).xyz;
    vHeadN = normalize(mat3(uFitM) * normal);
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

// the solid head: the photo where it saw the face, the dark studio + rim light where it did
// not; gone above the scan line, whose cut shows as a glowing laser section
const HEAD_FRAG = /* glsl */ `
  uniform float uScanY;
  uniform float uScanOn;
  uniform vec3 uRim;
  varying vec3 vWorld;
  varying vec3 vN;
  varying vec3 vHead;
  varying vec3 vHeadN;
  ${GLSL_PHOTO}
  void main() {
    vec2 puv = photoUv(vHead);
    vec2 photoDx = dFdx(puv);
    vec2 photoDy = dFdy(puv);
    float above = vWorld.y - uScanY;
    if (uScanOn > 0.5 && above > 0.0) discard;
    if (!gl_FrontFacing) {
      // inside, seen through the cut: a hot section at the line, dark a little below it
      // (the spot's falloff too: no glowing outline of the bust's cut-off bottom)
      vec3 cut = uRim * (exp(above / 0.005) * 1.8 + exp(above / 0.03) * 0.15) * uScanOn * spotK(vHead);
      gl_FragColor = vec4(cut + vec3(0.004, 0.005, 0.006), 0.0);
      return;
    }
    vec3 n = normalize(vN);
    vec3 v = normalize(cameraPosition - vWorld);
    float key = max(dot(n, normalize(vec3(-0.55, 0.55, 0.65))), 0.0);
    float fill = max(dot(n, normalize(vec3(0.7, -0.1, 0.4))), 0.0);
    float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
    vec3 plain = vec3(0.30, 0.205, 0.155) * (0.12 + 0.95 * key + 0.2 * fill) + uRim * rim * 0.8;
    float pw = photoW(normalize(vHeadN), puv);
    vec3 photo = textureGrad(tPhoto, clamp(puv, 0.0, 1.0), photoDx, photoDy).rgb;
    // THE FRINGE. The model's dreads don't fall exactly where the photo's do, so a strand in
    // front of the glasses could pick up the black glass (or a gap) between the photo's white
    // dreads: striped black and white. There it takes the brightest dread nearby on the photo,
    // and never less than a lit white strand. Only in front: up top the roots stay dark
    vec2 ppx = vec2(puv.x, 1.0 - puv.y) * uPhotoFit.w; // photo px
    // over the glass: from just above it to the tips; beside it (the dreads framing the face,
    // past the glass's ends) further down, but not into the fur collar
    float overGlass = smoothstep(380.0, 600.0, ppx.y) * (1.0 - smoothstep(960.0, 1040.0, ppx.y))
      * smoothstep(400.0, 480.0, ppx.x) * (1.0 - smoothstep(1450.0, 1530.0, ppx.x));
    float side = max(1.0 - smoothstep(470.0, 540.0, ppx.x), smoothstep(1380.0, 1450.0, ppx.x))
      * smoothstep(380.0, 600.0, ppx.y) * (1.0 - smoothstep(1080.0, 1160.0, ppx.y))
      * smoothstep(220.0, 300.0, ppx.x) * (1.0 - smoothstep(1700.0, 1780.0, ppx.x));
    float fringe = max(overGlass, side);
    if (fringe > 0.001) {
      vec3 best = photo;
      float bestL = dot(photo, vec3(0.299, 0.587, 0.114));
      for (int i = -4; i <= 4; i++) {
        for (int j = -1; j <= 1; j++) {
          vec2 o = vec2(float(i) * 13.0, float(j) * 18.0) / uPhotoFit.w;
          vec3 c = textureGrad(tPhoto, clamp(puv + o, 0.0, 1.0), photoDx, photoDy).rgb;
          float l = dot(c, vec3(0.299, 0.587, 0.114));
          if (l > bestL) { best = c; bestL = l; }
        }
      }
      vec3 strand = vec3(0.62, 0.68, 0.7) * (0.3 + 0.8 * key + 0.15 * fill);
      photo = mix(photo, max(best * 0.88, strand), fringe);
    }
    vec3 unseen = vec3(0.008, 0.01, 0.012) + uRim * rim * 0.55;
    vec3 col = mix(plain, mix(unseen, photo * 1.3 + uRim * rim * 0.22, pw), uHasPhoto);
    col *= spotK(vHead);
    float band = exp(-pow(above / 0.0035, 2.0)) * uScanOn * spotK(vHead);
    col += uRim * band * 3.5;
    gl_FragColor = vec4(col, 0.0); // (alpha 0: raw, never dithered)
  }
`;

const FRAME_FRAG = /* glsl */ `
  uniform vec3 uRim;
  varying vec3 vWorld;
  varying vec3 vN;
  void main() {
    vec3 n = normalize(vN);
    vec3 v = normalize(cameraPosition - vWorld);
    vec3 h = normalize(normalize(vec3(-0.55, 0.55, 0.65)) + v);
    float spec = pow(max(dot(n, h), 0.0), 60.0);
    float rim = pow(1.0 - max(dot(n, v), 0.0), 2.5);
    vec3 col = vec3(0.012) + vec3(0.9) * spec * 0.8 + uRim * rim * 0.35;
    gl_FragColor = vec4(col, 0.0);
  }
`;

const LENS_VERT = /* glsl */ `
  attribute vec2 aEdge; // x: distance to the glass's edge (model units; Multi's visor only)
  varying vec2 vUv;
  varying vec3 vWorld;
  varying vec3 vN;
  varying float vEdge;
  void main() {
    vUv = uv;
    vEdge = aEdge.x;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    vN = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

// THE LENS. One mapping of the world picture onto the glass, in LENS space:
//  - the world is GLUED to the glass: its centre stays at the camera's anchor (where we
//    started), and uH (metres of glass per unit of the world's NDC) is, at the seam, exactly
//    the patch the camera sees: the frame before, pixel for pixel (uB blends in from the
//    plain screen position over the first few percent). Then uH follows the view (the world
//    holds still on screen) up to its final scale, and stays there: covers all the glass. The world
//    texture holds only the part on the visible glass (uRect; Compositor renders the world
//    camera's frustum narrowed / widened to it), so it stays sharp at every distance
//  - uK -> 1: the convex mirror bends it (edges compressed), it swims a little with the
//    viewing angle (uSwim); past its edge it fades into the dark
//  - a hairline on the shield's polished edge catches the light (vEdge: Multi's visor only)
//  - uBulge (Takt 1, still full-screen): convex glass, chromatic fringes, darker rim
//  - uWorldK: the world fades out of the glass as the head is revealed; what stays is what
//    sunglasses really reflect here: the dark studio, a softbox, the turquoise rim light
const LENS_FRAG = /* glsl */ `
  uniform float uScanY;
  uniform float uScanOn;
  uniform sampler2D tWorld;
  uniform vec2 uRes;
  uniform float uK;
  uniform float uB;
  uniform float uBulge;
  uniform float uWorldK;
  uniform vec2 uH; // lens-space metres per unit of the world's NDC (x, y), set per frame
  uniform vec4 uRect; // the part of the world's NDC the world texture holds (min.xy, max.xy)
  uniform vec2 uAnchorUv; // where the camera starts on the glass: the world's NDC origin is glued here
  uniform vec2 uPlane;
  uniform float uEdgeOn; // 1: vEdge is real (Multi's visor), 0: the code shield
  uniform float uEdgeScale; // model units -> metres
  uniform float uOutline; // 1: cut the glass by the analytic outline (the code-built shield)
  uniform vec2 uSwim;
  uniform float uSide;
  uniform vec3 uRim;
  varying vec2 vUv;
  varying vec3 vWorld;
  varying vec3 vN;
  varying float vEdge;
  ${GLSL_LENS_INSIDE}

  // what the glasses reflect in the studio (world directions)
  vec3 studioEnv(vec3 r) {
    vec3 col = mix(vec3(0.018, 0.026, 0.032), vec3(0.085, 0.105, 0.12), smoothstep(-0.5, 0.9, r.y));
    // the key softbox, high in front, a little to the left: a big soft rectangle. Placed where
    // the glasses really reflect it from the camera's path, so the highlight slides across the
    // glass by itself as the camera arcs round (no timed flash)
    vec3 L = normalize(vec3(-0.27, 0.13, 0.95)); // measured: the final view reflects to (-0.31, -0.06, 0.95)
    vec3 Lx = normalize(cross(vec3(0.0, 1.0, 0.0), L));
    vec3 Ly = cross(L, Lx);
    float a = dot(r, Lx);
    float b = dot(r, Ly);
    float box = (1.0 - smoothstep(0.14, 0.26, abs(a))) * (1.0 - smoothstep(0.035, 0.09, abs(b))) * step(0.0, dot(r, L));
    // a softbox is brighter in the middle, with a soft falloff to its edges
    box *= 0.6 + 0.4 * (1.0 - smoothstep(0.0, 0.2, abs(a)));
    col += vec3(0.95, 0.97, 1.0) * box * 0.32;
    // a long strip light overhead, in front: the clean highlight line along the visor's upper
    // part (where the glass turns up), sliding as the camera moves
    float el = r.y;
    float strip0 = (1.0 - smoothstep(0.012, 0.03, abs(el - 0.42))) * smoothstep(0.2, 0.5, r.z) * (1.0 - smoothstep(0.35, 0.6, abs(r.x)));
    col += vec3(0.85, 0.9, 0.95) * strip0 * 0.55;
    // the big diffuser over the set: the upper part of the glass (turning up) goes a soft grey,
    // as on the photo
    col += vec3(0.07, 0.078, 0.085) * smoothstep(0.05, 0.55, el) * smoothstep(-0.2, 0.4, r.z);
    // the turquoise rim light, a tall strip behind to the right
    vec3 R2 = normalize(vec3(0.85, 0.1, -0.5));
    vec3 R2x = normalize(cross(vec3(0.0, 1.0, 0.0), R2));
    float strip = (1.0 - smoothstep(0.05, 0.1, abs(dot(r, R2x)))) * smoothstep(0.6, 0.85, dot(r, R2));
    col += uRim * strip * 0.9;
    return col;
  }

  vec3 sampleWorld(vec2 uv, float ca) {
    vec2 c = uv - 0.5;
    vec3 col = vec3(
      texture2D(tWorld, clamp(0.5 + c * (1.0 + ca), 0.001, 0.999)).r,
      texture2D(tWorld, clamp(uv, 0.001, 0.999)).g,
      texture2D(tWorld, clamp(0.5 + c * (1.0 - ca), 0.001, 0.999)).b
    );
    // past the picture's edge the reflection fades into the dark (never a framed postcard)
    vec2 out2 = max(-uv, uv - 1.0);
    float outside = max(out2.x, out2.y);
    return col * (1.0 - smoothstep(0.0, 0.12, outside));
  }

  void main() {
    if (uOutline > 0.5 && lensInside(vUv, uSide) > 1.0) discard;
    // the scan takes the glass too (above the line it is dots, like the head)
    float above = vWorld.y - uScanY;
    if (uScanOn > 0.5 && above > 0.0) discard;
    float aspect = uRes.x / uRes.y;
    vec2 suv = gl_FragCoord.xy / uRes;

    // the world on the glass: glued to it, its centre (NDC 0) at the camera's anchor, uH metres
    // per NDC unit (grows slowly: the reflection zooms out, it never slides about)
    vec2 nw = (vUv - uAnchorUv) * uPlane / uH;
    // convex mirror: the edges of the glass squeeze it towards the anchor; it swims with the angle
    vec2 rn = (vUv - 0.5) * 2.0;
    nw = nw * (1.0 - 0.18 * uK * dot(rn, rn)) + uSwim;
    // the first few percent: the plain screen position (where both agree)
    vec2 nd = mix(suv * 2.0 - 1.0, nw, uB);

    // Takt 1: convex glass bulge round the middle of the screen (= the anchor)
    vec2 pc = nd * 0.5 * vec2(aspect, 1.0);
    float r2 = dot(pc, pc);
    float bulge = uBulge * (1.0 - uK);
    nd *= 1.0 - bulge * 0.28 * r2;
    // NDC -> the world texture, which holds only the part of the world on the visible glass
    vec2 uv = (nd - uRect.xy) / (uRect.zw - uRect.xy);
    float ca = bulge * 0.006 * r2 * 2.0 + uK * 0.004 * dot(rn, rn);
    vec3 world = sampleWorld(uv, ca);

    // the glass: dark tint, reflectivity rising to the rim (fresnel)
    vec3 v = normalize(cameraPosition - vWorld);
    vec3 n = normalize(vN);
    float ndv = abs(dot(n, v));
    float fres = 0.32 + 0.68 * pow(1.0 - ndv, 4.0);
    vec3 r = reflect(-v, n * sign(dot(n, v)));
    float glassK = max(uBulge * 0.5, uK);
    vec3 refl = world * uWorldK + studioEnv(r) * max(uK, uBulge * 0.35);
    vec3 glass = vec3(0.008, 0.011, 0.014) + refl * mix(0.84, 1.0, fres);
    // the polished edge of the shield: a hairline that catches the studio's light
    float e = vEdge * uEdgeScale;
    float bevel = uEdgeOn * (1.0 - smoothstep(0.0003, 0.0016, e));
    vec3 rb = normalize(r + vec3(0.0, 0.25, 0.0)); // an edge faces every way: it finds the overhead light
    glass += bevel * uK * (studioEnv(rb) * 1.6 + vec3(0.05, 0.06, 0.065) + uRim * 0.12 * (1.0 - ndv));
    vec3 col = mix(world, glass, glassK);
    col += uRim * exp(-pow(above / 0.0035, 2.0)) * 2.5 * uScanOn;
    // Takt 1: gentle rim vignette (softened so the glass transition never crushes to a black frame)
    float svig = smoothstep(0.55, 1.15, length((suv - 0.5) * vec2(aspect, 1.0)) * 1.15) * uBulge * (1.0 - uK);
    // after: the real rim of the lens
    float lvig = smoothstep(0.62, 1.0, length(rn) * 0.85) * uK;
    col *= 1.0 - svig * 0.48 - lvig * 0.28;
    gl_FragColor = vec4(col, 0.0); // (raw: the glass and its reflection are never dithered)
  }
`;

// GPGPU-driven living particles: positions + velocities come from ping-pong FBOs (particleSim.js)
// Features: photo-projected Multi portrait, optical depth-of-field bokeh, kinetic HDR velocity glow,
// and seamless laser-scan birth behind uScanY.
const DOTS_VERT = /* glsl */ `
  attribute vec2 aSimUv;
  uniform sampler2D tSimPos;
  uniform sampler2D tSimVel;
  uniform sampler2D tTarget0; // xyz = head-space metres, w = rnd
  uniform sampler2D tTarget1; // w = pad feature mask
  uniform sampler2D tTarget2; // xy = flat vinyl coords, w = radius (m)
  uniform sampler2D tTarget4; // xyz = box local metres, w = edgeMask
  uniform sampler2D tMeta;    // xyz = head-space normal, w = isVisor
  ${GLSL_PHOTO}
  uniform float uScanY;
  uniform float uScanOn;
  uniform float uTime;
  uniform float uDpr;
  uniform float uPx;
  uniform vec3 uRim;
  uniform float uMorph; // 0 head, 1 pad, 2 vinyl, 3 YFL logo, 4 LOST MEDIA box
  uniform vec3 uShapeC;
  uniform float uSpin;
  uniform vec3 uLabelCol; // the vinyl's label: Nowa Fala's colour (without the cover picture)
  uniform sampler2D tLabel; // the Nowa Fala cover, on the label
  uniform float uHasLabel;
  uniform float uWide; // the clinic's wide shot: the shapes step back into the room
  uniform float uAudio; // 0..1 smoothed audio breath (subtle cinematic dot density/glow pulse)
  varying vec3 vCol;
  varying float vA;
  varying float vMacroLight;
  varying float vEnergy;

  vec3 shapeCol(float i, vec3 headCol, float rnd, float padFeat, vec4 d2, float boxEdge) {
    if (i < 0.5) return headCol;
    float tone = 0.58 + 0.68 * fract(rnd * 17.0);
    if (i < 1.5) {
      // the pad: dark moody studio lighting (sits inside the Clinic capsule instead of glowing white)
      float t2 = 0.80 + 0.28 * fract(rnd * 17.0);
      if (padFeat > 1.5) return vec3(0.86, 0.24, 0.20) * (0.36 + 0.58 * (padFeat - 2.0)) * t2;
      return vec3(0.56, 0.68, 0.74) * (0.08 + 0.56 * padFeat) * t2;
    }
    if (i < 2.5) {
      float r = d2.w;
      // grooves catch the overhead light in a clean specular band while the disc spins
      float sheen = pow(abs(cos(atan(d2.y, d2.x) + uSpin - 0.8)), 14.0);
      // the vinyl: dark teal grooves, a cool sheen; the label is the Nowa Fala cover
      vec3 grooves = vec3(0.10, 0.17, 0.20) * tone + vec3(0.46, 0.72, 0.80) * sheen * 0.72;
      vec3 label = uHasLabel > 0.5
        ? texture2D(tLabel, clamp(d2.xy / 0.0964 + 0.5, 0.0, 1.0)).rgb * (0.78 + 0.18 * fract(rnd * 11.0))
        : uLabelCol * (0.65 + 0.38 * fract(rnd * 11.0));
      return r < 0.0482 ? label : grooves;
    }
    if (i < 3.5) {
      // YFL logo: brushed dark architectural steel-teal (matches Clinic ribs & glass, never chalky white!)
      return vec3(0.38, 0.50, 0.56) * (0.68 + 0.36 * fract(rnd * 17.0));
    }
    // S7 LOST MEDIA Collector's Box: obsidian archival body + crisp luminous edges/frame
    vec3 boxBody = vec3(0.18, 0.24, 0.28) * tone;
    vec3 boxRimCol = mix(vec3(0.90, 0.96, 1.0), uRim * 1.45, 0.55);
    return mix(boxBody, boxRimCol, smoothstep(0.2, 0.9, boxEdge));
  }

  void main() {
    vec4 posData = texture2D(tSimPos, aSimUv);
    vec4 velData = texture2D(tSimVel, aSimUv);
    vec4 d0 = texture2D(tTarget0, aSimUv);
    vec4 d1 = texture2D(tTarget1, aSimUv);
    vec4 d2 = texture2D(tTarget2, aSimUv);
    vec4 d4 = texture2D(tTarget4, aSimUv);
    vec4 meta = texture2D(tMeta, aSimUv);

    vec3 hp = d0.xyz;
    float rnd = d0.w;
    vec3 hn = normalize(meta.xyz + vec3(0.0, 0.0, 1e-4));
    float isVisor = meta.w;
    float life = posData.w;
    float speed = length(velData.xyz);
    float energy = clamp(velData.w, 0.0, 1.0);

    // Chapter blend (0 head -> 1 pad -> 2 vinyl -> 3 YFL -> 4 LOST MEDIA box)
    float m = clamp(uMorph, 0.0, 4.0);
    float seg = min(floor(m), 3.0);
    float wave = clamp(rnd * 0.65 + (0.22 - hp.y) * 0.85, 0.0, 1.0);
    float lt = smoothstep(0.0, 1.0, clamp((m - seg - wave * 0.44) / 0.56, 0.0, 1.0));
    float fly = sin(3.14159265 * lt);
    float headK = seg < 0.5 ? 1.0 - lt : 0.0;
    float shapeK = 1.0 - headK;

    float above = hp.y - uScanY;
    float shown = uScanOn > 0.5 ? smoothstep(0.0, 0.004, above) * smoothstep(0.0, 0.04, life + 0.02) : 0.0;

    vec4 w = modelMatrix * vec4(posData.xyz, 1.0);
    vec3 nW = normalize(mat3(modelMatrix) * hn);
    vec4 mv = viewMatrix * w;
    gl_Position = projectionMatrix * mv;

    vec3 v = normalize(cameraPosition - w.xyz);
    float facing = dot(nW, v);
    // Keep the head portrait a single unified front-facing layer during cursor interaction:
    // back-faces reveal only when morphing into 3D shapes (shapeK / fly), never popping a ghost layer on hover/stir.
    float backVis = mix(smoothstep(-0.18, 0.22, facing), 1.0, max(shapeK, fly));
    shown *= backVis;

    // Igloo Inc sculptural micro-sphere sizing: crisp uniform physical beads (no messy blurry bokeh blobs!),
    // with true perspective scaling and a subtle kinetic breath when stirred or morphing.
    float audioBreath = 1.0 + uAudio * (0.06 + 0.05 * sin(hp.y * 18.0 + uTime * 2.4));
    float sizeScale = (0.86 + 0.28 * rnd) * (1.0 + energy * 0.14 + fly * 0.08) * audioBreath;
    gl_PointSize = clamp(uPx * uDpr * sizeScale * (0.95 / max(-mv.z, 0.05)), 1.6 * uDpr, 28.0 * uDpr) * step(0.05, shown);

    // Macro-shape wrap-diffuse + bounce lighting (exact Igloo wrap=0.25, bounce=0.10 formula!)
    vec3 lightDir = normalize(vec3(-0.55, 0.65, 0.52));
    float dp = dot(nW, lightDir);
    float wrapDiff = max(0.0, (dp + 0.25) / 1.25) + max(0.0, -dp) * 0.12;
    float key = max(dp, 0.0);
    float rim = pow(1.0 - max(facing, 0.0), 2.5);
    vec3 teal = vec3(0.14, 0.24, 0.29) * (0.36 + 0.88 * wrapDiff) + vec3(0.76, 0.86, 0.92) * key * key * 0.30 + uRim * rim * 0.68;

    vec2 puv = photoUv(hp);
    float pw = photoW(hn, puv);
    vec3 photo = texture2D(tPhoto, clamp(puv, 0.0, 1.0)).rgb;
    vec3 skinCol = mix(teal, photo * 2.85 + vec3(0.02, 0.036, 0.046) + uRim * rim * 0.42, pw);
    skinCol = max(skinCol, teal * 0.48);

    // Balenciaga shield visor reads as dark sculpted obsidian glass with crisp highlight edge
    vec3 visorCol = vec3(0.032, 0.048, 0.062) + vec3(0.80, 0.92, 0.98) * pow(key, 5.0) * 0.72 + uRim * rim * 0.92;
    visorCol = mix(visorCol, photo * 1.4 + uRim * rim * 0.52, pw * 0.40);
    vec3 headCol = mix(skinCol, visorCol, isVisor) * spotK(hp);

    vCol = mix(shapeCol(seg, headCol, rnd, d1.w, d2, d4.w), shapeCol(seg + 1.0, headCol, rnd, d1.w, d2, d4.w), lt);

    // Real 3D Clinic capsule lighting gradient across ALL shapes (top-left overhead strip -> deep dark
    // bottom-right shadow & depth falloff), so YFL / Pad / Vinyl sit physically INSIDE the dark glass room!
    vec3 relPos = posData.xyz - uShapeC;
    float capLight = clamp(0.46 + dot(normalize(relPos + vec3(0.0, 0.0, 0.08)), lightDir) * 0.42 + relPos.z * 2.2, 0.16, 1.0);
    float shapeShade = mix(1.0, 0.42 + 0.68 * capLight, shapeK);
    vCol *= shapeShade;

    // Kinetic velocity energy (passed to fragment for Igloo velocity flash + motion-blur alpha)
    float kineticGlow = clamp(energy * 0.85 + smoothstep(0.18, 0.95, speed) * 0.55, 0.0, 1.25);
    vCol *= 1.0 + uAudio * 0.08;
    vCol = min(vCol, vec3(1.02));
    vCol *= 1.0 - 0.14 * uWide;

    // Laser scan birth flare (S6 head)
    float scanBand = exp(-pow(above / 0.009, 2.0)) * uScanOn * spotK(hp);
    float birthFlare = (1.0 - smoothstep(0.0, 0.55, life)) * uScanOn * spotK(hp);
    vCol += uRim * (scanBand * 1.65 + birthFlare * 0.55);

    vA = shown;
    vMacroLight = mix(wrapDiff, capLight, shapeK);
    vEnergy = kineticGlow;
  }
`;

// Igloo Inc 3D micro-sphere impostor shader tuned to LOST MEDIA dark Clinic environment:
// Deep obsidian shadow hemisphere + muted cool steel-teal lit side + subtle wet-glass specular +
// Clinic turquoise rim light matching the glass capsule walls behind it.
const DOTS_FRAG = /* glsl */ `
  uniform vec3 uRim;
  varying vec3 vCol;
  varying float vA;
  varying float vMacroLight;
  varying float vEnergy;
  void main() {
    vec2 uv = gl_PointCoord * 2.0 - 1.0;
    float r2 = dot(uv, uv);
    if (r2 > 1.0 || vA < 0.06) discard;

    // Crisp anti-aliased sphere edge
    float edge = 1.0 - smoothstep(0.76, 1.0, r2);

    // True 3D sphere normal per pixel (top-left Clinic studio key light)
    vec3 spN = vec3(uv.x, -uv.y, sqrt(max(0.0, 1.0 - r2)));
    vec3 keyDir = normalize(vec3(-0.55, 0.65, 0.52));
    vec3 rimDir = normalize(vec3(0.78, 0.18, -0.35));

    float spDiff = max(0.0, dot(spN, keyDir));
    vec3 halfVec = normalize(keyDir + vec3(0.0, 0.0, 1.0));
    float spSpec = pow(max(0.0, dot(spN, halfVec)), 32.0);
    float spRim = pow(1.0 - spN.z, 2.8) * max(0.0, dot(spN, rimDir) + 0.25);

    // Deep obsidian Clinic shadow hemisphere -> cool steel-tinted lit side (no chalky white!)
    vec3 darkSide = vCol * 0.13 + vec3(0.004, 0.010, 0.014);
    vec3 litSide = vCol * vec3(0.92, 0.99, 1.04);
    float ramp = clamp(spDiff * (0.45 + 0.55 * vMacroLight) + 0.08 * vMacroLight, 0.0, 1.0);
    vec3 col = mix(darkSide, litSide, ramp);

    // Subtle dark-glass specular glint + Clinic turquoise capsule rim light
    col += vec3(0.68, 0.86, 0.94) * spSpec * (0.12 + 0.18 * vMacroLight);
    col += uRim * spRim * 0.44 * (0.45 + 0.55 * vMacroLight);

    // Igloo velocity color flash: fast-moving spheres flash luminous LOST MEDIA cyan-silver
    float velK = pow(clamp(vEnergy * 0.78, 0.0, 1.0), 1.6);
    vec3 fastCol = mix(uRim * 1.35, vec3(0.74, 0.90, 0.96), 0.35);
    col = mix(col, fastCol, velK * 0.72);
    col *= 1.0 + velK * 0.25;

    // Igloo "poor man's motion blur": fast flung beads soften slightly then snap solid at rest
    float motionAlpha = mix(1.0, 0.62, clamp(velK * 0.9, 0.0, 1.0));
    gl_FragColor = vec4(clamp(col, 0.0, 1.18), clamp(vA * edge * motionAlpha, 0.0, 1.0));
  }
`;

const BACK_FRAG = /* glsl */ `
  uniform vec3 uRim;
  varying vec2 vUv;
  void main() {
    vec2 c = vUv - vec2(0.55, 0.55);
    float glow = exp(-dot(c, c) * 7.0);
    vec3 col = vec3(0.006, 0.008, 0.01) + uRim * glow * 0.05;
    gl_FragColor = vec4(col, 1.0);
  }
`;

// the packing, in the studio's Worker (studioWorker.js); rejects where there is none
function prepOffThread(headGeo, visorGeo, fitMat, count, mask, pad) {
  // copies (the geometry keeps its own arrays), handed over without a second copy
  const pack = (g) =>
    g && {
      pos: g.getAttribute('position').array.slice(),
      nor: g.getAttribute('aNormal').array.slice(),
      rnd: g.getAttribute('aRnd')?.array.slice()
    };
  const head = pack(headGeo);
  const visor = pack(visorGeo);
  const transfer = [head, visor].flatMap((x) => (x ? [x.pos.buffer, x.nor.buffer, ...(x.rnd ? [x.rnd.buffer] : [])] : []));
  return callStudioWorker('targets', { count, head, visor, fit: fitMat.toArray(), mask, pad }, transfer);
}

// ---------------- the dots: sampled on the head's surface ----------------
function sampleDots(meshes, count) {
  const pos = new Float32Array(count * 3);
  const nor = new Float32Array(count * 3);
  const rnd = new Float32Array(count);
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  // split by area (roughly): most on the head
  const shares = [0.86, 0.14];
  let k = 0;
  meshes.forEach((m, i) => {
    const sampler = new MeshSurfaceSampler(m).build();
    const nThis = i === meshes.length - 1 ? count - k : Math.round(count * shares[i]);
    for (let j = 0; j < nThis; j++, k++) {
      sampler.sample(p, n);
      pos.set([p.x, p.y, p.z], k * 3);
      nor.set([n.x, n.y, n.z], k * 3);
      rnd[k] = Math.random();
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aNormal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('aRnd', new THREE.BufferAttribute(rnd, 1));
  return g;
}

const _lens = new THREE.Vector3();
const _n = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _pivot = new THREE.Vector3();
const _right = new THREE.Vector3();
const _toCam = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _ndc = new THREE.Vector2();
const _invHead = new THREE.Matrix4();
const _rayO = new THREE.Vector3();
const _rayD = new THREE.Vector3();
const _hit = new THREE.Vector3();
const _swipeRaw = new THREE.Vector3();
const _fitMat = new THREE.Matrix4();
const _fitPos = new THREE.Vector3();
const _fitQuat = new THREE.Quaternion();
const _fitEuler = new THREE.Euler();
const _fitScale = new THREE.Vector3();
const _atriumCam = new THREE.Vector3();
const _atriumPivot = new THREE.Vector3();
const _wideCam = new THREE.Vector3();
const _wideLook = new THREE.Vector3();
const _camK1 = new THREE.Vector3();
const _camK2 = new THREE.Vector3();
const _camK3 = new THREE.Vector3();
const _camK4 = new THREE.Vector3();
const _lookK1 = new THREE.Vector3();
const _lookK2 = new THREE.Vector3();
const _lookK3 = new THREE.Vector3();
const _lookK4 = new THREE.Vector3();
// Zero-allocation centripetal Catmull-Rom 3D splines: camera sweeps through every keyframe
// (Atrium -> slab edge -> close over the LOST MEDIA cover -> continuous pullback) with ZERO stop!
const _camCurve = new THREE.CatmullRomCurve3([_atriumCam, _camK1, _camK2, _camK3, _camK4], false, 'centripetal');
const _lookCurve = new THREE.CatmullRomCurve3([_atriumPivot, _lookK1, _lookK2, _lookK3, _lookK4], false, 'centripetal');

export default function Studio({ state }) {
  const { gl, size } = useThree();
  const studio = useMemo(() => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(50, 1, 0.002, 85);
    return { scene, camera };
  }, []);
  const headGroup = useRef();
  const studioState = useRef({ cloudEnergy: 0 });
  const follow = useRef({
    u: 0, v: 0, h: 0, hv: 0, journey: 0, journeyV: 0, yaw: 0, pitch: 0, m: 0, mv: 0, w: 0, wv: 0,
    cx: 0, cy: 0, pointerSeen: false, cursorOn: 0, cursorSpd: 0,
    hasHit: false, prevHit: new THREE.Vector3(), swipeVel: new THREE.Vector3()
  });
  const raycaster = useMemo(() => new THREE.Raycaster(), []);

  // GPGPU ping-pong particle physics engine (sized by the GPU: see SIM_SIZE_*)
  const isTouch = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
  const simSize = isTouch ? SIM_SIZE_MOBILE : gpuClass(gl).integrated ? SIM_SIZE_INTEGRATED : SIM_SIZE_DESKTOP;
  const sim = useMemo(() => createParticleSim(gl, simSize), [gl, simSize]);
  useEffect(() => {
    state.current.simCount = simSize * simSize; // (for the ?perf read-out)
  }, [state, simSize]);
  const simNeedsReset = useRef(true);
  useEffect(() => () => sim?.dispose(), [sim]);

  // the cursor stirs the particle cloud (a mouse only: on a touch screen a finger is a scroll,
  // so the head is left alone there)
  useEffect(() => {
    if (state.current.touch) return undefined;
    const onMove = () => {
      follow.current.pointerSeen = true;
    };
    const onLeave = () => {
      follow.current.pointerSeen = false;
    };
    window.addEventListener('mousemove', onMove, { passive: true });
    document.documentElement.addEventListener('mouseleave', onLeave, { passive: true });
    window.addEventListener('blur', onLeave, { passive: true });
    return () => {
      window.removeEventListener('mousemove', onMove);
      document.documentElement.removeEventListener('mouseleave', onLeave);
      window.removeEventListener('blur', onLeave);
    };
  }, [state]);

  // THE REAL HEAD, and only the real head: there is no stand-in. A failed download (a dropped
  // connection: "Failed to fetch") is tried again, a little later each time, until it is in;
  // until then the studio shows no head at all (it is long out of sight then: the head is
  // fetched from the first seconds after PLAY, the reveal is minutes of scrolling away)
  const [asset, setAsset] = useState(null);
  const fitRef = useRef();
  const scanRange = useRef([HEAD_TOP + 0.01, HEAD_BOTTOM - 0.01]);
  const glassBottom = useRef(-1); // the glass's lowest point (head space): once the scan is past it, no reflection
  useEffect(() => {
    let live = true;
    let timer = 0;
    let attempt = 0;
    const report = (a) => {
      // ?perf (dev): every attempt in the dev server's log
      if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('perf')) {
        fetch('/__perf', { method: 'POST', body: JSON.stringify({ kind: 'head', real: !!a, attempt, err: a ? undefined : window.__headErr }) }).catch(() => {});
      }
    };
    const tryLoad = () => {
      attempt++;
      loadHeadAsset(undefined, simSize * simSize).then((a) => {
        if (!live) {
          a?.head?.dispose?.();
          a?.visor?.dispose?.();
          a?.dots?.dispose?.();
          a?.photo?.dispose?.();
          return;
        }
        report(a);
        if (a) setAsset(a);
        // 1, 2, 4, 8 s, then every 8 s
        else timer = setTimeout(tryLoad, Math.min(1000 * 2 ** (attempt - 1), 8000));
      });
    };
    tryLoad();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [simSize]);

  const mats = useMemo(() => {
    const rim = { value: RIM };
    const scan = { uScanY: { value: HEAD_TOP }, uScanOn: { value: 0 } };
    // shared by the solid head and the dots
    const photo = {
      tPhoto: { value: null },
      uHasPhoto: { value: 0 },
      uPhotoFit: { value: new THREE.Vector4(PHOTO_FIT.cx, PHOTO_FIT.cy, PHOTO_FIT.k, PHOTO_FIT.size) },
      uFitM: { value: new THREE.Matrix4() }
    };
    return {
      photo,
      scan,
      head: new THREE.ShaderMaterial({
        vertexShader: SKIN_VERT,
        fragmentShader: HEAD_FRAG,
        side: THREE.DoubleSide,
        uniforms: { ...scan, ...photo, uRim: rim, uCapR: { value: CAP_R }, uCapOn: { value: 0 } }
      }),
      frame: new THREE.ShaderMaterial({ vertexShader: HEAD_VERT, fragmentShader: FRAME_FRAG, uniforms: { uRim: rim } }),
      // shared by both lenses (each gets its own uSide)
      lensU: {
        tWorld: { value: null },
        uRes: { value: new THREE.Vector2(1, 1) },
        uK: { value: 0 },
        uB: { value: 0 },
        uBulge: { value: 0 },
        uWorldK: { value: 1 },
        uH: { value: new THREE.Vector2(0.004, 0.004) },
        uRect: { value: new THREE.Vector4(-1, -1, 1, 1) },
        uPlane: { value: LENS_PLANE.clone() },
        uAnchorUv: { value: new THREE.Vector2(0.5, 0.5) },
        uSwim: { value: new THREE.Vector2() },
        uRim: rim
      },
      dots: new THREE.ShaderMaterial({
        vertexShader: DOTS_VERT,
        fragmentShader: DOTS_FRAG,
        transparent: true,
        depthTest: true,
        depthWrite: true, // Igloo Inc 3D sphere occlusion: foreground beads physically occlude background beads!
        // colour: normal; alpha: every dot marks its pixels raw (alpha 0), so the compositor
        // never dithers them over the clinic (a share-based alpha made faint, out-of-focus
        // dots flicker between raw and dithered)
        blending: THREE.CustomBlending,
        blendEquation: THREE.AddEquation,
        blendSrc: THREE.SrcAlphaFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendEquationAlpha: THREE.AddEquation,
        blendSrcAlpha: THREE.ZeroFactor,
        blendDstAlpha: THREE.ZeroFactor,
        uniforms: {
          ...scan,
          ...photo,
          tSimPos: { value: sim?.posTex ?? null },
          tSimVel: { value: sim?.velTex ?? null },
          tTarget0: { value: sim?.textures.tTarget0 ?? null },
          tTarget1: { value: sim?.textures.tTarget1 ?? null },
          tTarget2: { value: sim?.textures.tTarget2 ?? null },
          tTarget4: { value: sim?.textures.tTarget4 ?? null },
          tMeta: { value: sim?.textures.tMeta ?? null },
          uTime: { value: 0 },
          uDpr: { value: 1 },
          uPx: { value: DOT_PX[simSize] }, // (smaller dots, many more of them: the face reads)
          uMorph: { value: 0 },
          uShapeC: { value: SHAPE_CENTER.clone() },
          uSpin: { value: 0 },
          uLabelCol: { value: new THREE.Vector3(0.92, 0.56, 0.5) },
          tLabel: { value: null },
          uWide: { value: 0 },
          uHasLabel: { value: 0 },
          uAudio: { value: 0 },
          uRim: rim
        }
      }),
      back: new THREE.ShaderMaterial({
        vertexShader: LENS_VERT,
        fragmentShader: BACK_FRAG,
        depthWrite: false,
        uniforms: { uRim: rim }
      })
    };
  }, [sim, simSize]);

  const glasses = useMemo(
    () =>
      makeGlasses(mats.frame, (side) => {
        const m = new THREE.ShaderMaterial({
          vertexShader: LENS_VERT,
          fragmentShader: LENS_FRAG,
          side: THREE.DoubleSide,
          uniforms: { ...mats.lensU, ...mats.scan, uSide: { value: side }, uOutline: { value: 1 }, uEdgeOn: { value: 0 }, uEdgeScale: { value: 1 } }
        });
        return m;
      }),
    [mats]
  );
  // the code-built shield's lowest point (head space; the group is not mounted yet, so its
  // world box is its box in the head group), for the scan's "past the glass" test below
  const codeGlassBottom = useMemo(() => {
    glasses.group.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(glasses.group);
    return b.isEmpty() ? -1 : b.min.y;
  }, [glasses]);
  // place it on the head (HEAD_FIT), and scan from its top to its bottom
  useEffect(() => {
    const g = fitRef.current;
    if (!g) return undefined; // (no head yet: nothing to fit)
    const apply = () => {
      const f = HEAD_FIT;
      g.scale.setScalar(f.scale);
      g.position.fromArray(f.position);
      g.rotation.set(f.rotation[0], f.rotation[1], f.rotation[2]);
      g.updateMatrix();
      mats.photo.uFitM.value.copy(g.matrix);
      mats.photo.tPhoto.value = asset?.photo ?? null;
      mats.photo.uHasPhoto.value = asset?.photo ? 1 : 0;
      if (asset) {
        asset.head.computeBoundingBox();
        const box = asset.head.boundingBox.clone().applyMatrix4(g.matrix);
        scanRange.current = [box.max.y + 0.005, box.min.y - 0.005];
        if (asset.visor) {
          asset.visor.computeBoundingBox();
          glassBottom.current = asset.visor.boundingBox.clone().applyMatrix4(g.matrix).min.y;
        }
      } else {
        scanRange.current = [HEAD_TOP + 0.01, HEAD_BOTTOM - 0.01];
      }
      // (the visor is the lens only with its anchor info; otherwise the code shield is)
      if (!asset?.visor) glassBottom.current = codeGlassBottom;
    };
    apply();
    if (import.meta.env.DEV) {
      window.__headFit = HEAD_FIT;
      window.__photoFit = PHOTO_FIT;
      window.__applyHeadFit = apply;
    }
    return undefined;
  }, [asset, mats, codeGlassBottom]);

  // the glass as dots too (the scan takes it like the rest of the head): sampled on the visor
  const visorDots = useMemo(() => (asset?.visor ? sampleDots([new THREE.Mesh(asset.visor)], VISOR_POINTS) : null), [asset]);
  useEffect(() => () => visorDots?.dispose(), [visorDots]);

  // Multi's own visor (cut out of the model) as the lens: its material, the camera's anchor on
  // it (from the script's measurements, model units -> the fit), its size in lens space
  const visorAnchor = useRef();
  const visorMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: LENS_VERT,
        fragmentShader: LENS_FRAG,
        side: THREE.DoubleSide,
        uniforms: { ...mats.lensU, ...mats.scan, uSide: { value: 0 }, uOutline: { value: 0 }, uEdgeOn: { value: 1 }, uEdgeScale: { value: HEAD_FIT.scale } }
      }),
    [mats]
  );
  useEffect(() => () => visorMat.dispose(), [visorMat]);
  useEffect(() => {
    const info = asset?.visorInfo;
    const a = visorAnchor.current;
    if (asset?.visor && !asset.visor.getAttribute('aEdge')) {
      const e = asset.visor.getAttribute('uv1');
      asset.visor.setAttribute('aEdge', e ?? new THREE.BufferAttribute(new Float32Array(asset.visor.getAttribute('position').count * 2).fill(1), 2));
    }
    if (asset?.visor && info && a) {
      a.position.fromArray(info.anchor);
      a.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3().fromArray(info.normal).normalize());
      mats.lensU.uPlane.value.set(info.size[0] * HEAD_FIT.scale, info.size[1] * HEAD_FIT.scale);
      mats.lensU.uAnchorUv.value.fromArray(info.anchorUv);
    } else {
      mats.lensU.uPlane.value.copy(LENS_PLANE);
      mats.lensU.uAnchorUv.value.set(0.5, 0.5);
    }
  }, [asset, mats]);

  // "O MNIE": every dot's place in each chapter's shape, as attributes of the dot clouds (the
  // head's and the glass's). The shapes are built in metres round the middle of
  // the face, then brought into the fit group's units. Rebuilt once the logo picture is in.
  const [logoImg, setLogoImg] = useState(null);
  const [logoTried, setLogoTried] = useState(false);
  // the clinic round the capsule (and the real pad's dots): see clinicAsset.js
  const [clinic, setClinic] = useState(null);
  const [clinicTried, setClinicTried] = useState(false);
  useEffect(() => {
    let live = true;
    loadClinicAsset().then((c) => {
      if (!live) return;
      setClinic(c);
      setClinicTried(true);
    });
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    const im = new Image();
    im.onload = () => {
      setLogoImg(im);
      setLogoTried(true);
    };
    im.onerror = () => setLogoTried(true);
    im.src = logoUrl;
  }, []);
  useEffect(() => {
    // Wait until both the head asset and YFL logo have settled so the 65k-particle
    // packing + shape sampling + GPGPU warmup only runs ONCE (during the preloader).
    if (!asset || !logoTried || !clinicTried) return;
    if (!sim) {
      state.current.studioPrep = (state.current.studioPrep ?? 0) + 1;
      return;
    }
    const f = HEAD_FIT;
    _fitPos.fromArray(f.position);
    _fitEuler.set(f.rotation[0], f.rotation[1], f.rotation[2]);
    _fitQuat.setFromEuler(_fitEuler);
    _fitScale.setScalar(f.scale);
    _fitMat.compose(_fitPos, _fitQuat, _fitScale);

    const srcHead = asset.dots;
    const srcVisor = visorDots;
    const count = sim.count;
    let live = true;
    // the head's packing and the shapes (~0.5 s of maths) are worked out in a Worker, the hero
    // keeps playing; without one, right here as before. The same code (studioTargets.js) on the
    // same inputs: the same dots either way
    const pad = clinic?.pad ?? null;
    const ready = prepOffThread(srcHead, srcVisor, _fitMat, count, logoImg ? logoMask(logoImg) : null, pad).catch(() =>
      buildStudioTargets(srcHead, srcVisor, _fitMat, count, logoImg, pad)
    );
    ready.then(async ({ target0, target1, target2, target3, meta }) => {
      if (!live) return;
      mats.dots.uniforms.tLabel.value = clinic?.label ?? null;
      mats.dots.uniforms.uHasLabel.value = clinic?.label ? 1 : 0;

      sim.setTargetData(0, target0);
      sim.setTargetData(1, target1);
      sim.setTargetData(2, target2);
      sim.setTargetData(3, target3);
      sim.setTargetData(4, meta);

      // Warm up the GPGPU simulation (0 hitches mid-scroll) once its shaders, compiled in the
      // background since the sim was made, are ready: the first step no longer compiles them here
      await sim.ready;
      if (!live) return;
      sim.shared.uScanY.value = scanRange.current[0];
      sim.shared.uScanOn.value = 0;
      sim.shared.uMorph.value = 0;
      sim.step(gl, 1 / 60, true);
      mats.dots.uniforms.tSimPos.value = sim.posTex;
      mats.dots.uniforms.tSimVel.value = sim.velTex;
      simNeedsReset.current = true;

      // the studio is complete (its head, if there is one, and the shapes): the Compositor may
      // warm it up (compile + upload) now; each new version is warmed again
      state.current.studioPrep = (state.current.studioPrep ?? 0) + 1;
    });
    return () => {
      live = false;
    };
  }, [sim, gl, asset, visorDots, logoImg, logoTried, clinic, clinicTried, mats, state]);

  // hand the scene + camera + lens uniforms to the Compositor
  useEffect(() => {
    const s = state.current;
    s.studio = studio;
    s.studioLensU = mats.lensU;
    return () => {
      if (s.studio === studio) s.studio = null;
      if (s.studioLensU === mats.lensU) s.studioLensU = null;
    };
  }, [state, studio, mats]);

  useEffect(
    () => () => {
      asset?.head?.dispose?.();
      asset?.visor?.dispose?.();
      asset?.dots?.dispose?.();
    },
    [asset]
  );

  useEffect(
    () => () => {
      Object.values(mats).forEach((m) => m.dispose?.());
      mats.photo.tPhoto.value?.dispose();
      glasses.group.traverse((o) => o.material?.uniforms?.uSide && o.material.dispose());
      glasses.dispose();
    },
    [mats, glasses]
  );

  const buf = useMemo(() => new THREE.Vector2(), []);

  const wasOn = useRef(false);

  useFrame((frame, dt) => {
    const s = state.current;
    if (!s.studioOn || !headGroup.current) {
      wasOn.current = false;
      s.studioU = 0;
      // (while the studio sleeps its shared, sprung values follow the scroll, so nothing that
      // reads them on the first frame back (the box, the showroom, the atrium) sees a stale
      // pose from the last pass, e.g. after the page has looped)
      s.studioJourney = s.dvdJourney ?? 0;
      return;
    }
    const cam = studio.camera;
    const time = frame.clock.elapsedTime;
    const d = Math.min(dt, 0.1);
    const F = follow.current;
    // entering the studio (again), or right after a jump: start from where the scroll is, not
    // from where we left it (StoryDirector: jumpSnap)
    if (!wasOn.current || s.jumpSnap > 0) {
      wasOn.current = true;
      F.u = s.revPull;
      F.v = 0;
      F.journey = s.dvdJourney ?? 0;
      F.journeyV = 0;
      F.yaw = -0.24 * (1 - smooth(0.55, 1.0, F.u));
      F.pitch = 0;
      F.m = ABOUT.morph(s.vh ?? 0);
      F.mv = 0;
      F.h = s.revHold ?? 0;
      F.hv = 0;
      F.w = smooth(ABOUT.chapters[2][0] + 26, ABOUT.stats[0] + 12, s.vh ?? 0);
      F.wv = 0;
      F.cx = s.pointer.x;
      F.cy = s.pointer.y;
      F.hasHit = false;
      F.swipeVel.set(0, 0, 0);
      simNeedsReset.current = true;
    }

    // the scroll gives a target; the camera follows it on a spring (inertia, never a rail)
    const W = 7;
    const WJ = 6.2;
    const n = 4;
    const targetJourney = s.dvdJourney ?? 0;
    for (let k = 0; k < n; k++) {
      // (a fast scroll, up from the head to the tower especially, left the camera far behind
      // the page: the glasses came in long after the tower had gone. The further behind, the
      // stiffer it pulls: an ordinary scroll keeps the soft glide)
      const lag = Math.abs(s.revPull - F.u);
      const Wk = W + 16 * Math.min(Math.max(lag - 0.12, 0) / 0.25, 1);
      const acc = (s.revPull - F.u) * Wk * Wk - 2 * 0.9 * Wk * F.v;
      F.v += acc * (d / n);
      F.u += F.v * (d / n);
      // the hold's framing (the camera eases back so the head and the text fit): critically
      // damped and slower, so the move after the scan is a long glide, never a jerk
      const hAcc = ((s.revHold ?? 0) - F.h) * 3.2 * 3.2 - 2 * 3.2 * F.hv;
      F.hv += hAcc * (d / n);
      F.h += F.hv * (d / n);
      // ONE critically damped spring for the entire S6->S7 journey = zero mid-flight hitch or stop!
      const jAcc = (targetJourney - F.journey) * WJ * WJ - 2 * 0.96 * WJ * F.journeyV;
      F.journeyV += jAcc * (d / n);
      F.journey += F.journeyV * (d / n);
    }
    // never more than this far behind the page, however fast it went
    const MAX_LAG = 0.3;
    if (F.u < s.revPull - MAX_LAG || F.u > s.revPull + MAX_LAG) {
      F.u = Math.min(Math.max(F.u, s.revPull - MAX_LAG), s.revPull + MAX_LAG);
      F.v *= 0.5;
    }
    const u = Math.min(Math.max(F.u, 0), 1.03);
    const j = clamp01(F.journey);
    s.studioU = F.u; // the director hands the screen back to the world only once this is ~0
    s.studioJourney = j; // shared spring-smoothed journey so LostMediaBox & Atrium stay 100% locked to the camera

    // the head: looks off to its right, turns to the camera as it arrives; in the hold it
    // follows the cursor; settles quietly as camera dives beneath the floor
    const p = s.pointer;
    const hold = clamp01(F.h ?? s.revHold ?? 0);
    const headFollow = hold * (1 - smooth(0.0, 0.14, j));
    const k = 1 - Math.exp(-d * 3);
    F.yaw += (-0.24 * (1 - smooth(0.55, 1.0, u)) + p.sx * 0.28 * headFollow - F.yaw) * k;
    F.pitch += (-p.sy * 0.12 * headFollow - F.pitch) * k;
    const hg = headGroup.current;
    hg.visible = j < 0.48;
    hg.rotation.set(F.pitch, F.yaw + Math.sin(time * 0.31) * 0.012 * headFollow, 0, 'YXZ');
    hg.updateMatrixWorld(true);

    // where the lens is now (it moves with the head)
    // the camera's anchor: on Multi's own visor if the model has one, else on the code shield
    const lens = asset?.visor && visorAnchor.current ? visorAnchor.current : glasses.anchor;
    lens.getWorldPosition(_lens);
    lens.getWorldQuaternion(_q);
    _n.set(0, 0, 1).applyQuaternion(_q);
    const lensYaw = Math.atan2(_n.x, _n.z);

    const aspect = size.width / Math.max(size.height, 1);
    const wide = clamp01((aspect - 0.9) / 0.6);

    // === (A) ATRIUM CAMERA POSE (S6: visor pull-back -> concrete atrium hold) ===
    const chapterArc = Math.sin(F.m * 1.45) * 0.085 * hold * wide * (1 - smooth(0.0, 0.18, j));
    const yaw =
      THREE.MathUtils.lerp(lensYaw, END_YAW * (1 - 0.72 * hold), smooth(0.2, 1.0, u)) +
      chapterArc +
      p.sx * (0.095 * wide + 0.05 * (1 - wide)) * headFollow;
    const pitch = THREE.MathUtils.lerp(0, END_PITCH, smooth(0.25, 1.0, u)) + p.sy * 0.045 * headFollow;
    _dir.set(Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    _right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    const settle = smooth(0.68, 1.0, u);
    const atriumFov = THREE.MathUtils.lerp(FOV0, 29, smooth(0.0, 0.9, u)) + 5.0 * hold * wide;
    const aboutBox = s.aboutBox;
    const aboutY0 = aboutBox ? aboutBox.y0 : 0.14;
    const aboutY1 = aboutBox ? aboutBox.y1 : 0.78;
    const aboutFh = Math.max(aboutY1 - aboutY0, 0.3);
    const aboutCy = (aboutY0 + aboutY1) * 0.5;
    const aboutTan = Math.tan((atriumFov * DEG) / 2);
    // Keep Multi's head and morph shapes (~0.36m tall) centered inside [aboutY0, aboutY1]
    const dAboutH = 0.37 / (Math.max(aboutFh * 0.78, 0.28) * 2 * aboutTan);
    const dBase = D1 * Math.pow(Math.max(1, 0.9 / aspect), 0.78) * (1 + 0.15 * hold * wide);
    const d1 = Math.max(dBase, THREE.MathUtils.lerp(dBase, dAboutH, hold));
    const dist = D0 * Math.pow(d1 / D0, u);
    const visHAtHold = 2 * d1 * aboutTan;
    const aboutNdcY = 1 - aboutCy * 2;
    const holdYShift = 0.03 + aboutNdcY * (visHAtHold * 0.5);
    const settleYShift = 0.03 * wide + 0.06 * (1 - wide);
    _atriumPivot.copy(_lens).addScaledVector(_right, (0.13 * wide + 0.075 * (1 - wide)) * settle * (1 - hold) + 0.02 * hold);
    _atriumPivot.y -= THREE.MathUtils.lerp(settleYShift, holdYShift, hold) * settle;
    _atriumCam.copy(_atriumPivot).addScaledVector(_dir, dist);
    const reduce = isReducedMotion();
    const drift = reduce ? 0 : smooth(0.3, 1.0, u) * (1 - smooth(0.0, 0.16, j));
    _atriumCam.x += Math.sin(time * 0.43) * 0.003 * drift;
    _atriumCam.y += Math.sin(time * 0.37 + 1.2) * 0.0022 * drift;

    // the numbers: the camera pulls back into the whole clinic (the cover's angle: from the
    // right, a little above), the YFL logo small in its capsule; the descent to S7 leaves
    // from here. Narrow screens stand further back so the room still reads.
    // (overlaps the YFL chapter: it starts while the logo forms and is still easing out as
    // the numbers come in; a slow critically damped spring, so a snap or a fast flick of the
    // wheel still makes one long glide, never a jump)
    const wideTarget = smooth(ABOUT.chapters[2][0] + 26, ABOUT.stats[0] + 12, s.vh ?? 0);
    const vhNow = s.vh ?? 0;
    if (Math.abs(vhNow - (F.lastVh ?? vhNow)) > 60) {
      F.w = wideTarget; // (a jump from the menu, a loop: no glide across the whole room)
      F.wv = 0;
    }
    F.lastVh = vhNow;
    for (let k = 0; k < n; k++) {
      const wAcc = (wideTarget - F.w) * 1.7 * 1.7 - 2 * 1.7 * F.wv;
      F.wv += wAcc * (d / n);
      F.w += F.wv * (d / n);
    }
    const wideK = clamp01(F.w);
    s.clinicWide = wideK;
    if (wideK > 0.0001) {
      // (portrait: the room's 4 m never fit across, so it frames the capsule and its neighbours
      // instead of shrinking the whole clinic to a strip: only a little further back, lower)
      const portrait = clamp01((1.1 - aspect) / 0.6);
      const back = Math.pow(Math.max(1, 1.3 / aspect), 0.28);
      _wideCam.set(0.55 - 0.25 * portrait + Math.sin(time * 0.21) * 0.02, 1.0 - 0.18 * portrait, 3.9 * back);
      _wideLook.set(-0.18 + 0.12 * portrait, -0.42 - 0.08 * portrait, -0.85);
      // the eye leads (the look settles first), the body follows on an ease-in-out: a dolly
      // back and up, never a swing past the room
      const look = 1 - Math.pow(1 - wideK, 2.2);
      const body = wideK * wideK * (3 - 2 * wideK);
      _atriumPivot.lerp(_wideLook, look);
      _atriumCam.lerp(_wideCam, body);
    }
    const holdFov = THREE.MathUtils.lerp(atriumFov, 37, wideK * wideK * (3 - 2 * wideK));

    if (j <= 0.0004) {
      cam.position.copy(_atriumCam);
      cam.up.set(0, 1, 0);
      cam.lookAt(_atriumPivot);
      cam.rotateZ(Math.sin(Math.PI * smooth(0.04, 0.9, u)) * 4 * DEG);
      cam.fov = holdFov;
    } else {
      // === (B) ONE CONTINUOUS 5-POINT CATMULL-ROM 3D FLIGHT (ZERO POP-OUT, ZERO STOP!) ===
      // 1. j=0.00 -> 0.25: drops past the 36 cm black DVD edge (z = +0.92), rolling 180° immediately.
      // 2. j=0.25 -> 0.50: sweeps FORWARD & CLOSE over the center of the giant flat LOST MEDIA cover
      //    (z = +0.20 < +0.92), so the solid cover 100% occludes the clinic behind it — zero visible pop!
      // 3. j=0.50 -> 1.00: in the same uninterrupted arc, pulls smoothly back & up into dead-center showcase!
      const slabMidY = (ATRIUM_FLOOR_Y + SHOWROOM_FLOOR_Y) * 0.5;
      const settleOrb = smooth(0.65, 1.0, j);

      // Final hero framing: DVD Box stands DEAD CENTER (x = 0) and optically centered inside the
      // real free vertical zone between header and merch UI (measured by MerchOverlay).
      // In inverted showroom space (rotZ = PI): world -X = screen-RIGHT, world -Y = screen-UP.
      const merchBox = s.merchBox;
      const merchY0 = merchBox ? merchBox.y0 : 0.13;
      const merchY1 = merchBox ? merchBox.y1 : wide > 0.5 ? 0.82 : 0.62;
      const merchFh = Math.max(merchY1 - merchY0, 0.24);
      const merchCy = (merchY0 + merchY1) * 0.5;
      const merchTan = Math.tan(17 * DEG); // final FOV = 34 deg
      const distBoxH = 7.35 / (Math.max(merchFh * 0.84, 0.22) * 2 * merchTan);
      // (portrait: the box a little narrower, so LOST / MEDIA behind it show above and below it)
      const boxWFrac = aspect < 1.15 ? 0.68 : 0.86;
      const distBoxW = 5.6 / (boxWFrac * 2 * merchTan * Math.max(aspect, 0.35));
      const finalDist = Math.max(17.8, distBoxH, distBoxW);
      const boxWorldY = SHOWROOM_FLOOR_Y - 0.20;
      const merchVisH = finalDist * 2 * merchTan;
      s.merchBoxFrac = 7.35 / merchVisH; // the box's height as a share of the view (MerchBackdropType)
      // the closed box on screen, for the loupe (Compositor): centre x, centre y (0 = bottom),
      // half width, half height, in screen fractions
      s.merchBoxRect = [0.5, 1 - merchCy, (5.6 / (merchVisH * Math.max(aspect, 0.35))) * 0.5, s.merchBoxFrac * 0.5];
      const merchNdcY = 1 - merchCy * 2;
      const dockOffset = merchNdcY * (merchVisH * 0.5);
      const orbX = (-p.sx * (1.05 * wide + 0.35 * (1 - wide)) + Math.sin(time * 0.34) * 0.08) * settleOrb;
      const orbY = (-p.sy * 0.52 + Math.sin(time * 0.28 + 1.1) * 0.06) * settleOrb;

      _camK1.set(0, slabMidY - 0.10, 2.20);
      _camK2.set(0, SHOWROOM_FLOOR_Y - 1.16, 0.20); // Close macro sweep OVER the giant cover (0% clinic visible!)
      _camK3.set(0, SHOWROOM_FLOOR_Y - 2.35, 5.40); // Smooth upward & backward pullback arc
      _camK4.set(orbX, boxWorldY + dockOffset + orbY, DVD_CENTER_Z + finalDist);

      _lookK1.set(0, slabMidY, -0.45);
      _lookK2.set(0, SHOWROOM_FLOOR_Y, -2.55); // Aimed straight across the middle of the giant LOST MEDIA cover
      _lookK3.set(0, SHOWROOM_FLOOR_Y - 0.15, DVD_CENTER_Z);
      _lookK4.set(0, boxWorldY + dockOffset, DVD_CENTER_Z);

      _camCurve.getPoint(j, cam.position);
      _lookCurve.getPoint(j, _pivot);

      // Immediate continuous 180° barrel roll right as descent starts (90° at the slab edge, 180° over the cover!)
      const roll = smooth(0.02, 0.46, j) * Math.PI;
      cam.up.set(Math.sin(roll), Math.cos(roll), 0);
      cam.lookAt(_pivot);

      const passBreath = Math.sin(j * Math.PI) * 5.2;
      cam.fov = THREE.MathUtils.lerp(holdFov, 34.0, smooth(0.08, 0.95, j)) + passBreath;
    }

    // Dynamic near plane: 0.002 m at visor -> 0.06 m in Atrium & cover -> 0.22 m far hold
    cam.near = THREE.MathUtils.lerp(THREE.MathUtils.lerp(0.002, 0.06, smooth(0.5, 0.85, u)), 0.22, smooth(0.52, 0.85, j));
    // (on the TV, the channel is rendered at the TV's aspect: see StoryDirector, tvAspectA)
    cam.aspect = s.tvOn ? s.tvAspectA ?? aspect : aspect;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();

    // --- the lens ---
    gl.getDrawingBufferSize(buf);
    const lu = mats.lensU;
    // Never bind worldRT while tvMode renders Studio INTO worldRT (prevents WebGL feedback loop)
    lu.tWorld.value = s.tvOn ? null : (s.worldTex ?? null);
    lu.uRes.value.copy(buf);
    lu.uB.value = smooth(0.0, 0.05, u);
    lu.uK.value = smooth(0.01, 0.4, u);
    lu.uBulge.value = s.revBulge;
    // THE REFLECTION, glued to the glass: the world's NDC origin sits at the anchor (where the
    // camera started), Hy metres of glass per NDC unit. At the seam Hy is exactly the patch
    // of glass the camera sees (the frame before, pixel for pixel), and it follows the view
    // (the world holds still on screen while the head comes into view round it) until it
    // reaches the final scale (HY_END), where it stays: the covers are never smaller in the
    // glass than at the end, and never spread out. A soft minimum: no kink.
    const hh = Math.max(dist - LENS_BULGE, D0 - LENS_BULGE) * Math.tan((cam.fov * DEG) / 2);
    const Hy = Math.pow(Math.pow(hh, -4) + Math.pow(HY_END, -4), -0.25);
    // (narrow screens: the glass is mapped with the world's widened aspect, see StoryDirector)
    const la = s.lensAspect ?? aspect;
    lu.uH.value.set(Hy * la, Hy);
    // the world texture holds just the world on the glass in view (so it stays sharp): the
    // view's patch round the anchor, clipped to the glass (+ a margin)
    const plane = lu.uPlane.value;
    const anc = lu.uAnchorUv.value;
    const mx = 0.08 * plane.x * lu.uK.value;
    const my = 0.08 * plane.y * lu.uK.value;
    const x0 = Math.max(-hh * aspect, -anc.x * plane.x - mx);
    const x1 = Math.min(hh * aspect, (1 - anc.x) * plane.x + mx);
    const y0 = Math.max(-hh, -anc.y * plane.y - my);
    const y1 = Math.min(hh, (1 - anc.y) * plane.y + my);
    const sw = 0.1 * lu.uK.value; // room for the swim
    const r = lu.uRect.value.set(x0 / (Hy * la) - sw, y0 / Hy - sw, x1 / (Hy * la) + sw, y1 / Hy + sw);
    // (Compositor: the world camera's frustum narrowed / widened to exactly that NDC rect)
    s.lensRect = [(r.x + r.z) / 2, (r.y + r.w) / 2, (r.z - r.x) / 2, (r.w - r.y) / 2];
    // the world dims in the glass as the head is revealed, but stays: the tower keeps turning
    // in Multi's sunglasses all through the hold
    const worldK = 1 - 0.4 * smooth(0.55, 0.95, u);
    lu.uWorldK.value = worldK;
    // ...until the scan has taken the glass: then the world is not drawn at all
    const scanYNow = THREE.MathUtils.lerp(scanRange.current[0], scanRange.current[1], s.revScan);
    // (and not while the head, with its glass, is hidden: the flight over the box and the merch.
    // Coming back, this runs before the Compositor in the same frame, so the first frame the
    // glass shows again already has the world in it)
    s.lensWorld = !hg.visible || (s.revScan > 0 && scanYNow < glassBottom.current - 0.01) ? 0 : worldK;

    // the reflection swims a little with the viewing angle (lens space)
    _toCam.copy(cam.position).sub(_lens).normalize();
    const lx = _toCam.dot(_right.set(Math.cos(lensYaw), 0, -Math.sin(lensYaw)));
    lu.uSwim.value.set(-lx * 0.08, -_toCam.y * 0.08).multiplyScalar(lu.uK.value);

    // the photo's projection (live in dev: window.__photoFit)
    mats.photo.uPhotoFit.value.set(PHOTO_FIT.cx, PHOTO_FIT.cy, PHOTO_FIT.k, PHOTO_FIT.size);

    // --- scan + GPGPU living particle simulation ---
    const scanY = THREE.MathUtils.lerp(scanRange.current[0], scanRange.current[1], s.revScan);
    const scanOn = s.revScan > 0 ? 1 : 0;
    studioState.current.scanY = scanY; // (the capsule's ring runs down with the laser)
    mats.head.uniforms.uScanY.value = scanY;
    mats.head.uniforms.uScanOn.value = scanOn;
    mats.head.uniforms.uCapOn.value = clinic ? 1 : 0;
    const du = mats.dots.uniforms;
    du.uTime.value = reduce ? 0 : time;
    du.uDpr.value = gl.getPixelRatio();

    // --- "o mnie": soft spring on scroll -> morph target ---
    const morphTarget = ABOUT.morph(s.vh ?? 0);
    const jumped = Math.abs(morphTarget - F.m) > 1.5;
    if (jumped || reduce) {
      F.m = morphTarget;
      F.mv = 0;
    } else {
      F.mv += ((morphTarget - F.m) * 28 - F.mv * 8.5) * d;
      F.m += F.mv * d;
    }
    const spin = reduce ? 0 : time * 0.9;
    du.uMorph.value = F.m;
    du.uWide.value = s.clinicWide ?? 0;
    du.uSpin.value = spin;
    const lc = s.albumColors?.[0];
    if (lc) du.uLabelCol.value.set(lc[0], lc[1], lc[2]);

    // --- 3D cursor ray + swipe velocity in head-local space (unified with global momentum brush) ---
    const fastK = 1 - Math.exp(-d * 26);
    const b = s.brush;
    const tgtCx = b && !s.touch ? b.x * 2 - 1 : p.x;
    const tgtCy = b && !s.touch ? b.y * 2 - 1 : p.y;
    F.cx += (tgtCx - F.cx) * fastK;
    F.cy += (tgtCy - F.cy) * fastK;
    _ndc.set(F.cx, F.cy);
    raycaster.setFromCamera(_ndc, cam);
    _invHead.copy(hg.matrixWorld).invert();
    _rayO.copy(raycaster.ray.origin).applyMatrix4(_invHead);
    _rayD.copy(raycaster.ray.direction).transformDirection(_invHead).normalize();

    // Closest point on the cursor ray to the centre of the head/shape (head-local metres)
    const tPlane = _hit.copy(SHAPE_CENTER).sub(_rayO).dot(_rayD);
    _hit.copy(_rayO).addScaledVector(_rayD, tPlane);
    if (F.hasHit && d > 1e-4) {
      _swipeRaw.copy(_hit).sub(F.prevHit).divideScalar(d);
      const rawSpd = _swipeRaw.length();
      if (rawSpd > 2.4) _swipeRaw.multiplyScalar(2.4 / rawSpd);
      const velBlend = 1 - Math.exp(-d * (rawSpd > 0.04 ? 18 : 6));
      F.swipeVel.lerp(_swipeRaw, velBlend);
    } else {
      F.swipeVel.set(0, 0, 0);
      F.hasHit = true;
    }
    F.prevHit.copy(_hit);

    const swipeSpd = F.swipeVel.length();
    const targetCursorOn = (F.pointerSeen ? Math.max(hold, scanOn * 0.45) : 0) * (1 - smooth(0.0, 0.14, j));
    F.cursorOn += (targetCursorOn - F.cursorOn) * (1 - Math.exp(-d * 6));
    const normSpd = Math.min(swipeSpd / 0.9, 1.35);
    F.cursorSpd += (normSpd - F.cursorSpd) * (1 - Math.exp(-d * (normSpd > F.cursorSpd ? 16 : 4)));

    // Igloo Inc 3D collider pattern: particles ONLY emit cursor sound when the 3D ray actually
    // touches the dot cloud inside the glass capsule (radius ~CAP_R), never on empty screen edges!
    const hitDist = _hit.distanceTo(SHAPE_CENTER);
    const cloudHit = 1 - smooth(CAP_R * 0.7, CAP_R * 1.55, hitDist);
    // Live 3D world coordinate of the dot cloud (subtly pulled toward the disturbed spot inside the capsule)
    const soundLocal = _swipeRaw.copy(_hit).sub(SHAPE_CENTER);
    const localLen = soundLocal.length();
    if (localLen > CAP_R * 0.85) soundLocal.multiplyScalar((CAP_R * 0.85) / localLen);
    soundLocal.multiplyScalar(cloudHit * 0.65).add(SHAPE_CENTER).applyMatrix4(hg.matrixWorld);

    // Live kinetic cloud energy drives reactive bounce light on the plinth, floor reflections & ribs
    const audioLvl = s.audioLvl ?? 0;
    const scanPulse = s.revScan * (1 - s.revScan) * 2.2;
    const rawCloudEnergy = Math.min(1.0, F.cursorSpd * 0.55 + Math.min(Math.abs(F.mv), 1.5) * 0.45 + scanPulse * 0.6 + audioLvl * 0.25);
    studioState.current.cloudEnergy += (rawCloudEnergy - studioState.current.cloudEnergy) * (1 - Math.exp(-d * 6));
    du.uAudio.value = audioLvl;
    updateParticleAudio(
      F.cursorSpd * F.cursorOn * cloudHit,
      Math.abs(F.mv),
      soundLocal,
      s.studioOn && !s.tvOn && j < 0.35 && (hold > 0.05 || scanOn > 0.05)
    );

    if (sim) {
      const sh = sim.shared;
      const vu = sim.velUniforms;
      sh.uTime.value = time;
      sh.uSpin.value = spin;
      sh.uMorph.value = F.m;
      sh.uScanY.value = scanY;
      sh.uScanOn.value = scanOn;
      vu.uHold.value = hold;
      vu.uRayO.value.copy(_rayO);
      vu.uRayD.value.copy(_rayD);
      vu.uSwipeVel.value.copy(F.swipeVel);
      vu.uCursorOn.value = F.cursorOn;
      vu.uCursorSpd.value = F.cursorSpd;
      vu.uMorphVel.value = Math.abs(F.mv);
      vu.uAudio.value = audioLvl;
      // the capsule's glass shuts the dots in (world space: the head's rotation gets them there)
      sh.uHeadRot.value.setFromMatrix4(hg.matrixWorld);
      sh.uHeadRotInv.value.copy(sh.uHeadRot.value).transpose();
      sh.uCapR.value = CAP_R;
      sh.uCapY.value.set(GLASS_Y0, GLASS_Y1);
      sh.uCapOn.value = clinic ? 1 : 0;

      const needReset = simNeedsReset.current || jumped;
      // Pause GPGPU stepping once the camera has swept over the DVD cover and hidden the clinic
      if (j < 0.48 || needReset) {
        const gt = getGpuTimer(gl);
        gt?.begin('sim');
        sim.step(gl, d, needReset);
        gt?.end();
        simNeedsReset.current = false;
      }
      du.tSimPos.value = sim.posTex;
      du.tSimVel.value = sim.velTex;
    }
  });

  return createPortal(
    <>
      {/* the dark studio behind (visible during visor pull-back before the atrium materializes) */}
      <mesh position={[0.05, 0.02, -8.5]} renderOrder={-5} material={mats.back}>
        <planeGeometry args={[18, 12]} />
      </mesh>

      {/* Klinika Lost Media: the clinic from the album's cover round the capsule (S6, above y = -0.68) */}
      <Clinic state={state} studioState={studioState} asset={clinic} />

      {/* S7: the dark LOST MEDIA showroom, upside-down below y = -0.68 */}
      <InvertedShowroom state={state} />

      {/* S7: LOST MEDIA, wall to wall behind the box */}
      <MerchBackdropType state={state} />

      <group ref={headGroup}>
        {/* (no head at all until the real one is in: there is no stand-in) */}
        {asset && (
          <group ref={fitRef}>
            <mesh geometry={asset.head} material={mats.head} />
            {asset.visor && (
              <>
                {/* drawn before the head (three sorts opaque meshes by material age, which put the
                    head first): in the dive the visor fills the screen and the depth test now
                    drops the head's pixels behind it, ~11 ms of shading on an integrated GPU */}
                <mesh geometry={asset.visor} material={visorMat} renderOrder={-1} />
                <object3D ref={visorAnchor} />
              </>
            )}
          </group>
        )}
        {sim && asset && <points geometry={sim.pointsGeo} material={mats.dots} frustumCulled={false} renderOrder={2} />}
        {/* (the code-built shield only stands in for a model without its own visor) */}
        <primitive object={glasses.group} visible={!!asset && !asset.visor} />
      </group>
    </>,
    studio.scene
  );
}
