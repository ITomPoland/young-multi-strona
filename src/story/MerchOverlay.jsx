import React, { useRef, useState } from 'react';
import { motion, useMotionValueEvent, useTransform } from 'framer-motion';
import { MERCH, ECHO } from './story.config';
import { LOST_MEDIA_PRODUCT } from '../data/merch';
import { useTapeReveal } from './scrubText';
import { Tape } from './TextMask';

// =====================================================================
// S7: LOST MEDIA, the boldest and the plainest chapter. The 3D box stands in the middle with
// "LOST MEDIA" wall to wall behind it (in the scene: studio/MerchBackdropType); the page
// itself is three small things on the safe area's bottom line: what it is (left), the
// controls for the box (middle), the price and the order link (right).
// =====================================================================

export default function MerchOverlay({ storyVh, state }) {
  const rootOpacity = useTransform(
    storyVh,
    [MERCH.uiIn[0] - 2, MERCH.uiIn[0], MERCH.uiOut[1] - 2, MERCH.uiOut[1]],
    [0, 1, 1, 0]
  );
  const interactive = useTransform(storyVh, (v) =>
    v > MERCH.uiIn[0] + 4 && v < MERCH.uiOut[1] - 2 ? 'auto' : 'none'
  );
  // a tape head runs across each line of the bar and records it in; on the way out it wipes
  // them, leaving an echo for a moment (LOST MEDIA: a tape)
  const barRef = useRef(null);
  useTapeReveal(barRef, storyVh, { inRange: MERCH.uiIn, outRange: MERCH.uiOut, stagger: 0.3 });
  const [flipped, setFlipped] = useState(false);
  const [opened, setOpened] = useState(false);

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
    <motion.section className="story-merch" style={{ opacity: rootOpacity }} aria-labelledby="merch-heading">
      <h2 id="merch-heading" className="story-sr-only">
        {p.title}
      </h2>

      <div ref={barRef} className="merch-bar">
        <div className="merch-info">
          <Tape>
            <span className="merch-presale">
              <span className="merch-dot" aria-hidden="true" />
              {p.presale}
            </span>
          </Tape>
          <Tape>
            <span className="merch-desc">{p.desc}</span>
          </Tape>
          <Tape>
            <motion.a
              className="merch-link"
              style={{ pointerEvents: interactive }}
              href={p.secondaryLink}
              target="_blank"
              rel="noopener noreferrer"
            >
              {p.limited} <span aria-hidden="true">↗</span>
            </motion.a>
          </Tape>
        </div>

        <motion.div className="merch-ctrl" style={{ pointerEvents: interactive }} role="group" aria-label="Pudełko 3D">
          <Tape>
            <button type="button" className={`merch-btn${flipped ? ' is-on' : ''}`} onClick={toggleFlip}>
              {flipped ? 'Przód' : 'Obróć'}
            </button>
          </Tape>
          <Tape>
            <button type="button" className={`merch-btn${opened ? ' is-on' : ''}`} onClick={toggleOpen}>
              {opened ? 'Zamknij' : 'Otwórz'}
            </button>
          </Tape>
        </motion.div>

        <div className="merch-buy">
          <Tape>
            <span className="merch-price">{p.priceShort}</span>
          </Tape>
          <Tape>
            <motion.a
              className="merch-order"
              style={{ pointerEvents: interactive }}
              href={p.link}
              target="_blank"
              rel="noopener noreferrer"
            >
              Zamów <span aria-hidden="true">↗</span>
            </motion.a>
          </Tape>
        </div>
      </div>
    </motion.section>
  );
}
