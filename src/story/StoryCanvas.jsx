import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useLoader } from '@react-three/fiber';
import { useMotionValueEvent } from 'framer-motion';
import * as THREE from 'three';
import StoryDirector from './StoryDirector';
import Compositor from './Compositor';
import Room from './world/Room';
import TileWall from './world/TileWall';
import HeroTile from './world/HeroTile';
import Motes from './world/Motes';
import { ensureThreeState } from './storyThree';
import { markStoryReady, onHeroPlay, whenGateOpen } from './storyReady';
import { subscribeSeekTarget } from '../lib/tapeSeek';
import { LATEST_RELEASE } from '../data/release';
import AdaptiveQuality from './quality/AdaptiveQuality';
import { DITHER_MIN_DPR } from './quality/qualityController';
import PerfHud from './quality/PerfHud';
import { PERF_ON } from './quality/gpuInfo';
import { RawTextureLoader } from '../lib/rawTexture';

// Progressive lazy loading of late 3D scenes (Tower covers, Studio 3.1MB dots + GLBs, TvRoom CRT)
// so cold boot only fetches Hero + Single assets (<3.5 MB) and streams the rest after PLAY.
const Tower = React.lazy(() => import('./world/Tower'));
const Studio = React.lazy(() => import('./studio/Studio'));
const TvRoom = React.lazy(() => import('./tv/TvRoom'));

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
  const [stage, setStage] = useState(() => {
    const v = storyVh.get();
    if (v >= 850) return 3;
    if (v >= 280) return 2;
    if (v >= 60) return 1;
    return 0;
  });
  ensureThreeState(state.current);
  useSlotTracking(slotRef, state);

  const bumpStage = useCallback((need) => {
    setStage((prev) => (prev >= need ? prev : need));
  }, []);

  useMotionValueEvent(storyVh, 'change', (v) => {
    if (v >= 850) bumpStage(3);
    else if (v >= 280) bumpStage(2);
    else if (v >= 60) bumpStage(1);
  });

  useEffect(() => {
    const unsubSeek = subscribeSeekTarget((vh) => {
      if (vh >= 850) bumpStage(3);
      else if (vh >= 280) bumpStage(2);
      else if (vh >= 60) bumpStage(1);
    });
    const timers = [];
    const schedule = (ms, need) => {
      const id = setTimeout(() => {
        if (typeof requestIdleCallback === 'function') {
          requestIdleCallback(() => bumpStage(need), { timeout: 600 });
        } else {
          bumpStage(need);
        }
      }, ms);
      timers.push(id);
    };
    // the scenes past the hero mount behind the sound gate while it waits for the pick (their
    // setup, ~100-350 ms of main-thread work each, lands on a still screen, not on the hero's
    // first seconds); a pick before they are in starts the same schedule from PLAY
    let live = true;
    whenGateOpen().then(() => {
      if (!live) return;
      schedule(150, 1);
      schedule(700, 2);
      schedule(1500, 3);
    });
    const unsubHero = onHeroPlay(() => {
      schedule(350, 1);
      schedule(1350, 2);
      schedule(2500, 3);
    });
    return () => {
      live = false;
      unsubSeek();
      unsubHero();
      timers.forEach((id) => clearTimeout(id));
    };
  }, [bumpStage]);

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
            {stage >= 1 && (
              <Suspense fallback={null}>
                <Tower state={state} />
              </Suspense>
            )}
            {stage >= 2 && (
              <Suspense fallback={null}>
                <Studio state={state} />
              </Suspense>
            )}
            {stage >= 3 && (
              <Suspense fallback={null}>
                <TvRoom state={state} />
              </Suspense>
            )}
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
