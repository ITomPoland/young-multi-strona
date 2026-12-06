import { forwardRef, useEffect, useRef, useSyncExternalStore } from 'react';
import { isSoundOn, subscribeSound, toggleSound, getSoundLevel } from '../../audio/sound';
import './SoundToggle.css';

// The sound switch, set like the VCR's on-screen display: DŹWIĘK and a tiny level meter fed by
// the master's AnalyserNode (the bars light with what you actually hear). Always in the header,
// between SHOP and the menu; M toggles it from anywhere. The meter is drawn straight into the
// DOM at ~20 fps and only while sound is on and the tab is visible (no React state per frame).
const BARS = 5;

const SoundToggle = forwardRef(function SoundToggle({ label }, ref) {
  const on = useSyncExternalStore(subscribeSound, isSoundOn, () => false);
  const barsRef = useRef(null);

  // the meter
  useEffect(() => {
    const bars = barsRef.current ? [...barsRef.current.children] : [];
    if (!on) {
      bars.forEach((b) => b.classList.remove('is-lit'));
      return undefined;
    }
    let raf = 0;
    let last = 0;
    let shown = -1;
    let peak = 0;
    const step = (now) => {
      raf = requestAnimationFrame(step);
      if (now - last < 50 || document.hidden) return;
      last = now;
      const lv = getSoundLevel();
      peak = Math.max(lv, peak * 0.8); // fall back slowly, like a VU's ballistics
      const n = Math.round(peak * BARS);
      if (n === shown) return;
      shown = n;
      bars.forEach((b, i) => b.classList.toggle('is-lit', i < n));
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [on]);

  // M: on / off from anywhere (not while typing, not with modifiers)
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'm' && e.key !== 'M') return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (document.getElementById('boot') || document.getElementById('root')?.inert) return;
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;
      toggleSound();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <button
      ref={ref}
      type="button"
      // (a constant className: ditherReveal removes dither-pre, a re-render must not bring it back)
      className="sound-toggle dither-pre"
      aria-pressed={on}
      aria-keyshortcuts="M"
      data-sfx="off"
      onClick={toggleSound}
    >
      <span className="sound-toggle__label">{label}</span>
      <span ref={barsRef} className="sound-toggle__meter" aria-hidden="true">
        {Array.from({ length: BARS }, (_, i) => (
          <i key={i} style={{ '--h': `${0.35 + (i / (BARS - 1)) * 0.65}` }} />
        ))}
      </span>
    </button>
  );
});

export default SoundToggle;
