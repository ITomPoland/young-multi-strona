import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { LATEST_RELEASE } from '../../data/release';
import { inkLeftEm } from '../../lib/inkMetrics';
import { useLanguage } from '../../i18n/LanguageContext';
import { soundCue } from '../../audio/sound';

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
  const [out, setOut] = useState(() => text.replace(/\S/g, ' '));
  useEffect(() => {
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

// The final text holds the space (invisible), the scramble runs on top of it: the line's
// size never changes while it resolves (the barrel spaces and centres the tracks by their
// height: an empty, then glyph-wrapped line made them jump as each one came in)
function Scramble({ text, delay, live, className, style }) {
  const s = useScramble(text, delay, live);
  return (
    <span className={className} aria-hidden="true" style={{ ...style, position: 'relative' }}>
      <span style={{ visibility: 'hidden' }}>{text}</span>
      <span style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>{s}</span>
    </span>
  );
}

// a display line's first letter's ink on its column line (see lib/inkMetrics)
const inkAlign = (text) => ({ marginLeft: `${inkLeftEm(text)}em` });

// distance between two tracks on the barrel: the tallest track (with its feat. line) + air
function itemStep(items) {
  let h = 0;
  for (const el of items) if (el) h = Math.max(h, el.offsetHeight);
  return (h || 80) * 1.22;
}

function splitFeat(title) {
  const m = title.match(/^(.*?)\s*(\((?:feat|ft)\..*\))$/i);
  return m ? [m[1], m[2]] : [title, ''];
}

export default function AlbumScene({ album, tint, onClose }) {
  const { t } = useLanguage();
  const rootRef = useRef(null);
  const closeRef = useRef(null);
  const itemsRef = useRef([]);
  const target = useRef(0);
  const [active, setActive] = useState(0);
  const count = album.tracklist.length;

  // the panel flies onto the screen (and back): audio/engine muffles the world under it
  useEffect(() => {
    soundCue('album', { open: true });
    return () => soundCue('album', { open: false });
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

  // --- the barrel ---
  useEffect(() => {
    const items = itemsRef.current;
    const root = rootRef.current;
    const barrel = root.querySelector('.album-scene-barrel');
    const info = root.querySelector('.album-scene-info');
    const topBar = root.querySelector('.album-scene-top');
    let raf;
    let last = performance.now();
    let pos = 0;
    let prev = 0;
    let vel = 0;
    let curve = 1.25; // arrives fully bent...
    let gap = 2.0; // ...with doubled gaps
    let fade = 0;
    let shownActive = 0;
    const R = () => {
      const h = rootRef.current?.clientHeight || window.innerHeight;
      const w = rootRef.current?.clientWidth || window.innerWidth;
      const compact = w <= h || h <= 520;
      return Math.max(h * (compact ? 0.32 : 0.42), compact ? 160 : 260);
    };
    const step = () => itemStep(items);

    const loop = (now) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      const H = step();
      const max = (count - 1) * H;
      target.current = Math.min(Math.max(target.current, 0), max);
      pos += (target.current - pos) * (1 - Math.exp(-dt * 8));
      vel += ((pos - prev) / Math.max(dt, 1e-3) - vel) * (1 - Math.exp(-dt * 10));
      prev = pos;
      const relax = 1 - Math.exp(-dt * 2.6);
      const want = Math.min(Math.abs(vel) / (H * 9), 1) * 0.95;
      curve += (Math.max(want, 0.04) - curve) * (want > curve ? 1 - Math.exp(-dt * 10) : relax);
      gap += (1 - gap) * relax;
      fade += (1 - fade) * (1 - Math.exp(-dt * 4));
      const viewH = rootRef.current?.clientHeight || window.innerHeight;
      const compact = (rootRef.current?.clientWidth || window.innerWidth) <= viewH || viewH <= 520;
      const infoGap = barrel.offsetLeft === info.offsetLeft ? info.offsetTop - barrel.offsetTop : Infinity;
      const topLimit = topBar ? topBar.offsetTop + topBar.offsetHeight - barrel.offsetTop + 16 : -Infinity;
      const Rb = R() / Math.max(curve, 1e-3);
      for (let i = 0; i < items.length; i++) {
        const el = items[i];
        if (!el) continue;
        const y = i * H * gap - pos;
        const a = y / Rb;
        const ty = Rb * Math.sin(a);
        const tz = -Rb * (1 - Math.cos(a));
        const vis = Math.abs(a) < Math.PI / 2 ? Math.cos(a) : 0;
        const band = Math.max(0, 1 - Math.abs(ty) / (viewH * (compact ? 0.34 : 0.52)));
        const infoFade = Math.min(1, Math.max(0, (infoGap - ty - H * 0.5) / H));
        const topFade = Math.min(1, Math.max(0, (ty - H * 0.4 - topLimit) / (H * 0.85)));
        el.style.transform = `translate3d(0, ${ty.toFixed(1)}px, ${tz.toFixed(1)}px) rotateX(${(-a).toFixed(4)}rad)`;
        const edge = compact ? Math.sqrt(band) : band;
        const op = fade * vis * (0.2 + 0.8 * edge) * infoFade * topFade;
        el.style.opacity = op.toFixed(3);
        el.style.pointerEvents = op < 0.14 ? 'none' : '';
      }
      const a = Math.round(pos / H);
      if (a !== shownActive) {
        if (a >= 0 && a < count) soundCue('barrel');
        shownActive = a;
        setActive(a);
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [count]);

  // --- input: wheel / touch / keys drive the barrel; Esc closes ---
  useEffect(() => {
    const el = rootRef.current;
    const H = () => itemStep(itemsRef.current);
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
      if (e.key === 'Escape') {
        onClose();
        e.preventDefault();
        return;
      }
      if (e.key === 'Tab' && el) {
        const focusables = [...el.querySelectorAll('a[href], button:not(:disabled)')];
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'PageDown') target.current += H();
      else if (e.key === 'ArrowUp' || e.key === 'PageUp') target.current -= H();
      else return;
      e.preventDefault();
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('keydown', onKey);
    closeRef.current?.focus({ preventScroll: true });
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
      role="dialog"
      aria-modal="true"
      aria-label={`${album.title}: ${t.albums.tracklist}`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { duration: 0.5, delay: 0.25 } }}
      exit={{ opacity: 0, transition: { duration: 0.35 } }}
    >
      <div className="album-scene-top">
        <span>{t.albums.sceneTop(album.year)}</span>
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
            <span aria-hidden="true"> ↗</span>
          </a>
        )}
      </div>

      <ol className="album-scene-barrel" aria-label={t.albums.tracklist}>
        {album.tracklist.map((track, i) => {
          const [name, feat] = track ? splitFeat(track) : ['', ''];
          const trackUrl = album.trackUrls?.[i] || (album.upcoming && !!track && track.toUpperCase().startsWith(LATEST_RELEASE.fullTitle) ? LATEST_RELEASE.smartLink : null);
          const isLink = Boolean(track && trackUrl);
          const Tag = isLink ? 'a' : 'div';
          const linkProps = isLink ? { href: trackUrl, target: '_blank', rel: 'noopener noreferrer' } : {};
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
                    <span className="album-track-feat" aria-hidden="true">11.12.2026</span>
                  </span>
                )}
              </Tag>
            </li>
          );
        })}
      </ol>

      <div className="album-scene-hint" aria-hidden="true">
        {t.albums.hint}
      </div>
    </motion.div>
  );
}
