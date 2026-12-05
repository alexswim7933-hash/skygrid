// SKYGRID v28 — reusable level-start lift cinematic.
// Original staging (neon-grid hangar + mechanical jet assembly). Not a shot-for-shot copy of any film; no trademarks / Hasbro IP.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import * as PR from './pilotrig.js?v=40';

const V3 = () => new THREE.Vector3();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

// Elapsed-time beats (seconds). Total ~12.2 s so the mechanical assembly can read.
export const LIFT_BEATS = {
  rise0: 0.25,
  rise1: 3.15,
  lock: 3.45,
  run0: 3.60,
  run1: 5.20,
  snap0: 5.25,
  build0: 5.50,
  build1: 9.35,
  fly0: 9.55,
  hand0: 10.90,
  end: 12.20
};

const BLADE = [[0, -7.4], [1.35, -3.1], [4.3, 2.15], [2.6, 3.5], [0, 5.05], [-2.6, 3.5], [-4.3, 2.15], [-1.35, -3.1]];

function disposeObj(o) {
  if (!o) return;
  o.traverse(n => {
    if (n.geometry && !n.geometry.userData.shared) n.geometry.dispose();
    const mats = n.material ? [].concat(n.material) : [];
    for (const m of mats) {
      if (m && !m.userData.shared) {
        if (m.map && m.map.dispose && !m.map.userData.shared) m.map.dispose();
        m.dispose();
      }
    }
  });
  if (o.parent) o.parent.remove(o);
}

function glowMat(color, k = 2.2, op = 1) {
  const m = new THREE.MeshBasicMaterial({
    color: new THREE.Color(color).multiplyScalar(k),
    transparent: op < 0.999, opacity: op, toneMapped: false, fog: false, depthWrite: op > 0.95
  });
  return m;
}

// v23 pilot: athletic 8-head figure, smooth (not faceted) armour with glowing seams,
// closed helmet + visor glass, jointed limbs. Run cycle uses weight shift, contra-rotation, knee drive.
const PILOT_MATS = {};
function pilotMats(color) { const k = String(color); if (PILOT_MATS[k]) return PILOT_MATS[k];
  const suit = new THREE.MeshStandardMaterial({ color: 0x0a1016, metalness: 0.62, roughness: 0.38, emissive: 0x03080c, envMapIntensity: 0.6 });
  const armor = new THREE.MeshStandardMaterial({ color: 0x151e28, metalness: 0.82, roughness: 0.22, emissive: 0x041018, envMapIntensity: 0.8 });
  const helm = new THREE.MeshStandardMaterial({ color: 0x070b10, metalness: 0.92, roughness: 0.14, emissive: 0x020508 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x02060a, metalness: 0.2, roughness: 0.08, emissive: new THREE.Color(color).multiplyScalar(0.18), transparent: true, opacity: 0.92 });
  return (PILOT_MATS[k] = { suit, armor, helm, glass, line: glowMat(color, 0.32), visor: glowMat(color, 0.28, 0.8) }); }
function makePilot(color) {
  const g = new THREE.Group(); const M = pilotMats(color);
  const cap = (r, len, m) => new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 3, 8), m);
  const cyl = (rt, rb, h, m, seg = 10) => new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
  const line = (x, y, z, h, parent, w = 0.012) => { const l = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), M.line); l.position.set(x, y, z); parent.add(l); return l; };
  const hips = cyl(0.13, 0.118, 0.14, M.suit); hips.position.y = 0.86; hips.scale.z = 0.7; g.add(hips);
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.132, 0.011, 5, 18), M.line); belt.rotation.x = Math.PI / 2; belt.scale.y = 0.7; belt.position.y = 0.925; g.add(belt);
  const up = new THREE.Group(); up.position.y = 0.93; g.add(up);
  const abd = cyl(0.11, 0.122, 0.15, M.suit); abd.position.y = 0.07; abd.scale.z = 0.68; up.add(abd);
  const chest = cyl(0.2, 0.115, 0.3, M.suit, 12); chest.position.y = 0.28; chest.scale.set(1.04, 1, 0.52); up.add(chest);
  const plate = cyl(0.19, 0.12, 0.22, M.armor, 12); plate.position.set(0, 0.3, -0.02); plate.scale.set(1.0, 1, 0.58); up.add(plate);
  const pec = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), M.armor); pec.scale.set(1.15, 0.55, 0.55); pec.position.set(0, 0.32, -0.06); up.add(pec);
  for (const sd of [-1, 1]) { const v = line(sd * 0.072, 0.3, -0.118, 0.24, up); v.rotation.z = sd * 0.48; }
  line(0, 0.16, -0.112, 0.1, up); line(0, 0.26, 0.11, 0.34, up);
  // clavicle seams
  for (const sd of [-1, 1]) { const c = line(sd * 0.1, 0.42, -0.06, 0.12, up, 0.01); c.rotation.z = sd * 1.15; c.rotation.x = 0.4; }
  const neck = cyl(0.042, 0.05, 0.075, M.suit); neck.position.y = 0.46; up.add(neck);
  const helmG = new THREE.Group(); helmG.position.set(0, 0.59, 0); up.add(helmG);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), M.helm); head.scale.set(0.88, 1.08, 1.14); head.position.z = -0.012; helmG.add(head);
  const jaw = cyl(0.068, 0.05, 0.065, M.helm, 12); jaw.position.set(0, -0.072, -0.02); jaw.scale.set(1, 1, 1.05); helmG.add(jaw);
  const visor = new THREE.Mesh(new THREE.SphereGeometry(0.102, 14, 8, Math.PI * 1.5 - 0.85, 1.7, 1.15, 0.55), M.glass); visor.scale.copy(head.scale); helmG.add(visor);
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.007, 4, 16, Math.PI * 0.95), M.line); band.rotation.set(0.15, Math.PI / 2, 0); band.scale.set(1.02, 0.85, 1); band.position.set(0, 0.01, -0.01); helmG.add(band);
  const crest = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.04, 0.16), M.line); crest.position.set(0, 0.1, 0.01); helmG.add(crest);
  const arm = (sd) => { const pad = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 8), M.armor); pad.scale.set(1.2, 0.82, 1.05); pad.position.set(sd * 0.2, 0.4, 0); up.add(pad);
    const p = new THREE.Group(); p.position.set(sd * 0.215, 0.39, 0); up.add(p);
    const ua = cap(0.038, 0.2, M.suit); ua.position.y = -0.14; p.add(ua); line(sd * 0.04, -0.14, 0, 0.18, p, 0.01);
    const el = new THREE.Group(); el.position.y = -0.28; p.add(el);
    const joint = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 6), M.armor); el.add(joint);
    const fa = cap(0.034, 0.18, M.armor); fa.position.y = -0.12; el.add(fa); line(sd * 0.036, -0.12, 0, 0.15, el, 0.01);
    const hand = new THREE.Group(); hand.position.y = -0.26; el.add(hand);
    const palm = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.05, 3, 8), M.suit); palm.rotation.x = 0.3; hand.add(palm);
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.03, 2, 6), M.suit); thumb.position.set(sd * 0.028, 0.01, 0.018); thumb.rotation.z = sd * 0.7; hand.add(thumb);
    p.userData.el = el; return p; };
  const leg = (sd) => { const p = new THREE.Group(); p.position.set(sd * 0.082, 0.84, 0); g.add(p);
    const th = cap(0.058, 0.28, M.suit); th.position.y = -0.2; p.add(th); line(sd * 0.06, -0.2, 0, 0.25, p, 0.011);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.16, 0.05), M.armor); plate.position.set(0, -0.18, -0.045); p.add(plate);
    const kn = new THREE.Group(); kn.position.y = -0.41; p.add(kn);
    const kp = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 6), M.armor); kp.position.z = -0.03; kn.add(kp);
    const sh = cap(0.046, 0.27, M.armor); sh.position.y = -0.185; kn.add(sh); line(0, -0.18, -0.048, 0.22, kn, 0.01);
    const boot = new THREE.Group(); boot.position.set(0, -0.39, -0.02); kn.add(boot);
    const sole = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.14, 3, 8), M.suit); sole.rotation.x = Math.PI / 2; sole.scale.set(1, 1, 0.7); boot.add(sole);
    const toe = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), M.armor); toe.position.set(0, -0.01, -0.11); toe.scale.set(1.05, 0.7, 1.1); boot.add(toe);
    p.userData.kn = kn; p.userData.boot = boot; return p; };
  const aL = arm(-1), aR = arm(1), lL = leg(-1), lR = leg(1);
  Object.assign(g.userData, { armL: aL, armR: aR, legL: lL, legR: lR, elL: aL.userData.el, elR: aR.userData.el, knL: lL.userData.kn, knR: lR.userData.kn, bootL: lL.userData.boot, bootR: lR.userData.boot, upper: up, helm: helmG });
  const baton = new THREE.Group();
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 1.0, 7), glowMat(color, 0.58));
  baton.add(rod);
  const halfA = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.48, 7), glowMat(color, 0.58));
  const halfB = halfA.clone(); halfB.material = glowMat(color, 0.58);
  halfA.position.y = 0.25; halfB.position.y = -0.25;
  halfA.visible = halfB.visible = false; rod.visible = true;
  baton.add(halfA, halfB);
  baton.position.set(0.0, -0.27, -0.03); baton.rotation.z = 0.12;
  aR.userData.el.add(baton);
  g.userData.baton = baton; g.userData.rod = rod; g.userData.halfA = halfA; g.userData.halfB = halfB;
  g.userData.color = color;
  g.scale.setScalar(1.32);
  g.frustumCulled = false;
  return g;
}

function posePilot(p, t, running, face, dt) {
  const pu = p.userData; if (!pu) return;
  p.rotation.y = face;
  if (pu.mixer && pu.actions) {
    const want = running ? 'run' : 'idle';
    const act = pu.actions[want] || pu.actions.idle || pu.actions.run;
    if (act && pu.clip !== want) {
      const prev = pu.actions[pu.clip];
      if (dt && dt > 0) {
        if (prev) prev.fadeOut(0.12);
        act.reset().fadeIn(0.12).play();
      } else {
        if (prev) { prev.stop(); prev.enabled = false; prev.setEffectiveWeight(0); }
        act.enabled = true; act.reset().play(); act.setEffectiveWeight(1);
      }
      pu.clip = want;
    }
    if (dt && dt > 0) pu.mixer.update(dt);
    else if (act) {
      const dur = (act.getClip && act.getClip().duration) || 1;
      act.enabled = true;
      act.paused = false;
      act.time = ((t % dur) + dur) % dur;
      act.setEffectiveWeight(1);
      pu.mixer.update(0);
    }
    return;
  }
  if (!pu.armL) return;
  if (!running) {
    pu.armL.rotation.set(0.08, 0, 0.1); pu.armR.rotation.set(0.08, 0, -0.1);
    pu.elL.rotation.set(0.22, 0, 0); pu.elR.rotation.set(0.22, 0, 0);
    pu.legL.rotation.set(0.04, 0, 0.035); pu.legR.rotation.set(-0.05, 0, -0.03);
    pu.knL.rotation.set(0.08, 0, 0); pu.knR.rotation.set(0.16, 0, 0);
    pu.upper.rotation.set(0.05, 0, 0); p.rotation.z = 0.015;
    if (pu.helm) pu.helm.rotation.set(0.04, 0, 0);
    if (pu.bootL) pu.bootL.rotation.set(0.02, 0, 0);
    if (pu.bootR) pu.bootR.rotation.set(0.06, 0, 0);
    return;
  }
  const ph = t * 12.2, s = Math.sin(ph), c = Math.cos(ph);
  p.rotation.z = s * 0.045;
  p.rotation.y = face + s * 0.08;
  pu.upper.rotation.set(0.26, -s * 0.14, -s * 0.04);
  if (pu.helm) pu.helm.rotation.set(-0.08 + Math.abs(s) * 0.04, s * 0.08, 0);
  pu.armL.rotation.set(s * 0.78, 0, 0.1 + c * 0.04);
  pu.armR.rotation.set(-s * 0.78, 0, -0.1 - c * 0.04);
  pu.elL.rotation.x = 0.55 + Math.max(0, s) * 0.8;
  pu.elR.rotation.x = 0.55 + Math.max(0, -s) * 0.8;
  pu.legL.rotation.set(-s * 0.78, 0, 0.02);
  pu.legR.rotation.set(s * 0.78, 0, -0.02);
  pu.knL.rotation.x = 0.12 + Math.max(0, Math.sin(ph - 0.5)) * 1.2;
  pu.knR.rotation.x = 0.12 + Math.max(0, Math.sin(ph + Math.PI - 0.5)) * 1.2;
  // toe down on the swing, flatten toward the plant
  if (pu.bootL) pu.bootL.rotation.x = -0.15 + Math.max(0, -s) * 0.45;
  if (pu.bootR) pu.bootR.rotation.x = -0.15 + Math.max(0, s) * 0.45;
}

function makeBladeWire(color) {
  const pts = BLADE;
  const pos = [];
  const push = (a, b) => { pos.push(a[0], 0.12, a[1], b[0], 0.12, b[1]); };
  for (let i = 0; i < pts.length; i++) push(pts[i], pts[(i + 1) % pts.length]);
  // inner spine + canopy suggestion
  push([0, -7.4], [0, 5.05]);
  push([-1.2, -2.0], [1.2, -2.0]);
  push([-2.4, 2.0], [2.4, 2.0]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const line = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({
    color: new THREE.Color(color).multiplyScalar(3.4),
    transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending,
    depthWrite: false, toneMapped: false, fog: false
  }));
  line.frustumCulled = false;
  return line;
}

function makeRibbons(color, n = 6) {
  const group = new THREE.Group();
  const ribbons = [];
  for (let i = 0; i < n; i++) {
    const max = 18;
    const arr = new Float32Array(max * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const mat = new THREE.LineBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(3.6),
      transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending,
      depthWrite: false, toneMapped: false, fog: false
    });
    const line = new THREE.Line(geo, mat); line.frustumCulled = false; line.visible = false;
    group.add(line);
    ribbons.push({ line, arr, max, i });
  }
  group.userData.ribbons = ribbons;
  return group;
}

function setRibbon(rib, from, to, k) {
  const n = rib.max;
  const kk = clamp(k, 0, 1);
  const used = Math.max(2, Math.floor(2 + (n - 2) * kk));
  const mid = from.clone().lerp(to, 0.5); mid.y += 1.6 + (rib.i % 3) * 0.5;
  // slight sideways arc unique to each ribbon
  const side = ((rib.i / Math.max(1, 5)) - 0.5) * 2.8;
  mid.x += side; mid.z += (rib.i % 2 ? 0.6 : -0.4);
  for (let i = 0; i < n; i++) {
    const t = i / (used - 1);
    const u = Math.min(1, t);
    // quadratic bezier
    const a = 1 - u, b = u;
    const x = a * a * from.x + 2 * a * b * mid.x + b * b * to.x;
    const y = a * a * from.y + 2 * a * b * mid.y + b * b * to.y;
    const z = a * a * from.z + 2 * a * b * mid.z + b * b * to.z;
    const o = i * 3;
    if (i < used) { rib.arr[o] = x; rib.arr[o + 1] = y; rib.arr[o + 2] = z; }
    else { rib.arr[o] = rib.arr[(used - 1) * 3]; rib.arr[o + 1] = rib.arr[(used - 1) * 3 + 1]; rib.arr[o + 2] = rib.arr[(used - 1) * 3 + 2]; }
  }
  rib.line.geometry.setDrawRange(0, used);
  rib.line.geometry.attributes.position.needsUpdate = true;
  rib.line.visible = kk > 0.04;
  rib.line.material.opacity = 0.95 * (kk < 0.85 ? 1 : 1 - (kk - 0.85) / 0.15);
}

function makePlatform(rx, rz) {
  const g = new THREE.Group();
  const dark = new THREE.MeshStandardMaterial({ color: 0x0a141c, metalness: 0.78, roughness: 0.32, emissive: 0x07141c, envMapIntensity: 0.5, fog: false });
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.7, 40), dark);
  pad.scale.set(rx, 1, rz); pad.position.y = -0.05; g.add(pad);
  // lit top disc so the deck reads against the well
  const top = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshStandardMaterial({
    color: 0x12202c, metalness: 0.7, roughness: 0.28, emissive: 0x0a2430, fog: false
  }));
  top.rotation.x = -Math.PI / 2; top.position.y = 0.31; top.scale.set(rx * 0.995, rz * 0.995, 1); g.add(top);
  const grid = [];
  const rings = 5;
  for (let r = 1; r <= rings; r++) {
    const k = r / rings;
    for (let i = 0; i < 40; i++) {
      const a0 = i / 40 * Math.PI * 2, a1 = (i + 1) / 40 * Math.PI * 2;
      grid.push(Math.cos(a0) * rx * k, 0.33, Math.sin(a0) * rz * k, Math.cos(a1) * rx * k, 0.33, Math.sin(a1) * rz * k);
    }
  }
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2;
    grid.push(Math.cos(a) * rx * 0.12, 0.33, Math.sin(a) * rz * 0.12, Math.cos(a) * rx, 0.33, Math.sin(a) * rz);
  }
  const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(grid, 3));
  const gridLine = new THREE.LineSegments(gg, new THREE.LineBasicMaterial({
    color: new THREE.Color(0x5ff4ff).multiplyScalar(1.35), transparent: true, opacity: 0.8,
    toneMapped: false, fog: false
  }));
  g.add(gridLine); g.userData.grid = gridLine;
  // thin line rim (a solid glowing torus bloomed into a white wall at 16m radius)
  const rimPts = [];
  for (let i = 0; i <= 64; i++) {
    const a = i / 64 * Math.PI * 2;
    rimPts.push(Math.cos(a) * rx, 0.34, Math.sin(a) * rz);
  }
  const rimGeo = new THREE.BufferGeometry();
  rimGeo.setAttribute('position', new THREE.Float32BufferAttribute(rimPts, 3));
  const rim = new THREE.Line(rimGeo, new THREE.LineBasicMaterial({
    color: new THREE.Color(0x7af4ff), transparent: true, opacity: 0.9,
    toneMapped: true, fog: false
  }));
  g.add(rim); g.userData.rim = rim;
  // lip under the rim so the edge has thickness
  const lip = new THREE.Mesh(new THREE.TorusGeometry(1, 0.08, 6, 40), new THREE.MeshStandardMaterial({ color: 0x0c1820, metalness: 0.8, roughness: 0.25, emissive: 0x041820, fog: false }));
  lip.rotation.x = Math.PI / 2; lip.position.y = 0.22; lip.scale.set(rx, rz, 1); g.add(lip);
  const seams = new THREE.Group();
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2;
    const sm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.08, 1.5), glowMat(0xbffcff, 0.85));
    sm.position.set(Math.cos(a) * rx * 0.92, 0.36, Math.sin(a) * rz * 0.92);
    sm.rotation.y = -a; seams.add(sm);
  }
  seams.visible = false; g.add(seams); g.userData.seams = seams;
  g.frustumCulled = false;
  return g;
}

function makeShaft(rx, rz, depth, tex) {
  const g = new THREE.Group();
  // dark, high-segment well — line detail lives in the shader so the sides stay smooth, not faceted
  const wall = new THREE.Mesh(
    new THREE.CylinderGeometry(1, 1.04, depth, 48, 12, true),
    new THREE.ShaderMaterial({
      side: THREE.DoubleSide, transparent: true, depthWrite: false, toneMapped: true, fog: false,
      uniforms: { uTime: { value: 0 }, uGlow: { value: 1 }, uC: { value: new THREE.Color(0x4ec8e8) } },
      vertexShader: 'varying vec2 vUv; varying vec3 vP; void main(){ vUv=uv; vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec2 vUv; varying vec3 vP; uniform float uTime,uGlow; uniform vec3 uC;
        void main(){
          float y=vUv.y;
          float ribs=abs(fract(vUv.x*24.0)-0.5);
          float rib=smoothstep(0.06,0.018,ribs);
          float bands=smoothstep(0.05,0.0,abs(fract(y*9.0+0.02)-0.5));
          float deep=smoothstep(0.0,0.35,y)*0.65+0.25;
          vec3 base=vec3(0.012,0.02,0.028)*deep;
          vec3 line=uC*(rib*0.22+bands*0.08)*uGlow;
          float a=0.62*deep + rib*0.22*uGlow + bands*0.08;
          gl_FragColor=vec4(base+line, clamp(a,0.0,0.82));
        }`
    })
  );
  wall.scale.set(rx * 1.05, 1, rz * 1.05);
  wall.position.y = -depth * 0.5; g.add(wall);
  g.userData.wall = wall;
  // dim floor of the well (was a bright wash)
  const glow = new THREE.Mesh(
    new THREE.CircleGeometry(1, 32),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(0x3aa8c8).multiplyScalar(0.7),
      transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending,
      depthWrite: false, toneMapped: false, fog: false, side: THREE.DoubleSide
    })
  );
  glow.rotation.x = -Math.PI / 2; glow.scale.set(rx * 0.9, rz * 0.9, 1);
  glow.position.y = -depth + 0.25; g.add(glow); g.userData.glow = glow;
  const collar = new THREE.Mesh(new THREE.RingGeometry(1.0, 1.16, 40), glowMat(0x5ff4ff, 0.4, 0.35));
  collar.rotation.x = -Math.PI / 2; collar.position.y = 0.02; collar.scale.set(rx, rz, 1);
  collar.material.side = THREE.DoubleSide; g.add(collar); g.userData.collar = collar;
  const steams = [];
  const n = tex ? 6 : 0;
  for (let i = 0; i < n; i++) {
    const sm = new THREE.Sprite(new THREE.SpriteMaterial({
      map: tex, color: new THREE.Color(0x9fd8e8).multiplyScalar(1.1),
      blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
      toneMapped: false, fog: false, opacity: 0
    }));
    sm.scale.setScalar(2.0); sm.visible = false; g.add(sm);
    steams.push({ s: sm, a: i / n * Math.PI * 2, ph: i * 1.7, life: 0 });
  }
  g.userData.steams = steams;
  g.frustumCulled = false;
  return g;
}

function makeConstruct(color, low) {
  // glowing hull plates that fly in and a scan ring that runs the length of the jet
  const g = new THREE.Group(); const parts = [];
  const n = low ? 8 : 12;
  const mat = glowMat(color, 0.55, 0.88);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const [bx, bz] = BLADE[i % BLADE.length];
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.04, 1.05 + (i % 3) * 0.35), mat.clone());
    mesh.position.set(bx * 0.55, 0.2 + (i % 4) * 0.08, bz * 0.55);
    g.add(mesh);
    const ang = i / n * Math.PI * 2;
    parts.push({ mesh, home: mesh.position.clone(), from: new THREE.Vector3(Math.cos(ang) * 9, 4.2 + (i % 3) * 1.2, Math.sin(ang) * 9 + bz * 0.2) });
  }
  const scan = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.045, 6, 24), glowMat(color, 0.7, 0.85));
  scan.rotation.x = Math.PI / 2; scan.visible = false; g.add(scan);
  g.userData = { parts, scan }; g.visible = false; g.frustumCulled = false;
  return g;
}

function unitEnd(origin, floorY) {
  return {
    pos: origin.clone().add(new THREE.Vector3(0, 22, -52)),
    y: floorY + 22,
    throttle: 0.75,
    spd: 72
  };
}


// ---------- v32: Vanguard Squad roster (one character per slot), procedural rig poses, rez-in ----------
export const PILOT_GLB = { url: PR.ROSTER[0].url, ready: false, error: null, roster: PR.ROSTER };
const _pilotFailed = new Set();

export function resolvePilotUrl(opts) {
  if (opts && opts.pilotUrl) return opts.pilotUrl;
  return PILOT_GLB.url;
}
function rosterUrl(i, opts) {
  if (i === 0) return resolvePilotUrl(opts);
  return PR.ROSTER[1 + ((i - 1) % (PR.ROSTER.length - 1))].url;
}
export function setPilotUrl(url) {
  PILOT_GLB.url = url || PR.ROSTER[0].url;
  PILOT_GLB.ready = !!PR.pilotAsset(PILOT_GLB.url);
  return prefetchPilot(PILOT_GLB.url);
}
export function prefetchPilot(url) {
  return PR.loadPilot(url).then(a => {
    if (!a) { _pilotFailed.add(url); if (url === PILOT_GLB.url) PILOT_GLB.error = 'load failed'; }
    else if (url === PILOT_GLB.url) PILOT_GLB.ready = true;
    return a;
  });
}
function prefetchSquad(n) {
  const jobs = [];
  for (let i = 0; i < n; i++) jobs.push(prefetchPilot(rosterUrl(i)));
  return Promise.all(jobs);
}

// rig pilot if the GLB is cached; an empty (hidden) holder while it streams; old procedural pilot only if it failed
function createPilot(color, url) {
  const asset = url && PR.pilotAsset(url);
  if (asset) return PR.makeRigPilot(asset, color);
  if (url && _pilotFailed.has(url)) return makePilot(color);
  const g = new THREE.Group(); g.userData.source = 'pending'; g.userData.color = color; g.visible = false;
  return g;
}

function swapLiftPilots(CINE, u, url) {
  const L = CINE.lift; if (!L || !u) return;
  const asset = PR.pilotAsset(url);
  if (!u.pilot || u.pilot.userData.source !== 'pending') return;
  const next = asset ? PR.makeRigPilot(asset, u.color) : makePilot(u.color);
  next.visible = false;
  const parent = u.pilot.parent;
  if (parent) { parent.add(next); parent.remove(u.pilot); }
  u.pilot = next;
  u._loadE = CINE.liftElapsed ? CINE.liftElapsed() : 0;
}

function setParent(o, p) { if (p && o.parent !== p) { if (o.parent) o.parent.remove(o); p.add(o); } }
const lerpAng = (a, b, t) => { let d = ((b - a + Math.PI) % (Math.PI * 2)); if (d < 0) d += Math.PI * 2; return a + (d - Math.PI) * t; };
// ship-local cockpit seat (hips point). The lift copy of the jet gets a see-through canopy.
export const PILOT_SEAT = { y: 0.46, z: -0.78 };
const LIFT_GLASS = new THREE.MeshStandardMaterial({ color: 0x0c3a4a, metalness: 0.15, roughness: 0.04, transparent: true, opacity: 0.3, depthWrite: false, envMapIntensity: 2.2, emissive: 0x041c24 });
LIFT_GLASS.userData.shared = true;

// pose + place a rig pilot for elapsed e. Returns { seated, phase } for tests/camera.
function driveRigPilot(L, u, e, B, platY) {
  const p = u.pilot, rig = p.userData.rig;
  const delay = u.i * 0.16;
  const tR0 = B.run0 + delay * 0.4, tR1 = tR0 + Math.max(0.15, (B.run1 - B.run0) - delay * 0.3);
  const a0 = B.build0 + delay, aDur = Math.max(0.05, B.fly0 - B.build0);
  const jC = a0 - 0.16, jT = a0 + 0.04, jL = a0 + 0.56;  // hop into the seat; hull + wings close around him
  const canopy0 = a0 + aDur * 0.56;
  const g0 = canopy0 - 0.5, g1 = canopy0 + 0.45;
  const hx = u.slot.home[0], hz = u.slot.home[1];
  const bx = u.slot.dest[0], bz = u.slot.dest[1] + PILOT_SEAT.z + 0.25;   // stand where the cockpit will form
  const runYaw = Math.atan2(hx - bx, hz - bz);
  const shipYaw = 0;                      // face the jet's nose while it builds
  const seed = u.i * 1.37;
  const canBoard = !!(u.ship);
  const runK = smooth((e - tR0) / (tR1 - tR0));
  const dist = Math.hypot(bx - hx, bz - hz);
  let list, phase = 'idle', seated = false;
  if (!canBoard || e < jC) {
    setParent(p, L.platform);
    const running = runK > 0.001 && runK < 0.999;
    const kr = running ? smooth(Math.min(runK / 0.07, (1 - runK) / 0.09)) : 0;
    const idle = PR.poseIdle(e, seed);
    list = [[idle, 1 - kr], [PR.poseRun(runK * dist / PR.RUN_STRIDE + 0.12 * u.i, 1), kr]];
    p.position.set(lerp(hx, bx, runK), 0, lerp(hz, bz, runK));
    let yaw = 0;
    if (running) yaw = runK < 0.12 ? lerpAng(0, runYaw, smooth(runK / 0.12)) : runYaw;
    else if (runK >= 0.999) yaw = lerpAng(runYaw, shipYaw, smooth((e - tR1) / 0.35));
    p.rotation.set(0, yaw, 0);
    phase = running ? 'run' : 'idle';
    if (canBoard && e > jC - 0.2 && e < jC) phase = 'ready';
  } else if (e < jT) {
    setParent(p, L.platform);
    const c = smooth((e - jC) / (jT - jC - 0.04));
    list = [[PR.poseIdle(e, seed), 1 - c], [PR.poseCrouch(1), c]];
    p.position.set(bx, 0, bz);
    p.rotation.set(0, shipYaw, 0);
    phase = 'crouch';
  } else if (e < jL) {
    setParent(p, L.group);
    const s = (e - jT) / (jL - jT);
    const sx = u.slot.dest[0], sy = 1.15 + PILOT_SEAT.y - rig.hipsY, sz = u.slot.dest[1] + PILOT_SEAT.z; // ship parks at (dest, 1.15)
    const k = smooth(s);
    const y0 = platY;
    p.position.set(lerp(bx, sx, k), lerp(y0, sy, s) + 4 * s * (1 - s) * 0.85, lerp(bz, sz, k));
    p.rotation.set(0, lerpAng(shipYaw, 0, smooth((s - 0.1) / 0.7)), 0);
    const wC = clamp(1 - s / 0.18, 0, 1), wS = smooth((s - 0.55) / 0.4);
    list = [[PR.poseCrouch(1), wC], [PR.poseTuck(), Math.max(0, 1 - wC - wS)], [PR.poseSit(e, seed), wS]];
    phase = 'jump';
  } else {
    setParent(p, u.ship);
    seated = true;
    const land = clamp((e - jL) / 0.35, 0, 1);
    p.position.set(0, PILOT_SEAT.y - rig.hipsY - 0.05 * Math.sin(land * Math.PI) * (1 - land), PILOT_SEAT.z);
    p.rotation.set(0, 0, 0);
    const base = PR.poseSit(e, seed);
    const gk = smooth((e - g0) / 0.28) * (1 - smooth((e - (g1 - 0.25)) / 0.3));
    const ges = (u.i % 2 === 1) ? PR.poseSalute(base) : PR.poseThumb(base);
    list = [[base, 1 - gk], [ges, gk]];
    phase = gk > 0.5 ? (u.i % 2 === 1 ? 'salute' : 'thumb') : 'sit';
  }
  PR.poseRig(p, list);
  return { seated, phase };
}

// ---------- v28: Transformers-style assembly of the existing makeJet meshes ----------
function easeBack(t) {
  const x = clamp(t, 0, 1);
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const mid = 0.84;
  if (x < mid) return smooth(x / mid) * 1.06;
  return lerp(1.06, 1, (x - mid) / (1 - mid));
}

function makePiston(color) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x161a22, metalness: 0.88, roughness: 0.3, envMapIntensity: 1 });
  const hous = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.18, 8), mat);
  hous.rotation.z = Math.PI / 2;
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.42, 6), mat);
  rod.rotation.z = Math.PI / 2; rod.position.x = 0.18; rod.name = 'pistonRod';
  const glow = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.08), glowMat(color, 1.15));
  glow.position.x = 0.08;
  g.add(hous, rod, glow);
  return g;
}

function rigJetAssembly(ship, color, opts = {}) {
  if (!ship) return null;
  if (ship.userData.assembly) return ship.userData.assembly;
  const low = !!opts.low, lite = !!opts.lite;
  const col = new THREE.Color(color);
  ship.updateMatrixWorld(true);
  const named = {};
  ship.traverse(o => { if (o.name) named[o.name] = o; });
  const parts = [];
  function rec(obj, kind, fromP, fromR, start, dur, sfx) {
    if (!obj) return null;
    const homeP = obj.position.clone();
    const homeR = new THREE.Euler(obj.rotation.x, obj.rotation.y, obj.rotation.z);
    parts.push({ obj, kind, homeP, homeR, fromP, fromR: fromR || new THREE.Euler(), start, dur, locked: false, sfx: sfx || 'clank' });
    return parts[parts.length - 1];
  }

  rec(named.spine, 'spine', V3().set(0, 7.6, 3.2), new THREE.Euler(0.45, 0, 0), 0.00, 0.20, 'clank');
  rec(named.inner, 'inner', V3().set(0, 2.2, 8.5), new THREE.Euler(0, 0.55, 0), 0.03, 0.20, 'clank');
  rec(named.ridge, 'ridge', V3().set(0, 6.2, 1.2), new THREE.Euler(0.85, 0, 0), 0.07, 0.18, 'clank');
  rec(named.strip, 'strip', V3().set(0, 1.6, -12), new THREE.Euler(0, 0, 0), 0.09, 0.20, 'clank');

  function rigWing(mesh, sd) {
    if (!mesh) return;
    const pivot = new THREE.Group();
    pivot.name = sd > 0 ? 'wingPivotR' : 'wingPivotL';
    pivot.position.set(sd * 0.32, 0.10, 0.55);
    ship.add(pivot);
    pivot.attach(mesh);
    rec(pivot, sd > 0 ? 'wingR' : 'wingL', V3().set(sd * 0.55, 0.45, 0.15), new THREE.Euler(0.18, sd * 0.38, sd * 1.22), 0.18, 0.32, 'servo');
    if (!low) {
      const nP = lite ? 1 : 2;
      pivot.userData.pistons = [];
      for (let i = 0; i < nP; i++) {
        const pist = makePiston(col);
        pist.position.set(sd * 0.08, -0.10 - i * 0.08, 0.18 + i * 0.28);
        pist.rotation.y = sd * 0.15;
        pivot.add(pist);
        pivot.userData.pistons.push(pist);
      }
    }
  }
  rigWing(named.wingL, -1);
  rigWing(named.wingR, 1);

  function rigPod(pod, sd) {
    if (!pod) return;
    const grp = new THREE.Group();
    grp.name = sd > 0 ? 'podGrpR' : 'podGrpL';
    grp.position.copy(pod.position);
    ship.add(grp);
    const attach = [pod];
    const ring = named[sd > 0 ? 'ringR' : 'ringL'];
    const vane = named[sd > 0 ? 'vaneR' : 'vaneL'];
    if (ring) attach.push(ring);
    if (vane) attach.push(vane);
    for (const ch of [...ship.children]) {
      if (attach.indexOf(ch) >= 0 || ch === grp) continue;
      if (ch.name && /^(spine|inner|ridge|canopy|strip|wing|rail|seam|pod|ring|vane|wingPivot|podGrp)/.test(ch.name)) continue;
      const px = ch.position;
      if (Math.abs(px.x - sd * 2.25) < 0.85 && px.z > 2.8) attach.push(ch);
    }
    for (const ch of attach) grp.attach(ch);
    rec(grp, sd > 0 ? 'podR' : 'podL', V3().set(sd * 5.6, -1.7, 6.4), new THREE.Euler(0.4, -sd * 0.5, sd * 0.28), 0.36, 0.28, 'hydraulic');
  }
  rigPod(named.podL, -1);
  rigPod(named.podR, 1);

  rec(named.railL, 'railL', V3().set(-5.2, -2.2, 0.7), new THREE.Euler(0.45, 0, 0.2), 0.48, 0.22, 'clank');
  rec(named.railR, 'railR', V3().set(5.2, -2.2, 0.7), new THREE.Euler(-0.45, 0, -0.2), 0.48, 0.22, 'clank');

  if (named.canopy) {
    const cp = new THREE.Group();
    cp.name = 'canopyPivot';
    cp.position.set(0, 0.64, 1.02);
    ship.add(cp);
    cp.attach(named.canopy);
    named.canopy.material = LIFT_GLASS; // v32: see the seated pilot through the glass (lift copy only)
    named.canopy.renderOrder = 2;
    cp.scale.set(1.3, 1.6, 1.0); // bubble canopy on the lift copy so the seated pilot's head + shoulders fit
    ship.userData.canopyPivot = cp;
    rec(cp, 'canopy', V3(), new THREE.Euler(-1.18, 0, 0), 0.56, 0.28, 'hiss');
  }

  const flashes = [];
  function addFlash(x, y, z, sx, sy, sz) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), new THREE.MeshBasicMaterial({
      color: col, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
      depthWrite: false, toneMapped: false, fog: false
    }));
    m.position.set(x, y, z);
    m.userData.flashT = 0;
    ship.add(m);
    flashes.push(m);
  }
  addFlash(-0.42, 0.14, 0.5, 0.08, 0.05, 1.8);
  addFlash(0.42, 0.14, 0.5, 0.08, 0.05, 1.8);
  addFlash(0, 0.70, -2.35, 0.62, 0.04, 0.06); // v32: moved ahead of the cockpit so it never cuts through the seated pilot
  addFlash(2.25, 0.16, 3.9, 0.12, 0.12, 0.7);
  addFlash(-2.25, 0.16, 3.9, 0.12, 0.12, 0.7);

  const sparks = [];
  const sparkN = low ? 8 : (lite ? 10 : 18);
  const sparkGeo = new THREE.BoxGeometry(0.055, 0.055, 0.055);
  sparkGeo.userData.shared = true;
  for (let i = 0; i < sparkN; i++) {
    const sparkMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1, 0.82, 0.4), transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false
    });
    const m = new THREE.Mesh(sparkGeo, sparkMat);
    m.visible = false; ship.add(m);
    sparks.push({ m, life: 0, vel: V3() });
  }

  const assembly = { parts, flashes, sparks, named, low, lite };
  ship.userData.assembly = assembly;
  return assembly;
}

function poseJetAssembly(ship, t, dt) {
  const A = ship && ship.userData.assembly;
  if (!A) return { canopyK: 0, done: 0, locks: [] };
  const locks = [];
  let done = 0;
  for (const p of A.parts) {
    const k = easeBack((t - p.start) / Math.max(0.001, p.dur));
    done = Math.max(done, k);
    p.obj.position.lerpVectors(p.fromP, p.homeP, k);
    p.obj.rotation.set(
      lerp(p.fromR.x, p.homeR.x, k),
      lerp(p.fromR.y, p.homeR.y, k),
      lerp(p.fromR.z, p.homeR.z, k)
    );
    if (p.obj.userData.pistons) {
      for (const pist of p.obj.userData.pistons) {
        pist.scale.x = 0.45 + 0.7 * k;
        pist.rotation.z = (1 - k) * 0.35;
      }
    }
    if (k >= 0.985) {
      if (!p.locked) { p.locked = true; locks.push(p); }
    } else p.locked = false;
  }
  const step = dt > 0 ? dt : 0.016;
  for (const f of A.flashes) {
    if (locks.length) f.userData.flashT = Math.max(f.userData.flashT, 0.20);
    f.userData.flashT = Math.max(0, f.userData.flashT - step);
    f.material.opacity = f.userData.flashT > 0 ? Math.min(1, f.userData.flashT / 0.18) : 0;
    f.visible = f.material.opacity > 0.02;
  }
  const _lp = V3();
  for (const p of locks) {
    p.obj.getWorldPosition(_lp);
    const local = ship.worldToLocal(_lp.clone());
    let n = 0;
    for (const s of A.sparks) {
      if (s.life <= 0 && n < (A.low ? 2 : 4)) {
        s.life = 0.16 + Math.random() * 0.14;
        s.m.position.copy(local).add(V3().set((Math.random() - 0.5) * 0.5, Math.random() * 0.35, (Math.random() - 0.5) * 0.5));
        s.vel.set((Math.random() - 0.5) * 7, 2 + Math.random() * 7, (Math.random() - 0.5) * 7);
        s.m.visible = true;
        n++;
      }
    }
  }
  for (const s of A.sparks) {
    if (s.life > 0) {
      s.life -= step;
      s.m.position.addScaledVector(s.vel, step);
      s.vel.y -= 9 * step;
      s.m.material.opacity = Math.max(0, s.life / 0.26);
      s.m.visible = s.life > 0;
    } else s.m.visible = false;
  }
  const seamK = clamp((t - 0.18) / 0.7, 0, 1);
  for (const nm of ['seam1', 'seam2', 'seam3']) {
    const s = A.named[nm];
    if (!s) continue;
    s.visible = seamK > 0.04;
    if (s.material && s.material.opacity != null) s.material.opacity = 0.15 + 0.85 * seamK;
  }
  const canopy = A.parts.find(p => p.kind === 'canopy');
  const canopyK = canopy ? easeBack((t - canopy.start) / canopy.dur) : 1;
  return { canopyK, done, locks };
}

export function installLift(CINE) {
  const B = LIFT_BEATS;
  CINE.pilot = { url: () => PILOT_GLB.url, setUrl: setPilotUrl, prefetch: prefetchPilot, ready: () => PILOT_GLB.ready, src: PILOT_GLB, roster: PR.ROSTER, rig: PR };
  prefetchSquad(5);

  CINE.lift = null;
  CINE._liftPrev = -1;
  CINE._liftMute = false;

  const _hidePlayer = CINE.hidePlayerMesh;
  CINE.hidePlayerMesh = function () {
    if (this.kind === 'lift' && this.t > 0) return true;
    return _hidePlayer ? _hidePlayer.call(this) : false;
  };

  const _inCine = CINE.inCine.bind(CINE);
  CINE.inCine = function () { return _inCine() || (this.kind === 'lift' && this.t > 0); };

  const _skip = CINE.skip.bind(CINE);
  CINE.skip = function () {
    if (this.kind === 'lift' && this.t > 0) { this._endLift(true); return; }
    _skip();
  };

  const _reset = CINE.reset.bind(CINE);
  CINE.reset = function () {
    this._disposeLift();
    _reset();
  };

  const _clear = CINE.clearMount.bind(CINE);
  CINE.clearMount = function () {
    this._disposeLift();
    _clear();
  };

  CINE._disposeLift = function () {
    const L = this.lift; if (!L) { this.kind = this.kind === 'lift' ? null : this.kind; return; }
    if (L.sfx) try { L.sfx('rumbleStop'); } catch (e) { }
    if (L.worldFloor) L.worldFloor.visible = true;
    if (L.terrain) L.terrain.visible = true;
    if (L.well && L.well.material) L.well.material = null; // don't dispose shared floor mat
    // cinematic makeJet ships use shared geos/mats — unparent, never dispose
    if (L.units) for (const u of L.units) {
      if (u.pilot && u.pilot.userData && u.pilot.userData.rig) {
        PR.disposeRigPilot(u.pilot);
        if (u.pilot.parent) u.pilot.parent.remove(u.pilot);
      }
      if (u.ship && u.ship.parent) u.ship.parent.remove(u.ship);
    }
    if (L.group) disposeObj(L.group);
    this.lift = null; this._liftPrev = -1;
    if (this.kind === 'lift') { this.kind = null; this.t = 0; }
  };

  CINE.beginLift = function (opts = {}) {
    this._disposeLift();
    const origin = (opts.origin && opts.origin.clone) ? opts.origin.clone() : V3().set(0, 0, 20);
    const floorY = opts.floorY != null ? opts.floorY : 0;
    origin.y = floorY;
    const qKey = opts.qKey || this.qKey || 'low';
    const low = qKey === 'low';
    const n = clamp(opts.nPilots || (low ? 3 : qKey === 'med' ? 4 : 5), 2, 5);
    const colors = opts.colors || [0x5ff4ff, 0xff7a1f, 0x70ff9a, 0xc070ff, 0xffe060];
    const rx = 16, rz = 12, depth = 78;
    const group = new THREE.Group(); group.name = 'liftCine';
    const parent = opts.parent || (this.group && this.group.parent) || null;
    if (parent) parent.add(group); else if (opts.scene) opts.scene.add(group);
    group.position.copy(origin);

    // Punch a visual well through the infinite floor (y=-2) so the shaft is visible.
    let well = null, worldFloor = opts.floor || null;
    if (worldFloor && worldFloor.material) {
      const wg = new THREE.RingGeometry(rx * 1.06, 700, 64);
      wg.rotateX(-Math.PI / 2);
      const n = wg.attributes.position.count;
      wg.setAttribute('aRidge', new THREE.BufferAttribute(new Float32Array(n), 1));
      well = new THREE.Mesh(wg, worldFloor.material);
      well.position.y = -1.85; well.frustumCulled = false; well.renderOrder = -1;
      group.add(well);
    }

    const shaft = makeShaft(rx, rz, depth, opts.steamTex || this._liftSteamTex || null);
    group.add(shaft);
    const platform = makePlatform(rx, rz);
    platform.position.y = -depth + 2; group.add(platform);

    // pre-seed steam tex from cine star/blaze if not provided
    if (!shaft.userData.steams.length && (opts.steamTex || this.booms && this.booms[0])) {
      /* sprites already created when tex passed */
    }

    const slots = [
      { home: [0, -1.2], dest: [0, -7.2], yaw: 0 },
      { home: [-2.2, 1.4], dest: [-10.2, -2.4], yaw: 0.15 },
      { home: [2.2, 1.4], dest: [10.2, -2.4], yaw: -0.15 },
      { home: [-3.0, 3.6], dest: [-8.5, 6.8], yaw: 0.4 },
      { home: [3.0, 3.6], dest: [8.5, 6.8], yaw: -0.4 }
    ];

    const pilotUrls = [];
    for (let i = 0; i < n; i++) pilotUrls.push(rosterUrl(i, opts));

    const units = [];
    for (let i = 0; i < n; i++) {
      const col = colors[i % colors.length];
      const sl = slots[i];
      const pilot = createPilot(col, pilotUrls[i]);
      pilot.position.set(sl.home[0], 0.15, sl.home[1]);
      pilot.visible = false;
      platform.add(pilot);

      const wire = makeBladeWire(col); wire.visible = false; wire.scale.setScalar(0.01); group.add(wire);
      const ribbons = makeRibbons(col, low ? 4 : 6); group.add(ribbons);
      let ship = null;
      if (typeof opts.makeShip === 'function') {
        try { ship = opts.makeShip(col, 1); } catch (e) { ship = null; }
      }
      if (ship) {
        ship.visible = false; ship.scale.setScalar(1); group.add(ship);
        rigJetAssembly(ship, col, { low, lite: i > 0 });
      }
      const construct = makeConstruct(col, low); construct.visible = false; group.add(construct);

      units.push({
        i, color: col, isPlayer: i === 0, slot: sl, pilot, wire, ribbons, ship, construct,
        snapped: false, built: false, ignited: false, pilotUrl: pilotUrls[i], _loadE: 0
      });
    }

    const liftRef = this.lift_token = {};
    for (const u of units) {
      if (u.pilot.userData.source !== 'pending') continue;
      prefetchPilot(u.pilotUrl).then(() => {
        if (this.kind === 'lift' && this.lift && this.lift_token === liftRef) swapLiftPilots(this, u, u.pilotUrl);
      });
    }

    const end = unitEnd(origin, floorY);
    this.lift = {
      group, shaft, platform, units, origin, floorY, rx, rz, depth,
      player: opts.player || null,
      sfx: opts.sfx || null,
      onEnd: opts.onEnd || null,
      qKey, low, end, well, worldFloor, terrain: opts.terrain || null,
      steamN: low ? 5 : 8
    };
    if (worldFloor) worldFloor.visible = false;
    if (opts.terrain) opts.terrain.visible = false;
    // attach steam sprites now if we have a shared blaze texture
    const tex = (opts.steamTex) || (this.booms && this.booms[0] && this.booms[0].blaze && this.booms[0].blaze.material.map) || null;
    if (tex && !shaft.userData.steams.length) {
      const nS = low ? 6 : 8;
      for (let i = 0; i < nS; i++) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({
          map: tex, color: new THREE.Color(0xbffcff).multiplyScalar(1.8),
          blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
          toneMapped: false, fog: false, opacity: 0
        }));
        s.scale.setScalar(1.35); s.visible = false; shaft.add(s);
        shaft.userData.steams.push({ s, a: i / nS * Math.PI * 2, ph: i * 1.7, life: 0 });
      }
    }

    this.kind = 'lift'; this.dur = B.end; this.t = B.end; this._liftPrev = -1; this._liftMute = false;
    this._syncLift(0, 0, false);
    if (this.lift.sfx) this.lift.sfx('rumbleStart');
  };

  CINE.seekLift = function (elapsed) {
    if (this.kind !== 'lift' || !this.lift) return;
    const e = clamp(elapsed, 0, this.dur);
    this.t = this.dur - e;
    this._liftMute = true;
    this._syncLift(e, 0, false);
    this._liftMute = false;
    this._liftPrev = e;
  };

  CINE.liftElapsed = function () {
    return (this.kind === 'lift') ? this.dur - this.t : 0;
  };

  CINE._endLift = function (skipped) {
    const L = this.lift; if (!L) { this.kind = null; this.t = 0; return; }
    const e = L.end;
    const p = L.player;
    if (p) {
      p.grounded = false;
      p.pos.set(e.pos.x, e.pos.y, e.pos.z);
      if (p.mesh) { p.mesh.position.copy(p.pos); p.mesh.visible = true; }
      p.q.identity();
      if (p.vel) p.vel.set(0, 2, -e.spd);
      p.spd = e.spd; p.throttle = e.throttle;
      p.boosting = false;
    }
    if (L.sfx) try { L.sfx('rumbleStop'); } catch (err) { }
    const fn = L.onEnd;
    this._disposeLift();
    this.kind = null; this.t = 0;
    if (fn) fn({ skipped: !!skipped });
  };

  CINE._liftSfx = function (kind) {
    const L = this.lift; if (!L || this._liftMute || !L.sfx) return;
    try { L.sfx(kind); } catch (e) { }
  };

  CINE._syncLift = function (e, dt, realtime) {
    const L = this.lift; if (!L) return;
    const prev = this._liftPrev;
    const fy = L.floorY, depth = L.depth;
    const platY = (e < B.rise0) ? -depth + 2
      : (e < B.rise1) ? lerp(-depth + 2, 0.38, smooth((e - B.rise0) / (B.rise1 - B.rise0)))
        : 0.38;
    L.platform.position.y = platY;
    const holeOpen = platY < -0.4;
    if (L.worldFloor) L.worldFloor.visible = !holeOpen;
    if (L.terrain) L.terrain.visible = !holeOpen;
    if (L.well) L.well.visible = holeOpen;

    // shaft: dim well, shader ribs pulse softly — never a bright wash
    const rising = e >= B.rise0 && e < B.lock;
    if (L.shaft.userData.glow) {
      const pulse = 0.7 + 0.3 * Math.sin(e * 4.2);
      L.shaft.userData.glow.material.opacity = rising ? 0.10 + 0.06 * pulse : (e < B.lock + 0.6 ? 0.16 : 0.06);
    }
    const wall = L.shaft.userData.wall;
    if (wall && wall.material && wall.material.uniforms) {
      wall.material.uniforms.uTime.value = e;
      wall.material.uniforms.uGlow.value = rising ? 0.85 + 0.2 * Math.sin(e * 3.5) : (e > B.lock + 1 ? 0.35 : 0.55);
    }
    if (L.shaft.userData.collar) L.shaft.userData.collar.material.opacity = e > B.lock ? 0.16 : 0.28;

    // seams flash at lock
    const seams = L.platform.userData.seams;
    if (seams) {
      const k = e < B.lock ? 0 : clamp(1 - (e - B.lock) / 1.1, 0, 1);
      const hit = e >= B.lock && e < B.lock + 0.28;
      seams.visible = k > 0.02;
      const sc = hit ? 1.4 : 0.8 + 0.4 * k;
      seams.scale.setScalar(sc);
      seams.traverse(n => { if (n.material && n.material.opacity != null) n.material.opacity = hit ? 1 : k; });
    }
    if (L.platform.userData.rim && L.platform.userData.rim.material) {
      const hit = e >= B.lock && e < B.lock + 0.45;
      L.platform.userData.rim.material.color.set(0x7af4ff).multiplyScalar(hit ? 1.35 : 1);
      L.platform.userData.rim.material.opacity = hit ? 1 : 0.85;
    }

    // steam
    const steams = L.shaft.userData.steams || [];
    const steamOn = e > B.rise0 && e < B.fly0 + 0.6;
    const burst = e >= B.lock && e < B.lock + 0.8;
    for (const st of steams) {
      if (!steamOn) { st.s.visible = false; continue; }
      const t = e * 0.7 + st.ph;
      const k = (t % 2.2) / 2.2;
      const rad = L.rx * (0.7 + 0.25 * Math.sin(st.ph));
      const x = Math.cos(st.a + e * 0.15) * rad;
      const z = Math.sin(st.a + e * 0.15) * L.rz * (0.7 + 0.25 * Math.cos(st.ph));
      const y = platY + 0.4 + k * (burst ? 10 : 6);
      st.s.position.set(x, y, z);
      st.s.scale.setScalar((burst ? 1.8 : 1.15) * (0.5 + k * 0.7));
      st.s.material.opacity = steamOn ? (burst ? 0.26 : 0.14) * (1 - k) : 0;
      st.s.visible = st.s.material.opacity > 0.02;
    }

    // rumble punch during rise
    if (rising) this.punch = Math.max(this.punch, 0.18 + 0.12 * Math.sin(e * 14));
    if (realtime && prev < B.lock && e >= B.lock) {
      this.punch = Math.max(this.punch, 0.85);
      this.hitFlash(0.45);
      this._liftSfx('rumbleStop');
      this._liftSfx('lock');
    }

    // units
    const _from = V3(), _to = V3();
    for (const u of L.units) {
      const delay = u.i * 0.16;
      const runK = smooth((e - (B.run0 + delay * 0.4)) / Math.max(0.15, (B.run1 - B.run0) - delay * 0.3));
      const appearT = Math.max(2.4, B.rise1 - 0.7);
      const appear = e >= appearT;
      const hx = u.slot.home[0], hz = u.slot.home[1], dx = u.slot.dest[0], dz = u.slot.dest[1];
      let x = lerp(hx, dx, runK), z = lerp(hz, dz, runK);
      const rigP = !!(u.pilot.userData && u.pilot.userData.rig);
      if (rigP) {
        const st = driveRigPilot(L, u, e, B, platY);
        const ho = smooth((e - (B.hand0 + 0.2)) / Math.max(0.05, B.end - B.hand0 - 0.5));
        if (u.ship && u.ship.userData.canopyPivot) u.ship.userData.canopyPivot.scale.set(lerp(1.3, 1, ho), lerp(1.6, 1, ho), 1);
        u._seated = st.seated; u._phase = st.phase;
        if (st.seated) { x = dx; z = dz + PILOT_SEAT.z; } else { x = u.pilot.position.x; z = u.pilot.position.z; }
        // digitise-in: on the rising pad, or the moment a late GLB arrives
        const r0 = Math.max(appearT, u._loadE || 0);
        const rez = clamp((e - r0) / 0.6, 0, 1) * (1 - ho);
        u.pilot.visible = appear && e >= r0 && ho < 0.999;
        if (u.pilot.visible) {
          u.pilot.updateWorldMatrix(true, false);
          const wy = u.pilot.matrixWorld.elements[13];
          PR.setRez(u.pilot, rez, wy - 0.05, wy + PR.PILOT_H + 0.1, rez < 1 ? 0.5 * (1 - rez) : 0);
        }
        u._px = x; u._pz = z;
      } else {
        u.pilot.visible = appear && e < B.fly0 && u.pilot.userData.source !== 'pending';
        const running = runK > 0.02 && runK < 0.98;
        const face = running ? Math.atan2(hx - dx, hz - dz) : 0; // front is -z (visor)
        const bob = running ? Math.abs(Math.sin((e + u.i * 0.17) * 25.2)) * 0.055 : 0;
        u.pilot.position.set(x, 0.15 + bob, z);
        const animT = running ? Math.max(0, e - (B.run0 + delay * 0.4)) : e;
        if (u.pilot.userData.armL) posePilot(u.pilot, animT + u.i * 0.17, running, face, dt);
        u._px = x; u._pz = z;
      }

      // baton snap
      const snapT = B.snap0 + delay;
      const snapped = e >= snapT;
      if (realtime && prev < snapT && snapped) this._liftSfx('snap');
      const rod = u.pilot.userData.rod, ha = u.pilot.userData.halfA, hb = u.pilot.userData.halfB, bat = u.pilot.userData.baton;
      if (rod) {
        rod.visible = !snapped;
        const split = snapped ? clamp((e - snapT) / 0.28, 0, 1) : 0;
        if (ha) { ha.visible = snapped; ha.position.y = 0.26 + split * 0.55; ha.position.x = split * 0.12; }
        if (hb) { hb.visible = snapped; hb.position.y = -0.26 - split * 0.55; hb.position.x = -split * 0.08; }
        if (bat) bat.visible = e < snapT + 0.9;
        if (u.pilot.userData.armR && snapped) u.pilot.userData.armR.rotation.x = lerp(-0.3, -1.1, clamp((e - snapT) / 0.2, 0, 1));
      }

      // assembly — mechanical parts of the cinematic makeJet copy fly in and lock
      const a0 = B.build0 + delay;
      const aDur = Math.max(0.05, B.fly0 - B.build0);
      const tAssem = clamp((e - a0) / aDur, 0, 1);
      const aK = tAssem;
      const shipPos = V3().set(dx, 1.15, dz); // local to group (origin at pad)
      if (u.ribbons) {
        const rk = clamp((e - snapT) / 0.7, 0, 1);
        const from = V3().set(x, 1.15, z);
        const targets = BLADE.map(([bx, bz]) => V3().set(dx + bx * 0.95, 1.15, dz + bz * 0.95));
        const ribs = u.ribbons.userData.ribbons;
        for (let i = 0; i < ribs.length; i++) setRibbon(ribs[i], from, targets[i % targets.length], rk);
        u.ribbons.visible = rk > 0.02 && tAssem < 0.42;
      }
      if (u.wire) {
        const wk = clamp((e - a0) / 0.55, 0, 1);
        u.wire.visible = wk > 0.02 && tAssem < 0.38;
        u.wire.position.copy(shipPos);
        u.wire.scale.setScalar(0.15 + 0.85 * wk);
        u.wire.material.opacity = 0.85 * (tAssem < 0.22 ? 1 : Math.max(0, 1 - (tAssem - 0.22) / 0.16));
        u.wire.rotation.y = (1 - wk) * 0.8;
      }
      if (u.construct) u.construct.visible = false;
      if (realtime && prev < a0 && e >= a0) this._liftSfx(u.isPlayer ? 'grind' : 'snap');
      const solidAt = a0 + aDur * 0.92;
      const solid = e >= solidAt;
      if (realtime && prev < solidAt && solid) {
        this._liftSfx(u.isPlayer ? 'assemble' : 'snap');
        if (u.isPlayer) this.hitFlash(0.22);
        const wp = L.origin.clone().add(shipPos);
        if (this.boom) this.boom(wp, new THREE.Color(u.color), u.isPlayer ? 0.45 : 0.28, false);
      }
      if (u.ship) {
        if (e >= a0 - 0.08) {
          if (!u.ship.userData.assembly) rigJetAssembly(u.ship, u.color, { low: L.low, lite: !u.isPlayer });
          u.ship.visible = true;
          u.ship.scale.setScalar(1);
          if (e < B.fly0) {
            u.ship.position.copy(shipPos);
            if (solid) u.ship.position.y += 0.07 * Math.sin((e - solidAt) * 5.5);
            u.ship.rotation.set(0, 0, 0);
          }
          const pose = poseJetAssembly(u.ship, tAssem, dt);
          u._canopyK = pose.canopyK;
          u._assemDone = pose.done;
          if (realtime && pose.locks) {
            for (const part of pose.locks) {
              this._liftSfx(part.sfx || 'clank');
              if (u.isPlayer && (part.kind === 'wingL' || part.kind === 'wingR' || part.kind === 'canopy' || part.kind === 'spine')) {
                this.punch = Math.max(this.punch || 0, part.kind === 'canopy' ? 0.32 : 0.2);
              }
              if (this.boom && u.isPlayer && (part.kind === 'canopy' || part.kind === 'spine')) {
                const wp = V3(); part.obj.getWorldPosition(wp);
                this.boom(wp, new THREE.Color(u.color), 0.26, false);
              }
            }
          }
        } else {
          u.ship.visible = false;
          u._canopyK = 0;
        }
        if (u.pilot && !(u.pilot.userData && u.pilot.userData.rig)) u.pilot.visible = appear && e < B.fly0 && (u._canopyK || 0) < 0.55 && u.pilot.userData.source !== 'pending';
        const ignite = e >= B.fly0 - 0.15;
        const boost = ignite ? (0.8 + 0.5 * Math.sin(e * 20 + u.i)) : 0.05;
        if (u.ship.userData && u.ship.userData.flame) u.ship.userData.flame.scale.setScalar(boost);
        if (u.ship.userData && u.ship.userData.flame2) u.ship.userData.flame2.scale.setScalar(boost);
        if (realtime && prev < B.fly0 - 0.15 && ignite && u.isPlayer) this._liftSfx('ignite');
      }
    }

    if (realtime && prev < B.fly0 && e >= B.fly0) this._liftSfx('liftoff');

    // lift-off paths
    if (e >= B.fly0) {
      const fk = smooth((e - B.fly0) / (B.end - B.fly0));
      const climb = smooth(clamp((e - B.fly0) / 1.3, 0, 1));
      for (const u of L.units) {
        if (!u.ship) continue;
        const dx = u.slot.dest[0], dz = u.slot.dest[1];
        if (u.isPlayer) {
          const y = lerp(1.15, 22, climb);
          const z = lerp(dz, -52, smooth(clamp((e - B.fly0) / 2.2, 0, 1)));
          u.ship.position.set(0, y, z);
          u.ship.rotation.x = -0.08 * climb;
        } else {
          const side = u.slot.dest[0] >= 0 ? 1 : -1;
          const y = lerp(1.15, 28 + u.i * 4, climb);
          const x = dx + side * 18 * fk;
          const z = lerp(dz, -80 - u.i * 16, fk);
          u.ship.position.set(x, y, z);
          u.ship.rotation.set(-0.12 * climb, -side * 0.35 * fk, side * 0.18 * fk);
        }
      }
      // drive player transform so chase camera has a valid target during handoff
      const p = L.player; const ps = L.units[0] && L.units[0].ship;
      if (p && ps) {
        p.grounded = false;
        p.pos.set(L.origin.x + ps.position.x, L.origin.y + ps.position.y, L.origin.z + ps.position.z);
        p.spd = lerp(0, L.end.spd, climb);
        p.throttle = lerp(0.2, L.end.throttle, climb);
        if (p.vel) p.vel.set(0, 4 * (1 - climb), -p.spd);
        p.q.identity();
        if (p.mesh) { p.mesh.position.copy(p.pos); p.mesh.quaternion.copy(p.q); p.mesh.visible = false; }
      }
    }

    this._liftPrev = e;
  };

  const _update = CINE.update.bind(CINE);
  CINE.update = function (dt, ctx) {
    if (this.kind === 'lift') {
      this.t = Math.max(0, this.t - dt);
      const e = this.dur - this.t;
      this._syncLift(e, dt, true);
      if (this.t <= 0) this._endLift(false);
    }
    _update(dt, ctx);
  };

  const _apply = CINE.applyCamera.bind(CINE);
  CINE.applyCamera = function (camera, ctx, dt) {
    if (this.kind === 'lift' && this.t > 0 && this.lift) {
      this._liftCamera(camera, ctx, dt);
      return;
    }
    _apply(camera, ctx, dt);
  };

  CINE._liftCamera = function (camera, ctx, dt) {
    const L = this.lift; const e = this.dur - this.t;
    const O = L.origin;
    const up = this._w.set(0, 1, 0);
    let dest = this._v, look = this.look;

    if (e < B.rise0 + 0.15) {
      dest.set(O.x + 8, O.y + 20, O.z + 18); look.set(O.x, O.y - 48, O.z);
    } else if (e < B.lock) {
      const k = smooth((e - B.rise0) / (B.lock - B.rise0));
      const ang = 0.35 + k * 0.9;
      const r = lerp(22, 15, k), h = lerp(16, 8.5, k);
      dest.set(O.x + Math.sin(ang) * r, O.y + h, O.z + Math.cos(ang) * r);
      look.set(O.x, O.y + L.platform.position.y + 1.2, O.z);
    } else if (e < B.snap0) {
      const k = smooth((e - B.lock) / (B.snap0 - B.lock));
      const u0 = L.units[0];
      const px = O.x + (u0 && u0._px != null ? u0._px : 0);
      const py = O.y + L.platform.position.y + 0.95;
      const pz = O.z + (u0 && u0._pz != null ? u0._pz : -2);
      const ang = 0.95 + k * 0.45;
      const r = lerp(7.4, 3.7, k), h = lerp(2.1, 0.75, k);
      dest.set(px + Math.sin(ang) * r, py + h, pz + Math.cos(ang) * r);
      look.set(px, py + 0.05, pz);
    } else if (e < B.fly0) {
      const pl = L.units[0];
      const sp = pl && pl.ship;
      const px = O.x + (sp ? sp.position.x : 0);
      const py = O.y + (sp && sp.visible ? sp.position.y : 1.4);
      const pz = O.z + (sp ? sp.position.z : -7);
      const tCam = clamp((e - B.build0) / Math.max(0.05, B.fly0 - B.build0), 0, 1);
      const keys = [
        { t: 0.00, d: [3.0, 3.3, 8.6], l: [0, 1.0, -1] },
        { t: 0.12, d: [2.2, 2.5, 5.6], l: [0, 0.9, -0.6] },
        { t: 0.28, d: [-3.4, 1.35, 4.4], l: [-1.4, 0.38, 0.7] },
        { t: 0.42, d: [6.3, 1.32, 2.9], l: [2.2, 0.38, 3.4] },
        { t: 0.52, d: [1.05, 1.2, -2.15], l: [0, 0.92, -0.8] },
        { t: 0.68, d: [0.7, 1.3, -1.75], l: [0, 0.82, -0.85] },
        { t: 0.86, d: [9.0, 3.55, 12.6], l: [0, 1.0, -1] },
        { t: 1.00, d: [8.5, 3.6, 14.0], l: [0, 0.6, -2] }
      ];
      let a = keys[0], b = keys[keys.length - 1];
      for (let i = 0; i < keys.length - 1; i++) if (tCam >= keys[i].t && tCam <= keys[i + 1].t) { a = keys[i]; b = keys[i + 1]; }
      const u = smooth((tCam - a.t) / Math.max(0.001, b.t - a.t));
      dest.set(px + lerp(a.d[0], b.d[0], u), py + lerp(a.d[1], b.d[1], u), pz + lerp(a.d[2], b.d[2], u));
      look.set(px + lerp(a.l[0], b.l[0], u), py + lerp(a.l[1], b.l[1], u), pz + lerp(a.l[2], b.l[2], u));
    } else {
      const ps = L.units[0] && L.units[0].ship;
      const px = O.x + (ps ? ps.position.x : 0);
      const py = O.y + (ps ? ps.position.y : 12);
      const pz = O.z + (ps ? ps.position.z : -30);
      dest.set(px + 2.5, py + 6.5, pz + 16);
      look.set(px, py + 1.2, pz - 18);
      const hand = smooth((e - B.hand0) / Math.max(0.05, B.end - B.hand0));
      if (hand > 0 && ctx.chasePos) {
        dest.lerp(ctx.chasePos, hand);
        const p = ctx.player;
        if (p) {
          const lookG = p.pos.clone().add(p.fwd ? p.fwd(this._w).multiplyScalar(40) : V3().set(0, 0, -40));
          lookG.y += 3;
          look.lerp(lookG, hand);
        }
      }
    }
    camera.position.copy(dest);
    camera.up.set(0, 1, 0);
    camera.lookAt(look);
    // rise rumble
    if (e < B.lock && e > B.rise0) {
      const s = 0.12 + 0.08 * Math.sin(e * 17);
      camera.position.x += Math.sin(e * 29) * s;
      camera.position.y += Math.cos(e * 23) * s * 0.6;
    } else if (this.punch > 0) {
      const s = this.punch * this.punch;
      camera.position.x += Math.sin(e * 47) * s * 0.7;
      camera.position.y += Math.cos(e * 39) * s * 0.5;
    }
    if (this._dbgCam) { camera.position.copy(this._dbgCam[0]); camera.lookAt(this._dbgCam[1]); } // test hook
  };
}
