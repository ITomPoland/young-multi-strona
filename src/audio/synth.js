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
  }

  return {
    hover: () => {},
    barrel: () => microTick(0.055, 1100),
    teletext: (kind) => {
      if (kind === 'copy') {
        microTick(0.08, 1600);
        setTimeout(() => microTick(0.08, 2200), 75);
      } else {
        microTick(0.035, 1300);
      }
    },
    setMotion,
    stopMotion
  };
}
