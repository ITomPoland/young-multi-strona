import {
  WALL_Z, WALL_LEFT, WALL_TOP, PITCH_X, PITCH_Y, HOLE_CELL, GLSL_TILE_STATE, GLSL_CRACKS, GROUT_LIGHT
} from '../world/calibration';
import { BEATS, FRONT_MIN, FRONT_MAX, FRONT_POW, HERO_TR_END_VH } from '../story.config';

// =====================================================================
// THE HERO, AS PART OF THE ONE STORY CANVAS
// There is no separate hero canvas any more. The room is always the 3D room (from the
// start camera it IS the photo), and the hero's 2D layers (Multi from the stacked video,
// the YOUNG MULTI type, the mouse smear, the dust) are composited in the same pass that
// dithers the whole story. One renderer, one dither, one glow: nothing to hand over.
// =====================================================================

const fx = (v) => v.toFixed(4);

export const FULLSCREEN_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const GLSL_COMMON = /* glsl */ `
  float bayer4x4(vec2 cell) {
    vec2 p = mod(floor(cell), 4.0);
    int idx = int(p.y) * 4 + int(p.x);
    if (idx == 0)  return 0.0  / 16.0;
    if (idx == 1)  return 8.0  / 16.0;
    if (idx == 2)  return 2.0  / 16.0;
    if (idx == 3)  return 10.0 / 16.0;
    if (idx == 4)  return 12.0 / 16.0;
    if (idx == 5)  return 4.0  / 16.0;
    if (idx == 6)  return 14.0 / 16.0;
    if (idx == 7)  return 6.0  / 16.0;
    if (idx == 8)  return 3.0  / 16.0;
    if (idx == 9)  return 11.0 / 16.0;
    if (idx == 10) return 1.0  / 16.0;
    if (idx == 11) return 9.0  / 16.0;
    if (idx == 12) return 15.0 / 16.0;
    if (idx == 13) return 7.0  / 16.0;
    if (idx == 14) return 13.0 / 16.0;
    return 5.0 / 16.0;
  }

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float disintegrationField(vec2 uv) {
    float n = valueNoise(uv * 11.0) * 0.55 + valueNoise(uv * 27.0) * 0.30 + valueNoise(uv * 55.0) * 0.15;
    float edgeBias = length((uv - vec2(0.5, 0.45)) * vec2(1.15, 0.9)) * 0.42;
    return clamp((1.0 - uv.y) * 0.35 + n * 0.52 + (0.45 - edgeBias) * 0.25, 0.0, 1.0);
  }

  // CSS-like "cover" crop of the 3:2 media (photo / one half of the stacked video)
  vec2 coverScale(vec2 canvasSize, vec2 mediaSize) {
    float canvasAspect = canvasSize.x / max(canvasSize.y, 1.0);
    float mediaAspect = mediaSize.x / max(mediaSize.y, 1.0);
    vec2 scale = vec2(1.0);
    if (canvasAspect > mediaAspect) {
      scale.y = mediaAspect / canvasAspect;
    } else {
      scale.x = canvasAspect / mediaAspect;
    }
    return scale;
  }

  vec2 coverUv(vec2 uv, vec2 canvasSize, vec2 mediaSize) {
    return (uv - 0.5) * coverScale(canvasSize, mediaSize) + 0.5;
  }

  // stacked video: RGB in the top half, Multi's matte in the bottom half
  vec2 toRgbUv(vec2 uv) {
    vec2 c = clamp(uv, vec2(0.001), vec2(0.999));
    return vec2(c.x, 0.504 + c.y * 0.492);
  }

  vec2 toMatteUv(vec2 uv) {
    vec2 c = clamp(uv, vec2(0.001), vec2(0.999));
    return vec2(c.x, 0.004 + c.y * 0.492);
  }
`;

// ---------------------------------------------------------------------
// PASS 1: ping-pong fluid velocity / momentum ribbon trail under the mouse (256x256)
// Semi-Lagrangian advection + vorticity curl + velocity-tapered calligraphic ribbon + Hero charge pulse
// ---------------------------------------------------------------------
export const TRAIL_FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D u_prevTrail;
  uniform vec2 u_resolution;
  uniform vec2 u_mouse;
  uniform vec2 u_prevMouse;
  uniform vec2 u_velocity;
  uniform float u_aspect;
  uniform float u_active;
  uniform float u_dt;
  uniform float u_time;
  uniform float u_charge;

  const float ZERO = 128.0 / 255.0;

  void main() {
    vec2 texel = 1.0 / u_resolution;
    float dtN = clamp(u_dt * 60.0, 0.25, 2.5);

    vec4 center = texture2D(u_prevTrail, vUv);
    vec2 prevVel = (center.rg - ZERO) * 2.0;
    // Semi-Lagrangian advection: velocity field carries the smear forward with inertia
    vec2 advectedUv = clamp(vUv - prevVel * (0.022 * dtN), vec2(0.002), vec2(0.998));

    vec4 s0 = texture2D(u_prevTrail, advectedUv);
    vec4 s1 = texture2D(u_prevTrail, advectedUv + vec2(texel.x, 0.0));
    vec4 s2 = texture2D(u_prevTrail, advectedUv - vec2(texel.x, 0.0));
    vec4 s3 = texture2D(u_prevTrail, advectedUv + vec2(0.0, texel.y));
    vec4 s4 = texture2D(u_prevTrail, advectedUv - vec2(0.0, texel.y));

    vec4 diffused = s0 * 0.60 + (s1 + s2 + s3 + s4) * 0.10;

    // Subtle vorticity confinement: swirling eddies along shear edges of the ribbon tail
    float curl = ((s1.g - s2.g) - (s3.r - s4.r)) * 2.0;
    vec2 gradE = vec2(s1.b - s2.b, s3.b - s4.b);
    float gLen = length(gradE) + 1e-4;
    vec2 swirlDir = vec2(-gradE.y, gradE.x) / gLen;

    vec2 vel = (diffused.rg - ZERO) * pow(0.946, dtN);
    vel += swirlDir * curl * 0.028 * dtN;
    float energy = diffused.b * pow(0.968, dtN);

    if (energy < 0.0035) {
      energy = 0.0;
      vel = vec2(0.0);
    }

    vec2 p = vec2(vUv.x * u_aspect, vUv.y);
    vec2 a = vec2(u_prevMouse.x * u_aspect, u_prevMouse.y);
    vec2 b = vec2(u_mouse.x * u_aspect, u_mouse.y);

    if (u_active > 0.5) {
      vec2 pa = p - a;
      vec2 ba = b - a;
      float segLenSq = dot(ba, ba);
      float h = clamp(dot(pa, ba) / max(segLenSq, 1e-5), 0.0, 1.0);
      vec2 delta = pa - ba * h;
      float d = length(delta);

      // Calligraphic momentum ribbon: fast swings taper sleekly & stretch along travel vector
      float spdRaw = length(u_velocity) * 32.0;
      float speed = clamp(spdRaw, 0.15, 2.2);
      float taper = mix(0.68, 1.08, h);
      float baseRadius = mix(0.105, 0.155, clamp(speed * 0.48, 0.0, 1.0)) * taper;
      // Subtle organic edge ripple along the ribbon
      float ribNoise = 1.0 + 0.08 * sin(p.x * 19.0 + p.y * 13.0 - u_time * 4.2);
      float radius = baseRadius * ribNoise;
      float brush = exp(-(d * d) / max(radius * radius, 1e-4));

      // Blend motion impulse with slight tangential momentum swirl
      vec2 vDir = segLenSq > 1e-6 ? normalize(ba) : vec2(0.0);
      vec2 vPerp = vec2(-vDir.y, vDir.x);
      float crossSide = dot(delta, vPerp);
      vec2 imp = u_velocity * (5.8 + 1.6 * min(speed, 1.4)) + vPerp * (crossSide * speed * 0.18);

      vel = clamp(vel + imp * brush, vec2(-0.49), vec2(0.49));
      energy = clamp(energy + brush * (0.48 + 0.42 * min(speed, 1.4)), 0.0, 1.0);
    }

    // Hero "Hold to Charge": builds a living radial tension ring & vortex under the held pointer
    if (u_charge > 0.005) {
      vec2 dc = p - b;
      float distC = length(dc);
      float chargeR = mix(0.09, 0.27, u_charge);
      float ring = exp(-pow((distC - chargeR * 0.72) / max(0.055 + 0.03 * u_charge, 0.01), 2.0));
      float core = exp(-(distC * distC) / max(chargeR * chargeR * 0.6, 0.002));
      vec2 radDir = dc / max(distC, 1e-4);
      vec2 tangDir = vec2(-radDir.y, radDir.x);
      vel = clamp(vel + (radDir * 0.045 + tangDir * 0.035) * (ring + core * 0.5) * u_charge, vec2(-0.49), vec2(0.49));
      energy = clamp(energy + (core * 0.36 + ring * 0.52) * u_charge, 0.0, 1.0);
    }

    gl_FragColor = vec4(vel + ZERO, energy, 1.0);
  }
`;

// ---------------------------------------------------------------------
// PASS 4 (final): the whole frame. Room (3D render) -> Bayer dither, then the hero
// layers on top while they exist, then glow / scanlines / grain / vignette for all.
// ---------------------------------------------------------------------
// ---------------------------------------------------------------------
// THE GLOW'S MAP: where the composite's glow can add anything at all.
// The glow adds max(scene - 1, 0) from 16 taps round each pixel: wherever no texel within the
// taps' reach is above 1, it adds exactly 0 (the whole hero before the first scroll, most of
// the tower). These two passes write, per 8x8 block of the scene, the brightest channel of any
// texel within reach (a max, stored in the scene's own float format: exact values, no
// filtering); the composite skips the taps where that is below 1. The picture is the same to
// the bit: only taps that would each have added 0 are not fetched.
// ---------------------------------------------------------------------
// (in three steps of 2x2: many short threads keep an integrated GPU busier than few long ones
// (one 8x8 step measured 1.2 ms on an HD 520, three of 2x2 0.8). BLOCK and FIRST are the
// material's defines; the later steps read the earlier max in .r)
export const GLOWMAX_REDUCE_FRAG = /* glsl */ `
  uniform sampler2D tSrc;
  void main() {
    ivec2 size = textureSize(tSrc, 0);
    ivec2 base = ivec2(gl_FragCoord.xy) * BLOCK;
    float m = 0.0;
    for (int y = 0; y < BLOCK; y++) {
      for (int x = 0; x < BLOCK; x++) {
        vec3 v = texelFetch(tSrc, min(base + ivec2(x, y), size - 1), 0).rgb;
        m = max(m, FIRST ? max(v.r, max(v.g, v.b)) : v.r);
      }
    }
    gl_FragColor = vec4(m, 0.0, 0.0, 1.0);
  }
`;

// ...spread by the taps' reach, in blocks (a separable max: across, then down)
export const GLOWMAX_DILATE_FRAG = /* glsl */ `
  uniform sampler2D tSrc;
  uniform vec2 uDir;
  uniform float uRadius;
  void main() {
    ivec2 size = textureSize(tSrc, 0);
    ivec2 c = ivec2(gl_FragCoord.xy);
    ivec2 d = ivec2(uDir);
    int r = int(uRadius);
    float m = 0.0;
    for (int i = -8; i <= 8; i++) {
      if (i < -r || i > r) continue;
      m = max(m, texelFetch(tSrc, clamp(c + d * i, ivec2(0), size - 1), 0).r);
    }
    gl_FragColor = vec4(m, 0.0, 0.0, 1.0);
  }
`;

export const COMPOSITE_FRAG = /* glsl */ `
  uniform sampler2D tScene;
  uniform sampler2D tDust;
  uniform sampler2D tTrail;
  uniform sampler2D tVideo;
  uniform sampler2D tText;
  uniform vec2 uRes;
  uniform vec2 uMediaRes;   // stacked video size (w, 2h)
  uniform vec2 uParallax;
  uniform float uDpr;
  uniform float uCellCss;   // one dither cell in CSS px (lib/ditherCell: 2.7, 1.8 on touch)
  uniform float uTime;
  uniform float uGlowTaps;
  uniform float uTr;        // hero timeline, 0 -> 0.5 (S1)
  uniform float uHero;      // 1 while the hero layers exist
  uniform float uTrailAmt;
  uniform float uTextReveal;
  uniform float uTextFront; // 0 = type behind Multi (landscape), 1 = in front (portrait / phones)
  uniform float uDustOn;
  uniform float uClean;     // 0 = dithered story look, 1 = clean image (album ring)
  uniform float uRawDither; // 0..1: pixels marked raw (alpha < 0.5) join the dither too (the clinic's wide shot)
  uniform float uBreach;    // 0..1 floor-slab cross-section chromatic wipe during S6->S7
  uniform vec4 uLoupe;      // xy = smoothed cursor UV (0..1), z = active strength (0..1), w = radius (screen-H units)
  uniform vec2 uLoupeVel;   // smoothed loupe glide velocity for subtle optical tilt/prism shift
  uniform float uNoFilm;    // S8: 1 = render the plain hero frame (for the TV), no film / loupe
  uniform float uTileFx;    // S3: the hero's brush paints the single's cover clean (pixels marked alpha 0.9)
  uniform vec3 uTileHover;  // S3 hover: xy = where it develops from (UV), z = 0..1 how far
  uniform float uCellK;     // dither cell scale: 2 for the first beat after the preloader (its last level), then 1
  uniform vec3 uChargePos;  // Hero Hold-to-Charge: xy = pointer UV, z = charge strength (0..1)
  uniform sampler2D tGlowMax; // the glow's map (GLOWMAX_*): the brightest texel within the taps' reach, per 8x8 block
  uniform float uGlowMaxOn;
  // THE ROOM'S CELLS: the room layer (5 soft taps + the dither) depends only on the dither
  // cell, never on the pixel within it, except where the brush smears it. The same shader,
  // compiled with CELL_PREPASS, writes it once per cell into tCell (one texel per cell); the
  // composite reads that wherever the brush's offset is exactly 0, and works it out itself
  // where it is not
  uniform sampler2D tCell;
  uniform float uCellPre;
  varying vec2 vUv;

  // Every texture this pass reads has no mip chain (render targets, the video, the type canvas),
  // so an explicit level 0 samples exactly what texture() does. It matters on Windows: ANGLE's
  // HLSL compiler cannot branch around an implicit-gradient sample, so it flattened every if
  // below and ran all of their ~60 fetches on every pixel (half the frame on an integrated GPU).
  #undef texture2D
  #define texture2D(t, c) textureLod(t, c, 0.0)

  const float ZERO = 128.0 / 255.0;

  ${GLSL_COMMON}

  vec3 applyDigitalDither(vec3 rgb, vec2 cellCoord, float boost) {
    float rawLuma = dot(rgb, vec3(0.299, 0.587, 0.114));
    float contrastLuma = smoothstep(0.035, 0.68, rawLuma) + boost;
    float threshold = bayer4x4(cellCoord) - 0.5;
    float levels = 3.0;
    float quantized = floor(clamp(contrastLuma * levels + threshold * 0.88, 0.0, levels)) / levels;
    vec3 colDark = vec3(0.032, 0.040, 0.048);
    vec3 colMid  = vec3(0.155, 0.275, 0.315);
    vec3 colHigh = vec3(0.76, 0.84, 0.88);
    return quantized < 0.5
      ? mix(colDark, colMid, quantized * 2.0)
      : mix(colMid, colHigh, (quantized - 0.5) * 2.0);
  }

  vec3 ldr(vec2 uv) { return min(texture2D(tScene, clamp(uv, vec2(0.0005), vec2(0.9995))).rgb, vec3(1.0)); }

  // The room at a screen position: the live video plate while Multi is still standing
  // (the very first scroll), the 3D room from then on. Same camera, same frame.
  vec3 room(vec2 uv, float emptyMix, vec2 halfRes) {
    // (Multi still standing, tr <= 0.005: emptyMix is exactly 0, the mix below gives the video
    // alone: the 3D room's samples (5 per pixel, HDR) are not fetched for nothing)
    if (emptyMix <= 0.0) return texture2D(tVideo, toRgbUv(coverUv(uv, uRes, halfRes))).rgb;
    vec3 scene = ldr(uv);
    if (emptyMix > 0.999) return scene;
    vec3 live = texture2D(tVideo, toRgbUv(coverUv(uv, uRes, halfRes))).rgb;
    return mix(live, scene, emptyMix);
  }

  // THE MENU'S WAVE (lib/waveState): just ahead of its dithered edge the picture is bent like
  // water ahead of a breaking wave: pulled back towards the crest, with a ripple behind it.
  // Viewport-height units, y down (as the DOM). The edge is the same shape WaveMenu draws.
  uniform vec4 uWave;  // x, y origin, R, amp
  uniform vec3 uWave2; // on, time, band
  float waveEdgeNoise(float a, float t) {
    return 0.5 * sin(5.0 * a + 1.1 * t) + 0.3 * sin(9.0 * a - 0.8 * t) + 0.2 * sin(14.0 * a + 1.9 * t);
  }
  vec2 menuWaveWarp(vec2 uv, float aspect) {
    if (uWave2.x < 0.5) return uv;
    vec2 q = vec2(uv.x * aspect, 1.0 - uv.y);
    vec2 dq = q - uWave.xy;
    float d = length(dq);
    vec2 dir = dq / max(d, 1e-4);
    float edge = uWave.z * (1.0 + uWave.w * waveEdgeNoise(atan(dq.y, dq.x), uWave2.y));
    float s = (d - edge) / max(uWave2.z, 1e-4); // 0 at the ink's edge, + ahead of it
    float crest = exp(-pow((s - 1.05) / 0.55, 2.0));
    float ripple = sin(s * 11.0 - uWave2.y * 7.0) * exp(-pow((s - 1.9) / 0.9, 2.0)) * step(0.6, s);
    vec2 off = -dir * (crest * 0.022 + ripple * 0.0035);
    return uv + vec2(off.x / aspect, -off.y);
  }
  // can any of the glow's taps round this sample be above 1? (no: they would all add exactly 0;
  // a texel of exactly 1 counts as yes, so the filtering's rounding cannot slip past)
  bool glowCanAdd(vec2 uv) {
    if (uGlowMaxOn < 0.5) return true;
    ivec2 size = textureSize(tGlowMax, 0);
    ivec2 b = clamp(ivec2(floor(uv * uRes / 8.0)), ivec2(0), size - 1);
    return texelFetch(tGlowMax, b, 0).r >= 1.0;
  }

  vec2 gWaveUv;
  #define vUv gWaveUv
  void main() {
    #undef vUv
    gWaveUv = menuWaveWarp(vUv, uRes.x / max(uRes.y, 1.0));
    #define vUv gWaveUv
    float cellPx = max(2.2, uCellCss * uDpr) * uCellK;
    #ifdef CELL_PREPASS
    vec2 cellCoord = floor(gl_FragCoord.xy); // (one fragment per cell)
    #else
    vec2 cellCoord = floor(gl_FragCoord.xy / cellPx);
    #endif
    vec2 snappedUv = (cellCoord + 0.5) * cellPx / uRes;
    float aspect = uRes.x / max(uRes.y, 1.0);

    // === FLOOR-SLAB WIPE ACCENT (S6 -> S7) ===
    vec2 sampleUv = vUv;
    vec4 centerTex = texture2D(tScene, vUv);
    if (uBreach > 0.001) {
      // Crisp, restrained vertical chromatic parallax as the 12 cm concrete slab sweeps past the lens
      float caY = 0.0045 * uBreach;
      vec4 mid = texture2D(tScene, sampleUv);
      centerTex = vec4(
        texture2D(tScene, clamp(sampleUv + vec2(0.0, caY), vec2(0.001), vec2(0.999))).r,
        mid.g,
        texture2D(tScene, clamp(sampleUv - vec2(0.0, caY), vec2(0.001), vec2(0.999))).b,
        mid.a // (keep the raw marks: forcing 1 here threw the dots into the dither in one frame)
      );
    }

    vec2 halfRes = vec2(uMediaRes.x, uMediaRes.y * 0.5);
    // media-UV offsets (as authored for the photo) -> screen-UV offsets
    vec2 toScreen = 1.0 / coverScale(uRes, halfRes);
    float tr = clamp(uTr, 0.0, 1.0);

    // --- mouse trail ---
    vec2 vel = vec2(0.0);
    float energy = 0.0;
    #ifndef CELL_PREPASS
    if (uHero > 0.001) {
      vec4 trail = texture2D(tTrail, vUv);
      vel = (trail.rg - ZERO) * 2.0 * uTrailAmt * uHero;
      energy = clamp(trail.b, 0.0, 1.0) * uTrailAmt * uHero;
    }
    #endif
    vec2 smudgeOffset = -vel * (0.11 * energy + 0.04 * energy * energy);
    float revealMask = smoothstep(0.06, 0.58, energy);

    float emptyMix = mix(1.0, smoothstep(0.005, 0.08, tr), uHero);
    float parallaxDamp = (1.0 - smoothstep(0.04, 0.38, tr)) * uHero;
    vec2 roomParallax = uParallax * 0.008 * parallaxDamp;
    vec2 textParallax = uParallax * 0.022 * parallaxDamp;
    vec2 fgParallax   = -uParallax * 0.012 * parallaxDamp;

    // === LAYER 1: THE ROOM (always the same pipeline, start to end) ===
    #ifdef CELL_PREPASS
    vec2 dof = vec2(0.0026, 0.0026 * aspect) * toScreen;
    vec2 bgUv = snappedUv + roomParallax + smudgeOffset * 0.45;
    vec3 soft =
      room(bgUv, emptyMix, halfRes) * 0.36 +
      room(bgUv + vec2(dof.x, dof.y), emptyMix, halfRes) * 0.16 +
      room(bgUv + vec2(-dof.x, dof.y), emptyMix, halfRes) * 0.16 +
      room(bgUv + vec2(dof.x, -dof.y), emptyMix, halfRes) * 0.16 +
      room(bgUv + vec2(-dof.x, -dof.y), emptyMix, halfRes) * 0.16;
    gl_FragColor = vec4(applyDigitalDither(soft, cellCoord, 0.0), 1.0);
    return;
    #endif
    // alpha < 1 marks pixels that must show raw colour (the hovered cover, head, dots, CRT glass)
    vec3 raw = min(centerTex.rgb, vec3(1.0));
    vec3 col = raw;
    float ditherAmt = max(step(0.5, centerTex.a), uRawDither) * (1.0 - uClean);
    if (ditherAmt > 0.001) {
      vec3 dithered;
      if (uCellPre > 0.5 && smudgeOffset.x == 0.0 && smudgeOffset.y == 0.0) {
        dithered = texelFetch(tCell, ivec2(cellCoord), 0).rgb;
      } else {
        vec2 dof = vec2(0.0026, 0.0026 * aspect) * toScreen;
        vec2 bgUv = snappedUv + roomParallax + smudgeOffset * 0.45;
        vec3 soft =
          room(bgUv, emptyMix, halfRes) * 0.36 +
          room(bgUv + vec2(dof.x, dof.y), emptyMix, halfRes) * 0.16 +
          room(bgUv + vec2(-dof.x, dof.y), emptyMix, halfRes) * 0.16 +
          room(bgUv + vec2(dof.x, -dof.y), emptyMix, halfRes) * 0.16 +
          room(bgUv + vec2(-dof.x, -dof.y), emptyMix, halfRes) * 0.16;
        dithered = applyDigitalDither(soft, cellCoord, 0.0);
      }
      col = mix(raw, dithered, ditherAmt);
    }

    // S3: the single's cover. The same brush as on the hero: where it passes, the dither gives
    // way to the clean, smeared, chromatic cover (a stain that follows the hand and fades)
    if (uTileFx > 0.001 && abs(centerTex.a - 0.9) < 0.05) {
      vec4 tt = texture2D(tTrail, vUv);
      vec2 tv = (tt.rg - ZERO) * 2.0;
      float te = clamp(tt.b, 0.0, 1.0);
      float m = smoothstep(0.04, 0.42, te) * uTileFx;
      // hover: the clean cover develops out of the dither from the cursor, cell by cell (a
      // Bayer-ordered front, the same grain as the dither), its edge catching the grout's light
      float hv = uTileHover.z;
      float hoverRim = 0.0;
      if (hv > 0.001) {
        vec2 dq = (vUv - uTileHover.xy) * vec2(aspect, 1.0);
        float R = hv * hv * (3.0 - 2.0 * hv) * 1.15;
        float ahead = length(dq) + bayer4x4(cellCoord) * 0.14 - R;
        m = max(m, (1.0 - step(0.0, ahead)) * uTileFx);
        hoverRim = exp(-abs(ahead) * 38.0) * step(hv, 0.995) * uTileFx;
      }
      if (m > 0.001 || hoverRim > 0.001) {
        vec2 off = -tv * (0.06 * te + 0.03 * te * te);
        // Clamp smear strictly to cover pixels (alpha ≈ 0.9) so edges never pull the dark
        // background inside the rigid tile border (eliminates visible gap on hover)
        vec4 s0 = texture2D(tScene, clamp(vUv + off, vec2(0.001), vec2(0.999)));
        if (abs(s0.a - 0.9) >= 0.05) {
          off *= 0.45;
          s0 = texture2D(tScene, clamp(vUv + off, vec2(0.001), vec2(0.999)));
          if (abs(s0.a - 0.9) >= 0.05) {
            off = vec2(0.0);
            s0 = centerTex;
          }
        }
        vec2 ch = (length(tv) > 0.001 ? normalize(tv) : vec2(1.0, 0.0)) * 0.007 * te;
        vec4 sR = texture2D(tScene, clamp(vUv + off + ch, vec2(0.001), vec2(0.999)));
        vec4 sB = texture2D(tScene, clamp(vUv + off - ch, vec2(0.001), vec2(0.999)));
        vec3 rs = vec3(
          abs(sR.a - 0.9) < 0.05 ? sR.r : s0.r,
          s0.g,
          abs(sB.a - 0.9) < 0.05 ? sB.b : s0.b
        );
        // the stain's rim catches a little light (the grout's glow)
        float rim = smoothstep(0.04, 0.16, te) * (1.0 - smoothstep(0.16, 0.36, te));
        col = mix(col, min(rs, vec3(1.0)) + vec3(0.55, 0.75, 0.85) * rim * 0.18, m);
        col += vec3(0.55, 0.75, 0.85) * hoverRim * 0.35;
      }
    }

    // mouse smear reveals the raw, chromatic room under the cursor
    if (revealMask > 0.001) {
      vec2 rawUv = vUv + roomParallax + smudgeOffset;
      vec2 dir = vel * 0.08 * energy * toScreen;
      vec2 chroma = (length(vel) > 0.001 ? normalize(vel) : vec2(1.0, 0.0)) * (0.010 * energy) * toScreen;
      vec3 smeared = vec3(0.0);
      for (int i = -2; i <= 2; i++) {
        vec2 tap = rawUv + dir * float(i) * 0.45;
        smeared += vec3(
          room(tap + chroma, emptyMix, halfRes).r,
          room(tap, emptyMix, halfRes).g,
          room(tap - chroma, emptyMix, halfRes).b
        );
      }
      smeared = pow(max(smeared / 5.0, vec3(0.0)), vec3(0.92)) * 1.12;
      col = mix(col, smeared, revealMask);
    }

    // === LAYER 2: GIANT WALL-TO-WALL TYPOGRAPHY ===
    float textMask = 0.0;
    float textShadow = 0.0;
    vec3 textCol = vec3(0.0);
    float textBehind = 1.0 - uTextFront;
    // (it comes in through the dither, cell by cell in Bayer order, not by transparency)
    float textGate = uTextReveal > 0.999 ? 1.0 : step(bayer4x4(cellCoord) + 0.0001, uTextReveal);
    float textVis = uHero * textGate * (1.0 - smoothstep(0.03, 0.30, tr));
    if (textVis > 0.001) {
      // PLAY on a VCR: the picture's tracking locks. Bands of rows (3 dither cells high) are
      // thrown sideways, new each tape tick, by an amount that dies away as the type develops
      float lockJ = (1.0 - uTextReveal) * (1.0 - uTextReveal);
      float band = floor(cellCoord.y / 3.0);
      float tick = floor(uTime * 24.0);
      float throwN = hash(vec2(band, tick)) - 0.5;
      float throwOn = step(0.45, hash(vec2(band * 1.7, tick + 3.0)));
      float trackOff = throwN * throwOn * 0.11 * lockJ;
      vec2 textUv = clamp(vUv + textParallax + smudgeOffset * 0.9 + vec2(trackOff, 0.0), vec2(0.0), vec2(1.0));
      vec2 dofText = vec2(0.0018, 0.0018 * aspect);
      vec2 textChroma = (length(vel) > 0.001 ? normalize(vel) : vec2(1.0, 0.0)) * (0.009 * energy)
        + vec2(0.014 * lockJ, 0.0); // (the channels split while it locks)
      float tSoft = (
        texture2D(tText, textUv).a * 0.40 +
        texture2D(tText, clamp(textUv + vec2(dofText.x, dofText.y), vec2(0.0), vec2(1.0))).a * 0.15 +
        texture2D(tText, clamp(textUv + vec2(-dofText.x, dofText.y), vec2(0.0), vec2(1.0))).a * 0.15 +
        texture2D(tText, clamp(textUv + vec2(dofText.x, -dofText.y), vec2(0.0), vec2(1.0))).a * 0.15 +
        texture2D(tText, clamp(textUv + vec2(-dofText.x, -dofText.y), vec2(0.0), vec2(1.0))).a * 0.15
      );
      float tR = texture2D(tText, clamp(textUv + textChroma, vec2(0.0), vec2(1.0))).a;
      float tB = texture2D(tText, clamp(textUv - textChroma, vec2(0.0), vec2(1.0))).a;
      textMask = max(tSoft, max(tR, tB) * 0.65) * textVis;

      float ditherBit = step(bayer4x4(cellCoord), 0.78);
      vec3 textDigital = vec3(0.86, 0.92, 0.95) * mix(0.78, 1.0, ditherBit);
      vec3 textLiquid = vec3(tR * 1.05, tSoft * 0.98, tB * 1.08);
      textCol = mix(textDigital, textLiquid, max(revealMask, lockJ * 0.85));
      textShadow = texture2D(tText, clamp(textUv + vec2(-0.005, 0.008), vec2(0.0), vec2(1.0))).a * textVis * 0.42;

      col *= 1.0 - textShadow * textBehind;
      col = mix(col, textCol, textMask * 0.94 * textBehind);
    }

    // === LAYER 3: CUTOUT YOUNG MULTI -> SHATTERS INTO THE DUST, NEVER REAPPEARS ===
    float burnGlow = 0.0;
    if (uHero > 0.001 && tr <= 0.44) {
      float fgZoom = 1.0 + smoothstep(0.0, 0.45, tr) * 0.12;
      vec2 fgUv = (vUv - 0.5) / fgZoom + 0.5;
      vec2 fgSnappedUv = (snappedUv - 0.5) / fgZoom + 0.5;
      vec2 fgRawUv = coverUv(fgUv + fgParallax + smudgeOffset * 0.72, uRes, halfRes);
      vec2 fgDitherUv = coverUv(fgSnappedUv + fgParallax + smudgeOffset * 0.35, uRes, halfRes);

      float matteRaw = texture2D(tVideo, toMatteUv(fgRawUv)).r;
      float fgAlpha = smoothstep(0.14, 0.72, matteRaw);

      float disProg = clamp((tr - 0.01) / 0.40, 0.0, 1.0);
      if (disProg > 0.001) {
        float disField = disintegrationField(fgUv);
        float cutoff = disProg * 1.18;
        float alive = smoothstep(cutoff - 0.04, cutoff + 0.03, disField);
        burnGlow = smoothstep(0.11, 0.0, abs(disField - cutoff)) * fgAlpha * (1.0 - smoothstep(0.88, 1.0, disProg));
        fgAlpha *= alive;
      }

      if (fgAlpha > 0.001) {
        vec2 sharpStep = vec2(1.0 / uMediaRes.x, 1.0 / (uMediaRes.y * 0.5));
        vec3 fgCenter = texture2D(tVideo, toRgbUv(fgDitherUv)).rgb;
        vec3 fgBlur = (
          texture2D(tVideo, toRgbUv(fgDitherUv + vec2(sharpStep.x, 0.0))).rgb +
          texture2D(tVideo, toRgbUv(fgDitherUv - vec2(sharpStep.x, 0.0))).rgb +
          texture2D(tVideo, toRgbUv(fgDitherUv + vec2(0.0, sharpStep.y))).rgb +
          texture2D(tVideo, toRgbUv(fgDitherUv - vec2(0.0, sharpStep.y))).rgb
        ) * 0.25;
        vec3 fgCrisp = clamp(fgCenter + (fgCenter - fgBlur) * 0.55, vec3(0.0), vec3(1.0));
        vec3 fgDither = applyDigitalDither(fgCrisp, cellCoord, 0.03);

        vec3 fgSmeared = fgDither;
        if (revealMask > 0.001) {
          vec2 dir = vel * 0.065 * energy;
          vec2 chroma = (length(vel) > 0.001 ? normalize(vel) : vec2(1.0, 0.0)) * (0.008 * energy);
          fgSmeared = vec3(0.0);
          for (int i = -2; i <= 2; i++) {
            vec2 tap = fgRawUv + dir * float(i) * 0.45;
            fgSmeared += vec3(
              texture2D(tVideo, toRgbUv(tap + chroma)).r,
              texture2D(tVideo, toRgbUv(tap)).g,
              texture2D(tVideo, toRgbUv(tap - chroma)).b
            );
          }
          fgSmeared = pow(max(fgSmeared / 5.0, vec3(0.0)), vec3(0.92)) * 1.15;
        }

        vec3 multiCol = mix(fgDither, fgSmeared, revealMask);
        float silhouetteEdge = fgAlpha * (1.0 - fgAlpha) * 4.0;
        multiCol += vec3(0.28, 0.45, 0.52) * silhouetteEdge * textMask * 0.35 * textBehind;
        col = mix(col, multiCol, fgAlpha * uHero);
      }
    }
    col += vec3(0.68, 0.92, 1.0) * burnGlow * 1.15;

    // Portrait: typography composited ON TOP of Multi
    if (uTextFront > 0.5 && textVis > 0.001) {
      col *= (1.0 - textShadow * 0.9);
      col = mix(col, textCol, textMask * 0.96);
    }

    // === GLOW: HDR overflow (grout light, settled dust, light through the hole) ===
    // Scale bloom radius & soft-compress peaks on narrow viewports so mobile bursts stay crisp instead of blowing out white
    float narrowK = clamp(min(uRes.x, uRes.y) / (760.0 * max(uDpr, 1.0)), 0.55, 1.0);
    vec3 over = max(centerTex.rgb - 1.0, 0.0);
    // (uGlowTaps: 2 = both rings, 1 = the inner ring only, a little stronger: the adaptive
    // quality's last step on a slow GPU; 0 = none)
    if (uGlowTaps > 0.5 && glowCanAdd(sampleUv)) {
      vec2 px = 1.0 / uRes;
      bool outer = uGlowTaps > 1.5;
      float wIn = outer ? 0.32 : 0.44;
      for (int i = 0; i < 8; i++) {
        float a = float(i) * 0.785398;
        vec2 o = vec2(cos(a), sin(a));
        over += max(texture2D(tScene, sampleUv + o * px * 9.0 * uDpr * narrowK).rgb - 1.0, 0.0) * wIn;
        if (outer) over += max(texture2D(tScene, sampleUv + o * px * 22.0 * uDpr * narrowK).rgb - 1.0, 0.0) * 0.16;
      }
    }
    vec3 glowSoft = over / (1.0 + over * mix(0.65, 0.28, narrowK));
    col += glowSoft * vec3(0.72, 0.92, 1.0) * 0.55;

    // S8: the hero frame for the TV's glass gets no film here (the screen pass adds it once)
    if (uNoFilm > 0.5) {
      gl_FragColor = vec4(col, 1.0);
      return;
    }

    // === FILM: scanlines, cursor rim, charge halo, grain, vignette ===
    float scan = 0.97 + 0.03 * sin(gl_FragCoord.y * 1.4);
    float rim = smoothstep(0.04, 0.20, energy) * (1.0 - smoothstep(0.22, 0.55, energy));
    col = col * scan + vec3(0.32, 0.52, 0.58) * rim * 0.22;
    // Hero Hold-to-Charge subtle radial tension ring
    if (uHero > 0.001 && uChargePos.z > 0.005) {
      vec2 cd = (vUv - uChargePos.xy) * vec2(aspect, 1.0);
      float cDist = length(cd);
      float cR = mix(0.06, 0.21, uChargePos.z);
      float cRing = exp(-pow((cDist - cR) / 0.022, 2.0)) * uChargePos.z * uHero;
      float cCore = exp(-(cDist * cDist) / 0.03) * uChargePos.z * uHero;
      col += vec3(0.58, 0.88, 0.98) * (cRing * 0.42 + cCore * 0.14);
    }
    float grain = (hash(gl_FragCoord.xy + fract(uTime * 31.7)) - 0.5) * 0.022;
    float vig = 1.0 - smoothstep(0.45, 1.28, length((vUv - 0.5) * vec2(1.15, 1.05)));
    col = col * mix(0.76, 1.0, vig) + grain;

    // === 3D OPTICAL CRYSTAL GLASS MAGNIFYING LOUPE (Dark Lost Media clinical optics, S7) ===
    // Smooth spherical convex magnification (1.85x) + prismatic RGB dispersion + icy teal-silver glass rim
    if (uLoupe.z > 0.004) {
      vec2 lDelta = vUv - uLoupe.xy;
      vec2 lMetric = vec2(lDelta.x * aspect, lDelta.y);
      float lDist = length(lMetric);
      float R = uLoupe.w * mix(0.62, 1.0, uLoupe.z);

      // Subtle dark glass rim shadow (shifts slightly with optical inertia velocity)
      vec2 shOff = vec2(0.007, -0.012) - clamp(uLoupeVel * 0.014, vec2(-0.008), vec2(0.008));
      float shDist = length(lMetric - shOff);
      float dropSh = smoothstep(R * 1.28, R * 0.88, shDist) * smoothstep(R * 0.96, R * 1.04, lDist);
      col *= 1.0 - dropSh * 0.35 * uLoupe.z;

      if (lDist < R * 1.02) {
        float rn = clamp(lDist / max(R, 0.0001), 0.0, 1.0);
        float inside = 1.0 - smoothstep(0.965, 1.0, rn);
        float zCurve = sqrt(max(1.0 - rn * rn, 0.0));
        float magScale = mix(0.54, 0.88, pow(rn, 2.2));
        vec2 magUv = uLoupe.xy + lDelta * magScale;
        // Isotropic (aspect-corrected) dispersion concentrated near the curved rim so fine print in the center stays razor-sharp
        vec2 rDir = normalize(lMetric + vec2(0.00001)) * vec2(1.0 / aspect, 1.0);
        float velBoost = clamp(length(uLoupeVel) * 0.65, 0.0, 0.75);
        float disp = (0.0085 + 0.0045 * velBoost) * pow(rn, 2.8) * uLoupe.z;
        vec2 velPrism = clamp(uLoupeVel * 0.0032, vec2(-0.004), vec2(0.004)) * rn * uLoupe.z;
        vec3 lensRgb = vec3(
          texture2D(tScene, clamp(magUv + rDir * disp + velPrism, vec2(0.001), vec2(0.999))).r,
          texture2D(tScene, clamp(magUv, vec2(0.001), vec2(0.999))).g,
          texture2D(tScene, clamp(magUv - rDir * disp - velPrism, vec2(0.001), vec2(0.999))).b
        );
        // Micro-sharpening + subtle optical clarity lift inside lens (reveals fine print & tracklist!)
        vec2 px = 1.0 / uRes;
        vec3 blurL = (
          texture2D(tScene, clamp(magUv + vec2(px.x, 0.0) * 1.35, vec2(0.001), vec2(0.999))).rgb +
          texture2D(tScene, clamp(magUv - vec2(px.x, 0.0) * 1.35, vec2(0.001), vec2(0.999))).rgb +
          texture2D(tScene, clamp(magUv + vec2(0.0, px.y) * 1.35, vec2(0.001), vec2(0.999))).rgb +
          texture2D(tScene, clamp(magUv - vec2(0.0, px.y) * 1.35, vec2(0.001), vec2(0.999))).rgb
        ) * 0.25;
        lensRgb = clamp((lensRgb + (lensRgb - blurL) * 0.55) * 1.08, 0.0, 1.0);

        vec3 glassN = normalize(vec3(lMetric / max(R, 0.0001), max(zCurve, 0.08)));
        float fres = pow(1.0 - max(glassN.z, 0.0), 3.2);
        vec3 Lspec = normalize(vec3(-0.45, 0.65, 0.62));
        float crescent = pow(max(dot(glassN, Lspec), 0.0), 42.0) * 0.48;
        float rimBevel = exp(-pow((rn - 0.96) / 0.030, 2.0));
        lensRgb += vec3(0.75, 0.94, 1.0) * (crescent + fres * 0.28 + rimBevel * 0.52);

        col = mix(col, lensRgb, inside * uLoupe.z);
      }
    }

    // flying dust sits on top of everything (premultiplied)
    if (uDustOn > 0.5) {
      vec4 dust = texture2D(tDust, vUv);
      col = col * (1.0 - dust.a) + dust.rgb;
    }

    gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  }
`;

// ---------------------------------------------------------------------
// THE DUST: 16,640 points. Multi shatters into dots that swirl in perspective, then
// are drawn into the grout the wall lights at the hand-off (handoffLit) on the REAL 3D wall: the
// destination is a world point projected by the story camera.
// Drawn twice from the same buffer:
//  uMode 0 (overlay): the flying dots, raw colour, on top of Multi and the type
//  uMode 1 (wall):    the settled dots, rendered INTO the 3D scene with the same HDR
//                     light as the grout glow, so they get the same dither and bloom.
//                     While the dust hands over to the wall's own grout light (uHandoff)
//                     both are the same pixels through the same pipeline.
// ---------------------------------------------------------------------
export const DUST_VERT = /* glsl */ `
  uniform sampler2D tVideo;
  uniform vec2 uRes;
  uniform vec2 uMediaRes;
  uniform float uTr;
  uniform float uTime;
  uniform float uDpr;
  uniform float uMode;

  varying vec3 vColor;
  varying float vAlpha;

  ${GLSL_COMMON}
  ${GLSL_TILE_STATE}
  ${GLSL_CRACKS}

  void hide() {
    gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
    gl_PointSize = 0.0;
    vAlpha = 0.0;
    vColor = vec3(0.0);
  }

  void main() {
    vec2 gridUv = position.xy;
    float index = position.z;

    float tr = clamp(uTr, 0.0, 1.0);
    float disProg = clamp((tr - 0.01) / 0.40, 0.0, 1.0);

    vec2 halfRes = vec2(uMediaRes.x, uMediaRes.y * 0.5);
    float fgZoom = 1.0 + smoothstep(0.0, 0.45, tr) * 0.12;
    vec2 fgUv = (gridUv - 0.5) / fgZoom + 0.5;
    vec2 mediaUv = clamp(coverUv(fgUv, uRes, halfRes), vec2(0.001), vec2(0.999));

    float matte = texture2D(tVideo, vec2(mediaUv.x, 0.004 + mediaUv.y * 0.492)).r;
    float field = disintegrationField(fgUv);
    float cutoff = disProg * 1.18;
    float age = max(0.0, (cutoff - field) * 1.65);

    if (matte < 0.24 || age <= 0.001 || tr >= 0.5 || disProg <= 0.001) {
      hide();
      return;
    }

    float r1 = hash(gridUv * 173.1);
    float r2 = hash(gridUv * 391.7);
    float r3 = hash(gridUv * 719.3);

    // Phase 1: explosive vortex in perspective space
    float burst = clamp(age, 0.0, 1.0);
    float angle = (tr * 4.8 + r3 * 6.28318) + gridUv.y * 4.6 + uTime * 0.55;
    vec2 outward = normalize(gridUv - vec2(0.5, 0.44) + vec2((r1 - 0.5) * 0.42, (r2 - 0.5) * 0.42));
    vec2 xySwirl = gridUv
      + outward * (burst * (0.26 + r3 * 0.38))
      + vec2(cos(angle), sin(angle)) * (0.055 + burst * 0.12);
    float zDepth = sin(clamp(tr * 1.45, 0.0, 1.0) * 3.14159) * (0.45 + r3 * 0.72);

    // Phase 2: drawn into the grout the wall lights up at the hand-off (handoffLit),
    // dense where that grout glows brightest
    vec2 holeCell = vec2(${fx(HOLE_CELL.x)}, ${fx(HOLE_CELL.y)});
    vec2 cell = floor(holeCell);
    for (int k = 0; k < 12; k++) {
      vec2 rr = vec2(
        fract(index * 0.7548776662 + 0.13 + float(k) * 0.3183),
        fract(index * 0.5698402909 + 0.37 + float(k) * 0.5371)
      );
      vec2 c = floor(holeCell + (rr - 0.5) * 13.0);
      float lit = handoffLit(c);
      if (fract(index * 0.3819660113 + float(k) * 0.6180339887) < lit * lit) { cell = c; break; }
    }
    float edgeSel = fract(index * 0.1234567 + 0.71);
    float along = fract(index * 0.4142135 + 0.29);
    vec2 local = edgeSel < 0.25 ? vec2(along, 0.0)
               : edgeSel < 0.5  ? vec2(along, 1.0)
               : edgeSel < 0.75 ? vec2(0.0, along)
               :                  vec2(1.0, along);
    vec3 wDest = vec3(
      ${fx(WALL_LEFT)} + (cell.x + local.x) * ${fx(PITCH_X)},
      ${fx(WALL_TOP)} - (cell.y + local.y) * ${fx(PITCH_Y)},
      ${fx(WALL_Z + 0.002)}
    );
    vec4 dc = projectionMatrix * viewMatrix * vec4(wDest, 1.0);
    vec2 destUv = dc.xy / max(dc.w, 0.0001) * 0.5 + 0.5;

    // the dot lands just as its tile's grout lights up: invert the crack-front curve
    // (story.config crackFront) for this tile, so dust and light arrive together
    float tArr = pow(clamp((crackDist(cell) - 0.2 - ${fx(FRONT_MIN)}) / ${fx(FRONT_MAX - FRONT_MIN)}, 0.0, 1.0), ${fx(1 / FRONT_POW)});
    float vhArr = min(${fx(BEATS.charge[0])} + ${fx(BEATS.charge[1] - BEATS.charge[0])} * tArr, 88.0);
    float trArr = vhArr / ${fx(HERO_TR_END_VH)} * 0.5;
    float flight = 0.2 + r3 * 0.05;
    float convergeRaw = clamp((tr - (trArr - flight)) / flight, 0.0, 1.0);
    float converge = convergeRaw * convergeRaw * (3.0 - 2.0 * convergeRaw);

    float persp = 1.0 / max(0.32, 1.0 - zDepth * 0.46 * (1.0 - converge));
    vec2 projectedSwirl = (xySwirl - 0.5) * persp + 0.5;
    float spiral = (1.0 - converge) * converge * 2.4 * (r1 - 0.5);
    vec2 toDest = destUv - projectedSwirl;
    vec2 swirlPerp = vec2(-toDest.y, toDest.x) * spiral;
    vec2 finalUv = mix(projectedSwirl, destUv, converge) + swirlPerp;

    float fadeIn = smoothstep(0.0, 0.07, age);
    float alpha = fadeIn * smoothstep(0.24, 0.60, matte);
    float settle = smoothstep(0.55, 1.0, converge);

    if (uMode < 0.5) {
      vec3 multiRgb = texture2D(tVideo, vec2(mediaUv.x, 0.504 + mediaUv.y * 0.492)).rgb;
      float birthFlash = exp(-age * 6.5);
      vec3 multiDotCol = multiRgb * 1.15 + vec3(0.10, 0.22, 0.26);
      vec3 groutGlow = vec3(0.86, 0.98, 1.0);
      vColor = mix(multiDotCol, groutGlow, converge);
      vColor = mix(vColor, vec3(0.82, 0.92, 0.95), birthFlash * 0.45);
      vAlpha = alpha * (1.0 - settle);
    } else {
      // == the wall's grout light: photo grout + GROUT_LIGHT (Room.jsx / TileWall.jsx)
      vColor = vec3(0.12, 0.15, 0.17) + ${GROUT_LIGHT};
      // each dot soaks into the grout a moment after it lands, while that grout lights up
      float soak = smoothstep(trArr + 0.004, trArr + 0.03 + r2 * 0.015, tr);
      vAlpha = alpha * settle * (1.0 - soak);
    }
    if (vAlpha < 0.004) {
      hide();
      return;
    }

    gl_Position = vec4(finalUv * 2.0 - 1.0, 0.0, 1.0);
    float narrowDust = clamp(min(uRes.x, uRes.y) / (760.0 * max(uDpr, 1.0)), 0.48, 1.0);
    float cellPx = max(1.6, 2.7 * uDpr * narrowDust);
    float flightSize = (2.1 + r3 * 2.0) * persp * uDpr * narrowDust;
    gl_PointSize = clamp(mix(flightSize, cellPx * 1.05, converge), 1.2, 10.0 * narrowDust);
    vAlpha *= mix(0.62, 1.0, narrowDust);
  }
`;

export const DUST_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    if (vAlpha <= 0.004) discard;
    vec2 c = abs(gl_PointCoord - 0.5);
    float edge = max(c.x, c.y);
    float mask = 1.0 - smoothstep(0.36, 0.5, edge);
    gl_FragColor = vec4(vColor, vAlpha * mask);
  }
`;
