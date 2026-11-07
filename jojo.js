// jojo.js — procedural, rigged, animated mascot "Jojo" for three.js (r160+).
// Plain ES module, no build step. Only dependency: 'three' (resolve it with an import map).
import * as THREE from 'three';

const DEG = Math.PI / 180;

export const LENS_COLORS = {
  idle: '#f2a03d',
  'mic-open': '#2997ff',
  hearing: '#2fbf86',
  error: '#d9552b',
  muted: '#16110e',
};
const AMBER = '#f2a03d';

// ───────────────────────────── rig description ─────────────────────────────
// Rotation joints, in channel order. Each owns 3 channels (x, y, z, radians).
const JOINTS = [
  'root', 'hips', 'torso', 'neck', 'head', 'earL', 'earR',
  'shoulderL', 'shoulderR', 'elbowL', 'elbowR', 'wristL', 'wristR',
  'hipL', 'hipR', 'kneeL', 'kneeR', 'ankleL', 'ankleR',
];
const JI = Object.fromEntries(JOINTS.map((n, i) => [n, i]));
const R3 = (name) => JI[name] * 3;
let _c = JOINTS.length * 3;
const C = {
  ROOT_PX: _c++, ROOT_PY: _c++, ROOT_PZ: _c++,
  SHL_PY: _c++, SHR_PY: _c++, SHL_PZ: _c++, SHR_PZ: _c++, NECK_PY: _c++,
  LID_U: _c++, LID_L: _c++,
  GRIP_L: _c++, GRIP_R: _c++, THUMB_L: _c++, THUMB_R: _c++,
  PUP_X: _c++, PUP_Y: _c++, PUP_S: _c++, GAIN: _c++,
};
const NCH = _c;

// Joint limits in degrees, authored for the LEFT side: [xMin,xMax, yMin,yMax, zMin,zMax].
// Right-side joints are mirrored (y and z negated and swapped).
const LIMITS = {
  root: [-12, 12, -25, 25, -10, 10],
  hips: [-10, 15, -20, 20, -10, 10],
  torso: [-15, 25, -30, 30, -12, 12],
  neck: [-15, 15, -50, 50, -10, 10],
  head: [-25, 25, -35, 35, -18, 18],
  ear: [-30, 30, -25, 25, -20, 20],
  shoulder: [-175, 70, -95, 95, -40, 165],
  elbow: [-150, 0, 0, 0, 0, 0],
  wrist: [-80, 80, -115, 115, -70, 70],
  hip: [-80, 40, -30, 30, -20, 25],
  knee: [0, 130, 0, 0, 0, 0],
  ankle: [-35, 35, -15, 15, -15, 15],
};

// Torso cross-section table (torso-local y, width, depth) incl. pelvis. Used for
// detail placement and for the IK keep-out test.
const TORSO_TABLE = [
  [-0.125, 0.50, 0.36], [-0.09, 0.62, 0.45], [-0.03, 0.64, 0.46], [0.0, 0.62, 0.45],
  [0.15, 0.59, 0.43], [0.30, 0.545, 0.405], [0.42, 0.505, 0.375], [0.46, 0.48, 0.355],
  [0.485, 0.43, 0.32], [0.50, 0.34, 0.25],
];
function torsoWD(y, out) {
  const T = TORSO_TABLE;
  if (y <= T[0][0]) { out[0] = T[0][1]; out[1] = T[0][2]; return out; }
  for (let i = 1; i < T.length; i++) {
    if (y <= T[i][0]) {
      const t = (y - T[i - 1][0]) / (T[i][0] - T[i - 1][0]);
      out[0] = T[i - 1][1] + (T[i][1] - T[i - 1][1]) * t;
      out[1] = T[i - 1][2] + (T[i][2] - T[i - 1][2]) * t;
      return out;
    }
  }
  const L = T[T.length - 1]; out[0] = L[1]; out[1] = L[2]; return out;
}

// ───────────────────────────── geometry helpers ─────────────────────────────
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Loft a superellipse cross-section through levels [y, width, depth, zCenter?].
function superLoft(levels, seg = 24, n = 4, caps = [true, true]) {
  const pos = [], idx = [];
  const cx = [], sz = [];
  for (let i = 0; i < seg; i++) {
    const t = (i / seg) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
    cx.push(Math.sign(c) * Math.pow(Math.abs(c), 2 / n));
    sz.push(Math.sign(s) * Math.pow(Math.abs(s), 2 / n));
  }
  for (const [y, w, d, zc = 0] of levels) for (let i = 0; i < seg; i++) pos.push(cx[i] * w / 2, y, zc + sz[i] * d / 2);
  const R = levels.length;
  for (let r = 0; r < R - 1; r++) for (let i = 0; i < seg; i++) {
    const a = r * seg + i, b = r * seg + (i + 1) % seg, c = (r + 1) * seg + i, e = (r + 1) * seg + (i + 1) % seg;
    idx.push(a, c, b, b, c, e);
  }
  if (caps[0]) {
    const ci = pos.length / 3, L = levels[0];
    pos.push(0, L[0], L[3] || 0);
    for (let i = 0; i < seg; i++) idx.push(ci, i, (i + 1) % seg);
  }
  if (caps[1]) {
    const ci = pos.length / 3, L = levels[R - 1], o = (R - 1) * seg;
    pos.push(0, L[0], L[3] || 0);
    for (let i = 0; i < seg; i++) idx.push(ci, o + (i + 1) % seg, o + i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Rounded box (centred), built from the loft so corners stay cheap.
function rbox(w, h, d, r = 0.01, seg = 16, n = 6) {
  r = Math.min(r, h / 2 - 1e-4, w / 2, d / 2);
  const lv = [], K = 3;
  for (let k = 0; k <= K; k++) {
    const p = (k / K) * Math.PI / 2, inset = r * (1 - Math.sin(p));
    lv.push([-h / 2 + r * (1 - Math.cos(p)), w - 2 * inset, d - 2 * inset]);
  }
  for (let k = K; k >= 0; k--) {
    const p = (k / K) * Math.PI / 2, inset = r * (1 - Math.sin(p));
    lv.push([h / 2 - r * (1 - Math.cos(p)), w - 2 * inset, d - 2 * inset]);
  }
  return superLoft(lv, seg, n);
}

// A curved eyelid shell on a sphere of radius R. Angles in degrees.
// Edge sits at angle aEdge (from the lens axis, toward +y), optionally arched.
function lidGeometry(R, aEdge, aFar, B, arch, lower) {
  const SA = 8, SB = 18, pos = [], idx = [];
  for (let i = 0; i <= SB; i++) {
    const u = -1 + (2 * i) / SB, b = u * B * DEG;
    const e = aEdge - arch * (1 - u * u);
    for (let j = 0; j <= SA; j++) {
      const a = (e + (aFar - e) * (j / SA)) * DEG * (lower ? -1 : 1);
      pos.push(R * Math.sin(b), R * Math.cos(b) * Math.sin(a), R * Math.cos(b) * Math.cos(a));
    }
  }
  for (let i = 0; i < SB; i++) for (let j = 0; j < SA; j++) {
    const a = i * (SA + 1) + j, b = a + 1, c = a + SA + 1, d = c + 1;
    if (lower) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Worn, lumpy scarf ring (torus-like), +z is the front.
function scarfGeometry(seed) {
  const rand = rng(seed), U = 44, V = 10, pos = [], idx = [];
  const ph = [rand() * 6, rand() * 6, rand() * 6];
  for (let u = 0; u < U; u++) {
    const th = (u / U) * Math.PI * 2, ct = Math.cos(th), st = Math.sin(th);
    const R = 0.19 + 0.012 * Math.sin(3 * th + ph[0]) + 0.007 * Math.sin(7 * th + ph[1]);
    const droop = -0.022 * Math.max(0, st) + 0.006 * Math.sin(5 * th + ph[2]);
    const rx = 0.058 + 0.01 * Math.sin(4 * th + ph[1]), ry = 0.042 + 0.006 * Math.sin(6 * th + ph[0]);
    for (let v = 0; v < V; v++) {
      const p = (v / V) * Math.PI * 2, cp = Math.cos(p), sp = Math.sin(p);
      const fold = 1 + 0.06 * Math.sin(3 * p + th * 5);
      pos.push(ct * (R + rx * cp * fold), droop + ry * sp * fold, st * (R + rx * cp * fold));
    }
  }
  for (let u = 0; u < U; u++) for (let v = 0; v < V; v++) {
    const a = u * V + v, b = ((u + 1) % U) * V + v, c = u * V + (v + 1) % V, e = ((u + 1) % U) * V + (v + 1) % V;
    idx.push(a, c, b, b, c, e);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// A flat cloth strip hanging from y=0 down to -h, bottom edge frayed.
function stripGeometry(w, h, t, rand) {
  const g = new THREE.BoxGeometry(w, h, t, 3, 3, 1);
  g.translate(0, -h / 2, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y < -h + 1e-4) p.setY(i, y - rand() * 0.028);
    if (Math.abs(p.getX(i)) > w / 2 - 1e-4) p.setX(i, p.getX(i) * (0.9 + rand() * 0.15));
  }
  g.computeVertexNormals();
  return g;
}

class Helix extends THREE.Curve {
  constructor(r, h, turns) { super(); this.r = r; this.h = h; this.turns = turns; }
  getPoint(t, target = new THREE.Vector3()) {
    const a = t * this.turns * Math.PI * 2;
    return target.set(this.r * Math.cos(a), -t * this.h, this.r * Math.sin(a));
  }
}

// Procedural wear: object-space fbm nudges roughness and adds faint grime.
const WEAR_GLSL = /* glsl */`
varying vec3 vWearPos;
float wHash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float wNoise(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(wHash(i), wHash(i + vec3(1,0,0)), f.x), mix(wHash(i + vec3(0,1,0)), wHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(wHash(i + vec3(0,0,1)), wHash(i + vec3(1,0,1)), f.x), mix(wHash(i + vec3(0,1,1)), wHash(i + vec3(1,1,1)), f.x), f.y), f.z); }
float wFbm(vec3 p){ return 0.55 * wNoise(p) + 0.3 * wNoise(p * 2.03 + 7.1) + 0.15 * wNoise(p * 4.11 + 3.7); }
`;
const glf = (v) => (Number.isInteger(v) ? v.toFixed(1) : v.toFixed(4));
function applyWear(mat, { scale = 10, amount = 0.25, grime = 0.12, stretch = [1, 1, 1] } = {}) {
  const sc = `vec3(${glf(scale * stretch[0])}, ${glf(scale * stretch[1])}, ${glf(scale * stretch[2])})`;
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec3 vWearPos;\n' + sh.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n  vWearPos = position;');
    sh.fragmentShader = WEAR_GLSL + sh.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
  float wearN = wFbm(vWearPos * ${sc});
  roughnessFactor = clamp(roughnessFactor + (wearN - 0.5) * ${glf(amount)}, 0.04, 1.0);
  diffuseColor.rgb *= 1.0 - ${glf(grime)} * smoothstep(0.52, 0.86, wearN);`);
  };
  const key = `wear:${sc}:${amount}:${grime}`;
  mat.customProgramCacheKey = () => key;
}

// ───────────────────────────── environment helper ─────────────────────────────
// A small procedural studio for reflections (no textures, no addons).
export function createStudioEnvironment(renderer) {
  const scene = new THREE.Scene();
  const box = new THREE.BoxGeometry(1, 1, 1);
  const room = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: 0x3a3e44, side: THREE.BackSide }));
  room.scale.set(12, 7, 12); room.position.y = 2.5; scene.add(room);
  const panel = (c, k, x, y, z, sx, sy, sz) => {
    const m = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) }));
    m.position.set(x, y, z); m.scale.set(sx, sy, sz); scene.add(m);
  };
  panel(0xfff1e0, 5, -3, 4, 3, 2.5, 0.1, 2.5);
  panel(0xe0ecff, 2.2, 4, 2, 1, 0.1, 2.5, 3);
  panel(0xffffff, 3, 0, 3, -5, 4, 1.5, 0.1);
  panel(0x202326, 1, 0, -0.95, 0, 12, 0.1, 12);
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(scene, 0.04).texture;
  pm.dispose();
  scene.traverse((o) => { if (o.material) o.material.dispose(); });
  box.dispose();
  return tex;
}

// ───────────────────────────── createJojo ─────────────────────────────
export function createJojo(options = {}) {
  const opts = {
    castShadow: true, receiveShadow: true, autoLensState: true,
    lensState: 'idle', pose: 'idle-ready', reducedMotion: null, transparent: false,
    ...options,
  };
  const geos = new Set(), mats = new Set();
  const G = (g) => { geos.add(g); return g; };
  const rand = rng(1234);

  // ── materials (shared) ──
  const std = (p, wear) => { const m = new THREE.MeshStandardMaterial(p); if (wear) applyWear(m, wear); mats.add(m); return m; };
  const M = {
    graphite: std({ color: 0x3c4046, metalness: 0.5, roughness: 0.5 }, { scale: 9, amount: 0.32, grime: 0.2 }),
    bronze: std({ color: 0x74502f, metalness: 0.55, roughness: 0.46 }, { scale: 8, amount: 0.34, grime: 0.24 }),
    steel: std({ color: 0xb4b9be, metalness: 0.95, roughness: 0.3 }, { scale: 5, amount: 0.24, grime: 0.06, stretch: [1, 36, 36] }),
    joint: std({ color: 0x6c7278, metalness: 0.9, roughness: 0.36 }, { scale: 11, amount: 0.22, grime: 0.14 }),
    dark: std({ color: 0x16181b, metalness: 0.35, roughness: 0.62 }),
    scarf: std({ color: 0x47484c, metalness: 0.0, roughness: 0.93 }, { scale: 28, amount: 0.12, grime: 0.4 }),
    lid: std({ color: 0x3c4046, metalness: 0.5, roughness: 0.48, side: THREE.DoubleSide }, { scale: 14, amount: 0.25, grime: 0.12 }),
    iris: std({ color: 0x000000, roughness: 0.55, metalness: 0, emissive: AMBER }),
    core: std({ color: 0x000000, roughness: 0.4, metalness: 0, emissive: AMBER }),
    stateLight: std({ color: 0x120c06, roughness: 0.35, metalness: 0, emissive: AMBER }),
    amber: std({ color: 0x241405, roughness: 0.35, metalness: 0, emissive: AMBER, emissiveIntensity: 1.0 }),
  };
  M.glass = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, metalness: 0, roughness: 0.04, transparent: true, opacity: 0.2,
    clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.7, depthWrite: false, emissive: 0x000000,
  });
  mats.add(M.glass);

  // ── scene-graph helpers ──
  const group = new THREE.Group(); group.name = 'Jojo';
  const J = {};
  const node = (name, parent, x = 0, y = 0, z = 0) => {
    const o = new THREE.Group(); o.name = name; o.position.set(x, y, z); parent.add(o); J[name] = o; return o;
  };
  const meshes = [];
  const add = (parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.scale.set(sx, sy, sz);
    m.castShadow = opts.castShadow && mat !== M.glass; m.receiveShadow = opts.receiveShadow;
    m.updateMatrix(); m.matrixAutoUpdate = false;
    parent.add(m); meshes.push(m); return m;
  };
  const dummy = new THREE.Object3D();
  const inst = (parent, geo, mat, list) => {
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((t, i) => {
      dummy.position.set(t[0], t[1], t[2]); dummy.rotation.set(t[3] || 0, t[4] || 0, t[5] || 0);
      dummy.scale.set(t[6] || 1, t[7] || 1, t[8] || 1); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix);
    });
    im.castShadow = opts.castShadow; im.receiveShadow = opts.receiveShadow;
    im.updateMatrix(); im.matrixAutoUpdate = false;
    parent.add(im); meshes.push(im); return im;
  };

  // ── shared geometries ──
  const g = {
    hex: G(new THREE.CylinderGeometry(0.013, 0.013, 0.009, 6).rotateX(Math.PI / 2)),
    rivet: G(new THREE.SphereGeometry(0.0075, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2)),
    jointX: G(new THREE.CylinderGeometry(1, 1, 1, 16).rotateZ(Math.PI / 2)),
    ball: G(new THREE.SphereGeometry(1, 16, 12)),
    upperArm: G(rbox(0.09, 0.155, 0.09, 0.02)),
    forearm: G(rbox(0.085, 0.135, 0.09, 0.02)),
    palm: G(rbox(0.058, 0.086, 0.108, 0.017)),
    finger: G(rbox(0.054, 0.066, 0.048, 0.015, 12)),
    thumb: G(rbox(0.045, 0.07, 0.043, 0.014, 12)),
    thigh: G(rbox(0.10, 0.12, 0.11, 0.024)),
    shin: G(rbox(0.095, 0.075, 0.10, 0.02)),
    footTop: G(rbox(0.122, 0.034, 0.19, 0.014)),
    sole: G(rbox(0.14, 0.014, 0.215, 0.006)),
    spring: G(new THREE.TubeGeometry(new Helix(0.03, 0.055, 4.5), 64, 0.0075, 6)),
    slat: G(rbox(1, 0.011, 0.014, 0.004, 8)),
  };

  // ════════════════ RIG ════════════════
  const root = node('root', group);
  const hips = node('hips', root, 0, 0.40, 0);

  // pelvis — widest part of the squared pear
  add(hips, G(superLoft([[-0.095, 0.50, 0.36], [-0.085, 0.57, 0.41], [-0.06, 0.62, 0.45], [0.0, 0.64, 0.46], [0.03, 0.63, 0.455]], 28, 4)), M.bronze);
  inst(hips, g.hex, M.joint, [
    [0.322, -0.03, 0, 0, Math.PI / 2], [-0.322, -0.03, 0, 0, -Math.PI / 2],
    [0.2, -0.03, 0.212, 0, 0.33], [-0.2, -0.03, 0.212, 0, -0.33],
    [0.2, -0.03, -0.212, 0, Math.PI - 0.33], [-0.2, -0.03, -0.212, 0, Math.PI + 0.33],
  ]);

  // legs
  for (const s of ['L', 'R']) {
    const sx = s === 'L' ? 1 : -1;
    const hip = node('hip' + s, hips, 0.15 * sx, -0.075, 0);
    add(hip, g.jointX, M.joint, 0, 0, 0, 0, 0, 0, 0.07, 0.052, 0.052);
    add(hip, g.thigh, M.graphite, 0, -0.075, 0);
    const knee = node('knee' + s, hip, 0, -0.14, 0);
    add(knee, g.jointX, M.joint, 0, 0, 0, 0, 0, 0, 0.095, 0.043, 0.043);
    add(knee, g.jointX, M.dark, 0, 0, 0, 0, 0, 0, 0.1, 0.022, 0.022);
    add(knee, g.shin, M.bronze, 0, -0.045, 0);
    add(knee, g.spring, M.steel, 0, -0.08, 0);
    const ankle = node('ankle' + s, knee, 0, -0.14, 0);
    add(ankle, g.jointX, M.joint, 0, -0.002, 0, 0, 0, 0, 0.07, 0.022, 0.022);
    add(ankle, g.footTop, M.graphite, 0, -0.019, 0.032);
    add(ankle, g.sole, M.dark, 0, -0.038, 0.035);
  }

  // torso — segmented armour bands
  const torso = node('torso', hips, 0, 0.03, 0);
  const band = (y0, y1, w0, w1, d0, d1, c = 0.012) =>
    superLoft([[y0, w0 - 2 * c, d0 - 2 * c], [y0 + c, w0, d0], [y1 - c, w1, d1], [y1, w1 - 2 * c, d1 - 2 * c]], 28, 4);
  add(torso, G(superLoft([[0, 0.605, 0.44], [0.15, 0.575, 0.415], [0.30, 0.53, 0.39], [0.42, 0.49, 0.36], [0.49, 0.40, 0.29]], 28, 4)), M.dark);
  add(torso, G(band(0.0, 0.15, 0.62, 0.59, 0.45, 0.43)), M.graphite);
  add(torso, G(band(0.15, 0.30, 0.59, 0.545, 0.43, 0.405)), M.bronze);
  add(torso, G(superLoft([[0.30, 0.52, 0.38], [0.312, 0.545, 0.405], [0.42, 0.505, 0.375], [0.46, 0.48, 0.355], [0.485, 0.43, 0.32], [0.50, 0.34, 0.25]], 28, 4)), M.graphite);

  const wd = [0, 0];
  const onFront = (x, y, back = false, lift = 0.004) => { // point + yaw on the superellipse surface
    torsoWD(y, wd); const a = wd[0] / 2, b = wd[1] / 2;
    const u = Math.min(0.98, Math.abs(x) / a);
    const z = b * Math.pow(1 - Math.pow(u, 4), 0.25);
    const nx = Math.sign(x) * Math.pow(Math.abs(x), 3) / Math.pow(a, 4), nz = Math.pow(z, 3) / Math.pow(b, 4);
    const yaw = Math.atan2(nx, nz), l = Math.hypot(nx, nz) || 1;
    const zz = back ? -z : z;
    return [x + (nx / l) * lift, y, zz + (back ? -1 : 1) * (nz / l) * lift, 0, back ? Math.PI - yaw : yaw];
  };
  // chest speaker grille
  const gz = onFront(0, 0.385)[2];
  add(torso, G(rbox(0.23, 0.13, 0.03, 0.012)), M.bronze, 0, 0.385, gz - 0.006);
  add(torso, G(rbox(0.20, 0.10, 0.02, 0.008)), M.dark, 0, 0.385, gz + 0.003);
  inst(torso, g.slat, M.joint, [-0.036, -0.018, 0, 0.018, 0.036].map((dy) => [0, 0.385 + dy, gz + 0.012, 0, 0, 0, 0.18, 1, 1]));
  // belly light
  const bz = onFront(0, 0.215)[2];
  add(torso, G(new THREE.TorusGeometry(0.031, 0.009, 8, 24)), M.steel, 0, 0.215, bz);
  add(torso, G(new THREE.CircleGeometry(0.03, 20)), M.dark, 0, 0.215, bz - 0.002);
  add(torso, G(new THREE.SphereGeometry(0.025, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2)), M.stateLight, 0, 0.215, bz, 0, 0, 0, 1, 1, 0.6);
  // bolts
  inst(torso, g.hex, M.joint, [
    onFront(0.22, 0.075), onFront(-0.22, 0.075), onFront(0.20, 0.225), onFront(-0.20, 0.225),
    onFront(0.155, 0.43), onFront(-0.155, 0.43), onFront(0.155, 0.335), onFront(-0.155, 0.335),
    onFront(0.15, 0.4, true), onFront(-0.15, 0.4, true), onFront(0.18, 0.15, true), onFront(-0.18, 0.15, true),
    [0.302, 0.075, 0, 0, Math.PI / 2], [-0.302, 0.075, 0, 0, -Math.PI / 2],
    [0.285, 0.225, 0, 0, Math.PI / 2], [-0.285, 0.225, 0, 0, -Math.PI / 2],
  ]);

  // scarf (on the torso so the head can turn freely inside it)
  add(torso, G(scarfGeometry(7)), M.scarf, 0, 0.505, -0.01);
  const strips = [];
  const stripGeo1 = G(stripGeometry(0.056, 0.095, 0.012, rand));
  const stripGeo2 = G(stripGeometry(0.05, 0.075, 0.011, rand));
  for (const [deg, len, front, phase] of [[64, 1.0, true, 0], [116, 0.75, true, 1.9], [250, 1.15, false, 3.7]]) {
    const th = deg * DEG, r = 0.235;
    const p = new THREE.Group();
    p.position.set(Math.cos(th) * r, 0.47, Math.sin(th) * r - 0.01);
    p.rotation.set(0, Math.PI / 2 - th, 0);
    p.scale.set(1, len, 1);
    torso.add(p);
    add(p, stripGeo1, M.scarf);
    const p2 = new THREE.Group(); p2.position.y = -0.09; p.add(p2);
    add(p2, stripGeo2, M.scarf);
    strips.push({ p, p2, yaw: Math.PI / 2 - th, front, phase });
  }

  // shoulder sockets
  for (const sx of [1, -1]) add(torso, g.jointX, M.dark, 0.262 * sx, 0.415, 0, 0, 0, 0, 0.04, 0.05, 0.05);

  // arms
  for (const s of ['L', 'R']) {
    const sx = s === 'L' ? 1 : -1;
    const sh = node('shoulder' + s, torso, 0.30 * sx, 0.415, 0);
    add(sh, g.ball, M.joint, 0, 0, 0, 0, 0, 0, 0.058, 0.058, 0.058);
    add(sh, g.upperArm, M.graphite, 0, -0.105, 0);
    const el = node('elbow' + s, sh, 0, -0.20, 0);
    add(el, g.jointX, M.joint, 0, 0, 0, 0, 0, 0, 0.1, 0.043, 0.043);
    add(el, g.jointX, M.dark, 0, 0, 0, 0, 0, 0, 0.104, 0.02, 0.02);
    add(el, g.forearm, M.bronze, 0, -0.09, 0);
    const wr = node('wrist' + s, el, 0, -0.175, 0);
    add(wr, g.ball, M.joint, 0, 0, 0, 0, 0, 0, 0.034, 0.034, 0.034);
    add(wr, g.palm, M.graphite, 0, -0.06, 0);
    node('palm' + s, wr, -0.044 * sx, -0.064, 0); // IK anchor on the palm face
    const fg = node('fingers' + s, wr, 0, -0.099, 0);
    for (const fz of [0.0275, -0.0275]) {
      const f = new THREE.Group(); f.position.set(0, 0, fz); fg.add(f);
      add(f, g.finger, M.graphite, 0, -0.03, 0);
    }
    const th = node('thumb' + s, wr, -0.006 * sx, -0.032, 0.056);
    add(th, g.thumb, M.bronze, 0, -0.03, 0);
  }

  // neck + head
  const neck = node('neck', torso, 0, 0.485, -0.01);
  add(neck, G(new THREE.CylinderGeometry(0.075, 0.085, 0.10, 14)), M.joint, 0, 0.03, 0);
  const head = node('head', neck, 0, 0.085, 0.10); // forward pivot: nodding doesn't sink the face into the scarf
  const HZ = -0.10; // head-shell centre z, relative to the head pivot
  add(head, G(superLoft([[0.0, 0.44, 0.36, HZ], [0.012, 0.52, 0.42, HZ], [0.04, 0.555, 0.455, HZ], [0.24, 0.56, 0.46, HZ],
    [0.44, 0.555, 0.455, HZ], [0.468, 0.52, 0.42, HZ], [0.48, 0.44, 0.35, HZ]], 32, 4.6)), M.graphite);
  inst(head, g.hex, M.joint, [[0.215, 0.44, 0.112, 0, 0.28], [-0.215, 0.44, 0.112, 0, -0.28], [0.215, 0.045, 0.112, 0, 0.28], [-0.215, 0.045, 0.112, 0, -0.28]]);

  // lens
  const LENS_Y = 0.29, LENS_Z = 0.13;
  const lens = node('lens', head, 0, LENS_Y, LENS_Z);
  const bez = [[0.136, -0.03], [0.136, 0.012], [0.142, 0.022], [0.158, 0.027], [0.172, 0.021], [0.18, 0.006], [0.182, -0.03]];
  add(lens, G(new THREE.LatheGeometry(bez.map(([r, z]) => new THREE.Vector2(r, z)), 44).rotateX(Math.PI / 2)), M.steel);
  inst(lens, g.rivet, M.joint, Array.from({ length: 10 }, (_, i) => {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 10; return [Math.cos(a) * 0.158, Math.sin(a) * 0.158, 0.026];
  }));
  add(lens, G(new THREE.CylinderGeometry(0.137, 0.137, 0.006, 32).rotateX(Math.PI / 2)), M.dark, 0, 0, 0.004);
  const iris = node('iris', lens, 0, 0, 0.0085);
  add(iris, G(new THREE.RingGeometry(0.058, 0.105, 36)), M.iris);
  add(iris, G(new THREE.RingGeometry(0.105, 0.112, 36)), M.joint, 0, 0, 0.001);
  const pupil = node('pupil', iris, 0, 0, 0.001);
  add(pupil, G(new THREE.RingGeometry(0.042, 0.058, 28)), M.dark);
  add(pupil, G(new THREE.CircleGeometry(0.042, 28)), M.core, 0, 0, 0.001);
  const DOME_R = 0.185, DOME_C = 0.015 - Math.sqrt(DOME_R * DOME_R - 0.136 * 0.136);
  add(lens, G(new THREE.SphereGeometry(DOME_R, 36, 8, 0, Math.PI * 2, 0, Math.asin(0.136 / DOME_R)).rotateX(Math.PI / 2)), M.glass, 0, 0, DOME_C);
  // eyelids: shells on spheres concentric with the dome; they hide inside the bezel when open
  const LID_ARCH = 28;
  const lidU = node('eyelidUpper', lens, 0, 0, DOME_C);
  add(lidU, G(lidGeometry(0.197, 50, 112, 56, 4, false)), M.lid);
  const lidL = node('eyelidLower', lens, 0, 0, DOME_C);
  add(lidL, G(lidGeometry(0.192, 50, 128, 56, LID_ARCH, true)), M.lid);

  // beak, cheeks
  add(head, G(rbox(0.10, 0.058, 0.075, 0.016)), M.bronze, 0, 0.07, 0.15);
  add(head, G(rbox(0.082, 0.006, 0.01, 0.002, 8)), M.dark, 0, 0.064, 0.1875);
  for (const sx of [1, -1]) {
    add(head, G(rbox(0.052, 0.04, 0.012, 0.006, 12)), M.joint, 0.15 * sx, 0.085, 0.124);
    add(head, G(rbox(0.04, 0.028, 0.012, 0.005, 12)), M.stateLight, 0.15 * sx, 0.085, 0.13);
  }
  // ear pods (joints)
  for (const s of ['L', 'R']) {
    const sx = s === 'L' ? 1 : -1;
    const ear = node('ear' + s, head, 0.278 * sx, 0.26, HZ);
    add(ear, G(new THREE.CylinderGeometry(0.088, 0.092, 0.05, 28).rotateZ(Math.PI / 2)), M.steel, 0.02 * sx, 0, 0);
    add(ear, G(new THREE.TorusGeometry(0.062, 0.008, 8, 28).rotateY(Math.PI / 2)), M.amber, 0.047 * sx, 0, 0);
    add(ear, G(new THREE.CylinderGeometry(0.034, 0.034, 0.012, 20).rotateZ(Math.PI / 2)), M.joint, 0.048 * sx, 0, 0);
    node('a_ear' + s, ear, 0.07 * sx, 0, 0);
    node('a_earBack' + s, head, 0.33 * sx, 0.24, HZ - 0.13);
    node('a_beakSide' + s, head, 0.072 * sx, 0.075, 0.19);
  }
  node('a_beak', head, 0, 0.07, 0.205);
  node('a_chin', head, 0, -0.03, 0.165);
  // top vent
  add(head, G(new THREE.CylinderGeometry(0.08, 0.085, 0.014, 28)), M.dark, 0, 0.487, HZ);
  add(head, G(new THREE.TorusGeometry(0.085, 0.009, 8, 32).rotateX(Math.PI / 2)), M.amber, 0, 0.49, HZ);
  inst(head, g.slat, M.joint, [-0.045, -0.015, 0.015, 0.045].map((z) => [0, 0.496, HZ + z, 0, 0, 0, 2 * Math.sqrt(0.066 ** 2 - z * z), 0.8, 1]));

  // rest transforms
  const REST = {};
  for (const n of JOINTS) REST[n] = J[n].position.clone();
  const THUMB_REST = -25 * DEG;

  // ════════════════ CHANNELS ════════════════
  const LMIN = new Float32Array(NCH), LMAX = new Float32Array(NCH);
  for (const n of JOINTS) {
    const base = n.replace(/[LR]$/, '');
    const lim = LIMITS[base] || LIMITS[n];
    const right = /R$/.test(n) && n !== 'torso' && LIMITS[base] && base !== n;
    const j = R3(n);
    LMIN[j] = lim[0] * DEG; LMAX[j] = lim[1] * DEG;
    if (right) { LMIN[j + 1] = -lim[3] * DEG; LMAX[j + 1] = -lim[2] * DEG; LMIN[j + 2] = -lim[5] * DEG; LMAX[j + 2] = -lim[4] * DEG; } else { LMIN[j + 1] = lim[2] * DEG; LMAX[j + 1] = lim[3] * DEG; LMIN[j + 2] = lim[4] * DEG; LMAX[j + 2] = lim[5] * DEG; }
  }
  const setLim = (i, a, b) => { LMIN[i] = a; LMAX[i] = b; };
  setLim(C.ROOT_PX, -0.06, 0.06); setLim(C.ROOT_PY, -0.08, 0.06); setLim(C.ROOT_PZ, -0.06, 0.06);
  setLim(C.SHL_PY, -0.02, 0.05); setLim(C.SHR_PY, -0.02, 0.05); setLim(C.SHL_PZ, -0.02, 0.05); setLim(C.SHR_PZ, -0.02, 0.05); setLim(C.NECK_PY, -0.035, 0.02);
  for (const i of [C.LID_U, C.LID_L, C.GRIP_L, C.GRIP_R, C.THUMB_L, C.THUMB_R]) setLim(i, 0, 1);
  setLim(C.PUP_X, -1, 1); setLim(C.PUP_Y, -1, 1); setLim(C.PUP_S, 0.4, 1.7); setLim(C.GAIN, 0, 1.6);

  const fingerGroups = { L: J.fingersL.children, R: J.fingersR.children };
  function applyChannels(v) {
    for (let k = 0; k < JOINTS.length; k++) {
      const j = k * 3; J[JOINTS[k]].rotation.set(v[j], v[j + 1], v[j + 2]);
    }
    J.root.position.set(v[C.ROOT_PX], v[C.ROOT_PY], v[C.ROOT_PZ]);
    J.shoulderL.position.y = REST.shoulderL.y + v[C.SHL_PY];
    J.shoulderR.position.y = REST.shoulderR.y + v[C.SHR_PY];
    J.shoulderL.position.z = REST.shoulderL.z + v[C.SHL_PZ];
    J.shoulderR.position.z = REST.shoulderR.z + v[C.SHR_PZ];
    J.neck.position.y = REST.neck.y + v[C.NECK_PY];
    J.eyelidUpper.rotation.x = v[C.LID_U] * 50 * DEG;
    J.eyelidLower.rotation.x = (28 - v[C.LID_L] * 78) * DEG;
    for (const s of ['L', 'R']) {
      const sx = s === 'L' ? 1 : -1;
      const grip = v[s === 'L' ? C.GRIP_L : C.GRIP_R], th = v[s === 'L' ? C.THUMB_L : C.THUMB_R];
      const fg = fingerGroups[s];
      fg[0].rotation.z = -grip * 100 * DEG * sx;
      fg[1].rotation.z = -grip * 92 * DEG * sx;
      J['thumb' + s].rotation.set(THUMB_REST - th * 72 * DEG, 0, -grip * (1 - th) * 35 * DEG * sx);
    }
    J.iris.position.x = v[C.PUP_X] * 0.03;
    J.iris.position.y = v[C.PUP_Y] * 0.03;
  }
  const clampInto = (src, dst) => { for (let i = 0; i < NCH; i++) { const x = src[i]; dst[i] = x < LMIN[i] ? LMIN[i] : x > LMAX[i] ? LMAX[i] : x; } };

  // ════════════════ POSES ════════════════
  const REST_ARM = { s: [-4, 0, 12], e: -14, w: [0, 0, 0], grip: 0.3, thumb: 0.1 };
  const LEG_LEN = 0.28;
  function buildBase(spec) {
    const v = new Float32Array(NCH);
    const rot = (name, a, mirror = false) => {
      if (!a) return; const j = R3(name), m = mirror ? -1 : 1;
      v[j] += a[0] * DEG; v[j + 1] += m * a[1] * DEG; v[j + 2] += m * a[2] * DEG;
    };
    rot('root', spec.root); rot('hips', spec.hips); rot('torso', spec.torso); rot('neck', spec.neck); rot('head', spec.head);
    rot('earL', spec.earL || spec.ears); rot('earR', spec.earR || spec.ears, true);
    for (const s of ['L', 'R']) {
      const a = { ...REST_ARM, ...(spec['arm' + s] || spec.arms || {}) };
      rot('shoulder' + s, a.s, s === 'R'); v[R3('elbow' + s)] = a.e * DEG; rot('wrist' + s, a.w, s === 'R');
      v[s === 'L' ? C.GRIP_L : C.GRIP_R] = a.grip; v[s === 'L' ? C.THUMB_L : C.THUMB_R] = a.thumb;
      const leg = spec['leg' + s] || {};
      rot('hip' + s, leg.h, s === 'R'); if (leg.k) v[R3('knee' + s)] += leg.k * DEG; rot('ankle' + s, leg.a, s === 'R');
    }
    if (spec.crouch) {
      const t = spec.crouch;
      for (const s of ['L', 'R']) { v[R3('hip' + s)] -= t * DEG; v[R3('knee' + s)] += 2 * t * DEG; v[R3('ankle' + s)] -= t * DEG; }
      v[C.ROOT_PY] -= LEG_LEN * (1 - Math.cos(t * DEG));
    }
    if (spec.pos) { v[C.ROOT_PX] += spec.pos[0] || 0; v[C.ROOT_PY] += spec.pos[1] || 0; v[C.ROOT_PZ] += spec.pos[2] || 0; }
    v[C.SHL_PY] = v[C.SHR_PY] = spec.shrug || 0;
    v[C.SHL_PZ] = spec.protractL ?? spec.protract ?? 0; v[C.SHR_PZ] = spec.protractR ?? spec.protract ?? 0;
    v[C.NECK_PY] = spec.neckDrop || 0;
    v[C.LID_U] = spec.lidU ?? 0.12; v[C.LID_L] = spec.lidL ?? 0;
    v[C.PUP_X] = spec.pupil ? spec.pupil[0] : 0; v[C.PUP_Y] = spec.pupil ? spec.pupil[1] : 0;
    v[C.PUP_S] = spec.pupilScale ?? 1; v[C.GAIN] = spec.gain ?? 1;
    return v;
  }
  function mirrorBase(src) {
    const v = new Float32Array(src);
    for (const n of ['root', 'hips', 'torso', 'neck', 'head']) { const j = R3(n); v[j + 1] = -src[j + 1]; v[j + 2] = -src[j + 2]; }
    for (const b of ['ear', 'shoulder', 'elbow', 'wrist', 'hip', 'knee', 'ankle']) {
      const l = R3(b + 'L'), r = R3(b + 'R');
      v[l] = src[r]; v[l + 1] = -src[r + 1]; v[l + 2] = -src[r + 2];
      v[r] = src[l]; v[r + 1] = -src[l + 1]; v[r + 2] = -src[l + 2];
    }
    v[C.ROOT_PX] = -src[C.ROOT_PX]; v[C.PUP_X] = -src[C.PUP_X];
    [v[C.SHL_PY], v[C.SHR_PY]] = [src[C.SHR_PY], src[C.SHL_PY]];
    [v[C.SHL_PZ], v[C.SHR_PZ]] = [src[C.SHR_PZ], src[C.SHL_PZ]];
    [v[C.GRIP_L], v[C.GRIP_R]] = [src[C.GRIP_R], src[C.GRIP_L]];
    [v[C.THUMB_L], v[C.THUMB_R]] = [src[C.THUMB_R], src[C.THUMB_L]];
    return v;
  }
  // Reach spec helpers. Vectors are in the anchor's frame and authored for the LEFT hand.
  const reach = (side, anchor, o) => ({ side, anchor, ...o });
  const both = (anchorBase, o) => [
    reach('L', anchorBase === 'torso' ? 'torso' : anchorBase + 'L', o),
    reach('R', anchorBase === 'torso' ? 'torso' : anchorBase + 'R', mirrorReachOpts(o)),
  ];
  function mirrorReachOpts(o) {
    const mx = (a) => (a ? [-a[0], a[1], a[2]] : a);
    return { ...o, offset: mx(o.offset), normal: mx(o.normal), fingers: mx(o.fingers) };
  }

  const SPECS = {
    'idle-ready': { head: [3, 0, 0], lidU: 0.12, motion: 'breathe' },
    'mic-off': {
      torso: [6, 0, 0], neck: [6, 0, 0], head: [10, 0, 0], neckDrop: -0.018, shrug: 0.04,
      lidU: 0.55, lidL: 0.38, gain: 0.3, pupilScale: 0.8, blink: 'none', motion: 'cower', ears: [0, 0, 0],
      reach: both('a_ear', { offset: [0.0, 0.005, 0.0], normal: [-1, 0, 0], fingers: [0.15, 1, -0.45], grip: 0.08, thumb: 0, seed: { s: [-20, 10, 120], e: -70, w: [0, 0, 0] } }),
    },
    'phone-muted': {
      hips: [3, 5, 0], torso: [10, 16, 0], neck: [0, -8, 0], head: [6, -12, -4], shrug: 0.02, protractR: 0.035, lidU: 0, lidL: 0.05, pupil: [0.25, 0], motion: 'breathe',
      reach: [reach('R', 'a_beak', { offset: [-0.008, -0.005, 0.0], normal: [0, 0, -1], fingers: [-0.55, 0.85, 0], grip: 0.05, thumb: 0, seed: { s: [-95, -30, -10], e: -90, w: [0, 60, 0] } })],
    },
    'low-volume': {
      hips: [3, 0, 0], torso: [11, 12, 0], neck: [4, -8, 0], head: [8, -12, 6], lidU: 0.32, lidL: 0.18, pupil: [0.55, -0.1], motion: 'breathe',
      reach: [reach('R', 'a_beakSideR', { offset: [-0.012, 0.0, 0.0], normal: [1, 0, 0], fingers: [0, 0.35, 1], grip: 0.45, thumb: 0.2, seed: { s: [-90, -20, 10], e: -110, w: [0, 0, 0] } })],
    },
    done: {
      head: [-2, 0, 8], lidU: 0.04, lidL: 0.52, motion: 'happy', shrug: 0.01,
      reach: [reach('R', 'torso', { offset: [-0.43, 0.44, 0.2], normal: [1, 0, 0], fingers: [0, 0, 1], grip: 1, thumb: 1, seed: { s: [-30, 0, 40], e: -100, w: [0, 0, 0] } })],
    },
    'speaking-a': {
      head: [-3, 7, -3], lidU: 0.1, motion: 'speak',
      reach: [reach('L', 'torso', { offset: [0.34, 0.2, 0.26], normal: [-0.1, 1, 0.1], fingers: [0.35, 0, 1], grip: 0.15, thumb: 0.15, seed: { s: [-40, 0, 25], e: -80, w: [0, 80, 0] } })],
      armR: { s: [-10, 0, 13], e: -30, grip: 0.3 },
    },
    'speaking-b': {
      head: [2, -7, 3], lidU: 0.1, motion: 'speak',
      reach: [reach('R', 'torso', { offset: [-0.33, 0.27, 0.25], normal: [0.15, 0.75, 0.6], fingers: [-0.3, 0.3, 1], grip: 0.15, thumb: 0.15, seed: { s: [-50, 0, 25], e: -80, w: [0, 80, 0] } })],
      armL: { s: [-8, 0, 13], e: -26, grip: 0.3 },
    },
    'didnt-understand': {
      neck: [0, 0, 4], head: [-4, -6, 14], lidU: 0.4, lidL: 0.34, pupil: [0.3, 0.25], motion: 'puzzled',
      reach: [reach('L', 'torso', { offset: [0.38, 0.6, 0.12], normal: [-0.2, 0.25, 1], fingers: [0.15, 1, 0], grip: 0.25, thumb: 0.3, seed: { s: [-30, 0, 60], e: -110, w: [0, 0, 0] } })],
    },
    error: {
      crouch: 8, torso: [-5, 0, 0], head: [4, 0, 0], shrug: 0.045, neckDrop: -0.03, lidU: 0, lidL: 0, pupilScale: 0.55,
      lens: 'error', blink: 'none', motion: 'shake', ears: [0, 0, 8],
      reach: both('torso', { offset: [0.28, 0.66, 0.2], normal: [0, 0, 1], fingers: [0.15, 1, 0], grip: 0, thumb: 0.35, seed: { s: [-40, 0, 40], e: -120, w: [0, 0, 0] } }),
    },
    'doesnt-know': {
      shrug: 0.04, head: [-2, 0, 10], lidU: 0.16, lidL: 0.28, pupil: [0.25, 0.55], motion: 'shrug',
      reach: both('torso', { offset: [0.4, 0.2, 0.2], normal: [0, 1, 0], fingers: [0.45, 0, 1], grip: 0, thumb: 0.4, seed: { s: [-30, 0, 35], e: -90, w: [0, 90, 0] } }),
    },
    waiting: {
      lidU: 0.28, motion: 'wait', lookHandled: true,
      reach: both('torso', { offset: [0.315, 0.05, 0.0], normal: [-1, 0, 0], fingers: [0, -0.2, 1], grip: 0.5, thumb: 0.2, contact: true, seed: { s: [10, 0, 40], e: -110, w: [0, 0, 0] } }),
    },
    lockout: {
      head: [-6, 0, 0], lidU: 0.44, lidL: 0.14, lens: 'error', motion: 'breathe', protract: 0.045,
      reach: [
        reach('L', 'torso', { offset: [-0.015, 0.345, 0.3], normal: [0, 0, -1], fingers: [-1, -0.1, 0], grip: 0.7, thumb: 0, seed: { s: [-60, 40, 20], e: -120, w: [0, 0, 0] } }),
        reach('R', 'torso', { offset: [0.015, 0.265, 0.285], normal: [0, 0, -1], fingers: [1, 0.1, 0], grip: 0.7, thumb: 0, seed: { s: [-60, -40, -20], e: -120, w: [0, 0, 0] } }),
      ],
    },
    'long-idle': {
      crouch: 5, torso: [5, 0, 0], neck: [10, 0, 0], head: [18, 0, -6], lidU: 0.7, lidL: 0.2, gain: 0.65,
      arms: { s: [-2, 0, 10], e: -6, grip: 0.12, thumb: 0 }, blink: 'slow', motion: 'sleepy',
    },
    thinking: {
      hips: [0, 5, 0], torso: [6, 14, 0], neck: [0, -6, 0], head: [-9, -6, -6], protract: 0.035, lidU: 0.12, lidL: 0.3, pupil: [0.4, 0.8], motion: 'think',
      reach: [
        reach('R', 'a_chin', { offset: [0, 0, 0], normal: [0, 1, 0.2], fingers: [0.2, 0.2, 1], grip: 0.75, thumb: 0.3, seed: { s: [-60, -10, 10], e: -130, w: [0, 0, 0] } }),
        reach('L', 'torso', { offset: [0.12, 0.2, 0.262], normal: [0, 0, -1], fingers: [-0.6, -0.4, 0], grip: 0.2, thumb: 0.2, contact: true, seed: { s: [-30, 20, 20], e: -80, w: [0, 0, 0] } }),
      ],
    },
    'loading-a': {
      hips: [0, 0, 4], torso: [0, 0, -4], head: [0, 0, -2], pos: [0, 0.012, 0], motion: 'waddle',
      legL: { h: [-38, 0, 3], k: 68, a: [-28, 0, -3] }, legR: { h: [0, 0, 4], a: [0, 0, -4] },
      armL: { s: [10, 0, 14], e: -12 }, armR: { s: [-18, 0, 16], e: -30 },
    },
    tired: {
      crouch: 14, hips: [4, 0, 0], torso: [13, 0, 0], neck: [4, 0, 0], head: [7, 0, 0], shrug: -0.012,
      lidU: 0.58, lidL: 0.12, gain: 0.55, arms: { s: [12, 0, 9], e: -4, grip: 0.08, thumb: 0 }, blink: 'slow', motion: 'tired',
    },
    'looking-around': { lidU: 0.1, motion: 'scan', lookHandled: true, staticLook: 0.6 },
    listening: {
      torso: [0, -5, -3], head: [2, -8, -11], lidU: 0.22, lidL: 0.16, pupil: [0.45, 0.1], motion: 'listen', earL: [0, 18, 0],
      reach: [reach('L', 'a_earBackL', { offset: [0, 0, 0], normal: [0, 0, 1], fingers: [0.1, 1, 0.25], grip: 0.4, thumb: 0.2, seed: { s: [-10, -20, 110], e: -110, w: [0, 0, 0] } })],
    },
    'loading-still': { head: [2, 0, 0], lidU: 0.15, motion: 'breathe' },
  };

  // ── IK pre-solve (runs once): positions the hands on head/torso anchors ──
  const tmpV = new THREE.Vector3(), tmpN = new THREE.Vector3(), tmpF = new THREE.Vector3(), tmpL = new THREE.Vector3();
  const invTorso = new THREE.Matrix4();
  function solveReach(base, r) {
    const s = r.side, sx = s === 'L' ? 1 : -1;
    if (r.seed) {
      const seed = { ...REST_ARM, ...r.seed }, m = s === 'R' ? -1 : 1;
      const js = R3('shoulder' + s), jw = R3('wrist' + s);
      base[js] = seed.s[0] * DEG; base[js + 1] = m * seed.s[1] * DEG; base[js + 2] = m * seed.s[2] * DEG;
      base[R3('elbow' + s)] = seed.e * DEG;
      base[jw] = seed.w[0] * DEG; base[jw + 1] = m * seed.w[1] * DEG; base[jw + 2] = m * seed.w[2] * DEG;
    }
    if (r.grip != null) base[s === 'L' ? C.GRIP_L : C.GRIP_R] = r.grip;
    if (r.thumb != null) base[s === 'L' ? C.THUMB_L : C.THUMB_R] = r.thumb;
    const work = new Float32Array(NCH); clampInto(base, work);
    applyChannels(work); group.updateMatrixWorld(true);
    const anchor = J[r.anchor];
    const target = anchor.localToWorld(new THREE.Vector3(...(r.offset || [0, 0, 0])));
    const q = anchor.getWorldQuaternion(new THREE.Quaternion());
    const nDes = r.normal ? new THREE.Vector3(...r.normal).normalize().applyQuaternion(q) : null;
    const fDes = r.fingers ? new THREE.Vector3(...r.fingers).normalize().applyQuaternion(q) : null;
    invTorso.copy(J.torso.matrixWorld).invert();
    const vars = [R3('shoulder' + s), R3('shoulder' + s) + 1, R3('shoulder' + s) + 2, R3('elbow' + s), R3('wrist' + s), R3('wrist' + s) + 1, R3('wrist' + s) + 2];
    const seed = vars.map((i) => work[i]);
    const sh = J['shoulder' + s], wr = J['wrist' + s], el = J['elbow' + s], palm = J['palm' + s];
    const WN = 0.12, WF = 0.1, MU = 0.012, WC = 0.6;
    const m = 3 + (nDes ? 3 : 0) + (fDes ? 3 : 0) + vars.length + 4;
    const F = (th, out) => {
      sh.rotation.set(th[0], th[1], th[2]); el.rotation.x = th[3]; wr.rotation.set(th[4], th[5], th[6]);
      sh.updateMatrixWorld(true);
      palm.getWorldPosition(tmpV); let k = 0;
      out[k++] = tmpV.x; out[k++] = tmpV.y; out[k++] = tmpV.z;
      const e = wr.matrixWorld.elements;
      if (nDes) { tmpN.set(-sx * e[0], -sx * e[1], -sx * e[2]).normalize(); out[k++] = tmpN.x * WN; out[k++] = tmpN.y * WN; out[k++] = tmpN.z * WN; }
      if (fDes) { tmpF.set(-e[4], -e[5], -e[6]).normalize(); out[k++] = tmpF.x * WF; out[k++] = tmpF.y * WF; out[k++] = tmpF.z * WF; }
      for (let i = 0; i < th.length; i++) out[k++] = th[i] * MU;
      // keep-out: elbow, mid-forearm, wrist, hand must stay outside the torso
      const pts = [el, null, wr, r.contact ? null : palm];
      for (let p = 0; p < 4; p++) {
        if (p === 1) { el.getWorldPosition(tmpL); wr.getWorldPosition(tmpV); tmpL.add(tmpV).multiplyScalar(0.5); } else if (pts[p]) pts[p].getWorldPosition(tmpL); else { out[k++] = 0; continue; }
        tmpL.applyMatrix4(invTorso);
        let pen = 0;
        if (tmpL.y > -0.14 && tmpL.y < 0.53) {
          torsoWD(tmpL.y, wd);
          const sv = Math.pow(Math.abs(tmpL.x) / (wd[0] / 2 + 0.045), 4) + Math.pow(Math.abs(tmpL.z) / (wd[1] / 2 + 0.045), 4);
          pen = Math.max(0, 1 - sv);
        }
        out[k++] = pen * WC;
      }
      return out;
    };
    const des = new Float64Array(m); {
      let k = 0; des[k++] = target.x; des[k++] = target.y; des[k++] = target.z;
      if (nDes) { des[k++] = nDes.x * WN; des[k++] = nDes.y * WN; des[k++] = nDes.z * WN; }
      if (fDes) { des[k++] = fDes.x * WF; des[k++] = fDes.y * WF; des[k++] = fDes.z * WF; }
      for (let i = 0; i < seed.length; i++) des[k++] = seed[i] * MU;
    }
    const n = vars.length, th = seed.slice(), f0 = new Float64Array(m), f1 = new Float64Array(m);
    const Jm = new Float64Array(m * n), A = new Float64Array(n * n), bb = new Float64Array(n);
    const lo = vars.map((i) => LMIN[i]), hi = vars.map((i) => LMAX[i]);
    for (let it = 0; it < 90; it++) {
      F(th, f0);
      for (let c = 0; c < n; c++) {
        const h = 1e-3, o = th[c]; th[c] = o + h; F(th, f1); th[c] = o;
        for (let rr = 0; rr < m; rr++) Jm[rr * n + c] = (f1[rr] - f0[rr]) / h;
      }
      for (let i = 0; i < n; i++) {
        bb[i] = 0; for (let rr = 0; rr < m; rr++) bb[i] += Jm[rr * n + i] * (des[rr] - f0[rr]);
        for (let j = 0; j < n; j++) { let sum = 0; for (let rr = 0; rr < m; rr++) sum += Jm[rr * n + i] * Jm[rr * n + j]; A[i * n + j] = sum + (i === j ? 2e-4 : 0); }
      }
      const d = solveLinear(A, bb, n);
      for (let i = 0; i < n; i++) th[i] = Math.min(hi[i], Math.max(lo[i], th[i] + Math.max(-0.25, Math.min(0.25, d[i]))));
    }
    F(th, f0);
    const err = Math.hypot(f0[0] - des[0], f0[1] - des[1], f0[2] - des[2]);
    vars.forEach((ci, i) => { base[ci] = th[i]; });
    return err;
  }
  function solveLinear(A, b, n) {
    const M2 = Array.from({ length: n }, (_, i) => [...A.slice(i * n, i * n + n), b[i]]);
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M2[r][c]) > Math.abs(M2[p][c])) p = r;
      [M2[c], M2[p]] = [M2[p], M2[c]];
      const piv = M2[c][c] || 1e-9;
      for (let r = c + 1; r < n; r++) { const f = M2[r][c] / piv; for (let k = c; k <= n; k++) M2[r][k] -= f * M2[c][k]; }
    }
    const x = new Array(n).fill(0);
    for (let r = n - 1; r >= 0; r--) { let s = M2[r][n]; for (let k = r + 1; k < n; k++) s -= M2[r][k] * x[k]; x[r] = s / (M2[r][r] || 1e-9); }
    return x;
  }

  const POSES = {};
  const reachErrors = {};
  for (const [name, spec] of Object.entries(SPECS)) {
    const base = buildBase(spec);
    if (spec.reach) for (const r of spec.reach) {
      const e = solveReach(base, r);
      reachErrors[name + ':' + r.side] = e;
    }
    POSES[name] = { name, base, motion: spec.motion || 'breathe', blink: spec.blink || 'normal', lens: spec.lens || null,
      lookHandled: !!spec.lookHandled, staticLook: spec.staticLook || 0 };
  }
  POSES['loading-b'] = { ...POSES['loading-a'], name: 'loading-b', base: mirrorBase(POSES['loading-a'].base) };
  POSES.loading = { ...POSES['loading-a'], name: 'loading', cycle: { bases: [POSES['loading-a'].base, POSES['loading-b'].base], period: 0.42, omega: 15 }, reduced: 'loading-still' };
  POSES.speaking = { ...POSES['speaking-a'], name: 'speaking', cycle: { bases: [POSES['speaking-a'].base, POSES['speaking-b'].base], period: 0.8, omega: 9 }, reduced: 'speaking-a' };
  POSES['loading-a'].reduced = POSES['loading-b'].reduced = 'loading-still';
  POSES.error.reducedMotion = true;

  const POSE_ORDER = ['idle-ready', 'mic-off', 'phone-muted', 'low-volume', 'done', 'speaking-a', 'speaking-b', 'speaking',
    'didnt-understand', 'error', 'doesnt-know', 'waiting', 'lockout', 'long-idle', 'thinking', 'loading-a', 'loading-b', 'loading',
    'tired', 'looking-around', 'listening'];

  // ════════════════ MOTION LAYERS (additive, allocation-free) ════════════════
  const ctx = { look: 0, cycleStart: 0, period: 1 };
  const HX = R3('head'), NX = R3('neck'), TX = R3('torso'), RX = R3('root');
  const MOTIONS = {
    breathe(t, w, A) {
      const b = Math.sin(t * 1.75);
      A[TX] += 0.012 * b * w; A[C.ROOT_PY] += 0.0025 * b * w; A[C.SHL_PY] += 0.002 * b * w; A[C.SHR_PY] += 0.002 * b * w;
      A[HX] -= 0.008 * b * w; A[RX + 2] += 0.008 * Math.sin(t * 0.9) * w;
    },
    cower(t, w, A) {
      MOTIONS.breathe(t, w * 0.6, A);
      A[HX + 2] += 0.006 * Math.sin(t * 31) * w; A[TX + 2] += 0.004 * Math.sin(t * 27 + 1) * w;
    },
    happy(t, w, A) {
      MOTIONS.breathe(t, w, A);
      A[C.ROOT_PY] += 0.007 * Math.max(0, Math.sin(t * 3.6)) * w; A[HX + 2] += 0.035 * Math.sin(t * 1.8) * w;
    },
    speak(t, w, A) {
      MOTIONS.breathe(t, w * 0.6, A);
      const s = 0.055 * Math.sin(t * 9.3) + 0.03 * Math.sin(t * 5.1 + 1.3) + 0.02 * Math.sin(t * 13.7);
      A[HX] += s * w; A[NX + 1] += 0.03 * Math.sin(t * 2.3) * w; A[C.ROOT_PY] += 0.003 * Math.abs(Math.sin(t * 4.6)) * w;
    },
    puzzled(t, w, A) { MOTIONS.breathe(t, w, A); A[HX + 2] += 0.035 * Math.sin(t * 1.3) * w; A[C.PUP_X] += 0.15 * Math.sin(t * 0.9) * w; },
    shake(t, w, A) {
      MOTIONS.breathe(t, w * 0.4, A);
      A[C.ROOT_PX] += 0.006 * Math.sin(t * 47) * w; A[HX + 2] += 0.03 * Math.sin(t * 41) * w; A[TX + 2] += 0.018 * Math.sin(t * 37 + 2) * w;
      A[C.SHL_PY] += 0.004 * Math.sin(t * 53) * w; A[C.SHR_PY] += 0.004 * Math.sin(t * 49 + 1) * w;
    },
    shrug(t, w, A) {
      MOTIONS.breathe(t, w, A);
      const s = 0.5 + 0.5 * Math.sin(t * 2.6); A[C.SHL_PY] += 0.012 * s * w; A[C.SHR_PY] += 0.012 * s * w; A[HX + 2] += 0.02 * Math.sin(t * 1.3) * w;
    },
    wait(t, w, A) {
      MOTIONS.breathe(t, w, A);
      const p = (t * 2.1) % 1, tap = p < 0.4 ? Math.sin((p / 0.4) * Math.PI) : 0;
      const hr = R3('hipR'), kr = R3('kneeR'), ar = R3('ankleR');
      A[hr] -= 0.13 * tap * w; A[kr] += 0.24 * tap * w; A[ar] -= 0.11 * tap * w;
      const dir = ctx.look !== 0 ? ctx.look : 1;
      const gp = (t % 4.5) / 4.5, glance = gp > 0.55 && gp < 0.9 ? Math.sin(((gp - 0.55) / 0.35) * Math.PI) : 0;
      A[HX + 1] += 0.38 * glance * dir * w; A[NX + 1] += 0.1 * glance * dir * w; A[C.PUP_X] += 0.7 * glance * dir * w;
    },
    sleepy(t, w, A) {
      const b = Math.sin(t * 1.1);
      A[TX] += 0.02 * b * w; A[C.ROOT_PY] += 0.004 * b * w; A[HX] += 0.05 * (0.5 + 0.5 * Math.sin(t * 0.55)) * w;
    },
    think(t, w, A) { MOTIONS.breathe(t, w, A); A[HX + 1] += 0.04 * Math.sin(t * 0.5) * w; A[C.PUP_X] += 0.18 * Math.sin(t * 0.7) * w; },
    waddle(t, w, A) {
      const ph = (t - ctx.cycleStart) / ctx.period;
      A[C.ROOT_PY] += 0.006 * Math.abs(Math.sin(ph * Math.PI)) * w; A[HX + 2] += 0.03 * Math.sin(ph * Math.PI) * w;
    },
    tired(t, w, A) { const b = Math.sin(t * 1.3); A[TX] += 0.025 * b * w; A[HX] += 0.015 * b * w; A[C.ROOT_PY] += 0.003 * b * w; },
    scan(t, w, A) {
      MOTIONS.breathe(t, w, A);
      const d = ctx.look;
      let yaw;
      if (Math.abs(d) < 0.05) { const s = Math.sin(t * 0.8); yaw = 0.62 * Math.sign(s) * Math.pow(Math.abs(s), 0.55); } else yaw = d * 0.55 + 0.16 * Math.sin(t * 1.1);
      A[NX + 1] += yaw * 0.35 * w; A[HX + 1] += yaw * 0.65 * w; A[TX + 1] += yaw * 0.1 * w;
      A[HX + 2] += -yaw * 0.06 * w; A[C.PUP_X] += yaw * 1.1 * w;
    },
    listen(t, w, A) { MOTIONS.breathe(t, w * 0.7, A); A[HX] += 0.05 * (0.5 - 0.5 * Math.cos(t * 2.4)) * w; },
  };

  // ════════════════ STATE ════════════════
  const cur = new Float32Array(NCH), vel = new Float32Array(NCH), tgt = new Float32Array(NCH);
  const addv = new Float32Array(NCH), fin = new Float32Array(NCH);
  let time = 0, omega = 8, motionW = 1, prevW = 0;
  let curPose = POSES[opts.pose] || POSES['idle-ready'], prevPose = null, poseName = curPose.name;
  let cycleIdx = -1;
  let reduced = opts.reducedMotion ?? (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  let mq = null, mqHandler = null;
  if (opts.reducedMotion == null && typeof matchMedia === 'function') {
    mq = matchMedia('(prefers-reduced-motion: reduce)');
    mqHandler = (e) => { setReducedMotion(e.matches); };
    mq.addEventListener?.('change', mqHandler);
  }
  // lens
  const lensCur = new THREE.Color(LENS_COLORS[opts.lensState] || LENS_COLORS.idle);
  const lensTgt = lensCur.clone();
  const WHITE = new THREE.Color(1, 1, 1);
  let lensState = opts.lensState, userLensState = opts.lensState, hearingW = lensState === 'hearing' ? 1 : 0;
  let micTarget = 0, mic = 0, lookTarget = 0, look = 0;
  // blink
  let blinkT = 2.5, blinkP = -1, blinkDur = 0.16, freezeBlink = false;

  function resolvePose(name) {
    let p = POSES[name];
    if (!p) { console.warn(`[jojo] unknown pose "${name}"`); return null; }
    if (reduced && p.reduced) p = { ...POSES[p.reduced], name: p.name };
    return p;
  }
  function setPose(name, durationMs = 450) {
    const p = resolvePose(name); if (!p) return;
    prevPose = curPose; prevW = motionW;
    curPose = p; poseName = name; motionW = 0;
    omega = 6.2 / Math.max(0.06, durationMs / 1000);
    cycleIdx = -1; ctx.cycleStart = time;
    if (p.cycle) ctx.period = p.cycle.period;
    tgt.set(p.cycle ? p.cycle.bases[0] : p.base);
    if (opts.autoLensState) {
      if (p.lens) applyLens(p.lens); else applyLens(userLensState);
    }
  }
  function applyPoseImmediately(name, sampleTime = 1.3) {
    setPose(name, 100);
    cur.set(tgt); vel.fill(0); motionW = 1; prevW = 0; prevPose = null;
    const savedT = time; time = sampleTime; freezeBlink = true; blinkP = -1;
    ctx.cycleStart = 0; lensCur.copy(lensTgt);
    update(0);
    time = savedT + 0.0001; freezeBlink = false;
  }
  function applyLens(state) {
    if (!(state in LENS_COLORS)) { console.warn(`[jojo] unknown lens state "${state}"`); return; }
    lensState = state; lensTgt.set(LENS_COLORS[state]);
  }
  function setLensState(state) { if (state in LENS_COLORS) userLensState = state; applyLens(state); }
  function setMicLevel(v) { micTarget = Math.min(1, Math.max(0, +v || 0)); }
  function setLookDirection(v) { lookTarget = Math.min(1, Math.max(-1, +v || 0)); }
  function setReducedMotion(on) { reduced = !!on; setPose(poseName, 300); }

  // ════════════════ UPDATE (no allocations) ════════════════
  function update(dt = 1 / 60) {
    dt = Math.min(Math.max(dt, 0), 0.1);
    time += dt;
    // cycles (speaking / loading)
    if (curPose.cycle && !reduced) {
      const cy = curPose.cycle;
      const k = Math.floor((time - ctx.cycleStart) / cy.period) % cy.bases.length;
      if (k !== cycleIdx) { if (cycleIdx !== -1) omega = cy.omega; cycleIdx = k; tgt.set(cy.bases[k]); }
    }
    // critically damped spring toward the pose
    const e = Math.exp(-omega * dt);
    for (let i = 0; i < NCH; i++) {
      const d = cur[i] - tgt[i], v = vel[i], tmp = (v + omega * d) * dt;
      cur[i] = tgt[i] + (d + tmp) * e; vel[i] = (v - omega * tmp) * e;
    }
    // motion layers cross-fade with the pose blend
    motionW = 1 - (1 - motionW) * e; prevW *= e;
    const amp = reduced ? 0 : 1;
    addv.fill(0);
    look += (lookTarget - look) * (1 - Math.exp(-dt / 0.12)); ctx.look = look;
    if (amp > 0) {
      MOTIONS[curPose.motion]?.(time, motionW * amp, addv);
      if (prevPose && prevW > 0.002) MOTIONS[prevPose.motion]?.(time, prevW * amp, addv);
    }
    // gaze bias (looking-around mirrors through setLookDirection)
    if (!curPose.lookHandled || reduced) {
      const yawAmt = reduced && curPose.staticLook ? curPose.staticLook : 0.12;
      addv[NX + 1] += look * yawAmt * 0.4; addv[HX + 1] += look * yawAmt * 0.6; addv[C.PUP_X] += look * 0.45;
    }
    // blink
    if (!freezeBlink && curPose.blink !== 'none') {
      if (blinkP < 0) {
        blinkT -= dt;
        if (blinkT <= 0) { blinkP = 0; blinkDur = curPose.blink === 'slow' ? 0.65 : 0.16; }
      } else {
        blinkP += dt / blinkDur;
        if (blinkP >= 1) { blinkP = -1; blinkT = curPose.blink === 'slow' ? 2.5 + Math.random() * 2 : 2.2 + Math.random() * 3.5; }
      }
    } else blinkP = -1;
    const bAmt = blinkP >= 0 ? Math.sin(blinkP * Math.PI) : 0;
    // lens + mic
    const k = 1 - Math.exp(-dt / 0.055);
    lensCur.r += (lensTgt.r - lensCur.r) * k; lensCur.g += (lensTgt.g - lensCur.g) * k; lensCur.b += (lensTgt.b - lensCur.b) * k;
    hearingW += ((lensState === 'hearing' ? 1 : 0) - hearingW) * k;
    mic += (micTarget - mic) * (1 - Math.exp(-dt / 0.05));
    const micS = mic * hearingW;

    for (let i = 0; i < NCH; i++) fin[i] = cur[i] + addv[i];
    fin[C.LID_U] += bAmt * (1 - fin[C.LID_U]); fin[C.LID_L] += bAmt * 0.3;
    clampInto(fin, fin);
    applyChannels(fin);
    J.pupil.scale.setScalar(fin[C.PUP_S] * (1 + 0.6 * micS));

    const gain = fin[C.GAIN];
    M.iris.emissive.copy(lensCur).multiplyScalar(0.95 * gain * (1 + 1.1 * micS));
    M.core.emissive.copy(lensCur).lerp(WHITE, 0.1).multiplyScalar(1.7 * gain * (1 + 0.7 * micS));
    M.stateLight.emissive.copy(lensCur).multiplyScalar(1.25 * Math.max(0.35, gain) * (1 + 0.5 * micS));
    M.glass.emissive.copy(lensCur).multiplyScalar(0.05 * gain);

    // scarf strips: hang against body pitch, sway a little
    const pitch = fin[R3('hips')] + fin[TX] + fin[RX];
    const sw = reduced ? 0.15 : 1;
    for (let i = 0; i < strips.length; i++) {
      const s = strips[i];
      const g2 = s.front ? Math.min(0, -pitch * 0.9) : Math.max(0, -pitch * 0.9);
      s.p.rotation.set(g2 + 0.04 * sw * Math.sin(time * 1.7 + s.phase), s.yaw, 0.06 * sw * Math.sin(time * 1.3 + s.phase));
      s.p2.rotation.set(0.05 * sw * Math.sin(time * 2.1 + s.phase + 0.8), 0, 0.08 * sw * Math.sin(time * 1.6 + s.phase + 0.5));
    }
  }

  // ════════════════ init + public API ════════════════
  setPose(curPose.name, 100); cur.set(tgt); motionW = 1; update(0);

  let triangleCount = 0;
  group.traverse((o) => {
    if (!o.isMesh) return; const gg = o.geometry;
    const tri = (gg.index ? gg.index.count : gg.attributes.position.count) / 3;
    triangleCount += tri * (o.isInstancedMesh ? o.count : 1);
  });

  function dispose() {
    if (mq && mqHandler) mq.removeEventListener?.('change', mqHandler);
    group.parent?.remove(group);
    geos.forEach((x) => x.dispose()); mats.forEach((x) => x.dispose());
    meshes.forEach((m) => { if (m.isInstancedMesh) m.dispose(); });
    geos.clear(); mats.clear();
  }

  return {
    group, setPose, setLensState, setMicLevel, setLookDirection, update, dispose,
    applyPoseImmediately, setReducedMotion,
    poseNames: POSE_ORDER.slice(), lensStates: Object.keys(LENS_COLORS), joints: J,
    triangleCount: Math.round(triangleCount), reachErrors,
    get pose() { return poseName; }, get lensState() { return lensState; }, get reducedMotion() { return reduced; },
  };
}

// ───────────────────────────── mountJojo ─────────────────────────────
// Drop-in embed: renderer + camera + lights + Jojo in a container.
// mountJojo(el, { transparent: true }) gives a clear canvas you can lay over any app UI.
export function mountJojo(container, options = {}) {
  const o = { transparent: false, background: 0x1d2326, pixelRatio: Math.min(2, globalThis.devicePixelRatio || 1), ...options };
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: o.transparent, premultipliedAlpha: true });
  renderer.setPixelRatio(o.pixelRatio);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = !o.transparent;
  if (o.transparent) renderer.setClearColor(0x000000, 0);
  container.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  if (!o.transparent) scene.background = new THREE.Color(o.background);
  const env = createStudioEnvironment(renderer); scene.environment = env;
  const camera = new THREE.PerspectiveCamera(28, 1, 0.05, 50);
  camera.position.set(0.55, 1.05, 3.4); camera.lookAt(0, 0.74, 0);
  const key = new THREE.DirectionalLight(0xfff0e0, 2.4); key.position.set(-1.6, 3, 2.2); scene.add(key);
  const fill = new THREE.DirectionalLight(0xdfe8ff, 0.7); fill.position.set(2, 1.2, 1.5); scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffffff, 1.4); rim.position.set(0.5, 2, -2.5); scene.add(rim);
  const jojo = createJojo({ ...o, castShadow: !o.transparent });
  scene.add(jojo.group);
  const resize = () => {
    const w = container.clientWidth || 1, h = container.clientHeight || 1;
    renderer.setSize(w, h, false); renderer.domElement.style.width = '100%'; renderer.domElement.style.height = '100%';
    camera.aspect = w / h; camera.updateProjectionMatrix();
  };
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null; ro?.observe(container); resize();
  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => { jojo.update(clock.getDelta()); renderer.render(scene, camera); });
  return {
    jojo, renderer, scene, camera,
    dispose() { renderer.setAnimationLoop(null); ro?.disconnect(); jojo.dispose(); env.dispose(); renderer.dispose(); renderer.domElement.remove(); },
  };
}
