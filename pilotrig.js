// SKYGRID v32 — pilot characters (Vanguard Squad, decimated + meshopt) with procedural, rig-agnostic posing.
// Poses are authored as joint rotations in the character's rest frame (Y up, facing -Z, right = +X), converted per
// character to local bone quaternions:  L_b = Wparent_rest^-1 * R_b * Wb_rest.  No baked clips -> one tiny code path,
// no mixer, exact seeking (lift intro is scrubbed by tests/video), and every character shares the same moves.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

export const PILOT_H = 1.62;           // world height of a standing pilot (jet is ~12.5 long -> ~F-16 proportions)
export const ROSTER = [                 // slot 0 = player
  { id: '11_soldier', url: 'pilots/11_soldier.glb' },
  { id: '02_armored_soldier', url: 'pilots/02_armored_soldier.glb' },
  { id: '06_scout', url: 'pilots/06_scout.glb' },
  { id: '15_assault', url: 'pilots/15_assault.glb' },
  { id: '07_sniper', url: 'pilots/07_sniper.glb' }
];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const D2R = Math.PI / 180;
const TAU = Math.PI * 2;

// ---------------- loading ----------------
const _assets = new Map();   // url -> asset
const _pending = new Map();  // url -> Promise
let _loader = null;
function loader() {
  if (_loader) return _loader;
  _loader = new GLTFLoader();
  _loader.setMeshoptDecoder(MeshoptDecoder);
  return _loader;
}
export function pilotAsset(url) { return _assets.get(url) || null; }
export function loadPilot(url) {
  if (!url) return Promise.resolve(null);
  if (_assets.has(url)) return Promise.resolve(_assets.get(url));
  if (_pending.has(url)) return _pending.get(url);
  const p = new Promise(resolve => {
    loader().load(url, gltf => {
      try { const a = prepAsset(url, gltf); _assets.set(url, a); resolve(a); }
      catch (e) { console.warn('[SKYGRID] pilot prep failed', url, e); resolve(null); }
    }, undefined, err => { console.warn('[SKYGRID] pilot load failed', url, err && err.message); resolve(null); });
  });
  _pending.set(url, p);
  return p;
}
export function loadRoster(n) { return Promise.all(ROSTER.slice(0, n).map(r => loadPilot(r.url))); }

const BONES = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head',
  'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand', 'LeftHandIndex1', 'LeftHandIndex2', 'LeftHandThumb1', 'LeftHandThumb2',
  'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand', 'RightHandIndex1', 'RightHandIndex2', 'RightHandThumb1', 'RightHandThumb2',
  'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase', 'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase'];

function boneKey(name) { const m = /mixamorig:?(.+)$/.exec(name); return m ? m[1] : name; }

function prepAsset(url, gltf) {
  const root = gltf.scene;
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  root.traverse(o => { if (o.isMesh) { o.geometry.computeBoundingBox(); } });
  box.setFromObject(root, true);
  const h = Math.max(0.05, box.max.y - box.min.y);
  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const rest = {};
  const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
  root.traverse(o => {
    if (!o.isBone) return;
    const k = boneKey(o.name);
    const qW = new THREE.Quaternion(); const pW = new THREE.Vector3();
    _m.multiplyMatrices(rootInv, o.matrixWorld).decompose(pW, qW, _s);
    const qP = new THREE.Quaternion(); const pInv = new THREE.Matrix4();
    if (o.parent) { _m.multiplyMatrices(rootInv, o.parent.matrixWorld); _m.decompose(_p, qP, _s); pInv.copy(_m).invert(); }
    rest[k] = { qW, qPInv: qP.clone().invert(), pos0: o.position.clone(), q0: o.quaternion.clone(), pW, pInv3: new THREE.Matrix3().setFromMatrix4(pInv) };
  });
  // materials: mark shared so lift disposal never frees the cached asset
  root.traverse(o => {
    if (o.geometry) o.geometry.userData.shared = true;
    for (const m of (o.material ? [].concat(o.material) : [])) {
      m.userData.shared = true;
      for (const k of ['map', 'metalnessMap', 'roughnessMap', 'normalMap']) if (m[k]) m[k].userData.shared = true;
    }
  });
  return { url, gltf, root, h, minY: box.min.y, rest, hipsY: rest.Hips ? rest.Hips.pW.y - box.min.y : h * 0.53 };
}

// ---------------- materials (team accent recolor, visor glow, rim / fake key light, rez-in) ----------------
function patchMaterial(src, color) {
  const m = src.clone();
  m.userData = { shared: false, pilotMat: true };
  const U = {
    uTeam: { value: new THREE.Color(color) },
    uRim: { value: 0.7 },
    uKey: { value: 0.42 },
    uVisor: { value: 0.95 },
    uRez: { value: 1 },          // 0 = invisible, 1 = solid
    uRezY: { value: new THREE.Vector2(0, 2) },  // world y range swept by the rez line
    uFlash: { value: 0 }
  };
  m.userData.uni = U;
  m.envMapIntensity = 0.9;
  if (m.metalness !== undefined) { m.metalness = Math.min(m.metalness, 1); }
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vRezY;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n  vRezY = (modelMatrix * vec4(transformed, 1.0)).y;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying float vRezY;
uniform vec3 uTeam; uniform float uRim; uniform float uKey; uniform float uVisor; uniform float uRez; uniform vec2 uRezY; uniform float uFlash;
float pVisor = 0.0; float pOrange = 0.0;
vec3 p_rgb2hsv(vec3 c){ vec4 K=vec4(0.,-1./3.,2./3.,-1.); vec4 p=mix(vec4(c.bg,K.wz),vec4(c.gb,K.xy),step(c.b,c.g)); vec4 q=mix(vec4(p.xyw,c.r),vec4(c.r,p.yzx),step(p.x,c.r)); float d=q.x-min(q.w,q.y); float e=1.0e-10; return vec3(abs(q.z+(q.w-q.y)/(6.*d+e)),d/(q.x+e),q.x); }`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
  float rzLine = mix(uRezY.x - 0.05, uRezY.y + 0.05, uRez);
  if (uRez < 0.999 && vRezY > rzLine) discard;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
  {
    vec3 hsv = p_rgb2hsv(sqrt(max(diffuseColor.rgb, 0.0)));   // ~sRGB for stable thresholds
    float hueO = 1.0 - smoothstep(0.05, 0.09, abs(hsv.x - 0.085));
    // saturated orange accents -> team colour (keeps shading)
    float orange = smoothstep(0.58, 0.72, hsv.y) * hueO * smoothstep(0.30, 0.45, hsv.z);
    // beige armour plates -> cool off-white ceramic so the team accents pop
    float tan = (1.0 - smoothstep(0.50, 0.62, hsv.y)) * smoothstep(0.12, 0.22, hsv.y) * hueO * smoothstep(0.35, 0.5, hsv.z);
    float lum = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.60, 0.66, 0.75) * lum * 1.15, tan * 0.8);
    diffuseColor.rgb = mix(diffuseColor.rgb, uTeam * (0.25 + 1.1 * lum), orange * 0.9);
    pOrange = orange;
    // cyan visor / light strips -> glowing team colour
    pVisor = smoothstep(0.30, 0.50, hsv.y) * (1.0 - smoothstep(0.06, 0.12, abs(hsv.x - 0.53))) * smoothstep(0.30, 0.55, hsv.z);
  }`)
      .replace('#include <opaque_fragment>', `
  {
    vec3 vN = normalize(normal);
    vec3 vV = normalize(vViewPosition);
    float fres = pow(1.0 - clamp(dot(vN, vV), 0.0, 1.0), 2.6);
    // cinematic key from camera upper-left + team rim from behind
    vec3 kDir = normalize(vec3(-0.45, 0.65, 0.6));
    float kd = max(dot(vN, kDir), 0.0);
    outgoingLight += diffuseColor.rgb * uKey * (0.25 + 0.75 * kd);
    outgoingLight += uTeam * uRim * fres * (0.55 + 0.45 * max(vN.y, 0.0));
    outgoingLight += uTeam * uVisor * pVisor + uTeam * 0.12 * uVisor * pOrange;
    float rzLine = mix(uRezY.x - 0.05, uRezY.y + 0.05, uRez);
    float band = (uRez < 0.999) ? smoothstep(0.12, 0.0, rzLine - vRezY) : 0.0;
    outgoingLight += uTeam * 3.0 * band + uTeam * uFlash;
  }
#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'skygridPilotV32';
  return m;
}

// ---------------- instance ----------------
export function makeRigPilot(asset, color) {
  const g = new THREE.Group();
  const scene = cloneSkinned(asset.root);
  const k = PILOT_H / asset.h;
  scene.scale.setScalar(k);
  scene.position.y = -asset.minY * k;
  g.add(scene);
  const mats = [];
  const matMap = new Map();
  scene.traverse(o => {
    if (!o.isMesh) return;
    o.frustumCulled = false;
    o.castShadow = false; o.receiveShadow = false;
    const src = o.material;
    if (!matMap.has(src)) { const pm = patchMaterial(src, color); matMap.set(src, pm); mats.push(pm); }
    o.material = matMap.get(src);
  });
  const bones = {};
  scene.traverse(o => { if (o.isBone) bones[boneKey(o.name)] = o; });
  const rig = { asset, scene, k, bones, mats, color, h: PILOT_H, hipsY: asset.hipsY * k };
  g.userData.rig = rig;
  g.userData.source = 'gltf';
  g.userData.color = color;
  g.frustumCulled = false;
  return g;
}

export function disposeRigPilot(g) {
  const rig = g && g.userData && g.userData.rig; if (!rig) return;
  for (const m of rig.mats) m.dispose();
  rig.mats.length = 0;
}

// rez: 0 invisible .. 1 solid; worldY0/1 = vertical sweep range
export function setRez(g, rez, y0, y1, flash = 0) {
  const rig = g.userData.rig; if (!rig) return;
  for (const m of rig.mats) {
    const U = m.userData.uni; U.uRez.value = rez; U.uRezY.value.set(y0, y1); U.uFlash.value = flash;
  }
}
export function setLook(g, o) {
  const rig = g.userData.rig; if (!rig) return;
  for (const m of rig.mats) {
    const U = m.userData.uni;
    if (o.rim != null) U.uRim.value = o.rim;
    if (o.key != null) U.uKey.value = o.key;
    if (o.visor != null) U.uVisor.value = o.visor;
  }
}

// ---------------- pose authoring ----------------
// A pose = { bone: [[axis, deg], ...] } (applied first-to-last in the rest frame) + hip: [x,y,z] (in units of H).
const _q = new THREE.Quaternion(), _qa = new THREE.Quaternion();
const AX = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
function rq(list, out) {
  out.identity();
  if (!list) return out;
  for (const [a, d] of list) { _qa.setFromAxisAngle(AX[a], d * D2R); out.premultiply(_qa); }
  return out;
}

// blend a set of weighted poses: returns map bone -> quaternion (rest-frame joint rotations) + hip offset
const _pool = {};
for (const b of BONES) _pool[b] = new THREE.Quaternion();
const _tmpQ = new THREE.Quaternion();
const _hip = new THREE.Vector3();
function blendPoses(list) { // [[pose, w], ...]  weights should sum to ~1
  let wsum = 0;
  for (const b of BONES) _pool[b].identity();
  _hip.set(0, 0, 0);
  const acc = {};
  for (const [pose, w] of list) {
    if (w <= 0.0001) continue;
    const nw = w / (wsum + w); wsum += w;
    for (const b of BONES) {
      rq(pose[b], _tmpQ);
      if (!acc[b]) { _pool[b].copy(_tmpQ); acc[b] = 1; }
      else _pool[b].slerp(_tmpQ, nw);
    }
    if (pose.hip) _hip.x += pose.hip[0] * w, _hip.y += pose.hip[1] * w, _hip.z += pose.hip[2] * w;
  }
  if (wsum > 0) _hip.multiplyScalar(1 / wsum);
  return { q: _pool, hip: _hip };
}

const _L = new THREE.Quaternion(), _hv = new THREE.Vector3();
function applyRig(rig, P) {
  const R = rig.asset.rest;
  for (const b of BONES) {
    const bone = rig.bones[b], r = R[b];
    if (!bone || !r) continue;
    // L = Wp^-1 * R * Wb
    _L.copy(r.qPInv).multiply(P.q[b]).multiply(r.qW);
    bone.quaternion.copy(_L);
  }
  const hb = rig.bones.Hips, hr = R.Hips;
  if (hb && hr) {
    _hv.copy(P.hip).multiplyScalar(rig.asset.h).applyMatrix3(hr.pInv3);
    hb.position.copy(hr.pos0).add(_hv);
  }
}

// ---------------- the move set ----------------
// Signs (rest frame, facing -Z, right = +X):  leg flex fwd = +x ; knee bend = -x ; arm down: right z-, left z+ ;
// arm swing fwd (after down) = +x ; elbow flex: right +y, left -y ; finger curl: right z-, left z+ ; torso lean fwd = -x.
function armsDown(o, sw = 0, el = 12, side = 76) {
  o.RightArm = [['z', -side], ['x', sw]];
  o.LeftArm = [['z', side], ['x', -sw]];
  o.RightForeArm = [['y', el]]; o.LeftForeArm = [['y', -el]];
  return o;
}
function fists(o, c = 80, side = 'both') {
  if (side !== 'left') { o.RightHandIndex1 = [['z', -c * 0.55]]; o.RightHandIndex2 = [['z', -c * 0.55]]; o.RightHandThumb1 = [['y', 18]]; }
  if (side !== 'right') { o.LeftHandIndex1 = [['z', c * 0.55]]; o.LeftHandIndex2 = [['z', c * 0.55]]; o.LeftHandThumb1 = [['y', -18]]; }
  return o;
}

export function poseIdle(t, seed = 0) {
  const br = Math.sin(t * 1.9 + seed) * 0.5 + 0.5;  // breathing 0..1
  const look = Math.sin(t * 0.55 + seed * 2.1) * 14 + Math.sin(t * 1.3 + seed) * 3;
  const o = {
    Hips: [['y', 4], ['z', 1.5]],
    Spine: [['x', 1 + br * 1.2]],
    Spine1: [['x', br * 1.5]],
    Spine2: [['x', br * 1.2], ['y', -2]],
    Neck: [['x', -2]],
    Head: [['y', look], ['x', -2 + Math.sin(t * 0.8 + seed) * 2]],
    RightShoulder: [['z', -br * 2]], LeftShoulder: [['z', br * 2]],
    LeftUpLeg: [['x', 2], ['z', -3]], RightUpLeg: [['x', -1], ['z', 4]],
    LeftLeg: [['x', -4]], RightLeg: [['x', -2]],
    LeftFoot: [['x', 2], ['y', -8]], RightFoot: [['y', 10]],
    hip: [0, -0.004 - br * 0.002, 0]
  };
  armsDown(o, 4 + br * 2, 14 + br * 4, 74);
  fists(o, 35);
  return o;
}

// phase-driven run cycle (phase in cycles; feet don't slide when phase = distance / stride)
export const RUN_STRIDE = 1.75; // world units per full cycle at PILOT_H
export function poseRun(ph, k = 1) {
  const p = ((ph % 1) + 1) % 1;
  const leg = (q) => {
    const s = Math.sin(TAU * q), c = Math.cos(TAU * q);
    const thigh = 16 + 44 * s;                                   // -28 (push-off) .. +60 (reach)
    const knee = -(14 + 92 * Math.pow(Math.max(0, c), 1.6) + 22 * Math.exp(-Math.pow((q - 0.42) / 0.09, 2)));
    const foot = -0.55 * (thigh + knee) + 18 * Math.max(0, -c) * Math.max(0, -s) + 10;
    return { thigh: thigh * k, knee: knee * k, foot: foot * k };
  };
  const R = leg(p), L = leg(p + 0.5);
  const bounce = Math.abs(Math.cos(TAU * p));                    // 1 at flight, 0 at mid-stance (twice per cycle)
  const yaw = Math.sin(TAU * p) * 9 * k;
  const armSw = Math.sin(TAU * p) * 46 * k;
  const o = {
    Hips: [['x', -9 * k], ['y', -yaw], ['z', Math.sin(TAU * p) * 2 * k]],
    Spine: [['x', -3 * k], ['y', yaw * 0.6]],
    Spine1: [['y', yaw * 0.6]],
    Spine2: [['x', -2 * k], ['y', yaw * 0.7]],
    Neck: [['x', 5 * k]],
    Head: [['x', 6 * k], ['y', yaw * 0.25]],
    RightUpLeg: [['x', R.thigh + 9 * k], ['z', 2]], RightLeg: [['x', R.knee]], RightFoot: [['x', R.foot]],
    LeftUpLeg: [['x', L.thigh + 9 * k], ['z', -2]], LeftLeg: [['x', L.knee]], LeftFoot: [['x', L.foot]],
    RightArm: [['z', -72], ['y', 10], ['x', -armSw]],
    LeftArm: [['z', 72], ['y', -10], ['x', armSw]],
    RightForeArm: [['y', 88 + 16 * Math.max(0, -Math.sin(TAU * p))]],
    LeftForeArm: [['y', -(88 + 16 * Math.max(0, Math.sin(TAU * p)))]],
    RightHand: [['x', -8]], LeftHand: [['x', -8]],
    hip: [0, (-0.035 + 0.03 * bounce) * k, 0]
  };
  fists(o, 90);
  return o;
}

export function poseCrouch(d = 1) { // jump wind-up
  const o = {
    Hips: [['x', -22 * d]], Spine: [['x', -8 * d]], Spine2: [['x', -6 * d]], Head: [['x', 18 * d]],
    RightUpLeg: [['x', 70 * d], ['z', 4]], LeftUpLeg: [['x', 70 * d], ['z', -4]],
    RightLeg: [['x', -98 * d]], LeftLeg: [['x', -98 * d]],
    RightFoot: [['x', 44 * d]], LeftFoot: [['x', 44 * d]],
    RightArm: [['z', -70], ['x', -38 * d]], LeftArm: [['z', 70], ['x', 38 * d]],
    RightForeArm: [['y', 30]], LeftForeArm: [['y', -30]],
    hip: [0, -0.17 * d, 0.02 * d]
  };
  fists(o, 70);
  return o;
}
export function poseTuck() { // airborne
  const o = {
    Hips: [['x', -6]], Spine: [['x', -4]], Head: [['x', 6]],
    RightUpLeg: [['x', 72], ['z', 6]], LeftUpLeg: [['x', 55], ['z', -6]],
    RightLeg: [['x', -95]], LeftLeg: [['x', -70]],
    RightFoot: [['x', 20]], LeftFoot: [['x', 15]],
    RightArm: [['z', -40], ['x', 55]], LeftArm: [['z', 40], ['x', -55]],
    RightForeArm: [['y', 40]], LeftForeArm: [['y', -40]],
    hip: [0, 0, 0]
  };
  fists(o, 60);
  return o;
}

// cockpit: reclined seat, legs to the pedals, right hand on centre stick, left hand on side throttle, eyes forward
export function poseSit(t = 0, seed = 0, lookYaw = 0) {
  const br = Math.sin(t * 1.7 + seed) * 0.5 + 0.5;
  const o = {
    Hips: [['x', 16]],
    Spine: [['x', 2 + br]], Spine1: [['x', br]], Spine2: [['x', -2]],
    Neck: [['x', -8]],
    Head: [['x', -8 + Math.sin(t * 0.9 + seed) * 2], ['y', lookYaw + Math.sin(t * 0.6 + seed) * 4]],
    RightUpLeg: [['x', 76], ['z', 7]], LeftUpLeg: [['x', 76], ['z', -7]],
    RightLeg: [['x', -52]], LeftLeg: [['x', -52]],
    RightFoot: [['x', -28]], LeftFoot: [['x', -28]],
    RightArm: [['z', -70], ['y', 12], ['x', 22]],
    RightForeArm: [['y', 38]], RightHand: [['z', 10]],
    LeftArm: [['z', 70], ['y', -6], ['x', -18]],
    LeftForeArm: [['y', -78]], LeftHand: [['z', -6]],
    hip: [0, 0, 0]
  };
  fists(o, 85);
  return o;
}
// raised right-hand thumbs-up (seated or standing upper body)
export function poseThumb(base) {
  const o = Object.assign({}, base);
  o.RightArm = [['z', -60], ['x', 60]];
  o.RightForeArm = [['x', 70], ['y', 85]];
  o.RightHand = [['x', 0], ['y', 0], ['z', 0]];
  o.RightHandIndex1 = [['z', -55]]; o.RightHandIndex2 = [['z', -55]];
  o.RightHandThumb1 = [['y', 0]]; o.RightHandThumb2 = [];
  o.Head = [['x', -4], ['y', -18]];
  return o;
}
export function poseSalute(base) {
  const o = Object.assign({}, base);
  o.RightArm = [['z', 15], ['y', 22]];
  o.RightForeArm = [['y', 122], ['x', 40]];
  o.RightHand = [['z', 0], ['x', -10]];
  o.RightHandIndex1 = []; o.RightHandIndex2 = [];
  return o;
}

// one entry point: list of [pose, weight]
export function poseRig(g, list) {
  const rig = g && g.userData && g.userData.rig; if (!rig) return;
  applyRig(rig, blendPoses(list));
}
