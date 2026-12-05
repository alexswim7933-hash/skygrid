// SKYGRID v8 — CITY RUN level geometry: plains → elevated highways + light-rail → downtown street canyons → tower plaza.
// Original procedural design. Instanced, chunked by z for culling/streaming; AABB spatial hash for fair collisions.
import * as THREE from 'three';

export const CITY_TOWER = new THREE.Vector3(0, 0, -11500);
export const CITY_Z = { plains: -1500, highway: -5500, downtown: -10350, end: -12700 };
const AVE = [[-820, 90], [-420, 90], [0, 170], [420, 90], [820, 90]];   // downtown avenues (center x, width)

const deckMat = (U) => new THREE.ShaderMaterial({ uniforms: U,
  vertexShader: `attribute float aSeed; varying vec3 vL,vN,vS; varying float vSeed; varying vec3 vW;
    void main(){ vL=position; vN=normal; vSeed=aSeed; vec4 w=modelMatrix*instanceMatrix*vec4(position,1.); vW=w.xyz;
      vS=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz)); gl_Position=projectionMatrix*viewMatrix*w; }`,
  fragmentShader: `uniform float uTime; uniform vec3 uCamPos,uHaze; varying vec3 vL,vN,vS,vW; varying float vSeed;
    void main(){ vec3 d=vec3((0.5-abs(vL.x))*vS.x,min(vL.y,1.0-vL.y)*vS.y,(0.5-abs(vL.z))*vS.z);
      float a=min(d.x,min(d.y,d.z)), c=max(d.x,max(d.y,d.z)), b=d.x+d.y+d.z-a-c;                 // b = distance to the nearest edge on this face
      float fw=fwidth(b)+1e-4; float e=1.0-smoothstep(fw*0.6,fw*2.2+0.25,b);
      vec3 col=vec3(0.004,0.008,0.012)+vec3(0.35,0.85,1.0)*e*0.75;
      if(vN.y>0.5){ bool lx=vS.x>vS.z; float along=(lx?vL.x*vS.x:vL.z*vS.z), across=(lx?vL.z*vS.z:vL.x*vS.x);
        float lane=1.0-smoothstep(0.35,0.35+fwidth(across)*1.5,abs(abs(across)-vS.x*0.0-min(vS.x,vS.z)*0.22));
        float dash=step(0.55,fract((along+uTime*(sign(across)*38.0))/14.0)); col+=mix(vec3(1.0,0.45,0.12),vec3(0.5,0.95,1.0),step(0.0,across))*lane*dash*1.6; }
      float dist=length(vW-uCamPos); col=mix(col,uHaze*0.9,(1.0-exp(-dist*0.00018))*0.8);
      gl_FragColor=vec4(col,1.0); }` });

export function buildCityRun(group, QS, makeCityMat, ENVU, rnd) {
  const LOW = QS.name === 'LOW', MED = QS.name === 'MED';
  const boxes = []; const CH = 900; const chunkB = new Map(), chunkD = new Map();
  const push = (map, k, v) => { if (!map.has(k)) map.set(k, []); map.get(k).push(v); };
  const bld = (x, z, w, h, d, coll = true) => { const b = { x0: x - w / 2, x1: x + w / 2, y0: 0, y1: h, z0: z - d / 2, z1: z + d / 2 }; if (coll) boxes.push(b); push(chunkB, Math.floor(z / CH), [x, z, w, h, d, rnd()]); return b; };
  const deck = (x, y0, z, w, h, d, coll = true) => { const b = { x0: x - w / 2, x1: x + w / 2, y0, y1: y0 + h, z0: z - d / 2, z1: z + d / 2 }; if (coll) boxes.push(b); push(chunkD, Math.floor(z / CH), [x, y0, z, w, h, d]); return b; };
  const crossings = [];   // spans the route passes under/over: {z, y0, y1}
  const glow = []; const signs = [];
  // ---- 1) plains: scattered low structures well off the route + light pylons
  for (let z = 1500; z > CITY_Z.plains; z -= 160) for (const sd of [-1, 1]) if (rnd() < 0.55) { const x = sd * (380 + rnd() * 900); bld(x, z + rnd() * 60, 40 + rnd() * 60, 14 + rnd() * 40, 40 + rnd() * 60); }
  for (let z = 1200; z > CITY_Z.plains; z -= 400) for (const sd of [-1, 1]) { glow.push([sd * 170, 30, z, 3, 60, 3, 0]); }
  // ---- 2) highway belt: two elevated highways along the route, three crossing spans, light-rail, mid-rise blocks
  const HW = [[-210, 40, 34], [235, 56, 34]];
  for (const [x, y, w] of HW) { deck(x, y, (CITY_Z.plains + CITY_Z.highway) / 2 - 100, w, 4, CITY_Z.plains - CITY_Z.highway + 600);
    for (let z = CITY_Z.plains + 250; z > CITY_Z.highway - 300; z -= 150) deck(x, 0, z, 7, y, 7); }
  const CR = [[-2350, 72], [-3550, 34], [-4750, 96]];
  for (const [z, y] of CR) { deck(0, y, z, 2600, 5, 30); crossings.push({ z, y0: y, y1: y + 5 }); for (let x = -1250; x <= 1250; x += 170) if (Math.abs(x) > 60) deck(x, 0, z, 8, y, 8); }
  const RAIL = { z: -3000, y: 24 }; deck(0, RAIL.y - 2, RAIL.z, 2600, 2, 8); crossings.push({ z: RAIL.z, y0: RAIL.y - 2, y1: RAIL.y + 7 }); for (let x = -1250; x <= 1250; x += 200) if (Math.abs(x) > 70) deck(x, 0, RAIL.z, 5, RAIL.y - 2, 5);
  const RAIL2 = { x: -95, y: 16 }; deck(RAIL2.x, RAIL2.y - 2, (CITY_Z.plains + CITY_Z.highway) / 2, 7, 2, CITY_Z.plains - CITY_Z.highway); for (let z = CITY_Z.plains; z > CITY_Z.highway; z -= 180) deck(RAIL2.x, 0, z, 4, RAIL2.y - 2, 4);
  for (let z = CITY_Z.plains - 60; z > CITY_Z.highway + 100; z -= 130) for (const sd of [-1, 1]) for (let k = 0; k < (LOW ? 1 : 2); k++) { const x = sd * (340 + k * 330 + rnd() * 220); if (Math.abs(x) > 1350) continue;
    if (CR.some(([cz]) => Math.abs(cz - z) < 60) || Math.abs(RAIL.z - z) < 50) continue; bld(x, z, 50 + rnd() * 80, 40 + rnd() * (90 + (CITY_Z.plains - z) * 0.03), 50 + rnd() * 70); }
  // ---- 3) downtown street grid
  const towerD = z => Math.abs(z - CITY_TOWER.z);
  const streets = []; for (let z = CITY_Z.highway - 120; z > CITY_Z.downtown; z -= 270) streets.push(z);
  const xs = []; for (let i = 0; i < AVE.length - 1; i++) xs.push([AVE[i][0] + AVE[i][1] / 2, AVE[i + 1][0] - AVE[i + 1][1] / 2]);
  xs.unshift([-1300, AVE[0][0] - AVE[0][1] / 2]); xs.push([AVE[AVE.length - 1][0] + AVE[AVE.length - 1][1] / 2, 1300]);
  for (let s = 0; s < streets.length - 1; s++) { const za = streets[s] - 45, zb = streets[s + 1] + 45;   // block between two cross streets (z decreasing)
    for (const [xa, xb] of xs) { const nx = LOW ? 1 : (xb - xa > 300 ? 2 : 1), nz = LOW ? 1 : 2; const bw = (xb - xa) / nx, bd = (za - zb) / nz;
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const cx = xa + bw * (i + 0.5), cz = za - bd * (j + 0.5); const near = Math.exp(-towerD(cz) / 2600); const inner = Math.abs(cx) < 500 ? 1 : 0.7;
        const h = (110 + rnd() * 170 + near * (200 + rnd() * 320)) * inner * (rnd() < 0.1 ? 1.5 : 1); const w = bw - 14 - rnd() * 18, d = bd - 14 - rnd() * 18;
        bld(cx, cz, w, h, d); if (!LOW && rnd() < 0.45) bld(cx + (rnd() - 0.5) * w * 0.3, cz + (rnd() - 0.5) * d * 0.3, w * 0.55, h * (1.25 + rnd() * 0.5), d * 0.55);   // setback crown
        if (Math.abs(cx) < 380 && rnd() < (LOW ? 0.25 : 0.6)) { const fx = cx > 0 ? cx - w / 2 - 0.8 : cx + w / 2 + 0.8; signs.push([fx, 30 + rnd() * Math.min(120, h - 50), cz + (rnd() - 0.5) * d * 0.6, 1.2, 26 + rnd() * 40, 10 + rnd() * 14, rnd() < 0.4 ? 1 : 0]); } } } }
  // skyways across the main avenue (fly under) + some across side avenues
  for (let s = 1; s < streets.length - 1; s += 2) { const z = (streets[s] + streets[s + 1]) / 2 + (rnd() - 0.5) * 60; const y = 55 + rnd() * 70; deck(0, y, z, 200, 9, 22); crossings.push({ z, y0: y, y1: y + 9 }); }
  for (let s = 0; s < streets.length - 1; s += 1) if (rnd() < (LOW ? 0.2 : 0.45)) { const a = AVE[rnd() < 0.5 ? 1 : 3]; deck(a[0], 70 + rnd() * 90, (streets[s] + streets[s + 1]) / 2, a[1] + 40, 7, 18); }
  // neon street strips along the main avenue (ground) and avenue lamp posts
  for (let z = CITY_Z.highway; z > CITY_Z.downtown; z -= 60) { glow.push([-82, 0.3, z, 1.2, 0.6, 50, 1]); glow.push([82, 0.3, z, 1.2, 0.6, 50, 0]); }
  for (let z = CITY_Z.highway; z > CITY_Z.downtown; z -= 240) for (const sd of [-1, 1]) glow.push([sd * 74, 9, z, 1.2, 18, 1.2, sd > 0 ? 1 : 0]);
  // ---- 4) tower plaza: ring of buildings, monolithic tower + spires (all collidable)
  const T = CITY_TOWER; [[620, 1000], [480, 1700], [360, 2400], [240, 3000], [120, 3700]].forEach(([w, h]) => bld(T.x, T.z, w, h, w * 0.8));
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + 0.5; bld(T.x + Math.cos(a) * 720, T.z + Math.sin(a) * 640, 90, 700 + rnd() * 500, 90); }
  for (let i = 0; i < (LOW ? 14 : 26); i++) { const a = i / (LOW ? 14 : 26) * Math.PI * 2; const r = 1150 + rnd() * 250; const x = T.x + Math.cos(a) * r, z = T.z + Math.sin(a) * r * 0.9; if (z > CITY_Z.downtown + 60 && Math.abs(x) < 140) continue; bld(x, z, 120 + rnd() * 90, 260 + rnd() * 500, 120 + rnd() * 90); }
  for (let a = 0; a < 6.28; a += 0.1) glow.push([T.x + Math.cos(a) * 560, 0.4, T.z + Math.sin(a) * 500, 30, 0.8, 1.5, a > 3.14 ? 1 : 0]);

  // ---- meshes (chunked)
  const box = new THREE.BoxGeometry(1, 1, 1); box.translate(0, 0.5, 0);
  const cMat = makeCityMat(0.00011, QS.city >= 400 ? 1 : 0), dMat = deckMat({ ...ENVU });
  const chunks = []; const M = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const mk = (list, mat, deckMode) => { const g = box.clone(); const n = list.length; const im = new THREE.InstancedMesh(g, mat, n); const seeds = new Float32Array(n);
    list.forEach((b, i) => { if (deckMode) M.compose(p.set(b[0], b[1], b[2]), q, s.set(b[3], b[4], b[5])); else M.compose(p.set(b[0], -2, b[1]), q, s.set(b[2], b[3] + 2, b[4])); im.setMatrixAt(i, M); seeds[i] = deckMode ? 0.5 : b[5]; });
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1)); im.computeBoundingSphere(); im.computeBoundingBox && im.computeBoundingBox(); group.add(im); return im; };
  for (const [k, list] of chunkB) chunks.push({ z: (k + 0.5) * CH, m: mk(list, cMat, false) });
  for (const [k, list] of chunkD) chunks.push({ z: (k + 0.5) * CH, m: mk(list, dMat, true) });
  const gm = new THREE.MeshBasicMaterial({ toneMapped: false, fog: false }); const gl = new THREE.InstancedMesh(box, gm, glow.length + signs.length); const C1 = new THREE.Color(0x5ff4ff).multiplyScalar(2.6), C0 = new THREE.Color(0xff7a2a).multiplyScalar(2.6);
  [...glow, ...signs].forEach((b, i) => { M.compose(p.set(b[0], b[1], b[2]), q, s.set(b[3], b[4], b[5])); gl.setMatrixAt(i, M); gl.setColorAt(i, b[6] ? C1 : C0); }); gl.computeBoundingSphere(); gl.frustumCulled = false; group.add(gl);
  // light-trains (rail across at RAIL.z and along at RAIL2.x) + light-cycles on highway decks
  const cars = LOW ? 5 : 8; const trainBody = new THREE.InstancedMesh(box, new THREE.MeshBasicMaterial({ color: 0x03080c, fog: false }), cars * 2), trainGlow = new THREE.InstancedMesh(box, new THREE.MeshBasicMaterial({ color: new THREE.Color(0xbffcff).multiplyScalar(2.4), toneMapped: false, fog: false }), cars * 2);
  trainBody.frustumCulled = trainGlow.frustumCulled = false; group.add(trainBody, trainGlow); const trains = [{ ax: 'x', t: 0, sp: 95, y: RAIL.y, c: RAIL.z }, { ax: 'z', t: 0.5, sp: 80, y: RAIL2.y, c: RAIL2.x }];
  // ---- spatial hash
  const CELL = 120, hash = new Map(); boxes.forEach((b, i) => { for (let cx = Math.floor(b.x0 / CELL); cx <= Math.floor(b.x1 / CELL); cx++) for (let cz = Math.floor(b.z0 / CELL); cz <= Math.floor(b.z1 / CELL); cz++) { const k = cx * 100003 + cz; if (!hash.has(k)) hash.set(k, []); hash.get(k).push(i); } });
  const _n = new THREE.Vector3(); let stamp = 0; const seen = new Int32Array(boxes.length);
  function query(pos, r, cb) { stamp++; const x0 = Math.floor((pos.x - r) / CELL), x1 = Math.floor((pos.x + r) / CELL), z0 = Math.floor((pos.z - r) / CELL), z1 = Math.floor((pos.z + r) / CELL);
    for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) { const L = hash.get(cx * 100003 + cz); if (!L) continue; for (const i of L) { if (seen[i] === stamp) continue; seen[i] = stamp; if (cb(boxes[i]) === true) return true; } } return false; }
  // sphere vs boxes: returns {n, pen, b} of the deepest contact or null
  function hit(pos, r) { let best = null; query(pos, r, b => { const qx = Math.max(b.x0, Math.min(pos.x, b.x1)), qy = Math.max(b.y0, Math.min(pos.y, b.y1)), qz = Math.max(b.z0, Math.min(pos.z, b.z1));
      const dx = pos.x - qx, dy = pos.y - qy, dz = pos.z - qz; const d2 = dx * dx + dy * dy + dz * dz; if (d2 >= r * r) return; let n, pen;
      if (d2 > 1e-6) { const d = Math.sqrt(d2); n = new THREE.Vector3(dx / d, dy / d, dz / d); pen = r - d; }
      else { const o = [[pos.x - b.x0, -1, 0, 0], [b.x1 - pos.x, 1, 0, 0], [pos.y - b.y0, 0, -1, 0], [b.y1 - pos.y, 0, 1, 0], [pos.z - b.z0, 0, 0, -1], [b.z1 - pos.z, 0, 0, 1]].sort((a, c) => a[0] - c[0])[0]; n = new THREE.Vector3(o[1], o[2], o[3]); pen = o[0] + r; }
      if (!best || pen > best.pen) best = { n, pen, b }; }); return best; }
  const inside = (pos) => query(pos, 0.1, b => pos.x > b.x0 && pos.x < b.x1 && pos.y > b.y0 && pos.y < b.y1 && pos.z > b.z0 && pos.z < b.z1);
  // safe flying height for street runners around crossings
  function safeY(z, want) { for (const c of crossings) if (Math.abs(z - c.z) < 90) return c.y0 > 45 ? Math.min(want, c.y0 - 16) : Math.max(want, c.y1 + 22); return want; }
  const viewD = LOW ? 3200 : MED ? 4600 : 6500;
  return { boxes, hit, inside, query, safeY, crossings, AVE, HW, RAIL, RAIL2, streets,
    update(cam, t, dt) { for (const c of chunks) c.m.visible = Math.abs(c.z - cam.z) < viewD + CH; dMat.uniforms.uTime.value = t;
      let k = 0; for (const tr of trains) { tr.t = (tr.t + dt * tr.sp / 2800) % 1; const base = -1300 + tr.t * 2600;
        for (let i = 0; i < cars; i++) { const a = base - i * 32; const along = ((a + 1300) % 2600 + 2600) % 2600 - 1300;
          const x = tr.ax === 'x' ? along : tr.c, z = tr.ax === 'x' ? tr.c : CITY_Z.plains + (along + 1300) / 2600 * (CITY_Z.highway - CITY_Z.plains);
          M.compose(p.set(x, tr.y, z), q, s.set(tr.ax === 'x' ? 29 : 6, 6, tr.ax === 'x' ? 6 : 29)); trainBody.setMatrixAt(k, M); M.compose(p.set(x, tr.y + 1.2, z), q, s.set(tr.ax === 'x' ? 29.4 : 6.4, 1.1, tr.ax === 'x' ? 6.4 : 29.4)); trainGlow.setMatrixAt(k, M); k++; } }
      trainBody.instanceMatrix.needsUpdate = trainGlow.instanceMatrix.needsUpdate = true; },
    trainBoxes() { const out = []; for (const tr of trains) { const base = -1300 + tr.t * 2600; const len = cars * 32; if (tr.ax === 'x') out.push({ x0: base - len, x1: base + 15, y0: tr.y - 3, y1: tr.y + 4, z0: tr.c - 4, z1: tr.c + 4 }); } return out; } };
}
