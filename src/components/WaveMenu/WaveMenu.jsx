// The menu: a dithered wave spills out of the hamburger over the whole page (big pixels, an
// ordered Bayer dither, a band of the hero's teal ahead of the black) and the menu is what
// it carries. Closing rolls it back into the icon. Picking a chapter moves the page while
// the wave still covers it, so the wave rolls back onto the place you asked for.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { lockScroll, unlockScroll, jumpTo, glideTo } from '../../lib/scrollLock';
import { setMenuModalOpen, requestCloseAlbum } from '../../lib/modalState';
import { soundCue } from '../../audio/sound';
import { anchorVh } from '../../story/story.config';
import { storyVhToScroll, scrollToStoryVh } from '../../story/useStoryScroll';
import { blobPath, drawDither, farthestCorner } from './waveShapes';
import MenuPoster from './MenuPoster';
import { waveState } from '../../lib/waveState';
import { preloadInk, TITLE_FONT } from '../../lib/inkMetrics';
import { markMenuWarm } from '../../story/storyReady';
import { useLanguage } from '../../i18n/LanguageContext';
import './WaveMenu.css';

const ANCHOR_ORDER = [
  { id: 'nowa-piosenka', anchor: 'nowa-piosenka' },
  { id: 'albumy', anchor: 'dyskografia' },
  { id: 'o-mnie', anchor: 'o-mnie' },
  { id: 'merch', anchor: 'merch' },
  { id: 'kontakt', anchor: 'kontakt' }
];

const BAND = 140; // px: width of the dithered edge
const OPEN_S = 1.2;
const CLOSE_S = 1.0;

const clamp01 = (v) => Math.min(1, Math.max(0, v));

// The wave rolls in from just beyond the screen corner nearest the hamburger (like a wave
// coming in to the shore), so its first frames are an arc of pixels sweeping in, never a dot
// popping up under the icon. It still passes right over the icon.
function getOrigin() {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const el = document.querySelector('.hamburger-menu-icon');
  let x = W - 40;
  let y = 40;
  if (el) {
    const r = el.getBoundingClientRect();
    x = r.left + r.width / 2;
    y = r.top + r.height / 2;
  }
  const cx = x > W / 2 ? W : 0;
  const cy = y > H / 2 ? H : 0;
  const dx = cx - x;
  const dy = cy - y;
  const len = Math.hypot(dx, dy) || 1;
  const off = BAND * 0.9;
  return { x: cx + (dx / len) * off, y: cy + (dy / len) * off };
}

// Fills inkMetrics' caches (the poster's pixel-scanned type) once, off screen, while the
// preloader is still up (right after fonts load) so it never stutters the hero or first open.
// The labels' big scans (at 1000px) are made in inkMetrics' worker first, so the off-screen
// poster then only fits the sizes (once: the first language; a switch measures live, as before)
function usePrewarm(setPrewarm, items) {
  useEffect(() => {
    let live = true;
    const ready = document.fonts?.ready ?? Promise.resolve();
    const scans = preloadInk([['H', TITLE_FONT], ...items.map((i) => [i.label.toUpperCase(), TITLE_FONT])]);
    Promise.all([ready, scans]).then(() => {
      if (live) setPrewarm(true);
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setPrewarm]);
}

// the chapter you are in (the last anchor at or above the scroll position)
function currentChapter() {
  const v = scrollToStoryVh(window.scrollY);
  let id = null;
  for (const it of ANCHOR_ORDER) if (anchorVh(it.anchor) <= v + 2) id = it.id;
  return id;
}

// one throwaway pass of the wave's per-pixel loop (the first open no longer pays for its JIT)
function warmDither() {
  const cols = 120;
  const rows = 80;
  const img = new ImageData(cols, rows);
  drawDither(img, cols, rows, 7, 0, 0, 400, 0, 0.1, BAND);
  blobPath(0, 0, 300, 0, 0.1, 0);
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function WaveMenu({ isOpen, onClose }) {
  const { lang, t, setLang } = useLanguage();
  const menuItems = t.menu.items;
  const [mounted, setMounted] = useState(false);
  const [view, setView] = useState(() => ({ vw: window.innerWidth, vh: window.innerHeight }));
  const [currentId, setCurrentId] = useState(null);
  const [prewarm, setPrewarm] = useState(false);
  usePrewarm(setPrewarm, menuItems);

  const rootRef = useRef(null);
  const panelRef = useRef(null);
  const canvasRef = useRef(null);
  const st = useRef({ P: 0, phase: 'closed', tween: null, reveals: [], img: null, cols: 0, rows: 0, cell: 7 });
  const targetRef = useRef(null);
  const lockedRef = useRef(false);

  // ---------------------------------------------------------------- drawing
  const measureReveals = useCallback(() => {
    const root = rootRef.current;
    if (!root) return;
    const o = getOrigin();
    st.current.reveals = [...root.querySelectorAll('[data-reveal]')].map((el) => {
      const r = el.getBoundingClientRect();
      return { el, d: Math.hypot(r.left + r.width / 2 - o.x, r.top + r.height / 2 - o.y) };
    });
  }, []);

  // one canvas pixel per dither cell, scaled up with image-rendering: pixelated
  const setupCanvas = useCallback(() => {
    const c = canvasRef.current;
    if (!c) return;
    const s = st.current;
    s.cell = window.innerWidth < 700 ? 5 : 7;
    s.cols = Math.ceil(window.innerWidth / s.cell);
    s.rows = Math.ceil(window.innerHeight / s.cell);
    c.width = s.cols;
    c.height = s.rows;
    s.img = c.getContext('2d').createImageData(s.cols, s.rows);
  }, []);

  const draw = useCallback(() => {
    const s = st.current;
    if (!s.img || !panelRef.current) return;
    const o = getOrigin();
    const far = farthestCorner(o.x, o.y, window.innerWidth, window.innerHeight);
    const t = performance.now() / 1000;
    // the edge wobbles most mid-way, and is calm when the wave has covered everything
    const amp = 0.13 * Math.pow(Math.sin(Math.PI * clamp01(s.P)), 0.7);
    const R = s.P * (far * 1.06 + BAND);
    drawDither(s.img, s.cols, s.rows, s.cell, o.x, o.y, R, t, amp, BAND);
    const vhPx = window.innerHeight || 1;
    Object.assign(waveState, { on: s.P > 0.001 && s.P < 0.999 ? 1 : 0, x: o.x / vhPx, y: o.y / vhPx, R: R / vhPx, amp, t, band: BAND / vhPx });
    canvasRef.current.getContext('2d').putImageData(s.img, 0, 0);
    // the words live on the solid black behind the dithered band
    const inner = Math.max(0, R - BAND * 0.75);
    panelRef.current.style.clipPath = `path('${blobPath(o.x, o.y, inner, t, amp, 0)}')`;
    if (s.phase === 'opening') {
      const front = inner * (1 - amp);
      for (const r of s.reveals) if (front > r.d + 24) r.el.classList.add('is-in');
    }
  }, []);

  // ---------------------------------------------------------------- open / close
  const finishOpen = useCallback(() => {
    const s = st.current;
    s.phase = 'open';
    waveState.on = 0;
    gsap.ticker.remove(draw);
    for (const r of s.reveals) r.el.classList.add('is-in');
    if (panelRef.current) panelRef.current.style.clipPath = 'none';
  }, [draw]);

  const runOpen = useCallback(() => {
    const s = st.current;
    s.tween?.kill();
    s.phase = 'opening';
    soundCue('menu', { open: true });
    measureReveals();
    setupCanvas();
    rootRef.current?.focus({ preventScroll: true });
    if (reducedMotion()) {
      s.P = 1;
      rootRef.current.classList.add('is-faded');
      finishOpen();
      return;
    }
    gsap.ticker.remove(draw);
    gsap.ticker.add(draw);
    s.tween = gsap.to(s, {
      P: 1,
      duration: OPEN_S * (1 - s.P),
      ease: s.P > 0 ? 'power2.out' : 'power3.inOut',
      onComplete: finishOpen
    });
  }, [measureReveals, setupCanvas, finishOpen, draw]);

  const releaseScroll = useCallback(() => {
    if (lockedRef.current) {
      lockedRef.current = false;
      unlockScroll();
    }
  }, []);

  const runClose = useCallback(() => {
    const s = st.current;
    s.tween?.kill();
    s.phase = 'closing';
    soundCue('menu', { open: false });
    const target = targetRef.current;
    targetRef.current = null;

    // the farthest words leave first, then the wave rolls back into the icon
    [...s.reveals]
      .sort((a, b) => b.d - a.d)
      .forEach((r, i) => {
        r.el.style.setProperty('--wm-out', `${Math.min(i * 0.025, 0.15)}s`);
        r.el.classList.remove('is-in');
      });

    const travel = () => {
      if (!target) {
        releaseScroll();
        return;
      }
      const y = storyVhToScroll(anchorVh(target.anchor));
      if (reducedMotion()) {
        jumpTo(y);
        releaseScroll();
        return;
      }
      // move while covered, then glide the last stretch as the wave rolls back
      jumpTo(Math.max(0, y - storyVhToScroll(14)));
      releaseScroll();
      requestAnimationFrame(() => glideTo(y));
    };

    const hadTarget = Boolean(target);

    const end = () => {
      s.phase = 'closed';
      waveState.on = 0;
      gsap.ticker.remove(draw);
      setMenuModalOpen(false);
      setMounted(false);
      requestAnimationFrame(() => {
        if (hadTarget) return;
        const albumClose = document.querySelector('.album-scene-close');
        if (albumClose) albumClose.focus({ preventScroll: true });
        else document.querySelector('.hamburger-menu-icon')?.focus({ preventScroll: true });
      });
    };

    if (reducedMotion()) {
      rootRef.current?.classList.remove('is-faded');
      travel();
      s.tween = gsap.delayedCall(0.25, end);
      return;
    }
    gsap.ticker.remove(draw);
    gsap.ticker.add(draw);
    s.tween = gsap
      .timeline({ onComplete: end })
      .add(travel, target ? 0.4 : 0.25)
      .to(s, { P: 0, duration: CLOSE_S * Math.max(0.35, s.P), ease: 'power3.inOut' }, target ? 0.45 : 0.28);
  }, [releaseScroll, draw]);

  // isOpen drives everything; a click mid-animation simply turns the move around
  useEffect(() => {
    if (isOpen) {
      if (!lockedRef.current) {
        lockedRef.current = true;
        lockScroll();
      }
      setMenuModalOpen(true);
      setView({ vw: window.innerWidth, vh: window.innerHeight });
      setCurrentId(currentChapter());
      setMounted(true);
    } else if (st.current.phase === 'opening' || st.current.phase === 'open') {
      runClose();
    }
  }, [isOpen, runClose]);

  useLayoutEffect(() => {
    if (mounted && isOpen && st.current.phase !== 'opening' && st.current.phase !== 'open') runOpen();
  }, [mounted, isOpen, runOpen]);

  // Esc closes; Tab stays trapped inside the menu dialog + close button; resize re-fits
  useEffect(() => {
    if (!mounted) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        onClose();
        return;
      }
      if (e.key === 'Tab' && rootRef.current) {
        const inner = [...rootRef.current.querySelectorAll('a[href], button:not(:disabled)')].filter(
          (el) => el.offsetParent !== null
        );
        const closeBtn = document.querySelector('.hamburger-menu-icon');
        const focusables = closeBtn ? [...inner, closeBtn] : inner;
        if (!focusables.length) return;
        e.preventDefault();
        const idx = focusables.indexOf(document.activeElement);
        const next = e.shiftKey
          ? idx <= 0 ? focusables.length - 1 : idx - 1
          : idx === -1 || idx >= focusables.length - 1 ? 0 : idx + 1;
        focusables[next].focus();
      }
    };
    const onResize = () => {
      setView({ vw: window.innerWidth, vh: window.innerHeight });
      setupCanvas();
      if (st.current.phase === 'open') draw();
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', onResize);
    };
  }, [mounted, onClose, setupCanvas, draw]);

  // after a re-layout the distances change
  useLayoutEffect(() => {
    if (mounted) measureReveals();
  }, [mounted, view, measureReveals]);

  useEffect(
    () => () => {
      st.current.tween?.kill();
      gsap.ticker.remove(draw);
      setMenuModalOpen(false);
      if (lockedRef.current) unlockScroll();
    },
    [draw]
  );

  // the words were (re)placed: new distances; once open they show at once
  const onLayout = useCallback(() => {
    measureReveals();
    if (st.current.phase === 'open') for (const r of st.current.reveals) r.el.classList.add('is-in');
  }, [measureReveals]);

  const pick = useCallback(
    (item) => {
      requestCloseAlbum();
      targetRef.current = item;
      onClose();
    },
    [onClose]
  );

  if (!mounted) {
    if (!prewarm) return null;
    // (kept for two painted frames: the big glyphs get rasterised and the dither's loop warms
    // up now, under the preloader, not on the first open)
    const endPrewarm = () => {
      warmDither();
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          setPrewarm(false);
          markMenuWarm();
        })
      );
    };
    return (
      <div className="wm wm--prewarm" aria-hidden="true">
        <nav className="wm-panel">
          <MenuPoster items={menuItems} currentId={null} onPick={() => {}} onLayout={endPrewarm} vw={view.vw} vh={view.vh} />
        </nav>
      </div>
    );
  }
  return (
    <div ref={rootRef} className="wm" role="dialog" aria-modal="true" aria-label={t.menu.dialogAria} tabIndex={-1}>
      <canvas className="wm-dither" ref={canvasRef} aria-hidden="true" />
      <nav className="wm-panel" ref={panelRef} aria-label={t.menu.navAria}>
        <MenuPoster
          items={menuItems}
          currentId={currentId}
          onPick={pick}
          onLayout={onLayout}
          vw={view.vw}
          vh={view.vh}
        />
        <div className="wm-footer" data-reveal="">
          <div className="wm-lang" role="group" aria-label={t.header.langSwitchAria}>
            <button
              type="button"
              className={`wm-lang-btn${lang === 'pl' ? ' is-active' : ''}`}
              aria-pressed={lang === 'pl'}
              onClick={() => setLang('pl')}
            >
              PL
            </button>
            <span className="wm-credit-sep" aria-hidden="true">/</span>
            <button
              type="button"
              className={`wm-lang-btn${lang === 'eng' ? ' is-active' : ''}`}
              aria-pressed={lang === 'eng'}
              onClick={() => setLang('eng')}
            >
              ENG
            </button>
          </div>
          <div className="wm-credits">
            <a href="https://yfl.pl" target="_blank" rel="noopener noreferrer" className="wm-credit-link">
              YFL.PL ↗︎
            </a>
            <span className="wm-credit-sep" aria-hidden="true">·</span>
            <a href="https://www.instagram.com/itom.dev/" target="_blank" rel="noopener noreferrer" className="wm-credit-link">
              SITE BY ITOM ↗︎
            </a>
          </div>
        </div>
      </nav>
    </div>
  );
}
