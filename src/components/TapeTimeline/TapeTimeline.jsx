// THE TAPE COUNTER: the page's scrollbar IS the chapter navigation. The story is a tape (one vh
// of scroll = one second, lib/tapeClock), and this is its timeline.
//  - Desktop (fine pointer, >= 1024 px): a vertical track in the right grid margin, from the
//    safe area's top to its bottom, cut into the six chapters at their real lengths. The played
//    part fills, the playhead carries the VCR display (▶ 0:13:12 · ALBUMY) on the grid's right
//    line. Hover: the track widens, the chapters' names come up at their ticks, a time preview
//    follows the pointer. Drag: ◀◀ / ▶▶ SEARCH, the page follows 1:1 (tracking noise at high
//    speed). Click: the tape seeks there (lib/tapeSeek). Wheel over it scrolls the page as usual.
//  - Touch / narrow: native scrolling; a thin counter line in the bottom margin, tap = the
//    chapter index as a teletext page (TapeIndex).
//  - The hero's cue is the start of the tape: 0:00:00 ▶ PLAY on a short horizontal stretch
//    that winds round the corner into the vertical track on the first scroll.
//  - When the page loops back to the hero (EchoOverlay), the playhead rewinds: ◀◀ REW.
// Everything per frame is written straight to the DOM (refs): React renders on mount, language
// change and the index opening only. Mounted under the boot; it comes in at PLAY through the
// dither like the header.
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { seekToVh } from '../../lib/tapeSeek';
import { jumpTo, requestStorySnap } from '../../lib/scrollLock';
import { scrollToStoryVh, storyVhToScroll } from '../../story/useStoryScroll';
import { onHeroPlay } from '../../story/storyReady';
import { ditherAt, ditherIn } from '../../lib/ditherReveal';
import { TAPE_CHAPTERS, TAPE_END, chapterCode, chapterIndexAt, tapeOf, timecode } from '../../lib/tapeClock';
import { createTapeNoise } from '../../lib/tapeNoise';
import { inkBox, inkLeftEm, inkRightEm, TITLE_FONT, UI_FONT } from '../../lib/inkMetrics';
import { useLanguage } from '../../i18n/LanguageContext';
import TapeIndex from './TapeIndex';
import './TapeTimeline.css';

const DESK_MQ = '(min-width: 1024px) and (hover: hover) and (pointer: fine)';
const CUE_VH = 6; // the hero's rest zone: over it the cue winds into the track
const WIND_MIN_VH = 60; // a jump of the tape this long (in one update) is wound, not cut
const SNAP_PX = 8; // released this close to a tick: settle on the chapter
const KEY_STEP = 10; // arrows: ten seconds of tape
const LABEL_TRACKING = 0.14;
const NEAR_PX = 24; // a name at a tick this close to the playhead's display / the preview makes way // the labels' letter-spacing (em), see the CSS

const clamp01 = (v) => Math.min(Math.max(v, 0), 1);
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// where a chapter's segment ends (the next one's stop, the tape's end for the last)
const segEnd = (i) => (i < TAPE_CHAPTERS.length - 1 ? TAPE_CHAPTERS[i + 1].vh : TAPE_END);

// the baseline of an element's first line, in px from its top (a zero-size inline probe)
function baselineOffset(el) {
  const p = document.createElement('span');
  p.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline;';
  el.appendChild(p);
  const off = p.getBoundingClientRect().top - el.getBoundingClientRect().top;
  el.removeChild(p);
  return off;
}

function Segments({ kind }) {
  return TAPE_CHAPTERS.map((c, i) => {
    const a = c.vh / TAPE_END;
    const b = segEnd(i) / TAPE_END;
    const last = i === TAPE_CHAPTERS.length - 1;
    return (
      <span
        key={c.id}
        className={`tt-seg tt-seg--${kind}`}
        style={{ top: `${a * 100}%`, height: last ? `${(b - a) * 100}%` : `calc(${(b - a) * 100}% - 2px)` }}
      >
        <span className="tt-seg-core" />
        <span className="tt-seg-fill" />
      </span>
    );
  });
}

function TapeTimeline() {
  const { t } = useLanguage();
  const tRef = useRef(t);
  tRef.current = t;
  const names = t.rail.chapters.map((c) => c.label);
  const [indexOpen, setIndexOpen] = useState(false);
  const indexOpenRef = useRef(false);
  indexOpenRef.current = indexOpen;

  const r = {
    noise: useRef(null),
    desk: useRef(null),
    track: useRef(null),
    rail: useRef(null),
    clip: useRef(null),
    played: useRef(null),
    head: useRef(null),
    label: useRef(null),
    mode: useRef(null),
    count: useRef(null),
    name: useRef(null),
    preview: useRef(null),
    previewCount: useRef(null),
    hoverLine: useRef(null),
    nav: useRef(null),
    cue: useRef(null),
    cueText: useRef(null),
    cueCount: useRef(null),
    cueTape: useRef(null),
    mob: useRef(null),
    mobBar: useRef(null),
    mobCue: useRef(null),
    mobCueText: useRef(null),
    mobPlayed: useRef(null),
    mobHead: useRef(null),
    mobCount: useRef(null),
    mobName: useRef(null),
    live: useRef(null)
  };
  // the engine's API for the handlers React renders (set up in the effect below)
  const api = useRef(null);

  // at PLAY: the cue and the track come in through the dither, after the header
  useEffect(
    () =>
      onHeroPlay(() => {
        ditherIn(r.track.current, { delay: 1.0, duration: 0.45 });
        ditherIn(r.cue.current, { delay: 1.1, duration: 0.5 });
        ditherIn(r.mobBar.current, { delay: 1.0, duration: 0.45 });
        ditherIn(r.mobCue.current, { delay: 1.1, duration: 0.5 });
      }),
    // (refs are stable)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  // ---------------------------------------------------------------------------------------
  // THE ENGINE: scroll -> tape -> DOM. No React state on scroll.
  // ---------------------------------------------------------------------------------------
  useLayoutEffect(() => {
    const el = Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.current]));
    const mq = window.matchMedia(DESK_MQ);
    const noise = createTapeNoise(el.noise);
    const s = {
      desk: mq.matches,
      top: 0, // the track's top (viewport px) and height
      h: 1,
      mobW: 1, // the mobile line's width
      t: 0, // the tape position the page is at
      shown: 0, // the one on display (winds after a jump)
      wind: null,
      capH: 0,
      drag: null, // { id, y0, moved, dir, speed, lastY, lastTs, target }
      hoverY: null,
      chapter: -1,
      sec: -1,
      mode: '',
      cue: -1,
      announced: -1,
      announceTimer: 0,
      ariaTs: 0,
      labelDy: 0, // label: baseline offset - half the counter's cap height
      tickDy: 0,
      tickY: [],
      nameMargins: [],
      raf: 0,
      noiseOn: false,
      keyT: null,
      keyTs: 0
    };

    // ---- measuring (mount, resize, fonts, language) ----
    const measure = () => {
      s.desk = mq.matches;
      if (s.desk) {
        const tr = el.track.getBoundingClientRect();
        s.top = tr.top;
        s.h = Math.max(tr.height, 1);
        // the playhead's display: the counter's ink centred on the playhead
        const cs = getComputedStyle(el.count);
        const fs = parseFloat(cs.fontSize) || 16;
        const capH = inkBox('0', TITLE_FONT).asc * fs;
        s.capH = capH;
        // (measured with text in: an empty line has no baseline to find)
        if (!el.count.textContent) el.count.textContent = timecode(s.shown);
        if (!el.previewCount.textContent) el.previewCount.textContent = timecode(0);
        el.label.style.transform = 'none';
        s.labelDy = baselineOffset(el.label) - capH / 2;
        el.preview.style.transform = 'none';
        s.previewDy = baselineOffset(el.preview) - capH / 2;
        // the chapters' names at their ticks: Inter caps centred on the tick
        const btns = el.nav.querySelectorAll('.tt-tick');
        s.tickY = TAPE_CHAPTERS.map((c) => s.top + (c.vh / TAPE_END) * s.h);
        btns.forEach((b, i) => {
          b.style.top = `${s.tickY[i]}px`;
        });
        if (btns[0]) {
          const txt = btns[0].querySelector('.tt-tick-text');
          const lfs = parseFloat(getComputedStyle(txt).fontSize) || 12;
          txt.style.translate = '0 0';
          const bTop = btns[0].getBoundingClientRect().top;
          const tTop = txt.getBoundingClientRect().top;
          const off = tTop - bTop + baselineOffset(txt);
          const cap = inkBox('H', UI_FONT).asc * lfs;
          // the button is centred on the tick (translate -50%): its text's caps too
          const half = btns[0].getBoundingClientRect().height / 2;
          s.tickDy = half + cap / 2 - off;
          // each name's ink ends on the grid's right line (bearing + trailing tracking)
          // (the first hangs below its tick, the safe area's top line: never above the grid)
          btns.forEach((b, i) => {
            const tt = b.querySelector('.tt-tick-text');
            tt.style.translate = `0 ${s.tickDy + (i === 0 ? cap / 2 : 0)}px`;
            const last = tt.lastChild.textContent.toUpperCase();
            tt.style.marginRight = `${-(LABEL_TRACKING + inkRightEm(last, UI_FONT)) * lfs}px`;
          });
        }
        // the playhead's name: one margin per chapter (it changes with the chapter)
        const nfs = parseFloat(getComputedStyle(el.name).fontSize) || 12;
        s.nameMargins = tRef.current.rail.chapters.map(
          (c) => -(LABEL_TRACKING + inkRightEm(c.label.toUpperCase(), UI_FONT)) * nfs
        );
        // the cue: its lines' ink on the column line
        el.cueText.querySelectorAll('[data-ink]').forEach((n) => {
          const font = n.dataset.ink === 'title' ? TITLE_FONT : UI_FONT;
          n.style.marginLeft = `${inkLeftEm((n.dataset.inkText || n.textContent).toUpperCase(), font)}em`;
        });
      } else {
        const lr = el.mobBar.querySelector('.tt-mob-line').getBoundingClientRect();
        s.mobW = Math.max(lr.width, 1);
        const nfs = parseFloat(getComputedStyle(el.mobName).fontSize) || 12;
        s.nameMargins = tRef.current.rail.chapters.map(
          (c) => -(LABEL_TRACKING + inkRightEm(c.label.toUpperCase(), UI_FONT)) * nfs
        );
        s.playMargin = -(LABEL_TRACKING + inkRightEm('PLAY', UI_FONT)) * nfs;
        const cfs = parseFloat(getComputedStyle(el.mobCount).fontSize) || 12;
        el.mobCount.style.marginLeft = `${inkLeftEm('0', TITLE_FONT) * cfs}px`;
        el.mobCueText.style.marginLeft = `${inkLeftEm(el.mobCueText.textContent.toUpperCase(), UI_FONT)}em`;
      }
      s.sec = -1;
      s.chapter = -1;
      s.cue = -1;
      s.mode = '';
      setMode(s.drag?.moved ? (s.drag.dir > 0 ? '▶▶ SEARCH' : '◀◀ SEARCH') : s.wind ? '◀◀ REW' : '▶');
      render();
    };

    // ---- the display ----
    const setMode = (m) => {
      if (s.mode === m) return;
      s.mode = m;
      el.mode.textContent = m;
      el.desk.dataset.mode = m === '▶' ? 'play' : 'wind';
    };

    const render = () => {
      const shown = s.shown;
      const f = clamp01(shown / TAPE_END);
      const sec = Math.round(shown);
      const ch = chapterIndexAt(shown);
      const chapters = tRef.current.rail.chapters;
      const cueP = clamp01(shown / CUE_VH);

      if (sec !== s.sec) {
        s.sec = sec;
        const tc = timecode(shown);
        if (s.desk) {
          el.count.textContent = tc;
          el.cueCount.textContent = tc;
        } else el.mobCount.textContent = tc;
      }

      if (ch !== s.chapter) {
        const first = s.chapter < 0;
        s.chapter = ch;
        el.name.textContent = `· ${chapters[ch].label}`;
        el.name.style.marginRight = `${s.nameMargins[ch] ?? 0}px`;
        el.nav.querySelectorAll('.tt-tick-btn').forEach((b, i) => {
          if (i === ch) b.setAttribute('aria-current', 'step');
          else b.removeAttribute('aria-current');
        });
        if (first) s.announced = ch;
        else scheduleAnnounce();
        s.ariaTs = 0;
        s.mobNameSet = null;
      }

      if (s.desk) {
        const y = f * s.h;
        // the played part: a clip sliding down, its content held still (compositor only)
        el.clip.style.transform = `translate3d(0, ${y - s.h}px, 0)`;
        el.played.style.transform = `translate3d(0, ${s.h - y}px, 0)`;
        el.head.style.transform = `translate3d(0, ${y}px, 0)`;
        // (the display stays inside the safe area at the tape's ends)
        const ly = Math.min(Math.max(y, s.capH / 2), s.h - s.capH / 2);
        el.label.style.transform = `translate3d(0, ${s.top + ly - s.labelDy}px, 0)`;
        // the cue winds round the corner into the track
        const step = Math.round(cueP * 48) / 48;
        if (step !== s.cue) {
          s.cue = step;
          el.rail.style.transform = step >= 1 ? '' : `scaleY(${step})`;
          el.cueTape.style.transform = step >= 1 ? 'scaleX(0)' : `scaleX(${1 - step})`;
          ditherAt(el.cueText, 1 - step * 1.8);
          ditherAt(el.head, (step - 0.85) / 0.15);
          ditherAt(el.label, (step - 0.85) / 0.15);
          el.cue.classList.toggle('is-wound', step >= 0.5);
          el.desk.classList.toggle('is-cue', step < 1);
        }
        nearTicks(s.top + y);
      } else {
        el.mobPlayed.style.transform = `scaleX(${f})`;
        el.mobHead.style.transform = `translate3d(${f * s.mobW}px, 0, 0)`;
        const play = shown < CUE_VH;
        const nm = play ? '▶ PLAY' : chapters[ch].label;
        if (s.mobNameSet !== nm) {
          s.mobNameSet = nm;
          el.mobName.textContent = nm;
          el.mobName.style.marginRight = `${play ? s.playMargin ?? 0 : s.nameMargins[ch] ?? 0}px`;
          el.mobBar.setAttribute('aria-label', `${tRef.current.rail.indexOpen}: ${chapters[ch].label}`);
        }
        const step = Math.round(cueP * 16) / 16;
        if (step !== s.cue) {
          s.cue = step;
          ditherAt(el.mobCueText, 1 - step);
        }
      }

      // the slider's value for assistive tech: at most a few times a second
      const now = performance.now();
      clearTimeout(s.ariaTimer);
      if (now - s.ariaTs > 300) writeAria();
      else s.ariaTimer = setTimeout(writeAria, 320); // (and once more where it stops)
    };
    const writeAria = () => {
      s.ariaTs = performance.now();
      const ch = chapterIndexAt(s.shown);
      el.track.setAttribute('aria-valuenow', String(Math.round(s.shown)));
      el.track.setAttribute('aria-valuetext', `${timecode(s.shown)}, ${tRef.current.rail.chapters[ch].label}`);
    };

    // the chapters announced (politely, settled: never every second, not while winding past)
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

    // ---- the loop: winding (REW / FF) when the tape jumps ----
    const loop = (now) => {
      s.raf = 0;
      let again = false;
      if (s.wind) {
        const k = clamp01((now - s.wind.t0) / (s.wind.dur * 1000));
        s.shown = s.wind.from + (s.t - s.wind.from) * easeInOut(k);
        if (k >= 1) {
          s.wind = null;
          s.shown = s.t;
          if (!s.drag?.moved) setMode('▶');
        } else again = true;
        render();
      }
      if (s.drag?.moved) {
        // the speed of the search: tracking noise tears in past a point
        if (now - s.drag.lastTs > 60) s.drag.speed *= 0.82;
        const cov = reducedMotion() ? 0 : clamp01((s.drag.speed - 300) / 2600) * 0.62;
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
    const offNoise = () => {
      s.noiseOn = false;
      noise.clear();
      el.noise.classList.remove('is-on');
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
        // the loop: from the end back to the hero
        if (from > TAPE_END * 0.8 && t < TAPE_END * 0.1) announceNow(tRef.current.rail.backToStart);
        s.wind = { from, t0: performance.now(), dur: Math.min(0.45 + Math.abs(t - from) / 5000, 0.85) };
        setMode(t < from ? '◀◀ REW' : '▶▶ FF');
        kick();
        return;
      } else if (!s.wind) {
        s.shown = t;
      }
      if (!s.wind) render();
    };

    // ---- hover: the time preview, the names near it make way ----
    // (a name at a tick gives way to the playhead's display and to the preview; the display
    // dims under the preview. Classes are touched only when they change.)
    const near = [];
    let labelNear = false;
    const nearTicks = (headY) => {
      const btns = el.nav.children;
      for (let i = 0; i < btns.length; i++) {
        const y = s.tickY[i];
        const n = Math.abs(y - headY) < NEAR_PX || (s.hoverY !== null && Math.abs(y - s.hoverY) < NEAR_PX);
        if (near[i] !== n) {
          near[i] = n;
          btns[i].classList.toggle('is-near', n);
        }
      }
      const ln = s.hoverY !== null && !s.drag?.moved && Math.abs(s.hoverY - headY) < NEAR_PX;
      if (ln !== labelNear) {
        labelNear = ln;
        el.label.classList.toggle('is-near', ln);
      }
    };
    const tapeAtY = (clientY) => clamp01((clientY - s.top) / s.h) * TAPE_END;
    const onHover = (e) => {
      if (!s.desk) return;
      const y = Math.min(Math.max(e.clientY, s.top), s.top + s.h);
      s.hoverY = y;
      const tt = tapeAtY(y);
      el.previewCount.textContent = timecode(tt);
      const py = Math.min(Math.max(y, s.top + s.capH / 2), s.top + s.h - s.capH / 2);
      el.preview.style.transform = `translate3d(0, ${py - s.previewDy}px, 0)`;
      el.hoverLine.style.transform = `translate3d(0, ${y - s.top}px, 0)`;
      nearTicks(s.top + clamp01(s.shown / TAPE_END) * s.h);
    };
    const onLeave = () => {
      s.hoverY = null;
      nearTicks(s.top + clamp01(s.shown / TAPE_END) * s.h);
    };

    // ---- drag / click on the track ----
    // (a tick within SNAP_PX of a release point takes it: the chapter's own stop)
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
      s.drag = { id: e.pointerId, y0: e.clientY, moved: false, dir: 1, speed: 0, lastY: e.clientY, lastTs: e.timeStamp, target: s.t };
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
        s.wind = null;
      }
      const tt = Math.min(tapeAtY(e.clientY), TAPE_END - 1);
      const dt = Math.max(e.timeStamp - d.lastTs, 1);
      const dy = tt - d.target;
      if (Math.abs(dy) > 0.01) d.dir = dy > 0 ? 1 : -1;
      d.speed = d.speed * 0.6 + (Math.abs(dy) / dt) * 1000 * 0.4; // tape-seconds per second
      d.lastTs = e.timeStamp;
      d.target = tt;
      setMode(d.dir > 0 ? '▶▶ SEARCH' : '◀◀ SEARCH');
      if (!applyRaf) applyRaf = requestAnimationFrame(applyDrag);
      kick();
    };
    const endDrag = (e, cancelled) => {
      const d = s.drag;
      if (!d || d.id !== e.pointerId) return;
      s.drag = null;
      el.desk.classList.remove('is-drag');
      window.__noSnap = false;
      setMode('▶');
      if (cancelled) return;
      const { vh, i } = snapTick(e.clientY, d.moved ? d.target : tapeAtY(e.clientY));
      if (!d.moved) {
        // a click: the tape seeks there
        seekToVh(vh, { label: seekLabel(i) });
      } else if (vh !== d.target) {
        // released next to a tick: settle on it softly
        seekToVh(vh, { label: seekLabel(i), glide: 0.6 });
      } else {
        // let go mid-transition: the story finishes the move as after the wheel (its own snap,
        // not a new one), whether the hand stopped before letting go or not
        requestStorySnap();
      }
    };
    const onUp = (e) => endDrag(e, false);
    const onCancel = (e) => endDrag(e, true);

    // ---- keyboard on the slider ----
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
        case 'PageDown': {
          // the next chapter
          to = stops[Math.min(chapterIndexAt(base) + 1, stops.length - 1)];
          glide = 1.4;
          break;
        }
        case 'PageUp': {
          // back to this chapter's start, or (already there) the one before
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
      e.stopPropagation(); // (not a page key: the loop's wrap-up at the top must not see it)
      to = Math.min(Math.max(to, 0), TAPE_END - 1);
      s.keyT = to;
      s.keyTs = now;
      const i = chapterIndexAt(to);
      seekToVh(to, { label: seekLabel(i), glide });
    };

    // ---- wiring ----
    const tr = el.track;
    tr.addEventListener('pointerdown', onDown);
    tr.addEventListener('pointermove', onMove);
    tr.addEventListener('pointerover', onHover);
    tr.addEventListener('pointerup', onUp);
    tr.addEventListener('pointercancel', onCancel);
    tr.addEventListener('lostpointercapture', onCancel);
    tr.addEventListener('pointerleave', onLeave);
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
      tr.removeEventListener('pointerleave', onLeave);
      tr.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      mq.removeEventListener('change', measure);
      ro.disconnect();
    };
    // (refs are stable; the language is read through tRef and re-measured below)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // a new language: new names to measure and show
  useEffect(() => {
    api.current?.measure();
  }, [t]);

  const pickChapter = useCallback((i) => {
    setIndexOpen(false);
    // (after the index has let go of the page)
    requestAnimationFrame(() => api.current?.seekChapter(i));
  }, []);
  const closeIndex = useCallback(() => setIndexOpen(false), []);

  return (
    <div className="tape-timeline">
      <canvas ref={r.noise} className="tt-noise" aria-hidden="true" />

      {/* ---------------- desktop ---------------- */}
      <div ref={r.desk} className="tt-desk is-cue" data-mode="play">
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
          <div ref={r.rail} className="tt-rail">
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

        <div ref={r.label} className="tt-label tt-osd" aria-hidden="true">
          <span ref={r.mode} className="tt-mode" />
          <span ref={r.count} className="tt-count" />
          <span ref={r.name} className="tt-name" />
        </div>

        <div ref={r.preview} className="tt-preview tt-osd" aria-hidden="true">
          <span ref={r.previewCount} className="tt-count" />
        </div>

        <nav className="tt-chapters" aria-label={t.rail.navAria}>
          <ol ref={r.nav}>
            {TAPE_CHAPTERS.map((c, i) => (
              <li key={c.id} className="tt-tick">
                <button type="button" className="tt-tick-btn" onClick={() => api.current?.seekChapter(i)}>
                  <span className="tt-tick-text">
                    <span className="tt-tick-code">{chapterCode(i)}</span> <span>{names[i]}</span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </nav>

        {/* the hero's cue: the start of the tape */}
        <div ref={r.cue} className="tt-cue dither-pre">
          <button type="button" className="tt-cue-btn" onClick={() => api.current?.seekChapter(1)} aria-label={t.hero.scrollCue}>
            <span ref={r.cueText} className="tt-cue-text">
              <span className="tt-cue-hint" data-ink="ui">
                {t.hero.scrollCue}
              </span>
              <span className="tt-cue-read" data-ink="title" data-ink-text="0">
                <span ref={r.cueCount} /> ▶ PLAY
              </span>
            </span>
          </button>
          <span ref={r.cueTape} className="tt-cue-tape" aria-hidden="true" />
        </div>
      </div>

      {/* ---------------- touch / narrow ---------------- */}
      <div ref={r.mob} className="tt-mob">
        <div ref={r.mobCue} className="tt-mob-cue dither-pre" aria-hidden="true">
          <span ref={r.mobCueText}>{t.hero.scrollCue}</span>
        </div>
        <button
          ref={r.mobBar}
          type="button"
          className="tt-mob-bar dither-pre"
          aria-haspopup="dialog"
          aria-expanded={indexOpen}
          onClick={() => setIndexOpen(true)}
        >
          <span className="tt-mob-row" aria-hidden="true">
            <span ref={r.mobCount} className="tt-mob-count" />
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
    </div>
  );
}

// (App re-renders when the menu opens: the timeline has nothing to redo)
export default React.memo(TapeTimeline);
