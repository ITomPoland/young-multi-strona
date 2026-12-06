// THE TAPE WINDS (lib/tapeSeek): a long jump along the story is a VCR searching. Tracking noise
// tears in across the picture band by band (the site's dither: big pixels, the hero's three
// tones), the on-screen display shows ▶▶ / ◀◀ and the tape counter running to the chapter;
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

const IN_S = 0.34;
const OUT_S = 0.5;
const HOLD_MIN_S = 0.5; // under cover at least this long (the counter's run, the springs settle)
const HOLD_MAX_S = 1.4;
const STEADY_FRAMES = 4; // ...and until this many frames in a row came in under STEADY_MS
const STEADY_MS = 30;

const easeIn = (t) => t * t * t;
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp01 = (v) => Math.min(Math.max(v, 0), 1);

export default function TapeSeek() {
  const [job, setJob] = useState(null);
  const canvasRef = useRef(null);
  const modeRef = useRef(null);
  const counterRef = useRef(null);
  const osdRef = useRef(null);

  useEffect(() => registerTapeSeek((j) => setJob(j)), []);

  useEffect(() => {
    if (!job) return undefined;
    const noise = createTapeNoise(canvasRef.current);
    const forward = job.to > job.from;
    modeRef.current.textContent = forward ? '▶▶ FF' : '◀◀ REW';
    counterRef.current.textContent = timecode(job.from);

    lockScroll();
    // the sound of it (audio/engine: the whir rises, the world sinks, STOP clunks at the end)
    let soundOn = true;
    const soundEnd = () => {
      if (!soundOn) return;
      soundOn = false;
      soundCue('seek-end');
    };
    soundCue('seek-start', { forward });
    let phase = 'in';
    let phaseT = 0;
    let holdSteady = 0;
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
      phaseT += Math.min(dtMs, 50) / 1000;
      const t = now / 1000;
      if (phase === 'in') {
        const k = clamp01(phaseT / IN_S);
        draw(easeIn(k) * 1.04, t);
        if (k >= 1) {
          // fully covered: go there now
          jumpTo(storyVhToScroll(job.to));
          phase = 'hold';
          phaseT = 0;
          holdSteady = 0;
        }
      } else if (phase === 'hold') {
        // (the first frames after the jump are the heavy ones: count steady frames only after them)
        holdSteady = dtMs < STEADY_MS ? holdSteady + 1 : 0;
        const run = clamp01(phaseT / HOLD_MIN_S);
        counterRef.current.textContent = timecode(job.from + (job.to - job.from) * easeInOut(run));
        // the whir follows the counter's speed (the derivative of its ease, 0..1)
        soundCue('seek-rate', { forward, k: run < 1 ? Math.min(1, (run < 0.5 ? 12 * run * run : 12 * (1 - run) * (1 - run)) / 3) : 0 });
        draw(1.04, t);
        if ((phaseT >= HOLD_MIN_S && holdSteady >= STEADY_FRAMES) || phaseT >= HOLD_MAX_S) {
          counterRef.current.textContent = timecode(job.to);
          soundEnd();
          phase = 'out';
          phaseT = 0;
        }
      } else {
        const k = clamp01(phaseT / OUT_S);
        draw((1 - easeOut(k)) * 1.04, t);
        if (k >= 1) {
          cancelAnimationFrame(raf);
          raf = 0;
          unlockScroll();
          setJob(null);
          requestAnimationFrame(() => job.done());
        }
      }
    };
    raf = requestAnimationFrame(tick);
    return () => {
      soundEnd();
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
          {job.label && <span className="tape-seek__label">{job.label}</span>}
          <span ref={counterRef} className="tape-seek__counter" />
        </span>
      </div>
    </div>
  );
}
