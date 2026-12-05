// SKYGRID v32 — BOSS FIGHTS. Three original bosses (no third-party IP):
//   1 BASTION    fortress mothership  (campaign-loop finale, after CITY RUN)
//   2 VIPER RAIL segmented serpent train (CANYON RUN finale)
//   3 HALO CORE  spinning ring core    (OPEN GRID finale)
// The boss is a game.js Plane of type 'gate' / variant 'boss', so player bullets, missiles, discs, mines, lock-on and the
// weak-point HUD all work through the existing gate weak-point code. This module owns: meshes, movement, phases, attack
// patterns (pooled orbs, laser blades, seekers via the game's enemy-missile pool, drone spawns), telegraphs, the boss bar,
// the name card and the pre-death explosion chain. game.js passes everything it needs in ctx (see createBoss).
import * as THREE from 'three';

export const BOSS_IDS = ['bastion', 'serpent', 'halo'];          // ?boss=1/2/3
export const BOSS_LEVEL = { bastion: 3, serpent: 1, halo: 2 };    // mission index each boss closes
export const FINALE = { 1: 'serpent', 2: 'halo', 3: 'bastion' };  // mission index → boss (AIRFIELD already ends with the CARRIER)

// ------------------------------------------------------------------ tuning (tier-0 jet: ~44 dps if every round lands)
export const TUNE = {
  hpPerCycle: 0.25,          // weak-point HP ×(1 + 0.25·loop)
  ratePerCycle: 0.1,         // attack gaps ×(1 − 0.1·loop), min 0.7
  orb: { speed: 112, dmg: 6, hitR: 5.5, size: 2.8, life: 7, pool: 110, poolLow: 56 },
  blade: { dmg: 18, warn: 1.15, cd: 0.9 },
  seeker: { dmg: 15, turn: 0.9 },
  drones: { max: 4, maxLow: 3, every: 13 },
  ram: { dmg: 14, cd: 1.0 },
  phaseBreak: 1.7,           // seconds between phases (invulnerable, attacks paused)
  dying: 2.4,                // explosion chain before the final collapse
  tele: 0.85,                // telegraph time before fans / seekers
};

const C_OR = new THREE.Color(1, 0.42, 0.08), C_PINK = new THREE.Color(1, 0.22, 0.62), C_HOT = new THREE.Color(1, 0.75, 0.35), C_W = new THREE.Color(1, 1, 1), C_SH = new THREE.Color(0.55, 0.9, 1);
const V = () => new THREE.Vector3();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;

// Per-boss data. weak: [phase, kind, hp, local pos]. attacks: per-phase sequence (looped). hint: shown at phase start.
export const DEFS = {
  bastion: { name: 'BASTION', sub: 'FORTRESS MOTHERSHIP', radius: 150, alt: 230, col: 0xff5a14, dmg: 6,
    hints: ['SHOOT THE 4 FLANK CANNONS', 'HANGAR REACTORS OPEN · DRONES INBOUND', 'CORE EXPOSED UNDER THE HULL'],
    weak: [[0, 'cannon', 85, [-78, 24, -41]], [0, 'cannon', 85, [78, 24, -41]], [0, 'cannon', 85, [-78, 24, 41]], [0, 'cannon', 85, [78, 24, 41]],
      [1, 'reactor', 150, [-106, 4, 0]], [1, 'reactor', 150, [106, 4, 0]], [2, 'core', 300, [0, -30, 0]]],
    attacks: [['fan', 'fan', 'seek'], ['fan', 'seek', 'fan', 'drones'], ['blade', 'fan', 'seek', 'blade', 'fan']] },
  serpent: { name: 'VIPER RAIL', sub: 'SERPENT TRAIN', radius: 190, alt: 85, col: 0xff3a6a, dmg: 6, segs: 10, segsLow: 8, spacing: 26,
    hints: ['SHOOT THE GLOWING CAR NODES', 'TAIL NODES OPEN · WATCH THE SWEEP', 'HEAD CORE EXPOSED · IT IS CHARGING YOU'],
    // pos = [segment index, side, up]; segment 0 is the head
    weak: [[0, 'node', 80, [3, 0, 9]], [0, 'node', 80, [5, 0, 9]], [0, 'node', 80, [7, 0, 9]],
      [1, 'node', 95, [8, -1, 0]], [1, 'node', 95, [9, 1, 0]], [1, 'tail', 100, [-1, 0, 6]], [2, 'core', 240, [0, 0, 7]]],
    attacks: [['drop', 'fan', 'drop'], ['blade', 'seek', 'fan', 'blade'], ['charge', 'fan', 'blade', 'charge', 'seek']] },
  halo: { name: 'HALO CORE', sub: 'SPINNING RING CORE', radius: 125, alt: 300, col: 0xff4a12, dmg: 6,
    hints: ['SHOOT THE OUTER-RING EMITTERS', 'INNER RING OPEN · LASER BLADES', 'CORE UNSHIELDED · FINISH IT'],
    weak: [[0, 'emitter', 80, ['o', 0]], [0, 'emitter', 80, ['o', 1]], [0, 'emitter', 80, ['o', 2]], [0, 'emitter', 80, ['o', 3]],
      [1, 'node', 120, ['i', 0]], [1, 'node', 120, ['i', 1]], [1, 'node', 120, ['i', 2]], [2, 'core', 290, ['c', 0]]],
    attacks: [['spiral', 'fan', 'spiral'], ['blade', 'spiral', 'drones', 'blade'], ['seek', 'spiral', 'blade', 'fan', 'blade']] },
};

export function createBoss(ctx) {
  const { scene } = ctx;
  const low = () => ctx.qKey() === 'low';
  const S = { p: null, id: null, def: null, phase: 0, brk: 0, seq: 0, atk: null, gap: 2.5, droneT: 8, drones: [], t: 0, intro: false, dying: 0, owner: null, boomT: 0, ramCd: 0, test: false, pts: [], head: V(), hvel: V(), dir: -1, zA: 0, zB: 0, chargeT: 0, home: V(), pendingMesh: null, barKey: '' };
  const _a = V(), _b = V(), _c = V(), _d = V(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = V(), UP = new THREE.Vector3(0, 1, 0);

  // ---------------- pooled orbs (instanced, one draw call)
  const OMAX = TUNE.orb.pool;
  const orbGeo = new THREE.IcosahedronGeometry(1, 1);
  const orbMat = new THREE.MeshBasicMaterial({ color: C_PINK.clone().multiplyScalar(3.2), transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false });
  const orbMesh = new THREE.InstancedMesh(orbGeo, orbMat, OMAX); orbMesh.frustumCulled = false; orbMesh.count = OMAX; orbMesh.visible = false; scene.add(orbMesh);
  const orbs = Array.from({ length: OMAX }, () => ({ on: false, pos: V(), vel: V(), life: 0 }));
  const zero = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < OMAX; i++) orbMesh.setMatrixAt(i, zero);
  let orbCursor = 0;
  function fireOrb(from, dir, spd = TUNE.orb.speed) { const cap = low() ? TUNE.orb.poolLow : OMAX; for (let k = 0; k < cap; k++) { const i = (orbCursor + k) % cap; const o = orbs[i]; if (!o.on) { orbCursor = (i + 1) % cap; o.on = true; o.pos.copy(from); o.vel.copy(dir).normalize().multiplyScalar(spd); o.life = TUNE.orb.life; return true; } } return false; }
  function clearOrbs() { for (let i = 0; i < OMAX; i++) { orbs[i].on = false; orbMesh.setMatrixAt(i, zero); } orbMesh.instanceMatrix.needsUpdate = true; }

  // ---------------- laser blades (3 pooled planes): a rectangle from origin O out to L along r, ±h along axis, sweeping about axis
  const bladeGeo = new THREE.PlaneGeometry(1, 1); bladeGeo.translate(0.5, 0, 0);
  const blades = Array.from({ length: 3 }, () => { const m = new THREE.Mesh(bladeGeo, new THREE.MeshBasicMaterial({ color: C_PINK.clone().multiplyScalar(2.6), transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false })); m.matrixAutoUpdate = false; m.frustumCulled = false; m.visible = false; scene.add(m);
    return { m, on: false, t: 0, warn: 0, dur: 0, a0: 0, a1: 0, L: 600, h: 30, local: V(), axis: V(), base: V(), O: V(), r: V(), n: V(), prevD: null, hitCd: 0 }; });
  function startBlade(local, axis, base, a0, a1, dur, L, h) { const b = blades.find(x => !x.on); if (!b) return null; Object.assign(b, { on: true, t: 0, warn: TUNE.blade.warn, dur, a0, a1, L, h, prevD: null, hitCd: 0 }); b.local.copy(local); b.axis.copy(axis).normalize(); b.base.copy(base).normalize(); b.m.visible = true; return b; }
  function clearBlades() { for (const b of blades) { b.on = false; b.m.visible = false; } }

  // ---------------- DOM: boss bar + name card (style injected here so style.css stays untouched)
  let bar = null, card = null;
  function ensureDom() { if (bar) return;
    const st = document.createElement('style'); st.textContent = `
#bossBar{position:fixed;left:50%;top:calc(66px + env(safe-area-inset-top,0px));transform:translateX(-50%);width:min(380px,38vw);z-index:6;pointer-events:none;font-family:Orb,sans-serif;letter-spacing:.16em;color:#ffd2b0;text-align:center;opacity:0;transition:opacity .4s}
#bossBar.on{opacity:1}#bossBar .bbN{font-size:11px;color:#fff;text-shadow:0 0 8px #ff4a12,0 0 16px #ff4a12;white-space:nowrap}#bossBar .bbN small{font-size:8px;color:#ffb48a;margin-left:8px}
#bossBar .bbT{position:relative;height:9px;margin-top:3px;border:1px solid rgba(255,106,40,.75);background:rgba(30,6,0,.55);box-shadow:0 0 10px rgba(255,80,20,.45)}
#bossBar .bbT i{position:absolute;left:0;top:0;bottom:0;display:block}#bossBar .bbG{background:rgba(255,255,255,.55);transition:width .6s ease-out .15s}#bossBar .bbF{background:linear-gradient(90deg,#ff3a10,#ffb040);box-shadow:0 0 10px #ff6a14}
#bossBar .bbT b{position:absolute;top:-2px;bottom:-2px;width:2px;background:#fff;box-shadow:0 0 6px #fff;opacity:.85}
#bossBar .bbP{display:flex;justify-content:center;gap:6px;margin-top:4px}#bossBar .bbP s{width:16px;height:5px;border:1px solid rgba(255,140,80,.7);text-decoration:none}#bossBar .bbP s.on{background:#ff7a2a;box-shadow:0 0 8px #ff6a14}#bossBar .bbP s.done{background:rgba(255,255,255,.25);border-color:rgba(255,255,255,.3)}
#bossBar.brk .bbF{animation:bbBlink .25s steps(2) infinite}@keyframes bbBlink{50%{opacity:.35}}
#bossCard{position:fixed;left:50%;top:38%;transform:translate(-50%,-50%);z-index:7;pointer-events:none;text-align:center;font-family:Orb,sans-serif;opacity:0;transition:opacity .35s}
#bossCard.on{opacity:1}#bossCard b{display:block;font-size:clamp(30px,7vw,64px);font-weight:800;letter-spacing:.3em;color:#fff;text-shadow:0 0 14px #ff4a12,0 0 40px #ff3a10;animation:bcIn .7s ease-out}
#bossCard i{display:block;font-style:normal;font-size:clamp(9px,1.6vw,14px);letter-spacing:.4em;color:#ffb48a;margin-top:6px}#bossCard em{display:block;font-style:normal;font-size:clamp(8px,1.3vw,11px);letter-spacing:.22em;color:#fff;opacity:.8;margin-top:10px}
@keyframes bcIn{0%{letter-spacing:1.2em;opacity:0}100%{letter-spacing:.3em;opacity:1}}
body.pgScreen #bossBar,body.pgScreen #bossCard{display:none}
@media (orientation:landscape) and (max-height:500px){#bossBar{top:calc(40px + env(safe-area-inset-top,0px));width:min(320px,38vw)}#bossBar .bbN{font-size:9px}#bossBar .bbT{height:7px}#bossCard{top:34%}}`;
    document.head.appendChild(st);
    bar = document.createElement('div'); bar.id = 'bossBar'; bar.innerHTML = '<div class="bbN"></div><div class="bbT"><i class="bbG"></i><i class="bbF"></i></div><div class="bbP"></div>'; document.body.appendChild(bar);
    card = document.createElement('div'); card.id = 'bossCard'; document.body.appendChild(card); }
  function barUpdate(force) { if (!bar || !S.p) return; const p = S.p, W = p.mesh.userData.weak; const max = p.maxHp || 1, hp = Math.max(0, W.reduce((s, w) => s + Math.max(0, w.hp), 0));
    const key = Math.round(hp) + '|' + S.phase + '|' + (S.brk > 0 ? 1 : 0) + '|' + (S.dying > 0 ? 1 : 0); if (!force && key === S.barKey) return; S.barKey = key;
    const f = (100 * hp / max).toFixed(1); bar.querySelector('.bbF').style.width = f + '%'; bar.querySelector('.bbG').style.width = f + '%';
    const np = S.def.hints.length; bar.querySelector('.bbP').innerHTML = Array.from({ length: np }, (_, i) => `<s class="${i < S.phase ? 'done' : i === S.phase ? 'on' : ''}"></s>`).join('');
    bar.classList.toggle('brk', S.brk > 0); }
  function barSetup() { ensureDom(); const T = bar.querySelector('.bbT'); T.querySelectorAll('b').forEach(x => x.remove());
    // phase dividers at the HP fractions where each phase ends
    const W = S.p.mesh.userData.weak, max = S.p.maxHp; let acc = 0; for (let ph = S.def.hints.length - 1; ph > 0; ph--) { acc += W.filter(w => w.phase === ph).reduce((s, w) => s + w.max, 0); const b = document.createElement('b'); b.style.left = (100 * acc / max).toFixed(1) + '%'; T.appendChild(b); }
    bar.querySelector('.bbN').innerHTML = `${S.def.name}<small>${S.def.sub}</small>`; S.barKey = ''; barUpdate(true); }
  function showCard(on) { ensureDom(); if (on) { card.innerHTML = `<b>${S.def.name}</b><i>${S.def.sub}</i><em>${S.def.hints[0]}</em>`; card.classList.add('on'); } else card.classList.remove('on'); }

  // ---------------- mesh helpers
  function mats(def) { const hull = new THREE.MeshStandardMaterial({ color: 0x0b0e14, metalness: 0.85, roughness: 0.3, emissive: new THREE.Color(def.col).multiplyScalar(0.035) });
    const panel = new THREE.MeshStandardMaterial({ color: 0x10131a, metalness: 0.8, roughness: 0.34, emissive: new THREE.Color(def.col).multiplyScalar(0.05) });
    const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(def.col).multiplyScalar(2.6), toneMapped: false, fog: false });
    const trim = new THREE.MeshBasicMaterial({ color: new THREE.Color(def.col).multiplyScalar(1.7), toneMapped: false });
    return { hull, panel, glow, trim }; }
  function edges(geo, matrix, out, thresh = 20) { const e = new THREE.EdgesGeometry(geo, thresh); const a = e.attributes.position; for (let i = 0; i < a.count; i++) { _a.fromBufferAttribute(a, i); if (matrix) _a.applyMatrix4(matrix); out.push(_a.x, _a.y, _a.z); } e.dispose(); }
  function box(parent, M, w, h, d, x, y, z, ry = 0, rz = 0, segs) { const g = new THREE.BoxGeometry(w, h, d); const m = new THREE.Mesh(g, M); m.position.set(x, y, z); m.rotation.set(0, ry, rz); parent.add(m); m.updateMatrix(); if (segs) edges(g, m.matrix, segs); return m; }
  function circle(out, r, n, y = 0, axis = 'y') { for (let i = 0; i < n; i++) { const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2; if (axis === 'y') out.push(Math.cos(a0) * r, y, Math.sin(a0) * r, Math.cos(a1) * r, y, Math.sin(a1) * r); else out.push(Math.cos(a0) * r, Math.sin(a0) * r, y, Math.cos(a1) * r, Math.sin(a1) * r, y); } }
  function mkWeak(parent, pos, phase, kind, hp, def, M, size = 1) { const g = new THREE.Group(); g.position.copy(pos); parent.add(g);
    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(5.2 * size, 0), new THREE.MeshBasicMaterial({ color: C_HOT.clone().multiplyScalar(3), toneMapped: false, fog: false })); g.add(orb);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(8 * size, 0.7 * size, 6, 20), M.glow); g.add(halo);
    const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(8.5 * size, 1), new THREE.MeshBasicMaterial({ color: C_SH.clone().multiplyScalar(0.8), transparent: true, opacity: 0.14, wireframe: true, depthWrite: false, toneMapped: false, fog: false })); g.add(shell);
    return { g, orb, halo, shell, hp, max: hp, r: 12 * size, kind, phase, locked: true, chg: 0 }; }
  function setLocked(w, on) { w.locked = on; w.shell.visible = on; w.orb.material.color.copy(on ? C_SH : C_HOT).multiplyScalar(on ? 0.9 : 3); w.halo.visible = !on; }

  // ---------------- three original meshes
  function buildBastion(def, hpK) { const M = mats(def), root = new THREE.Group(), segs = [], weak = [], armor = [];
    box(root, M.hull, 190, 20, 112, 0, 0, 0, 0, 0, segs);                 // main deck
    box(root, M.panel, 120, 16, 64, 0, 18, 0, 0, 0, segs);               // upper tier
    box(root, M.hull, 42, 18, 30, 0, 34, -10, 0, 0, segs);               // bridge
    box(root, M.panel, 150, 12, 70, 0, -16, 0, 0, 0, segs);              // keel
    for (const sx of [-1, 1]) { box(root, M.hull, 70, 10, 96, sx * 120, -4, 0, 0, sx * 0.22, segs); // swept wings
      box(root, M.panel, 34, 26, 40, sx * 104, 0, 0, 0, 0, segs);        // hangar pods
      for (const sz of [-1, 1]) box(root, M.hull, 14, 12, 30, sx * 78, 14, sz * 41, 0, 0, segs); } // cannon mounts
    const lines = ctx.fatLines(segs, def.col, 3, 3.4); root.add(lines);
    // world-size glow trims so the silhouette reads from far away on a phone
    for (const sz of [-1, 1]) { box(root, M.trim, 190, 1.6, 1.6, 0, 10.5, sz * 56); box(root, M.trim, 120, 1.4, 1.4, 0, 26.5, sz * 32); box(root, M.trim, 150, 1.4, 1.4, 0, -22.5, sz * 35); }
    for (const sx of [-1, 1]) { box(root, M.trim, 1.6, 1.6, 112, sx * 95, 10.5, 0); box(root, M.trim, 1.4, 1.4, 96, sx * 154, -14, 0, 0, sx * 0.22); }
    for (const x of [-60, -20, 20, 60]) { const e = new THREE.Mesh(new THREE.CylinderGeometry(7, 9, 6, 12), M.glow); e.rotation.x = Math.PI / 2; e.position.set(x, -2, 58); root.add(e); }
    box(root, M.glow, 30, 4, 2, 0, 36, -25.5);
    const strip = []; circle(strip, 22, 24, -23); const core = ctx.fatLines(strip, 0xffb040, 3, 2.4); root.add(core);
    for (const [ph, kind, hp, p] of def.weak) { const w = mkWeak(root, _a.set(p[0], p[1], p[2]).clone(), ph, kind, Math.round(hp * hpK), def, M, kind === 'core' ? 1.8 : kind === 'reactor' ? 1.35 : 1); weak.push(w); }
    // armor = small spheres inside the hull (sparks + ram), kept clear of every weak point so the open ones are always shootable
    for (const x of [-60, -20, 20, 60]) for (const z of [-28, 28]) armor.push({ c: new THREE.Vector3(x, 0, z), r: 18 }); armor.push({ c: new THREE.Vector3(0, 26, -8), r: 18 }); for (const sx of [-1, 1]) armor.push({ c: new THREE.Vector3(sx * 135, -8, 0), r: 14 });
    return { root, weak, armor, spin: [] }; }

  function buildHalo(def, hpK) { const M = mats(def), root = new THREE.Group(), weak = [], armor = [], spin = [];
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(22, 1), M.hull); root.add(core);
    const inner = new THREE.Mesh(new THREE.IcosahedronGeometry(12, 0), M.glow); root.add(inner); spin.push({ o: inner, ax: 'y', s: 1.4 });
    const ringO = new THREE.Group(), ringI = new THREE.Group(); root.add(ringO); root.add(ringI);
    ringO.add(new THREE.Mesh(new THREE.TorusGeometry(100, 4.5, 8, 64), M.hull)); ringI.add(new THREE.Mesh(new THREE.TorusGeometry(60, 3.4, 8, 48), M.panel));
    ringO.rotation.x = Math.PI / 2; ringI.rotation.x = Math.PI / 2 + 0.5;
    { const s = []; circle(s, 100, 64, 3.5, 'z'); circle(s, 100, 64, -3.5, 'z'); ringO.add(ctx.fatLines(s, def.col, 2.4, 2.2)); }
    { const s = []; circle(s, 60, 48, 0, 'z'); ringI.add(ctx.fatLines(s, 0xffb040, 2.6, 2)); }
    { const s = []; circle(s, 28, 32, 0); circle(s, 140, 48, 0); root.add(ctx.fatLines(s, def.col, 1.4, 1.2)); }
    const oSpin = { o: ringO, ax: 'z', s: 0.2 }, iSpin = { o: ringI, ax: 'z', s: -0.32 }; spin.push(oSpin, iSpin);
    for (const [ph, kind, hp, p] of def.weak) { let parent = root, pos;
      if (p[0] === 'o') { parent = ringO; const a = p[1] / 4 * Math.PI * 2; pos = new THREE.Vector3(Math.cos(a) * 100, Math.sin(a) * 100, 0); }
      else if (p[0] === 'i') { parent = ringI; const a = p[1] / 3 * Math.PI * 2 + 0.5; pos = new THREE.Vector3(Math.cos(a) * 60, Math.sin(a) * 60, 0); }
      else pos = new THREE.Vector3(0, 0, 0);
      weak.push(mkWeak(parent, pos, ph, kind, Math.round(hp * hpK), def, M, kind === 'core' ? 2.6 : kind === 'node' ? 1.25 : 1.1)); }
    armor.push({ c: new THREE.Vector3(0, 0, 0), r: 24 });
    return { root, weak, armor, spin, oSpin, iSpin }; }

  function buildSerpent(def, hpK) { const M = mats(def), root = new THREE.Group(), weak = [], armor = [], segs = [];
    const n = low() ? def.segsLow : def.segs, cars = [];
    for (let i = 0; i < n; i++) { const g = new THREE.Group(); root.add(g); const s = [];
      if (i === 0) { box(g, M.hull, 26, 16, 34, 0, 0, 0, 0, 0, s); box(g, M.panel, 18, 10, 22, 0, 2, -22, 0, 0, s); box(g, M.hull, 30, 4, 12, 0, -6, -18, 0, 0, s); // head + jaw
        for (const sx of [-1, 1]) box(g, M.panel, 6, 6, 26, sx * 16, 4, 6, 0, 0, s); }
      else { const sc = i === n - 1 ? 0.7 : 1 - i * 0.025; box(g, M.hull, 20 * sc, 13 * sc, 22, 0, 0, 0, 0, 0, s); box(g, M.panel, 22 * sc, 3, 8, 0, 0, 0, 0, 0, s); }
      g.add(ctx.fatLines(s, i === 0 ? 0xffb040 : def.col, 3, 3.2)); cars.push(g);
      if (i === 0) { for (const sx of [-1, 1]) { box(g, M.glow, 4, 2.4, 3, sx * 8, 5, -16); box(g, M.trim, 1.4, 1.4, 34, sx * 13.5, -2, 0); } box(g, M.trim, 30, 1.4, 1.4, 0, -6, -24); }
      else { const sc = i === n - 1 ? 0.7 : 1 - i * 0.025; for (const sx of [-1, 1]) box(g, M.trim, 1.2, 1.2, 22, sx * (10.5 * sc + 0.4), -3, 0); box(g, M.trim, 14 * sc, 1, 1, 0, 6.8 * sc, 10); } armor.push({ c: V(), r: i === 0 ? 14 : 9, seg: i }); }
    for (const [ph, kind, hp, p] of def.weak) { const si = p[0] < 0 ? n - 1 : Math.min(n - 1, p[0]); const pos = new THREE.Vector3(p[1] * 13, p[2] ? p[2] + 2 : 0, 0);
      weak.push(mkWeak(cars[si], pos, ph, kind, Math.round(hp * hpK), def, M, kind === 'core' ? 1.7 : 1.05)); }
    return { root, weak, armor, spin: [], cars }; }

  // ---------------- spawn / reset
  function reset() { if (S.p && S.p.mesh && S.p.mesh.parent && !S.p.alive) { } S.p = null; S.id = null; S.dying = 0; S.intro = false; S.drones.length = 0; S.atk = null; clearOrbs(); orbMesh.visible = false; clearBlades();
    if (bar) bar.classList.remove('on', 'brk'); if (card) card.classList.remove('on'); }

  function spawn(id, o = {}) { reset(); const def = DEFS[id]; if (!def) return null; const P = ctx.player(); if (!P || !P.alive) return null;
    S.id = id; S.def = def; S.test = !!o.test; S.yaw = undefined; S.phase = 0; S.brk = 0; S.seq = 0; S.gap = 3.2; S.droneT = TUNE.drones.every; S.t = 0; S.ramCd = 0; S.chargeT = 0;
    const cyc = o.cycle | 0, hpK = 1 + TUNE.hpPerCycle * cyc; S.rate = Math.max(0.7, 1 - TUNE.ratePerCycle * cyc);
    const built = id === 'bastion' ? buildBastion(def, hpK) : id === 'halo' ? buildHalo(def, hpK) : buildSerpent(def, hpK); S.built = built;
    const ud = built.root.userData; ud.weak = built.weak; ud.flame = new THREE.Object3D(); ud.spin = built.spin; ud.glows = []; ud.chase = [];
    const home = ctx.homeFor(id, def); S.home.copy(home);
    const yaw = Math.atan2(-(P.pos.x - home.x), -(P.pos.z - home.z));
    S.pendingMesh = built.root;
    const p = ctx.bot(home.clone(), id === 'serpent' ? 0 : yaw, { type: 'gate', variant: 'boss', name: def.name, spd: 0, noScale: true, radius: def.radius, dmg: def.dmg * (1 + 0.15 * cyc), fireRate: 6 });
    S.pendingMesh = null; p.bossId = id; p.armor = built.armor; p.vel.set(0, 0, 0);
    for (const w of built.weak) setLocked(w, w.phase !== 0);
    p.hp = p.maxHp = built.weak.reduce((s, w) => s + w.max, 0); S.p = p;
    if (id === 'serpent') initSerpent(p, P);
    orbMesh.visible = true; barSetup(); bar.classList.add('on');
    // cinematic intro (shared CINE camera sweep, skippable on tap) + name card
    if (o.intro !== false) { S.intro = true; showCard(true); ctx.intro(p, def, () => { S.intro = false; showCard(false); ctx.showMsg(def.hints[0], 'PHASE 1 / ' + def.hints.length, 2.6, true); }); }
    else { ctx.showMsg(def.name, def.hints[0], 2.6, true); }
    ctx.Aud.bossAlarm && ctx.Aud.bossAlarm();
    return p; }
  function takeMesh() { const m = S.pendingMesh; return m || new THREE.Group(); }

  // ---------------- serpent path
  function laneX(z) { const x = ctx.canyonX ? ctx.canyonX(z) : null; return x != null ? x : S.home.x + Math.sin(z / 300) * 120; }
  function laneY(x, z, t) { return Math.max(ctx.H(x, z) + 34, Math.min(ctx.ceil() - 40, S.home.y + Math.sin(t * 0.7 + z / 260) * 22)); }
  function initSerpent(p, P) { const n = S.built.cars.length, sp = S.def.spacing; S.dir = P.fwd(_a).z < 0 ? -1 : 1; S.zA = S.home.z - 1300; S.zB = S.home.z + 1300;
    S.head.set(laneX(S.home.z), S.home.y, S.home.z); S.hvel.set(0, 0, S.dir * 90); S.pts = [];
    for (let i = (n + 2) * sp / 2; i >= 0; i--) { const z = S.home.z - S.dir * i * 2; S.pts.push(new THREE.Vector3(laneX(z), S.home.y, z)); } }
  function stepSerpent(p, dt) { const P = ctx.player(), n = S.built.cars.length, sp = S.def.spacing; const spd = [92, 104, 118][S.phase] || 104;
    let tgt;
    if (S.chargeT > 0 && P && P.alive) { S.chargeT -= dt; tgt = _b.copy(P.pos); }
    else { let z = S.head.z + S.dir * 260; if (z < S.zA) { S.dir = 1; } else if (z > S.zB) { S.dir = -1; } z = clamp(z, S.zA, S.zB); const x = laneX(z); tgt = _b.set(x, laneY(x, z, S.t), z); }
    const want = _c.copy(tgt).sub(S.head); if (want.lengthSq() < 1) want.set(0, 0, S.dir); want.normalize().multiplyScalar(S.chargeT > 0 ? spd * 1.45 : spd);
    const k = 1 - Math.exp(-(S.chargeT > 0 ? 1.4 : 1.1) * dt); S.hvel.lerp(want, k); S.head.addScaledVector(S.hvel, dt);
    S.head.y = Math.max(S.head.y, ctx.H(S.head.x, S.head.z) + 26); S.head.y = Math.min(S.head.y, ctx.ceil() - 25);
    const last = S.pts[S.pts.length - 1]; if (last.distanceToSquared(S.head) >= 4) { S.pts.push(S.head.clone()); const need = (n + 2) * sp / 2 + 4; if (S.pts.length > need) S.pts.splice(0, S.pts.length - need); }
    // centroid → plane pos; place cars along the trail
    const cen = _d.set(0, 0, 0), wp = [];
    for (let i = 0; i < n; i++) { const idx = Math.max(0, S.pts.length - 1 - Math.round(i * sp / 2)); const q = i === 0 ? S.head : S.pts[idx]; wp.push(q); cen.add(q); }
    cen.multiplyScalar(1 / n); p.vel.copy(S.hvel); p.pos.copy(cen); p.q.identity();
    for (let i = 0; i < n; i++) { const car = S.built.cars[i], q = wp[i], nx = i === 0 ? _a.copy(q).add(S.hvel) : wp[i - 1];
      car.position.copy(q).sub(cen); _s.copy(nx).sub(q); if (_s.lengthSq() > 1e-4) { _s.normalize(); _q.setFromUnitVectors(_c.set(0, 0, -1), _s); car.quaternion.slerp(_q, 1 - Math.exp(-10 * dt)); }
      S.built.armor[i].c.copy(car.position); }
  }

  // ---------------- attacks
  const live = () => S.p && S.p.mesh.userData.weak.filter(w => w.hp > 0);
  function emitters() { const W = live(); const open = W.filter(w => !w.locked); return (open.length ? open : W); }
  function wpos(w, out) { return w.g.getWorldPosition(out); }
  function beginAttack(k) { const em = emitters(); S.atk = { k, t: 0, tele: (k === 'fan' || k === 'seek' || k === 'spiral' || k === 'drop') ? TUNE.tele : k === 'charge' ? 1.1 : 0, fired: 0, em, dur: { fan: 1.0, seek: 0.9, spiral: 2.6, drop: 2.2, blade: 0, drones: 0.2, charge: 3.6 }[k] || 1 };
    for (const w of em) w.chg = S.atk.tele + 0.2;
    if (S.atk.tele > 0) for (const w of em.slice(0, 4)) ctx.flash(wpos(w, _a).clone(), C_PINK, 26, S.atk.tele); }
  function runAttack(dt) { const A = S.atk, P = ctx.player(); if (!A || !P) return; A.t += dt; if (A.t < A.tele) return; const at = A.t - A.tele;
    const em = A.em.filter(w => w.hp > 0); if (!em.length && A.k !== 'drones' && A.k !== 'blade' && A.k !== 'charge') { S.atk = null; return; }
    if (A.k === 'fan') { const vol = S.phase >= 2 ? 3 : 2; const step = A.dur / vol; while (A.fired < vol && at >= A.fired * step) { A.fired++; for (const w of em.slice(0, 4)) fan(wpos(w, _a), P, S.phase); } }
    else if (A.k === 'seek') { if (!A.fired) { A.fired = 1; const n = Math.min(em.length, 1 + S.phase); for (let i = 0; i < n; i++) { const w = em[i % em.length]; const o = wpos(w, V()); ctx.launchEMissile(S.p, o, _b.copy(P.pos).sub(o).normalize().add(_c.set(0, 0.4, 0)), { dmg: TUNE.seeker.dmg, turn: TUNE.seeker.turn }); } } }
    else if (A.k === 'spiral') { const rate = low() ? 9 : 13; const want = Math.floor(at * rate); while (A.fired < want) { A.fired++; const o = wpos(em[A.fired % em.length], _a); const base = _c.copy(P.pos).sub(o).normalize(); const side = _d.crossVectors(base, UP).normalize(); const ang = A.fired * 0.62; const dir = _s.copy(base).multiplyScalar(0.55).addScaledVector(side, Math.cos(ang)).addScaledVector(UP, Math.sin(ang) * 0.6); fireOrb(o, dir, TUNE.orb.speed * 0.9); } }
    else if (A.k === 'drop') { const want = Math.floor(at * 5); while (A.fired < want) { A.fired++; const w = em[A.fired % em.length]; const o = wpos(w, _a); for (const s of [-1, 1]) { const d = _c.copy(P.pos).sub(o).normalize().multiplyScalar(0.5).add(_d.set(s, -0.15, 0)); fireOrb(o, d, TUNE.orb.speed * 0.7); } } }
    else if (A.k === 'blade') { if (!A.fired) { A.fired = 1; blade(P); } }
    else if (A.k === 'drones') { if (!A.fired) { A.fired = 1; drones(2); } }
    else if (A.k === 'charge') { if (!A.fired) { A.fired = 1; S.chargeT = 3.2; ctx.showMsg('⚠ CHARGE ⚠', 'IT IS COMING FOR YOU · BREAK HARD', 1.6, true); ctx.addTrauma(0.3); } if (S.id === 'serpent' && Math.floor(at * 3) > A.fired) { A.fired++; const o = wpos(em[0] || S.p.mesh.userData.weak[0], _a); fan(o, P, 1, 5); } }
    if (at >= A.dur) S.atk = null; }
  function fan(o, P, ph, nOver) { const n = nOver || (low() ? 5 : 7) + ph * 2; const base = _c.copy(P.pos).addScaledVector(P.vel, o.distanceTo(P.pos) / TUNE.orb.speed * 0.5).sub(o).normalize(); const side = _d.crossVectors(base, UP); if (side.lengthSq() < 1e-4) side.set(1, 0, 0); side.normalize();
    const spread = 0.5 + 0.08 * ph; for (let i = 0; i < n; i++) { const a = (i / (n - 1) - 0.5) * spread; const dir = _s.copy(base).applyAxisAngle(UP, a); dir.y += (Math.random() - 0.5) * 0.04; fireOrb(o, dir, TUNE.orb.speed * (1 + 0.08 * ph)); }
    ctx.flash(o.clone(), C_PINK, 22, 0.18); const a2 = ctx.audioPos(o); ctx.Aud.shot(true, Math.max(0.5, a2.vol), a2.pan); }
  function blade(P) { const p = S.p; const L = S.id === 'halo' ? 760 : S.id === 'bastion' ? 820 : 520, h = S.id === 'serpent' ? 16 : 34;
    const toP = _a.copy(P.pos).sub(p.pos); toP.y = 0; if (toP.lengthSq() < 1) toP.set(0, 0, 1); toP.normalize(); const pa = Math.atan2(toP.x, toP.z);
    const dirS = Math.random() < 0.5 ? -1 : 1; const sweep = S.phase >= 2 ? 2.2 : 1.7;
    if (S.id === 'serpent') { // wiper across the canyon, pivoting on the head
      const fwd = _b.copy(S.hvel); fwd.y = 0; if (fwd.lengthSq() < 1) fwd.set(0, 0, -1); fwd.normalize(); const loc = _c.copy(S.head).sub(p.pos);
      startBlade(loc, fwd, _d.set(-fwd.z, 0, fwd.x).applyAxisAngle(fwd, -0.3 * dirS), 0, dirS * 2.6, 2.1, L, h); }
    else { const loc = S.id === 'bastion' ? _c.set(0, -24, 0) : _c.set(0, 0, 0); const a0 = pa - dirS * 1.0, a1 = pa + dirS * 1.0;
      startBlade(loc, UP, _d.set(Math.sin(a0), 0, Math.cos(a0)), 0, a1 - a0, sweep, L, h);
      if (S.phase >= 2 && S.id === 'halo') startBlade(loc, UP, _d.set(Math.sin(a0 + Math.PI), 0, Math.cos(a0 + Math.PI)), 0, a1 - a0, sweep, L, h); }
    const now = performance.now(); if (!S.bladeMsgT || now - S.bladeMsgT > 9000) { S.bladeMsgT = now; ctx.showMsg('LASER SWEEP', 'CLIMB · DIVE · OR ROLL THROUGH IT', 1.5, true); } }
  function drones(n) { const P = ctx.player(); S.drones = S.drones.filter(d => d.alive); const cap = low() ? TUNE.drones.maxLow : TUNE.drones.max; const k = Math.min(n, cap - S.drones.length); if (k <= 0) return;
    for (let i = 0; i < k; i++) { const from = wpos(emitters()[i % emitters().length] || S.p.mesh.userData.weak[0], V()); const d = ctx.spawnDrone(from, i % 3 === 2 ? 'kamikaze' : 'interceptor', i); if (d) { S.drones.push(d); ctx.flash(from, C_OR, 40, 0.3); ctx.sparks(from, C_OR, 14, 30); } }
    ctx.showMsg('DRONES LAUNCHED', k + '× ESCORT', 1.2, true); }

  // ---------------- per-frame (boss plane step: called by Plane.step for variant 'boss')
  function step(p, dt) { if (p !== S.p) { p.syncMesh(dt); return; } const P = ctx.player(); S.t += dt;
    const W = p.mesh.userData.weak;
    // movement
    if (S.id === 'serpent') { if (!(p.stunT > 0)) stepSerpent(p, dt); }
    else { const tgtY = S.home.y + (S.id === 'bastion' ? Math.sin(S.t * 0.4) * 10 - S.phase * 12 : Math.sin(S.t * 0.6) * 14);
      const side = Math.sin(S.t * 0.22) * (S.id === 'bastion' ? 120 : 70); const f = _a.set(Math.cos(S.t * 0.13), 0, Math.sin(S.t * 0.13)).multiplyScalar(side);
      const want = _b.set(S.home.x + f.x, tgtY, S.home.z + f.z); want.y = Math.max(want.y, ctx.H(want.x, want.z) + 60);
      const v = _c.copy(want).sub(p.pos).multiplyScalar(0.6); if (v.length() > 40) v.setLength(40); p.vel.lerp(v, 1 - Math.exp(-1.2 * dt)); p.pos.addScaledVector(p.vel, dt);
      if (S.id === 'bastion') { S.yaw = (S.yaw ?? 0) + dt * (0.1 + 0.03 * S.phase); _q.setFromEuler(new THREE.Euler(Math.sin(S.t * 0.37) * 0.05, S.yaw, Math.sin(S.t * 0.5) * 0.05, 'YXZ')); p.q.copy(_q); } // slow carousel turn: every side comes round
      if (P && S.id === 'halo') { const toP = _a.copy(P.pos).sub(p.pos).normalize(); _q.setFromUnitVectors(_b.set(0, 0, 1), toP); _q.multiply(new THREE.Quaternion().setFromAxisAngle(_c.set(1, 0, 0), 0.35 * Math.sin(S.t * 0.3))); p.q.slerp(_q, 1 - Math.exp(-0.5 * dt));
        const sp = [1, 1.5, 2.1][S.phase] || 1; S.built.oSpin.s = 0.2 * sp; S.built.iSpin.s = -0.32 * sp; } }
    for (const w of W) if (w.chg > 0) w.chg -= dt;
    // dying: explosion chain, no attacks
    if (S.dying > 0) { S.dying -= dt; S.boomT -= dt; p.vel.multiplyScalar(0.97); p.pos.y -= 6 * dt;
      if (S.boomT <= 0) { S.boomT = 0.16; const src = p.armor[(Math.random() * p.armor.length) | 0]; const at = _b.copy(src.c).applyQuaternion(p.q).add(p.pos).add(_c.randomDirection().multiplyScalar(src.r * 0.7)).clone();
        ctx.flash(at, C_OR, 60 + Math.random() * 50, 0.45); ctx.ring(at, C_OR); ctx.sparks(at, C_HOT, 22, 45); ctx.CINE.boom(at, C_OR, 1.1, Math.random() < 0.3); ctx.addTrauma(0.22); const a2 = ctx.audioPos(at); ctx.Aud.explode(Math.max(0.5, a2.vol), a2.pan, Math.random() < 0.25); }
      if (S.dying <= 0) { const own = S.owner; S.dying = 0; if (p.alive) p.kill(own, false); }
      if (p.alive) { p.syncMesh(dt); p.mesh.position.add(_a.set((Math.random() - 0.5) * 3, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 3)); } return; }
    // EMP stun (existing weapon): attacks pause, boss sags and sparks — a reward for landing the EMP
    if (p.stunT > 0) { p.stunT -= dt; S.atk = null; S.chargeT = 0; p.locking = false; if (S.id !== 'serpent') p.pos.y -= 3 * dt; else stepSerpent(p, dt * 0.4); if (Math.random() < 0.4) ctx.sparks(_b.copy(p.pos).add(_c.randomDirection().multiplyScalar(40)), new THREE.Color(0.72, 0.5, 1), 4, 20); p.syncMesh(dt); return; }
    // phase break / phase advance
    if (S.brk > 0) { S.brk -= dt; if (S.brk <= 0) { for (const w of W) if (w.phase === S.phase && w.hp > 0) setLocked(w, false); S.seq = 0; S.gap = 1.2; ctx.showMsg('PHASE ' + (S.phase + 1) + ' / ' + S.def.hints.length, S.def.hints[S.phase], 2.4, true); } }
    else { const cur = W.filter(w => w.phase === S.phase); if (cur.length && cur.every(w => w.hp <= 0) && S.phase < S.def.hints.length - 1) { S.phase++; S.brk = TUNE.phaseBreak; S.atk = null; S.chargeT = 0; clearBlades();
        ctx.CINE.hitFlash(0.8); ctx.addTrauma(0.5); ctx.flash(p.pos.clone(), C_OR, 160, 0.6); ctx.ring(p.pos.clone(), C_OR); ctx.Aud.bossAlarm && ctx.Aud.bossAlarm(); ctx.showMsg('⚠ ' + S.def.name + ' ENRAGED', 'PHASE ' + (S.phase + 1) + ' INCOMING', 1.6, true); } }
    // attack sequencer (one readable pattern at a time) + drone timer
    if (S.brk <= 0 && !S.intro && P && P.alive) {
      if (S.atk) runAttack(dt); else { S.gap -= dt; if (S.gap <= 0) { const seq = S.def.attacks[S.phase]; beginAttack(seq[S.seq % seq.length]); S.seq++; S.gap = (S.phase === 0 ? 2.6 : S.phase === 1 ? 2.1 : 1.6) * S.rate; } }
      if (S.phase >= 1 && S.id !== 'serpent') { S.droneT -= dt; if (S.droneT <= 0) { S.droneT = TUNE.drones.every * S.rate; drones(S.phase >= 2 ? 2 : 1); } } }
    // ram: flying into the hull hurts and pushes you off
    S.ramCd -= dt; if (P && P.alive && S.ramCd <= 0) for (const a of p.armor) { const c = _a.copy(a.c).applyQuaternion(p.q).add(p.pos); const d = c.distanceTo(P.pos); if (d < a.r + 5) { S.ramCd = TUNE.ram.cd; ctx.hurtPlayer(TUNE.ram.dmg, P.pos.clone()); P.pos.addScaledVector(_b.copy(P.pos).sub(c).normalize(), a.r + 6 - d); P.spd *= 0.8; ctx.showMsg('HULL IMPACT', 'KEEP YOUR DISTANCE', 0.8, true); break; } }
    p.locking = !!(S.atk && S.atk.t < S.atk.tele);
    p.syncMesh(dt); }

  // ---------------- projectiles / blades / bar (called from game.step every sim tick)
  function update(dt) { const P = ctx.player();
    let any = false; for (let i = 0; i < OMAX; i++) { const o = orbs[i]; if (!o.on) continue; any = true; o.life -= dt; _a.copy(o.pos); o.pos.addScaledVector(o.vel, dt);
      let dead = o.life <= 0 || o.pos.y < ctx.H(o.pos.x, o.pos.z);
      if (!dead && P && P.alive) { const seg = _b.copy(o.pos).sub(_a), L2 = seg.lengthSq() || 1e-6; const t = clamp(_c.copy(P.pos).sub(_a).dot(seg) / L2, 0, 1); if (_d.copy(_a).addScaledVector(seg, t).distanceToSquared(P.pos) < TUNE.orb.hitR * TUNE.orb.hitR) { dead = true; if (P.evadeT > 0) ctx.evade(); else ctx.hurtPlayer(TUNE.orb.dmg * (S.p ? S.p.dmg / 6 : 1), o.pos.clone()); } }
      if (dead) { o.on = false; orbMesh.setMatrixAt(i, zero); continue; }
      const s = TUNE.orb.size * (o.life < 0.4 ? o.life / 0.4 : 1); _m.compose(o.pos, _q.identity(), _s.set(s, s, s)); orbMesh.setMatrixAt(i, _m); }
    if (any || orbMesh.visible) orbMesh.instanceMatrix.needsUpdate = true;
    for (const b of blades) { if (!b.on) continue; b.t += dt; const p = S.p; if (!p || !p.alive || S.dying > 0) { b.on = false; b.m.visible = false; continue; }
      const warn = b.t < b.warn, k = warn ? 0 : clamp((b.t - b.warn) / b.dur, 0, 1); const ang = b.a0 + (b.a1 - b.a0) * k;
      b.O.copy(b.local).applyQuaternion(S.id === 'serpent' ? _q.identity() : p.q).add(p.pos); if (S.id === 'serpent') b.O.copy(S.head);
      b.r.copy(b.base).applyAxisAngle(b.axis, ang); b.n.crossVectors(b.axis, b.r).normalize();
      _m.makeBasis(_a.copy(b.r).multiplyScalar(b.L), _b.copy(b.axis).multiplyScalar(b.h * 2), b.n); _m.setPosition(b.O); b.m.matrix.copy(_m); b.m.matrixWorldNeedsUpdate = true;
      b.m.material.opacity = warn ? 0.06 + 0.1 * (0.5 + 0.5 * Math.sin(b.t * 30)) : 0.55 + 0.2 * Math.sin(b.t * 40);
      b.m.material.color.copy(warn ? C_PINK : C_HOT).multiplyScalar(warn ? 1.6 : 3);
      if (!warn && P && P.alive) { b.hitCd -= dt; const rel = _c.copy(P.pos).sub(b.O); const d = rel.dot(b.n), s = rel.dot(b.r), a = rel.dot(b.axis);
        const crossed = b.prevD !== null && Math.sign(d) !== Math.sign(b.prevD); if ((crossed || Math.abs(d) < 3.5) && s > 0 && s < b.L && Math.abs(a) < b.h && b.hitCd <= 0) { b.hitCd = TUNE.blade.cd; if (P.evadeT > 0) ctx.evade(); else { ctx.hurtPlayer(TUNE.blade.dmg, P.pos.clone()); ctx.showMsg('LASER SWEEP', '-' + TUNE.blade.dmg + ' INTEGRITY', 0.8, true); } } b.prevD = d; }
      if (b.t >= b.warn + b.dur + 0.15) { b.on = false; b.m.visible = false; } }
    if (S.p) { if (!S.p.alive && S.dying <= 0) { if (bar) bar.classList.remove('on'); } else barUpdate(false); } }

  function dying(p, owner) { if (p !== S.p || S.dying > 0) return; S.dying = TUNE.dying; S.owner = owner; S.boomT = 0; S.atk = null; S.chargeT = 0; clearBlades(); for (const o of orbs) o.life = Math.min(o.life, 0.35);
    ctx.CINE.punchKill('boss'); ctx.juice('kill', { at: p.pos.clone(), color: C_OR, fromPlayer: true, big: true, trauma: 0.8 }); ctx.showMsg(S.def.name + ' CRITICAL', 'CORE BREACH', 1.8, true); barUpdate(true); }
  function defeated(p) { const t = S.t; for (const d of S.drones) if (d.alive) { d.hp = 0; d.kill(null, false); } S.drones.length = 0; if (bar) bar.classList.remove('on'); clearOrbs(); clearBlades(); const r = { id: S.id, name: S.def.name, time: t }; S.last = r; return r; }

  // test/debug helpers (headless test drives real weak-point damage through game.js hitGateWeak)
  function info() { const p = S.p; if (!p) return null; const W = p.mesh.userData.weak; return { id: S.id, name: S.def.name, alive: p.alive, phase: S.phase, phases: S.def.hints.length, brk: +S.brk.toFixed(2), dying: +S.dying.toFixed(2), intro: S.intro, t: +S.t.toFixed(2), hp: Math.round(W.reduce((s, w) => s + Math.max(0, w.hp), 0)), max: p.maxHp,
    weak: W.map(w => ({ kind: w.kind, phase: w.phase, hp: Math.round(w.hp), locked: w.locked })), orbs: orbs.filter(o => o.on).length, blades: blades.filter(b => b.on).length, drones: S.drones.filter(d => d.alive).length, atk: S.atk && S.atk.k, pos: [Math.round(p.pos.x), Math.round(p.pos.y), Math.round(p.pos.z)] }; }

  return { DEFS, TUNE, spawn, reset, step, update, dying, defeated, takeMesh, info, plane: () => S.p, active: () => !!(S.p && S.p.alive), state: S, orbs, blades, fireOrb, startAttack: k => beginAttack(k), clearOrbs };
}
