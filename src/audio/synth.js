// =====================================================================
// CLEAN AUDIO HELPERS:
//  - Subtle pure-tonal camera motion spatial breath (silent when still;
//    lets you physically feel gliding & orbiting through 3D space!)
//  - Ultra-quiet dry mechanical micro-ticks for tracklist barrel & teletext
// Zero indie-game bleeps, zero sand/pixel/particle oscillators.
// =====================================================================

export function createMicroSynth(ctx, { uiBus, sfxBus, reverbInput, glide }) {
  function microTick(gain = 0.04, freq = 1400) {
    const t = ctx.currentTime;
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
    g.connect(uiBus);
    src.start(t);
    src.onended = () => {
      src.disconnect();
      bp.disconnect();
      g.disconnect();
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
  }

  // Tactile mechanical plastic DVD case flip / hinge open-close sound
  function dvdAction(action = 'flip', on = true) {
    const t = ctx.currentTime;
    // 1. Crisp polypropylene latch click
    microTick(action === 'open' ? 0.085 : 0.065, action === 'open' ? (on ? 1750 : 1250) : 1450);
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

  return {
    hover: () => {},
    toggle: (on) => microTick(0.075, on ? 1520 : 940),
    barrel: () => microTick(0.055, 1100),
    dvdAction,
    degauss,
    teletext: (kind) => {
      if (kind === 'copy') {
        microTick(0.08, 1600);
        setTimeout(() => microTick(0.08, 2200), 75);
      } else {
        microTick(0.035, 1300);
      }
    },
    setMotion,
    setLaser,
    stopMotion
  };
}
