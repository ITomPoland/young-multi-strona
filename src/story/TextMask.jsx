import React from 'react';
import { PIXEL_STEPS } from './scrubText';

// The markup for scrubText.js.

// a title as letters (S3 debris)
export function Chars({ text }) {
  return [...text].map((ch, i) => (
    <span key={i} className="debris-ch" data-ch="">
      {ch === ' ' ? ' ' : ch}
    </span>
  ));
}

// one line the tape head records (S7)
export function Tape({ className = '', children }) {
  return (
    <span className={`tape ${className}`} data-tape="">
      {children}
      <span className="tape-head" data-head="" aria-hidden="true" />
    </span>
  );
}

// the scan line (S6): put it inside the element useScanReveal runs on
export function ScanLine() {
  return <span className="scan-line" data-scan="" aria-hidden="true" />;
}

// the pixelate filters usePixelReveal steps through (one per block size). The classic SVG
// trick: sample a dot every n px, then grow each dot into an n x n block.
export function PixelFilters() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" focusable="false">
      <defs>
        {PIXEL_STEPS.map((n) => (
          <filter key={n} id={`px-${n}`} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
            <feFlood x={Math.floor(n / 2) - 1} y={Math.floor(n / 2) - 1} width="2" height="2" />
            <feComposite width={n} height={n} />
            <feTile result="dots" />
            <feComposite in="SourceGraphic" in2="dots" operator="in" />
            <feMorphology operator="dilate" radius={n / 2} />
          </filter>
        ))}
      </defs>
    </svg>
  );
}
