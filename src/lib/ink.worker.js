// lib/inkMetrics' big scans, ahead of time (see preloadInk there): the page's web fonts loaded
// here too, each text drawn and scanned by the same code as on the page (lib/inkScan) on an
// OffscreenCanvas. One request at a time, in the order they came.
import { measureInk, primaryFontLoaded, absoluteSrc } from './inkScan';

const canvas = new OffscreenCanvas(1, 1);
const ctx = canvas.getContext('2d', { willReadFrequently: true });
let fontsIn = Promise.resolve();
let queue = Promise.resolve();

// the @font-face rules of a cross-origin stylesheet (Google Fonts: the page cannot read its
// rules, so it sends the URL), from its text
function parseFaces(css, base) {
  const out = [];
  for (const [blk] of css.matchAll(/@font-face\s*{[^}]*}/g)) {
    const get = (p) => new RegExp(`(?:^|[;{\\s])${p}\\s*:\\s*([^;}]+)`).exec(blk)?.[1].trim();
    const family = get('font-family');
    const src = get('src');
    if (!family || !src) continue;
    out.push({
      family: family.replace(/^["']|["']$/g, ''),
      src: absoluteSrc(src, base),
      weight: get('font-weight'),
      style: get('font-style'),
      unicodeRange: get('unicode-range')
    });
  }
  return out;
}

async function addFonts({ faces, css }) {
  const all = [...faces];
  for (const href of css) {
    try {
      const res = await fetch(href);
      if (res.ok) all.push(...parseFaces(await res.text(), href));
    } catch {
      /* that sheet's families stay unloaded: their requests come back empty */
    }
  }
  for (const f of all) {
    const desc = {};
    if (f.weight) desc.weight = f.weight;
    if (f.style) desc.style = f.style;
    if (f.unicodeRange) desc.unicodeRange = f.unicodeRange;
    try {
      self.fonts.add(new FontFace(f.family, f.src, desc));
    } catch {
      /* (a face the browser cannot take) */
    }
  }
}

async function scan({ id, key, text, decl, size, hash }) {
  try {
    await fontsIn;
    // only the faces this text needs (unicode-range subsets), as the page loads them
    await self.fonts.load(decl, text);
    if (!primaryFontLoaded(self.fonts, decl)) return self.postMessage({ id });
    const r = measureInk(canvas, ctx, decl, text, size, hash);
    canvas.width = canvas.height = 1;
    self.postMessage(hash ? { id, key, out: r.out, sum: r.sum } : { id, key, out: r });
  } catch {
    self.postMessage({ id }); // (the page measures it itself)
  }
}

self.onmessage = ({ data }) => {
  if (data.fonts) fontsIn = addFonts(data.fonts);
  else queue = queue.then(() => scan(data));
};
