import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { motion, useTransform } from 'framer-motion';
import { LATEST_RELEASE } from '../data/release';
import { CHAPTER_RANGES, BEATS, STORY_SCROLL_VH, FALLBACK_FADE_VH, anchorVh } from './story.config';
import { createStoryState } from './storyState';
import {
  markHeroTypeReady,
  markHeroVideoReady,
  markStoryReady,
  markStoryWarm,
  markTvWarm,
  onHeroPlay
} from './storyReady';
import { hasWebGL } from './webgl';
import AlbumsOverlay from './overlays/AlbumsOverlay';
import AboutOverlay from './overlays/AboutOverlay';
import MerchOverlay from './overlays/MerchOverlay';
import EchoOverlay from './overlays/EchoOverlay';
import StoryWayfinding from './overlays/StoryWayfinding';
import { useDebris, usePixelReveal } from './overlays/scrubText';
import { Chars, PixelFilters } from './overlays/TextMask';
import { useLanguage } from '../i18n/LanguageContext';
import './StorySection.css';

const StoryCanvas = lazy(() => import('./StoryCanvas'));

// The story canvas starts at the very top of the page and also draws the hero
// (Multi, the type, the dust): one renderer from the first frame to the end.
const StorySection = React.forwardRef(function StorySection({ storyVh }, ref) {
  const { lang, t } = useLanguage();
  const stateRef = useRef(null);
  if (!stateRef.current) stateRef.current = createStoryState();
  const slotRef = useRef(null);
  const [webgl] = useState(hasWebGL);

  // the hero starts at PLAY (storyReady), not with the app's render (see Preloader)
  useEffect(
    () =>
      onHeroPlay(() => {
        stateRef.current.heroStart = true;
      }),
    []
  );

  useEffect(() => {
    stateRef.current.lang = lang;
  }, [lang]);

  // No-WebGL fallback: never make the preloader wait for 3D warm-up milestones
  useEffect(() => {
    if (webgl) return;
    markStoryReady();
    markStoryWarm();
    markTvWarm();
    markHeroTypeReady();
    markHeroVideoReady();
  }, [webgl]);

  const [turnStart] = CHAPTER_RANGES.turn;
  const [inA, inB] = BEATS.textIn;

  // --- DOM overlay timing (scroll-scrubbed, reversible): it lands as the camera catches the tile ---
  // (the text itself comes and goes by masks and the letter wave below: the layer only switches)
  const overlayOpacity = useTransform(storyVh, [inA - 8, inA - 5, turnStart, turnStart + 4], [0, 1, 1, 0]);
  const overlayVisibility = useTransform(overlayOpacity, (o) => (o < 0.02 ? 'hidden' : 'visible'));
  const titleBackRef = useRef(null);
  const titleFrontRef = useRef(null);
  const metaRef = useRef(null);
  // the title is debris of the wall blowing apart in slow motion: its letters drift in from the
  // sides and settle into the words as the camera lands on the tile; then blow apart again
  useDebris(titleBackRef, storyVh, { inRange: [inA - 6, inB + 8], outRange: [turnStart - 18, turnStart + 2], seed: 3 });
  useDebris(titleFrontRef, storyVh, { inRange: [inA - 2, inB + 12], outRange: [turnStart - 16, turnStart + 3], seed: 7 });
  // the meta resolves out of big pixels, line by line, like the dithered world it sits in
  usePixelReveal(metaRef, storyVh, { inRange: [inA + 6, inB + 8], outRange: [turnStart - 16, turnStart], stagger: 0.35 });
  const titleBackX = useTransform(storyVh, [inA - 4, inB + 5, turnStart + 10], ['-4%', '0%', '-8%']);
  const titleFrontX = useTransform(storyVh, [inA + 2, inB + 8, turnStart + 10], ['5%', '0%', '10%']);
  const interactive = useTransform(storyVh, (v) => (v > inA + 10 && v < turnStart + 2 ? 'auto' : 'none'));

  // fallback (no WebGL): a plain cover in the slot
  const fallbackOpacity = useTransform(storyVh, [FALLBACK_FADE_VH[0], FALLBACK_FADE_VH[1]], [0, 1]);

  useEffect(() => {
    document.documentElement.style.setProperty('--story-scroll-vh', String(STORY_SCROLL_VH));
  }, []);

  // The meta's last line (the platforms) ends on RA2EM's baseline. CSS can only guess where
  // two fonts' baselines fall inside their line boxes, so measure both (a zero-size inline
  // box sits exactly on its line's baseline) and nudge the meta by the difference.
  useEffect(() => {
    const front = titleFrontRef.current;
    const meta = metaRef.current;
    if (!front || !meta) return undefined;
    const grid = meta.parentElement;
    const baseline = (el) => {
      const probe = document.createElement('span');
      probe.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline;';
      el.appendChild(probe);
      const y = probe.getBoundingClientRect().top;
      probe.remove();
      return y;
    };
    const measure = () => {
      const stream = meta.querySelector('.story-stream:last-child');
      // side by side only: stacked (portrait) the meta sits under the title, not beside it
      const beside = getComputedStyle(meta).alignSelf === 'end';
      if (!stream || !beside) {
        grid.style.removeProperty('--meta-nudge');
        return;
      }
      const current = parseFloat(grid.style.getPropertyValue('--meta-nudge')) || 0;
      const d = baseline(front) - (baseline(stream) - current);
      grid.style.setProperty('--meta-nudge', `${Math.round(d * 10) / 10}px`);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(grid);
    document.fonts?.ready.then(measure).catch(() => {});
    return () => ro.disconnect();
  }, []);

  return (
    <>
      <section
        ref={ref}
        id="historia"
        className="story-section"
        data-header-theme="dark"
        style={{ height: `calc(${STORY_SCROLL_VH + 100} * 1vh)` }}
      >
        {/* anchors for the menu / SEO: the single and the discography live inside the story */}
        <span id="nowa-piosenka" className="story-anchor" style={{ top: `calc(${anchorVh('nowa-piosenka')} * 1vh)` }} />
        <span id="albumy" className="story-anchor" style={{ top: `calc(${anchorVh('dyskografia')} * 1vh)` }} />
        <span id="o-mnie" className="story-anchor" style={{ top: `calc(${anchorVh('o-mnie')} * 1vh)` }} />
        <span id="merch" className="story-anchor" style={{ top: `calc(${anchorVh('merch')} * 1vh)` }} />
        <span id="kontakt" className="story-anchor" style={{ top: `calc(${anchorVh('kontakt')} * 1vh)` }} />

        <div className="story-sticky">
          {webgl ? (
            <>
              {/* source of Multi + his matte (stacked); in-viewport non-zero opacity keeps the decoder at full FPS */}
              <video
                ref={(el) => {
                  stateRef.current.video = el;
                  if (el && el.readyState >= 2 && el.videoWidth > 2) markHeroVideoReady();
                }}
                src="/hero-stacked.mp4"
                poster="/hero-poster-stacked.jpg"
                muted
                loop
                playsInline
                autoPlay
                preload="auto"
                onLoadedData={markHeroVideoReady}
                onCanPlay={markHeroVideoReady}
                onError={markHeroVideoReady}
                className="hero-video-source"
                aria-hidden="true"
              />
              {/* (under the boot screen, index.html #boot, the canvas already draws the hero:
                  at PLAY the boot is cut away over the very same picture, no fade) */}
              <div className="story-canvas-intro">
                <Suspense fallback={null}>
                  <StoryCanvas storyVh={storyVh} state={stateRef} slotRef={slotRef} />
                </Suspense>
              </div>
            </>
          ) : (
            <motion.div className="story-fallback-bg" style={{ opacity: fallbackOpacity }} />
          )}

          <PixelFilters />

          {/* === S3: the single (DOM = crisp, clickable, indexable) === */}
          <motion.div
            className="story-single"
            style={{ opacity: overlayOpacity, visibility: overlayVisibility, pointerEvents: interactive }}
          >
            <div className="story-single-grid">
              <motion.p ref={titleBackRef} className="story-title story-title--back" aria-hidden="true" style={{ x: titleBackX }}>
                <Chars text={LATEST_RELEASE.titleLine1} />
              </motion.p>

              <a
                ref={slotRef}
                className="story-single-slot"
                href={LATEST_RELEASE.youtubeUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t.single.watchAria(LATEST_RELEASE.artists, LATEST_RELEASE.fullTitle)}
                onMouseEnter={() => (stateRef.current.hover = true)}
                onMouseLeave={() => (stateRef.current.hover = false)}
                onFocus={() => (stateRef.current.hover = true)}
                onBlur={() => (stateRef.current.hover = false)}
              >
                {!webgl && <img src={LATEST_RELEASE.coverSrc} alt="" className="story-slot-fallback" />}
              </a>

              <motion.p ref={titleFrontRef} className="story-title story-title--front" aria-hidden="true" style={{ x: titleFrontX }}>
                <Chars text={LATEST_RELEASE.titleLine2} />
              </motion.p>

              <aside ref={metaRef} className="story-meta">
                <h2 className="story-sr-only">
                  {LATEST_RELEASE.artists} — {LATEST_RELEASE.fullTitle}
                </h2>
                <div className="story-meta-group">
                  <span className="story-kicker" data-px="">{t.single.kicker(LATEST_RELEASE.releaseDate)}</span>
                  <span className="story-artist" data-px="">{LATEST_RELEASE.artistsLine}</span>
                  <span className="story-credits" data-px="">{t.single.fromAlbum(LATEST_RELEASE.albumLine)}</span>
                  <span className="story-credits story-credits--muted" data-px="">{t.single.prodBy(LATEST_RELEASE.producersLine)}</span>
                </div>
                <nav className="story-streams" aria-label={t.single.streamsAria}>
                  {LATEST_RELEASE.platforms.map((p) => (
                    <a key={p.id} href={p.url} target="_blank" rel="noopener noreferrer" className="story-stream" data-px="">
                      <span>{p.name}</span>
                      <span className="story-stream-arrow" aria-hidden="true">↗</span>
                    </a>
                  ))}
                </nav>
              </aside>
            </div>
          </motion.div>

          {/* === S5: album ring (also renders in no-WebGL fallback so content is never missing) === */}
          <AlbumsOverlay storyVh={storyVh} state={stateRef} />

          {/* === S6 hold: o mnie (the scan's read-out) === */}
          <AboutOverlay storyVh={storyVh} state={stateRef} />

          {/* === S7: LOST MEDIA CD (DVD Box pre-order showcase) === */}
          <MerchOverlay storyVh={storyVh} state={stateRef} />

          {/* === S8: back in the first room, the tape rewinds -> kontakt (VCR menu) === */}
          <EchoOverlay storyVh={storyVh} state={stateRef} />

          {/* === Wayfinding: Hero scroll cue + subtle chapter progress rail === */}
          <StoryWayfinding storyVh={storyVh} />
        </div>
      </section>

    </>
  );
});

// memo: opening the menu (App state) must not re-render the whole story's DOM tree; that
// re-render was most of the first open's dropped frames
export default React.memo(StorySection);
