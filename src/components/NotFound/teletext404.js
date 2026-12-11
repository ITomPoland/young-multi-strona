// P404 Teletext page rendered into a CanvasTexture for the 3D CRT TV on the 404 route.
import { TTX_W, TTX_H } from '../../story/tv/teletext';

const C = {
  black: '#05070a',
  red: '#ff3b3b',
  green: '#3dff6e',
  yellow: '#ffe83d',
  blue: '#2a3dff',
  magenta: '#ff47e6',
  cyan: '#3dfff2',
  white: '#f2f6f8'
};

export const TTX404_ACTIONS = {
  home: { internal: true },
  ig: { href: 'https://www.instagram.com/youngmulti/' },
  yt: { href: 'https://www.youtube.com/channel/UCiP6-9NHJ36BCxUWL-gNKYg' },
  sp: { href: 'https://open.spotify.com/artist/5CkZIA3WpaEFxp0wSjMzRI' },
  shop: { href: 'https://sklep.yfl.pl/' },
  lang: { toggleLang: true }
};

const COPY = {
  pl: {
    topLabel: 'BŁĄD 404',
    banner: '404 · BRAK SYGNAŁU',
    bannerShort: '404 BRAK SYGNAŁU',
    sub1: 'NIE MA TAKIEJ STRONY',
    sub2: 'KANAŁ POZA ZASIĘGIEM YFL·TXT',
    homeCta: '▶︎ [P100] WRACAJ DO BAZY',
    homeCtaShort: '▶︎ P100 DO BAZY',
    fastextHome: 'START',
    fastextShop: 'SKLEP',
    langToggle: '[ENG]',
    footer: 'LOST MEDIA · YOUNG FAMILY LABEL'
  },
  eng: {
    topLabel: 'ERR 404',
    banner: '404 · NO SIGNAL',
    bannerShort: '404 · NO SIGNAL',
    sub1: 'PAGE NOT FOUND',
    sub2: 'CHANNEL OUT OF RANGE · YFL·TXT',
    homeCta: '▶︎ [P100] RETURN TO BASE',
    homeCtaShort: '▶︎ P100 GO HOME',
    fastextHome: 'HOME',
    fastextShop: 'SHOP',
    langToggle: '[PL]',
    footer: 'LOST MEDIA · YOUNG FAMILY LABEL'
  }
};

function layout(narrow, clock, pageNo = 'P404', lang = 'pl') {
  const tx = COPY[lang] || COPY.pl;
  const cols = narrow ? 24 : 40;
  const rows = narrow ? 18 : 22;
  const L = [];
  const dots = (label, page, width) =>
    label + ' ' + '.'.repeat(Math.max(1, width - label.length - page.length - 2)) + ' ' + page;

  if (!narrow) {
    L.push({
      r: 0,
      h: 1,
      cells: [
        { c: 1, text: pageNo, fg: C.white },
        { c: 7, text: 'YFL·TXT', fg: C.cyan },
        { c: 15, text: tx.topLabel, fg: C.red },
        { c: 24, text: tx.langToggle, fg: C.cyan, action: 'lang' },
        { c: 31, text: clock, fg: C.yellow }
      ]
    });
    L.push({
      r: 2,
      h: 2,
      bg: C.red,
      cells: [{ c: 2, text: tx.banner, fg: C.white }]
    });
    L.push({ r: 5, h: 1, cells: [{ c: 2, text: tx.sub1, fg: C.yellow }] });
    L.push({ r: 6, h: 1, cells: [{ c: 2, text: tx.sub2, fg: C.cyan }] });
    L.push({
      r: 8,
      h: 2,
      bg: C.blue,
      cells: [{ c: 2, w: 36, text: tx.homeCta, fg: C.yellow, action: 'home' }]
    });
    L.push({ r: 12, h: 1, cells: [{ c: 2, text: dots('INSTAGRAM', '101', 36), fg: C.white, action: 'ig' }] });
    L.push({ r: 13, h: 1, cells: [{ c: 2, text: dots('YOUTUBE', '102', 36), fg: C.white, action: 'yt' }] });
    L.push({ r: 14, h: 1, cells: [{ c: 2, text: dots('SPOTIFY', '103', 36), fg: C.white, action: 'sp' }] });
    L.push({ r: 15, h: 1, cells: [{ c: 2, text: dots('SKLEP.YFL.PL', '104', 36), fg: C.white, action: 'shop' }] });
    L.push({ r: 18, h: 1, cells: [{ c: 2, text: tx.footer, fg: C.magenta }] });
    L.push({
      r: 20,
      h: 1,
      fastext: true,
      cells: [
        { c: 0, w: 10, text: tx.fastextHome, bg: C.red, fg: C.black, action: 'home' },
        { c: 10, w: 10, text: 'IG', bg: C.green, fg: C.black, action: 'ig' },
        { c: 20, w: 10, text: 'YT', bg: C.yellow, fg: C.black, action: 'yt' },
        { c: 30, w: 10, text: tx.fastextShop, bg: C.cyan, fg: C.black, action: 'shop' }
      ]
    });
  } else {
    L.push({
      r: 0,
      h: 1,
      cells: [
        { c: 1, text: pageNo, fg: C.white },
        { c: 6, text: 'YFL', fg: C.cyan },
        { c: 10, text: tx.langToggle, fg: C.cyan, action: 'lang' },
        { c: 15, text: clock, fg: C.yellow }
      ]
    });
    L.push({
      r: 2,
      h: 2,
      bg: C.red,
      cells: [{ c: 1, text: tx.bannerShort, fg: C.white }]
    });
    L.push({ r: 5, h: 1, cells: [{ c: 1, text: tx.sub1, fg: C.yellow }] });
    L.push({
      r: 7,
      h: 2,
      bg: C.blue,
      cells: [{ c: 1, w: 22, text: tx.homeCtaShort, fg: C.yellow, action: 'home' }]
    });
    L.push({ r: 11, h: 1, cells: [{ c: 1, text: dots('INSTAGRAM', '101', 22), fg: C.white, action: 'ig' }] });
    L.push({ r: 12, h: 1, cells: [{ c: 1, text: dots('YOUTUBE', '102', 22), fg: C.white, action: 'yt' }] });
    L.push({ r: 13, h: 1, cells: [{ c: 1, text: dots('SPOTIFY', '103', 22), fg: C.white, action: 'sp' }] });
    L.push({ r: 14, h: 1, cells: [{ c: 1, text: dots('SKLEP.YFL.PL', '104', 22), fg: C.white, action: 'shop' }] });
    L.push({
      r: 17,
      h: 1,
      fastext: true,
      cells: [
        { c: 0, w: 6, text: tx.fastextHome, bg: C.red, fg: C.black, action: 'home' },
        { c: 6, w: 6, text: 'IG', bg: C.green, fg: C.black, action: 'ig' },
        { c: 12, w: 6, text: 'YT', bg: C.yellow, fg: C.black, action: 'yt' },
        { c: 18, w: 6, text: tx.fastextShop, bg: C.cyan, fg: C.black, action: 'shop' }
      ]
    });
  }

  return { cols, rows, lines: L };
}

function actionRects(page) {
  const out = [];
  for (const line of page.lines) {
    for (const cell of line.cells) {
      if (!cell.action) continue;
      const w = cell.w ?? [...cell.text].length;
      out.push({ action: cell.action, c0: cell.c, c1: cell.c + w, r0: line.r, r1: line.r + line.h });
    }
  }
  return out;
}

export function createTeletext404() {
  const canvas = document.createElement('canvas');
  canvas.width = TTX_W;
  canvas.height = TTX_H;
  const ctx = canvas.getContext('2d');
  let page = layout(false, '--:--:--', 'P404', 'pl');
  let rects = actionRects(page);

  const draw = ({ narrow, clock, hover, build = 1, lang = 'pl' }) => {
    const found = build >= 0.25;
    const pageNo = found ? 'P404' : `P${String(100 + ((Math.floor(build * 180) * 37) % 899)).padStart(3, '0')}`;
    page = layout(narrow, clock, pageNo, lang);
    rects = actionRects(page);
    const shown = found ? ((build - 0.25) / 0.75) * page.rows : 0;
    const cw = TTX_W / page.cols;
    const ch = TTX_H / page.rows;
    ctx.fillStyle = C.black;
    ctx.fillRect(0, 0, TTX_W, TTX_H);
    ctx.textBaseline = 'alphabetic';

    for (const line of page.lines) {
      if (line.r > 0 && line.r > shown) continue;
      const y0 = line.r * ch;
      const hh = line.h * ch;
      if (line.bg) {
        ctx.fillStyle = line.bg;
        ctx.fillRect(0, y0, TTX_W, hh);
      }
      for (const cell of line.cells) {
        const chars = [...cell.text];
        const w = cell.w ?? chars.length;
        const isHover = hover && cell.action === hover;
        let fg = cell.fg;
        if (cell.bg || isHover) {
          ctx.fillStyle = isHover ? (cell.bg ? C.white : fg) : cell.bg;
          ctx.fillRect(cell.c * cw, y0, w * cw, hh);
          fg = isHover ? C.black : cell.fg;
        }
        const size = ch * 1.18;
        ctx.font = `${size.toFixed(1)}px "VT323", "Courier New", monospace`;
        const off = cell.w && line.fastext ? Math.floor((w - chars.length) / 2) : 0;
        ctx.fillStyle = fg;
        for (let i = 0; i < chars.length; i++) {
          const gw = ctx.measureText(chars[i]).width || size * 0.5;
          const sx = (cw * 0.92) / gw;
          ctx.save();
          ctx.translate((cell.c + off + i) * cw + cw * 0.04, y0 + hh - ch * 0.2 * line.h);
          ctx.scale(Math.min(sx, 2.2), line.h);
          ctx.fillText(chars[i], 0, 0);
          ctx.restore();
        }
      }
    }
  };

  const hitTest = (u, v) => {
    const c = u * page.cols;
    const r = v * page.rows;
    for (const q of rects) {
      const padX = q.action === 'lang' ? 0.6 : 0;
      const padY = q.action === 'lang' ? 0.45 : 0;
      if (c >= q.c0 - padX && c < q.c1 + padX && r >= q.r0 - padY && r < q.r1 + padY) return q.action;
    }
    return null;
  };

  return { canvas, draw, hitTest };
}
