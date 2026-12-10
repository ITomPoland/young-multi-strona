import { useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { CHAPTER_RANGES, BEATS, chapterProgress, heroTr, crackFront, burstClock, albumFocus, ALBUM_SPACING, ALBUM_RISE, ORBIT_START_VH, whipEase, spinCarry, towerPull, REVEAL, MERCH, ECHO, echoWorldVh } from './story.config';
import { PHOTO, TOWER } from './world/calibration';
import { REST_SIZE, heroTileAt } from './storyThree';
import { isReducedMotion } from '../lib/reducedMotion';
import { getJumpEpoch } from '../lib/scrollLock';

// =====================================================================
// The director turns ONE number (scroll position in story-vh) into everything:
// camera pose + lens, crack front, burst clock (speed ramp that never stops), the burst
// pulse, the hero tile's flight and the pixel-locked pose next to the DOM text.
// Timings live in story.config (BEATS). Runs first every frame.
// =====================================================================

const clamp01 = (v) => Math.min(Math.max(v, 0), 1);
const smooth = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeInCubic = (t) => t * t * t;
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

// Lens: the view window over the photo plane (in pixels around the principal point).
// zoom = 1 + offsetY = principal->photo centre reproduces the hero's CSS "cover" crop 1:1.
function applyLens(camera, aspect, offsetYpx, zoom = 1) {
  const photoAspect = PHOTO.width / PHOTO.height;
  let halfW;
  let halfH;
  if (aspect <= photoAspect) {
    halfH = PHOTO.height / 2;
    halfW = halfH * aspect;
  } else {
    halfW = PHOTO.width / 2;
    halfH = halfW / aspect;
  }
  halfW /= zoom;
  halfH /= zoom;
  const cxOff = PHOTO.width / 2 - PHOTO.cx;
  const near = camera.near;
  const k = near / PHOTO.f;
  const left = (cxOff - halfW) * k;
  const right = (cxOff + halfW) * k;
  const top = (offsetYpx + halfH) * k;
  const bottom = (offsetYpx - halfH) * k;
  camera.projectionMatrix.makePerspective(left, right, top, bottom, near, camera.far);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  return { left: left / near, right: right / near, top: top / near, bottom: bottom / near };
}

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _basePos = new THREE.Vector3();
const _baseQuat = new THREE.Quaternion();
const _tilePos = new THREE.Vector3();
const _tileQuat = new THREE.Quaternion();
const _lockPos = new THREE.Vector3();
const _lockQuat = new THREE.Quaternion();
const _endPos = new THREE.Vector3();
const _endQuat = new THREE.Quaternion();

export default function StoryDirector({ storyVh, state }) {
  const { camera, size, scene, gl } = useThree();

  useEffect(() => {
    camera.near = 0.03;
    camera.far = 60;
    if (import.meta.env.DEV) window.__story = { state: state.current, camera, scene, gl };
    const onMove = (e) => {
      // (touch screens: the compatibility mousemove after a tap is not a cursor)
      if (state.current.touch) return;
      state.current.pointer.x = THREE.MathUtils.clamp((e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1, -1, 1);
      state.current.pointer.y = THREE.MathUtils.clamp(-((e.clientY / Math.max(window.innerHeight, 1)) * 2 - 1), -1, 1);
      state.current.pointerActive = true;
    };
    const onLeave = () => {
      state.current.pointer.x = 0;
      state.current.pointer.y = 0;
      state.current.pointerActive = false;
    };
    window.addEventListener('mousemove', onMove, { passive: true });
    document.documentElement.addEventListener('mouseleave', onLeave, { passive: true });
    window.addEventListener('blur', onLeave, { passive: true });
    return () => {
      window.removeEventListener('mousemove', onMove);
      document.documentElement.removeEventListener('mouseleave', onLeave);
      window.removeEventListener('blur', onLeave);
    };
  }, [camera, scene, state, gl]);

  useFrame((frame, dt) => {
    const s = state.current;
    // two clocks: the real scroll (studio, merch, the TV echo) and the WORLD's (the room, the
    // hero, the tower). They are the same up to ECHO.seam; then the world holds the hero frame
    // for the TV's last channel and plays S1 again after ECHO.loop (story.config: echoWorldVh).
    const vhReal = storyVh.get();
    const vh = echoWorldVh(vhReal);
    // a jump (tape seek, the menu, the chapter rail): for a few frames every spring snaps to
    // where the page now is (the scroll lands a frame or two after jumpTo). Without it the
    // scenes flew in from where the page was: the head rushing at the camera after a seek.
    const ep = getJumpEpoch();
    if (ep !== s.jumpEpoch) {
      s.jumpEpoch = ep;
      s.jumpSnap = 4;
    } else if (s.jumpSnap > 0) s.jumpSnap--;
    const snapping = s.jumpSnap > 0;
    // scroll velocity (vh / s), smoothed: drives the secondary motion out at the tower
    const dts = Math.min(Math.max(dt, 1 / 240), 0.1);
    // a stalled frame (a hitch: the scroll ran on meanwhile) is not a burst of speed: it would
    // flash the speed effects (wider lens, glitching covers) for nothing. Nor is the world's
    // clock jumping back to the first room at the TV seam.
    const stalled = dt > 0.1 || (s.wvh !== undefined && Math.abs(vh - s.wvh) > 40);
    const rawVel = s.wvh === undefined || stalled ? s.vel ?? 0 : THREE.MathUtils.clamp((vh - s.wvh) / dts, -600, 600);
    s.vel = snapping ? 0 : (s.vel ?? 0) + (rawVel - (s.vel ?? 0)) * (1 - Math.exp(-dts * 7));
    // (dev: the tower bench switches the speed effects off, quality/bench.js)
    if (import.meta.env.DEV && window.__noSpeedFx) s.vel = 0;
    s.wvh = vh;
    s.vh = vhReal;
    const time = frame.clock.elapsedTime;
    const aspect = size.width / Math.max(size.height, 1);
    const B = BEATS.burst;
    const CAUGHT = BEATS.caught;
    const [turnStart] = CHAPTER_RANGES.turn;

    // one canvas from the hero to the last frame (the echo ends on the hero frame again)
    s.active = true;
    s.tr = heroTr(vh);
    const d = chapterProgress('turn', vh);
    s.single = chapterProgress('single', vh);
    s.turn = d;
    // album tower: focus (-1 = the hole, i = album i), how far out we are, dither -> clean
    const ringIn = smooth(ORBIT_START_VH, ORBIT_START_VH + 95, vh);
    s.albumFocus = albumFocus(vh);
    // the tower is out there from the moment the wall gives: whatever floats past the hole is
    // already there while the single is up (it used to pop in as the camera let go of the tile)
    s.ring = vh > B + 2 ? 1 : 0;
    s.clean = smooth(ORBIT_START_VH + 12, ORBIT_START_VH + 80, vh);

    // --- charge: ONE crack front, from the first settled dust straight into the burst ---
    s.crack = crackFront(vh) / 12;

    // --- burst: a soft light wave runs through the room ---
    s.pulse = vh > B ? Math.min((vh - B) / BEATS.pulseVh, 1) : 0;

    // --- story time: impact -> eases into slow motion as the camera catches the tile ->
    //     slow drift through the hold -> the turn ramps it back up. Speed never hits 0.
    s.burst = burstClock(vh) + easeInCubic(clamp01(d / 0.6)) * 1.2 + Math.max(0, d - 0.6) * 0.35;

    // --- CAMERA ---------------------------------------------------------------
    const DEG = Math.PI / 180;
    // lens first (independent of the pose): hero crop -> centred, wider on the punch / whip
    // the whip through the hole: eases in, and LEAVES still moving (no brake at the handoff)
    const m = whipEase(d / 0.6);
    const arc = Math.pow(Math.sin(m * Math.PI), 2); // 0 at both ends with zero slope
    // angular speed round the tower (rad / s) from the scroll speed: bank, lens, billboards
    const dPhi = (albumFocus(vh + 0.5) - albumFocus(vh - 0.5)) * ALBUM_SPACING;
    const omega = s.vel * dPhi;
    s.towerVel = THREE.MathUtils.clamp(omega * 0.35, -1, 1) * ringIn;
    const startOff = PHOTO.cy - PHOTO.height / 2;
    const lensOff = THREE.MathUtils.lerp(startOff, 0, smooth(B - 15, B + 35, vh));
    const punchPeak = smooth(B, B + 8, vh) * (1 - smooth(B + 14, B + 50, vh));
    const speedWide = Math.min(Math.abs(omega) * 0.045, 0.1) * ringIn; // faster = wider lens
    const zoom = (1 - punchPeak * 0.12 - arc * 0.18) * (1 + ringIn * 0.12) * (1 - speedWide);
    const frustum = applyLens(camera, aspect, lensOff, zoom);
    s.frustum = frustum; // per unit depth: the opened album covers exactly this view
    // S6 on narrow screens: the reflection in the (wide, short) visor is rendered as if the
    // screen were landscape (Compositor widens the world's frustum, Studio maps the glass with
    // the same aspect): exactly the screen's at the seam (pixel for pixel), widening after it
    const LENS_MIN_ASPECT = 1.3;
    const reflK = aspect < LENS_MIN_ASPECT ? smooth(REVEAL.switch + 4, REVEAL.pull[0] + 46, vh) : 0;
    s.lensAspect = THREE.MathUtils.lerp(aspect, Math.max(aspect, LENS_MIN_ASPECT), reflK);

    // (A) base path: creeps in while the charge builds, punches in on the burst
    const reduce = isReducedMotion();
    const creep = smooth(BEATS.charge[0], B, vh) * 0.35;
    const punch = easeOutCubic(clamp01((vh - B) / 60)) * 1.45;
    const shakeAmt = reduce ? 0 : smooth(B - 30, B, vh) * (1 - smooth(B + 3, B + 40, vh)) * 0.016 + arc * 0.006;
    const shakeX = Math.sin(time * 41.0) * Math.sin(time * 13.7) * shakeAmt;
    const shakeY = Math.sin(time * 37.0 + 1.3) * Math.cos(time * 11.3) * shakeAmt;
    const yawScale = THREE.MathUtils.lerp(0.55, 1, clamp01((aspect - 0.5) / 1.0));
    _basePos.set(shakeX, shakeY, -(creep + punch));
    _e.set(0, smooth(B + 20, B + 65, vh) * 14 * DEG * yawScale, (smooth(B + 2, B + 22, vh) * (1 - smooth(B + 28, B + 60, vh)) * 4 * DEG) + shakeX * 0.6, 'YXZ');
    _baseQuat.setFromEuler(_e);

    // (B) the single's tile flies on its own ballistic path (same clock as the debris)
    const t = s.heroTile;
    heroTileAt(s.burst, t.position, t.quaternion);
    // The camera does NOT chase the tile off the wall: it heads straight for where the
    // tile will be when it is caught (CAUGHT) and the tile flies into that frame. From the
    // catch on it follows the (slow-motion) tile; after the hold it lets go.
    const caughtBurst = burstClock(CAUGHT);
    const releaseBurst = burstClock(turnStart);
    // (eased in, so following the slow tile starts without a kink: x²/(x+k) has slope 0 at 0)
    const over = Math.max(Math.min(s.burst, releaseBurst) - caughtBurst, 0);
    const lockBurst = caughtBurst + (over * over) / (over + 0.015);
    heroTileAt(lockBurst, _tilePos, _tileQuat);

    // camera pose that frames the tile exactly in the DOM slot (camera faces its print)
    let slotW = 0.5;
    let sx = 0;
    let sy = 0;
    if (s.slot && size.width > 0) {
      const { x, y, w } = s.slot;
      const h = s.slot.h;
      const nx = (x + w / 2) / size.width;
      const ny = 1 - (y + h / 2) / size.height;
      sx = frustum.left + nx * (frustum.right - frustum.left);
      sy = frustum.bottom + ny * (frustum.top - frustum.bottom);
      slotW = (w / size.width) * (frustum.right - frustum.left);
    }
    const dist = REST_SIZE.x / Math.max(slotW, 0.05);
    const p = s.pointer;
    const k = Math.min(1, dt * 3);
    const targetPx = reduce ? 0 : p.x;
    const targetPy = reduce ? 0 : p.y;
    p.sx += (targetPx - p.sx) * k;
    p.sy += (targetPy - p.sy) * k;
    const holdW = smooth(CAUGHT - 8, CAUGHT + 10, vh) * (1 - smooth(0.0, 0.12, d));
    // mouse orbits the camera around the tile (tile stays in the slot, world parallaxes);
    // a slow breathing drift keeps the frozen moment alive
    const drift = reduce ? 0 : holdW * (1 - smooth(0.0, 0.08, d));
    _e.set(p.sy * 0.06 * holdW + Math.sin(time * 0.37) * 0.012 * drift, -p.sx * 0.09 * holdW + Math.sin(time * 0.23 + 1.1) * 0.018 * drift, 0, 'YXZ');
    _q.setFromEuler(_e);
    _lockQuat.copy(_tileQuat).multiply(_q);
    const bobY = reduce ? 0 : Math.sin(time * 0.8) * 0.002 * holdW;
    _lockPos.copy(_tilePos).sub(_v.set(sx * dist, sy * dist + bobY, -dist).applyQuaternion(_lockQuat));

    // (C) the whip: from wherever we let go of the tile, through the hole, 180° around
    // (from ORBIT_START_VH, d = 0.6, the tower orbit (D) takes over, already moving)
    _endQuat.setFromEuler(_e.set(0, Math.PI, 0, 'YXZ'));
    _endPos.set(0, 0, -7.1);

    // ONE move: from the impact straight to the catch pose, arriving as time has slowed
    const meet = easeInOutCubic(clamp01((vh - (B + 2)) / (CAUGHT - (B + 2))));
    camera.position.copy(_basePos).lerp(_lockPos, meet);
    camera.quaternion.copy(_baseQuat).slerp(_lockQuat, meet);
    if (d > 0) {
      // arc a little sideways while passing the rim, roll into the turn
      camera.position.lerp(_endPos, m);
      camera.position.x += arc * 0.22;
      camera.quaternion.slerp(_endQuat, m);
      camera.quaternion.multiply(_q.setFromAxisAngle(_v.set(0, 0, 1), -arc * 7 * DEG));
    }
    camera.position.x += shakeX * (1 - meet);

    // (D) THE TOWER: out of the wound without stopping. The whip's momentum is handed on:
    // its spin overshoots the tower and swings back (spinCarry), its forward speed becomes
    // the pull-out (exponential, starts at the whip's speed), and the orbit picks up from
    // rest. Out here the camera is a drone, not a rail: it breathes out between albums and
    // in on each one, banks into the turn and widens the lens with the scroll speed, looks
    // a touch ahead of where it is going, and never quite holds still.
    // The free box comes from the DOM (AlbumsOverlay). It changes when the list does: the
    // first time the big album title shows, its font only then arrives, the list widens and
    // the box moved in one frame (the camera jumped on the first visit). Chase it instead.
    if (s.albumsBox) {
      const raw = s.albumsBox;
      const sb = s.albumsBoxSmooth ?? (s.albumsBoxSmooth = { ...raw });
      const k = snapping ? 1 : 1 - Math.exp(-dt * 3.5);
      sb.x0 += (raw.x0 - sb.x0) * k;
      sb.x1 += (raw.x1 - sb.x1) * k;
      sb.y0 += (raw.y0 - sb.y0) * k;
      sb.y1 += (raw.y1 - sb.y1) * k;
      sb.stacked = raw.stacked;
    }
    if (vh > ORBIT_START_VH) {
      const f = s.albumFocus;
      const phi = (f + 1) * ALBUM_SPACING;
      const startR = TOWER.z + 7.1; // where the turn left us (z = -7.1), measured from the axis
      const between = f > 0 ? Math.pow(Math.sin(f * Math.PI), 2) : 0; // 0 on each album
      // Frame the 3D cover inside the exact free DOM box (above the list in portrait,
      // to the right of the list in landscape) so it never overlaps rows, header, or banner.
      const box = s.albumsBoxSmooth;
      const stacked = box ? box.stacked : aspect <= 1.0;
      const x0 = box ? box.x0 : stacked ? 0.06 : 0.46;
      const x1 = box ? box.x1 : stacked ? 0.94 : 0.96;
      const y0 = box ? box.y0 : 0.12;
      const y1 = box ? box.y1 : stacked ? 0.56 : 0.9;
      // S6: once the screen is the lens, the world is only the reflection in the visor, which is
      // wide and short. A portrait frame (the cover fitted to the narrow width, the camera far
      // back) left it a tiny cover in a sea of black on one side of the glasses: there the camera
      // eases onto the landscape framing (fitted to the height, centred), as on a desktop
      const fw = THREE.MathUtils.lerp(Math.max(x1 - x0, 0.25), 2.0, reflK);
      const fh = THREE.MathUtils.lerp(Math.max(y1 - y0, 0.18), 0.8, reflK);
      // (right of centre, as the desktop's free box puts it: the anchor sits left on the visor)
      const cx = THREE.MathUtils.lerp((x0 + x1) * 0.5, 0.72, reflK);
      const cy = THREE.MathUtils.lerp((y0 + y1) * 0.5, 0.5, reflK);
      const R_COVER = TOWER.radius + 1.0; // BILL_R (TOWER.radius + 0.6) + 0.4 focus forward pull
      const visWPerM = Math.max(frustum.right - frustum.left, 0.2);
      const visHPerM = Math.max(frustum.top - frustum.bottom, 0.2);
      const coverSpan = stacked ? 3.55 : 3.5; // 3m panel + LED glow / bobbing air
      const distW = coverSpan / (Math.max(fw * 0.84, 0.2) * visWPerM);
      const distH = coverSpan / (Math.max(fh * 0.84, 0.18) * visHPerM);
      const targetR = R_COVER + Math.max(distW, distH, 3.8);
      const pullR = startR + towerPull(vh);
      const r =
        THREE.MathUtils.lerp(pullR, Math.max(pullR, targetR), ringIn) +
        between * 1.5 +
        Math.sin(time * 0.21) * 0.06 * ringIn;
      const albumH = (f + 1) * ALBUM_RISE;
      // rises with the orbit (eased in from the hole's height), floats gently over each album
      const yOff = (stacked ? 0.3 : 0.45) * ringIn;
      const y = albumH * ringIn + yOff + between * 0.5 + Math.sin(time * 0.37) * 0.05 * ringIn;
      camera.position.set(TOWER.x - Math.sin(phi) * r, y, TOWER.z - Math.cos(phi) * r);
      const distToCover = Math.max(r - R_COVER, 2.0);
      const targetNdcX = cx * 2 - 1;
      const targetNdcY = 1 - cy * 2;
      const basePitch = Math.atan2(albumH - y, distToCover);
      const pitch = basePitch - Math.atan(targetNdcY * visHPerM * 0.5) * ringIn;
      const sideOffset = Math.atan(targetNdcX * visWPerM * 0.5) * ringIn;
      const lead = THREE.MathUtils.clamp(omega * 0.025, -0.06, 0.06) * ringIn;
      const bank = THREE.MathUtils.clamp(-omega * 0.05, -0.12, 0.12) * ringIn;
      const drift = ringIn * (1 - Math.min(Math.abs(omega) * 0.5, 1));
      _e.set(
        pitch + p.sy * 0.03 * ringIn + Math.sin(time * 0.29 + 0.7) * 0.008 * drift,
        Math.PI + phi + spinCarry(vh) + sideOffset + lead - p.sx * 0.045 * ringIn + Math.sin(time * 0.19) * 0.01 * drift,
        bank + Math.sin(time * 0.23 + 2.0) * 0.006 * drift,
        'YXZ'
      );
      camera.quaternion.setFromEuler(_e);
    }
    camera.updateMatrixWorld();
    s.camPos.copy(camera.position);

    // --- the reveal (S6): the studio takes the screen over at REVEAL.switch (see Studio.jsx) ---
    // ...and gives it back (scrolling up) only once the studio camera has really come back
    // onto the glass: it follows the scroll on a spring, so it lags; handing back while it is
    // still out would cut from the head straight to the tower.
    // S8: the TV. The studio keeps running (its frame is the TV's first channel) until the
    // channel has switched away from it; the TV scene has the screen from the seam to the
    // landing, where its glass fills the screen with the hero frame.
    s.tvOn = vhReal >= ECHO.seam && vhReal < ECHO.land;
    s.tvPull = smooth(ECHO.pull[0], ECHO.pull[1], vhReal);
    s.tvChan = smooth(ECHO.chan1[0], ECHO.chan1[1], vhReal) + smooth(ECHO.chan2[0], ECHO.chan2[1], vhReal);
    s.tvDive = smooth(ECHO.dive[0], ECHO.dive[1], vhReal);
    // phones: the box's channel is rendered landscape once the glass has its own picture (TvRoom:
    // uAspectA), so on the TV the box keeps its size with the set round it, instead of the
    // upright frame being blown up to cover the 4:3 glass. The screen's own aspect at the seam.
    s.tvAspectA = vhReal >= ECHO.seam ? THREE.MathUtils.lerp(aspect, Math.max(aspect, 4 / 3), smooth(0.02, 0.5, s.tvPull)) : aspect;
    // once teletext is on, the camera leans in so the page is big enough to read on wide screens
    // (it starts before the pull-back has quite finished: the camera turns round from going
    // back to going in without a dead stop in between)
    s.tvRead = smooth(ECHO.hold[0] - 16, ECHO.hold[0] + 24, vhReal);
    const offStudio = vhReal >= ECHO.seam && s.tvChan >= 0.999;
    // (after a jump the studio's spring is not waited for: it would show the head, then cut)
    s.studioOn = !offStudio && (vhReal >= REVEAL.switch || (!snapping && s.studioOn && (s.studioU ?? 0) > 0.0015));
    s.revBulge = smooth(REVEAL.switch, REVEAL.pull[0] + 16, vhReal); // the picture turns into glass
    const pullT = clamp01((vhReal - REVEAL.pull[0]) / (REVEAL.pull[1] - REVEAL.pull[0]));
    // from rest (no kick), fastest a third of the way, then a long brake: 1 - (1-t)^3 (1+3t)
    s.revPull = 1 - Math.pow(1 - pullT, 3) * (1 + 3 * pullT);
    s.revScan = smooth(REVEAL.scan[0], REVEAL.scan[1], vhReal);
    // the hold's framing comes in WHILE the laser runs down (from half-way through the scan to
    // well into the hold), not as a separate pull-back once it has finished
    s.revHold = smooth((REVEAL.scan[0] + REVEAL.scan[1]) / 2, REVEAL.hold[0] + 30, vhReal);
    // the TV room is dithered like the hero (its glass marks its own pixels raw, so the
    // picture and the teletext stay sharp); after the landing it is the hero itself
    if (vhReal >= ECHO.seam && vhReal < ECHO.loop) s.clean = 0;

    // --- S7: LOST MEDIA CD (ONE continuous cinematic journey: 180° edge-flip -> cover glide -> centered pullback!) ---
    const rawJ = clamp01((vhReal - MERCH.journey[0]) / (MERCH.journey[1] - MERCH.journey[0]));
    // Single smooth velocity curve: gentle departure, peak continuous speed across the flip & cover glide (ZERO pause!),
    // then a long silky settle onto the centered 3D DVD Box.
    const journey = rawJ * rawJ * (3 - 2 * rawJ);
    s.dvdJourney = journey;
    const breachT = clamp01((journey - 0.08) / 0.28);
    s.breach = Math.sin(breachT * Math.PI);
    // "o mnie": the clinic is dithered like the hero (the head, its glass and the dots write
    // alpha 0 and stay raw), from the scan until the camera is over the DVD box's cover
    // (it lets go over the cover: the cover develops from the dither into the clean print, over
    // a long stretch of the flight, and eased in time too, so a snap or a fast flick still
    // gives a slow develop instead of a cut; the clinic is behind the cover by then)
    const ditherTarget = smooth(REVEAL.scan[0] + 10, REVEAL.scan[1], vhReal) * (1 - smooth(0.3, 0.64, journey));
    const ditherNow = s.clinicDitherK ?? ditherTarget;
    // (a big jump, from the menu: no slow fade across it)
    s.clinicDitherK = Math.abs(ditherTarget - ditherNow) > 0.6 ? ditherTarget : ditherNow + (ditherTarget - ditherNow) * (1 - Math.exp(-Math.min(dt, 0.1) * 2.2));
    if (s.studioOn) s.clean = Math.min(s.clean, 1 - s.clinicDitherK);

    // --- the tile's print burns in while it tumbles toward us ---
    const e = easeOutCubic(clamp01((vh - (B + 3)) / (CAUGHT - (B + 3))));
    t.reveal = smooth(0.45, 0.95, e);
    t.scale.copy(REST_SIZE);
    t.visible = true;
  });
  return null;
}
