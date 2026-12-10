import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { FULLSCREEN_VERT, TRAIL_FRAG, COMPOSITE_FRAG, DUST_VERT, DUST_FRAG, GLOWMAX_REDUCE_FRAG, GLOWMAX_DILATE_FRAG } from './hero/heroShaders';
import { isTextFront, renderTypographyCanvas } from './hero/typography';
import { markHeroTypeReady, markHeroVideoReady, markStoryWarm, isStoryReady, markWorldCompiled } from './storyReady';
import { detectHdrFboType } from './fboType';
import { waveState } from '../lib/waveState';
import { updateSpatialAudio } from '../audio/spatialBridge';
import { getSoundLevel } from '../audio/sound';
import { isMenuModalOpen } from '../lib/modalState';
import { isReducedMotion } from '../lib/reducedMotion';
import { loadRawTexture } from '../lib/rawTexture';
import { DITHER_CELL } from '../lib/ditherCell';
import { getGpuTimer } from './quality/gpuTimer';

const _proj = new THREE.Matrix4();

function hasStackedVideoFrame(video) {
  return video && !video.error && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA
    && video.videoWidth > 2 && video.videoHeight > 2;
}

// THE WARM-UP: every shader of both scenes compiled (hidden objects too: the tower before the
// turn, the studio before the reveal) and every texture / model uploaded, off-screen, into a
// target of the same type as the real ones (so the programs match). Hidden objects are shown
// only for the synchronous part (no real frame ever sees them).
const _warmCam = new THREE.PerspectiveCamera(30, 1, 0.01, 10);
_warmCam.position.set(0, 0, 0.6);
_warmCam.lookAt(0, 0, 0);
_warmCam.updateMatrixWorld();
function showHidden(scene, into) {
  scene.traverse((o) => {
    if (!o.visible) {
      o.visible = true;
      into.push(o);
    }
  });
  return into;
}
const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

async function warmUp(gl, scene, camera, studio, dustScene, fboType, lensU, fallbackTex) {
  const rt = new THREE.WebGLRenderTarget(64, 64, { type: fboType });
  const prev = gl.getRenderTarget();
  let hidden = showHidden(studio, showHidden(scene, []));
  gl.setRenderTarget(rt);
  const compiling = gl.compileAsync
    ? Promise.all([
        gl.compileAsync(scene, camera),
        gl.compileAsync(studio, _warmCam),
        gl.compileAsync(dustScene, camera) // the hero's flying dust (its own pass, first scroll)
      ])
    : Promise.resolve();
  gl.setRenderTarget(prev);
  hidden.forEach((o) => (o.visible = false));
  try {
    await compiling;
  } catch {
    /* compiled synchronously on the first draw below */
  }
  // Textures first, one a frame (the big photos in strips), so the warm draws below find them
  // all on the GPU already: drawn first, the studio uploaded ~16 MB of images in one frame
  // (a 0.4-0.8 s freeze of the live hero).
  await nextFrame();
  const early = new Set();
  collectTextures(scene, early);
  collectTextures(studio, early);
  for (const t of early) {
    if (!textureReady(gl, t)) continue;
    if (canStrip(gl, t)) {
      const job = stripBegin(gl, t);
      while (_stripJobs.has(job)) {
        await nextFrame();
        stripStep(gl, job, STRIP_ROWS);
      }
    } else gl.initTexture(t);
    await nextFrame();
  }
  // Spread the tiny 64x64 warm draws and texture uploads across frames so background warm-up
  // never causes a main-thread hitch after the Hero is already live.
  const draws = [
    [scene, camera, false],
    [studio, _warmCam, true],
    [dustScene, camera, false]
  ];
  for (const [targetScene, targetCam, unbindLens] of draws) {
    const prevTex = unbindLens && lensU?.tWorld ? lensU.tWorld.value : null;
    if (unbindLens && lensU?.tWorld) lensU.tWorld.value = fallbackTex;
    hidden = showHidden(targetScene, []);
    const p0 = gl.getRenderTarget();
    gl.setRenderTarget(rt);
    gl.render(targetScene, targetCam);
    gl.setRenderTarget(p0);
    hidden.forEach((o) => (o.visible = false));
    if (unbindLens && lensU?.tWorld) lensU.tWorld.value = prevTex;
    await nextFrame();
  }
  rt.dispose();
  // Upload ready textures in small per-frame batches so no single frame stalls
  const all = new Set();
  collectTextures(scene, all);
  collectTextures(studio, all);
  let batch = 0;
  for (const t of all) {
    if (textureReady(gl, t)) {
      gl.initTexture(t);
      if (++batch >= 2) {
        batch = 0;
        await nextFrame();
      }
    }
  }
}

// A big photo (an ImageBitmap of 1-4 Mpx) sent to the GPU whole blocks the main thread for
// 60-100 ms on a 2-core laptop; sent as horizontal strips of the same bitmap it is a few ms a
// strip (and less in all). The texture is allocated by three itself (same format, same
// parameters), its level 0 filled strip by strip, then its mip chain built once, exactly as
// three's own upload does it: the same texels, only spread over frames. Until a texture's last
// strip is in, nothing may sample it: flushStrips() finishes them all at once before any real
// frame of the studio (the only scene whose textures are big enough to be cut).
const STRIP_MIN_PX = 1024 * 1024;
const STRIP_ROWS = 256;
const _stripJobs = new Set();
function canStrip(gl, t) {
  const img = t.image;
  const max = gl.capabilities.maxTextureSize;
  return (
    gl.capabilities.isWebGL2 &&
    typeof ImageBitmap !== 'undefined' &&
    img instanceof ImageBitmap &&
    !t.isDataTexture &&
    !t.isCompressedTexture &&
    !t.isVideoTexture &&
    t.mipmaps.length === 0 &&
    t.format === THREE.RGBAFormat &&
    t.type === THREE.UnsignedByteType &&
    img.width * img.height >= STRIP_MIN_PX &&
    img.width <= max &&
    img.height <= max
  );
}
function stripBegin(gl, t) {
  // allocation only: three skips the pixel upload of a source whose data is not ready
  t.source.dataReady = false;
  try {
    gl.initTexture(t);
  } finally {
    t.source.dataReady = true;
  }
  const job = { t, y: 0, version: t.source.version };
  _stripJobs.add(job);
  return job;
}
function stripStep(gl, job, rows) {
  const { t } = job;
  const img = t.image;
  const props = gl.properties.get(t);
  // re-uploaded or freed meanwhile (needsUpdate, dispose): three owns it again
  if (!props.__webglTexture || t.source.version !== job.version || !(img instanceof ImageBitmap)) {
    _stripJobs.delete(job);
    return;
  }
  const g = gl.getContext();
  const st = gl.state;
  st.bindTexture(g.TEXTURE_2D, props.__webglTexture, g.TEXTURE0);
  st.pixelStorei(g.UNPACK_ALIGNMENT, t.unpackAlignment);
  const h = Math.min(rows, img.height - job.y);
  g.pixelStorei(g.UNPACK_SKIP_ROWS, job.y);
  st.texSubImage2D(g.TEXTURE_2D, 0, 0, job.y, img.width, h, g.RGBA, g.UNSIGNED_BYTE, img);
  g.pixelStorei(g.UNPACK_SKIP_ROWS, 0);
  job.y += h;
  if (job.y >= img.height) {
    if (t.generateMipmaps && t.mipmapsAutoUpdate !== false) g.generateMipmap(g.TEXTURE_2D);
    _stripJobs.delete(job);
  }
}
function flushStrips(gl) {
  for (const job of [..._stripJobs]) while (_stripJobs.has(job)) stripStep(gl, job, Infinity);
}

// Shaders are compiled up front (warmUp), but a texture only reaches the GPU on the first frame
// that draws it: the LOST MEDIA box's cover, the merch backdrop type, the album covers each
// stalled their first appearance (a mip chain of a big image is built right then). This feeds
// them to the GPU one by one while the page is idle, long before they are needed.
function collectTextures(root, into) {
  root?.traverse((o) => {
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m) continue;
      for (const k in m) if (m[k]?.isTexture) into.add(m[k]);
      if (m.uniforms) {
        for (const k in m.uniforms) {
          const v = m.uniforms[k]?.value;
          if (v?.isTexture) into.add(v);
          else if (Array.isArray(v)) v.forEach((x) => x?.isTexture && into.add(x));
        }
      }
    }
  });
  return into;
}
function textureReady(gl, t) {
  if (t.isVideoTexture || t.isRenderTargetTexture || t.version === 0) return false;
  const img = t.image;
  if (!img || (!t.isDataTexture && !(img.width > 0 || img.videoWidth > 0))) return false;
  if (img.complete === false) return false;
  const p = gl.properties.get(t);
  return !p.__webglTexture || p.__version !== t.version;
}
function countMeshes(root) {
  let n = 0;
  root.traverse((o) => {
    if (o.material) n++;
  });
  return n;
}

function startTextureTrickle(gl, getRoots) {
  const until = performance.now() + 90000;
  const idle = window.requestIdleCallback ?? ((f) => setTimeout(() => f({ timeRemaining: () => 8 }), 1));
  const cancelIdle = window.cancelIdleCallback ?? clearTimeout;
  let stopped = false;
  let timerId = 0;
  let idleId = 0;
  const step = () => {
    idleId = 0;
    if (stopped || performance.now() > until) return;
    const all = new Set();
    getRoots().forEach((r) => collectTextures(r, all));
    const next = [...all].find((t) => textureReady(gl, t));
    if (next) gl.initTexture(next);
    // one per idle slot (each can be a few ms); look again for late arrivals now and then
    timerId = setTimeout(() => {
      timerId = 0;
      if (!stopped) idleId = idle(step, { timeout: 3000 });
    }, next ? 250 : 2500);
  };
  timerId = setTimeout(() => {
    timerId = 0;
    if (!stopped) idleId = idle(step, { timeout: 3000 });
  }, 2500);
  return () => {
    stopped = true;
    if (timerId) clearTimeout(timerId);
    if (idleId) cancelIdle(idleId);
  };
}

// =====================================================================
// The ONE render pipeline of the story, from the first frame of the hero to the end:
//  1. mouse trail (ping-pong, hero only)
//  2. the 3D world -> HDR target (incl. the settled dust, as part of the wall)
//     from the reveal on (S6): the world -> its own target (the reflection in the lens),
//     and the studio (Multi's head, the glasses) -> the HDR target instead
//  3. the flying dust -> its own target (hero only)
//  4. composite: Bayer dither of the room + the hero layers + glow + film -> screen
// =====================================================================

const TRAIL_SIZE = 256;
const GRID_X = 160;
const GRID_Y = 104;

function rawTexture(tex) {
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  return tex;
}

function solidTexture(r, g, b, a) {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1);
  rawTexture(t);
  t.needsUpdate = true;
  return t;
}

function createDustGeometry() {
  // [u, v, index] per point (stored in `position` so three knows the draw count)
  const data = new Float32Array(GRID_X * GRID_Y * 3);
  let p = 0;
  let idx = 0;
  for (let y = 0; y < GRID_Y; y++) {
    for (let x = 0; x < GRID_X; x++) {
      data[p++] = (x + 0.5) / GRID_X;
      data[p++] = (y + 0.5) / GRID_Y;
      data[p++] = idx++;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(data, 3));
  return geo;
}

export default function Compositor({ state }) {
  const { gl, scene, camera, size } = useThree();
  const supportsDust = gl.capabilities.maxVertexTextures > 0;
  const fboType = useMemo(() => detectHdrFboType(gl), [gl]);
  // (the room's cells need a 32-bit float target to hold the palette's exact values)
  const cellPreOn = useMemo(() => gl.capabilities.isWebGL2 && gl.extensions.has('EXT_color_buffer_float'), [gl]);

  // ---------- render targets ----------
  const targets = useMemo(() => {
    const sceneRT = new THREE.WebGLRenderTarget(1, 1, {
      type: fboType,
      depthBuffer: true,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter
    });
    const dustRT = new THREE.WebGLRenderTarget(1, 1, {
      type: fboType,
      depthBuffer: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter
    });
    const trailOpts = {
      type: THREE.UnsignedByteType,
      depthBuffer: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping
    };
    const trailA = new THREE.WebGLRenderTarget(TRAIL_SIZE, TRAIL_SIZE, trailOpts);
    const trailB = new THREE.WebGLRenderTarget(TRAIL_SIZE, TRAIL_SIZE, trailOpts);
    // first read: "no velocity, no energy"
    const init = new Uint8Array(TRAIL_SIZE * TRAIL_SIZE * 4);
    for (let i = 0; i < init.length; i += 4) {
      init[i] = 128;
      init[i + 1] = 128;
      init[i + 2] = 0;
      init[i + 3] = 255;
    }
    const trailInit = new THREE.DataTexture(init, TRAIL_SIZE, TRAIL_SIZE);
    rawTexture(trailInit);
    trailInit.needsUpdate = true;
    // the world as seen in Multi's sunglasses (S6)
    const worldRT = new THREE.WebGLRenderTarget(1, 1, {
      type: fboType,
      depthBuffer: true,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter
    });
    // S8: the hero frame, for the TV's last channel (composited like the first screen)
    const heroRT = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.UnsignedByteType,
      depthBuffer: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter
    });
    // ...and on narrow screens a landscape (4:3) copy without the type: the TV shows the whole
    // film with its sides, and only zooms into the upright hero frame as the camera dives in
    const heroWideRT = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.UnsignedByteType,
      depthBuffer: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter
    });
    // the glow's map (heroShaders: GLOWMAX_*): 1/8 of the scene, the scene's own float format
    const glowOpts = { type: fboType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
    // the room's cells: one texel per dither cell, 32-bit float (the palette's exact values)
    const cellRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.FloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    const glowH = new THREE.WebGLRenderTarget(1, 1, glowOpts); // 1/2 (the first step)
    const glowQ = new THREE.WebGLRenderTarget(1, 1, glowOpts); // 1/4
    const glowA = new THREE.WebGLRenderTarget(1, 1, glowOpts);
    const glowB = new THREE.WebGLRenderTarget(1, 1, glowOpts);
    return { sceneRT, dustRT, trailA, trailB, trailInit, worldRT, heroRT, heroWideRT, glowH, glowQ, glowA, glowB, cellRT };
  }, [fboType]);

  // the studio's lens samples this
  useEffect(() => {
    state.current.worldTex = targets.worldRT.texture;
    state.current.heroTex = targets.heroRT.texture;
  }, [state, targets]);

  // ---------- media: stacked video (Multi + matte), poster, typography ----------
  const media = useMemo(
    () => ({
      fallback: solidTexture(12, 16, 19, 255),
      poster: null,
      videoTex: null,
      text: solidTexture(0, 0, 0, 0),
      res: new THREE.Vector2(960, 1280)
    }),
    []
  );

  // ---------- passes ----------
  const passes = useMemo(() => {
    const quadGeo = new THREE.PlaneGeometry(2, 2);
    const orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    const trailMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: TRAIL_FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        u_prevTrail: { value: targets.trailInit },
        u_resolution: { value: new THREE.Vector2(TRAIL_SIZE, TRAIL_SIZE) },
        u_mouse: { value: new THREE.Vector2(0.5, 0.5) },
        u_prevMouse: { value: new THREE.Vector2(0.5, 0.5) },
        u_velocity: { value: new THREE.Vector2() },
        u_aspect: { value: 1 },
        u_active: { value: 0 },
        u_dt: { value: 1 / 60 },
        u_time: { value: 0 },
        u_charge: { value: 0 }
      }
    });
    const trailScene = new THREE.Scene();
    const trailQuad = new THREE.Mesh(quadGeo, trailMat);
    trailQuad.frustumCulled = false;
    trailScene.add(trailQuad);

    const compMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: COMPOSITE_FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tScene: { value: targets.sceneRT.texture },
        tDust: { value: targets.dustRT.texture },
        tTrail: { value: targets.trailInit },
        tVideo: { value: media.fallback },
        tText: { value: media.text },
        uRes: { value: new THREE.Vector2(1, 1) },
        uMediaRes: { value: media.res },
        uParallax: { value: new THREE.Vector2() },
        uDpr: { value: 1 },
        uTime: { value: 0 },
        uGlowTaps: { value: 2 },
        uTr: { value: 0 },
        uHero: { value: 1 },
        uTrailAmt: { value: 1 },
        uTextReveal: { value: 0 },
        uTextFront: { value: 0 },
        uDustOn: { value: 0 },
        uClean: { value: 0 },
        uRawDither: { value: 0 },
        uBreach: { value: 0 },
        uLoupe: { value: new THREE.Vector4(0.5, 0.5, 0, 0.125) },
        uLoupeVel: { value: new THREE.Vector2(0, 0) },
        uNoFilm: { value: 0 },
        uWave: { value: new THREE.Vector4(0, 0, 0, 0) },
        uWave2: { value: new THREE.Vector3(0, 0, 0) },
        uTileFx: { value: 0 },
        uTileHover: { value: new THREE.Vector3(0.5, 0.5, 0) },
        uCellK: { value: 1 },
        uCellCss: { value: DITHER_CELL },
        uChargePos: { value: new THREE.Vector3(0.5, 0.5, 0) },
        tGlowMax: { value: media.fallback },
        uGlowMaxOn: { value: 0 },
        tCell: { value: media.fallback },
        uCellPre: { value: 0 }
      }
    });
    // the room's cells (heroShaders: tCell): the composite itself, one fragment per dither
    // cell, sharing the composite's uniforms (the very same values, set once per frame)
    const cellMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: COMPOSITE_FRAG,
      defines: { CELL_PREPASS: '' },
      depthTest: false,
      depthWrite: false,
      uniforms: compMat.uniforms
    });
    const cellScene = new THREE.Scene();
    const cellQuad = new THREE.Mesh(quadGeo, cellMat);
    cellQuad.frustumCulled = false;
    cellScene.add(cellQuad);

    // the glow's map: reduce (2x2, three times: 8x8 blocks), then spread across and down
    const glowReduceMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: GLOWMAX_REDUCE_FRAG,
      defines: { BLOCK: 2, FIRST: 'true' },
      depthTest: false,
      depthWrite: false,
      uniforms: { tSrc: { value: targets.sceneRT.texture } }
    });
    const glowReduce2Mat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: GLOWMAX_REDUCE_FRAG,
      defines: { BLOCK: 2, FIRST: 'false' },
      depthTest: false,
      depthWrite: false,
      uniforms: { tSrc: { value: targets.glowQ.texture } }
    });
    const glowDilateMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: GLOWMAX_DILATE_FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: { tSrc: { value: targets.glowA.texture }, uDir: { value: new THREE.Vector2(1, 0) }, uRadius: { value: 1 } }
    });
    const glowReduceScene = new THREE.Scene();
    const glowReduceQuad = new THREE.Mesh(quadGeo, glowReduceMat);
    glowReduceQuad.frustumCulled = false;
    glowReduceScene.add(glowReduceQuad);
    const glowReduce2Scene = new THREE.Scene();
    const glowReduce2Quad = new THREE.Mesh(quadGeo, glowReduce2Mat);
    glowReduce2Quad.frustumCulled = false;
    glowReduce2Scene.add(glowReduce2Quad);
    const glowDilateScene = new THREE.Scene();
    const glowDilateQuad = new THREE.Mesh(quadGeo, glowDilateMat);
    glowDilateQuad.frustumCulled = false;
    glowDilateScene.add(glowDilateQuad);

    const compScene = new THREE.Scene();
    const compQuad = new THREE.Mesh(quadGeo, compMat);
    compQuad.frustumCulled = false;
    compScene.add(compQuad);

    // dust: one buffer, two materials (flying overlay / settled-in-the-wall)
    const dustGeo = createDustGeometry();
    const dustUniforms = {
      tVideo: { value: media.fallback },
      uRes: { value: new THREE.Vector2(1, 1) },
      uMediaRes: { value: media.res },
      uTr: { value: 0 },
      uTime: { value: 0 },
      uDpr: { value: 1 }
    };
    const makeDustMat = (mode) =>
      new THREE.ShaderMaterial({
        vertexShader: DUST_VERT,
        fragmentShader: DUST_FRAG,
        uniforms: { ...dustUniforms, uMode: { value: mode } },
        transparent: true,
        depthTest: false,
        depthWrite: false
      });
    const dustOverlay = new THREE.Points(dustGeo, makeDustMat(0));
    dustOverlay.frustumCulled = false;
    const dustScene = new THREE.Scene();
    dustScene.add(dustOverlay);
    const dustWall = new THREE.Points(dustGeo, makeDustMat(1));
    dustWall.frustumCulled = false;
    dustWall.renderOrder = 10; // after the wall
    dustWall.visible = false;

    return { quadGeo, orthoCam, trailMat, trailScene, compMat, compScene, dustGeo, dustUniforms, dustOverlay, dustScene, dustWall, glowReduceMat, glowReduce2Mat, glowDilateMat, glowReduceScene, glowReduce2Scene, glowDilateScene, cellMat, cellScene };
  }, [targets, media]);

  // the settled dust lives in the 3D world, on the wall
  useEffect(() => {
    scene.add(passes.dustWall);
    return () => scene.remove(passes.dustWall);
  }, [scene, passes]);

  // ---------- video + poster ----------
  useEffect(() => {
    let disposed = false;
    // (decoded off the main thread: lib/rawTexture)
    loadRawTexture('/hero-poster-stacked.jpg').then((tex) => {
      if (!tex) return;
      if (disposed) {
        tex.dispose();
        return;
      }
      media.poster = rawTexture(tex);
    });
    return () => {
      disposed = true;
      media.poster?.dispose();
      media.videoTex?.dispose();
    };
  }, [media]);

  // ---------- typography (re-drawn for the viewport's aspect, and once fonts are in) ----------
  useEffect(() => {
    let disposed = false;
    const draw = () => {
      if (disposed) return;
      const w = size.width >= 100 ? size.width : window.innerWidth;
      const h = size.height >= 100 ? size.height : window.innerHeight;
      const canvas = renderTypographyCanvas(w, h);
      const tex = rawTexture(new THREE.CanvasTexture(canvas));
      const old = media.text;
      media.text = tex;
      passes.compMat.uniforms.tText.value = tex;
      old.dispose();
    };
    // the lockup sits on the layout grid: redraw when its safe area moves (GridOverlay
    // publishes the measured header height and page width as CSS variables on <html>)
    let fontsReady = false;
    let gridKey = '';
    const keyOf = () => {
      const s = document.documentElement.style;
      return `${s.getPropertyValue('--header-h')}|${s.getPropertyValue('--page-w')}`;
    };
    gridKey = keyOf();
    const mo = new MutationObserver(() => {
      const k = keyOf();
      if (k !== gridKey) {
        gridKey = k;
        if (fontsReady) draw();
      }
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
    const onFontsDone = () => {
      if (fontsReady) draw();
    };
    document.fonts?.addEventListener?.('loadingdone', onFontsDone);
    // Wait for BOTH document.fonts.ready (external Google Fonts stylesheet) and explicit loads
    // so fallback metrics are never measured or drawn before Antonio & Bernoru arrive.
    Promise.allSettled([
      document.fonts?.ready,
      document.fonts?.load('700 200px "Antonio"'),
      document.fonts?.load('400 200px "Bernoru"')
    ]).then(() => {
      if (disposed) return;
      fontsReady = true;
      draw();
      markHeroTypeReady();
    });
    return () => {
      disposed = true;
      mo.disconnect();
      document.fonts?.removeEventListener?.('loadingdone', onFontsDone);
    };
  }, [size.width, size.height, media, passes]);

  // ---------- pointer (trail + parallax + Hero Hold-to-Charge) ----------
  const pointer = useRef({
    x: 0.5, y: 0.5, prevX: 0.5, prevY: 0.5, targetX: 0.5, targetY: 0.5,
    parallaxX: 0, parallaxY: 0, initialized: false, activeFrames: 0,
    holding: false, charge: 0,
    loupeX: 0.5, loupeY: 0.5, loupeVx: 0, loupeVy: 0
  });
  useEffect(() => {
    const p = pointer.current;
    // Touch screens: a finger on the glass is always a scroll, never a hover. No brush, no
    // trail, no parallax, no hold-to-charge there (they only fought the scroll and cost a pass
    // per frame); the first touch still unlocks a video the browser kept from autoplaying.
    if (state.current.touch) {
      const unlock = () => {
        const v = state.current.video;
        if (v?.paused && !v.error && state.current.heroStart && state.current.tr <= 0.48) v.play().catch(() => {});
      };
      window.addEventListener('touchstart', unlock, { passive: true });
      return () => window.removeEventListener('touchstart', unlock);
    }
    const update = (clientX, clientY) => {
      // Ignore pointer events while the preloader covers the screen or before the canvas has
      // its real layout size (an unmeasured rect caused huge unclamped parallax offsets on load).
      if (!state.current.heroStart) return;
      const rect = gl.domElement.getBoundingClientRect();
      if (rect.width < 100 || rect.height < 100) return;
      const nx = THREE.MathUtils.clamp((clientX - rect.left) / rect.width, 0, 1);
      const ny = THREE.MathUtils.clamp(1.0 - (clientY - rect.top) / rect.height, 0, 1);
      if (!p.initialized) {
        p.x = p.prevX = p.targetX = p.loupeX = nx;
        p.y = p.prevY = p.targetY = p.loupeY = ny;
        p.initialized = true;
      } else {
        p.targetX = nx;
        p.targetY = ny;
      }
      p.activeFrames = 6;
      // mobile browsers may refuse autoplay until the first interaction
      const v = state.current.video;
      if (v?.paused && !v.error && state.current.tr <= 0.48) v.play().catch(() => {});
    };
    const onMouse = (e) => update(e.clientX, e.clientY);
    const onTouch = (e) => {
      if (e.touches && e.touches[0]) update(e.touches[0].clientX, e.touches[0].clientY);
    };
    const onDown = (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      const s = state.current;
      if (!s.heroStart || s.tr > 0.12 || s.studioOn || s.tvOn || isMenuModalOpen() || isReducedMotion()) return;
      if (e.target?.closest?.('a, button, header, nav, [role="dialog"], [role="slider"]')) return;
      update(e.clientX, e.clientY);
      p.holding = true;
    };
    const onUp = () => {
      p.holding = false;
    };
    window.addEventListener('mousemove', onMouse, { passive: true });
    window.addEventListener('touchmove', onTouch, { passive: true });
    window.addEventListener('pointerdown', onDown, { passive: true });
    window.addEventListener('pointerup', onUp, { passive: true });
    window.addEventListener('pointercancel', onUp, { passive: true });
    window.addEventListener('blur', onUp);
    return () => {
      window.removeEventListener('mousemove', onMouse);
      window.removeEventListener('touchmove', onTouch);
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('blur', onUp);
    };
  }, [gl, state]);

  const cancelTrickleRef = useRef(null);

  useEffect(
    () => () => {
      cancelTrickleRef.current?.();
      cancelTrickleRef.current = null;
      targets.sceneRT.dispose();
      targets.dustRT.dispose();
      targets.trailA.dispose();
      targets.trailB.dispose();
      targets.trailInit.dispose();
      targets.worldRT.dispose();
      targets.heroRT.dispose();
      targets.heroWideRT.dispose();
      targets.glowH.dispose();
      targets.cellRT.dispose();
      passes.cellMat.dispose();
      targets.glowQ.dispose();
      targets.glowA.dispose();
      passes.glowReduce2Mat.dispose();
      targets.glowB.dispose();
      passes.glowReduceMat.dispose();
      passes.glowDilateMat.dispose();
      passes.trailMat.dispose();
      passes.compMat.dispose();
      passes.dustOverlay.material.dispose();
      passes.dustWall.material.dispose();
      passes.dustGeo.dispose();
      passes.quadGeo.dispose();
      media.fallback.dispose();
      media.text.dispose();
    },
    [targets, passes, media]
  );

  const buf = useMemo(() => new THREE.Vector2(), []);
  const trailState = useRef({ read: null, write: null });
  const textReveal = useRef(0);
  // THE HAND-OVER from the boot screen (index.html #boot). The boot stops one pixel level short
  // of the dither's own and, at PLAY, is cut away (no fade) on a frame where this canvas shows
  // the very same picture: the same cells (2x), the video's first frame. Then the last level
  // clicks in here, live, as Multi starts to move: the preloader's rhythm runs on into the hero.
  const handoff = useRef({ fromBoot: typeof window !== 'undefined' && !!window.__boot, t0: -1, frames: 0, cut: false });
  const loupeStr = useRef(0);
  const videoWatch = useRef({ t: -1, since: 0, kicks: 0 });
  const worldWarm = useRef(false);
  const warm = useRef({ done: 0, busy: false });
  const bootCompile = useRef({ busy: false, clean: false, n: -1 });
  // ?perf (dev): GPU time per pass (quality/gpuTimer.js); null otherwise
  const gt = useMemo(() => getGpuTimer(gl), [gl]);

  useFrame((frame, delta) => {
    const s = state.current;
    gt?.frameStart();
    if (!s.active) return;

    gl.getDrawingBufferSize(buf);
    if (targets.sceneRT.width !== buf.x || targets.sceneRT.height !== buf.y) {
      targets.sceneRT.setSize(buf.x, buf.y);
      targets.dustRT.setSize(buf.x, buf.y);
      targets.worldRT.setSize(buf.x, buf.y);
      targets.heroRT.setSize(buf.x, buf.y);
      // allocated now, not on their first use (the dust's first scroll, the reveal)
      for (const rt of [targets.dustRT, targets.worldRT, targets.heroRT]) {
        gl.setRenderTarget(rt);
        gl.clear(true, true, true);
      }
      gl.setRenderTarget(null);
    }

    const tr = s.tr;
    const studio = s.studioOn && s.studio;
    // the hero layers belong to the world on screen: not while the studio or the TV room has it
    const tvMode = s.tvOn && s.tv;
    const chan = s.tvChan ?? 0;
    const heroOn = tr < 0.5 && !studio && !tvMode;
    const time = frame.clock.elapsedTime;
    const dpr = gl.getPixelRatio();

    // --- video: wire the texture once it has frames, decode only while Multi exists ---
    const video = s.video;
    const videoReady = hasStackedVideoFrame(video);
    if (videoReady && !media.videoTex) {
      media.videoTex = rawTexture(new THREE.VideoTexture(video));
      markHeroVideoReady();
    } else if (video?.error) {
      markHeroVideoReady();
    }
    const reduce = isReducedMotion();
    if (video) {
      if (!s.heroStart || reduce) {
        // under the preloader (or reduced-motion) the tape stands still on its first frame
        if (!video.paused) video.pause();
        if (video.currentTime > 0.04 && !video.seeking) video.currentTime = 0;
        // (a paused video's texture does not follow a seek by itself)
        else if (media.videoTex && !video.seeking) media.videoTex.needsUpdate = true;
      } else if (tr > 0.48) {
        if (!video.paused) video.pause();
      } else if (video.paused && videoReady) {
        video.play().catch(() => {});
      }
      // THE WATCHDOG. Playing, but its clock stands: Chrome lets go of a long-paused video's
      // decoder (it sits paused from the end of the hero to the TV), and on an Intel HD 520 the
      // resume sometimes never came: readyState stuck at 2, Multi frozen for many seconds
      // (?perf logs: +0 s, 0 frames decoded, the whole file buffered). A seek to where it
      // stands restarts the pipeline; it is only ever done to a video that is not moving.
      const VW = videoWatch.current;
      const nowMs = performance.now();
      if (s.heroStart && !reduce && tr <= 0.48 && !video.paused && !video.seeking && !document.hidden && videoReady) {
        if (video.currentTime !== VW.t) {
          VW.t = video.currentTime;
          VW.since = nowMs;
        } else if (nowMs - VW.since > 400) {
          video.currentTime = VW.t; // (= where it stands: the seek itself is the kick)
          VW.since = nowMs;
          VW.kicks++;
          if (import.meta.env.DEV) s.videoKicks = VW.kicks;
        }
      } else {
        VW.t = video.currentTime;
        VW.since = nowMs;
      }
    }
    const mediaTex = (videoReady && media.videoTex) || media.poster || media.fallback;
    // (?perf: the beacon reads how often the video's texture really took a new frame)
    if (import.meta.env.DEV) s.videoTexVer = media.videoTex?.version ?? 0;
    if (videoReady) media.res.set(video.videoWidth, video.videoHeight);
    else if (media.poster) media.res.set(media.poster.image.naturalWidth || media.poster.image.width, media.poster.image.naturalHeight || media.poster.image.height);

    // --- under the boot nothing is seen, so no frame may compile a shader on this thread: the
    //     world and the passes are compiled in the background (KHR_parallel_shader_compile) as
    //     they arrive, and a frame is drawn only once a round found nothing new to compile. (A
    //     first draw used to compile them synchronously: ~3 s of a frozen tape on an HD 520) ---
    let skipDraw = false;
    if (!s.heroStart) {
      const BC = bootCompile.current;
      const n = countMeshes(scene);
      if (!BC.busy && (!BC.clean || n !== BC.n)) {
        if (gl.compileAsync) {
          BC.busy = true;
          BC.n = n;
          const n0 = gl.info.programs?.length ?? 0;
          const prev = gl.getRenderTarget();
          gl.setRenderTarget(targets.sceneRT); // (the same target type as the real draw: same programs)
          const rounds = [gl.compileAsync(scene, camera), gl.compileAsync(passes.trailScene, passes.orthoCam)];
          gl.setRenderTarget(null);
          rounds.push(gl.compileAsync(passes.compScene, passes.orthoCam));
          gl.setRenderTarget(targets.glowA);
          rounds.push(gl.compileAsync(passes.glowReduceScene, passes.orthoCam), gl.compileAsync(passes.glowReduce2Scene, passes.orthoCam), gl.compileAsync(passes.glowDilateScene, passes.orthoCam));
          gl.setRenderTarget(targets.cellRT);
          rounds.push(gl.compileAsync(passes.cellScene, passes.orthoCam));
          gl.setRenderTarget(null);
          gl.setRenderTarget(prev);
          Promise.all(rounds)
            .catch(() => {})
            .then(() => {
              BC.busy = false;
              BC.clean = (gl.info.programs?.length ?? 0) === n0;
            });
        } else {
          BC.n = n;
          BC.clean = true;
        }
      }
      skipDraw = !BC.clean || n !== BC.n;
      // the world is in and nothing was left to compile: the gate may open (storyReady)
      if (!skipDraw && !BC.busy && isStoryReady()) markWorldCompiled();
    }

    // --- global smoothed audio level (for subtle shader reactivity across all scenes) ---
    const dtA = Math.min(delta ?? 1 / 60, 0.05);
    const rawAudio = reduce ? 0 : Math.min(getSoundLevel() * 2.4, 1);
    const prevAudio = s.audioLvl ?? 0;
    const audioK = 1 - Math.exp(-dtA * (rawAudio > prevAudio ? 14 : 5.5));
    s.audioLvl = prevAudio + (rawAudio - prevAudio) * audioK;

    // --- the fluid-momentum brush: a weighted nib on an adaptive spring-inertia rig.
    //     Fast swings lower damping slightly so momentum carries an organic ribbon tail past
    //     where the hand stopped, shared across Hero, Single, Tower, AlbumScene, Clinic & Loupe ---
    const p = pointer.current;
    p.prevX = p.x;
    p.prevY = p.y;
    const asp = buf.x / Math.max(buf.y, 1);
    const dtB = Math.min(Math.max(delta ?? 1 / 60, 1 / 240), 1 / 20);
    p.vx = p.vx ?? 0;
    p.vy = p.vy ?? 0;
    const curSpd = Math.hypot(p.vx, p.vy);
    // Adaptive inertia: silky coast on fast swings, crisp settle on slow precision movements
    const fastFactor = THREE.MathUtils.clamp(curSpd * 0.42, 0, 1);
    const OMEGA = THREE.MathUtils.lerp(15.5, 11.8, fastFactor);
    const ZETA = THREE.MathUtils.lerp(0.56, 0.42, fastFactor);
    for (let k = 0, n = 4; k < n; k++) {
      const h = dtB / n;
      const ax = (p.targetX - p.x) * asp * OMEGA * OMEGA - 2 * ZETA * OMEGA * p.vx;
      const ay = (p.targetY - p.y) * OMEGA * OMEGA - 2 * ZETA * OMEGA * p.vy;
      p.vx += ax * h;
      p.vy += ay * h;
      p.x += (p.vx * h) / asp;
      p.y += p.vy * h;
    }
    p.parallaxX = THREE.MathUtils.clamp(p.parallaxX + (p.targetX - 0.5 - p.parallaxX) * 0.06, -0.5, 0.5);
    p.parallaxY = THREE.MathUtils.clamp(p.parallaxY + (p.targetY - 0.5 - p.parallaxY) * 0.06, -0.5, 0.5);

    // Hero "Hold to Charge" micro-interaction (only on S1 Hero before wall burst)
    const canCharge = heroOn && tr < 0.12 && !reduce && p.holding;
    const chargeTarget = canCharge ? 1 : 0;
    const chargeRate = canCharge ? 1.25 : 3.2;
    p.charge = THREE.MathUtils.clamp(p.charge + (chargeTarget - p.charge) * (1 - Math.exp(-dtB * chargeRate)), 0, 1);
    if (!canCharge && p.charge < 0.004) p.charge = 0;
    s.heroCharge = p.charge;

    // Publish shared brush state to all scenes (zero allocations)
    const brushSpd = Math.hypot(p.vx, p.vy);
    const brushMoving = brushSpd > 0.02;
    const pointerActive = p.activeFrames > 0 || brushMoving || p.charge > 0.01 ? 1 : 0;
    if (p.activeFrames > 0) p.activeFrames--;
    if (s.brush) {
      s.brush.x = p.x;
      s.brush.y = p.y;
      s.brush.vx = p.vx;
      s.brush.vy = p.vy;
      s.brush.speed = brushSpd;
      if (brushMoving) s.brush.angle = Math.atan2(p.vy, p.vx);
      s.brush.active = pointerActive;
    }

    // (a straight ramp: the shader turns it into a Bayer-ordered develop of the type)
    const dtR = Math.min(delta ?? 1 / 60, 0.05);
    textReveal.current = s.heroStart ? Math.min(1, textReveal.current + dtR / 0.9) : Math.max(0, textReveal.current - dtR / 0.5);
    const H = handoff.current;
    if (s.heroStart && H.t0 < 0) H.t0 = time;
    const cellK = H.fromBoot && (H.t0 < 0 || time - H.t0 < 0.34) ? 2 : 1;

    // --- 1. trail ---
    const ts = trailState.current;
    // Also run while S3 single is up (paints cover clean) OR while an AlbumScene is open (fluid backdrop warp)
    const tileFx = !studio && !tvMode && (s.single ?? 0) > 0.05 && (s.turn ?? 0) < 0.05 ? 1 : 0;
    const albumOpenFx = !studio && !tvMode && (s.scene?.open ?? 0) > 0.05;
    if (!skipDraw && !s.touch && (heroOn || (tvMode && chan > 1) || tileFx || albumOpenFx)) {
      if (!ts.write) ts.write = targets.trailA;
      const tu = passes.trailMat.uniforms;
      tu.u_prevTrail.value = ts.read ? ts.read.texture : targets.trailInit;
      tu.u_mouse.value.set(p.x, p.y);
      tu.u_prevMouse.value.set(p.prevX, p.prevY);
      tu.u_velocity.value.set(p.x - p.prevX, p.y - p.prevY);
      tu.u_aspect.value = buf.x / Math.max(buf.y, 1);
      tu.u_active.value = reduce ? 0 : pointerActive;
      tu.u_dt.value = dtB;
      tu.u_time.value = time;
      tu.u_charge.value = heroOn ? p.charge : 0;
      gt?.begin('trail');
      gl.setRenderTarget(ts.write);
      gl.render(passes.trailScene, passes.orthoCam);
      gt?.end();
      const done = ts.write;
      ts.write = done === targets.trailA ? targets.trailB : targets.trailA;
      ts.read = done;
    }
    s.trailTex = ts.read ? ts.read.texture : targets.trailInit;

    // --- dust uniforms (both copies) ---
    const dustOn = !reduce && supportsDust && heroOn && tr > 0.01;
    const du = passes.dustUniforms;
    du.tVideo.value = mediaTex;
    du.uRes.value.copy(buf);
    du.uTr.value = tr;
    du.uTime.value = time;
    du.uDpr.value = dpr;
    // (the settled dust is part of the world)
    passes.dustWall.visible = supportsDust && tr > 0.01 && tr < 0.5;

    if (_stripJobs.size && studio) flushStrips(gl); // no real studio frame sees half a photo
    // --- the warm-up (once Tower + Studio + DVD Box textures are complete; runs asynchronously behind the preloader) ---
    const W = warm.current;
    if (s.towerReady && s.studio && s.studioPrep && s.dvdReady && W.done !== s.studioPrep && !W.busy) {
      W.busy = true;
      const ver = s.studioPrep;
      warmUp(gl, scene, camera, s.studio.scene, passes.dustScene, fboType, s.studioLensU, media.fallback).finally(() => {
        W.busy = false;
        W.done = ver;
        markStoryWarm();
        if (!W.trickle) {
          W.trickle = true;
          cancelTrickleRef.current = startTextureTrickle(gl, () => [scene, state.current.studio?.scene, state.current.tv?.scene]);
        }
      });
    }

    // Sync 3D Web Audio listener & room acoustics to the active 3D camera
    if (tvMode && s.tv?.camera) updateSpatialAudio(s.tv.camera, s, 'tv');
    else if (studio && s.studio?.camera) updateSpatialAudio(s.studio.camera, s, 'studio');
    else updateSpatialAudio(camera, s, 'world');

    if (skipDraw) {
      gt?.frameEnd();
      return;
    }

    // --- 2. the world (from the reveal on: into the lens, and the studio onto the screen) ---
    // the lens's target is first bound long before the seam (its framebuffer allocated then)
    if (!worldWarm.current && s.studio) {
      worldWarm.current = true;
      gl.setRenderTarget(targets.worldRT);
      gl.clear(true, true, true);
    }
    if (tvMode) {
      // S8: channel 0 = the studio's frame, channel 2 = the hero frame: both into textures that
      // the TV's glass shows; the TV room is what is on the screen
      if (studio && chan < 0.5) {
        // Unbind worldRT from the visor lens before rendering Studio into worldRT (prevents WebGL feedback loop)
        const lu = s.studioLensU;
        const prevWorldTex = lu?.tWorld ? lu.tWorld.value : null;
        if (lu?.tWorld) lu.tWorld.value = media.fallback;
        gt?.begin('tv-studio');
        gl.setRenderTarget(targets.worldRT);
        gl.setClearColor(0x000000, 1);
        gl.clear(true, true, true);
        gl.render(s.studio.scene, s.studio.camera);
        if (lu?.tWorld) lu.tWorld.value = prevWorldTex;
      }
      if (chan > 1.5) {
        const hu = passes.compMat.uniforms;
        hu.tScene.value = media.fallback;
        hu.uRes.value.copy(buf);
        hu.uDpr.value = dpr;
        hu.uTime.value = time;
        hu.uGlowTaps.value = 0;
        hu.uTr.value = tr;
        hu.uHero.value = 1;
        hu.uTrailAmt.value = 1 - THREE.MathUtils.smoothstep(tr, 0.42, 0.5);
        hu.tTrail.value = ts.read ? ts.read.texture : targets.trailInit;
        hu.tVideo.value = mediaTex;
        hu.uParallax.value.set(p.parallaxX, p.parallaxY);
        hu.uTextReveal.value = textReveal.current;
        hu.uCellK.value = 1;
        hu.uTextFront.value = isTextFront(size.width, size.height) ? 1 : 0;
        hu.uDustOn.value = 0;
        hu.uClean.value = 0;
        hu.uRawDither.value = 0;
        hu.uBreach.value = 0;
        hu.uLoupe.value.z = 0;
        hu.uLoupeVel.value.set(0, 0);
        hu.uChargePos.value.z = 0;
        hu.uNoFilm.value = 1;
        hu.uCellPre.value = 0; // (the room's cells are cut for the main frame's grid only)
        hu.uWave2.value.x = 0; // (the TV's picture is not under the menu's wave)
        gt?.begin('tv-hero');
        gl.setRenderTarget(targets.heroRT);
        gl.render(passes.compScene, passes.orthoCam);
        if (buf.x / Math.max(buf.y, 1) < 1.3) {
          const wW = Math.round(buf.y * (4 / 3));
          if (targets.heroWideRT.width !== wW || targets.heroWideRT.height !== buf.y) targets.heroWideRT.setSize(wW, buf.y);
          const keepText = hu.uTextReveal.value;
          hu.uRes.value.set(wW, buf.y);
          hu.uTextReveal.value = 0;
          gl.setRenderTarget(targets.heroWideRT);
          gl.render(passes.compScene, passes.orthoCam);
          hu.uRes.value.copy(buf);
          hu.uTextReveal.value = keepText;
          s.heroWideTex = targets.heroWideRT.texture;
        } else s.heroWideTex = null;
        hu.uNoFilm.value = 0;
        hu.tScene.value = targets.sceneRT.texture;
      }
      gt?.begin('tv-room');
      gl.setRenderTarget(targets.sceneRT);
      gl.setClearColor(0x000000, 1);
      gl.clear(true, true, true);
      gl.render(s.tv.scene, s.tv.camera);
      gt?.end();
    } else if (!studio || (s.lensWorld ?? 1) > 0.001) {
      // (once the world has faded out of the glass, it is not drawn at all)
      gt?.begin(studio ? 'lens-world' : 'world');
      gl.setRenderTarget(studio ? targets.worldRT : targets.sceneRT);
      gl.setClearColor(0x000000, 1);
      gl.clear(true, true, true);
      // in the lens the world texture holds only the part of the world on the visible glass
      // (Studio sets lensRect: centre + half size in the world camera's NDC): the same off-axis
      // frustum, re-cut to that rect
      const rect = studio ? s.lensRect : null;
      if (rect) {
        _proj.copy(camera.projectionMatrix);
        const e = camera.projectionMatrix.elements;
        // narrow screens: rendered at the lens's (wider) aspect, as the glass maps it
        const scrAspect = buf.x / Math.max(buf.y, 1);
        e[0] *= scrAspect / Math.max(s.lensAspect ?? scrAspect, 1e-3);
        e[0] /= rect[2];
        e[8] = (e[8] + rect[0]) / rect[2];
        e[5] /= rect[3];
        e[9] = (e[9] + rect[1]) / rect[3];
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      }
      gl.render(scene, camera);
      if (rect) {
        camera.projectionMatrix.copy(_proj);
        camera.projectionMatrixInverse.copy(_proj).invert();
      }
      gt?.end();
    }
    if (studio && !tvMode) {
      gt?.begin('studio');
      gl.setRenderTarget(targets.sceneRT);
      gl.clear(true, true, true);
      gl.render(s.studio.scene, s.studio.camera);
      gt?.end();
    }

    // --- 3. flying dust ---
    if (dustOn) {
      gt?.begin('dust');
      gl.setRenderTarget(targets.dustRT);
      gl.setClearColor(0x000000, 0);
      gl.clear(true, false, false);
      gl.render(passes.dustScene, camera);
      gl.setClearColor(0x000000, 1);
      gt?.end();
    }

    // --- 4. composite ---
    const u = passes.compMat.uniforms;
    u.uRes.value.copy(buf);
    u.uDpr.value = dpr;
    u.uTime.value = time;
    u.uGlowTaps.value = s.perf?.glow ?? 2;
    u.uTr.value = tr;
    u.uHero.value = heroOn ? 1 : 0;
    u.uTrailAmt.value = 1 - THREE.MathUtils.smoothstep(tr, 0.42, 0.5);
    u.tTrail.value = ts.read ? ts.read.texture : targets.trailInit;
    u.tVideo.value = mediaTex;
    u.uParallax.value.set(reduce ? 0 : p.parallaxX, reduce ? 0 : p.parallaxY);
    u.uTextReveal.value = textReveal.current;
    u.uCellK.value = cellK;
    u.uTextFront.value = isTextFront(size.width, size.height) ? 1 : 0;
    u.uDustOn.value = dustOn ? 1 : 0;
    u.uClean.value = s.clean;
    // the clinic's wide shot: the dots (and the glass's lines) go into the room's dither
    // (30%: all the way, the small logo dissolves into noise; this keeps it legible, in the room)
    u.uRawDither.value = studio && !tvMode ? 0.3 * (s.clinicWide ?? 0) : 0;
    u.uBreach.value = s.breach ?? 0;

    // 3D Crystal Magnifying Loupe: active on desktop over the centered LOST MEDIA DVD Box stage
    // Automatically retracts near side HUD flanks, top header, bottom floating dock, or while dragging
    const wide = size.width / Math.max(size.height, 1) > 1.05;
    // ...and only over the box itself (Studio: merchBoxRect), never over the empty stage beside it
    const box = s.merchBoxRect;
    const overBox =
      !box ||
      (p.x > box[0] - box[2] - 0.015 &&
        p.x < box[0] + box[2] + 0.015 &&
        Math.abs(p.y - box[1]) < box[3] + 0.015);
    const inStage =
      overBox &&
      !s.touch &&
      studio &&
      !tvMode &&
      (s.studioJourney ?? s.dvdJourney ?? 0) > 0.78 &&
      p.initialized &&
      !s.merchDrag?.active &&
      p.x > (wide ? 0.24 : 0.08) &&
      p.x < (wide ? 0.76 : 0.92) &&
      p.y > 0.18 &&
      p.y < 0.84;
    const loupeTarget = inStage ? 1 : 0;
    loupeStr.current += (loupeTarget - loupeStr.current) * (1 - Math.exp(-dtB * 9));
    // Weighted optical glass inertia for S7 Crystal Loupe (glides smoothly behind the brush)
    if (loupeStr.current > 0.002) {
      const lPrevX = p.loupeX;
      const lPrevY = p.loupeY;
      const lK = reduce ? 1 : 1 - Math.exp(-dtB * 10.5);
      p.loupeX += (p.x - p.loupeX) * lK;
      p.loupeY += (p.y - p.loupeY) * lK;
      const lvx = (p.loupeX - lPrevX) / Math.max(dtB, 1e-3);
      const lvy = (p.loupeY - lPrevY) / Math.max(dtB, 1e-3);
      const lvK = 1 - Math.exp(-dtB * 12);
      p.loupeVx += (lvx - p.loupeVx) * lvK;
      p.loupeVy += (lvy - p.loupeVy) * lvK;
    } else {
      p.loupeX = p.x;
      p.loupeY = p.y;
      p.loupeVx = 0;
      p.loupeVy = 0;
    }
    u.uLoupe.value.set(p.loupeX, p.loupeY, loupeStr.current, 0.115);
    u.uLoupeVel.value.set(reduce ? 0 : p.loupeVx, reduce ? 0 : p.loupeVy);
    u.uChargePos.value.set(p.x, p.y, heroOn ? p.charge : 0);
    u.uTileFx.value = tileFx;
    // the hover's develop: from the brush (it trails the cursor softly), phones from the tile
    const hAt = s.tileHoverAt;
    u.uTileHover.value.set(hAt ? hAt[0] : p.x, hAt ? hAt[1] : p.y, s.tileHover ?? 0);
    // the menu's wave bends the picture ahead of its edge
    u.uWave.value.set(waveState.x, waveState.y, waveState.R, waveState.amp);
    u.uWave2.value.set(waveState.on, waveState.t, waveState.band);

    // the glow's map, from the scene as it now stands (heroShaders: GLOWMAX_*). The taps reach
    // 22 * dpr px (the outer ring; narrowK only shortens it), +3 for the filtering's footprint
    // and rounding: that, in 8 px blocks, is how far the map is spread
    const glowReach = Math.ceil((22 * dpr + 3) / 8);
    const glowMapOn = u.uGlowTaps.value > 0.5 && glowReach <= 8;
    u.uGlowMaxOn.value = glowMapOn ? 1 : 0;
    if (glowMapOn) {
      gt?.begin('glowmap');
      const hw = Math.ceil(buf.x / 2);
      const hh = Math.ceil(buf.y / 2);
      const qw = Math.ceil(hw / 2);
      const qh = Math.ceil(hh / 2);
      const gw = Math.ceil(qw / 2);
      const gh = Math.ceil(qh / 2);
      if (targets.glowH.width !== hw || targets.glowH.height !== hh) {
        targets.glowH.setSize(hw, hh);
        targets.glowQ.setSize(qw, qh);
        targets.glowA.setSize(gw, gh);
        targets.glowB.setSize(gw, gh);
      }
      passes.glowReduceMat.uniforms.tSrc.value = targets.sceneRT.texture;
      gl.setRenderTarget(targets.glowH);
      gl.render(passes.glowReduceScene, passes.orthoCam);
      const r2 = passes.glowReduce2Mat.uniforms;
      r2.tSrc.value = targets.glowH.texture;
      gl.setRenderTarget(targets.glowQ);
      gl.render(passes.glowReduce2Scene, passes.orthoCam);
      r2.tSrc.value = targets.glowQ.texture;
      gl.setRenderTarget(targets.glowA);
      gl.render(passes.glowReduce2Scene, passes.orthoCam);
      const du = passes.glowDilateMat.uniforms;
      du.uRadius.value = glowReach;
      du.tSrc.value = targets.glowA.texture;
      du.uDir.value.set(1, 0);
      gl.setRenderTarget(targets.glowB);
      gl.render(passes.glowDilateScene, passes.orthoCam);
      du.tSrc.value = targets.glowB.texture;
      du.uDir.value.set(0, 1);
      gl.setRenderTarget(targets.glowA);
      gl.render(passes.glowDilateScene, passes.orthoCam);
      u.tGlowMax.value = targets.glowA.texture;
    }

    // the room's cells (heroShaders: tCell), with every uniform of this frame's composite set
    // (skip the Float32 cell prepass on fully clean chapters: S5 Albums, S6 close-up, S7 Merch)
    const needCellPre = cellPreOn && s.clean < 0.999;
    u.uCellPre.value = needCellPre ? 1 : 0;
    if (needCellPre) {
      gt?.begin('cells');
      const cellPx = Math.max(2.2, u.uCellCss.value * dpr) * cellK;
      const cw = Math.ceil(buf.x / cellPx) + 1;
      const ch = Math.ceil(buf.y / cellPx) + 1;
      if (targets.cellRT.width !== cw || targets.cellRT.height !== ch) targets.cellRT.setSize(cw, ch);
      gl.setRenderTarget(targets.cellRT);
      gl.render(passes.cellScene, passes.orthoCam);
      u.tCell.value = targets.cellRT.texture;
    }

    gl.setRenderTarget(null);
    gl.setScissorTest(false);
    gl.setViewport(0, 0, size.width, size.height);
    // (?perf: the video frame's upload in its own bracket, ahead of the composite that would
    // otherwise do it inside its draw: same texture, same frame, only measured apart)
    if (gt && media.videoTex) {
      gt.begin('video-up');
      gl.initTexture(media.videoTex);
    }
    gt?.begin('composite');
    gl.render(passes.compScene, passes.orthoCam);
    gt?.frameEnd();

    // the boot goes once this canvas has drawn the hero's first frame twice (presented)
    if (s.heroStart && H.fromBoot && !H.cut && ++H.frames >= 2) {
      H.cut = true;
      requestAnimationFrame(() => window.__boot?.cut());
    }
  }, 1);

  return null;
}
