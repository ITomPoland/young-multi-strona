// THE TAPE WINDS (lib/tapeSeek): a long jump along the story is a VCR searching. Tracking noise
// tears in across the picture band by band (the site's dither: big pixels, the hero's three
// tones), the on-screen display shows ▶︎▶︎ / ◀︎◀︎ and the tape counter running to the chapter;
// under full cover the page jumps, waits until the new place renders steadily, and the noise
// tears off it again. One low-res canvas (one pixel per dither cell) + three lines of DOM.
import { useEffect, useRef, useState } from 'react';
import { registerTapeSeek } from '../../lib/tapeSeek';
import { lockScroll, unlockScroll, jumpTo } from '../../lib/scrollLock';
import { storyVhToScroll } from '../../story/useStoryScroll';
import { timecode } from '../../lib/tapeClock';
import { createTapeNoise } from '../../lib/tapeNoise';
import { soundCue } from '../../audio/sound';
import './TapeSeek.css';

const IN_S = 0.24;
const OUT_S = 0.34;
const HOLD_MIN_S = 0.3; // under cover at least this long (the counter's run, the springs settle)
// (a phone gets longer: its first frames at a new place (a scene mounting, textures going up)
// are slower, and lifting the cover early showed the springs still flying in)
const TOUCH = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
const HOLD_MAX_S = TOUCH ? 1.6 : 0.85;
const STEADY_FRAMES = TOUCH ? 5 : 3; // ...and until this many frames in a row came in under STEADY_MS
const STEADY_MS = TOUCH ? 40 : 30;

const easeIn = (t) => t * t * t;
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp01 = (v) => Math.min(Math.max(v, 0), 1);

export default function TapeSeek() {
  const [job, setJob] = useState(null);
  const canvasRef = useRef(null);
  const modeRef = useRef(null);
  const labelRef = useRef(null);
  const counterRef = useRef(null);
  const osdRef = useRef(null);
  const activeRef = useRef(null);

  useEffect(
    () =>
      registerTapeSeek(
        (j) => setJob(j),
        ({ to, label }) => {
          const cur = activeRef.current;
          if (!cur || cur.phase === 'out') return false;
          cur.from = cur.to;
          cur.to = to;
          cur.forward = to > cur.from;
          if (modeRef.current) modeRef.current.textContent = cur.forward ? '▶︎▶︎ FF' : '◀︎◀︎ REW';
          if (labelRef.current) labelRef.current.textContent = label || '';
          if (cur.phase === 'hold') {
            jumpTo(storyVhToScroll(to));
            cur.phaseT = 0;
            cur.holdSteady = 0;
          }
          return true;
        }
      ),
    []
  );

  useEffect(() => {
    if (!job) return undefined;
    const noise = createTapeNoise(canvasRef.current);
    const runState = {
      from: job.from,
      to: job.to,
      forward: job.to > job.from,
      phase: 'in',
      phaseT: 0,
      holdSteady: 0
    };
    activeRef.current = runState;
    modeRef.current.textContent = runState.forward ? '▶︎▶︎ FF' : '◀︎◀︎ REW';
    if (labelRef.current) labelRef.current.textContent = job.label || '';
    counterRef.current.textContent = timecode(runState.from);

    lockScroll();
    // the sound of it (audio/engine: the whir rises, the world sinks, STOP clunks at the end)
    let soundOn = true;
    const soundEnd = () => {
      if (!soundOn) return;
      soundOn = false;
      soundCue('seek-end');
    };
    soundCue('seek-start', { forward: runState.forward });
    let last = performance.now();
    let raf = 0;
    let frame = 0;

    const draw = (cov, t) => {
      frame++;
      noise.draw(cov, t);
      // the display flickers with the tracking; the mode blinks
      const osd = osdRef.current;
      osd.style.opacity = String(clamp01((cov - 0.35) / 0.4));
      osd.style.transform = `translate3d(${(Math.random() - 0.5) * 3 * (frame % 3 === 0 ? 1 : 0)}px, 0, 0)`;
      modeRef.current.style.visibility = Math.floor(t * 3) % 2 === 0 ? 'visible' : 'hidden';
    };

    const tick = (now) => {
      raf = requestAnimationFrame(tick);
      const dtMs = now - last;
      last = now;
      runState.phaseT += Math.min(dtMs, 50) / 1000;
      const t = now / 1000;
      if (runState.phase === 'in') {
        const k = clamp01(runState.phaseT / IN_S);
        draw(easeIn(k) * 1.04, t);
        if (k >= 1) {
          // fully covered: go there now
          jumpTo(storyVhToScroll(runState.to));
          runState.phase = 'hold';
          runState.phaseT = 0;
          runState.holdSteady = 0;
        }
      } else if (runState.phase === 'hold') {
        // (the first frames after the jump are the heavy ones: count steady frames only after them)
        runState.holdSteady = dtMs < STEADY_MS ? runState.holdSteady + 1 : 0;
        const run = clamp01(runState.phaseT / HOLD_MIN_S);
        counterRef.current.textContent = timecode(runState.from + (runState.to - runState.from) * easeInOut(run));
        draw(1.04, t);
        if ((runState.phaseT >= HOLD_MIN_S && runState.holdSteady >= STEADY_FRAMES) || runState.phaseT >= HOLD_MAX_S) {
          counterRef.current.textContent = timecode(runState.to);
          soundEnd();
          runState.phase = 'out';
          runState.phaseT = 0;
        }
      } else {
        const k = clamp01(runState.phaseT / OUT_S);
        draw((1 - easeOut(k)) * 1.04, t);
        if (k >= 1) {
          cancelAnimationFrame(raf);
          raf = 0;
          activeRef.current = null;
          unlockScroll();
          setJob(null);
          requestAnimationFrame(() => job.done());
        }
      }
    };
    raf = requestAnimationFrame(tick);
    return () => {
      soundEnd();
      if (activeRef.current === runState) activeRef.current = null;
      if (raf) {
        cancelAnimationFrame(raf);
        unlockScroll();
        job.done();
      }
    };
  }, [job]);

  if (!job) return null;
  return (
    <div className="tape-seek" aria-hidden="true">
      <canvas ref={canvasRef} className="tape-seek__noise" />
      <div ref={osdRef} className="tape-seek__osd">
        <span ref={modeRef} className="tape-seek__mode" />
        <span className="tape-seek__readout">
          <span ref={labelRef} className="tape-seek__label">{job.label || ''}</span>
          <span ref={counterRef} className="tape-seek__counter" />
        </span>
      </div>
    </div>
  );
}
