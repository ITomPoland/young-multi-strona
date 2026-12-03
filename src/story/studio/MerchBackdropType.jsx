import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { MERCH } from '../story.config';
import { SHOWROOM_FLOOR_Y, DVD_CENTER_Z } from './showroomConfig';
import { inkBox, fitToWidth } from '../../lib/inkMetrics';
import { readGrid } from '../../lib/gridMetrics';

// =====================================================================
// S7: "LOST MEDIA" set wall to wall BEHIND the DVD box, in the scene (so the box really
// covers it, like Multi covers YOUNG MULTI in the hero). A faint plane a few metres behind
// the box, sized every frame to span the layout grid's margins at its depth, upright for
// the studio camera (which is rolled 180° down here). It comes up as the box settles and goes
// with the merch HUD.
// =====================================================================

const BEHIND = 2.6; // metres behind the box
const CANVAS_W = 2048;
const PAD = 0.06; // room above and below the letters, as a share of their height

const TEXT = 'LOST MEDIA';
const GHOSTS = 4; // outlined copies trailing each letter while it moves (the VHS smear)
const LAG = 0.07; // how far each copy lags behind the one before (of a letter's own move)
const STAGGER = 0.08;
const KEY = 'rgb(140, 217, 242)';
const clamp01 = (v) => Math.min(Math.max(v, 0), 1);
const easeOutQuart = (t) => 1 - (1 - t) ** 4;
const easeInCubic = (t) => t * t * t;

// Each line's INK exactly as wide as the canvas (its first letter's left edge on x = 0, its
// last letter's right edge on the canvas's right edge: the plane spans the grid's margins, so
// the letters do too); the canvas as tall as the letters (plus a little room), so nothing is
// cut at the top or bottom once they have landed. Each letter's x, for drawing them one by one
// (prefix widths keep the kerning).
// Wide screens: one line, wall to wall. Portrait / narrow screens: one line there would be a
// thin strip the box hides completely, so it is stacked, LOST over MEDIA, each line wall to
// wall: LOST rises above the box, MEDIA runs out below it. Stacked only while both lines fit
// between the header and the merch bar: on a near-square screen each wall-to-wall line is
// taller than the room above / below the box (LOST was cut by the screen's top edge, MEDIA
// hidden under the copy), and the one line reads better there.
const FONT = (px) => `700 ${px}px "Antonio", sans-serif`;
const STACK_MAX_ASPECT = 1.15;

// centerGap (stacked only, canvas px): the distance between the two lines' centres; the
// lines are set so the box covers the lower half of LOST and the upper half of MEDIA
function layoutType(canvas, stacked, centerGap = 0, apply = true) {
  const ctx = canvas.getContext('2d');
  const lines = (stacked ? ['LOST', 'MEDIA'] : [TEXT]).map((text) => {
    const size = fitToWidth(text, FONT, CANVAS_W);
    const ink = inkBox(text, FONT, size);
    ctx.font = FONT(size);
    const x0 = ink.left * size; // the pen, so the ink starts on x = 0
    return {
      text,
      size,
      font: FONT(size),
      asc: ink.asc * size,
      desc: ink.desc * size,
      xs: [...text].map((_, i) => x0 + ctx.measureText(text.slice(0, i)).width)
    };
  });
  // between the lines (ink to ink): a sliver at least, like the hero's YOUNG / MULTI; stacked
  // round the box, as far apart as its height
  const halves = stacked ? (lines[0].asc + lines[0].desc + lines[1].asc + lines[1].desc) / 2 : 0;
  const gap = stacked ? Math.max(lines[0].size * 0.06, centerGap - halves) : 0;
  const glyphH = lines.reduce((sum, l) => sum + l.asc + l.desc, 0) + gap * (lines.length - 1);
  const pad = glyphH * PAD;
  const h = Math.ceil(glyphH + 2 * pad);
  const chars = [];
  let y = pad;
  lines.forEach((l) => {
    const base = y + l.asc;
    [...l.text].forEach((ch, i) => chars.push({ ch, x: l.xs[i], base, font: l.font, top: y, bottom: base + l.desc }));
    y = base + l.desc + gap;
  });
  if (apply) {
    canvas.width = CANVAS_W; // (resizing clears it and resets the context)
    canvas.height = h;
  }
  return { h, chars, centerGap, stacked, stroke: Math.max(2, lines[0].size * 0.012) };
}

// the letters at in-progress pin and out-progress pout: each rises in from under its line's
// bottom edge (which masks it) after the one before, its outlined copies lagging behind it, and
// leaves upward the same way. Settled, it is just the solid line(s).
function drawType(canvas, L, pin, pout) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.lineWidth = L.stroke;
  const n = L.chars.length;
  const span = 1 + STAGGER * (n - 1) + LAG * GHOSTS;
  const local = (p, i, k) => clamp01(p * span - STAGGER * i - LAG * k);
  const yAt = (i, k) => {
    const a = easeOutQuart(local(pin, i, k));
    const b = easeInCubic(local(pout, i, k));
    return (1 - a) * L.h - b * L.h;
  };
  L.chars.forEach(({ ch, x, base, font, top, bottom }, i) => {
    if (ch === ' ') return;
    ctx.save();
    // each line is its own window: a letter rising in is masked by its line's bottom edge
    ctx.beginPath();
    ctx.rect(0, top - L.h * 0.02, canvas.width, bottom - top + L.h * 0.04);
    ctx.clip();
    ctx.font = font;
    const y0 = yAt(i, 0);
    // the trail: only while the letter moves, fading the further back
    for (let k = GHOSTS; k >= 1; k--) {
      const y = yAt(i, k);
      if (Math.abs(y - y0) < 0.5) continue;
      ctx.globalAlpha = 0.9 * (1 - k / (GHOSTS + 1));
      ctx.strokeStyle = KEY;
      ctx.strokeText(ch, x, base + y);
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(ch, x, base + y0);
    ctx.restore();
  });
  ctx.globalAlpha = 1;
}

const _camDir = new THREE.Vector3();
const _toPlane = new THREE.Vector3();

export default function MerchBackdropType({ state }) {
  const size = useThree((t) => t.size);
  const { mesh, tex, mat, canvas } = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = CANVAS_W;
    canvas.height = 2;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.NoColorSpace;
    tex.anisotropy = 8;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    mesh.rotation.z = Math.PI; // upright for the studio camera, rolled 180° in the showroom
    mesh.renderOrder = -1;
    mesh.visible = false;
    return { mesh, tex, mat, canvas };
  }, []);

  const cache = useMemo(
    () => ({ w: 0, h: 0, share: 0.94, aspect: 0.25, L: null, key: '', stacked: false, room: null, frame: 0 }),
    []
  );
  const portraitish = size.width / Math.max(size.height, 1) < STACK_MAX_ASPECT;

  // (re)set the letters: on a new screen shape, once the font is in, when stacked flips
  const relayout = useMemo(
    () => (stacked, centerGap = 0) => {
      cache.L = layoutType(canvas, stacked, centerGap);
      cache.stacked = stacked;
      cache.aspect = cache.L.h / CANVAS_W;
      cache.key = ''; // (redraw on the next frame)
      tex.dispose(); // (the canvas changed size: let three re-allocate the texture)
    },
    [canvas, tex, cache]
  );

  useEffect(() => {
    relayout(false);
    let live = true;
    document.fonts
      ?.load('700 200px "Antonio"')
      .then(() => live && relayout(cache.stacked, cache.L?.centerGap || 0))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [relayout, cache, portraitish]);

  useEffect(
    () => () => {
      tex.dispose();
      mat.dispose();
      mesh.geometry.dispose();
    },
    [tex, mat, mesh]
  );

  useFrame(() => {
    const s = state.current;
    const cam = s.studio?.camera;
    const j = s.studioJourney ?? 0;
    // in as the box settles, out with the merch HUD: the letters (and their trails) carry it
    const pin = clamp01((j - 0.8) / 0.18);
    const pout = clamp01(((s.vh ?? 0) - MERCH.uiOut[0]) / (MERCH.uiOut[1] - MERCH.uiOut[0]));
    mesh.visible = Boolean(s.studioOn && cam && cache.L && pin > 0 && pout < 1);
    if (!mesh.visible) return;
    // (a little brighter while it moves, so the trail reads; faint once it stands)
    // (stacked, most of it is behind the box: what shows round it is a little brighter)
    const rest = cache.stacked ? 0.3 : 0.22;
    mat.opacity = rest + 0.14 * Math.sin(Math.PI * pin) + 0.14 * Math.sin(Math.PI * pout);
    const key = `${pin.toFixed(3)}|${pout.toFixed(3)}`;
    if (key !== cache.key) {
      cache.key = key;
      drawType(canvas, cache.L, pin, pout);
      tex.needsUpdate = true;
    }
    // behind the box, on the camera's line of sight to it
    const boxY = SHOWROOM_FLOOR_Y - 0.2;
    mesh.position.set(0, boxY + 0.1, DVD_CENTER_Z - BEHIND);
    // width: the view's width at that depth, minus the grid's margins
    cam.getWorldDirection(_camDir);
    const depth = Math.max(_toPlane.copy(mesh.position).sub(cam.position).dot(_camDir), 0.1);
    const viewW = 2 * depth * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * cam.aspect;
    // the safe area's width as a share of the canvas (read from the page's own grid tokens)
    if (cache.w !== size.width || cache.h !== size.height) {
      const g = readGrid();
      cache.share = g.width / Math.max(size.width, 1);
      cache.top = g.top;
      cache.w = size.width;
      cache.h = size.height;
      cache.room = null;
    }
    // the room the letters may take: from under the header to the top of the merch bar
    // (looked up now and then: the bar moves in with the HUD)
    if (!cache.room || ++cache.frame % 20 === 0) {
      const bar = document.querySelector('.merch-bar')?.getBoundingClientRect();
      const bottom = bar && bar.height > 0 && bar.top > size.height * 0.4 ? bar.top : size.height * 0.88;
      cache.room = { top: cache.top ?? size.height * 0.08, bottom };
    }
    // stacked: LOST and MEDIA as far apart as the box is tall (on screen -> canvas px), if the
    // two lines then fit the room round the box's centre on screen
    let wantStacked = false;
    let gap = 0;
    if (portraitish && s.merchBoxFrac) {
      const pxPerCanvas = (cache.share * size.width) / CANVAS_W;
      gap = s.merchBoxFrac * size.height * 0.9 / pxPerCanvas;
      // (measuring sets text: only when the gap really changed)
      if (cache.fitGap === undefined || Math.abs(gap - cache.fitGap) > 6) {
        cache.fitGap = gap;
        cache.fitH = layoutType(canvas, true, gap, false).h;
      }
      const blockH = cache.fitH * pxPerCanvas;
      _toPlane.copy(mesh.position).project(cam);
      const cy = (1 - (_toPlane.y * 0.5 + 0.5)) * size.height;
      // (a little slack: the canvas carries its own padding round the ink)
      const slack = blockH * PAD * 0.8;
      wantStacked = cy - blockH / 2 + slack >= cache.room.top && cy + blockH / 2 - slack <= cache.room.bottom;
    }
    if (wantStacked !== cache.stacked) relayout(wantStacked, gap);
    else if (wantStacked && Math.abs(gap - (cache.L.centerGap || 0)) > 6) relayout(true, gap);
    const w = viewW * cache.share;
    mesh.scale.set(w, w * cache.aspect, 1);
  });

  return <primitive object={mesh} />;
}
