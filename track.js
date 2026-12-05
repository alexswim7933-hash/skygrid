// SKYGRID v23 — L1/L3 light-cycle terraces: ramps, raised decks and bounce pads.
// Original geometric design (stepped plazas + neon chevron ramps), not a film copy.
import * as THREE from 'three';

function hash(i) { return Math.abs(Math.sin(i * 127.1 + 311.7) * 43758.5453) % 1; }

function heightOf(p, x, z) {
  const dx = x - p.x, dz = z - p.z;
  const lx = dx * p.c + dz * p.s, lz = -dx * p.s + dz * p.c;
  if (p.kind === 'deck') {
    const ax = Math.abs(lx), az = Math.abs(lz);
    if (ax <= p.hw && az <= p.hd) return p.h;
    // 1.4 m bevel so the bike doesn't catch a sharp lip
    const bx = ax - p.hw, bz = az - p.hd;
    if (bx < 1.4 && bz < 1.4 && (ax <= p.hw + 1.4) && (az <= p.hd + 1.4)) return p.h * (1 - Math.max(bx, bz, 0) / 1.4);
    return 0;
  }
  if (p.kind === 'ramp') {
    if (Math.abs(lx) <= p.hw && lz >= -0.4 && lz <= p.len + 0.4) {
      const t = Math.max(0, Math.min(1, lz / p.len));
      const edge = Math.abs(lx) > p.hw - 0.3 ? 0.85 : 1;
      return p.h * t * edge;
    }
    return 0;
  }
  if (p.kind === 'bounce') {
    const r = Math.hypot(lx, lz);
    if (r < p.r) return 0.28 + 0.2 * (1 - r / p.r);
    if (r < p.r + 1.1) return 0.28 * (1 - (r - p.r) / 1.1);
    return 0;
  }
  return 0;
}

export function makeTrack() {
  const list = [];
  let group = null, parent = null, pulseMats = [];
  const slab = new THREE.MeshStandardMaterial({ color: 0x05090e, metalness: 0.88, roughness: 0.28, emissive: 0x031018 });
  const mkGlow = (hex, k) => { const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k), toneMapped: false, transparent: true, opacity: 0.95 }); m.toneMapped = false; return m; };

  function addDeck(x, z, yaw, w, d, h) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    list.push({ kind: 'deck', x, z, yaw, c, s, w, d, hw: w / 2, hd: d / 2, h });
  }
  function addRamp(x, z, yaw, w, len, h) {
    // (x,z) is the bottom/start of the ramp; it rises along +yaw (local +z)
    const c = Math.cos(yaw), s = Math.sin(yaw);
    list.push({ kind: 'ramp', x, z, yaw, c, s, w, hw: w / 2, len, h });
  }
  function addBounce(x, z, r) {
    list.push({ kind: 'bounce', x, z, yaw: 0, c: 1, s: 0, r: r || 7.5, h: 0.4 });
  }
  // helper: deck centered at (x,z) with a ramp on the 'from' side (yaw points toward the deck from the approach)
  function terrace(x, z, yaw, w, d, h, rampLen) {
    addDeck(x, z, yaw, w, d, h);
    // Bike yaw=0 travels toward -Z. Put the ramp on the +Z (approach) side of the deck and rise along -Z.
    const c = Math.cos(yaw), s = Math.sin(yaw), back = d / 2;
    addRamp(x + s * (back + rampLen), z + c * (back + rampLen), yaw + Math.PI, Math.min(w * 0.72, 22), rampLen, h);
  }

  function buildMeshes(line, acc, low) {
    const glowC = mkGlow(line, low ? 1.6 : 2.1), glowA = mkGlow(acc, low ? 1.4 : 1.8), glowO = mkGlow(0xff7a1f, low ? 1.5 : 1.9);
    pulseMats.length = 0;
    const g = new THREE.Group();
    const edgeH = 0.22, edgeT = 0.18;
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), E = new THREE.Euler();
    const box = (mat, x, y, z, sx, sy, sz, yaw) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
      m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.y = yaw; g.add(m);
    };
    for (const p of list) {
      if (p.kind === 'deck') {
        box(slab, p.x, p.h / 2, p.z, p.w, p.h, p.d, p.yaw);
        // neon rim on the top edges
        const hw = p.hw, hd = p.hd, y = p.h + edgeH * 0.5;
        for (const [lx, lz, sx, sz] of [[0, hd, p.w, edgeT], [0, -hd, p.w, edgeT], [hw, 0, edgeT, p.d], [-hw, 0, edgeT, p.d]]) {
          const wx = p.x + lx * p.c + lz * p.s, wz = p.z - lx * p.s + lz * p.c;
          box(glowC, wx, y, wz, sx, edgeH, sz, p.yaw);
        }
        // a few inset light seams on the top (skip on LOW)
        if (!low) {
          const gy = new THREE.PlaneGeometry(p.w * 0.92, p.d * 0.92);
          const gm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
            uniforms: { uC: { value: new THREE.Color(line).multiplyScalar(1.2) }, uH: { value: p.h } },
            vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
            fragmentShader: `varying vec2 vUv; uniform vec3 uC; void main(){
              float rim=smoothstep(0.07,0.0,min(min(vUv.x,1.0-vUv.x),min(vUv.y,1.0-vUv.y))); gl_FragColor=vec4(uC*(rim*0.42),1.0); }` });
          const mesh = new THREE.Mesh(gy, gm); mesh.rotation.x = -Math.PI / 2; mesh.rotation.z = p.yaw; mesh.position.set(p.x, p.h + 0.04, p.z); mesh.renderOrder = 2; g.add(mesh);
        }
      } else if (p.kind === 'ramp') {
        // a sloped slab: box rotated around X in local space
        const ang = Math.atan2(p.h, p.len), len = Math.hypot(p.len, p.h);
        const midL = p.len / 2, midH = p.h / 2;
        const wx = p.x + midL * p.s, wz = p.z + midL * p.c; // along yaw
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(p.w, 0.45, len), slab);
        mesh.position.set(wx, midH, wz);
        mesh.setRotationFromEuler(new THREE.Euler(-ang, p.yaw, 0, 'YXZ'));
        g.add(mesh);
        // side rails
        for (const sd of [-1, 1]) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, len), glowC);
          rail.position.set(wx + sd * (p.hw - 0.2) * p.c, midH + 0.2, wz - sd * (p.hw - 0.2) * p.s);
          rail.setRotationFromEuler(new THREE.Euler(-ang, p.yaw, 0, 'YXZ'));
          g.add(rail);
        }
        if (!low) {
          const n = Math.max(2, Math.min(6, Math.round(p.len / 8)));
          for (let i = 0; i < n; i++) {
            const t = (i + 0.6) / (n + 0.2), ly = p.h * t + 0.12, lz = p.len * t;
            const cx = p.x + lz * p.s, cz = p.z + lz * p.c;
            const ch = new THREE.Mesh(new THREE.ConeGeometry(0.9, 1.6, 3), glowA);
            ch.position.set(cx, ly, cz); ch.rotation.set(Math.PI / 2 - ang, p.yaw, 0, 'YXZ'); g.add(ch);
          }
        }
      } else if (p.kind === 'bounce') {
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(p.r, p.r, 0.28, low ? 8 : 12), slab);
        ring.position.set(p.x, 0.16, p.z); g.add(ring);
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(p.r * 0.82, p.r * 0.82, 0.12, low ? 8 : 12), glowO);
        pad.position.set(p.x, 0.34, p.z); pad.material = pad.material.clone(); pulseMats.push(pad.material); g.add(pad);
        const hoop = new THREE.Mesh(new THREE.TorusGeometry(p.r * 0.88, 0.12, 6, low ? 12 : 20), glowO);
        hoop.rotation.x = Math.PI / 2; hoop.position.set(p.x, 0.42, p.z); hoop.material = hoop.material.clone(); pulseMats.push(hoop.material); g.add(hoop);
      }
    }
    return g;
  }

  const api = {
    list,
    height(x, z) { let h = 0; for (const p of list) { const v = heightOf(p, x, z); if (v > h) h = v; } return h; },
    at(x, z) { let best = null, h = 0; for (const p of list) { const v = heightOf(p, x, z); if (v > h) { h = v; best = p; } } return best ? { pad: best, h } : null; },
    bounce(x, z) { const a = api.at(x, z); return a && a.pad.kind === 'bounce' ? a : null; },
    build(idx, QS, host, line, acc) {
      api.clear(); parent = host; if (idx !== 0 && idx !== 2) return;
      const low = QS === 'low' || (QS && QS.name === 'LOW');
      if (idx === 0) {
        terrace(-560, -860, 0, 78, 58, 7, 32);
        terrace(500, -1120, 0.12, 70, 52, 6.5, 28);
        if (!low) {
          // upper plaza sitting on the far side of the east terrace, reached by a second ramp from the low deck
          const yaw = 0.12, c = Math.cos(yaw), s = Math.sin(yaw);
          const ux = 500 - s * 58, uz = -1120 - c * 58;
          terrace(ux, uz, yaw, 40, 32, 13, 24);
        }
        addBounce(-120, -1480, 8);
        addBounce(260, -720, 7.5);
        if (!low) {
          terrace(-880, -1500, 0.7, 60, 44, 8, 30);
          addBounce(140, -1880, 8);
        }
      } else if (idx === 2) {
        terrace(220, -280, 0.4, 54, 40, 6, 24);
        if (!low) { terrace(-340, 180, -0.6, 48, 36, 7, 24); addBounce(40, 320, 7); }
        else addBounce(40, 320, 7);
      }
      group = buildMeshes(line, acc, low);
      group.name = 'track';
      host.add(group);
    },
    update(t) { for (const m of pulseMats) { const k = 0.72 + 0.28 * Math.sin(t * 5.5); m.opacity = k; if (m.color) m.color.setRGB(1.0 * k, 0.42 * k, 0.08); } },
    clear() {
      list.length = 0; pulseMats.length = 0;
      if (group && parent) { parent.remove(group); group.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
      group = null;
    }
  };
  return api;
}
