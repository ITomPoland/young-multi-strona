import { useState } from 'react';
import { motion, useMotionValueEvent, useTransform } from 'framer-motion';
import { anchorVh, STORY_SCROLL_VH } from '../story.config';
import { storyVhToScroll } from '../useStoryScroll';
import { glideTo } from '../../lib/scrollLock';
import { useLanguage } from '../../i18n/LanguageContext';
import './StoryWayfinding.css';

const CHAPTER_STOPS = [
  { id: 'hero', vh: () => 0 },
  { id: 'nowa-piosenka', vh: () => anchorVh('nowa-piosenka') },
  { id: 'dyskografia', vh: () => anchorVh('dyskografia') },
  { id: 'o-mnie', vh: () => anchorVh('o-mnie') },
  { id: 'merch', vh: () => anchorVh('merch') },
  { id: 'kontakt', vh: () => anchorVh('kontakt') }
];

export default function StoryWayfinding({ storyVh, startAnimation = false }) {
  const { t } = useLanguage();
  const [activeIdx, setActiveIdx] = useState(0);

  // Hero scroll prompt fades cleanly as soon as the user starts scrolling
  const cueOpacity = useTransform(storyVh, [0, 6, 22], [1, 0.85, 0]);
  const cueInteractive = useTransform(storyVh, (v) => (v < 16 ? 'auto' : 'none'));

  // Mobile bottom progress hairline scaleX
  const progressScale = useTransform(storyVh, [0, STORY_SCROLL_VH], [0, 1]);

  useMotionValueEvent(storyVh, 'change', (v) => {
    let idx = 0;
    for (let i = 0; i < CHAPTER_STOPS.length; i++) {
      if (v >= CHAPTER_STOPS[i].vh() - 28) idx = i;
    }
    setActiveIdx((prev) => (prev === idx ? prev : idx));
  });

  const jumpToChapter = (i) => {
    const targetVh = CHAPTER_STOPS[i]?.vh() ?? 0;
    glideTo(storyVhToScroll(targetVh), { duration: 1.4 });
  };

  if (!startAnimation) return null;

  return (
    <>
      {/* Subtle on-grid Hero scroll prompt (disappears once scrolling starts) */}
      <motion.div
        className="hero-scroll-cue"
        style={{ opacity: cueOpacity, pointerEvents: cueInteractive }}
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.9, delay: 1.1, ease: [0.22, 1, 0.36, 1] }}
      >
        <button
          type="button"
          className="hero-scroll-cue-btn"
          onClick={() => jumpToChapter(1)}
          aria-label={t.hero.scrollCue}
        >
          <span className="hero-scroll-cue-text">{t.hero.scrollCue}</span>
          <span className="hero-scroll-cue-line" aria-hidden="true">
            <span className="hero-scroll-cue-pulse" />
          </span>
        </button>
      </motion.div>

      {/* Desktop vertical chapter rail (01-06) */}
      <motion.nav
        className="chapter-rail"
        aria-label={t.rail.navAria}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.8, delay: 1.15 }}
      >
        <ol className="chapter-rail-list">
          {t.rail.chapters.map((ch, i) => {
            const isActive = i === activeIdx;
            return (
              <li key={ch.id} className={`chapter-rail-item${isActive ? ' is-active' : ''}`}>
                <button
                  type="button"
                  className="chapter-rail-btn"
                  onClick={() => jumpToChapter(i)}
                  aria-current={isActive ? 'step' : undefined}
                  aria-label={`${String(i + 1).padStart(2, '0')} — ${ch.label}`}
                >
                  <span className="chapter-rail-label">{ch.label}</span>
                  <span className="chapter-rail-tick" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ol>
      </motion.nav>

      {/* Mobile ultra-thin bottom progress hairline */}
      <div className="mobile-story-progress" aria-hidden="true">
        <motion.div className="mobile-story-progress-bar" style={{ scaleX: progressScale }} />
      </div>
    </>
  );
}
