import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useLoader } from '@react-three/fiber';
import * as THREE from 'three';
import StoryDirector from './StoryDirector';
import Compositor from './Compositor';
import Room from './world/Room';
import TileWall from './world/TileWall';
import HeroTile from './world/HeroTile';
import Motes from './world/Motes';
import Tower from './world/Tower';
import Studio from './studio/Studio';
import TvRoom from './tv/TvRoom';
import { ensureThreeState } from './storyThree';
import { markStoryReady } from './storyReady';
import { LATEST_RELEASE } from '../data/release';
import AdaptiveQuality from './quality/AdaptiveQuality';
import { DITHER_MIN_DPR } from './quality/qualityController';
import PerfHud from './quality/PerfHud';
import { PERF_ON } from './quality/gpuInfo';
import { RawTextureLoader } from '../lib/rawTexture';

function useRawTexture(src) {
  // (decoded off the main thread: lib/rawTexture)
  const tex = useLoader(RawTextureLoader, src);
  useMemo(() => {
    tex.colorSpace = THREE.NoColorSpace; // raw values, identical to the hero's WebGL sampling
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
  }, [tex]);
  return tex;
}

function World({ state }) {
  const photo = useRawTexture('/hero-empty-room.webp');
  const cover = useRawTexture(LATEST_RELEASE.coverSrc);
  // textures are in (Suspense resolved): the hero frame can be shown
  useEffect(() => {
    const id = requestAnimationFrame(() => requestAnimationFrame(markStoryReady));
    return () => cancelAnimationFrame(id);
  }, []);
  return (
    <>
      <Room photo={photo} state={state} />
      <TileWall photo={photo} state={state} />
      <HeroTile photo={photo} cover={cover} state={state} />
      <Motes state={state} />
    </>
  );
}

// Keeps state.slot in sync with the DOM element the hero tile must sit on
function useSlotTracking(slotRef, state) {
  useEffect(() => {
    const el = slotRef.current;
    if (!el) return undefined;
    // Measured relative to the sticky viewport that also holds the canvas, so the rect is in
    // canvas pixels. The slot itself is never transformed, only its siblings are.
    const frame = el.closest('.story-sticky');
    const update = () => {
      const r = el.getBoundingClientRect();
      const f = frame?.getBoundingClientRect();
      state.current.slot = {
        x: r.left - (f?.left ?? 0),
        y: r.top - (f?.top ?? 0),
        w: r.width,
        h: r.height
      };
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    if (frame) ro.observe(frame);
    window.addEventListener('resize', update);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [slotRef, state]);
}

function StoryCanvas({ storyVh, state, slotRef }) {
  const wrapRef = useRef(null);
  const [contextLost, setContextLost] = useState(false);
  ensureThreeState(state.current);
  useSlotTracking(slotRef, state);

  const isTouch = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
  // phones: the dither's cell is 1.8 CSS px there (lib/ditherCell), drawn from >= 2.2 render px,
  // so the resolution starts at 1.35 (a 2.43 px cell) and never drops under 1.0
  const maxDpr = 1.75;
  const touchStartDpr = 1.35;

  const cleanupRef = useRef(null);
  const handleCreated = useCallback(({ gl }) => {
    // production: no shader error checks. Reading the info logs waits for the GPU to finish
    // linking, on this thread (getProgramInfoLog: 50-180 ms in the frames after PLAY)
    gl.debug.checkShaderErrors = import.meta.env.DEV;
    const canvas = gl.domElement;
    const onLost = (e) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onRestored = () => setContextLost(false);
    canvas.addEventListener('webglcontextlost', onLost, false);
    canvas.addEventListener('webglcontextrestored', onRestored, false);
    cleanupRef.current = () => {
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
    };
  }, []);

  useEffect(() => () => cleanupRef.current?.(), []);

  return (
    <>
      <div ref={wrapRef} className="story-canvas-wrap" aria-hidden="true">
        {contextLost && <div className="story-fallback-bg" style={{ zIndex: 2 }} />}
        {/* Keep <Canvas> mounted while contextLost so webglcontextrestored can fire and recover */}
        <div style={{ width: '100%', height: '100%', visibility: contextLost ? 'hidden' : 'visible' }}>
          {/* offsetSize: measure the layout box, NOT the transformed one (the hero entrance
              scales this wrapper 1.08 -> 1; a scaled measure would offset the whole frame) */}
          <Canvas
            resize={{ offsetSize: true }}
            flat
            linear
            dpr={[1, maxDpr]}
            gl={{ antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false }}
            camera={{ position: [0, 0, 0], near: 0.03, far: 60 }}
            onCreated={handleCreated}
          >
            <StoryDirector storyVh={storyVh} state={state} />
            <Suspense fallback={null}>
              <World state={state} />
            </Suspense>
            <Suspense fallback={null}>
              <Tower state={state} />
            </Suspense>
            <Studio state={state} />
            <TvRoom state={state} />
            <Compositor state={state} />
            <AdaptiveQuality
              state={state}
              maxDpr={maxDpr}
              minDpr={isTouch ? 1 : DITHER_MIN_DPR}
              startDpr={isTouch ? touchStartDpr : undefined}
            />
          </Canvas>
        </div>
      </div>
      {PERF_ON && <PerfHud state={state} />}
    </>
  );
}

// its props never change (a motion value, refs): the page's own state changes (the
// overlays) need not re-render the whole 3D scene
export default React.memo(StoryCanvas);
