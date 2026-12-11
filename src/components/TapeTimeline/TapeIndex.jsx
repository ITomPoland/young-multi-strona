// The chapter index on touch screens: a teletext page (the look of S8's P100 KONTAKT, tv/teletext):
// the page header with its clock, a blue band with the title, the chapters as index lines with
// their tape counter for a page number, the Fastext keys at the bottom. Every line a target of
// at least 44 px. A real dialog: focus moves in and back, Escape closes, the page holds still.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { lockScroll, unlockScroll } from '../../lib/scrollLock';
import { TAPE_CHAPTERS, chapterCode, chapterIndexAt, timecode } from '../../lib/tapeClock';
import { useLanguage } from '../../i18n/LanguageContext';

const clock = () => {
  const d = new Date();
  return [d.getHours(), d.getMinutes(), d.getSeconds()].map((v) => String(v).padStart(2, '0')).join(':');
};

export default function TapeIndex({ shown, onPick, onClose, returnFocus }) {
  const { t } = useLanguage();
  const rail = t.rail;
  const current = chapterIndexAt(shown);
  const [now, setNow] = useState(clock);
  const rootRef = useRef(null);

  useEffect(() => {
    const id = setInterval(() => setNow(clock()), 1000);
    return () => clearInterval(id);
  }, []);

  // the page holds still under it; focus comes in (on the chapter you are in) and goes back
  useEffect(() => {
    lockScroll();
    const back = returnFocus?.current;
    rootRef.current?.querySelector('[aria-current]')?.focus({ preventScroll: true });
    return () => {
      unlockScroll();
      back?.focus({ preventScroll: true });
    };
  }, [returnFocus]);

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key !== 'Tab') return;
    // focus stays inside
    const items = [...rootRef.current.querySelectorAll('button')];
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  // (on the page itself, over the header: the timeline's own layer sits under it)
  return createPortal(
    <div ref={rootRef} className="ttx-index" role="dialog" aria-modal="true" aria-labelledby="ttx-index-title" onKeyDown={onKeyDown}>
      <div className="ttx-page">
        <p className="ttx-top" aria-hidden="true">
          <span className="ttx-w">P200</span>
          <span className="ttx-c">YFL·TXT</span>
          <span className="ttx-y">{now}</span>
        </p>
        <h2 id="ttx-index-title" className="ttx-band">
          {rail.indexTitle}
        </h2>
        <p className="ttx-now">
          <span className="ttx-c">{rail.indexNow}</span> {timecode(shown)} · {rail.chapters[current].label}
        </p>
        <nav aria-label={rail.navAria}>
          <ol className="ttx-list">
            {TAPE_CHAPTERS.map((c, i) => (
              <li key={c.id}>
                <button
                  type="button"
                  className="ttx-item"
                  aria-current={i === current ? 'step' : undefined}
                  onClick={() => onPick(i)}
                >
                  <span className="ttx-code" aria-hidden="true">
                    {chapterCode(i).slice(2)}
                  </span>
                  <span className="ttx-label">{rail.chapters[i].label}</span>
                  <span className="ttx-dots" aria-hidden="true" />
                  <span className="ttx-page-no">{timecode(c.seek)}</span>
                </button>
              </li>
            ))}
          </ol>
        </nav>
        <div className="ttx-fastext">
          <button type="button" className="ttx-key ttx-key--red" onClick={() => onPick(0)}>
            ◀︎◀︎ {rail.indexStart}
          </button>
          <button type="button" className="ttx-key ttx-key--cyan" onClick={onClose}>
            {rail.close}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
