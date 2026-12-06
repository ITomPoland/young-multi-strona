// =====================================================================
// THE SCROLL DRIVER: once a frame (on gsap's ticker, the same one Lenis runs on) it reads where
// the story is and how fast it moves, and turns that into sound following soundMap.js:
//  - speed (smoothed story-vh/s, direction) -> continuous parameters only, never new samples:
//    the tape hiss / whir (gain, rate, low-pass), the ambience bed's filter, the sfx compressor,
//    how hard one-shots hit and how long their tails are;
//  - position -> equal-power ambience crossfades (setTargetAtTime: symmetric backwards),
//    the fx low-pass zones (bullet time, LOST MEDIA);
//  - transitions -> scrubbed sounds that follow the scroll, a held "paused tape" drone when you
//    stop half-way, picked up again from the same spot when you (or SmoothScroll's snap) move on;
//  - beats -> one-shots on crossing, once per direction (hysteresis), cooldowns, voice limits,
//    and on a fast flick only the most important one;
//  - jumps (tape seek, menu, the endless loop's wrap) -> nothing fires for the beats skipped,
//    the ambience crossfades straight to the destination.
// Cheap: a few dozen AudioParam updates a frame at most (unchanged values are skipped).
// =====================================================================
import gsap from 'gsap';
import { SOUNDS, SPEED, FX_ZONES, SNIPPETS, SNIPPET_DWELL_S, chapterIndex, soundsForChapters } from './soundMap';
import { getLenis } from '../lib/scrollLock';
import { isSeeking } from '../lib/tapeSeek';
import { scrollSignals } from '../lib/scrollSignals';
import { scrollToStoryVh } from '../story/useStoryScroll';
import { ECHO } from '../story/story.config';

const clamp01 = (v) => Math.min(Math.max(v, 0), 1);
const smooth = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;
const expLerp = (a, b, t) => a * Math.pow(b / a, t);
// a jump, not a scroll: this far in one frame AND faster than any scroll could go (a long frame
// during a fast flick moves far too, but at a believable speed: its beats still play)
const JUMP_VH = 40;
const JUMP_SPEED = 2500; // story-vh per second
const HOLD_AFTER_S = 0.09; // stopped this long inside a transition -> the held state

// past ECHO.loop the world plays S1 again (the page wraps at ECHO.wrap to the same frame):
// the sound lives on the world's clock, so the wrap is seamless
const audioVh = (vh) => (vh >= ECHO.loop ? vh - ECHO.loop : vh);

// equal-power gain of an ambience zone list at vh
function zoneGain(zones, vh) {
  let g = 0;
  for (const [i0, i1, o0, o1, level = 1] of zones) {
    const tin = i1 > i0 ? clamp01((vh - i0) / (i1 - i0)) : vh >= i1 ? 1 : 0;
    const tout = o1 > o0 ? clamp01((vh - o0) / (o1 - o0)) : vh >= o0 ? 1 : 0;
    g = Math.max(g, Math.sin((tin * Math.PI) / 2) * Math.cos((tout * Math.PI) / 2) * level);
  }
  return g;
}

export function createScrollDriver(api) {
  const { play, getLoaded, want, glide, bus, reversedOf, freezeGrain, setScrollFx, music, getCtx } = api;
  let running = false;
  let frozen = false;
  let prevAv = null;
  let lastT = 0;
  let sp = 0; // smoothed speed, story-vh per second
  let dir = 1;
  let still = 0; // seconds without movement
  let ambTau = 0.25;
  let fastAmbUntil = 0;
  let lastShotT = 0;
  let chapter = -1;
  let snippetZone = null;
  let snippetDwell = 0;

  const ctx = getCtx();
  // the speed layer's own filter (tape-wind): darker when slow, open when flicking
  const windLp = ctx.createBiquadFilter();
  windLp.type = 'lowpass';
  windLp.frequency.value = 1500;
  windLp.connect(bus('sfx'));

  const loops = SOUNDS.filter((e) => e.kind === 'bed' || e.kind === 'amb').map((e) => ({ e, voice: null, zeroFor: 0 }));
  const scrubs = SOUNDS.filter((e) => e.kind === 'scrub').map((e) => ({ e, mode: 'idle', dir: 1, voice: null, held: null, pos: 0, rate: 1, lastSeek: 0 }));
  const scrubLoops = SOUNDS.filter((e) => e.kind === 'scrubLoop').map((e) => ({ e, chain: null, held: false }));
  const shots = SOUNDS.filter((e) => e.kind === 'shot').map((e) => ({ e, armF: true, armB: true, lastT: -10 }));

  const readVh = () => {
    const l = getLenis();
    return scrollToStoryVh(l ? l.animatedScroll : window.scrollY);
  };

  // -------------------------------------------------------------- loops (beds + ambiences)
  function updateLoops(av, s, t, dt) {
    for (const L of loops) {
      const { e } = L;
      let g;
      let rate = 1;
      if (e.kind === 'amb') g = e.gain * zoneGain(e.zones, av);
      else if (e.speedOnly) {
        // the whir: nothing when slow, up with a flick
        g = e.gain * smooth(0.3, 1, s);
        rate = lerp(0.7, 1.5, s);
      } else g = e.gain * lerp(0.7, 1.15, s); // the hiss
      if (g > 0.002) {
        L.zeroFor = 0;
        if (!L.voice) {
          const buf = getLoaded(e.id);
          if (!buf) {
            want([e.id], true);
            continue;
          }
          const d = buf.bufs[0].duration;
          L.voice = play(e.id, {
            bus: e.bus,
            dest: e.speedOnly ? windLp : undefined,
            loop: true,
            gain: 0,
            offset: Math.random() * d * 0.8,
            max: 2
          });
          if (!L.voice) continue;
        }
        glide(L.voice.g.gain, g, e.kind === 'amb' ? ambTau : 0.12, 0.01);
        if (rate !== 1 || e.speedOnly) glide(L.voice.src.playbackRate, rate, 0.1, 0.01);
      } else if (L.voice) {
        glide(L.voice.g.gain, 0, e.kind === 'amb' ? ambTau : 0.15, 0.001);
        L.zeroFor += dt;
        if (L.zeroFor > 3) {
          L.voice.stop(0.05);
          L.voice = null;
        }
      }
    }
    // the bed's tone and the transients follow the speed
    glide(bus('ambTone').frequency, expLerp(2200, 14000, Math.pow(s, 0.8)), 0.15, 0.01);
    glide(windLp.frequency, expLerp(1200, 9000, s), 0.1, 0.01);
    const comp = bus('sfxComp');
    glide(comp.threshold, lerp(-14, -30, s), 0.2, 0.01);
    glide(comp.ratio, lerp(3, 10, s), 0.2, 0.01);
    if (t > fastAmbUntil) ambTau = 0.25;
  }

  // -------------------------------------------------------------- fx zones
  function updateFx(av) {
    let hz = 20000;
    for (const z of FX_ZONES) {
      const [a, b, c, d] = z.ramps;
      const k = av < a || av > d ? 0 : av < b ? smooth(a, b, av) : av <= c ? 1 : 1 - smooth(c, d, av);
      if (k > 0) hz = Math.min(hz, expLerp(20000, z.hz, k));
    }
    setScrollFx(hz);
  }

  // -------------------------------------------------------------- scrubs
  const scrubGain = (e, s) => e.gain * (s > 0.85 ? lerp(1, 0.55, (s - 0.85) / 0.15) : lerp(0.72, 1, s / 0.85));

  function dropHeld(S, fade) {
    if (!S.held) return;
    S.held.v.stop(fade);
    try {
      S.held.lfo.stop(getCtx().currentTime + fade + 0.05);
    } catch {
      /* stopped */
    }
    S.held = null;
  }

  function stopScrub(S, fade = 0.12) {
    S.voice?.stop(fade);
    S.voice = null;
    dropHeld(S, fade);
    S.mode = 'idle';
  }

  function startRun(S, buf, tgt, d, gain) {
    S.voice?.stop(0.05);
    dropHeld(S, 0.08);
    S.dir = d;
    S.pos = tgt;
    S.lastSeek = getCtx().currentTime;
    S.voice = play(S.e.id, { buffer: d > 0 ? buf : reversedOf(buf), bus: S.e.bus, offset: tgt, rate: S.rate, gain, fadeIn: 0.04, max: 3 });
    S.mode = S.voice ? 'run' : 'idle';
  }

  // the paused tape: a looped grain where the playhead stopped, filtered, wobbling, decaying
  function enterHold(S, buf, tgt, gain) {
    const c = getCtx();
    const src = S.dir > 0 ? buf : reversedOf(buf);
    const grain = freezeGrain(src, tgt);
    S.voice?.stop(0.18);
    S.voice = null;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 950;
    lp.Q.value = 0.7;
    lp.connect(bus(S.e.bus));
    const v = play(S.e.id, { buffer: grain, dest: lp, loop: true, loopStart: 0, loopEnd: grain.duration, rate: 0.94, gain: 0, max: 4 });
    if (!v) {
      lp.disconnect();
      S.mode = 'idle';
      return;
    }
    const now = c.currentTime;
    v.g.gain.setValueAtTime(0, now);
    v.g.gain.linearRampToValueAtTime(gain * 0.5, now + 0.14);
    v.g.gain.setTargetAtTime(gain * 0.12, now + 0.3, 2.2);
    // wow: a slow wobble of the pitch, like a stretched tape
    const lfo = c.createOscillator();
    const depth = c.createGain();
    lfo.frequency.value = 0.55;
    depth.gain.value = 11;
    lfo.connect(depth);
    depth.connect(v.src.detune);
    lfo.start(now);
    v.src.addEventListener('ended', () => {
      try {
        lfo.stop();
      } catch {
        /* stopped */
      }
      lfo.disconnect();
      depth.disconnect();
      lp.disconnect();
    });
    S.held = { v, lfo };
    S.mode = 'hold';
  }

  function updateScrubs(av, dav, dt, s, moving) {
    const now = getCtx().currentTime;
    for (const S of scrubs) {
      const [a, b] = S.e.range;
      const p = (av - a) / (b - a);
      if (p <= 0 || p >= 1) {
        if (S.mode !== 'idle') stopScrub(S, S.mode === 'run' && p >= 1 && dir > 0 ? 0.25 : 0.12);
        continue;
      }
      const L = getLoaded(S.e.id);
      if (!L) {
        want([S.e.id], true);
        continue;
      }
      const buf = L.bufs[0];
      const dur = buf.duration;
      const tgt = dir > 0 ? p * dur : (1 - p) * dur; // the playhead in the forward / reversed sound
      const gain = scrubGain(S.e, s);
      if (moving || still < HOLD_AFTER_S) {
        // the pace through this transition, in seconds of sound per second
        const pace = dt > 0 ? (Math.abs(dav) / (b - a)) * dur / dt : 1;
        if (moving) S.rate += (Math.min(Math.max(pace, 0.3), 2.2) - S.rate) * 0.35;
        if (S.mode !== 'run' || S.dir !== dir) {
          startRun(S, buf, tgt, dir, gain);
          continue;
        }
        if (!S.voice) continue;
        glide(S.voice.src.playbackRate, S.rate, 0.05, 0.01);
        glide(S.voice.g.gain, gain, 0.08, 0.02);
        S.pos += S.rate * dt;
        // drifted off the scroll (a burst of speed, a crawl): put the playhead back
        if (Math.abs(S.pos - tgt) > 0.14 && now - S.lastSeek > 0.09) startRun(S, buf, tgt, dir, gain);
      } else if (S.mode === 'run') enterHold(S, buf, tgt, gain);
    }
  }

  // -------------------------------------------------------------- scrubbed loops (laser)
  function updateScrubLoops(av, s, moving) {
    const c = getCtx();
    for (const S of scrubLoops) {
      const [a, b] = S.e.range;
      const p = (av - a) / (b - a);
      const inside = p > 0 && p < 1;
      if (!inside) {
        if (S.chain) {
          S.chain.v.stop(0.12);
          S.chain = null;
        }
        continue;
      }
      if (!S.chain) {
        if (!getLoaded(S.e.id)) {
          want([S.e.id], true);
          continue;
        }
        const lp = c.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 18000;
        lp.connect(bus(S.e.bus));
        const v = play(S.e.id, { dest: lp, loop: true, gain: 0, fadeIn: 0.05, max: 2 });
        if (!v) {
          lp.disconnect();
          continue;
        }
        const lfo = c.createOscillator();
        const depth = c.createGain();
        lfo.frequency.value = 0.55;
        depth.gain.value = 0;
        lfo.connect(depth);
        depth.connect(v.src.detune);
        lfo.start();
        v.src.addEventListener('ended', () => {
          try {
            lfo.stop();
          } catch {
            /* stopped */
          }
          lfo.disconnect();
          depth.disconnect();
          lp.disconnect();
        });
        S.chain = { v, lp, depth, heldAt: 0 };
      }
      const edge = smooth(0, 0.06, p) * smooth(1, 0.94, p);
      const [r0, r1] = S.e.rate;
      const held = !moving && still >= HOLD_AFTER_S;
      const rate = lerp(r0, r1, p) * (1 + 0.12 * s) * (held ? 0.94 : 1);
      glide(S.chain.v.src.playbackRate, rate, 0.06, 0.005);
      glide(S.chain.lp.frequency, held ? 1100 : 18000, held ? 0.12 : 0.06, 0.01);
      glide(S.chain.depth.gain, held ? 11 : 0, 0.2, 0.01);
      const base = scrubGain(S.e, s) * edge;
      if (held && !S.held) S.chain.heldAt = c.currentTime;
      S.held = held;
      // held: down to half, then a slow decay (a paused tape that fades)
      const decay = held ? 0.5 * Math.max(0.25, Math.exp(-(c.currentTime - S.chain.heldAt) / 2.2)) : 1;
      glide(S.chain.v.g.gain, base * decay, held ? 0.15 : 0.06, 0.01);
    }
  }

  // -------------------------------------------------------------- beats
  function rearm(av) {
    for (const H of shots) {
      const { at } = H.e;
      H.armF = av < at;
      H.armB = av > at;
    }
  }

  function updateShots(prev, av, s, t) {
    let best = null;
    const fired = [];
    for (const H of shots) {
      const { at, hyst = 10, dir: d = 'fwd' } = H.e;
      if (!H.armF && av < at - hyst) H.armF = true;
      if (!H.armB && av > at + hyst) H.armB = true;
      let hit = 0;
      if (prev < at && av >= at && H.armF) {
        H.armF = false;
        if (d !== 'back') hit = 1;
      } else if (prev > at && av <= at && H.armB) {
        H.armB = false;
        if (d !== 'fwd') hit = -1;
      }
      if (!hit || t - H.lastT < (H.e.cooldown ?? 0.25)) continue;
      fired.push({ H, hit });
      if (!best || (H.e.prio ?? 0) > (best.H.e.prio ?? 0)) best = { H, hit };
    }
    if (!fired.length) return;
    // a fast flick across several beats: only the most important one, and not too often
    const flick = s > 0.75;
    const list = flick ? [best] : fired;
    if (flick && t - lastShotT < 0.16) return;
    for (const { H, hit } of list) {
      const e = H.e;
      H.lastT = t;
      lastShotT = t;
      const quick = e.quick && s > 0.6 ? e.quick * (s > 0.85 ? 0.6 : 1) : null;
      play(e.id, {
        bus: e.bus,
        variant: e.variant,
        reverse: hit < 0 && e.back === 'reverse',
        gain: e.gain * lerp(0.78, 1, s) * (hit < 0 ? 0.8 : 1),
        tail: quick,
        rate: hit < 0 && e.back === 'reverse' ? 1.15 : 1,
        jitter: 0.25,
        max: 2
      });
    }
  }

  // -------------------------------------------------------------- snippets (dwell)
  function updateSnippets(av, dt, moving) {
    const z = SNIPPETS.find((x) => av >= x.zone[0] && av <= x.zone[1]) || null;
    if (z !== snippetZone) {
      snippetZone = z;
      snippetDwell = 0;
      if (!z && music.current()) music.stop();
    }
    if (!z) return;
    snippetDwell = moving ? 0 : snippetDwell + dt;
    if (snippetDwell >= SNIPPET_DWELL_S && music.current() !== z.id) music.play(z.id, { rate: z.rate ?? 1 });
  }

  // -------------------------------------------------------------- loading by chapter
  function updateLoading(av) {
    const i = chapterIndex(av);
    if (i === chapter) return;
    chapter = i;
    // this chapter first, then the next (N+1 when N starts), then the one behind
    want(soundsForChapters(i, i), true);
    want(soundsForChapters(i + 1, i + 1));
    want(soundsForChapters(i - 1, i - 1));
  }

  // -------------------------------------------------------------- jumps
  function onJump(av, t) {
    rearm(av);
    for (const S of scrubs) stopScrub(S, 0.1);
    for (const S of scrubLoops) {
      S.chain?.v.stop(0.1);
      S.chain = null;
    }
    // the destination's ambience: a quick crossfade straight there
    ambTau = 0.18;
    fastAmbUntil = t + 0.8;
  }

  // -------------------------------------------------------------- the frame
  function tick() {
    const t = performance.now() / 1000;
    const dt = Math.min(Math.max(t - lastT, 0.001), 0.1);
    lastT = t;
    const vh = readVh();
    const av = audioVh(vh);
    if (prevAv === null) {
      prevAv = av;
      rearm(av);
      updateLoading(av);
    }
    const dav = av - prevAv;
    const jumped = Math.abs(dav) > JUMP_VH && Math.abs(dav) / dt > JUMP_SPEED;
    if (frozen || isSeeking()) {
      // the tape is winding: no beats, no scrubs (the picture is covered anyway), but the
      // destination's ambience crossfades in under the noise as soon as the page has jumped
      if (Math.abs(dav) > 0.5) onJump(av, t);
      sp += (0 - sp) * 0.2;
      updateLoading(av);
      updateLoops(av, 0, t, dt);
      updateFx(av);
      prevAv = av;
      return;
    }
    if (jumped) onJump(av, t);
    else {
      const raw = Math.abs(dav) / dt;
      // fast attack, slower release (a flick is heard at once, the whir dies down)
      sp += (raw - sp) * (1 - Math.exp(-dt / (raw > sp ? 0.07 : 0.28)));
      if (Math.abs(dav) > 0.002) dir = dav > 0 ? 1 : -1;
    }
    // stopped = the position itself holds (Lenis' glide tail creeps by hundredths: still counts),
    // not the smoothed speed, which takes a moment to fall
    const creeping = jumped || Math.abs(dav) / dt > SPEED.move;
    const moving = creeping || scrollSignals.snapping;
    still = moving ? 0 : still + dt;
    const s = smooth(SPEED.slow, SPEED.fast, sp);

    updateLoading(av);
    updateLoops(av, s, t, dt);
    updateFx(av);
    if (!jumped) {
      updateScrubs(av, dav, dt, s, moving);
      updateScrubLoops(av, s, moving);
      updateShots(prevAv, av, s, t);
    }
    updateSnippets(av, dt, moving);
    prevAv = av;
  }

  return {
    start() {
      if (running) return;
      running = true;
      prevAv = null;
      lastT = performance.now() / 1000;
      gsap.ticker.add(tick);
    },
    stop() {
      if (!running) return;
      running = false;
      gsap.ticker.remove(tick);
      for (const S of scrubs) stopScrub(S, 0.05);
      for (const S of scrubLoops) {
        S.chain?.v.stop(0.05);
        S.chain = null;
      }
      for (const L of loops) {
        L.voice?.stop(0.1);
        L.voice = null;
      }
      chapter = -1;
    },
    // the tape seek: frozen while the noise covers the picture, then a jump to the destination
    freeze(on) {
      frozen = on;
      if (!on) {
        const av = audioVh(readVh());
        onJump(av, performance.now() / 1000);
        prevAv = av;
      }
    },
    debug: () => ({ sp, dir, still, frozen, prevAv, scrubs: scrubs.map((S) => [S.e.id, S.mode]) })
  };
}
