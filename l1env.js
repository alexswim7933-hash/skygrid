// SKYGRID v13 — LEVEL 1 far environment: layered glowing ridge silhouettes, distant spire outposts and a giant arch.
// Original procedural design; one draw call per ridge layer, one for crest lines, one for all spire lines.
import * as THREE from 'three';

function hash(i) { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
function noise1(x) { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hash(i) * (1 - u) + hash(i + 1) * u; }
function prof(a, seed, k) { // mesa / spire skyline profile 0..1 around the ring angle a
  let h = 0.55 * noise1(a * 5 + seed) + 0.3 * noise1(a * 13 + seed * 2.1) + 0.15 * noise1(a * 29 + seed * 3.7);
  const step = 0.16; const t = h / step, f = Math.floor(t), fr = t - f; h = (f + Math.min(1, Math.max(0, (fr - 0.55) / 0.3))) * step; // terraces -> mesas
  const spike = Math.pow(noise1(a * 41 + seed * 5.3), 14) * 0.9; // occasional needles
  return h + spike * k;
}
const RIDGE_VS = `varying float vH; varying vec3 vP; void main(){ vH=position.y; vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
const RIDGE_FS = `varying float vH; varying vec3 vP; uniform vec3 uFar,uLine,uTop; uniform float uTop0,uHaze,uTime,uGlow;
  void main(){ float y=clamp(vH/uTop0,0.,1.);
    vec3 dark=vec3(0.0004,0.0012,0.0022)+vec3(0.004,0.018,0.028)*y*y;
    float edge=smoothstep(0.78,1.0,y); float edgeCore=smoothstep(0.93,1.0,y);
    float bands=smoothstep(0.78,1.0,fract(vH/38.0))*(0.4+0.85*y);
    float vert=smoothstep(0.86,1.0,abs(fract((vP.x+vP.z)/140.0)*2.0-1.0))*0.6*y;
    vec3 line=uLine*uGlow; vec3 c=dark+line*(edge*1.35+edgeCore*2.4+(bands*0.5+vert*0.32));
    float hazeBody=uHaze*(1.0-edgeCore*0.75); c=mix(c,uFar*(0.28+0.22*y),hazeBody);
    gl_FragColor=vec4(c,1.0); }`;

export function buildLevel1Far(group, QS, fogColor, accent, lineColor) {
  const low = QS === 'low'; const layers = low ? 3 : 4; const mats = [];
  const CX = 0, CZ = -1700; const crestPos = [], crestCol = [];
  for (let k = 0; k < layers; k++) {
    const sc = [1.0, 1.38, 1.9, 2.6][k], ax = 3150 * sc, az = 3750 * sc, hmax = [1150, 1550, 2000, 2500][k], N = low ? 160 : 260; const pos = [], idx = [];
    const gcol = new THREE.Color(lineColor).multiplyScalar(2.05 - k * 0.22);
    let px, ph, pz;
    for (let i = 0; i <= N; i++) { const a = i / N * Math.PI * 2; const h = Math.max(0.04, prof(a * 1.0, k * 7.3 + 1, k < 2 ? 0.55 : 0.8)) * hmax * (0.75 + 0.25 * Math.sin(a * 3 + k)); const x = CX + Math.cos(a) * ax, z = CZ + Math.sin(a) * az;
      pos.push(x, -30, z, x, h, z); if (i < N) { const o = i * 2; idx.push(o, o + 1, o + 2, o + 2, o + 1, o + 3); }
      if (i > 0) { crestPos.push(px, ph, pz, x, h, z); crestCol.push(gcol.r, gcol.g, gcol.b, gcol.r, gcol.g, gcol.b); }
      px = x; ph = h; pz = z; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    const haze = [0.08, 0.20, 0.34, 0.48][k];
    const m = new THREE.ShaderMaterial({ vertexShader: RIDGE_VS, fragmentShader: RIDGE_FS, side: THREE.DoubleSide, fog: false, toneMapped: false,
      uniforms: { uFar: { value: new THREE.Color(fogColor).multiplyScalar(0.55) }, uLine: { value: new THREE.Color(lineColor).multiplyScalar(1.45) }, uTop: { value: new THREE.Color(accent) }, uTop0: { value: hmax }, uHaze: { value: haze }, uTime: { value: 0 }, uGlow: { value: 1.05 - k * 0.08 } } });
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = -2 - k; group.add(mesh); mats.push(m); }
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(crestPos, 3)); cg.setAttribute('color', new THREE.Float32BufferAttribute(crestCol, 3));
  const crests = new THREE.LineSegments(cg, new THREE.LineBasicMaterial({ vertexColors: true, toneMapped: false, fog: false, transparent: true, opacity: 0.95 })); crests.frustumCulled = false; crests.renderOrder = -1; group.add(crests);
  // distant spire outposts + a giant arch (single LineSegments + a few instanced beacons)
  const segs = [], beacons = []; const box = (x, y, z, w, h, d) => { const X = [x - w, x + w], Y = [y, y + h], Z = [z - d, z + d]; const c = []; for (const a of X) for (const b of Y) for (const e of Z) c.push([a, b, e]);
    for (const [i, j] of [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]) segs.push(...c[i], ...c[j]); };
  const nS = low ? 9 : 16; for (let i = 0; i < nS; i++) { const a = hash(i * 3.1) * Math.PI * 2, r = 2300 + hash(i * 5.3) * 1700; const x = CX + Math.cos(a) * r * 0.95, z = CZ + Math.sin(a) * r * 1.15;
    const w = 14 + hash(i * 7) * 22, h = 260 + hash(i * 9) * 520; box(x, 0, z, w, h, w); box(x, h, z, w * 0.55, 90 + hash(i) * 120, w * 0.55); box(x, h * 0.45, z, w * 1.5, 14, w * 1.5); beacons.push([x, h + 90 + hash(i) * 120 + 8, z]); }
  // arch: two pylons + lintel
  { const ax = -1850, az = -5200; box(ax - 170, 0, az, 24, 520, 24); box(ax + 170, 0, az, 24, 520, 24); box(ax, 520, az, 230, 36, 20); box(ax, 556, az, 200, 10, 12); beacons.push([ax - 170, 540, az], [ax + 170, 540, az]); }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(segs, 3));
  const lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: new THREE.Color(lineColor).multiplyScalar(2.05), toneMapped: false, fog: false, transparent: true, opacity: 0.92 })); lines.frustumCulled = false; group.add(lines);
  const bm = new THREE.InstancedMesh(new THREE.SphereGeometry(14, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(accent).multiplyScalar(4), toneMapped: false, fog: false }), beacons.length); const M = new THREE.Matrix4();
  beacons.forEach((b, i) => { M.makeTranslation(b[0], b[1], b[2]); bm.setMatrixAt(i, M); }); bm.frustumCulled = false; group.add(bm);
  return { update(t) { bm.visible = Math.sin(t * 2.4) > -0.35; } };
}
