// =====================================================================
// THE 3D SCROLL DRIVER:
//  - Syncs 3D AudioListener & 5-room ConvolverNode to the Three.js camera
//  - Smoothly crossfades 3 distinct atmospheric song beds per section
//    (bed-hero -> silent in Tower -> bed-clinic -> bed-merch -> CRT TV)
//  - Subtle camera-motion spatial breath (only while moving)
//  - Fast fly-through 3D album & single snippets
//  - Separate `at` / `atBack` triggers so reverse SFX (like wall-burst
//    reassembling!) fire BEFORE the animation completes!
// =====================================================================
import gsap from 'gsap';
import { SOUNDS, TRANSITIONS, SPEED, FX_ZONES, SNIPPETS, SNIPPET_DWELL_S, chapterIndex, soundsForChapters } from './soundMap';
import { spatialState, getAnchorPos } from './spatialBridge';
import { getLenis } from '../lib/scrollLock';
import { isSeeking } from '../lib/tapeSeek';
import { scrollToStoryVh } from '../story/useStoryScroll';
import { BEATS, CHAPTER_RANGES, ECHO, MERCH, REVEAL } from '../story/story.config';

const clamp01 = (v) => Math.min(Math.max(v, 0), 1);
const smooth = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;
const expLerp = (a, b, t) => a * Math.pow(b / a, t);

const JUMP_VH = 40;
const JUMP_SPEED = 2500;
const audioVh = (vh) => (vh >= ECHO.loop ? vh - ECHO.loop : vh);

export function createScrollDriver(api) {
  const { play, stopAll, setLoop, stopAllLoops, getLoaded, want, glide, bus, setScrollFx, syncListener, synth, music, getCtx, isOn } = api;
  let running = false;
  let frozen = false;
  let prevAv = null;
  let lastT = 0;
  let sp = 0;
  let lastShotT = 0;
  let chapter = -1;
  let activeSnippet = null;
  let snippetDwell = 0;
  let lastSnippetRoom = null;
  // Exact camera-local [right, up, fwd] offset of LOST MEDIA in Tower right before the glasses seam
  // so crossing Tower <-> Studio glasses has 0.0 dB loudness jump and 0.0° pan jump!
  const lostMediaRel = [0.4, 0.0, 5.0];
  const _lmPos = [0, 0, 0];

  function camBasis() {
    const f = spatialState.camFwd;
    const u = spatialState.camUp;
    // right = fwd × up (normalized)
    let rx = f[1] * u[2] - f[2] * u[1];
    let ry = f[2] * u[0] - f[0] * u[2];
    let rz = f[0] * u[1] - f[1] * u[0];
    const len = Math.hypot(rx, ry, rz) || 1;
    rx /= len;
    ry /= len;
    rz /= len;
    return [rx, ry, rz];
  }

  const shots = SOUNDS.filter((e) => e.kind === 'shot').map((e) => ({ e, armF: true, armB: true, lastT: -10 }));

  // Reusable 3D spatialized bed targets (zero per-frame allocations, real room distances!)
  const bedTargets = {
    'bed-hero': { gain: 0, hpHz: 32, lpHz: 1500, tau: 0.35, pos: [0, 0.2, -5.4], refDist: 1.6, rolloff: 0.95, reverb: 0.52 },
    'bed-clinic': { gain: 0, hpHz: 42, lpHz: 1800, tau: 0.45, pos: [0, 0, 0], refDist: 0.48, rolloff: 1.15, reverb: 0.58 },
    'bed-merch': { gain: 0, hpHz: 30, lpHz: 2600, tau: 0.4, pos: [0, -1.24, -2.415], refDist: 2.2, rolloff: 0.85, reverb: 0.45 }
  };

  const readVh = () => {
    const l = getLenis();
    return scrollToStoryVh(l ? l.animatedScroll : window.scrollY);
  };

  function updateFx(av) {
    let hz = 20000;
    for (const z of FX_ZONES) {
      const [a, b, c, d] = z.ramps;
      const k = av < a || av > d ? 0 : av < b ? smooth(a, b, av) : av <= c ? 1 : 1 - smooth(c, d, av);
      if (k > 0) hz = Math.min(hz, expLerp(20000, z.hz, k));
    }
    setScrollFx(hz);
  }

  // Smoothly crossfade the 3 section song beds (Discography S5 stays bed-silent so albums shine!)
  function updateSectionBeds(av, s, dt = 1 / 60) {
    const room = spatialState.room;
    const h = bedTargets['bed-hero'];
    const c = bedTargets['bed-clinic'];
    const m = bedTargets['bed-merch'];

    // Default all off
    h.gain = 0;
    c.gain = 0;
    m.gain = 0;

    if (room === 'tiled') {
      // Hero S0-S2: Red Alabaster placed 3D behind the tiled back wall (4.0m from camera -> refDist 3.4m)!
      // Between ECHO.land (1895) and ECHO.loop (1900) the camera has already landed back in Hero
      // before scroll wraps; clamp effective hero vh to 0 there so bed-hero never dips to 0.
      const heroAv = av >= ECHO.land ? 0 : av;
      const preBurstDuck = 1 - smooth(BEATS.burst - 26, BEATS.burst - 2, heroAv);
      const afterBurstOff = 1 - smooth(BEATS.burst - 4, BEATS.burst + 14, heroAv);
      h.gain = 0.72 * Math.min(preBurstDuck * 0.65 + 0.35, afterBurstOff);
      h.hpHz = 32;
      h.lpHz = lerp(2100, 3200, s);
      h.tau = 0.28;
      h.pos = getAnchorPos('wall');
      h.refDist = 3.4;
      h.rolloff = 0.6;
      h.reverb = 0.48;
    } else if (room === 'clinic' || room === 'merch') {
      // Clinic S6 ("O mnie"): placed 3D INSIDE Multi's glass capsule (camera at ~1.8m -> refDist 1.7m!);
      // Merch S7: camera is 18-22m from the giant DVD box -> refDist 18.5m so it stays clearly audible
      // (~-23 LUFS) yet warmly muffled behind the CRT glass (1100 Hz) for the S8 TV plot twist!
      const fadeIn = smooth(REVEAL.switch + 2, REVEAL.pull[0] + 38, av);
      const x = smooth(MERCH.journey[0] + 5, MERCH.journey[0] + 95, av) * (Math.PI / 2);
      c.gain = 0.74 * fadeIn * Math.cos(x);
      c.hpHz = 38;
      c.lpHz = lerp(2600, 4200, s);
      c.tau = 0.45;
      c.pos = getAnchorPos('head');
      c.refDist = 1.7;
      c.rolloff = 0.6;
      c.reverb = 0.54;
      m.gain = 0.76 * Math.sin(x);
      m.hpHz = 30;
      m.lpHz = 1100;
      m.tau = 0.4;
      m.pos = getAnchorPos('dvd');
      m.refDist = 18.5;
      m.rolloff = 0.45;
      m.reverb = 0.44;
    } else if (room === 'crt') {
      // CRT S8 PLOT TWIST: as we pull OUT of the glass into the real TV room (~1.2-1.8m from TV_POS),
      // the exact same seamless bed opens up from warm 1100 Hz to crystal-clear 16.5 kHz right out of the TV speaker!
      const pull = spatialState.tvPull;
      const chan = spatialState.tvChan;
      const dive = spatialState.tvDive;
      const tvPos = getAnchorPos('tv');
      const openK = smooth(0.05, 0.85, pull);
      const diveOut = 1 - smooth(1.45, 1.98, chan) * (0.35 + 0.65 * dive);
      m.gain = lerp(0.76, 0.88, openK) * diveOut;
      m.hpHz = 28;
      m.lpHz = expLerp(1100, 16500, openK);
      m.tau = 0.28;
      m.pos = tvPos;
      m.refDist = lerp(1.6, 1.35, openK);
      m.rolloff = lerp(0.55, 0.72, openK);
      m.reverb = lerp(0.44, 0.34, openK);

      const ch2In = smooth(1.45, 1.98, chan) * (0.4 + 0.6 * dive);
      h.gain = ch2In * 0.72;
      h.hpHz = lerp(180, 32, dive);
      h.lpHz = lerp(2400, 2100, dive);
      h.tau = 0.25;
      h.pos = tvPos;
      h.refDist = 1.45;
      h.rolloff = 0.65;
      h.reverb = 0.38;
    }

    music.setBeds(bedTargets, dt, room);
  }

  // Asymmetric `at` (forward) and `atBack` (backward) triggers!
  function updateShots(av0, av1, s, t) {
    const fwd = av1 > av0;
    const due = [];
    for (const S of shots) {
      const { e } = S;
      const trigF = e.at;
      const trigB = e.atBack ?? e.at;
      if (av1 < trigF - e.hyst) S.armF = true;
      if (av1 > trigB + e.hyst) S.armB = true;
      const okF = fwd && S.armF && av0 < trigF && av1 >= trigF && (e.dir === 'fwd' || e.dir === 'both');
      const okB = !fwd && S.armB && av0 > trigB && av1 <= trigB && (e.dir === 'back' || e.dir === 'both');
      if (!okF && !okB) continue;
      if (okF) S.armF = false;
      else S.armB = false;
      if (t - S.lastT < (e.cooldown ?? 0.3)) continue;
      due.push({ S, okB });
    }
    if (!due.length) return;
    if (s > 0.65) {
      due.sort((a, b) => (b.S.e.prio ?? 0) - (a.S.e.prio ?? 0));
      due.length = 1;
      if (t - lastShotT < 0.16) return;
    }
    for (const { S, okB } of due) {
      const { e } = S;
      S.lastT = t;
      lastShotT = t;
      if (e.cuts) for (const cid of e.cuts) stopAll(cid, 0.04);
      const pos = e.anchor ? getAnchorPos(e.anchor, e.albumIdx) : null;
      const gain = e.gain * lerp(0.85, 1.05, s);
      const tail = s > 0.7 && e.quick ? e.quick : undefined;
      play(e.id, {
        bus: e.bus,
        gain,
        variant: e.variant,
        reverse: okB && e.back === 'reverse',
        jitter: 0.18,
        vary: e.vary ?? 0,
        tail,
        pos,
        refDist: e.refDist,
        rolloff: e.rolloff,
        reverb: e.reverb,
        max: 2
      });
    }
  }

  // Fast fly-through 3D album & single snippets (plays even while cruising past!)
  function updateSnippets(av, dt, s) {
    if (music.isAlbumOpen()) {
      snippetDwell = 0;
      if (music.current()) music.stop(0.18);
      return;
    }
    const rawHit = SNIPPETS.find((z) => av >= z.zone[0] && av <= z.zone[1]) || null;
    // Allow LOST MEDIA teaser to bridge seamlessly from Tower (810 vh) into Multi's sunglasses reflection
    // (Clinic 814..836 vh) while remapping its 3D anchor from Tower space to Studio head/glasses center!
    const isLostMediaInGlass = rawHit?.id === 'lost-media-teaser' && spatialState.room === 'clinic';
    const hit =
      rawHit &&
        ((rawHit.anchor === 'album' && spatialState.room !== 'tower' && !isLostMediaInGlass) ||
          (rawHit.anchor === 'heroTile' && spatialState.room !== 'tiled'))
        ? null
        : rawHit;
    if (hit !== activeSnippet) {
      activeSnippet = hit;
      snippetDwell = 0;
      if (!hit && music.current()) music.stop(0.18);
    }
    if (hit) {
      const room = spatialState.room;
      const roomSwitched = lastSnippetRoom !== null && lastSnippetRoom !== room;
      lastSnippetRoom = room;
      const cp = spatialState.camPos;
      const cf = spatialState.camFwd;
      const cu = spatialState.camUp;
      const cr = camBasis();

      // Seamless coordinate-space handoff for LOST MEDIA across the Tower <-> Studio glasses seam (814 vh):
      //  - In Tower: record its exact camera-local (right, up, fwd) vector each frame.
      //  - In Clinic (glasses reflection): reconstruct the EXACT same distance & azimuth in Studio camera
      //    space, then gently center & recede as the camera pulls off Multi's glasses (0 dB / 0° jump!).
      let pos = null;
      if (hit.id === 'lost-media-teaser') {
        if (!isLostMediaInGlass) {
          pos = getAnchorPos('album', 4);
          const dx = pos[0] - cp[0];
          const dy = pos[1] - cp[1];
          const dz = pos[2] - cp[2];
          lostMediaRel[0] = dx * cr[0] + dy * cr[1] + dz * cr[2];
          lostMediaRel[1] = dx * cu[0] + dy * cu[1] + dz * cu[2];
          lostMediaRel[2] = Math.max(1.5, dx * cf[0] + dy * cf[1] + dz * cf[2]);
        } else {
          const pullK = smooth(REVEAL.switch, REVEAL.pull[0] + 12, av);
          const lx = lostMediaRel[0] * (1 - pullK);
          const ly = lostMediaRel[1] * (1 - pullK);
          const lz = lostMediaRel[2] + pullK * 2.2;
          _lmPos[0] = cp[0] + cr[0] * lx + cu[0] * ly + cf[0] * lz;
          _lmPos[1] = cp[1] + cr[1] * lx + cu[1] * ly + cf[1] * lz;
          _lmPos[2] = cp[2] + cr[2] * lx + cu[2] * ly + cf[2] * lz;
          pos = _lmPos;
        }
      } else {
        pos = hit.anchor ? getAnchorPos(hit.anchor, hit.albumIdx) : null;
      }

      // Smooth gain taper on exit: LOST MEDIA fades out as the camera pulls off the glasses;
      // New Song fades smoothly as the tile whips past you into the hole!
      const turn0 = CHAPTER_RANGES.turn[0];
      let gainMul = 1;
      if (hit.id === 'lost-media-teaser' && av > REVEAL.switch) {
        gainMul = 1 - smooth(REVEAL.switch, REVEAL.pull[0] + 12, av);
      } else if (hit.id === 'chrome-baby' && av > turn0 + 10) {
        gainMul = 1 - smooth(turn0 + 10, turn0 + 28, av);
      }
      if (music.current() === hit.id) {
        if (pos) music.setPos(pos, spatialState.camPos, gainMul, roomSwitched);
        return;
      }
      const needDwell = hit.dwell ?? SNIPPET_DWELL_S;
      const maxSpeed = needDwell === 0 ? 0.85 : 0.48;
      if (s < maxSpeed && gainMul > 0.05) {
        snippetDwell += dt;
        if (snippetDwell >= needDwell) {
          music.play(hit.id, {
            rate: hit.rate ?? 1,
            pos,
            refDist: hit.refDist,
            rolloff: hit.rolloff,
            reverb: hit.reverb
          });
          if (pos) music.setPos(pos, spatialState.camPos, gainMul, true);
        }
      }
    } else {
      lastSnippetRoom = spatialState.room;
    }
  }

  // Scroll-coupled 3D world transitions: volume, filter, and playbackRate literally ride your scroll!
  // Stop halfway -> suspends to a hushed breath. Slow scroll -> deep & stretched. Fast scroll -> bright & surging.
  function updateTransitionSweeps(av, rawSp, s, dir, dt) {
    const albumOpen = music.isAlbumOpen();
    const moveK = smooth(1.2, 85, rawSp);
    const revScale = dir < 0 ? 0.88 : 1.0;

    for (const T of TRANSITIONS) {
      const [a, b] = T.range;
      const inside = !albumOpen && av >= a && av <= b;
      if (!inside) {
        setLoop(T.key, T.id, { gain: 0, release: 0.14 }, dt);
        continue;
      }
      const u = clamp01((av - a) / (b - a));
      const arch = Math.sin(u * Math.PI);
      // Stopped mid-transition -> barely-audible suspended breath (0.06); moving -> full dynamic swell!
      const drive = 0.06 + 0.94 * moveK;
      const gain = T.gain * arch * drive * lerp(0.55, 1.15, s);
      const lpHz = expLerp(T.lp[0], T.lp[1], clamp01(arch * (0.25 + 0.75 * s) * (0.3 + 0.7 * moveK)));
      const rate = lerp(T.rate[0], T.rate[1], s) * revScale;
      setLoop(
        T.key,
        T.id,
        {
          variant: T.variant,
          seamless: true,
          gain,
          lpHz,
          hpHz: 28,
          rate,
          pos: getAnchorPos(T.anchor),
          refDist: T.refDist,
          rolloff: T.rolloff,
          reverb: T.reverb,
          attack: 0.24,
          release: 0.1
        },
        dt
      );
    }
  }

  // True 3D HRTF real-sample loops (ZERO buzzing oscillators, ZERO 2D HTML panning!):
  //  - tower-room : subterranean cylinder sub-resonance anchored in 3D Tower space
  //  - particles  : crystalline micro-droplets anchored INSIDE Multi's 3D glass capsule (only reacts when
  //                 the 3D cursor ray hits the dot cloud, during morph, or during the Clinic scan!)
  //  - dvd-spin   : weighty dark pressure resonance anchored at the 3D DVD box while rotating by hand
  function updateInteractiveLoops(s, dt) {
    const room = spatialState.room;
    const albumOpen = music.isAlbumOpen();
    const snippetOn = Boolean(music.current());

    // 1. S5 Tower architectural room-tone anchored in 3D cylinder space (camera ~5.5m -> refDist 5.8m)
    const towerTarget = room === 'tower' && !albumOpen ? (snippetOn ? 0.26 : 0.92) : 0;
    setLoop(
      'tower-room',
      'tower-sub-loop',
      {
        gain: towerTarget,
        lpHz: lerp(380, 960, s),
        hpHz: 26,
        rate: lerp(0.98, 1.06, s),
        pos: getAnchorPos('album'),
        refDist: 5.8,
        rolloff: 0.45,
        reverb: 0.52,
        attack: 0.06,
        release: 0.04
      },
      dt
    );

    // 2. S6 Clinic 3D crystalline particles anchored strictly INSIDE Multi's 3D glass capsule (~1.8m -> refDist 1.5m)
    const scan = spatialState.revScan ?? 0;
    const scanEnergy = room === 'clinic' && scan > 0.02 && scan < 0.98 ? Math.sin(scan * Math.PI) * 0.65 : 0;
    const particlesOn = room === 'clinic' && (spatialState.particleActive || scanEnergy > 0.01) && !albumOpen;
    const pSpd = particlesOn ? clamp01(spatialState.particleSpeed / 1.0) : 0; // already masked by 3D cloudHit collider!
    const pMorph = particlesOn ? clamp01(Math.abs(spatialState.particleMorph || 0) * 1.45) : 0;
    const pEnergy = Math.min(1, pSpd + pMorph * 0.65 + scanEnergy);
    setLoop(
      'particles',
      'particles-loop',
      {
        // Igloo Inc ratio: subtle living 0.08 presence inside the glass + rich crystalline bloom when dots move!
        gain: particlesOn ? 0.08 + pEnergy * 0.92 : 0,
        lpHz: expLerp(2000, 11000, pEnergy),
        hpHz: 280,
        rate: lerp(0.94, 1.15, pEnergy),
        pos: getAnchorPos('head'),
        refDist: 1.5,
        rolloff: 0.75,
        reverb: 0.55,
        attack: 0.22,
        release: 0.05
      },
      dt
    );

    // 3. S7 Merch weighted 3D dark air-turn anchored at the DVD box (camera ~19m -> refDist 18.5m!)
    const dSpin = room === 'merch' && !albumOpen ? spatialState.dvdSpin : 0;
    setLoop(
      'dvd-spin',
      'tower-sub-loop',
      {
        gain: dSpin > 0.015 ? Math.pow(dSpin, 1.05) * 0.78 : 0,
        lpHz: lerp(280, 1280, dSpin),
        hpHz: 45,
        rate: lerp(0.88, 1.36, dSpin),
        pos: getAnchorPos('dvd'),
        refDist: 18.5,
        rolloff: 0.45,
        reverb: 0.36,
        attack: 0.26,
        release: 0.08
      },
      dt
    );
  }

  // sounds that follow the hand: decay dvdSpin and drive real 3D sample loops (ZERO white-noise synth!)
  function updateGestures(dt, s) {
    spatialState.dvdSpin *= Math.exp(-dt * 6.5);
    updateInteractiveLoops(s, dt);
  }

  function armFor(av) {
    for (const S of shots) {
      const trigF = S.e.at;
      const trigB = S.e.atBack ?? S.e.at;
      S.armF = av < trigF;
      S.armB = av > trigB;
    }
  }

  function ensureChapter(av) {
    const c = chapterIndex(av);
    if (c === chapter) return;
    chapter = c;
    want(soundsForChapters(c - 1, c + 1));
  }

  function tick() {
    if (!running || !isOn()) return;
    const ctx = getCtx();
    if (!ctx || ctx.state !== 'running') return;

    if (spatialState.ready) {
      syncListener(spatialState.camPos, spatialState.camFwd, spatialState.camUp, spatialState.room);
    }

    const now = performance.now() / 1000;
    const dt = lastT ? Math.min(Math.max(now - lastT, 1 / 240), 0.12) : 1 / 60;
    lastT = now;

    const av = audioVh(readVh());
    if (prevAv === null) {
      prevAv = av;
      armFor(av);
      ensureChapter(av);
      updateFx(av);
      updateSectionBeds(av, 0);
      return;
    }

    if (frozen || isSeeking()) {
      prevAv = av;
      armFor(av);
      ensureChapter(av);
      synth.setMotion(0, 0);
      synth.setLaser?.(0, 0);
      synth.setGestures?.({});
      for (const T of TRANSITIONS) setLoop(T.key, T.id, { gain: 0, release: 0.2 }, dt);
      setLoop('tower-room', 'tower-sub-loop', { gain: 0, release: 0.2 }, dt);
      setLoop('particles', 'particles-loop', { gain: 0, release: 0.2 }, dt);
      setLoop('dvd-spin', 'tower-sub-loop', { gain: 0, release: 0.2 }, dt);
      return;
    }

    const dav = av - prevAv;
    const rawSp = Math.abs(dav) / dt;
    const jumped = Math.abs(dav) > JUMP_VH && rawSp > JUMP_SPEED;
    if (jumped) {
      prevAv = av;
      sp = 0;
      armFor(av);
      ensureChapter(av);
      updateFx(av);
      updateSectionBeds(av, 0);
      synth.setMotion(0, 0);
      if (music.current()) music.stop(0.2);
      return;
    }

    sp += (Math.min(rawSp, 600) - sp) * (1 - Math.exp(-dt * 8));
    const s = clamp01((sp - SPEED.slow) / (SPEED.fast - SPEED.slow));
    const moving = rawSp > 2.0 || sp > 10;

    const comp = bus('sfxComp');
    if (comp) {
      glide(comp.threshold, lerp(-14, -24, s), 0.2, 0.01);
      glide(comp.ratio, lerp(3, 6, s), 0.2, 0.01);
    }

    // Zero buzzing synth oscillators (killed synth.setMotion & synth.setLaser — replaced by real 3D samples!)
    updateTransitionSweeps(av, rawSp, s, dav >= 0 ? 1 : -1, dt);
    updateGestures(dt, s);

    updateFx(av);
    updateSectionBeds(av, s, dt);
    updateShots(prevAv, av, s, now);
    updateSnippets(av, dt, s);
    ensureChapter(av);
    prevAv = av;
  }

  return {
    start() {
      if (running) return;
      running = true;
      prevAv = null;
      lastT = 0;
      chapter = -1;
      gsap.ticker.add(tick);
      tick();
    },
    stop() {
      if (!running) return;
      running = false;
      gsap.ticker.remove(tick);
      synth.stopMotion();
      stopAllLoops?.(0.1);
    },
    freeze(on) {
      frozen = on;
      if (on) {
        sp = 0;
        synth.setMotion(0, 0);
      } else {
        prevAv = audioVh(readVh());
        armFor(prevAv);
      }
    },
    debug() {
      return { av: prevAv, sp: Math.round(sp), room: spatialState.room, chapter, music: music.current() };
    }
  };
}
