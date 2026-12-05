// SKYGRID v17–v19 — Level 1 cinematic / anime pass + reusable lift intro.
// Lighting aids, skippable cutscenes, stylized FX, background fleet and a mid-mission event.
// Heavier work is gated to MED/HIGH. Original designs; no trademarked names or copied assets.
import * as THREE from 'three';
import { installLift, LIFT_BEATS, PILOT_GLB, setPilotUrl } from './lift.js?v=41';

const V3 = () => new THREE.Vector3();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

function tex(draw, size = 128) {
  const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c); t.needsUpdate = true; return t;
}
const starTex = tex((x, s) => {
  const c = s * 0.5; x.clearRect(0, 0, s, s);
  const g = x.createRadialGradient(c, c, 0, c, c, c);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.12, 'rgba(255,240,200,.95)');
  g.addColorStop(0.28, 'rgba(255,160,80,.55)'); g.addColorStop(0.55, 'rgba(255,80,20,.12)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, s, s);
  x.globalCompositeOperation = 'lighter'; x.strokeStyle = 'rgba(255,255,255,.85)'; x.lineWidth = 3; x.beginPath();
  x.moveTo(c, 6); x.lineTo(c, s - 6); x.moveTo(6, c); x.lineTo(s - 6, c); x.stroke();
  x.strokeStyle = 'rgba(255,220,160,.45)'; x.lineWidth = 1.5; x.beginPath();
  x.moveTo(18, 18); x.lineTo(s - 18, s - 18); x.moveTo(s - 18, 18); x.lineTo(18, s - 18); x.stroke();
}, 128);
const ringTex = tex((x, s) => {
  const c = s * 0.5; x.clearRect(0, 0, s, s);
  x.strokeStyle = 'rgba(255,255,255,.0)';
  const g = x.createRadialGradient(c, c, c * 0.55, c, c, c);
  g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.72, 'rgba(255,255,255,0)');
  g.addColorStop(0.86, 'rgba(255,255,255,.95)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, s, s);
}, 128);
const blazeTex = tex((x, s) => {
  const c = s * 0.5; const g = x.createRadialGradient(c, c, 0, c, c, c);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.2, 'rgba(180,255,255,.8)');
  g.addColorStop(0.45, 'rgba(80,200,255,.35)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, s, s);
}, 64);

function spr(map, color, k = 2.4) {
  return new THREE.Sprite(new THREE.SpriteMaterial({
    map, color: new THREE.Color(color).multiplyScalar(k), blending: THREE.AdditiveBlending,
    depthWrite: false, transparent: true, toneMapped: false, fog: false
  }));
}

function boxEdges(w, h, d, color, k = 2.2) {
  const g = new THREE.BoxGeometry(w, h, d);
  const e = new THREE.LineSegments(new THREE.EdgesGeometry(g, 25), new THREE.LineBasicMaterial({
    color: new THREE.Color(color).multiplyScalar(k), toneMapped: false, fog: false, transparent: true, opacity: 0.9
  }));
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x00040a, fog: false }));
  const grp = new THREE.Group(); grp.add(m, e); return grp;
}

function makeCapital(kind, accent, scale) {
  const g = new THREE.Group(); const c = accent;
  const hull = boxEdges(18, 5.2, 90, c, 1.8); g.add(hull);
  const prow = boxEdges(10, 3.2, 22, c, 2.1); prow.position.z = -52; prow.rotation.x = 0.05; g.add(prow);
  const tower = boxEdges(4.5, 10, 10, c, 2.4); tower.position.set(0, 7.2, 8); g.add(tower);
  for (const s of [-1, 1]) { const fin = boxEdges(22, 0.7, 16, c, 1.6); fin.position.set(s * 16, 0, 6); g.add(fin); }
  const engC = kind === 'amber' ? 0xff6a14 : 0x5ff4ff;
  for (const s of [-1, 0, 1]) { const e = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.2, 3), new THREE.MeshBasicMaterial({
    color: new THREE.Color(engC).multiplyScalar(3.2), toneMapped: false, fog: false })); e.position.set(s * 4.2, 0, 46); g.add(e); }
  g.scale.setScalar(scale); g.userData.kind = kind; g.userData.accent = c; g.frustumCulled = false;
  return g;
}

function makeTrail(color, max = 28) {
  const pos = new Float32Array(max * 6);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.LineBasicMaterial({
    color: new THREE.Color(color).multiplyScalar(3.4), transparent: true, opacity: 0.85,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false
  });
  const line = new THREE.LineSegments(geo, mat); line.frustumCulled = false; line.visible = false;
  return { line, pos, max, n: 0, pts: [], color };
}

export const CINE = {
  kind: null, t: 0, dur: 0, slow: 1, slowT: 0, slowTarget: 1,
  impact: 0, punch: 0, fovKick: 0, bankS: 0,
  group: null, ships: [], crash: null, event: 'idle', eventT: 0,
  booms: [], trails: [], eTrails: [],
  warm: null, shafts: [], moonFlare: new THREE.Vector3(),
  boss: null, from: new THREE.Vector3(), look: new THREE.Vector3(),
  _q: new THREE.Quaternion(), _v: new THREE.Vector3(), _w: new THREE.Vector3(),
  qKey: 'low', mounted: false, armT: 0, onBossEnd: null,

  timeScale() { return this.slow; },
  inCine() { return this.kind === 'boss' && this.t > 0; },
  frozen() { return this.inCine(); },

  init(scene) {
    if (this.warm) return;
    this.warm = new THREE.DirectionalLight(0xff7a2a, 0); this.warm.position.set(280, 160, -520); scene.add(this.warm);
    const N = 14;
    for (let i = 0; i < N; i++) {
      const b = { star: spr(starTex, 0xffc070, 2.6), ring: spr(ringTex, 0xff9a40, 2.2), blaze: spr(blazeTex, 0x9ff4ff, 2.2), life: 0 };
      b.star.visible = b.ring.visible = b.blaze.visible = false;
      scene.add(b.star, b.ring, b.blaze); this.booms.push(b);
    }
    for (let i = 0; i < 16; i++) { const tr = makeTrail(i < 8 ? 0xffc060 : 0xff5a20, 26); scene.add(tr.line); (i < 8 ? this.trails : this.eTrails).push(tr); }
  },

  mount(group, qKey, colors) {
    this.clearMount(); this.qKey = qKey; this.group = new THREE.Group(); group.add(this.group); this.mounted = true;
    const low = qKey === 'low'; const n = low ? 2 : qKey === 'med' ? 4 : 5;
    const accents = [colors.line || 0x5ff4ff, 0x8fd8ff, 0xff7a1f, 0x5ff4ff, 0xff9a40];
    for (let i = 0; i < n; i++) {
      const amber = i === 2 || i === 4; const sh = makeCapital(amber ? 'amber' : 'teal', accents[i], 7 + (i % 3) * 2.4);
      const a = 0.35 + i * 1.15, r = 3000 + (i % 3) * 420;
      sh.position.set(Math.sin(a) * r * 0.85, 520 + (i % 3) * 140, -1700 + Math.cos(a) * r * 1.05);
      sh.lookAt(0, 400, -1700); sh.userData.a0 = a; sh.userData.r = r; sh.userData.y = sh.position.y;
      sh.userData.spin = 0.012 + i * 0.003; this.group.add(sh); this.ships.push(sh);
    }
    // reserved crash ship (idle, far off the right flank)
    const cr = makeCapital('amber', 0xff6a14, 11); cr.position.set(1600, 720, -3400); cr.lookAt(200, 200, -2000);
    this.group.add(cr); this.crash = cr; this.event = 'idle'; this.eventT = 0;
    if (!low) {
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide, toneMapped: false,
        uniforms: { uC: { value: new THREE.Color(0x8fd8ff) }, uA: { value: 0.09 } },
        vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
        fragmentShader: `varying vec2 vUv; uniform vec3 uC; uniform float uA;
          void main(){ float a=smoothstep(0.0,0.15,vUv.y)*smoothstep(1.0,0.55,vUv.y)*pow(1.0-abs(vUv.x-0.5)*2.0,2.4)*uA;
          gl_FragColor=vec4(uC*a,1.0); }`
      });
      for (let i = 0; i < (qKey === 'high' ? 3 : 2); i++) {
        const p = new THREE.Mesh(new THREE.PlaneGeometry(280, 2200), mat); p.position.set(-400 + i * 520, 900, -2200 - i * 400);
        p.rotation.z = 0.15 - i * 0.08; p.renderOrder = 3; this.group.add(p); this.shafts.push(p);
      }
    }
  },

  clearMount() {
    this.ships = []; this.crash = null; this.shafts = []; this.event = 'idle';
    if (this.group && this.group.parent) this.group.parent.remove(this.group);
    this.group = null; this.mounted = false; this.kind = null; this.t = 0; this.boss = null;
  },

  reset() {
    this.kind = null; this.t = 0; this.boss = null; this.onBossEnd = null;
    this.slow = 1; this.slowT = 0; this.impact = 0; this.punch = 0; this.fovKick = 0; this.bankS = 0;
    this.event = 'idle'; this.eventT = 0;
    for (const b of this.booms) { b.life = 0; b.star.visible = b.ring.visible = b.blaze.visible = false; }
    for (const tr of this.trails.concat(this.eTrails)) { tr.n = 0; tr.pts.length = 0; tr.line.visible = false; }
  },

  setQuality(qKey) { this.qKey = qKey; },

  beginBoss(boss, onEnd) {
    if (!boss || !boss.alive) return;
    this.kind = 'boss'; this.dur = 3.2; this.t = 3.2; this.boss = boss; this.onBossEnd = onEnd || null;
    this.from.set(0, 0, 0);
  },

  skip() {
    const was = this.inCine(); this.t = 0; this.kind = null;
    if (was && this.onBossEnd) { const fn = this.onBossEnd; this.onBossEnd = null; fn(); }
    this.boss = null;
  },

  armEvent() { if (this.event === 'idle' && this.crash) { this.event = 'armed'; this.eventT = 0.6; } },

  hitFlash(k = 0.55) { this.impact = Math.max(this.impact, k); },

  punchKill(kind) {
    const boss = kind === 'boss';
    this.slowTarget = boss ? 0.28 : 0.4; this.slowT = boss ? 1.05 : 0.42; this.slow = this.slowTarget;
    this.punch = Math.max(this.punch, boss ? 1 : 0.7);
    this.hitFlash(boss ? 0.9 : 0.6);
  },

  boom(pos, color, scale = 1, big = false) {
    const b = this.booms.find(x => x.life <= 0) || this.booms[0];
    b.life = b.max = big ? 0.7 : 0.42; b.scale = (big ? 70 : 36) * scale;
    const col = color.clone ? color : new THREE.Color(color);
    b.star.material.color.copy(col).multiplyScalar(2.8);
    b.ring.material.color.copy(col).multiplyScalar(2.4);
    b.blaze.material.color.copy(col).lerp(new THREE.Color(1, 1, 1), 0.35).multiplyScalar(2.6);
    for (const s of [b.star, b.ring, b.blaze]) { s.position.copy(pos); s.visible = true; s.material.opacity = 1; }
    b.star.scale.setScalar(b.scale * 0.25); b.ring.scale.setScalar(b.scale * 0.2); b.blaze.scale.setScalar(b.scale * 0.35);
  },

  missileTrail(i, pos, on, enemy) {
    const list = enemy ? this.eTrails : this.trails; const tr = list[i % list.length]; if (!tr) return;
    if (!on) { tr.n = 0; tr.pts.length = 0; tr.line.visible = false; return; }
    const last = tr.pts[tr.pts.length - 1];
    if (!last || last.distanceToSquared(pos) > 1.2) {
      tr.pts.push(pos.clone()); if (tr.pts.length > tr.max) tr.pts.shift();
    } else last.copy(pos);
    const n = tr.pts.length; if (n < 2) { tr.line.visible = false; return; }
    let k = 0; const p = tr.pos;
    for (let j = 1; j < n; j++) { const a = tr.pts[j - 1], b = tr.pts[j]; p[k++] = a.x; p[k++] = a.y; p[k++] = a.z; p[k++] = b.x; p[k++] = b.y; p[k++] = b.z; }
    for (; k < p.length; k++) p[k] = p[k - 3] ?? 0;
    tr.line.geometry.attributes.position.needsUpdate = true; tr.line.geometry.setDrawRange(0, (n - 1) * 2); tr.line.visible = true;
    tr.line.material.opacity = 0.55 + 0.35 * Math.min(1, n / 8);
  },

  update(dt, ctx) {
    if (this.slowT > 0) { this.slowT -= dt; if (this.slowT <= 0) this.slowTarget = 1; }
    this.slow += (this.slowTarget - this.slow) * (1 - Math.exp(-7 * dt));
    this.impact = Math.max(0, this.impact - dt * 14); // ~2 frames at 1.0, then gone
    this.punch = Math.max(0, this.punch - dt * 2.8);
    if (this.kind === 'boss') {
      this.t = Math.max(0, this.t - dt);
      if (this.t <= 0) { const fn = this.onBossEnd; this.onBossEnd = null; this.kind = null; this.boss = null; if (fn) fn(); }
    }
    for (const b of this.booms) {
      if (b.life <= 0) continue; b.life -= dt; const k = 1 - b.life / b.max, fade = clamp(b.life / b.max, 0, 1);
      b.star.scale.setScalar(b.scale * (0.35 + k * 0.9)); b.star.material.opacity = fade;
      b.blaze.scale.setScalar(b.scale * (0.4 + k * 0.5)); b.blaze.material.opacity = fade * 0.85;
      b.ring.scale.setScalar(b.scale * (0.25 + k * 1.8)); b.ring.material.opacity = fade * (1 - k * 0.4);
      if (b.life <= 0) b.star.visible = b.ring.visible = b.blaze.visible = false;
    }
    if (!this.mounted) return;
    const t = ctx.time || 0;
    for (const s of this.ships) {
      const a = s.userData.a0 + t * s.userData.spin * 0.15;
      s.position.set(Math.sin(a) * s.userData.r * 0.85, s.userData.y + Math.sin(t * 0.25 + a) * 18, -1700 + Math.cos(a) * s.userData.r * 1.05);
      s.lookAt(0, 350, -1700);
    }
    for (const p of this.shafts) p.lookAt(ctx.camera.position.x, p.position.y, ctx.camera.position.z);
    this._updateEvent(dt, ctx);
  },

  _updateEvent(dt, ctx) {
    const sh = this.crash; if (!sh || this.event === 'idle' || this.event === 'done') return;
    if (this.event === 'armed') { this.eventT -= dt; if (this.eventT <= 0) { this.event = 'fall'; this.eventT = 0; sh.userData.sv = V3().set(-40, -8, 90); sh.userData.spinV = V3().set(0.35, 0.15, 0.8); } return; }
    if (this.event !== 'fall') return;
    this.eventT += dt;
    sh.position.addScaledVector(sh.userData.sv, dt);
    sh.userData.sv.y -= 42 * dt; sh.userData.sv.x -= 8 * dt;
    sh.rotation.x += sh.userData.spinV.x * dt; sh.rotation.z += sh.userData.spinV.z * dt;
    if (ctx.flash && this.eventT > 0.2 && Math.random() < (this.qKey === 'low' ? 0.2 : 0.45)) {
      const p = sh.position.clone().add(this._v.set((Math.random() - .5) * 40, 10, 20));
      ctx.flash(p, ctx.ORANGE, 40 + Math.random() * 40, 0.25);
    }
    if (ctx.spawnP && this.qKey !== 'low') {
      ctx.spawnP(sh.position, this._v.set((Math.random() - .5) * 8, 4, -12), ctx.ORANGE, 1.4, 0.8, -1);
    }
    const gy = ctx.H ? ctx.H(sh.position.x, sh.position.z) : 0;
    if (sh.position.y < gy + 20 || this.eventT > 6) {
      const at = sh.position.clone(); at.y = gy + 8;
      if (ctx.flash) { ctx.flash(at, ctx.ORANGE, 180, 0.7); ctx.flash(at, new THREE.Color(1, 1, 1), 70, 0.25); }
      if (ctx.ring) { ctx.ring(at, ctx.ORANGE); ctx.ring(at, ctx.CYAN); }
      if (ctx.sparks) ctx.sparks(at, ctx.ORANGE, this.qKey === 'low' ? 16 : 40, 50);
      this.boom(at, ctx.ORANGE || new THREE.Color(0xff6a14), 2.2, true);
      sh.visible = false; this.event = 'done';
    }
  },

  applyCamera(camera, ctx, dt) {
    const p = ctx.player; if (!p) return;
    // boost FOV kick (comfortable ease)
    const wantKick = (p.boosting && !ctx.cock) ? 1 : (p.boosting ? 0.45 : 0);
    this.fovKick += (wantKick - this.fovKick) * (1 - Math.exp(-5 * dt));
    camera.fov += this.fovKick * 6 + this.punch * 7;
    if (this.punch > 0) {
      const f = this._v.set(0, 0, -1).applyQuaternion(camera.quaternion);
      camera.position.addScaledVector(f, this.punch * 5);
    }
    // bank tilt — chase only
    const bank = (p.in && p.in.bank) || 0;
    const wantBank = ctx.cock ? 0 : bank * 0.14;
    this.bankS += (wantBank - this.bankS) * (1 - Math.exp(-6 * dt));
    if (Math.abs(this.bankS) > 0.001 && !this.inCine() && !(ctx.introT > 0)) camera.rotateZ(-this.bankS);

    if (this.kind !== 'boss' || this.t <= 0 || !this.boss) return;
    const B = this.boss; const k = 1 - this.t / this.dur; const e = smooth(k);
    const bp = B.pos; const up = this._w.set(0, 1, 0);
    // arc from the player's chase pos around to a 3/4 hero angle on the carrier, then ease back
    const yaw = Math.atan2(bp.x - (p.pos.x), bp.z - (p.pos.z));
    const ph = lerp(-0.6, 1.15, e), r = lerp(420, 220, Math.sin(e * Math.PI)), hh = lerp(90, 70, e);
    const dest = this._v.set(Math.sin(ph) * r, hh, Math.cos(ph) * r).applyAxisAngle(up, yaw).add(bp);
    const back = ctx.chasePos || camera.position;
    const blendOut = smooth((k - 0.78) / 0.22);
    camera.position.lerpVectors(dest, back, blendOut);
    const look = this.look.copy(bp).add(this._w.set(0, 8, 0));
    look.lerp(p.pos.clone().add(p.fwd().multiplyScalar(40)), blendOut);
    camera.up.set(0, 1, 0); camera.lookAt(look);
  },

  applyPost(u, qKey) {
    if (u.uFx) u.uFx.value = qKey === 'low' ? 0 : 1;
    if (u.uImpact) u.uImpact.value = this.impact;
  }
};

installLift(CINE);
export { LIFT_BEATS, PILOT_GLB, setPilotUrl };

