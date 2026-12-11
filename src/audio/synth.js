// =====================================================================
// CLEAN AUDIO HELPERS:
//  - Subtle pure-tonal camera motion spatial breath (silent when still;
//    lets you physically feel gliding & orbiting through 3D space!)
//  - Ultra-quiet dry mechanical micro-ticks for tracklist barrel & teletext
// Zero indie-game bleeps, zero sand/pixel/particle oscillators.
// =====================================================================

export function createMicroSynth(ctx, { uiBus, sfxBus, reverbInput, glide }) {
  // (every tick a little different: +-8 % pitch, +-12 % level, like a pool of recorded clicks;
  // pan: -1..1, the cursor's side of the screen)
  function microTick(gain = 0.04, freq = 1400, pan = null) {
    const t = ctx.currentTime;
    freq *= 1 + (Math.random() * 2 - 1) * 0.08;
    gain *= 1 + (Math.random() * 2 - 1) * 0.12;
    const len = Math.floor(ctx.sampleRate * 0.012);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = freq;
    bp.Q.value = 1.4;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(bp);
    bp.connect(g);
    let sp = null;
    if (pan != null && ctx.createStereoPanner) {
      sp = ctx.createStereoPanner();
      sp.pan.value = Math.max(-0.7, Math.min(0.7, pan));
      g.connect(sp);
      sp.connect(uiBus);
    } else g.connect(uiBus);
    src.start(t);
    src.onended = () => {
      src.disconnect();
      bp.disconnect();
      g.disconnect();
      sp?.disconnect();
    };
  }

  // Camera motion kinesthetics: warm, deep tonal spatial breath ONLY while camera moves
  let motion = null;
  function ensureMotion() {
    if (motion) return motion;
    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const g = ctx.createGain();
    const g2 = ctx.createGain();
    o1.type = 'sine';
    o2.type = 'triangle';
    o1.frequency.value = 73.42;
    o2.frequency.value = 110.0;
    lp.type = 'lowpass';
    lp.frequency.value = 150;
    lp.Q.value = 1.2;
    g2.gain.value = 0.22;
    g.gain.value = 0;
    o1.connect(lp);
    o2.connect(g2);
    g2.connect(lp);
    lp.connect(g);
    g.connect(sfxBus);
    if (reverbInput) {
      const rv = ctx.createGain();
      rv.gain.value = 0.45;
      g.connect(rv);
      rv.connect(reverbInput);
    }
    o1.start();
    o2.start();
    motion = { o1, o2, lp, g };
    return motion;
  }

  function setMotion(speed01 = 0, angular = 0) {
    const amt = Math.min(1, Math.max(speed01, Math.abs(angular) * 0.7));
    if (!motion && amt < 0.04) return;
    const m = ensureMotion();
    const lvl = amt < 0.03 ? 0 : Math.pow(amt, 1.15) * 0.052;
    glide(m.g.gain, lvl, amt > 0.04 ? 0.14 : 0.22, 0.001);
    glide(m.lp.frequency, 115 + amt * 240, 0.16, 0.01);
    glide(m.o1.frequency, 73.42 + amt * 16, 0.18, 0.01);
    glide(m.o2.frequency, 110.0 + amt * 24, 0.18, 0.01);
  }

  function stopMotion() {
    if (motion) glide(motion.g.gain, 0, 0.14, 0.001);
    if (laser) glide(laser.g.gain, 0, 0.12, 0.001);
    // (the gesture layers too: declared below, read at call time)
    for (const k in layers) glide(layers[k].g.gain, 0, 0.12, 0.001);
    if (chargeL) glide(chargeL.g.gain, 0, 0.12, 0.001);
    if (motor) glide(motor.g.gain, 0, 0.12, 0.001);
  }

  // Tactile mechanical plastic DVD case flip / hinge open-close sound
  function dvdAction(action = 'flip', on = true, pan = null) {
    const t = ctx.currentTime;
    // 1. Crisp polypropylene latch click
    microTick(action === 'open' ? 0.085 : 0.065, action === 'open' ? (on ? 1750 : 1250) : 1450, pan);
    // 2. Short hollow plastic body thump / hinge whoosh
    const osc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = 'triangle';
    const f0 = action === 'open' ? (on ? 210 : 165) : (on ? 190 : 150);
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(62, t + 0.095);
    lp.type = 'lowpass';
    lp.frequency.value = action === 'open' ? 520 : 420;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.085, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
    osc.connect(lp);
    lp.connect(g);
    g.connect(uiBus);
    if (reverbInput) {
      const rv = ctx.createGain();
      rv.gain.value = 0.28;
      g.connect(rv);
      rv.connect(reverbInput);
    }
    osc.start(t);
    osc.stop(t + 0.12);
    osc.onended = () => {
      osc.disconnect();
      lp.disconnect();
      g.disconnect();
    };
  }

  // Subtle clinical laser scan hum during Clinic S6 scan pass (890..940 vh)
  let laser = null;
  function ensureLaser() {
    if (laser) return laser;
    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    const bp = ctx.createBiquadFilter();
    const g = ctx.createGain();
    const g2 = ctx.createGain();
    o1.type = 'sine';
    o2.type = 'triangle';
    o1.frequency.value = 220;
    o2.frequency.value = 440;
    bp.type = 'bandpass';
    bp.frequency.value = 520;
    bp.Q.value = 2.4;
    g2.gain.value = 0.18;
    g.gain.value = 0;
    o1.connect(bp);
    o2.connect(g2);
    g2.connect(bp);
    bp.connect(g);
    g.connect(sfxBus);
    if (reverbInput) {
      const rv = ctx.createGain();
      rv.gain.value = 0.38;
      g.connect(rv);
      rv.connect(reverbInput);
    }
    o1.start();
    o2.start();
    laser = { o1, o2, bp, g };
    return laser;
  }

  function setLaser(amt = 0, scanPos = 0.5) {
    if (!laser && amt < 0.03) return;
    const l = ensureLaser();
    const lvl = amt < 0.02 ? 0 : Math.min(1, amt) * 0.026;
    glide(l.g.gain, lvl, amt > 0.02 ? 0.12 : 0.18, 0.001);
    glide(l.bp.frequency, 360 + scanPos * 620, 0.12, 0.01);
    glide(l.o1.frequency, 195 + scanPos * 85, 0.14, 0.01);
    glide(l.o2.frequency, 390 + scanPos * 170, 0.14, 0.01);
  }

  // Physical Sony Trinitron CRT degauss coil thump: relay click + damped 50Hz/100Hz hum
  function degauss() {
    const t = ctx.currentTime;
    microTick(0.06, 980);
    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const g = ctx.createGain();
    o1.type = 'sawtooth';
    o2.type = 'sine';
    o1.frequency.setValueAtTime(52, t);
    o1.frequency.exponentialRampToValueAtTime(48, t + 0.42);
    o2.frequency.setValueAtTime(104, t);
    o2.frequency.exponentialRampToValueAtTime(96, t + 0.42);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(340, t);
    lp.frequency.exponentialRampToValueAtTime(110, t + 0.42);
    lp.Q.value = 1.8;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.085, t + 0.018);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.44);
    o1.connect(lp);
    o2.connect(lp);
    lp.connect(g);
    g.connect(sfxBus);
    if (reverbInput) {
      const rv = ctx.createGain();
      rv.gain.value = 0.25;
      g.connect(rv);
      rv.connect(reverbInput);
    }
    o1.start(t);
    o2.start(t);
    o1.stop(t + 0.46);
    o2.stop(t + 0.46);
    o1.onended = () => {
      o1.disconnect();
      o2.disconnect();
      lp.disconnect();
      g.disconnect();
    };
  }


  // ------------------------------------------------------------------ GESTURE LAYERS
  // Sounds that follow the hand (the Santioni "hold & pour" idea: start, a loop that tracks the
  // gesture, a release), all from one shared noise loop + a few oscillators, silent at rest:
  //  - dvd:    the case turned by a drag: a soft polypropylene friction, brighter the faster
  //  - stir:   Multi's dust stirred by the cursor in the clinic: an airy, high shimmer
  //  - charge: holding on the hero: a low hum that climbs as the charge builds, falls on release
  //  - tape:   the tape wound (TapeSeek) or scrubbed (the rail): a motor whir pitched by speed
  let noiseBuf = null;
  const noise = () => {
    if (noiseBuf) return noiseBuf;
    const len = ctx.sampleRate * 2;
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return noiseBuf;
  };
  const layers = {};
  function noiseLayer(name, { type = 'bandpass', freq = 1000, q = 1, dest = sfxBus, reverb = 0 }) {
    if (layers[name]) return layers[name];
    const src = ctx.createBufferSource();
    src.buffer = noise();
    src.loop = true;
    src.loopStart = Math.random();
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = 0;
    const sp = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    src.connect(f);
    f.connect(g);
    if (sp) {
      g.connect(sp);
      sp.connect(dest);
    } else g.connect(dest);
    if (reverbInput && reverb > 0) {
      const rv = ctx.createGain();
      rv.gain.value = reverb;
      g.connect(rv);
      rv.connect(reverbInput);
    }
    src.start(ctx.currentTime, Math.random() * 1.5);
    layers[name] = { src, f, g, sp };
    return layers[name];
  }
  let chargeL = null;
  function ensureCharge() {
    if (chargeL) return chargeL;
    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const g = ctx.createGain();
    o1.type = 'sawtooth';
    o2.type = 'sine';
    o1.frequency.value = 55;
    o2.frequency.value = 110;
    lp.type = 'lowpass';
    lp.frequency.value = 180;
    lp.Q.value = 2.2;
    g.gain.value = 0;
    o1.connect(lp);
    o2.connect(lp);
    lp.connect(g);
    g.connect(sfxBus);
    if (reverbInput) {
      const rv = ctx.createGain();
      rv.gain.value = 0.35;
      g.connect(rv);
      rv.connect(reverbInput);
    }
    o1.start();
    o2.start();
    chargeL = { o1, o2, lp, g };
    return chargeL;
  }
  const panTo = (L, pan) => {
    if (L.sp && pan != null) glide(L.sp.pan, Math.max(-0.6, Math.min(0.6, pan)), 0.08, 0.005);
  };

  // dvd / stir / charge: 0..1 each (the driver decays them); pan: the cursor's side, -1..1
  function setGestures({ dvd = 0, stir = 0, charge = 0, pan = 0, stirPan = 0 } = {}) {
    if (dvd > 0.01 || layers.dvd) {
      const L = noiseLayer('dvd', { freq: 900, q: 0.9, dest: uiBus, reverb: 0.12 });
      glide(L.g.gain, dvd < 0.02 ? 0 : Math.pow(dvd, 1.1) * 0.16, dvd > 0.02 ? 0.05 : 0.16, 0.001);
      glide(L.f.frequency, 700 + dvd * 1900, 0.06, 0.01);
      panTo(L, pan);
    }
    if (stir > 0.01 || layers.stir) {
      const L = noiseLayer('stir', { freq: 4200, q: 1.6, reverb: 0.5 });
      glide(L.g.gain, stir < 0.03 ? 0 : Math.pow(stir, 1.4) * 0.06, stir > 0.03 ? 0.09 : 0.3, 0.001);
      glide(L.f.frequency, 3000 + stir * 3800, 0.12, 0.01);
      panTo(L, stirPan);
    }
    if (charge > 0.005 || chargeL) {
      const C = ensureCharge();
      glide(C.g.gain, charge < 0.01 ? 0 : Math.pow(charge, 1.5) * 0.07, charge > 0.01 ? 0.12 : 0.22, 0.001);
      glide(C.o1.frequency, 55 + charge * 55, 0.1, 0.01);
      glide(C.o2.frequency, 110 + charge * 110, 0.1, 0.01);
      glide(C.lp.frequency, 180 + charge * 1300, 0.1, 0.01);
    }
  }

  // the tape: wound (held until stopped) or scrubbed (fades out by itself when the hand stops)
  let tapeHold = false;
  let tapeIdle = 0;
  let motor = null;
  function setTape(level = 0, rate = 0.5) {
    const L = noiseLayer('tape', { freq: 600, q: 3.2, dest: uiBus });
    if (!motor) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'square';
      o.frequency.value = 70;
      g.gain.value = 0;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 600;
      o.connect(lp);
      lp.connect(g);
      g.connect(uiBus);
      o.start();
      motor = { o, g };
    }
    const lvl = level < 0.02 ? 0 : level;
    glide(L.g.gain, lvl * 0.06, lvl ? 0.05 : 0.14, 0.001);
    glide(L.f.frequency, 380 + rate * 1700, 0.07, 0.01);
    glide(motor.g.gain, lvl * 0.012, lvl ? 0.06 : 0.14, 0.001);
    glide(motor.o.frequency, 55 + rate * 190, 0.07, 0.01);
  }
  function tapeScrub(speed01) {
    if (tapeHold) return;
    setTape(Math.min(1, speed01 * 1.2), Math.min(1, speed01));
    clearTimeout(tapeIdle);
    tapeIdle = setTimeout(() => !tapeHold && setTape(0, 0), 140);
  }
  function tapeWind(on, forward = true) {
    tapeHold = on;
    clearTimeout(tapeIdle);
    if (on) setTape(0.85, forward ? 0.95 : 0.75);
    else {
      setTape(0, 0.3);
      microTick(0.09, 420); // STOP clunk
    }
  }

  return {
    hover: () => {},
    toggle: (on) => microTick(0.075, on ? 1520 : 940),
    barrel: (pan) => microTick(0.055, 1100, pan),
    dvdAction,
    degauss,
    teletext: (kind, pan) => {
      if (kind === 'copy') {
        microTick(0.08, 1600, pan);
        setTimeout(() => microTick(0.08, 2200, pan), 75);
      } else {
        microTick(0.035, 1300, pan);
      }
    },
    setMotion,
    setLaser,
    setGestures,
    tapeScrub,
    tapeWind,
    stopMotion
  };
}
