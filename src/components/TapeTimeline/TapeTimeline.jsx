// THE STORY TIMELINE: a quiet, editorial scrollbar and chapter navigation in the site's
// monochrome exclusion language (matching Header.css), plus the hero's bottom scroll cue.
//  - Desktop (fine pointer, >= 1024 px): a hairline segmented track in the right grid margin
//    from --safe-top to --safe-bottom, cut into the six chapters at their real lengths.
//    At rest: completely quiet (no floating text, no glowing HUD).
//    Hover / focus: the track subtly widens and the six chapter labels appear along the right
//    grid line; click jumps via seekToVh.
//    Drag / rewind: a minimal chapter readout follows the playhead while scrubbing, then fades
//    away on release.
//  - Hero scroll cue: quiet monochrome cue anchored in the bottom-left grid margin (clear of
//    Multi's silhouette in the center and the giant YOUNG / MULTI lockup) that fades out smoothly
//    on the first scroll. Clicking glides cinematically through the hero dissolve into Chapter 02.
//  - Touch / narrow: monochrome bottom progress bar; tap opens the full-screen TapeIndex.
// Everything per frame writes straight to the DOM via refs (zero React re-renders on scroll).
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { seekToVh } from '../../lib/tapeSeek';
import { glideTo, jumpTo, requestStorySnap } from '../../lib/scrollLock';
import { scrollToStoryVh, storyVhToScroll } from '../../story/useStoryScroll';
import { onHeroPlay } from '../../story/storyReady';
import { ditherIn } from '../../lib/ditherReveal';
import { TAPE_CHAPTERS, TAPE_END, chapterCode, chapterIndexAt, tapeOf, timecode } from '../../lib/tapeClock';
import { createTapeNoise } from '../../lib/tapeNoise';
import { useLanguage } from '../../i18n/LanguageContext';
import TapeIndex from './TapeIndex';
import './TapeTimeline.css';

const DESK_MQ = '(min-width: 1024px) and (hover: hover) and (pointer: fine)';
const CUE_VH = 10; // over the first 10 vh of scroll, the hero bottom bar fades cleanly away
const WIND_MIN_VH = 60; // a jump of the tape this long (in one update) winds smoothly
const SNAP_PX = 8; // released this close to a chapter tick: settle on that chapter
const KEY_STEP = 10; // arrow keys: ±10 vh
const NEAR_PX = 28; // chapter labels within this distance of the drag readout yield cleanly
const TOTAL_STR = String(TAPE_CHAPTERS.length).padStart(2, '0');

const clamp01 = (v) => Math.min(Math.max(v, 0), 1);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const segEnd = (i) => (i < TAPE_CHAPTERS.length - 1 ? TAPE_CHAPTERS[i + 1].vh : TAPE_END);
const pad2 = (n) => String(n).padStart(2, '0');

function Segments({ kind }) {
  return TAPE_CHAPTERS.map((c, i) => {
    const a = c.vh / TAPE_END;
    const b = segEnd(i) / TAPE_END;
    const last = i === TAPE_CHAPTERS.length - 1;
    return (
      <span
        key={c.id}
        className={`tt-seg tt-seg--${kind}`}
        style={{ top: `${a * 100}%`, height: last ? `${(b - a) * 100}%` : `calc(${(b - a) * 100}% - 3px)` }}
      />
    );
  });
}

function TapeTimeline() {
  const { t } = useLanguage();
  const tRef = useRef(t);
  tRef.current = t;
  const names = t.rail.chapters.map((c) => c.label);
  const [indexOpen, setIndexOpen] = useState(false);

  const r = {
    noise: useRef(null),
    desk: useRef(null),
    track: useRef(null),
    clip: useRef(null),
    played: useRef(null),
    head: useRef(null),
    hoverLine: useRef(null),
    readout: useRef(null),
    readoutNum: useRef(null),
    readoutName: useRef(null),
    nav: useRef(null),
    heroBar: useRef(null),
    mob: useRef(null),
    mobBar: useRef(null),
    mobPlayed: useRef(null),
    mobHead: useRef(null),
    mobNum: useRef(null),
    mobName: useRef(null),
    live: useRef(null)
  };
  const api = useRef(null);

  // Reveal cleanly after the preloader PLAY hand-off (matching Header's Bayer dither)
  useEffect(
    () =>
      onHeroPlay(() => {
        ditherIn(r.track.current, { delay: 0.95, duration: 0.45 });
        ditherIn(r.heroBar.current, { delay: 1.05, duration: 0.5 });
        ditherIn(r.mobBar.current, { delay: 0.95, duration: 0.45 });
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  // ---------------------------------------------------------------------------------------
  // THE ENGINE: scroll -> timeline DOM. No React state updates on scroll.
  // ---------------------------------------------------------------------------------------
  useLayoutEffect(() => {
    const el = Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.current]));
    const mq = window.matchMedia(DESK_MQ);
    const noise = createTapeNoise(el.noise);
    const s = {
      desk: mq.matches,
      top: 0,
      h: 1,
      mobW: 1,
      t: 0,
      shown: 0,
      wind: null,
      drag: null,
      chapter: -1,
      cueVal: -1,
      announced: -1,
      announceTimer: 0,
      ariaTimer: 0,
      ariaTs: 0,
      tickY: [],
      raf: 0,
      noiseOn: false,
      keyT: null,
      keyTs: 0
    };

    const near = [];
    const nearTicks = (headY) => {
      const active = Boolean(s.drag?.moved || s.wind);
      const items = el.nav.children;
      for (let i = 0; i < items.length; i++) {
        const n = active && Math.abs(s.tickY[i] - headY) < NEAR_PX;
        if (near[i] !== n) {
          near[i] = n;
          items[i].classList.toggle('is-near', n);
        }
      }
    };

    const measure = () => {
      s.desk = mq.matches;
      if (s.desk) {
        const tr = el.track.getBoundingClientRect();
        s.top = tr.top;
        s.h = Math.max(tr.height, 1);
        const items = el.nav.querySelectorAll('.tt-tick');
        s.tickY = TAPE_CHAPTERS.map((c) => s.top + (c.vh / TAPE_END) * s.h);
        items.forEach((item, i) => {
          item.style.top = `${s.tickY[i]}px`;
        });
      } else {
        const lr = el.mobBar.querySelector('.tt-mob-line').getBoundingClientRect();
        s.mobW = Math.max(lr.width, 1);
      }
      s.chapter = -1;
      s.cueVal = -1;
      render();
    };

    const writeAria = () => {
      s.ariaTs = performance.now();
      const ch = chapterIndexAt(s.shown);
      el.track.setAttribute('aria-valuenow', String(Math.round(s.shown)));
      el.track.setAttribute('aria-valuetext', `${timecode(s.shown)}, ${tRef.current.rail.chapters[ch].label}`);
    };

    const scheduleAnnounce = () => {
      clearTimeout(s.announceTimer);
      s.announceTimer = setTimeout(() => {
        if (s.wind || s.drag?.moved) return scheduleAnnounce();
        if (s.chapter === s.announced) return;
        s.announced = s.chapter;
        const tt = tRef.current.rail;
        el.live.textContent = tt.announce(s.chapter + 1, TAPE_CHAPTERS.length, tt.chapters[s.chapter].label);
      }, 900);
    };

    const announceNow = (text) => {
      clearTimeout(s.announceTimer);
      el.live.textContent = text;
    };

    const render = () => {
      const shown = s.shown;
      const f = clamp01(shown / TAPE_END);
      const ch = chapterIndexAt(shown);
      const chapters = tRef.current.rail.chapters;
      const cueP = clamp01(shown / CUE_VH);

      if (ch !== s.chapter) {
        const first = s.chapter < 0;
        s.chapter = ch;
        const num = pad2(ch + 1);
        el.readoutNum.textContent = num;
        el.readoutName.textContent = chapters[ch].label;
        el.mobNum.textContent = `${num} / ${TOTAL_STR}`;
        el.mobName.textContent = chapters[ch].label;
        el.mobBar.setAttribute('aria-label', `${tRef.current.rail.indexOpen}: ${chapters[ch].label}`);
        el.nav.querySelectorAll('.tt-tick-btn').forEach((b, i) => {
          if (i === ch) b.setAttribute('aria-current', 'step');
          else b.removeAttribute('aria-current');
        });
        if (first) s.announced = ch;
        else scheduleAnnounce();
        s.ariaTs = 0;
      }

      // Hero editorial bottom bar: silky GPU fade + gentle downward drift on first scroll
      const cueRounded = Math.round(cueP * 100) / 100;
      if (cueRounded !== s.cueVal) {
        s.cueVal = cueRounded;
        const vis = 1 - easeOut(cueRounded);
        el.heroBar.style.opacity = String(vis);
        el.heroBar.style.transform = `translate3d(0, ${cueRounded * 10}px, 0)`;
        el.heroBar.classList.toggle('is-hidden', cueRounded > 0.25);
      }

      if (s.desk) {
        const y = f * s.h;
        el.clip.style.transform = `translate3d(0, ${y - s.h}px, 0)`;
        el.played.style.transform = `translate3d(0, ${s.h - y}px, 0)`;
        el.head.style.transform = `translate3d(0, ${y}px, 0)`;
        // Keep the drag/rewind readout comfortably inside the safe area
        const ry = Math.min(Math.max(y, 10), s.h - 10);
        el.readout.style.transform = `translate3d(0, ${s.top + ry}px, 0)`;
        nearTicks(s.top + y);
      } else {
        el.mobPlayed.style.transform = `scaleX(${f})`;
        el.mobHead.style.transform = `translate3d(${f * s.mobW}px, 0, 0)`;
      }

      const now = performance.now();
      clearTimeout(s.ariaTimer);
      if (now - s.ariaTs > 300) writeAria();
      else s.ariaTimer = setTimeout(writeAria, 320);
    };

    const offNoise = () => {
      s.noiseOn = false;
      noise.clear();
      el.noise.classList.remove('is-on');
    };

    const loop = (now) => {
      s.raf = 0;
      let again = false;
      if (s.wind) {
        const k = clamp01((now - s.wind.t0) / (s.wind.dur * 1000));
        s.shown = s.wind.from + (s.t - s.wind.from) * easeInOut(k);
        if (k >= 1) {
          s.wind = null;
          s.shown = s.t;
          el.desk.classList.remove('is-wind');
        } else again = true;
        render();
      }
      if (s.drag?.moved) {
        if (now - s.drag.lastTs > 60) s.drag.speed *= 0.82;
        // Subtle tracking grain only on very fast drags
        const cov = reducedMotion() ? 0 : clamp01((s.drag.speed - 900) / 3000) * 0.32;
        if (cov > 0.01) {
          if (!s.noiseOn) {
            s.noiseOn = true;
            el.noise.classList.add('is-on');
          }
          noise.draw(cov, now / 1000);
        } else if (s.noiseOn) offNoise();
        again = true;
      } else if (s.noiseOn) offNoise();
      if (again) s.raf = requestAnimationFrame(loop);
    };

    const kick = () => {
      if (!s.raf) s.raf = requestAnimationFrame(loop);
    };

    const onScroll = () => {
      const t = tapeOf(scrollToStoryVh(window.scrollY));
      const jump = t - s.t;
      s.t = t;
      if (s.drag?.moved) {
        s.shown = t;
      } else if (Math.abs(jump) > WIND_MIN_VH && !reducedMotion()) {
        const from = s.shown;
        if (from > TAPE_END * 0.8 && t < TAPE_END * 0.1) announceNow(tRef.current.rail.backToStart);
        s.wind = { from, t0: performance.now(), dur: Math.min(0.45 + Math.abs(t - from) / 5000, 0.85) };
        el.desk.classList.add('is-wind');
        kick();
        return;
      } else if (!s.wind) {
        s.shown = t;
      }
      if (!s.wind) render();
    };

    const tapeAtY = (clientY) => clamp01((clientY - s.top) / s.h) * TAPE_END;
    const onHover = (e) => {
      if (!s.desk) return;
      const y = Math.min(Math.max(e.clientY, s.top), s.top + s.h);
      el.hoverLine.style.transform = `translate3d(0, ${y - s.top}px, 0)`;
    };

    const snapTick = (clientY, tt) => {
      for (let i = 0; i < TAPE_CHAPTERS.length; i++) {
        if (Math.abs(s.tickY[i] - clientY) <= SNAP_PX) return { vh: TAPE_CHAPTERS[i].seek, i };
      }
      return { vh: tt, i: chapterIndexAt(tt) };
    };
    const seekLabel = (i) => `${chapterCode(i)} · ${tRef.current.rail.chapters[i].label}`;

    let applyRaf = 0;
    const applyDrag = () => {
      applyRaf = 0;
      if (s.drag?.moved) jumpTo(storyVhToScroll(s.drag.target));
    };
    const onDown = (e) => {
      if (e.button !== 0 || !s.desk) return;
      e.preventDefault();
      el.track.focus({ preventScroll: true });
      el.track.setPointerCapture(e.pointerId);
      s.drag = { id: e.pointerId, y0: e.clientY, moved: false, speed: 0, lastTs: e.timeStamp, target: s.t };
    };
    const onMove = (e) => {
      onHover(e);
      const d = s.drag;
      if (!d || d.id !== e.pointerId) return;
      if (!d.moved) {
        if (Math.abs(e.clientY - d.y0) < 3) return;
        d.moved = true;
        window.__noSnap = true;
        noise.shuffle();
        el.desk.classList.add('is-drag');
        el.desk.classList.remove('is-wind');
        s.wind = null;
      }
      const tt = Math.min(tapeAtY(e.clientY), TAPE_END - 1);
      const dt = Math.max(e.timeStamp - d.lastTs, 1);
      const dy = tt - d.target;
      d.speed = d.speed * 0.6 + (Math.abs(dy) / dt) * 1000 * 0.4;
      d.lastTs = e.timeStamp;
      d.target = tt;
      if (!applyRaf) applyRaf = requestAnimationFrame(applyDrag);
      kick();
    };
    const endDrag = (e, cancelled) => {
      const d = s.drag;
      if (!d || d.id !== e.pointerId) return;
      s.drag = null;
      el.desk.classList.remove('is-drag');
      window.__noSnap = false;
      nearTicks(s.top + clamp01(s.shown / TAPE_END) * s.h);
      if (cancelled) return;
      const { vh, i } = snapTick(e.clientY, d.moved ? d.target : tapeAtY(e.clientY));
      if (!d.moved) {
        seekToVh(vh, { label: seekLabel(i) });
      } else if (vh !== d.target) {
        seekToVh(vh, { label: seekLabel(i), glide: 0.6 });
      } else {
        requestStorySnap();
      }
    };
    const onUp = (e) => endDrag(e, false);
    const onCancel = (e) => endDrag(e, true);

    const onKey = (e) => {
      const now = performance.now();
      const base = s.keyT !== null && now - s.keyTs < 900 ? s.keyT : s.t;
      let to = null;
      let glide = 0.6;
      const stops = TAPE_CHAPTERS.map((c) => c.seek);
      switch (e.key) {
        case 'ArrowDown':
        case 'ArrowRight':
          to = base + KEY_STEP;
          break;
        case 'ArrowUp':
        case 'ArrowLeft':
          to = base - KEY_STEP;
          break;
        case 'PageDown':
          to = stops[Math.min(chapterIndexAt(base) + 1, stops.length - 1)];
          glide = 1.4;
          break;
        case 'PageUp': {
          const ci = chapterIndexAt(base);
          to = base > stops[ci] + 2 ? stops[ci] : stops[Math.max(ci - 1, 0)];
          glide = 1.4;
          break;
        }
        case 'Home':
          to = 0;
          glide = 1.4;
          break;
        case 'End':
          to = stops[stops.length - 1];
          glide = 1.4;
          break;
        default:
          return;
      }
      e.preventDefault();
      e.stopPropagation();
      to = Math.min(Math.max(to, 0), TAPE_END - 1);
      s.keyT = to;
      s.keyTs = now;
      const i = chapterIndexAt(to);
      seekToVh(to, { label: seekLabel(i), glide });
    };

    const tr = el.track;
    tr.addEventListener('pointerdown', onDown);
    tr.addEventListener('pointermove', onMove);
    tr.addEventListener('pointerover', onHover);
    tr.addEventListener('pointerup', onUp);
    tr.addEventListener('pointercancel', onCancel);
    tr.addEventListener('lostpointercapture', onCancel);
    tr.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, { passive: true });
    const onResize = () => {
      noise.resize();
      measure();
    };
    window.addEventListener('resize', onResize);
    mq.addEventListener('change', measure);
    const ro = new ResizeObserver(() => measure());
    ro.observe(el.track);
    let alive = true;
    document.fonts?.ready.then(() => alive && measure());
    s.t = s.shown = tapeOf(scrollToStoryVh(window.scrollY));
    measure();

    api.current = {
      measure,
      seekChapter: (i, opts) => seekToVh(TAPE_CHAPTERS[i].seek, { label: seekLabel(i), ...opts }),
      enterStory: () => {
        const target = storyVhToScroll(TAPE_CHAPTERS[1].seek);
        if (reducedMotion()) jumpTo(target);
        else glideTo(target, { duration: 2.6 });
      },
      shown: () => s.shown
    };

    return () => {
      alive = false;
      cancelAnimationFrame(s.raf);
      cancelAnimationFrame(applyRaf);
      clearTimeout(s.announceTimer);
      clearTimeout(s.ariaTimer);
      if (s.drag) window.__noSnap = false;
      tr.removeEventListener('pointerdown', onDown);
      tr.removeEventListener('pointermove', onMove);
      tr.removeEventListener('pointerover', onHover);
      tr.removeEventListener('pointerup', onUp);
      tr.removeEventListener('pointercancel', onCancel);
      tr.removeEventListener('lostpointercapture', onCancel);
      tr.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      mq.removeEventListener('change', measure);
      ro.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    api.current?.measure();
  }, [t]);

  const pickChapter = useCallback((i) => {
    setIndexOpen(false);
    requestAnimationFrame(() => api.current?.seekChapter(i));
  }, []);
  const closeIndex = useCallback(() => setIndexOpen(false), []);

  // Fragment (no outer z-index wrapper) so each fixed layer's mix-blend-mode: exclusion
  // blends directly against the WebGL canvas behind it — identical to Header.css.
  return (
    <>
      <canvas ref={r.noise} className="tt-noise" aria-hidden="true" />

      {/* ---------------- hero scroll cue (bottom-left grid margin, clear of Multi) ---------------- */}
      <div ref={r.heroBar} className="tt-hero-bar dither-pre">
        <button
          type="button"
          className="tt-hero-btn"
          onClick={() => api.current?.enterStory()}
          aria-label={t.hero.scrollCue}
        >
          <span className="tt-hero-line" aria-hidden="true">
            <span className="tt-hero-drop" />
          </span>
          <span className="tt-hero-cue-label">{t.hero.scrollCue}</span>
        </button>
      </div>

      {/* ---------------- desktop scrollbar rail ---------------- */}
      <div ref={r.desk} className="tt-desk">
        <div
          ref={r.track}
          className="tt-track dither-pre"
          role="slider"
          tabIndex={0}
          aria-label={t.rail.sliderAria}
          aria-orientation="vertical"
          aria-valuemin={0}
          aria-valuemax={Math.round(TAPE_END)}
        >
          <div className="tt-rail">
            <div className="tt-base">
              <Segments kind="base" />
            </div>
            <div ref={r.clip} className="tt-clip">
              <div ref={r.played} className="tt-played">
                <Segments kind="played" />
              </div>
            </div>
            {TAPE_CHAPTERS.map((c) => (
              <span key={c.id} className="tt-tickmark" style={{ top: `${(c.vh / TAPE_END) * 100}%` }} />
            ))}
          </div>
          <span ref={r.hoverLine} className="tt-hoverline" aria-hidden="true" />
          <span ref={r.head} className="tt-head" aria-hidden="true" />
        </div>

        {/* Shown ONLY while actively dragging or rewinding */}
        <div ref={r.readout} className="tt-readout" aria-hidden="true">
          <span ref={r.readoutNum} className="tt-readout-num" />
          <span className="tt-readout-sep">·</span>
          <span ref={r.readoutName} className="tt-readout-name" />
        </div>

        <nav className="tt-chapters" aria-label={t.rail.navAria}>
          <ol ref={r.nav}>
            {TAPE_CHAPTERS.map((c, i) => (
              <li key={c.id} className="tt-tick">
                <button type="button" className="tt-tick-btn" onClick={() => api.current?.seekChapter(i)}>
                  <span className="tt-tick-text">
                    <span className="tt-tick-code">{pad2(i + 1)}</span>
                    <span className="tt-tick-name">{names[i]}</span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </nav>
      </div>

      {/* ---------------- touch / narrow bottom bar ---------------- */}
      <div ref={r.mob} className="tt-mob">
        <button
          ref={r.mobBar}
          type="button"
          className="tt-mob-bar dither-pre"
          aria-haspopup="dialog"
          aria-expanded={indexOpen}
          onClick={() => setIndexOpen(true)}
        >
          <span className="tt-mob-row" aria-hidden="true">
            <span ref={r.mobNum} className="tt-mob-num" />
            <span className="tt-mob-line">
              <span className="tt-mob-base" />
              <span ref={r.mobPlayed} className="tt-mob-played" />
              {TAPE_CHAPTERS.map((c, i) =>
                i === 0 ? null : <span key={c.id} className="tt-mob-tick" style={{ left: `${(c.vh / TAPE_END) * 100}%` }} />
              )}
              <span ref={r.mobHead} className="tt-mob-head" />
            </span>
            <span ref={r.mobName} className="tt-mob-name" />
          </span>
        </button>
      </div>

      <div ref={r.live} className="tt-sr" aria-live="polite" aria-atomic="true" />

      {indexOpen && (
        <TapeIndex
          shown={api.current?.shown() ?? 0}
          onPick={pickChapter}
          onClose={closeIndex}
          returnFocus={r.mobBar}
        />
      )}
    </>
  );
}

export default React.memo(TapeTimeline);
