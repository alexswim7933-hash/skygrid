// SKYGRID weapon SFX. Licensed Aeon (Shapeforms) samples with original procedural fallback.
// Reuses Aud.inst's AudioContext + master so mute / iOS unlock match the rest of the mix.
import { loadAeon, aeonPlay, aeonHas } from './sfx-aeon.js';
let Aud = null, noiseBuf = null, bus = null, chargeV = null, humV = null;
const last = {};
const gate = (k, ms, c) => { const now = c.currentTime; if (last[k] && now - last[k] < ms / 1000) return false; last[k] = now; return true; };

export function initWeaponSfx(aud) { Aud = aud; const c = aud && aud.inst && aud.inst.ctx; if (c) loadAeon(c); }

function ctx() {
  const I = Aud && Aud.inst; if (!I || !I.ctx) return null;
  const c = I.ctx;
  if (c.state === 'running') { loadAeon(c); return c; }
  // OfflineAudioContext stays 'suspended' until startRendering(); still accept it so previews can schedule.
  if (typeof OfflineAudioContext !== 'undefined' && c instanceof OfflineAudioContext) return c;
  return null;
}
function keep(n) { const I = Aud && Aud.inst; if (I && I.keepNode) I.keepNode(n); }
function release(n, t) { const I = Aud && Aud.inst; if (I && I.releaseNode) I.releaseNode(n, t); }

function out(c) {
  const I = Aud.inst;
  if (!bus || bus.context !== c) {
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 35; hp.Q.value = 0.7;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 11000; lp.Q.value = 0.5;
    bus = c.createGain(); bus.gain.value = 0.48;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.knee.value = 8; comp.ratio.value = 3.5; comp.attack.value = 0.003; comp.release.value = 0.14;
    const lim = c.createDynamicsCompressor(); lim.threshold.value = -2.5; lim.knee.value = 0; lim.ratio.value = 18; lim.attack.value = 0.001; lim.release.value = 0.08;
    bus.connect(hp); hp.connect(lp); lp.connect(comp); comp.connect(lim); lim.connect(I.master);
  }
  return bus;
}
function noise(c) {
  if (!noiseBuf || noiseBuf.sampleRate !== c.sampleRate) {
    const n = Math.floor(c.sampleRate * 1.5);
    noiseBuf = c.createBuffer(1, n, c.sampleRate);
    const d = noiseBuf.getChannelData(0);
    let y = 0;
    for (let i = 0; i < n; i++) { // mostly white, a little pink tilt so bursts aren't thin hiss
      y = 0.97 * y + (Math.random() * 2 - 1);
      d[i] = (Math.random() * 2 - 1) * 0.7 + y * 0.3;
    }
  }
  const s = c.createBufferSource(); s.buffer = noiseBuf; s.loop = true; return s;
}
function env(g, t, atk, peak, dec) {
  g.gain.cancelScheduledValues(t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + Math.max(0.0008, atk));
  g.gain.exponentialRampToValueAtTime(0.0001, t + atk + dec);
}
function panTo(c, p, node, dest) {
  if (!c.createStereoPanner || !p) { node.connect(dest); return node; }
  const s = c.createStereoPanner(); s.pan.value = Math.max(-1, Math.min(1, p)); node.connect(s); s.connect(dest); return s;
}
function osc(c, type, t, dur, f0, f1) {
  const o = c.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(Math.max(20, f0), t);
  if (f1 != null && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  o.start(t); o.stop(t + dur + 0.04);
  return o;
}
function filt(c, type, f, q = 0.8) { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }
function dest(c, p) { const g = c.createGain(); g.gain.value = 1; panTo(c, p, g, out(c)); return g; }

// ---------------- public API (names and signatures must stay stable) ----------------
export const WSFX = {
  // Seeker launch: ignition crack + rising engine, then a Doppler-ish whoosh. Not a raw saw blast.
  missile(vol = 1, p = 0) {
    const c = ctx(); if (!c || !gate('msl', 80, c)) return;
    if (aeonPlay(c, 'missile_launch', { vol: Math.max(0.2, vol) * 0.8, pan: p, dest: out(c), vary: true })) return;
    const t = c.currentTime, d = dest(c, p), v = Math.max(0.05, vol);
    // ignition crack (very short, band-limited)
    const click = osc(c, 'sine', t, 0.03, 1900, 700); const cg = c.createGain(); env(cg, t, 0.0006, 0.16 * v, 0.025); click.connect(cg); cg.connect(d);
    const th = osc(c, 'sine', t, 0.16, 150, 48); const tg = c.createGain(); env(tg, t, 0.002, 0.45 * v, 0.14); th.connect(tg); tg.connect(d);
    const ign = noise(c), ibp = filt(c, 'bandpass', 1400, 1.2); ibp.frequency.setValueAtTime(1100, t); ibp.frequency.exponentialRampToValueAtTime(320, t + 0.18);
    const ig = c.createGain(); env(ig, t, 0.004, 0.22 * v, 0.2); ign.connect(ibp); ibp.connect(ig); ig.connect(d); ign.start(t, Math.random()); ign.stop(t + 0.25);
    // engine swell then fall
    const eng = osc(c, 'triangle', t + 0.02, 0.7, 180, 420); eng.frequency.setValueAtTime(180, t + 0.02); eng.frequency.exponentialRampToValueAtTime(520, t + 0.22); eng.frequency.exponentialRampToValueAtTime(160, t + 0.7);
    const elp = filt(c, 'lowpass', 900, 1.1); const eg = c.createGain(); env(eg, t + 0.02, 0.05, 0.14 * v, 0.62); eng.connect(elp); elp.connect(eg); eg.connect(d);
    // air whoosh, sweeps up then opens out
    const wh = noise(c), wbp = filt(c, 'bandpass', 500, 0.9); wbp.frequency.setValueAtTime(400, t); wbp.frequency.exponentialRampToValueAtTime(2800, t + 0.35); wbp.frequency.exponentialRampToValueAtTime(700, t + 0.95);
    const wg = c.createGain(); wg.gain.setValueAtTime(0.0001, t); wg.gain.linearRampToValueAtTime(0.32 * v, t + 0.18); wg.gain.exponentialRampToValueAtTime(0.0001, t + 1.0);
    wh.connect(wbp); wbp.connect(wg); wg.connect(d); wh.start(t, Math.random()); wh.stop(t + 1.05);
  },

  // Clean sine lock beeps. Searching = a short tick; locked = a two-note confirm.
  lockTick(locked) {
    const c = ctx(); if (!c || !gate('lck', locked ? 90 : 70, c)) return;
    if (aeonPlay(c, locked ? 'missile_lock' : 'hit_tick', { vol: locked ? 0.7 : 0.4, dest: out(c), vary: true, rate: locked ? 1 : 1.15 })) return;
    const t = c.currentTime, d = out(c);
    if (locked) {
      [[0, 1240, 0.07, 0.09], [0.08, 1860, 0.11, 0.1]].forEach(([dt, f, dur, v]) => {
        const o = osc(c, 'sine', t + dt, dur, f, f), g = c.createGain(); env(g, t + dt, 0.002, v, dur - 0.002); o.connect(g); g.connect(d);
      });
    } else {
      const o = osc(c, 'sine', t, 0.038, 1040, 1040), g = c.createGain(); env(g, t, 0.0015, 0.055, 0.034); o.connect(g); g.connect(d);
    }
  },

  // Rising charge hum. Persistent voice, kept out of the 2.4s node sweeper.
  chargeStart() {
    const c = ctx(); if (!c || chargeV) return;
    { const v = aeonPlay(c, 'sniper_charge', { vol: 0.55, dest: out(c), loop: true, vary: false, fadeIn: 0.06 });
      if (v) { chargeV = { aeon: v }; return; } }
    const t = c.currentTime;
    const o = c.createOscillator(), o2 = c.createOscillator(), o3 = c.createOscillator();
    const f = filt(c, 'lowpass', 420, 3.2), g = c.createGain(), g2 = c.createGain(), g3 = c.createGain();
    o.type = 'triangle'; o2.type = 'sine'; o3.type = 'sine';
    o.frequency.setValueAtTime(72, t); o2.frequency.setValueAtTime(144, t); o3.frequency.setValueAtTime(430, t);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.12);
    g2.gain.value = 0.7; g3.gain.setValueAtTime(0.015, t);
    o.connect(f); o2.connect(g2); g2.connect(f); f.connect(g); g.connect(out(c));
    o3.connect(g3); g3.connect(out(c));
    o.start(t); o2.start(t); o3.start(t);
    [o, o2, o3, f, g, g2, g3].forEach(keep);
    chargeV = { o, o2, o3, f, g, g2, g3, nodes: [o, o2, o3, f, g, g2, g3] };
  },
  charge(k) {
    const c = ctx(); if (!c || !chargeV) return;
    const t = c.currentTime, x = Math.max(0, Math.min(1, k));
    if (chargeV.aeon) {
      try {
        chargeV.aeon.gain.gain.setTargetAtTime(0.5 + 0.28 * x, t, 0.05);
        if (chargeV.aeon.src && chargeV.aeon.src.playbackRate) chargeV.aeon.src.playbackRate.setTargetAtTime(0.96 + 0.12 * x, t, 0.05);
      } catch (e) { }
      return;
    }
    chargeV.o.frequency.setTargetAtTime(72 + 210 * x, t, 0.05);
    chargeV.o2.frequency.setTargetAtTime(144 + 420 * x, t, 0.05);
    chargeV.o3.frequency.setTargetAtTime(430 + 980 * x * x, t, 0.05);
    chargeV.f.frequency.setTargetAtTime(420 + 2400 * x, t, 0.05);
    chargeV.g.gain.setTargetAtTime(0.12 + 0.08 * x, t, 0.05);
    chargeV.g3.gain.setTargetAtTime(0.015 + 0.05 * x, t, 0.05);
  },
  chargeStop() {
    const v = chargeV; chargeV = null; if (!v) return;
    if (v.aeon) { try { v.aeon.stop(); } catch (e) { } return; }
    const c = v.o.context, t = c.currentTime;
    try {
      v.g.gain.cancelScheduledValues(t); v.g.gain.setTargetAtTime(0.0001, t, 0.03);
      v.g3.gain.cancelScheduledValues(t); v.g3.gain.setTargetAtTime(0.0001, t, 0.03);
      v.o.stop(t + 0.18); v.o2.stop(t + 0.18); v.o3.stop(t + 0.18);
    } catch (e) { }
    const end = t + 0.25; (v.nodes || []).forEach(n => release(n, end));
  },

  // Heavy identity-disc release. Weight scales with charge k.
  disc(k = 1) {
    const c = ctx(); if (!c) return;
    const x = Math.max(0.15, Math.min(1, k));
    if (aeonPlay(c, 'disc', { vol: 0.55 + 0.4 * x, dest: out(c), vary: true, rate: 0.94 + 0.1 * x })) return;
    const t = c.currentTime, d = dest(c, 0), v = 0.55 + 0.45 * x;
    // chest sub
    const sub = osc(c, 'sine', t, 0.55 + 0.35 * x, 90 + 30 * x, 32); const sg = c.createGain(); env(sg, t, 0.003, 0.7 * v, 0.5 + 0.3 * x); sub.connect(sg); sg.connect(d);
    // slicing body (triangle, not a raw saw)
    const body = osc(c, 'triangle', t, 0.28 + 0.22 * x, 980 + 520 * x, 140); const lp = filt(c, 'lowpass', 2800, 1.2);
    lp.frequency.setValueAtTime(3200, t); lp.frequency.exponentialRampToValueAtTime(420, t + 0.25 + 0.15 * x);
    const bg = c.createGain(); env(bg, t, 0.002, 0.28 * v, 0.26 + 0.18 * x); body.connect(lp); lp.connect(bg); bg.connect(d);
    // bright shard
    const sh = osc(c, 'sine', t, 0.09, 2400 + 800 * x, 1100); const hg = c.createGain(); env(hg, t, 0.001, 0.1 * v, 0.08); sh.connect(hg); hg.connect(d);
    // short air slice, tightly filtered so it isn't hiss
    const sl = noise(c), sbp = filt(c, 'bandpass', 2200, 2.2); sbp.frequency.setValueAtTime(2600, t); sbp.frequency.exponentialRampToValueAtTime(500, t + 0.22);
    const slg = c.createGain(); env(slg, t, 0.003, 0.16 * v, 0.2); sl.connect(sbp); sbp.connect(slg); slg.connect(d); sl.start(t, Math.random()); sl.stop(t + 0.28);
  },

  // EMP: deep boom + mid body + electric crackle (filtered blips, not white noise).
  emp() {
    const c = ctx(); if (!c) return;
    const t = c.currentTime, d = dest(c, 0);
    const boom = osc(c, 'sine', t, 1.8, 110, 22); const bg = c.createGain(); env(bg, t, 0.006, 0.82, 1.7); boom.connect(bg); bg.connect(d);
    const body = osc(c, 'triangle', t, 1.1, 70, 28); const blp = filt(c, 'lowpass', 400, 1); const b2 = c.createGain(); env(b2, t, 0.01, 0.22, 1.0); body.connect(blp); blp.connect(b2); b2.connect(d);
    // crackle: short band-passed grains + a stepped mid tone
    for (let i = 0; i < 8; i++) {
      const tt = t + 0.05 + i * 0.07 + Math.random() * 0.03;
      const n = noise(c), bp = filt(c, 'bandpass', 1600 + Math.random() * 1800, 3.5);
      const g = c.createGain(); env(g, tt, 0.001, 0.22 * (1 - i / 10), 0.045 + Math.random() * 0.03);
      n.connect(bp); bp.connect(g); g.connect(d); n.start(tt, Math.random()); n.stop(tt + 0.1);
      const o = osc(c, 'triangle', tt, 0.04, 900 + Math.random() * 1600, 400 + Math.random() * 400);
      const og = c.createGain(); env(og, tt, 0.001, 0.09, 0.03); o.connect(og); og.connect(d);
    }
    const zap = osc(c, 'triangle', t + 0.04, 0.55, 2400, 2400); const zlp = filt(c, 'lowpass', 3200, 1);
    for (let k = 0; k < 16; k++) zap.frequency.setValueAtTime(500 + Math.random() * 2200, t + 0.04 + k * 0.03);
    const zg = c.createGain(); env(zg, t + 0.04, 0.004, 0.12, 0.5); zap.connect(zlp); zlp.connect(zg); zg.connect(d);
  },

  empReady() {
    const c = ctx(); if (!c) return;
    if (aeonPlay(c, 'ui_confirm', { vol: 0.55, dest: out(c), vary: true })) return;
    const t = c.currentTime, d = out(c);
    [[0, 520, 0.08], [0.1, 780, 0.14]].forEach(([dt, f, dur]) => {
      const o = osc(c, 'sine', t + dt, dur, f, f * 1.01), g = c.createGain(); env(g, t + dt, 0.004, 0.07, dur - 0.004); o.connect(g); g.connect(d);
    });
  },

  // Mine drop: soft mechanical thunk + arming tick.
  mine() {
    const c = ctx(); if (!c) return;
    if (aeonPlay(c, 'mine', { vol: 0.7, dest: out(c), vary: true })) return;
    const t = c.currentTime, d = dest(c, 0);
    const th = osc(c, 'sine', t, 0.22, 140, 55); const tg = c.createGain(); env(tg, t, 0.002, 0.35, 0.2); th.connect(tg); tg.connect(d);
    const cl = osc(c, 'triangle', t, 0.06, 420, 280); const cg = c.createGain(); env(cg, t, 0.001, 0.08, 0.05); cl.connect(cg); cg.connect(d);
    const tk = osc(c, 'sine', t + 0.08, 0.04, 1680, 1680); const kg = c.createGain(); env(kg, t + 0.08, 0.001, 0.06, 0.035); tk.connect(kg); kg.connect(d);
  },
  mineArm(vol = 0.5, p = 0) {
    const c = ctx(); if (!c || !gate('marm', 90, c)) return;
    const t = c.currentTime, d = dest(c, p);
    const o = osc(c, 'sine', t, 0.028, 1560, 1560), g = c.createGain(); env(g, t, 0.001, 0.035 * vol, 0.024); o.connect(g); g.connect(d);
  },

  select(i) {
    const c = ctx(); if (!c) return;
    if (aeonPlay(c, 'ui_confirm', { vol: 0.65, dest: out(c), vary: true, rate: 0.96 + 0.04 * ((i | 0) % 5) })) return;
    const t = c.currentTime, d = out(c), f = 620 + (i | 0) * 110;
    const o1 = osc(c, 'sine', t, 0.04, f, f), g1 = c.createGain(); env(g1, t, 0.002, 0.06, 0.035); o1.connect(g1); g1.connect(d);
    const o2 = osc(c, 'sine', t + 0.045, 0.06, f * 1.5, f * 1.5), g2 = c.createGain(); env(g2, t + 0.045, 0.003, 0.05, 0.05); o2.connect(g2); g2.connect(d);
  },
  empty() {
    const c = ctx(); if (!c || !gate('empty', 80, c)) return;
    const t = c.currentTime, d = out(c);
    const o = osc(c, 'sine', t, 0.07, 210, 150), g = c.createGain(); env(g, t, 0.001, 0.07, 0.06); o.connect(g); g.connect(d);
    const o2 = osc(c, 'triangle', t, 0.04, 90, 70), g2 = c.createGain(); env(g2, t, 0.001, 0.05, 0.035); o2.connect(g2); g2.connect(d);
  },
  loopWarn() {
    const c = ctx(); if (!c || !gate('loopw', 280, c)) return;
    if (aeonPlay(c, 'missile_warn', { vol: 0.35, dest: out(c), vary: true, rate: 0.9 })) return;
    const t = c.currentTime, d = out(c);
    [[0, 470], [0.1, 350]].forEach(([dt, f]) => {
      const o = osc(c, 'sine', t + dt, 0.09, f, f), g = c.createGain(); env(g, t + dt, 0.004, 0.07, 0.08); o.connect(g); g.connect(d);
    });
  },

  // Light-wall impact: electric slap + short cyan zing. Call when the player or an enemy glances a ribbon.
  wallHit(vol = 1, p = 0) {
    const c = ctx(); if (!c || !gate('wh', 50, c)) return;
    if (aeonPlay(c, 'wall_hit', { vol: Math.max(0.2, vol) * 0.75, pan: p, dest: out(c), vary: true })) return;
    const t = c.currentTime, d = dest(c, p), v = Math.max(0.05, vol);
    const sub = osc(c, 'sine', t, 0.22, 130, 42); const sg = c.createGain(); env(sg, t, 0.002, 0.45 * v, 0.2); sub.connect(sg); sg.connect(d);
    const slap = noise(c), bp = filt(c, 'bandpass', 1800, 2.4); bp.frequency.setValueAtTime(2200, t); bp.frequency.exponentialRampToValueAtTime(500, t + 0.12);
    const pg = c.createGain(); env(pg, t, 0.001, 0.22 * v, 0.11); slap.connect(bp); bp.connect(pg); pg.connect(d); slap.start(t, Math.random()); slap.stop(t + 0.16);
    const zing = osc(c, 'sine', t, 0.18, 2100, 740); const zg = c.createGain(); env(zg, t, 0.001, 0.12 * v, 0.16); zing.connect(zg); zg.connect(d);
  },

  // Light-wall derez: grid-dissolve (falling digital cluster + sub + a few glass shards). Distinct from a ship explosion.
  wallDerez(vol = 1, p = 0) {
    const c = ctx(); if (!c) return;
    if (aeonPlay(c, 'wall_derez', { vol: Math.max(0.2, vol) * 0.85, pan: p, dest: out(c), vary: true })) return;
    const t = c.currentTime, d = dest(c, p), v = Math.max(0.05, vol);
    const sub = osc(c, 'sine', t, 1.15, 85, 22); const sg = c.createGain(); env(sg, t, 0.005, 0.7 * v, 1.05); sub.connect(sg); sg.connect(d);
    const body = osc(c, 'triangle', t, 0.7, 240, 50); const blp = filt(c, 'lowpass', 900, 1); const bg = c.createGain(); env(bg, t, 0.004, 0.2 * v, 0.65); body.connect(blp); blp.connect(bg); bg.connect(d);
    const z = osc(c, 'triangle', t + 0.02, 0.7, 1600, 1600);
    for (let k = 0; k < 10; k++) z.frequency.setValueAtTime(1400 * Math.pow(0.78, k) * (0.85 + Math.random() * 0.3), t + 0.02 + k * 0.055);
    const zl = filt(c, 'lowpass', 2000, 0.8), zg = c.createGain(); env(zg, t + 0.02, 0.004, 0.1 * v, 0.62); z.connect(zl); zl.connect(zg); zg.connect(d);
    for (let i = 0; i < 6; i++) {
      const tt = t + 0.02 + Math.pow(i / 6, 1.3) * 0.28;
      const n = noise(c), bp = filt(c, 'bandpass', 1400 + Math.random() * 2000, 7);
      const g = c.createGain(); env(g, tt, 0.001, 0.16 * v * (1 - i / 7), 0.05 + Math.random() * 0.04);
      n.connect(bp); bp.connect(g); g.connect(d); n.start(tt, Math.random()); n.stop(tt + 0.12);
    }
    [1, 2.02, 3.11].forEach((r, i) => { const o = osc(c, 'sine', t + 0.02, 0.7, 780 * r, 780 * r); const og = c.createGain(); env(og, t + 0.02, 0.002, 0.04 * v / (1 + i), 0.6); o.connect(og); og.connect(d); });
  },

  // Proximity hum when flying near a light wall. level 0..1 (0 fades out and stops). Safe to call every frame.
  wallHum(level = 0, p = 0) {
    const c = ctx(); if (!c) return;
    const t = c.currentTime, k = Math.max(0, Math.min(1, level));
    if (k < 0.02) {
      if (!humV) return;
      if (humV.aeon) { try { humV.aeon.stop(); } catch (e) { } humV = null; return; }
      try { humV.g.gain.setTargetAtTime(0.0001, t, 0.08); humV.ng.gain.setTargetAtTime(0.0001, t, 0.08); } catch (e) { }
      const v = humV; humV = null;
      const end = t + 0.35;
      try { v.o.stop(end); v.o2.stop(end); v.n.stop(end); } catch (e) { }
      (v.nodes || []).forEach(n => release(n, end + 0.05));
      return;
    }
    if (humV && humV.aeon) {
      try { humV.aeon.gain.gain.setTargetAtTime(0.22 * k, t, 0.08); } catch (e) { }
      return;
    }
    if (!humV && aeonHas('wall_hum')) {
      const v = aeonPlay(c, 'wall_hum', { vol: 0.0001, dest: out(c), loop: true, vary: false, fadeIn: 0.12, pan: p });
      if (v) { humV = { aeon: v }; try { v.gain.gain.setTargetAtTime(0.22 * k, t, 0.08); } catch (e) { } return; }
    }
    if (!humV) {
      const o = c.createOscillator(), o2 = c.createOscillator(), n = noise(c);
      const g = c.createGain(), g2 = c.createGain(), ng = c.createGain();
      const bp = filt(c, 'bandpass', 1700, 2.4), lp = filt(c, 'lowpass', 220, 0.8);
      const pn = c.createStereoPanner ? c.createStereoPanner() : c.createGain();
      o.type = 'sine'; o2.type = 'triangle'; o.frequency.value = 58; o2.frequency.value = 116;
      g.gain.value = 0.0001; g2.gain.value = 0.35; ng.gain.value = 0.0001;
      o.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(g); g.connect(pn);
      n.connect(bp); bp.connect(ng); ng.connect(pn); pn.connect(out(c));
      o.start(t); o2.start(t); n.start(t, Math.random());
      const nodes = [o, o2, n, g, g2, ng, bp, lp, pn]; nodes.forEach(keep);
      humV = { o, o2, n, g, g2, ng, bp, lp, pn, nodes };
    }
    humV.g.gain.setTargetAtTime(0.07 * k, t, 0.08);
    humV.ng.gain.setTargetAtTime(0.03 * k, t, 0.08);
    humV.o.frequency.setTargetAtTime(54 + 16 * k, t, 0.1);
    humV.o2.frequency.setTargetAtTime(108 + 32 * k, t, 0.1);
    humV.bp.frequency.setTargetAtTime(1400 + 900 * k, t, 0.1);
    if (humV.pn.pan) humV.pn.pan.setTargetAtTime(Math.max(-1, Math.min(1, p || 0)), t, 0.08);
  },
};

export function sfxWallDerez(vol = 1, p = 0) { WSFX.wallDerez(vol, p); }
export function sfxWallHit(vol = 1, p = 0) { WSFX.wallHit(vol, p); }
export function sfxWallHum(level = 0, p = 0) { WSFX.wallHum(level, p); }
