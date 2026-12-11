import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { LATEST_RELEASE } from '../../data/release';
import { inkLeftEm } from '../../lib/inkMetrics';
import { useLanguage } from '../../i18n/LanguageContext';
import { soundCue } from '../../audio/sound';
import { isMenuModalOpen, subscribeMenuModal } from '../../lib/modalState';
import { isReducedMotion } from '../../lib/reducedMotion';

// =====================================================================
// THE ALBUM SCENE (DOM half). The 3D cover has flown onto the view and dissolved into the
// dither behind this; here the tracklist runs in a BARREL: an endless-feeling vertical
// column bent round a horizontal cylinder. The bend follows the scroll speed: flat at
// rest, a barrel when you scroll fast. It arrives fully bent, with doubled gaps, and
// relaxes into place. Titles resolve out of glitch glyphs (the same "signal lock" as the
// panels). The page scroll is locked while it is open; the wheel / touch / arrows drive it.
// =====================================================================

const GLYPHS = '▓▒░█▚▞#%&@$/<>=*+';
const HIDDEN = '▒▒▒▒▒▒▒▒▒▒▒▒';

// text that resolves left to right out of glyphs; `live` keeps it scrambling (hidden tracks)
function useScramble(text, delay = 0, live = false) {
  const [out, setOut] = useState(() => (isReducedMotion() ? text : text.replace(/\S/g, ' ')));
  useEffect(() => {
    if (isReducedMotion()) {
      setOut(text);
      return undefined;
    }
    let raf;
    const start = performance.now() + delay;
    const dur = 380 + text.length * 22;
    const tick = (now) => {
      const t = live ? 0 : Math.min(Math.max((now - start) / dur, 0), 1);
      const solved = Math.floor(t * text.length);
      let s = '';
      for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (c === ' ') s += ' ';
        else if (i < solved) s += c;
        else if (now < start) s += ' ';
        else s += GLYPHS[(Math.random() * GLYPHS.length) | 0];
      }
      setOut(s);
      if (live || t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [text, delay, live]);
  return out;
}

// Every character is locked to its own final glyph width inside non-breaking word spans:
// wide fallback scramble glyphs never overflow a word or wrap multi-word titles ("LOST MEDIA",
// "TRAP AFTER DEATH") onto a second line mid-animation.
function Scramble({ text, delay, live, className, style }) {
  const s = useScramble(text, delay, live);
  const parts = [];
  let cursor = 0;
  for (const seg of text.split(/( )/)) {
    if (seg === ' ') {
      parts.push({ space: true, start: cursor });
      cursor += 1;
    } else if (seg.length) {
      parts.push({ space: false, word: seg, start: cursor });
      cursor += seg.length;
    }
  }
  return (
    <span className={className} aria-hidden="true" style={style}>
      {parts.map((part, pi) =>
        part.space ? (
          ' '
        ) : (
          <span key={pi} style={{ display: 'inline-block', whiteSpace: 'nowrap' }}>
            {[...part.word].map((ch, ci) => {
              const idx = part.start + ci;
              return (
                <span key={ci} style={{ position: 'relative', display: 'inline-block' }}>
                  <span style={{ visibility: 'hidden' }}>{ch}</span>
                  <span style={{ position: 'absolute', inset: 0, textAlign: 'center', overflow: 'hidden' }}>
                    {s[idx] ?? ''}
                  </span>
                </span>
              );
            })}
          </span>
        )
      )}
    </span>
  );
}

// a display line's first letter's ink on its column line (see lib/inkMetrics)
const inkAlign = (text) => ({ marginLeft: `${inkLeftEm(text)}em` });

// Cumulative per-track barrel positions from each track's real height + uniform gap.
// One multi-line track (e.g. Toxic's "Ballada o samotności (vlone)") gets room for itself
// without inflating the spacing of every single-line track in the album.
function computeTrackLayout(items) {
  const heights = [];
  for (let i = 0; i < items.length; i++) {
    heights.push(items[i]?.offsetHeight || 64);
  }
  const sorted = [...heights].sort((a, b) => a - b);
  const baseH = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 64;
  const gapPx = Math.max(14, Math.round(baseH * 0.24));
  const offsets = new Array(heights.length);
  offsets[0] = 0;
  for (let i = 1; i < heights.length; i++) {
    offsets[i] = offsets[i - 1] + (heights[i - 1] + heights[i]) * 0.5 + gapPx;
  }
  return { baseH, step: baseH + gapPx, offsets };
}

function nearestTrack(offsets, pos) {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < offsets.length; i++) {
    const d = Math.abs(offsets[i] - pos);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

function splitFeat(title) {
  const m = title.match(/^(.*?)\s*(\((?:feat|ft)\..*\))$/i);
  return m ? [m[1], m[2]] : [title, ''];
}

export default function AlbumScene({ album, tint, storyState, onClose }) {
  const { t } = useLanguage();
  const rootRef = useRef(null);
  const closeRef = useRef(null);
  const itemsRef = useRef([]);
  const offsetsRef = useRef([0]);
  const target = useRef(0);
  const [active, setActive] = useState(0);
  const [menuOpen, setMenuOpen] = useState(() => isMenuModalOpen());
  const count = album.tracklist.length;

  useEffect(() => subscribeMenuModal(setMenuOpen), []);

  useEffect(() => {
    const el = rootRef.current;
    if (el) el.inert = menuOpen;
  }, [menuOpen]);

  // the panel flies onto the screen (and back): audio/engine muffles the world under it
  useEffect(() => {
    document.body.classList.add('is-album-open');
    soundCue('album', { open: true });
    return () => {
      document.body.classList.remove('is-album-open');
      soundCue('album', { open: false });
    };
  }, []);

  // Audition the centered track after a brief dwell (~340 ms) so fast barrel spins stay quiet
  useEffect(() => {
    const title = album.tracklist[active];
    const id = setTimeout(() => {
      if (title) soundCue('album-track', { albumId: album.id, trackIdx: active });
      else soundCue('album-track', { albumId: album.id, trackIdx: null, hidden: true });
    }, 340);
    return () => clearTimeout(id);
  }, [album.id, album.tracklist, active]);

  // --- the barrel (cached layout metrics via ResizeObserver: zero per-frame layout thrashing) ---
  useEffect(() => {
    const items = itemsRef.current;
    const root = rootRef.current;
    const sCur = storyState?.current;
    const barrel = root.querySelector('.album-scene-barrel');
    const info = root.querySelector('.album-scene-info');
    const topBar = root.querySelector('.album-scene-top');
    const reduce = isReducedMotion();
    let raf;
    let last = performance.now();
    let pos = 0;
    let prev = 0;
    let vel = 0;
    let curve = reduce ? 0.04 : 1.25; // arrives fully bent...
    let gap = reduce ? 1.0 : 2.0; // ...with doubled gaps
    let fade = reduce ? 1 : 0;
    let shownActive = 0;

    const metrics = {
      viewW: window.innerWidth,
      viewH: window.innerHeight,
      compact: false,
      R: 260,
      H: 80,
      offsets: [0],
      infoGap: Infinity,
      topLimit: -Infinity,
      bottomLimit: Infinity
    };
    const measure = () => {
      const h = root?.clientHeight || window.innerHeight;
      const w = root?.clientWidth || window.innerWidth;
      const shortLandscape = h <= 520 && w > h;
      const compact = w <= h || h <= 520;
      const bTop = barrel?.offsetTop ?? h * 0.5;
      const layout = computeTrackLayout(items);
      metrics.viewW = w;
      metrics.viewH = h;
      metrics.compact = compact;
      metrics.shortLandscape = shortLandscape;
      metrics.R = shortLandscape ? Math.max(h * 0.44, 170) : Math.max(h * (compact ? 0.32 : 0.42), compact ? 150 : 260);
      metrics.H = layout.step;
      metrics.offsets = layout.offsets;
      offsetsRef.current = layout.offsets;
      metrics.infoGap = barrel && info && barrel.offsetLeft === info.offsetLeft ? info.offsetTop - bTop : Infinity;
      metrics.topLimit = topBar ? topBar.offsetTop + topBar.offsetHeight - bTop + (shortLandscape ? 8 : 16) : -Infinity;
      // Keep tracks inside the visible viewport on short mobile landscape screens (e.g. 844x390)
      metrics.bottomLimit = h <= 520 ? h - bTop - 12 : Infinity;
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (root) ro.observe(root);
    window.addEventListener('resize', measure);

    const loop = (now) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      const H = metrics.H;
      const offsets = metrics.offsets;
      const max = offsets.length ? offsets[offsets.length - 1] : 0;
      target.current = Math.min(Math.max(target.current, 0), max);
      pos += reduce ? target.current - pos : (target.current - pos) * (1 - Math.exp(-dt * 8));
      vel += ((pos - prev) / Math.max(dt, 1e-3) - vel) * (1 - Math.exp(-dt * 10));
      prev = pos;
      const relax = 1 - Math.exp(-dt * 2.6);
      const want = reduce ? 0.04 : Math.min(Math.abs(vel) / (H * 9), 1) * 0.95;
      curve += reduce ? 0.04 - curve : (Math.max(want, 0.04) - curve) * (want > curve ? 1 - Math.exp(-dt * 10) : relax);
      gap += reduce ? 1 - gap : (1 - gap) * relax;
      fade += reduce ? 1 - fade : (1 - fade) * (1 - Math.exp(-dt * 4));
      const { viewH, compact, shortLandscape, infoGap, topLimit, bottomLimit } = metrics;
      const Rb = metrics.R / Math.max(curve, 1e-3);
      // Share smoothed barrel spin velocity with 3D Tower backdrop & compute Kinetic Type Slant
      const normVel = reduce ? 0 : Math.max(-2, Math.min(2, vel / Math.max(H * 8, 1)));
      if (sCur?.scene) sCur.scene.barrelVel = normVel;
      const slantDeg = reduce ? 0 : Math.max(-5.5, Math.min(5.5, -normVel * 3.6));
      const audioLvl = reduce ? 0 : sCur?.audioLvl ?? 0;
      if (root) root.style.setProperty('--audio-lvl', audioLvl.toFixed(3));
      for (let i = 0; i < items.length; i++) {
        const el = items[i];
        if (!el) continue;
        const y = (offsets[i] ?? i * H) * gap - pos;
        const a = y / Rb;
        const ty = Rb * Math.sin(a);
        const tz = -Rb * (1 - Math.cos(a));
        const vis = Math.abs(a) < Math.PI / 2 ? Math.cos(a) : 0;
        const bandSpread = shortLandscape ? 0.48 : compact ? 0.36 : 0.52;
        const band = Math.max(0, 1 - Math.abs(ty) / (viewH * bandSpread));
        const infoFade = Math.min(1, Math.max(0, (infoGap - ty - H * 0.5) / H));
        const topFade = Math.min(1, Math.max(0, (ty - H * 0.4 - topLimit) / (H * 0.85)));
        const bottomFade = Math.min(1, Math.max(0, (bottomLimit - ty - H * 0.45) / (H * 0.85)));
        const slantStr = Math.abs(slantDeg) > 0.05 ? ` skewX(${slantDeg.toFixed(2)}deg)` : '';
        el.style.transform = `translate3d(0, ${ty.toFixed(1)}px, ${tz.toFixed(1)}px) rotateX(${(-a).toFixed(4)}rad)${slantStr}`;
        const edge = compact ? Math.sqrt(band) : band;
        const floor = shortLandscape ? 0.34 : 0.28;
        const op = fade * vis * (floor + (1 - floor) * edge) * infoFade * topFade * bottomFade;
        el.style.opacity = op.toFixed(3);
        const hidden = op < 0.14;
        el.style.pointerEvents = hidden ? 'none' : '';
        const link = el.querySelector('a.album-track-inner');
        if (link) {
          const wantTab = hidden ? -1 : 0;
          if (link.tabIndex !== wantTab) link.tabIndex = wantTab;
        }
      }
      const a = nearestTrack(offsets, pos);
      if (a !== shownActive) {
        if (a >= 0 && a < count) soundCue('barrel');
        shownActive = a;
        setActive(a);
      }
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('resize', measure);
      if (sCur?.scene) sCur.scene.barrelVel = 0;
    };
  }, [count, storyState]);

  // --- input: wheel / touch / keys drive the barrel; Esc closes ---
  useEffect(() => {
    const el = rootRef.current;
    const stepBy = (dir) => {
      const offs = offsetsRef.current;
      if (!offs.length) return;
      const cur = nearestTrack(offs, target.current);
      const next = Math.min(Math.max(cur + dir, 0), offs.length - 1);
      target.current = offs[next];
    };
    const onWheel = (e) => {
      e.preventDefault();
      target.current += e.deltaMode === 1 ? e.deltaY * 32 : e.deltaY;
    };
    let ty = null;
    const onTouchStart = (e) => {
      ty = e.touches[0].clientY;
    };
    const onTouchMove = (e) => {
      if (ty === null) return;
      e.preventDefault();
      const y = e.touches[0].clientY;
      target.current += (ty - y) * 1.4;
      ty = y;
    };
    const onKey = (e) => {
      if (isMenuModalOpen()) return;
      if (e.key === 'Escape') {
        onClose();
        e.preventDefault();
        return;
      }
      if (e.key === 'Tab' && el) {
        const focusables = [...el.querySelectorAll('a[href], button:not(:disabled)')].filter(
          (node) => node.offsetParent !== null && node.tabIndex >= 0 && !node.closest('[aria-hidden="true"]')
        );
        if (!focusables.length) return;
        e.preventDefault();
        const idx = focusables.indexOf(document.activeElement);
        const next = e.shiftKey
          ? idx <= 0 ? focusables.length - 1 : idx - 1
          : idx === -1 || idx >= focusables.length - 1 ? 0 : idx + 1;
        focusables[next].focus({ preventScroll: true });
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'PageDown') stepBy(1);
      else if (e.key === 'ArrowUp' || e.key === 'PageUp') stepBy(-1);
      else return;
      e.preventDefault();
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('keydown', onKey);
    // focus the dialog itself, not CLOSE: Space (to scroll, to play) must not close it; the
    // first Tab goes to CLOSE
    (el || closeRef.current)?.focus({ preventScroll: true });
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const shown = album.tracklist.filter(Boolean).length;

  return (
    <motion.div
      ref={rootRef}
      className={`album-scene${album.upcoming ? ' is-upcoming' : ''}`}
      style={{ '--album-tint': tint }}
      data-lenis-prevent
      tabIndex={-1}
      role="dialog"
      aria-modal={menuOpen ? undefined : 'true'}
      aria-hidden={menuOpen ? 'true' : undefined}
      aria-label={`${album.title}: ${t.albums.tracklist}`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { duration: 0.5, delay: 0.25 } }}
      exit={{ opacity: 0, transition: { duration: 0.35 } }}
    >
      <div className="album-scene-top">
        <button ref={closeRef} type="button" className="album-scene-close" onClick={onClose}>
          {t.albums.close} <span aria-hidden="true">✕</span>
        </button>
      </div>

      <div className="album-scene-info">
        <span className="album-scene-kicker">
          {album.upcoming ? t.albums.releaseKicker(album.year) : t.albums.albumKicker(album.year)}
        </span>
        <h3 className="album-scene-title">
          <span className="story-sr-only">{album.title}</span>
          <Scramble text={album.title} delay={350} style={inkAlign(album.title)} />
        </h3>
        <p className="album-scene-note">{t.albums.notes[album.id] || album.note}</p>
        <span className="album-scene-meta">
          {album.upcoming ? t.albums.tracksRevealed(shown, count) : t.albums.tracksCount(count)}
        </span>
        {album.listenUrl && (
          <a
            href={album.listenUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="album-scene-listen"
          >
            {album.upcoming ? t.albums.preorderAlbum : t.albums.listenAlbum}
            <span aria-hidden="true"> ↗︎</span>
          </a>
        )}
      </div>

      <ol className="album-scene-barrel" aria-label={t.albums.tracklist}>
        {album.tracklist.map((track, i) => {
          const [name, feat] = track ? splitFeat(track) : ['', ''];
          const trackUrl = album.trackUrls?.[i] || (album.upcoming && !!track && track.toUpperCase().startsWith(LATEST_RELEASE.fullTitle) ? LATEST_RELEASE.smartLink : null);
          const isLink = Boolean(track && trackUrl);
          const Tag = isLink ? 'a' : 'div';
          const linkProps = isLink
            ? {
                href: trackUrl,
                target: '_blank',
                rel: 'noopener noreferrer',
                onFocus: () => {
                  const offs = offsetsRef.current;
                  if (offs[i] != null) target.current = offs[i];
                }
              }
            : {};
          return (
            <li
              key={i}
              ref={(el) => {
                itemsRef.current[i] = el;
              }}
              className={`album-track${i === active ? ' is-active' : ''}${track ? '' : ' is-hidden'}`}
            >
              <Tag className="album-track-inner" {...linkProps}>
                <span className="album-track-no">{String(i + 1).padStart(2, '0')}</span>
                {track ? (
                  <span className="album-track-name">
                    <span className="story-sr-only">{track}</span>
                    <Scramble text={name.toUpperCase()} delay={520 + i * 110} style={inkAlign(name.toUpperCase())} />
                    {feat && <span className="album-track-feat" aria-hidden="true">{feat.toUpperCase()}</span>}
                  </span>
                ) : (
                  <span className="album-track-name">
                    <span className="story-sr-only">{t.albums.hiddenTrackSr}</span>
                    <Scramble text={HIDDEN} live style={inkAlign(HIDDEN)} />
                    {album.upcoming && album.releaseDate && (
                      <span className="album-track-feat" aria-hidden="true">{album.releaseDate}</span>
                    )}
                  </span>
                )}
              </Tag>
            </li>
          );
        })}
      </ol>
    </motion.div>
  );
}
