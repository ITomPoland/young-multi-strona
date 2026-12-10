import { useEffect, useRef } from 'react';
import { CHAPTER_RANGES } from '../story.config';

// =====================================================================
// ?perf: a small read-out of what the adaptive quality sees, to check a machine section by
// section: fps and frame time (the average and the worst frame of the last half second), the
// render resolution (x the CSS pixels), the glow level, the GPU and where in the story we are.
// =====================================================================

// "ANGLE (NVIDIA, NVIDIA GeForce RTX 2070 SUPER (0x...) Direct3D11 ...)" -> the model's name
const gpuLabel = (name) =>
  name
    .replace(/^ANGLE \(/, '')
    .split(/ \(0x| Direct3D| OpenGL| Metal|, D3D/)[0]
    .replace(/^[^,]+, /, '')
    .slice(0, 48);

function chapterAt(vh) {
  for (const [id, [a, b]] of Object.entries(CHAPTER_RANGES)) if (vh >= a && vh < b) return id;
  return '-';
}

// dev server only (?perf on a phone in the same Wi-Fi): once a second the read-out also goes to
// the dev server (vite.config.js: /__perf), which prints it in its log, so a phone's numbers can
// be read on the computer. Every frame is counted here (the stalls too: the adaptive quality's
// own numbers skip frames over 250 ms).
function usePerfBeacon(state) {
  useEffect(() => {
    if (!import.meta.env.DEV) return undefined;
    const send = (data) => {
      try {
        fetch('/__perf', { method: 'POST', body: JSON.stringify(data), keepalive: true }).catch(() => {});
      } catch {
        /* nothing to do */
      }
    };
    send({
      kind: 'hello',
      ua: navigator.userAgent,
      screen: `${window.innerWidth}x${window.innerHeight} @${window.devicePixelRatio}`,
      cell: window.__ditherCell
    });
    // long frames (Chrome's Long Animation Frames): what blocked the main thread, per second:
    // scripts (by function / file), style + layout, and the rendering update
    const loaf = { n: 0, script: 0, layout: 0, render: 0, by: new Map() };
    let po = null;
    try {
      po = new PerformanceObserver((list) => {
        for (const e of list.getEntries()) {
          loaf.n++;
          const end = e.startTime + e.duration;
          if (e.styleAndLayoutStart) loaf.layout += end - e.styleAndLayoutStart;
          if (e.renderStart) loaf.render += (e.styleAndLayoutStart || end) - e.renderStart;
          for (const sc of e.scripts || []) {
            loaf.script += sc.duration;
            const file = (sc.sourceURL || '').split('/').pop().split('?')[0];
            const key = `${sc.invokerType || ''}:${sc.invoker || ''} ${sc.sourceFunctionName || '?'}@${file}`.slice(0, 90);
            loaf.by.set(key, (loaf.by.get(key) || 0) + sc.duration);
          }
        }
      });
      po.observe({ type: 'long-animation-frame', buffered: false });
    } catch {
      po = null;
    }
    const onError = (e) => send({ kind: 'error', msg: String(e.message || e.reason || e) });
    let touching = false;
    const onTs = () => (touching = true);
    const onTe = (e) => (touching = (e.touches?.length ?? 0) > 0);
    window.addEventListener('touchstart', onTs, { passive: true });
    window.addEventListener('touchend', onTe, { passive: true });
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onError);
    let raf;
    let prev = performance.now();
    let t0 = prev;
    let n = 0;
    let worst = 0;
    let over50 = 0;
    let over100 = 0;
    let gpuSent = false;
    // the hero video: does its clock run, does the decoder keep up, does the texture follow
    // (a frozen Multi: the media pipeline stalled, or the WebGL upload stopped taking frames)
    const vid = { el: null, t: 0, dec: 0, drop: 0, tex: 0, waiting: 0, stalled: 0, seeked: 0 };
    const onWaiting = () => vid.waiting++;
    const onStalled = () => vid.stalled++;
    const onSeeked = () => vid.seeked++;
    const watchVideo = (el) => {
      if (vid.el === el) return;
      if (vid.el) {
        vid.el.removeEventListener('waiting', onWaiting);
        vid.el.removeEventListener('stalled', onStalled);
        vid.el.removeEventListener('seeked', onSeeked);
      }
      vid.el = el;
      if (!el) return;
      el.addEventListener('waiting', onWaiting);
      el.addEventListener('stalled', onStalled);
      el.addEventListener('seeked', onSeeked);
      const q = el.getVideoPlaybackQuality?.();
      vid.t = el.currentTime;
      vid.dec = q?.totalVideoFrames ?? 0;
      vid.drop = q?.droppedVideoFrames ?? 0;
      vid.tex = state.current.videoTexVer ?? 0;
    };
    const tick = (t) => {
      raf = requestAnimationFrame(tick);
      const ms = t - prev;
      prev = t;
      if (document.hidden) return;
      n++;
      worst = Math.max(worst, ms);
      if (ms > 50) over50++;
      if (ms > 100) over100++;
      if (t - t0 < 1000) return;
      const s = state.current;
      const p = s.perf;
      if (p && !gpuSent) {
        gpuSent = true;
        send({ kind: 'gpu', gpu: p.gpu });
      }
      send({
        kind: 'tick',
        fps: Math.round((n * 1000) / (t - t0)),
        worst: Math.round(worst),
        over50,
        over100,
        dpr: p ? +p.dpr.toFixed(2) : null,
        glow: p?.glow,
        ch: chapterAt(s.vh ?? 0),
        vh: Math.round(s.vh ?? 0)
      });
      // GPU ms per pass (quality/gpuTimer.js): what the frame rate alone cannot show on a fast machine
      const g = window.__ymGpu?.take?.();
      if (g) send({ kind: 'gpuf', ...g, ch: chapterAt(s.vh ?? 0), vh: Math.round(s.vh ?? 0) });
      watchVideo(s.video ?? null);
      if (vid.el) {
        const el = vid.el;
        const q = el.getVideoPlaybackQuality?.();
        const dec = q?.totalVideoFrames ?? 0;
        const drop = q?.droppedVideoFrames ?? 0;
        const tex = s.videoTexVer ?? 0;
        // only while Multi is on screen (the video is paused past the hero on purpose)
        if (s.heroStart && (s.tr ?? 1) < 0.48 && !s.tvOn) {
          send({
            kind: 'video',
            dt: +(el.currentTime - vid.t).toFixed(2),
            at: +el.currentTime.toFixed(2),
            dec: dec - vid.dec,
            drop: drop - vid.drop,
            tex: tex - vid.tex,
            rs: el.readyState,
            ns: el.networkState,
            paused: el.paused,
            seeking: el.seeking,
            waiting: vid.waiting,
            stalled: vid.stalled,
            seeked: vid.seeked,
            kicks: s.videoKicks ?? 0,
            buf: el.buffered.length ? +el.buffered.end(el.buffered.length - 1).toFixed(1) : 0,
            vh: Math.round(s.vh ?? 0)
          });
        }
        vid.t = el.currentTime;
        vid.dec = dec;
        vid.drop = drop;
        vid.tex = tex;
        vid.waiting = vid.stalled = vid.seeked = 0;
      }
      if (loaf.n) {
        const top = [...loaf.by.entries()].sort((x, y) => y[1] - x[1]).slice(0, 3).map(([k, v]) => `${Math.round(v)}ms ${k}`);
        send({ kind: 'loaf', n: loaf.n, script: Math.round(loaf.script), layout: Math.round(loaf.layout), render: Math.round(loaf.render), touch: touching, top });
        loaf.n = loaf.script = loaf.layout = loaf.render = 0;
        loaf.by.clear();
      }
      t0 = t;
      n = worst = over50 = over100 = 0;
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      po?.disconnect();
      watchVideo(null);
      window.removeEventListener('touchstart', onTs);
      window.removeEventListener('touchend', onTe);
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onError);
    };
  }, [state]);
}

export default function PerfHud({ state }) {
  const ref = useRef(null);
  usePerfBeacon(state);
  // ?perf&bench: the automatic A/B of the tower (bench.js)
  useEffect(() => {
    if (!import.meta.env.DEV || !new URLSearchParams(window.location.search).has('bench')) return;
    import('./bench').then((m) => m.runBench(state));
  }, [state]);
  useEffect(() => {
    let raf;
    let last = 0;
    const tick = (t) => {
      raf = requestAnimationFrame(tick);
      if (t - last < 250 || !ref.current) return;
      last = t;
      const s = state.current;
      const p = s.perf;
      if (!p) return;
      const vh = s.vh ?? 0;
      const dots = s.simCount ? `${Math.round(s.simCount / 1000)}k` : '-';
      ref.current.textContent =
        `${p.fps.toFixed(0).padStart(3)} fps  ${p.ms.toFixed(1)} ms  (worst ${p.worst.toFixed(0)})\n` +
        `res ${p.dpr.toFixed(2)}x  glow ${p.glow}  dots ${dots}\n` +
        `${chapterAt(vh)}  vh ${vh.toFixed(0)}\n` +
        `${p.integrated ? 'iGPU' : 'GPU'}: ${gpuLabel(p.gpu)}`;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [state]);
  return <pre ref={ref} className="perf-hud" aria-hidden="true" />;
}
