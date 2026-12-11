import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { ATRIUM_FLOOR_Y, HALL_BACK_Z, HALL_FRONT_Z, DVD_W } from './showroomConfig';

// =====================================================================
// "O MNIE": THE LOST MEDIA CLINIC (S6). The room from the album's cover, round Multi's head:
// the head stands in a glass capsule (steel base, a cage of ribs, a lid with its cables going
// up into the dark), the bed with its sheet, the console with two CRTs, the lamp on its arm,
// the cart with the chemistry, the empty school chair (on the cover, Multi sits on it).
//
// Everything but the glass is baked (scripts/clinic/build-clinic.py): unlit, the light is in
// the textures, so it is cheap on phones. The compositor dithers it like the hero (alpha 1);
// the head, its glass and the dots mark their pixels raw (alpha 0, see Studio).
//
// Timeline (state from the director / the studio):
//   pull-back  the capsule's glass and metal catch a little light round the head
//   scan       a ring of light on the glass runs down with the laser (the capsule scans him)
//   end of it  the tube flickers once and catches; the clinic comes out of the dark
//   S7         the floor is the back of the DVD box: hidden once the camera is over the cover
// =====================================================================

export const CAP_R = 0.22;
export const GLASS_Y0 = -0.34;
export const GLASS_Y1 = 0.32;

const clamp01 = (v) => Math.min(Math.max(v, 0), 1);
const smooth = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// the room as baked: a touch over 1 (the storyboard's exposure; the dither's mid-tones)
const EXPOSURE = 1.1;
const FLOOR_W = DVD_W;
const FLOOR_D = HALL_FRONT_Z - HALL_BACK_Z;

const VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorld;
  void main() {
    vUv = uv;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const BAKED_FRAG = /* glsl */ `
  uniform sampler2D tMap;
  uniform float uLight;
  varying vec2 vUv;
  void main() {
    gl_FragColor = vec4(texture2D(tMap, vUv).rgb * ${EXPOSURE.toFixed(3)} * uLight, 1.0);
  }
`;

// the concrete (tiled, 1 m) x the baked light (stored at half)
const FLOOR_FRAG = /* glsl */ `
  uniform sampler2D tLight;
  uniform sampler2D tConcrete;
  uniform float uLight;
  varying vec2 vUv;
  void main() {
    vec3 concrete = texture2D(tConcrete, vUv * vec2(${FLOOR_W.toFixed(3)}, ${FLOOR_D.toFixed(3)})).rgb;
    vec3 light = texture2D(tLight, vUv).rgb * 1.05; // (stored at half; kept well under the bake: the pool stays a pool)
    gl_FragColor = vec4(concrete * light * ${EXPOSURE.toFixed(3)} * uLight, 1.0);
  }
`;

const FLAT_FRAG = /* glsl */ `
  uniform vec3 uCol;
  uniform float uLight;
  void main() { gl_FragColor = vec4(uCol * uLight, 1.0); }
`;

// the CRTs: teal static with scanlines
const SCREEN_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uOn;
  uniform float uSeed;
  varying vec2 vUv;
  float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  void main() {
    vec2 c = vUv - 0.5;
    float n = h(floor(vUv * vec2(80.0, 60.0)) + floor(uTime * 18.0 + uSeed) * 7.13);
    float roll = 0.75 + 0.25 * sin(vUv.y * 9.0 - uTime * 1.7 + uSeed);
    float lines = 0.7 + 0.3 * sin(vUv.y * 260.0);
    float vig = 1.0 - smoothstep(0.25, 0.62, length(c * vec2(1.0, 1.25)));
    vec3 col = vec3(0.42, 0.82, 0.92) * (0.28 + 0.45 * n) * roll * lines * vig;
    gl_FragColor = vec4(col * uOn * 0.95, 1.0);
  }
`;

const GLASS_VERT = /* glsl */ `
  varying vec3 vN;
  varying vec3 vWorld;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    vN = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

// glass: see-through facing you, a mirror at grazing angles; the tube's reflection as a soft
// stripe, a little dirt; the scanner's ring runs down it with the laser
const GLASS_FRAG = /* glsl */ `
  uniform float uK;
  uniform float uLight;
  uniform float uEnergy;
  uniform float uScanY;
  uniform float uScanOn;
  uniform vec3 uRim;
  varying vec3 vN;
  varying vec3 vWorld;
  float h3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  float vnoise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  void main() {
    vec3 n = normalize(vN);
    if (!gl_FrontFacing) n = -n;
    vec3 v = normalize(cameraPosition - vWorld);
    float ndv = abs(dot(n, v));
    // the silhouette: a thin bright line where the glass turns away (that is what reads as a
    // glass tube in the dark), almost nothing facing you
    float edge = pow(1.0 - ndv, 10.0);
    vec3 r = reflect(-v, n);
    float stripe = smoothstep(0.62, 0.95, r.y) * 0.5;
    // the tube's reflection: one narrow vertical highlight on the side towards the key
    float key = smoothstep(0.991, 0.999, dot(normalize(vec3(n.x, 0.0, n.z)), normalize(vec3(-0.5, 0.0, 0.87))));
    float dirt = smoothstep(0.6, 0.9, vnoise(vWorld * vec3(7.0, 3.0, 7.0))) * 0.03;
    float lit = 0.5 + 0.5 * uLight;
    float a = clamp(edge * 0.75 + key * 0.38 * lit + stripe * 0.08 * lit + dirt, 0.0, 1.0) * uK;
    vec3 col = vec3(0.7, 0.86, 0.92) * lit + uRim * uEnergy * 0.3;
    float ring = exp(-pow((vWorld.y - uScanY) / 0.0035, 2.0)) * uScanOn;
    col += uRim * ring * 2.4;
    a = max(a, ring * 0.85 * step(0.001, uK));
    gl_FragColor = vec4(col, a);
  }
`;

const TUBE_FRAG = /* glsl */ `
  uniform float uOn;
  void main() { gl_FragColor = vec4(vec3(0.86, 1.0, 1.0) * (0.05 + 1.65 * uOn), 1.0); }
`;

// one flicker as the tube catches: two short dips (never to black: "lekka fala"), then steady
function flicker(t) {
  if (t < 0 || t > 0.62) return 1;
  if (t < 0.07) return 0.55;
  if (t < 0.13) return 0.95;
  if (t < 0.19) return 0.35;
  if (t < 0.32) return 0.85;
  return 0.85 + 0.15 * smooth(0.32, 0.62, t);
}

export default function Clinic({ state, studioState, asset }) {
  const groupRef = useRef();
  const roomRef = useRef();
  const F = useRef({ lit: false, t0: 0 });

  const mats = useMemo(() => {
    if (!asset) return null;
    const light = { value: 0 };
    const capLight = { value: 0 };
    const screens = [0, 1, 2].map(
      (i) =>
        new THREE.ShaderMaterial({
          vertexShader: VERT,
          fragmentShader: SCREEN_FRAG,
          uniforms: { uTime: { value: 0 }, uOn: { value: 0 }, uSeed: { value: i * 3.7 } }
        })
    );
    // Shared uniforms for back inner wall (renderOrder 1, behind beads) and front outer wall (renderOrder 3, OVER beads!)
    const glassUniforms = {
      uK: { value: 0 },
      uLight: light,
      uEnergy: { value: 0 },
      uScanY: { value: 1 },
      uScanOn: { value: 0 },
      uRim: { value: new THREE.Color(0.55, 0.85, 0.95) }
    };
    const glassBase = {
      vertexShader: GLASS_VERT,
      fragmentShader: GLASS_FRAG,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      // like the dots: strong lines take the pixel's alpha down (raw, crisp); faint glass
      // stays in the dither
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendEquationAlpha: THREE.AddEquation,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      uniforms: glassUniforms
    };
    const glassBack = new THREE.ShaderMaterial({ ...glassBase, side: THREE.BackSide });
    const glassFront = new THREE.ShaderMaterial({ ...glassBase, side: THREE.FrontSide });
    return {
      light,
      capLight,
      room: new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: BAKED_FRAG, uniforms: { tMap: { value: asset.tex.room }, uLight: light } }),
      capsule: new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: BAKED_FRAG, uniforms: { tMap: { value: asset.tex.capsule }, uLight: capLight } }),
      floor: new THREE.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FLOOR_FRAG,
        uniforms: { tLight: { value: asset.tex.floorLight }, tConcrete: { value: asset.tex.concrete }, uLight: light }
      }),
      wires: new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FLAT_FRAG, uniforms: { uCol: { value: new THREE.Color(0.018, 0.02, 0.022) }, uLight: light } }),
      screens,
      tube: new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: TUBE_FRAG, uniforms: { uOn: { value: 0 } } }),
      glass: glassFront,
      glassBack,
      glassFront
    };
  }, [asset]);

  const glassGeo = useMemo(() => new THREE.CylinderGeometry(CAP_R, CAP_R, GLASS_Y1 - GLASS_Y0, 96, 1, true), []);
  const floorGeo = useMemo(() => new THREE.PlaneGeometry(FLOOR_W, FLOOR_D), []);

  useEffect(
    () => () => {
      if (!mats) return;
      [mats.room, mats.capsule, mats.floor, mats.wires, mats.tube, mats.glassBack, mats.glassFront, ...mats.screens].forEach((m) => m.dispose());
    },
    [mats]
  );
  useEffect(() => () => {
    glassGeo.dispose();
    floorGeo.dispose();
  }, [glassGeo, floorGeo]);
  useEffect(
    () => () => {
      if (!asset) return;
      Object.values(asset.geo).forEach((g) => g.dispose());
      Object.values(asset.tex).forEach((t) => t.dispose());
      asset.label?.dispose?.();
    },
    [asset]
  );

  useFrame((frame) => {
    const s = state.current;
    const g = groupRef.current;
    if (!g || !mats) return;
    const j = s.studioJourney ?? s.dvdJourney ?? 0;
    if (!s.studioOn || j >= 0.48) {
      // (hidden, not switched off: back from the cover the tube is still on, no second flicker;
      // it only flickers again once the scan has been scrolled back)
      g.visible = false;
      return;
    }
    const time = frame.clock.elapsedTime;
    const u = clamp01(s.studioU ?? 0);
    const scan = s.revScan ?? 0;

    // the room: out of the dark as the scan finishes, with one flicker of the tube
    const target = smooth(0.55, 1.0, scan);
    const f = F.current;
    if (!f.lit && target > 0.12) {
      f.lit = true;
      f.t0 = time;
    } else if (f.lit && target < 0.02) {
      f.lit = false;
    }
    // (in the wide shot the room comes up a little: it is the subject there, not the logo)
    const light = target * (f.lit ? flicker(time - f.t0) : 1) * (1 + 0.32 * (s.clinicWide ?? 0));
    mats.light.value = light;
    // the capsule: round the head from the end of the pull-back, dim until the tube is on
    const capK = smooth(0.45, 1.0, u);
    mats.capLight.value = Math.max(light, capK * 0.32);
    mats.tube.uniforms.uOn.value = light;
    mats.screens.forEach((m, i) => {
      m.uniforms.uTime.value = time;
      m.uniforms.uOn.value = smooth(0.2 + i * 0.12, 0.7 + i * 0.1, light);
    });
    const gu = mats.glass.uniforms;
    gu.uK.value = capK;
    gu.uEnergy.value = studioState.current?.cloudEnergy ?? 0;
    gu.uScanY.value = studioState.current?.scanY ?? 1;
    gu.uScanOn.value = scan > 0 && scan < 1 ? smooth(0.0, 0.06, scan) * (1 - smooth(0.9, 1.0, scan)) : 0;

    g.visible = capK > 0.001 || light > 0.001;
    if (roomRef.current) roomRef.current.visible = light > 0.001;
  });

  if (!asset || !mats) return null;
  const G = asset.geo;
  return (
    <group ref={groupRef} name="LostMediaClinic" visible={false}>
      <group ref={roomRef} visible={false}>
        <mesh geometry={G.ClinicRoom} material={mats.room} />
        {G.ClinicWires && <mesh geometry={G.ClinicWires} material={mats.wires} />}
        <mesh position={[0, ATRIUM_FLOOR_Y, (HALL_BACK_Z + HALL_FRONT_Z) / 2]} rotation={[-Math.PI / 2, 0, 0]} geometry={floorGeo} material={mats.floor} />
        {[0, 1, 2].map((i) => G[`Screen_${i}`] && <mesh key={i} geometry={G[`Screen_${i}`]} material={mats.screens[i]} />)}
        {G.Tube && <mesh geometry={G.Tube} material={mats.tube} />}
      </group>
      <mesh geometry={G.Capsule} material={mats.capsule} />
      {/* True 3-layer glass enclosure: Back wall (order 1) -> 3D beads (order 2) -> Front glass wall (order 3)! */}
      <mesh position={[0, (GLASS_Y0 + GLASS_Y1) / 2, 0]} geometry={glassGeo} material={mats.glassBack} renderOrder={1} />
      <mesh position={[0, (GLASS_Y0 + GLASS_Y1) / 2, 0]} geometry={glassGeo} material={mats.glassFront} renderOrder={3} />
    </group>
  );
}
