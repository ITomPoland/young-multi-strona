// The layout grid (index.css tokens) in px, for things drawn outside CSS (canvas, WebGL):
// a hidden fixed probe resolves the clamp() tokens exactly as the page does.
//   { cols, margin, gutter, col, left, right, top, bottom, width, inkTop }
//   left/right/top/bottom: the safe area's edges in viewport px; col: one column's width
//   inkTop: the top of the header logo's mark (the header row's top line)
export function readGrid() {
  const probe = document.createElement('div');
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText =
    'position:fixed;visibility:hidden;pointer-events:none;' +
    'left:var(--grid-margin);right:var(--grid-margin);top:var(--safe-top);bottom:var(--safe-bottom);';
  const gut = document.createElement('div');
  gut.style.cssText = 'width:var(--grid-gutter);height:0;';
  probe.appendChild(gut);
  const ink = document.createElement('div');
  ink.setAttribute('aria-hidden', 'true');
  ink.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;left:0;width:0;height:0;top:var(--logo-ink-top);';
  document.body.appendChild(probe);
  document.body.appendChild(ink);
  const r = probe.getBoundingClientRect();
  const gutter = gut.getBoundingClientRect().width;
  const inkTop = ink.getBoundingClientRect().top;
  probe.remove();
  ink.remove();
  const cols = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--grid-cols'), 10) || 4;
  const width = r.right - r.left;
  return {
    cols,
    margin: r.left,
    gutter,
    col: (width - (cols - 1) * gutter) / cols,
    left: r.left,
    right: r.right,
    top: r.top,
    bottom: r.bottom,
    width,
    inkTop: Number.isFinite(inkTop) && inkTop > 0 && inkTop < r.top ? inkTop : r.top
  };
}

// x of a column's left edge (c = 0 .. cols) and the width of s columns with their gutters
export const colX = (g, c) => g.left + c * (g.col + g.gutter);
export const spanW = (g, s) => s * g.col + (s - 1) * g.gutter;
