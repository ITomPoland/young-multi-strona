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

const TAPE_IN = [MERCH.uiIn[0] + 6, MERCH.uiIn[1]];

export default function MerchOverlay({ storyVh, state }) {
  const { t, lang } = useLanguage();
  // Keep the bar fully opaque for the entire tape-head entry & exit sweep (never a plain fade-in)
  const rootOpacity = useTransform(
    storyVh,
    [TAPE_IN[0] - 2, TAPE_IN[0], MERCH.uiOut[1], MERCH.uiOut[1] + 2],
    [0, 1, 1, 0]
  );
  const visibility = useTransform(rootOpacity, (o) => (o < 0.02 ? 'hidden' : 'visible'));
  const interactive = useTransform(storyVh, (v) =>
    v > TAPE_IN[0] + 4 && v < MERCH.uiOut[1] - 2 ? 'auto' : 'none'
  );
  // a tape head runs across each line of the bar and records it in; on the way out it wipes
  // them, leaving an echo for a moment (LOST MEDIA: a tape)
  const barRef = useRef(null);
  const ctrlRef = useRef(null);
  useTapeReveal(barRef, storyVh, { inRange: TAPE_IN, outRange: MERCH.uiOut, stagger: 0.3 });
  const [flipped, setFlipped] = useState(false);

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
    document.fonts?.ready.then(measure).catch(() => { });
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [state]);

  // leaving S7 (either way, or round the loop): the box goes back to its front
  useMotionValueEvent(storyVh, 'change', (v) => {
    const away = v < MERCH.uiIn[0] - 20 || v > ECHO.chan1[1]; // (after the TV has switched away from it)
    if (!away || !flipped) return;
    setFlipped(false);
    if (state?.current) {
      state.current.dvdFlip = 0;
    }
  });

  const toggleFlip = () => {
    setFlipped((prev) => {
      const next = !prev;
      soundCue('dvd-action', { action: 'flip', on: next });
      if (state?.current) {
        state.current.dvdFlip = next ? 1 : 0;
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
              {t.merch.limited} <span aria-hidden="true">↗︎</span>
            </motion.a>
          </Tape>
        </div>

        <motion.div ref={ctrlRef} className="merch-ctrl" style={{ pointerEvents: interactive }} role="group" aria-label={t.merch.ctrlAria}>
          <Tape>
            <button type="button" data-sfx="off" aria-pressed={flipped} className={`merch-btn${flipped ? ' is-on' : ''}`} onClick={toggleFlip}>
              {flipped ? t.merch.flipFront : t.merch.flipBack}
            </button>
          </Tape>
        </motion.div>

        <div className="story-sr-only">
          {lang === 'eng'
            ? LOST_MEDIA_OUT
              ? 'LOST MEDIA physical edition (20-track CD + booklet, Memory Therapy Centre). Out now (11.12.2026): from Red Alabaster (Intro) to 2015 (Outro), with CHROME BABY, Za każdym ra2em (feat. Jula), AK47 and Gdzie mój dom?.'
              : 'LOST MEDIA physical edition (20-track CD + booklet, Memory Therapy Centre). Revealed singles include Red Alabaster (Intro), Za każdym ra2em (feat. Jula), Gdzie mój dom?, AK47 and Power Up. Release date 11.12.2026.'
            : LOST_MEDIA_OUT
              ? 'Wydanie fizyczne LOST MEDIA (płyta CD 20 utworów + książeczka, Centrum Terapii Pamięci). Już jest (11.12.2026): od Red Alabaster (Intro) po 2015 (Outro), z CHROME BABY, Za każdym ra2em (feat. Jula), AK47 i Gdzie mój dom?.'
              : 'Wydanie fizyczne LOST MEDIA (płyta CD 20 utworów + książeczka, Centrum Terapii Pamięci). Ujawnione single: Red Alabaster (Intro), Za każdym ra2em (feat. Jula), Gdzie mój dom?, AK47 i Power Up. Premiera 11.12.2026.'}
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
              {t.merch.order} <span aria-hidden="true">↗︎</span>
            </motion.a>
          </Tape>
        </div>
      </div>
    </motion.section>
  );
}
