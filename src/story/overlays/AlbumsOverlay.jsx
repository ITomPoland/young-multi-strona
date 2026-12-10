import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useMotionValueEvent, useTransform } from 'framer-motion';
import { ALBUMS } from '../../data/albums';
import { FIRST_ALBUM_VH, ALBUM_STEP_VH, REVEAL, albumFocus } from '../story.config';
import { storyVhToScroll } from '../useStoryScroll';
import { requestOpen, requestClose } from '../sceneState';
import { glideTo, lockScroll, unlockScroll } from '../../lib/scrollLock';
import { soundCue } from '../../audio/sound';
import { subscribeCloseAlbum } from '../../lib/modalState';
import { inkLeftEm } from '../../lib/inkMetrics';
import AlbumScene from './AlbumScene';
import { cssColor } from '../world/albumColor';
import { useLanguage } from '../../i18n/LanguageContext';
import { isReducedMotion } from '../../lib/reducedMotion';

// S5 overlay: the whole discography as a numbered list (bottom left), the album the camera
// is on grown big, its cover the 3D billboard on the right. A row of another album glides
// the page to it; the album in focus (its row, its button, or anywhere on the frame) opens
// its scene: the 3D cover flies onto the view and becomes the backdrop (Tower +
// sceneState.js), the tracklist barrel comes in (AlbumScene).
// "TRAP AFTER DEATH" -> "Trap After Death" (the list's quiet rows; the album in focus is set
// in capitals by CSS)
const titleCase = (s) => s.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());

// how much row i is "the album in focus", scrubbed by the scroll: 1 on it, 0 one album away.
// smoothstep(1-d) of neighbours always adds up to 1, so as one row grows the next shrinks by
// exactly as much and the list never changes height (it is anchored at the bottom: any change
// would shove it up and down).
const growOf = (v, i) => {
  const f = Math.min(Math.max(albumFocus(v), 0), ALBUMS.length - 1);
  const t = Math.max(0, 1 - Math.abs(f - i));
  return t * t * (3 - 2 * t);
};

// The album in focus is set big like a split-flap departures board: as its row opens, each
// letter's flap ticks through a few others and lands on its own (one after another, scrubbed
// by the scroll); as the row closes they tick back to blank. The quiet title slides up out of
// the way. Nothing is ever half-transparent or scaled, so it stays sharp all the way.
const IS_TOUCH = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;

const FLAP_STEPS = 5; // flaps per letter: 4 others, then its own
const FLAP_STAGGER = 0.06;
const FLAP_GLYPHS = 'ABCDEFGHIJKLMNOPRSTUWYZ0123456789';
const flapGlyph = (i, j, k) => {
  const x = Math.sin(i * 91.7 + j * 47.3 + k * 13.1) * 43758.5453;
  return FLAP_GLYPHS[Math.floor((x - Math.floor(x)) * FLAP_GLYPHS.length)];
};

function setFlaps(cells, i, tRow) {
  const n = cells.length;
  const t = Math.min(Math.max((tRow - 0.25) / 0.75, 0), 1); // (after the quiet title has slid away)
  for (let j = 0; j < n; j++) {
    const cell = cells[j];
    const { el, ch } = cell;
    if (ch === ' ') continue;
    const lt = Math.min(Math.max(t * (1 + FLAP_STAGGER * (n - 1)) - FLAP_STAGGER * j, 0), 1);
    let glyph = ch;
    let fold = 1;
    if (lt <= 0) glyph = '';
    else if (lt < 1) {
      const pos = lt * FLAP_STEPS;
      const k = Math.floor(pos);
      glyph = k >= FLAP_STEPS - 1 ? ch : flapGlyph(i, j, k);
      fold = Math.max(0.12, Math.abs(Math.cos(Math.PI * (pos - k)))); // (the flap turning over)
    }
    if (cell.glyph !== glyph) {
      cell.glyph = glyph;
      el.textContent = glyph;
    }
    const tf = fold < 1 ? `scaleY(${fold.toFixed(3)})` : '';
    if (cell.tf !== tf) {
      cell.tf = tf;
      el.style.transform = tf;
    }
  }
}

const AlbumRow = React.memo(function AlbumRow({ album: a, i, storyVh, on, focused, onSelect, tAlbums, fontsReady }) {
  const t = useTransform(storyVh, (v) => growOf(v, i));
  const bigRef = useRef(null);
  const cells = useRef([]);
  const lastT = useRef(-1);
  const upperTitle = useMemo(() => a.title.toUpperCase(), [a.title]);
  const marginLeft = useMemo(() => (fontsReady ? `${inkLeftEm(upperTitle)}em` : undefined), [upperTitle, fontsReady]);

  useEffect(() => {
    cells.current = [...bigRef.current.querySelectorAll('[data-flap]')].map((el) => ({
      el,
      ch: el.dataset.flap,
      glyph: null,
      tf: null
    }));
    const v = t.get();
    lastT.current = v;
    setFlaps(cells.current, i, v);
  }, [i, t]);
  useMotionValueEvent(t, 'change', (v) => {
    if (v === lastT.current) return;
    lastT.current = v;
    setFlaps(cells.current, i, v);
  });

  // hover: the row's light comes in from the side the pointer came from (and leaves to the side
  // it went)
  const edge = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--hover-o', e.clientY < r.top + r.height / 2 ? 'top' : 'bottom');
  };

  return (
    <motion.li
      className={`story-albums-row${on ? ' is-on' : ''}${focused ? ' is-focus' : ''}`}
      style={{ '--t': t }}
    >
      <button
        type="button"
        className="story-albums-row-btn"
        onClick={(e) => onSelect(i, e)}
        onPointerEnter={edge}
        onPointerLeave={edge}
        aria-label={focused ? tAlbums.openAria(a.title) : tAlbums.goToAria(a.title)}
      >
        <span className="story-albums-idx">({String(i + 1).padStart(2, '0')})</span>
        <span className="story-albums-row-title">
          <span className="story-albums-row-smallbox">
            <span className="story-albums-row-small">{titleCase(a.title)}</span>
          </span>
          <span
            ref={bigRef}
            className="story-albums-row-big"
            aria-hidden="true"
            style={{ marginLeft }}
          >
            {[...upperTitle].map((ch, j) => (
              <span key={j} className="flap">
                <span className="flap-w">{ch === ' ' ? ' ' : ch}</span>
                <span className="flap-c" data-flap={ch} />
              </span>
            ))}
          </span>
        </span>
        <span className="story-albums-row-year">{a.upcoming ? tAlbums.soon : a.year}</span>
      </button>
    </motion.li>
  );
});

export default function AlbumsOverlay({ storyVh, state }) {
  const { t } = useLanguage();
  const [focus, setFocus] = useState(-1);
  const [near, setNear] = useState(0); // the album the camera is nearest (the lit row)
  // the album a row click sent the camera to: the detail line (note + Tracklist) names it at
  // once, not the albums the camera passes on the way (-1 = none, the camera's own album)
  const [pending, setPending] = useState(-1);
  const pendingRef = useRef(-1);
  const [open, setOpen] = useState(-1);
  const [fontsReady, setFontsReady] = useState(false);
  const openVh = useRef(0);
  const openSlack = useRef(12);
  const indexRef = useRef(null);

  useEffect(() => {
    let live = true;
    (document.fonts?.ready ?? Promise.resolve()).then(() => {
      if (live) setFontsReady(true);
    });
    return () => {
      live = false;
    };
  }, []);

  // Measure the real DOM free zone so the 3D Tower camera frames every album cover
  // dead-center in the available area (above the list in portrait, right of the list in landscape)
  useEffect(() => {
    const indexEl = indexRef.current;
    if (!indexEl) return undefined;
    const frame = indexEl.closest('.story-sticky');
    if (!frame) return undefined;

    const measure = () => {
      const f = frame.getBoundingClientRect();
      const W = Math.max(f.width, 1);
      const H = Math.max(f.height, 1);
      const stacked = W <= H;
      const headerEl = document.querySelector('.header-container');
      const headerBot = headerEl ? Math.max(0, headerEl.getBoundingClientRect().bottom - f.top) : H * 0.1;
      const bannerTop = H * 0.94;
      const idxR = indexEl.getBoundingClientRect();

      let x0;
      let x1;
      let y0;
      let y1;
      if (stacked) {
        x0 = 0.06;
        x1 = 0.94;
        const topPx = headerBot;
        const botPx = idxR.top - f.top;
        y0 = Math.min(Math.max((topPx + 10) / H, 0.08), 0.35);
        y1 = Math.min(Math.max((botPx - 10) / H, y0 + 0.18), 0.85);
      } else {
        const rightPx = idxR.right - f.left;
        x0 = Math.min(Math.max((rightPx + 18) / W, 0.38), 0.62);
        x1 = 0.96;
        y0 = Math.min(Math.max((headerBot + 10) / H, 0.08), 0.28);
        y1 = Math.min(Math.max((bannerTop - 10) / H, y0 + 0.35), 0.94);
      }
      state.current.albumsBox = { x0, x1, y0, y1, stacked };
    };

    let rafId = 0;
    const scheduleMeasure = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        measure();
      });
    };

    measure();
    // Observe frame + header only (NOT indexEl: scrubbing --t causes ±1px sub-pixel height
    // rounding on every scroll frame, which previously triggered forced synchronous reflows).
    const ro = new ResizeObserver(scheduleMeasure);
    ro.observe(frame);
    const headerEl = document.querySelector('.header-container');
    if (headerEl) ro.observe(headerEl);
    window.addEventListener('resize', scheduleMeasure);
    document.fonts?.ready.then(scheduleMeasure).catch(() => { });
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('resize', scheduleMeasure);
    };
  }, [state]);

  const openerRef = useRef(null);

  const close = useCallback(({ restoreFocus = true } = {}) => {
    soundCue('album', { open: false });
    if (!state.current.scene?.target) {
      setOpen(-1);
      return;
    }
    requestClose(state.current);
    unlockScroll();
    setOpen(-1);
    if (restoreFocus) {
      requestAnimationFrame(() => {
        const saved = openerRef.current;
        const fallback = indexRef.current?.querySelector('.story-albums-open');
        const targetEl = saved?.isConnected ? saved : fallback;
        targetEl?.focus({ preventScroll: true });
        openerRef.current = null;
      });
    } else {
      openerRef.current = null;
    }
  }, [state]);

  const handleSceneClose = useCallback(() => close({ restoreFocus: true }), [close]);
  const settlingUntil = useRef(0);
  const kineticRef = useRef({ lastV: 0, lastT: 0, skew: 0, raf: 0 });
  const listRef = useRef(null);

  // Menu/Header navigation explicitly closes any open album (even within openSlack)
  useEffect(() => subscribeCloseAlbum(() => close({ restoreFocus: false })), [close]);

  useEffect(() => () => cancelAnimationFrame(kineticRef.current.raf), []);

  useMotionValueEvent(storyVh, 'change', (v) => {
    // the page moved anyway while a scene was open (menu jump, focus): let it go
    // (skip while our own openAlbum glide is still settling onto the clicked album)
    if (open >= 0 && performance.now() > settlingUntil.current && Math.abs(v - openVh.current) > openSlack.current) {
      close({ restoreFocus: false });
    }
    const f = albumFocus(v);
    const i = Math.round(f);
    // only name an album while the camera is (almost) on it
    const next = i >= 0 && i < ALBUMS.length && Math.abs(f - i) < 0.28 ? i : -1;
    setFocus((prev) => (prev === next ? prev : next));
    const n = Math.min(Math.max(i, 0), ALBUMS.length - 1);
    setNear((prev) => (prev === n ? prev : n));

    // Kinetic Type Slant: subtle italic lean on the album list proportional to scroll speed,
    // elastically relaxing back to 0 when scrolling stops (no idle rAF when at rest).
    // (not on a touch screen: the slant re-rasterised the whole list, shadows and all, every
    // frame of the scroll, right where the tower is the heaviest scene)
    if (!isReducedMotion() && !IS_TOUCH && listRef.current && v > FIRST_ALBUM_VH - 30 && v < REVEAL.pull[0] + 10) {
      const K = kineticRef.current;
      const now = performance.now();
      const dt = Math.max((now - K.lastT) / 1000, 0.008);
      if (K.lastT > 0 && dt < 0.2) {
        const vel = (v - K.lastV) / dt;
        const targetSkew = Math.max(-4.5, Math.min(4.5, -vel * 0.018));
        K.skew += (targetSkew - K.skew) * 0.35;
        if (!K.raf) {
          const relax = () => {
            K.skew *= 0.86;
            if (Math.abs(K.skew) < 0.04) {
              K.skew = 0;
              K.raf = 0;
              if (listRef.current) listRef.current.style.transform = '';
              return;
            }
            if (listRef.current) {
              listRef.current.style.transform = `skewX(${K.skew.toFixed(2)}deg)`;
            }
            K.raf = requestAnimationFrame(relax);
          };
          K.raf = requestAnimationFrame(relax);
        }
      }
      K.lastV = v;
      K.lastT = now;
    }
  });

  const opacity = useTransform(
    storyVh,
    // gone before the screen turns into the glass of the reveal
    // LOST MEDIA's title stays until the camera starts pulling back off the glass
    [FIRST_ALBUM_VH - 26, FIRST_ALBUM_VH - 8, REVEAL.pull[0] - 6, REVEAL.pull[0] + 6],
    [0, 1, 1, 0]
  );
  // faded out = gone: the list and the full-frame hit button would still take clicks
  // (pointer-events: auto on children) all over the page, from the hero onward
  const visibility = useTransform(opacity, (o) => (o < 0.02 ? 'hidden' : 'visible'));
  const album = focus >= 0 ? ALBUMS[focus] : null;

  const openAlbum = useCallback((targetIdx, e) => {
    const i = typeof targetIdx === 'number' ? targetIdx : focus;
    if (i < 0 || i >= ALBUMS.length || open >= 0) return;
    const evt = e && e.currentTarget ? e : null;
    const activeEl = document.activeElement;
    openerRef.current =
      evt?.currentTarget instanceof HTMLElement && !evt.currentTarget.classList.contains('story-albums-hit')
        ? evt.currentTarget
        : activeEl instanceof HTMLElement && activeEl !== document.body
          ? activeEl
          : null;
    const frame = evt?.currentTarget?.closest('.story-sticky')?.getBoundingClientRect();
    let x = 0.2;
    let y = 0;
    // pointer click: pull from where it was clicked (keyboard: from the middle)
    if (frame && evt.detail > 0) {
      x = ((evt.clientX - frame.left) / frame.width) * 2 - 1;
      y = -(((evt.clientY - frame.top) / frame.height) * 2 - 1);
    }
    const at = FIRST_ALBUM_VH + i * ALBUM_STEP_VH;
    // the panel sets off at once; if the camera is a little off the album (stopped half-way,
    // or LOST MEDIA already turning into the glass) it settles onto it during the flight
    // instead of first: no wait between the click and the move
    requestOpen(state.current, i, x, y);
    openVh.current = at;
    openSlack.current = 18 + Math.abs(storyVh.get() - at);
    settlingUntil.current = performance.now() + 1100;
    lockScroll();
    // (after the lock: stopping Lenis cancels a glide in progress; a forced one still runs)
    if (Math.abs(storyVh.get() - at) > 1) {
      glideTo(storyVhToScroll(at), {
        duration: 0.9,
        onComplete: () => {
          settlingUntil.current = 0;
          openSlack.current = 18;
        }
      });
    } else {
      settlingUntil.current = 0;
    }
    setOpen(i);
    // (the camera settles onto this album now: no row-click target left to name)
    pendingRef.current = -1;
    setPending(-1);
  }, [focus, open, state, storyVh]);

  // never leave the page locked if the overlay goes away while open
  useEffect(() => () => {
    if (state.current.scene?.target) {
      requestClose(state.current);
      unlockScroll();
    }
  }, [state]);

  const canOpen = album && open < 0;
  const setTarget = useCallback((i) => {
    pendingRef.current = i;
    setPending(i);
  }, []);
  const goTo = useCallback(
    (i) => {
      setTarget(i);
      glideTo(storyVhToScroll(FIRST_ALBUM_VH + i * ALBUM_STEP_VH), {
        onComplete: () => {
          if (pendingRef.current === i) setTarget(-1);
        }
      });
    },
    [setTarget]
  );
  // the visitor takes the scroll over mid-glide: the camera's own album names the detail again
  useEffect(() => {
    if (pending < 0) return undefined;
    const drop = () => setTarget(-1);
    const t = setTimeout(drop, 2600); // (a glide never lasts this long)
    window.addEventListener('wheel', drop, { passive: true });
    window.addEventListener('touchstart', drop, { passive: true });
    return () => {
      clearTimeout(t);
      window.removeEventListener('wheel', drop);
      window.removeEventListener('touchstart', drop);
    };
  }, [pending, setTarget]);
  const handleSelect = useCallback((i, e) => (i === focus ? openAlbum(i, e) : goTo(i)), [focus, openAlbum, goTo]);
  // the album's own colour (read from its cover by the Tower), for its accents
  const tintOf = (i) => {
    const c = state.current.albumColors?.[i];
    return c ? cssColor(c) : undefined;
  };
  const detailIdx = pending >= 0 ? pending : near;
  const detailRef = useRef(detailIdx);
  detailRef.current = detailIdx;

  return (
    <>
      <motion.div className="story-albums" style={{ opacity, visibility }}>
        <h2 className="story-sr-only">{t.albums.sectionTitle}</h2>

        {/* the whole frame is the album while one is in focus */}
        {canOpen && (
          <button type="button" className="story-albums-hit" onClick={(e) => openAlbum(focus, e)} tabIndex={-1} aria-hidden="true" />
        )}

        <div
          ref={indexRef}
          className={`story-albums-index${open >= 0 ? ' is-hidden' : ''}`}
          style={{ '--album-tint': tintOf(near) }}
        >
          <ol ref={listRef} className="story-albums-list">
            {ALBUMS.map((a, i) => (
              <AlbumRow
                key={a.id}
                album={a}
                i={i}
                storyVh={storyVh}
                on={i === near}
                focused={i === focus}
                onSelect={handleSelect}
                tAlbums={t.albums}
                fontsReady={fontsReady}
              />
            ))}
          </ol>
          {/* always takes its room (two lines), so nothing above it moves when it changes.
              One line at a time (no exit animation): a line on its way out kept its album and
              its Tracklist opened that one, not the album named in the list */}
          <div className="story-albums-detail">
            <motion.div
              key={ALBUMS[detailIdx].id}
              className="story-albums-detail-in"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            >
              <p className="story-albums-note">{t.albums.notes[ALBUMS[detailIdx].id] || ALBUMS[detailIdx].note}</p>
              <button
                type="button"
                className="story-albums-open"
                onClick={(e) => openAlbum(detailRef.current, e)}
              >
                {ALBUMS[detailIdx].upcoming ? t.albums.playTape : t.albums.tracklist}
                <span aria-hidden="true"> ↗</span>
              </button>
            </motion.div>
          </div>
        </div>

      </motion.div>
      {/* outside the list's layer: it must never inherit the list's fade (opened as it fades) */}
      <AnimatePresence>{open >= 0 && <AlbumScene key={ALBUMS[open].id} album={ALBUMS[open]} tint={tintOf(open)} storyState={state} onClose={handleSceneClose} />}</AnimatePresence>
    </>
  );
}
