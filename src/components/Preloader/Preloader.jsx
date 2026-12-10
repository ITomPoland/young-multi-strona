import { useEffect } from 'react';
import { getLoadProgress, whenAppReady, playHero, markGateOpen } from '../../story/storyReady';
import { lockScroll, unlockScroll } from '../../lib/scrollLock';
import { prefetchEngine } from '../../audio/sound';

// The preloader IS the hero's first frame, still loading (index.html #boot: drawn before any
// JavaScript arrives). The tape rewinds to its start: the hero's frame in the hero's dither,
// its pixels halving as the work gets done, the VCR counter running back to 0:00:00. This
// component only feeds it the real progress (fonts, the hero's video, every scene compiled and
// warmed on the GPU behind it), then asks it to PLAY: the counter lands on 0:00:00, the boot's
// pixels are the WebGL dither's own, and the live hero takes over the same picture while the
// boot is cut away over it (playHero: its type develops, Multi moves). Between the two the tape
// stops on 0:00:00 and asks: with sound / without (the click is the gesture audio needs).
// onComplete (the app's own render) runs a moment before, under the boot.
function Preloader({ onComplete }) {
  useEffect(() => {
    let cancelled = false;
    let handedOver = false;
    let timer = 0;
    const boot = window.__boot;

    // the page holds still under the boot. Not by overflow: hidden: the scrollbar coming back at
    // the hand-over narrowed the page, the grid moved and the hero's type was laid out again
    // (pixel-scanned at new sizes) right on the frames after PLAY
    window.scrollTo(0, 0);
    lockScroll();
    let locked = true;
    const release = () => {
      if (!locked) return;
      locked = false;
      unlockScroll();
    };

    // start fetching the small sound engine module early under the preloader (no audio files or AudioContext yet)
    prefetchEngine();

    // real progress, never ahead of the work (the boot eases its own counter towards it)
    timer = setInterval(() => boot?.progress(getLoadProgress()), 60);

    Promise.all([
      document.fonts.ready,
      new Promise((resolve) => setTimeout(resolve, 900)), // (the rewind is seen, even when cached)
      whenAppReady(18000)
    ]).then(async () => {
      if (cancelled) return;
      clearInterval(timer);
      window.scrollTo(0, 0);
      // the app's UI starts now, under the boot (its entrance waits ~0.7 s, so none of it shows
      // yet): its re-render must not land on the frames where Multi starts moving.
      // (it unmounts this component: from here on the sequence runs to PLAY regardless)
      handedOver = true;
      onComplete?.();
      // ...then STOP + the gate once the frames are steady again (two in a row under 24 ms)
      await new Promise((resolve) => {
        const t0 = performance.now();
        let last = t0;
        let calm = 0;
        let frames = 0;
        const step = (now) => {
          calm = now - last < 24 ? calm + 1 : 0;
          last = now;
          frames += 1;
          // (at least 4 frames: the app's render lands in the first ones)
          if ((frames >= 4 && calm >= 2) || now - t0 > 700) resolve();
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
      // the tape is rewound: STOP, and the sound gate (index.html). The pick is PLAY.
      const onPlay = () => {
        playHero();
        release();
      };
      if (window.__boot) {
        prefetchEngine(); // (the sound engine's chunk, while the gate waits for the pick)
        markGateOpen(); // (the distant scenes start to mount behind the gate: StoryCanvas)
        window.__boot.ready(onPlay);
      } else onPlay();
    });

    return () => {
      if (!handedOver) cancelled = true;
      clearInterval(timer);
      if (!handedOver) release();
    };
  }, [onComplete]);

  return null;
}

export default Preloader;
