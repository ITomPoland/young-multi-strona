import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { BEATS } from '../story.config';
import { WALL_Z, WALL_LEFT, WALL_TOP, PITCH_X, PITCH_Y, HOLE_CELL, HOLE_CENTER, GLSL_TILE_STATE, GLSL_CRACKS } from './calibration';

// =====================================================================
// Multi's dust, once more. It soaked into the grout (hero), so when the wall bursts it is
// blown back out of the very same grout lines with the debris, then floats in the air
// through the bullet time: the hero's motif carried into the single, and something always
// moving in the slowed-down frame. Pure function of the burst clock (scroll back = back in).
// =====================================================================

const COUNT = 900;
const fx = (v) => v.toFixed(4);

// where mote (index, ra, rb) is at burst time uBurst (tl: its own clock since it left the
// grout). Shared by the motes and the arcs between them, so an arc always ends ON two motes.
const GLSL_MOTE = /* glsl */ `
  ${GLSL_TILE_STATE}
  ${GLSL_CRACKS}

  vec3 motePos(float index, float ra, float rb, out float tl) {
    // where it was: on the grout the hero dust soaked into (same pick as the dust)
    vec2 holeCell = vec2(${fx(HOLE_CELL.x)}, ${fx(HOLE_CELL.y)});
    vec2 cell = floor(holeCell);
    for (int k = 0; k < 12; k++) {
      vec2 rr = vec2(
        fract(index * 0.7548776662 + 0.13 + float(k) * 0.3183),
        fract(index * 0.5698402909 + 0.37 + float(k) * 0.5371)
      );
      vec2 c = floor(holeCell + (rr - 0.5) * 13.0);
      float lit = handoffLit(c);
      if (fract(index * 0.3819660113 + float(k) * 0.6180339887) < lit * lit) { cell = c; break; }
    }
    float edgeSel = fract(index * 0.1234567 + 0.71);
    float along = fract(index * 0.4142135 + 0.29);
    vec2 local = edgeSel < 0.25 ? vec2(along, 0.0)
               : edgeSel < 0.5  ? vec2(along, 1.0)
               : edgeSel < 0.75 ? vec2(0.0, along)
               :                  vec2(1.0, along);
    vec3 rest = vec3(
      ${fx(WALL_LEFT)} + (cell.x + local.x) * ${fx(PITCH_X)},
      ${fx(WALL_TOP)} - (cell.y + local.y) * ${fx(PITCH_Y)},
      ${fx(WALL_Z + 0.004)}
    );

    // blown out with the debris, heavy drag: fast at first, then hanging in the air
    tl = max(0.0, uBurst - ra * 0.06);
    vec2 radial = normalize(rest.xy - vec2(${fx(HOLE_CENTER.x)}, ${fx(HOLE_CENTER.y)}) + (vec2(ra, rb) - 0.5) * 0.5);
    vec3 dir = normalize(vec3(radial * (0.45 + rb * 1.25), 0.55 + ra * 1.7));
    float speed = 1.0 + rb * 2.8;
    float drag = 2.2;
    vec3 pos = rest + dir * speed * (1.0 - exp(-drag * tl)) / drag;
    pos.y -= 0.025 * tl * tl;
    // floating: a slow, never-still drift
    float fl = smoothstep(0.25, 1.0, tl);
    pos += vec3(
      sin(uTime * 0.61 + ra * 40.0),
      sin(uTime * 0.47 + rb * 37.0),
      sin(uTime * 0.53 + ra * 13.0 + rb * 7.0)
    ) * 0.014 * fl;
    return pos;
  }
`;

const VERT = /* glsl */ `
  uniform float uBurst;
  uniform float uTime;
  uniform float uViewH;
  uniform float uFade;
  varying float vAlpha;

  ${GLSL_MOTE}

  void hide() {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    vAlpha = 0.0;
  }

  void main() {
    float index = position.x;
    float ra = position.y;
    float rb = position.z;
    if (uBurst <= 0.0 || uFade <= 0.0) { hide(); return; }
    float tl;
    vec3 pos = motePos(index, ra, rb, tl);

    vec4 mv = viewMatrix * vec4(pos, 1.0);
    float dist = -mv.z;
    if (dist < 0.06) { hide(); return; }
    gl_Position = projectionMatrix * mv;
    float px = (0.007 + rb * 0.012) * projectionMatrix[1][1] * uViewH * 0.5 / dist;
    gl_PointSize = clamp(px, 1.5, 9.0);

    float twinkle = 0.45 + 0.55 * sin(uTime * (1.4 + ra * 2.6) + rb * 21.0);
    vAlpha = smoothstep(0.0, 0.015, tl) * smoothstep(0.1, 0.35, dist) * twinkle * uFade;
  }
`;

// THE ARCS: as the wall bursts, the charge that lit the grout jumps between the motes it
// blew out: short jagged sparks between two motes that happen to be close, flickering on
// and off, most of them in the first instants of the burst, a few still crackling through
// the bullet time. Each arc is a polyline of ARC_SEGS pieces between two motes, both
// placed by motePos(), re-jagged many times a second. Additive, HDR (the glow picks it up).
const ARC_SEGS = 7;
const ARC_VERT = /* glsl */ `
  uniform float uBurst;
  uniform float uTime;
  uniform float uFade;
  uniform float uArc;
  attribute vec3 aA;
  attribute vec3 aB;
  attribute vec2 aT; // t along the arc, arc seed
  varying float vAlpha;

  ${GLSL_MOTE}

  vec3 h33(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.xxy + p.yxx) * p.zyx) * 2.0 - 1.0;
  }

  void main() {
    vAlpha = 0.0;
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    if (uBurst <= 0.0 || uFade <= 0.0 || uArc <= 0.0) return;
    float seed = aT.y;
    // flicker: each arc lives for a few short bursts, more of them while the charge is high
    float slot = floor(uTime * 11.0 + seed * 13.0);
    float on = step(1.0 - (0.01 + 0.055 * uArc), fract(sin(slot * 12.9898 + seed * 78.233) * 43758.5453));
    if (on < 0.5) return;
    float tlA, tlB;
    vec3 a = motePos(aA.x, aA.y, aA.z, tlA);
    vec3 b = motePos(aB.x, aB.y, aB.z, tlB);
    // a spark jumps from one mote towards another, but never further than a hand's width:
    // the far ones stop short (a discharge into the air between the dots)
    float full = distance(a, b);
    if (full < 0.01 || min(tlA, tlB) < 0.01) return;
    float len = min(full, 0.05 + 0.11 * fract(seed * 3.7));
    b = a + (b - a) * (len / full);
    float t = aT.x;
    vec3 p = mix(a, b, t);
    // jagged: offsets that vanish at both ends, re-rolled ~24 times a second
    float jag = floor(uTime * 24.0 + seed * 5.0);
    p += h33(vec3(t * 17.0 + seed, jag, seed * 3.1)) * len * 0.22 * sin(3.14159 * t);
    vec4 mv = viewMatrix * vec4(p, 1.0);
    if (-mv.z < 0.06) return;
    gl_Position = projectionMatrix * mv;
    vAlpha = uArc * uFade * (0.55 + 0.45 * fract(seed * 7.7 + slot * 0.37));
  }
`;

const ARC_FRAG = /* glsl */ `
  varying float vAlpha;
  void main() {
    if (vAlpha < 0.01) discard;
    gl_FragColor = vec4(vec3(0.75, 0.95, 1.35) * 3.2 * vAlpha, 1.0);
  }
`;

const FRAG = /* glsl */ `
  varying float vAlpha;
  void main() {
    float r = length(gl_PointCoord - 0.5);
    float a = (1.0 - smoothstep(0.3, 0.5, r)) * vAlpha;
    if (a < 0.01) discard;
    // the grout light it carried out (HDR: picked up by the glow, dithered with the scene)
    gl_FragColor = vec4(vec3(0.85, 1.02, 1.12) * 2.0, a);
  }
`;

export default function Motes({ state }) {
  const matRef = useRef();

  const geometry = useMemo(() => {
    const data = new Float32Array(COUNT * 3);
    let seed = 4242;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < COUNT; i++) {
      data[i * 3] = i * 7 + 3; // index into the dust's quasi-random pick
      data[i * 3 + 1] = rnd();
      data[i * 3 + 2] = rnd();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(data, 3));
    return geo;
  }, []);

  const uniforms = useMemo(
    () => ({
      uBurst: { value: 0 },
      uTime: { value: 0 },
      uViewH: { value: 800 },
      uFade: { value: 0 }
    }),
    []
  );

  // candidate pairs (mote i -> a few others); only the ones that come out close are drawn
  const arcGeo = useMemo(() => {
    const ARCS = 900;
    const n = ARCS * ARC_SEGS * 2;
    const A = new Float32Array(n * 3);
    const B = new Float32Array(n * 3);
    const T = new Float32Array(n * 2);
    let seed = 777;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    const pos = geometry.attributes.position.array;
    let v = 0;
    for (let k = 0; k < ARCS; k++) {
      const i = Math.floor(rnd() * COUNT);
      const j = (i + 1 + Math.floor(rnd() * 40)) % COUNT;
      const sd = rnd() * 100;
      for (let sgm = 0; sgm < ARC_SEGS; sgm++) {
        for (const t of [sgm / ARC_SEGS, (sgm + 1) / ARC_SEGS]) {
          A.set([pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], v * 3);
          B.set([pos[j * 3], pos[j * 3 + 1], pos[j * 3 + 2]], v * 3);
          T[v * 2] = t;
          T[v * 2 + 1] = sd;
          v++;
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); // unused
    g.setAttribute('aA', new THREE.BufferAttribute(A, 3));
    g.setAttribute('aB', new THREE.BufferAttribute(B, 3));
    g.setAttribute('aT', new THREE.BufferAttribute(T, 2));
    return g;
  }, [geometry]);
  const arcRef = useRef();
  const arcU = useMemo(
    () => ({ uBurst: { value: 0 }, uTime: { value: 0 }, uViewH: { value: 1 }, uFade: { value: 0 }, uArc: { value: 0 } }),
    []
  );

  useEffect(
    () => () => {
      geometry.dispose();
      arcGeo.dispose();
    },
    [geometry, arcGeo]
  );

  useFrame((frame, dt) => {
    const s = state.current;
    const u = matRef.current?.uniforms;
    if (!u) return;
    u.uBurst.value = s.burst;
    u.uTime.value += dt;
    u.uViewH.value = frame.size.height * frame.gl.getPixelRatio();
    // gone before the camera whips through the hole
    u.uFade.value = 1 - THREE.MathUtils.smoothstep(s.turn, 0.35, 0.6);
    // the arcs: the charge jumps the moment the wall gives, dies down as time slows, and a
    // few sparks keep crackling through the bullet time
    const since = (s.wvh ?? s.vh ?? 0) - BEATS.burst;
    const arc = since <= 0 ? 0 : THREE.MathUtils.smoothstep(since, 0, 1.5) * (0.12 + 0.88 * Math.exp(-since / 22));
    // (the material keeps its own uniform objects: write them there, not into the props)
    const a = arcRef.current?.uniforms;
    if (a) {
      a.uBurst.value = u.uBurst.value;
      a.uTime.value = u.uTime.value;
      a.uViewH.value = u.uViewH.value;
      a.uFade.value = u.uFade.value;
      a.uArc.value = arc;
    }
  });

  return (
    <>
    <lineSegments geometry={arcGeo} frustumCulled={false}>
      <shaderMaterial
        ref={arcRef}
        vertexShader={ARC_VERT}
        fragmentShader={ARC_FRAG}
        uniforms={arcU}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </lineSegments>
    <points geometry={geometry} frustumCulled={false}>
      <shaderMaterial
        ref={matRef}
        vertexShader={VERT}
        fragmentShader={FRAG}
        uniforms={uniforms}
        transparent
        depthWrite={false}
      />
    </points>
    </>
  );
}
