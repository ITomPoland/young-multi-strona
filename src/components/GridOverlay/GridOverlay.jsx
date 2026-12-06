import { useEffect, useState } from 'react';
import './GridOverlay.css';

// =====================================================================
// The layout grid, Figma-style, over the whole page (a design tool, not part of the site):
//  - always: measures the real header into --header-h (the top zone), so --safe-top /
//    --safe-bottom follow it on any screen, and the page's width without the scrollbar into
//    --page-w (--col is built on it)
//  - on demand: draws the zones (red), the safe area (dashed), the columns (cyan), the rows
//    (magenta, Shift+R hides them) and, with Shift+B, the 8px rhythm.
//    Toggle: Shift+G in dev, or ?grid in the address (any build).
// =====================================================================

function useHeaderZone() {
  useEffect(() => {
    const root = document.documentElement;
    let ro = null;
    let raf = 0;
    const attach = () => {
      const el = document.querySelector('.header-container');
      if (!el) {
        raf = requestAnimationFrame(attach);
        return;
      }
      const update = () => {
        root.style.setProperty('--header-h', `${Math.ceil(el.getBoundingClientRect().height)}px`);
        // the page's real width (100vw counts the scrollbar too): --col is built on it
        root.style.setProperty('--page-w', `${root.clientWidth}px`);
        // (the boot screen, index.html, waits for the real grid before it sets its display)
        window.dispatchEvent(new Event('grid:measured'));
      };
      update();
      ro = new ResizeObserver(update);
      ro.observe(el);
      ro.observe(root); // (its width changes when the scrollbar comes or goes)
      window.addEventListener('resize', update);
      window.visualViewport?.addEventListener('resize', update);
      ro.cleanup = () => {
        window.removeEventListener('resize', update);
        window.visualViewport?.removeEventListener('resize', update);
      };
    };
    attach();
    return () => {
      cancelAnimationFrame(raf);
      ro?.cleanup?.();
      ro?.disconnect();
    };
  }, []);
}

export default function GridOverlay() {
  useHeaderZone();
  const [on, setOn] = useState(() => typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('grid'));
  const [rhythm, setRhythm] = useState(false);
  const [cols, setCols] = useState(4);
  const [rows, setRows] = useState(8);
  const [showRows, setShowRows] = useState(true);
  const [desk, setDesk] = useState(true);

  useEffect(() => {
    const onKey = (e) => {
      if (!e.shiftKey || e.target?.tagName === 'INPUT' || e.target?.tagName === 'TEXTAREA') return;
      if ((e.key === 'G' || e.key === 'g') && (import.meta.env.DEV || on)) setOn((v) => !v);
      if ((e.key === 'B' || e.key === 'b') && on) setRhythm((v) => !v);
      if ((e.key === 'R' || e.key === 'r') && on) setShowRows((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [on]);

  // the column count lives in CSS (media queries): read it back for the labels
  useEffect(() => {
    if (!on) return undefined;
    const read = () => {
      const cs = getComputedStyle(document.documentElement);
      setCols(parseInt(cs.getPropertyValue('--grid-cols'), 10) || 4);
      setRows(parseInt(cs.getPropertyValue('--grid-rows'), 10) || 8);
      setDesk(window.matchMedia('(min-width: 1024px) and (hover: hover) and (pointer: fine)').matches);
    };
    read();
    window.addEventListener('resize', read);
    return () => window.removeEventListener('resize', read);
  }, [on]);

  if (!on) return null;
  return (
    <div className={`grid-overlay${rhythm ? ' has-rhythm' : ''}`} aria-hidden="true">
      <div className="grid-zone grid-zone--top">
        <span>NAVBAR · --header-h</span>
      </div>
      <div className="grid-gap grid-gap--top" />
      <div className="grid-safe">
        <div className="grid-cols">
          {Array.from({ length: cols }, (_, i) => (
            <div key={i} className="grid-col">
              <span>{i + 1}</span>
            </div>
          ))}
        </div>
        {showRows && (
          <div className="grid-rows">
            {Array.from({ length: rows }, (_, i) => (
              <div key={i} className="grid-row">
                <span>{String.fromCharCode(65 + i)}</span>
              </div>
            ))}
          </div>
        )}
        <span className="grid-safe-label">
          SAFE · {cols} COL × {rows} ROW
        </span>
      </div>
      <div className="grid-gap grid-gap--bottom" />
      {!desk && (
        <div className="grid-zone grid-zone--bottom">
          <span>TAPE · --tape-zone</span>
        </div>
      )}
      <div className="grid-margin grid-margin--l" />
      <div className="grid-margin grid-margin--r" />
    </div>
  );
}
