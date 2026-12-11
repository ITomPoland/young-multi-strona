// =====================================================================
// SPATIAL BRIDGE: zero-allocation handoff between Three.js (Compositor /
// Studio) and Web Audio (engine.js / scrollDriver.js).
//
// Updated once per frame with the active 3D camera pose, acoustic room,
// live 3D anchor world coordinates, and real-time physics metrics
// (hero dissolve, crack charge, clinic laser, interactive particle cloud).
// =====================================================================
import * as THREE from 'three';
import { ALBUM_SPACING, ALBUM_RISE, ORBIT_START_VH, MERCH } from '../story/story.config';
import { TOWER, WALL_Z } from '../story/world/calibration';
import { SHOWROOM_FLOOR_Y, DVD_CENTER_Z } from '../story/studio/showroomConfig';

const BILL_R = TOWER.radius + 0.6;
const TV_POS = [-0.0655, 1.181 + 0.259, 0.187];
const DVD_POS = [0, SHOWROOM_FLOOR_Y - 0.2, DVD_CENTER_Z];
const WALL_POS = [0, 0, WALL_Z];
const HEAD_POS = [0, 0, 0];

const _fwd = new THREE.Vector3();
const _up = new THREE.Vector3();
const _right = new THREE.Vector3();
const _rel = new THREE.Vector3();

export const spatialState = {
  ready: false,
  camPos: [0, 0, 0],
  camFwd: [0, 0, -1],
  camUp: [0, 1, 0],
  room: 'tiled', // 'tiled' | 'tower' | 'clinic' | 'merch' | 'crt'
  pointerX: 0,
  // Real-time story & physics signals read by scrollDriver.js every frame
  heroTr: 0,       // 0..0.5 hero dissolve progress
  crack: 0,        // 0..1 wall crack charge intensity
  revScan: 0,      // 0..1 clinic laser scan progress
  towerVel: 0,     // -1..1 tower orbit angular speed
  dvdJourney: 0,   // 0..1 S7 180° flip journey
  tvPull: 0,       // 0..1 CRT pull-back distance
  tvChan: 0,       // 0..2 CRT channel state
  tvDive: 0,       // 0..1 CRT dive-in back to hero
  // Live clinic particle simulation signals (written by Studio.jsx)
  particleSpeed: 0,
  particleMorph: 0,
  particleCursorX: 0,
  particleActive: false,
  pointerPan: 0,   // -1..1: the cursor's side of the screen (uiSounds), for panned UI sounds
  dvdSpin: 0,      // 0..1: how fast the DVD case is being turned by hand (pulsed, decayed by the driver)
  anchors: {
    wall: [...WALL_POS],
    heroTile: [0, 0, -2.5],
    album: [TOWER.x, ALBUM_RISE, TOWER.z - BILL_R],
    head: [...HEAD_POS],
    dvd: [...DVD_POS],
    tv: [...TV_POS]
  }
};

export function albumPanelPos(index, out = [0, 0, 0]) {
  const phi = (index + 1) * ALBUM_SPACING;
  out[0] = TOWER.x - Math.sin(phi) * BILL_R;
  out[1] = (index + 1) * ALBUM_RISE;
  out[2] = TOWER.z - Math.cos(phi) * BILL_R;
  return out;
}

export function updateSpatialAudio(activeCam, state, mode) {
  if (!activeCam) return;
  spatialState.ready = true;

  const p = activeCam.position;
  spatialState.camPos[0] = p.x;
  spatialState.camPos[1] = p.y;
  spatialState.camPos[2] = p.z;

  _fwd.set(0, 0, -1).applyQuaternion(activeCam.quaternion).normalize();
  _up.set(0, 1, 0).applyQuaternion(activeCam.quaternion).normalize();
  spatialState.camFwd[0] = _fwd.x;
  spatialState.camFwd[1] = _fwd.y;
  spatialState.camFwd[2] = _fwd.z;
  spatialState.camUp[0] = _up.x;
  spatialState.camUp[1] = _up.y;
  spatialState.camUp[2] = _up.z;

  if (state.pointer) spatialState.pointerX = state.pointer.sx ?? state.pointer.x ?? 0;

  const vh = state.vh ?? 0;
  if (mode === 'tv') {
    spatialState.room = 'crt';
  } else if (mode === 'studio') {
    spatialState.room = vh >= MERCH.journey[0] + 45 ? 'merch' : 'clinic';
  } else {
    spatialState.room = (state.wvh ?? vh) >= ORBIT_START_VH ? 'tower' : 'tiled';
  }

  spatialState.heroTr = state.tr ?? 0;
  spatialState.crack = Math.max(0, state.crack ?? 0);
  spatialState.revScan = state.revScan ?? 0;
  spatialState.towerVel = state.towerVel ?? 0;
  spatialState.dvdJourney = state.dvdJourney ?? 0;
  spatialState.tvPull = state.tvPull ?? 0;
  spatialState.tvChan = state.tvChan ?? 0;
  spatialState.tvDive = state.tvDive ?? 0;

  if (spatialState.room !== 'clinic') {
    spatialState.particleActive = false;
    spatialState.particleSpeed = 0;
    spatialState.particleMorph = 0;
  }

  const ht = state.heroTile?.position;
  if (ht) {
    // Project heroTile into camera frame and gently widen lateral azimuth (2.1x) so the narrow
    // photographic lens (~10° off-center thumbnail slot) translates into unmistakable 3D HRTF
    // tracking as the tile flies in, hovers in the thumbnail slot, responds to mouse orbit, and whips past!
    _right.crossVectors(_fwd, _up).normalize();
    _rel.set(ht.x - p.x, ht.y - p.y, ht.z - p.z);
    const rx = _rel.dot(_right);
    const ry = _rel.dot(_up);
    const rz = _rel.dot(_fwd);
    const wideX = rx * 2.1;
    spatialState.anchors.heroTile[0] = p.x + _right.x * wideX + _up.x * ry + _fwd.x * rz;
    spatialState.anchors.heroTile[1] = p.y + _right.y * wideX + _up.y * ry + _fwd.y * rz;
    spatialState.anchors.heroTile[2] = p.z + _right.z * wideX + _up.z * ry + _fwd.z * rz;
  }

  const focusIdx = Math.max(0, Math.min(4, Math.round(state.albumFocus ?? 0)));
  albumPanelPos(focusIdx, spatialState.anchors.album);
}

// Called from Studio.jsx each frame while the clinic particle simulation is running.
// Only reports energy when the 3D cursor ray actually hits the dot cloud (Igloo collider pattern)
// or when dots morph/scan, and updates the live 3D world position of the cloud for HRTF panning!
export function updateParticleAudio(cloudHitSpd, morphVel, worldPos, active) {
  spatialState.particleActive = active;
  spatialState.particleSpeed = active ? cloudHitSpd : 0;
  spatialState.particleMorph = active ? morphVel : 0;
  if (worldPos) {
    spatialState.anchors.head[0] = worldPos.x;
    spatialState.anchors.head[1] = worldPos.y;
    spatialState.anchors.head[2] = worldPos.z;
  }
}

// the DVD case turned by a drag (InvertedShowroom): speed 0..1, held as the peak, the driver decays it
export function pulseDvdSpin(speed01) {
  spatialState.dvdSpin = Math.max(spatialState.dvdSpin, Math.min(1, speed01));
}

export function getAnchorPos(anchor, albumIdx = null) {
  if (anchor === 'album' && albumIdx != null) return albumPanelPos(albumIdx, [0, 0, 0]);
  return spatialState.anchors[anchor] || null;
}
