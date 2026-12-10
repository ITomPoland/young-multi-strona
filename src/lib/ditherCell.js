// The size of one dither cell, in CSS pixels: the whole site's pixel grid (the WebGL dither in
// heroShaders, the boot screen and the DOM's dither reveals). index.html decides it first (the
// boot screen draws before any module loads) and leaves it on window.__ditherCell.
//  - a mouse screen: 2.7 CSS px
//  - a touch screen: 1.8 CSS px. A phone is ~375-430 CSS px wide, so 2.7 px cells gave the
//    picture only ~140 cells across (it read as 144p); 1.8 gives ~210-240. The render
//    resolution on phones starts high enough (AdaptiveQuality) to draw such a cell from >= 2.2
//    render pixels.
const coarse = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
export const DITHER_CELL = (typeof window !== 'undefined' && window.__ditherCell) || (coarse ? 1.8 : 2.7);
