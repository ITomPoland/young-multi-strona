import { useEffect, useRef, useState } from 'react';
import { motion, useMotionValueEvent, useTransform } from 'framer-motion';
import { MERCH, ECHO } from '../story.config';
import { LOST_MEDIA_PRODUCT } from '../../data/merch';
import { LOST_MEDIA_OUT } from '../../data/lostMedia';
import { useTapeReveal } from './scrubText';
import { Tape } from './TextMask';
import { useLanguage } from '../../i18n/LanguageContext';
import { soundCue } from '../../audio/sound';

// =====================================================================
// S7: LOST MEDIA, the boldest and the plainest chapter. The 3D box stands in the middle with
// "LOST MEDIA" wall to wall behind it (in the scene: studio/MerchBackdropType); the page
// itself is three small things on the safe area's bottom line: what it is (left), the
// controls for the box (middle), the price and the order link (right).
// =====================================================================

export default function MerchOverlay({ storyVh, state }) {
  const { t, lang } = useLanguage();
  // Delay HUD entry until the camera finishes leaving the Clinic so Merch never flashes over S6
  const rootOpacity = useTransform(
    storyVh,
    [MERCH.uiIn[0] + 22, MERCH.uiIn[0] + 32, MERCH.uiOut[1] - 4, MERCH.uiOut[1]],
    [0, 1, 1, 0]
  );
  const visibility = useTransform(rootOpacity, (o) => (o < 0.02 ? 'hidden' : 'visible'));
  const interactive = useTransform(storyVh, (v) =>
    v > MERCH.uiIn[0] + 24 && v < MERCH.uiOut[1] - 2 ? 'auto' : 'none'
  );
  // a tape head runs across each line of the bar and records it in; on the way out it wipes
  // them, leaving an echo for a moment (LOST MEDIA: a tape)
  const barRef = useRef(null);
  const ctrlRef = useRef(null);
  useTapeReveal(barRef, storyVh, { inRange: MERCH.uiIn, outRange: MERCH.uiOut, stagger: 0.3 });
  const [flipped, setFlipped] = useState(false);
  const [opened, setOpened] = useState(false);

  // Measure the real free vertical zone above the merch UI so Studio centers the 3D DVD box
  // cleanly without overlapping the description on small phones or short landscape screens.
  useEffect(() => {
    const barEl = barRef.current;
    if (!barEl || !state?.current) return undefined;
    const frame = barEl.closest('.story-sticky');
    if (!frame) return undefined;

    const measure = () => {
      const f = frame.getBoundingClientRect();
      const W = Math.max(f.width, 1);
      const H = Math.max(f.height, 1);
      const stacked = W <= H || W <= 580;
      const headerEl = document.querySelector('.header-container');
      const headerBot = headerEl ? Math.max(0, headerEl.getBoundingClientRect().bottom - f.top) : H * 0.1;
      const barR = barEl.getBoundingClientRect();
      const ctrlR = ctrlRef.current?.getBoundingClientRect();
      // When stacked, the whole bar spans the center; in landscape, only the center controls sit under the box
      const botPx = stacked ? barR.top - f.top : (ctrlR ? ctrlR.top : barR.top) - f.top;
      const y0 = Math.min(Math.max((headerBot + 14) / H, 0.09), 0.28);
      const y1 = Math.min(Math.max((botPx - 14) / H, y0 + 0.26), 0.9);
      state.current.merchBox = { y0, y1, stacked };
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(frame);
    ro.observe(barEl);
    const headerEl = document.querySelector('.header-container');
    if (headerEl) ro.observe(headerEl);
    window.addEventListener('resize', measure);
    document.fonts?.ready.then(measure).catch(() => {});
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [state]);

  // leaving S7 (either way, or round the loop): the box goes back to its front, closed
  useMotionValueEvent(storyVh, 'change', (v) => {
    const away = v < MERCH.uiIn[0] - 20 || v > ECHO.chan1[1]; // (after the TV has switched away from it)
    if (!away || (!flipped && !opened)) return;
    setFlipped(false);
    setOpened(false);
    if (state?.current) {
      state.current.dvdFlip = 0;
      state.current.dvdOpen = 0;
    }
  });

  const toggleFlip = () => {
    setFlipped((prev) => {
      const next = !prev;
      soundCue('dvd-action', { action: 'flip', on: next });
      if (state?.current) {
        state.current.dvdFlip = next ? 1 : 0;
        if (next) {
          state.current.dvdOpen = 0;
          setOpened(false);
        }
      }
      return next;
    });
  };

  const toggleOpen = () => {
    setOpened((prev) => {
      const next = !prev;
      soundCue('dvd-action', { action: 'open', on: next });
      if (state?.current) {
        state.current.dvdOpen = next ? 1 : 0;
        if (next) {
          state.current.dvdFlip = 0;
          setFlipped(false);
        }
      }
      return next;
    });
  };

  const p = LOST_MEDIA_PRODUCT;

  return (
    <motion.section className="story-merch" style={{ opacity: rootOpacity, visibility, pointerEvents: interactive }} aria-labelledby="merch-heading">
      <h2 id="merch-heading" className="story-sr-only">
        {p.title}
      </h2>

      <div ref={barRef} className="merch-bar">
        <div className="merch-info">
          <Tape>
            <span className="merch-presale">
              <span className="merch-dot" aria-hidden="true" />
              {t.merch.presale}
            </span>
          </Tape>
          <Tape>
            <span className="merch-desc">{t.merch.desc}</span>
          </Tape>
          <Tape>
            <motion.a
              className="merch-link"
              style={{ pointerEvents: interactive }}
              href={p.secondaryLink}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t.merch.limited} <span aria-hidden="true">↗</span>
            </motion.a>
          </Tape>
        </div>

        <motion.div ref={ctrlRef} className="merch-ctrl" style={{ pointerEvents: interactive }} role="group" aria-label={t.merch.ctrlAria}>
          <Tape>
            <button type="button" data-sfx="off" aria-pressed={flipped} className={`merch-btn${flipped ? ' is-on' : ''}`} onClick={toggleFlip}>
              {flipped ? t.merch.flipFront : t.merch.flipBack}
            </button>
          </Tape>
          <Tape>
            <button type="button" data-sfx="off" aria-pressed={opened} className={`merch-btn${opened ? ' is-on' : ''}`} onClick={toggleOpen}>
              {opened ? t.merch.openClose : t.merch.openBox}
            </button>
          </Tape>
        </motion.div>

        <div className="story-sr-only">
          {lang === 'eng'
            ? `LOST MEDIA physical edition (20-track CD + booklet, Memory Therapy Centre). Singles include Red Alabaster (Intro), Power Up, CHROME BABY, Za każdym ra2em (feat. Jula), Młody Manson, AK47 and Gdzie mój dom?. ${LOST_MEDIA_OUT ? 'Out now, released' : 'Release date'} 11.12.2026.`
            : `Wydanie fizyczne LOST MEDIA (płyta CD 20 utworów + książeczka, Centrum Terapii Pamięci). Single: Red Alabaster (Intro), Power Up, CHROME BABY, Za każdym ra2em (feat. Jula), Młody Manson, AK47 i Gdzie mój dom?. ${LOST_MEDIA_OUT ? 'Już jest, premiera' : 'Premiera'} 11.12.2026.`}
        </div>

        <div className="merch-buy">
          <Tape>
            <span className="merch-price">{t.merch.priceShort}</span>
          </Tape>
          <Tape>
            <motion.a
              className="merch-order"
              style={{ pointerEvents: interactive }}
              href={p.link}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t.merch.order} <span aria-hidden="true">↗</span>
            </motion.a>
          </Tape>
        </div>
      </div>
    </motion.section>
  );
}
