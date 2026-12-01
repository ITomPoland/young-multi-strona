import React, { useEffect, useRef, useState } from 'react';
import { motion, useMotionValueEvent, useTransform } from 'framer-motion';
import { ABOUT } from '../story.config';
import { useScanReveal } from './scrubText';
import { ScanLine } from './TextMask';
import { inkLeftEm } from '../../lib/inkMetrics';

// =====================================================================
// S6 hold: "o mnie", around Multi's head (it stays in the middle of the screen, its dots
// pouring into a shape per chapter: Studio / ABOUT.morph). The one symmetric chapter of the
// site: the head and its shapes are the headline (no big name competing with them), his real
// name small above, and under the head one sentence at a time, its words lighting up with the scroll
// (key words in the studio's turquoise). The numbers come in there last.
// Everything is scrubbed by the scroll (reversible). Third person (this is a fan site).
// =====================================================================

const CHAPTERS = [
  {
    index: '01',
    title: 'Początek',
    words: [
      'Chłopak z', ['Głubczyc,'], 'który zaczynał od gier. Ksywkę dał mu kanał', ['MultiGameplayGuy'],
      '— jeden z większych gamingowych na polskim YouTube.'
    ]
  },
  {
    index: '02',
    title: 'Nowa Fala',
    words: [
      'W 2017 debiut', ['„Nowa Fala”'], 'wskoczył prosto na', ['pierwsze miejsce OLiS.'],
      'Skok z YouTube’a do trapu podzielił ludzi. Zrobił swoje.'
    ]
  },
  {
    index: '03',
    title: 'Young Family',
    words: [
      'Zaczynał sam: zero kontaktów, mikrofon i internet. Dziś prowadzi', ['Young Family Label'],
      'i otworzył drzwi kolejnym twórcom z YouTube’a.'
    ]
  }
];

const STATS = [
  ['4', 'albumy'],
  ['2×', 'pierwsze miejsce OLiS'],
  ['2×', 'platyna'],
  ['2017', 'debiut']
];

// one word that lights up between a and b (story-vh)
function Word({ storyVh, a, b, hl, children }) {
  const opacity = useTransform(storyVh, [a, b], [0.13, 1]);
  return (
    <motion.span className={`about-word${hl ? ' is-key' : ''}`} style={{ opacity }}>
      {children}
    </motion.span>
  );
}

function Chapter({ storyVh, chapter, range }) {
  const [a, b] = range;
  const ref = useRef(null);
  // a scan line runs down it and lays it bare (as the head was scanned); on the way out it runs
  // on down and takes it away
  useScanReveal(ref, storyVh, { inRange: [a - 2, a + 12], outRange: [b - 13, b - 2] });
  const opacity = useTransform(storyVh, (v) => (v > a - 3 && v < b - 1 ? 1 : 0));
  // the words: split, each with its slot in the sweep. The sweep starts once the scan has laid
  // the text bare and its LAST word is fully lit a good beat (READ vh) before the scan takes the
  // chapter away: a sentence never leaves half-read
  const tokens = [];
  chapter.words.forEach((part) => {
    const key = Array.isArray(part);
    (key ? part[0] : part).split(' ').forEach((w) => w && tokens.push({ w, key }));
  });
  const READ = 18;
  const LIGHT = 4; // a word lights over this many word-steps
  const sweep0 = a + 8;
  const litBy = b - 13 - READ;
  const step = (litBy - sweep0) / (tokens.length - 1 + LIGHT);
  return (
    <motion.article ref={ref} className="about-chapter" style={{ opacity }}>
      <ScanLine />
      <header className="about-chapter-head">
        <span className="about-index">({chapter.index})</span>
        <span className="about-chapter-title">{chapter.title}</span>
      </header>
      <p className="about-text">
        {tokens.map((t, i) => (
          <React.Fragment key={i}>
            <Word storyVh={storyVh} a={sweep0 + i * step} b={sweep0 + (i + LIGHT) * step} hl={t.key}>
              {t.w}
            </Word>{' '}
          </React.Fragment>
        ))}
      </p>
    </motion.article>
  );
}

export default function AboutOverlay({ storyVh, state }) {
  const rootOpacity = useTransform(storyVh, [ABOUT.intro[0], ABOUT.intro[0] + 8, ABOUT.out[0], ABOUT.out[1]], [0, 1, 1, 0]);
  const nameRef = useRef(null);
  const realnameRowRef = useRef(null);
  const storyRef = useRef(null);
  const statsRef = useRef(null);
  useScanReveal(nameRef, storyVh, { inRange: [ABOUT.intro[0], ABOUT.intro[0] + 10], outRange: ABOUT.out });
  // (the numbers after the last sentence has gone)
  useScanReveal(statsRef, storyVh, { inRange: [ABOUT.stats[0] + 2, ABOUT.stats[0] + 16], outRange: ABOUT.out });
  const [active, setActive] = useState(() => ABOUT.chapterAt(storyVh.get()));
  useMotionValueEvent(storyVh, 'change', (v) => {
    const c = ABOUT.chapterAt(v);
    setActive((prev) => (prev === c ? prev : c));
  });

  // Measure the real free vertical zone between "Michał Rychlik" (top) and the bio/stats (bottom)
  // so Studio frames Multi's head and morphing shapes dead-center without overlapping text.
  useEffect(() => {
    const storyEl = storyRef.current;
    if (!storyEl || !state?.current) return undefined;
    const frame = storyEl.closest('.story-sticky');
    if (!frame) return undefined;

    const measure = () => {
      const f = frame.getBoundingClientRect();
      const H = Math.max(f.height, 1);
      const rnR = realnameRowRef.current?.getBoundingClientRect();
      const stR = storyEl.getBoundingClientRect();
      const statsR = statsRef.current?.getBoundingClientRect();
      const topPx = rnR ? rnR.bottom - f.top : H * 0.14;
      const botPx = statsR ? Math.min(stR.top, statsR.top) - f.top : stR.top - f.top;
      const y0 = Math.min(Math.max((topPx + 14) / H, 0.12), 0.34);
      const y1 = Math.min(Math.max((botPx - 14) / H, y0 + 0.28), 0.86);
      state.current.aboutBox = { y0, y1 };
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(frame);
    ro.observe(storyEl);
    if (realnameRowRef.current) ro.observe(realnameRowRef.current);
    if (statsRef.current) ro.observe(statsRef.current);
    window.addEventListener('resize', measure);
    document.fonts?.ready.then(measure).catch(() => {});
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [state]);

  return (
    <motion.section className="story-about" style={{ opacity: rootOpacity }} aria-labelledby="about-heading">
      <h2 id="about-heading" className="story-sr-only">
        O mnie: Young Multi
      </h2>

      <p ref={realnameRowRef} className="about-realname">
        <span ref={nameRef} className="about-realname-in">
          Michał Rychlik
          <ScanLine />
        </span>
      </p>

      <div ref={storyRef} className="about-story">
        {CHAPTERS.map((c, i) => (
          <Chapter key={c.index} storyVh={storyVh} chapter={c} range={ABOUT.chapters[i]} />
        ))}
        <div ref={statsRef} className="about-stats">
          {STATS.map(([n, label]) => (
            <div className="about-stat" key={label}>
              <span className="about-stat-n" style={{ marginLeft: `${inkLeftEm(n)}em` }}>
                {n}
              </span>
              <span className="about-stat-label">{label}</span>
            </div>
          ))}
          <ScanLine />
        </div>
      </div>

      <span className="about-count" aria-hidden="true">
        ({String(Math.max(active, 0) + 1).padStart(2, '0')} / 03)
      </span>
    </motion.section>
  );
}
