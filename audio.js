// SKYGRID audio: original procedural WebAudio score (menu / cruise / combat / boss / victory / defeat).
// Combat and UI SFX prefer compact licensed Aeon (Shapeforms) samples, with the original procedural
// voices as fallback if a cue is missing or fails to decode.
import { loadAeon, aeonPlay, aeonHas, aeonWarn, warnGate } from './sfx-aeon.js';
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

// ---------------- songs (original compositions, v8 "GRID" electro-orchestral score) ----------------
// Style brief (no transcription of any existing score): minor keys, 112–128 BPM, pulsing 16th-note analog bass ostinati,
// sidechain-pumped synths, trance-gated pads, low brass braams + staccato strings stacked with detuned saws, slow
// crescendos, four-on-the-floor electro drums for action, huge hall reverb and dramatic pre-drop silences.
// chord = [bass offset from key root, chord tones (semitones from key root)]
const i_ = [0, [0, 3, 7]], VI = [-4, [-4, 0, 3]], III = [3, [3, 7, 10]], VII = [-2, [-2, 2, 5]], iv = [5, [5, 8, 12]], V = [7, [7, 11, 14]];
// major-key chords for the victory theme
const bII = [1, [1, 5, 8]];
const I_ = [0, [0, 4, 7]], IV_ = [5, [5, 9, 12]], vi_ = [-3, [-3, 0, 4]], V_ = [7, [7, 11, 14]], bVI = [-4, [-4, 0, 3]], bVII = [-2, [-2, 2, 5]];
// motifs: per bar of the 8-bar progression, [beat, semitones from key root, beats]
const SONGS = {
  menu: { kind: 'menu', bpm: 90, key: 2, P: [i_, i_, VI, VI, iv, iv, bII, V], hornB: 48,
    motif: [[[0, 0, 3], [3, 7, 1], [4, 8, 2], [6, 7, 2]], [[0, 3, 3], [3, 0, 1], [4, -4, 4]], [[0, 5, 3], [3, 8, 1], [4, 12, 2], [6, 10, 2]], [[0, 8, 4], [4, 7, 4]]] },
  m1: { bpm: 112, key: 2, style: 'ost', P: [i_, bII, VI, VII, i_, iv, bII, V], hornB: 55, leadB: 55, stab: [0, 6, 10], hit: [0, 6, 8, 14],
    motif: [[[0, 0, 1.5], [1.5, 7, .5], [2, 7, 2]], [[0, 8, 1], [1, 5, 1], [2, 1, 1], [3, 0, 1]], [[0, 0, 1.5], [1.5, 3, .5], [2, 8, 2]], [[0, 7, 1], [1, 5, 1], [2, 2, 2]],
      [[0, 12, 1.5], [1.5, 10, .5], [2, 7, 2]], [[0, 8, 1], [1, 12, 1], [2, 10, 1], [3, 8, 1]], [[0, 8, 1.5], [1.5, 5, .5], [2, 1, 2]], [[0, 11, 2], [2, 7, 2]]] },
  m2: { bpm: 120, key: 4, style: 'electro', P: [i_, bII, VI, VII, i_, III, iv, V], hornB: 48, leadB: 55, stab: [0, 3, 6, 10, 14], hit: [0, 3, 8, 11],
    motif: [[[0, 7, .5], [.5, 7, .5], [1, 10, .5], [1.5, 7, .5], [2, 12, 1], [3, 10, .5], [3.5, 7, .5]], [[0, 5, .5], [.5, 5, .5], [1, 1, .5], [1.5, 5, .5], [2, 8, 1.5], [3.5, 5, .5]],
      [[0, 3, .5], [.5, 3, .5], [1, 8, .5], [1.5, 3, .5], [2, 7, 1], [3, 8, 1]], [[0, 2, 1], [1, 5, 1], [2, 10, 2]],
      [[0, 12, .5], [.5, 12, .5], [1, 15, .5], [1.5, 12, .5], [2, 19, 1], [3, 15, 1]], [[0, 10, 1], [1, 7, .5], [1.5, 10, .5], [2, 15, 2]],
      [[0, 12, .5], [.5, 8, .5], [1, 5, .5], [1.5, 8, .5], [2, 12, 2]], [[0, 11, 1], [1, 14, 1], [2, 19, 2]]] },
  m3: { bpm: 126, key: 5, style: 'drive', P: [i_, VI, iv, V, i_, VI, bII, V], hornB: 48, leadB: 55, stab: [0, 3, 8, 11, 14], hit: [0, 4, 6, 12],
    motif: [[[0, 0, .75], [.75, 0, .25], [1, 7, 1], [2, 8, 1.5], [3.5, 7, .5]], [[0, 3, 1], [1, 8, 1], [2, 12, 2]], [[0, 12, .75], [.75, 10, .25], [1, 8, 1], [2, 5, 2]], [[0, 7, 1], [1, 11, 1], [2, 14, 1], [3, 11, 1]],
      [[0, 12, .75], [.75, 12, .25], [1, 15, 1], [2, 19, 1.5], [3.5, 17, .5]], [[0, 15, 1], [1, 12, 1], [2, 8, 2]], [[0, 8, 1], [1, 13, 1], [2, 17, 2]], [[0, 19, 2], [2, 11, 2]]] },
  m4: { bpm: 132, key: 9, style: 'electro', P: [i_, VI, III, VII, i_, VI, iv, V], hornB: 48, leadB: 60, stab: [0, 3, 7, 10, 14], hit: [0, 3, 6, 12],
    motif: [[[0, 0, .5], [.5, 3, .5], [1, 7, .5], [1.5, 3, .5], [2, 10, 1], [3, 7, 1]], [[0, 8, .5], [.5, 7, .5], [1, 3, 1], [2, 0, 2]],
      [[0, 3, .5], [.5, 7, .5], [1, 10, .5], [1.5, 7, .5], [2, 14, 1.5], [3.5, 12, .5]], [[0, 10, 1], [1, 7, 1], [2, 5, 2]],
      [[0, 12, .5], [.5, 12, .5], [1, 15, 1], [2, 19, 1], [3, 15, 1]], [[0, 17, .5], [.5, 15, .5], [1, 12, 1], [2, 8, 2]],
      [[0, 12, .5], [.5, 15, .5], [1, 17, .5], [1.5, 15, .5], [2, 12, 1], [3, 8, 1]], [[0, 11, 1], [1, 14, 1], [2, 19, 2]]] },
  // triumphant mission-complete theme (D major with borrowed bVI–bVII cadence), 11 bars ≈ 22 s, then a rest bar, then the menu theme
  victory: { kind: 'victory', bpm: 120, key: 2, bars: 11, next: 'rest', hornB: 60, P: [I_, IV_, bVI, bVII, I_, vi_, IV_, V_, bVI, I_, I_],
    motif: [[[0, -5, .5], [.5, 0, .5], [1, 4, .5], [1.5, 7, 2.5]], [[0, 9, .75], [.75, 7, .25], [1, 5, 1], [2, 12, 2]], [[0, 8, 1], [1, 12, 1], [2, 15, 2]], [[0, 14, 1], [1, 17, 1], [2, 19, .5], [2.5, 17, .5], [3, 14, 1]],
      [[0, 12, 2.5], [2.5, 11, .5], [3, 12, .5], [3.5, 14, .5]], [[0, 16, 1.5], [1.5, 14, .5], [2, 12, 2]], [[0, 9, 1], [1, 12, 1], [2, 17, 2]], [[0, 14, 1.5], [1.5, 16, .5], [2, 19, 2]],
      [[0, 15, 1], [1, 12, 1], [2, 14, 1], [3, 17, 1]], [[0, 19, 1], [1, 24, 3]], []] },
  rest: { kind: 'rest', bpm: 60, key: 2, bars: 1, next: 'menu' },
};

export function createAudio(ctx, opts = {}) {
  const A = { ctx, muted: !!opts.muted };
  const lite = opts.lite ?? /iPhone|iPad|iPod|Android/i.test((typeof navigator !== 'undefined' && navigator.userAgent) || '');
  A.lite = lite;
  // Node hygiene (WebKit is slow to GC finished nodes): one-shot nodes are recorded with an expiry time and
  // explicitly disconnected after it. `hold` extends expiry for long voices. Permanent nodes use keepAll.
  let keepAll = true, hold = 0, born = [];
  for (const f of ['createGain', 'createOscillator', 'createBiquadFilter', 'createBufferSource', 'createStereoPanner']) { if (!ctx[f]) continue; const o = ctx[f].bind(ctx);
    ctx[f] = (...a) => { const n = o(...a); if (!keepAll) born.push([n, Math.max(ctx.currentTime + 2.4, hold)]); return n; }; }
  A.liveNodes = () => born.length;
  A.sweep = () => { const t = ctx.currentTime; if (!born.length) return; const keep = []; for (const e of born) { if (e[1] < t) { try { e[0].disconnect(); } catch (er) { } } else keep.push(e); } born = keep; };
  A.keepNode = (n) => { if (n) born.push([n, 1e12]); };
  A.releaseNode = (n, when) => { if (!n) return; const t = when ?? (ctx.currentTime + 0.4); for (const e of born) if (e[0] === n) e[1] = t; };
  const sweeper = opts.noSweep ? null : setInterval(A.sweep, 400);
  A.dispose = () => { clearInterval(sweeper); A.musicStop && A.musicStop(); try { ctx.close(); } catch (e) { } };
  const SR = ctx.sampleRate;
  const master = ctx.createGain(); master.gain.value = A.muted ? 0 : 0.9;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.knee.value = 18; comp.ratio.value = 4; comp.attack.value = 0.005; comp.release.value = 0.25;
  const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -3; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.08;
  master.connect(comp); comp.connect(lim); lim.connect(ctx.destination);
  const sfxBus = ctx.createGain(); sfxBus.gain.value = 0.85; sfxBus.connect(master);
  const musicVol = () => opts.musicVol ?? 0.5;
  // music glue compressor (gentle bus compression before the master comp/limiter)
  const mGlue = ctx.createDynamicsCompressor(); mGlue.threshold.value = -16; mGlue.knee.value = 8; mGlue.ratio.value = 3; mGlue.attack.value = 0.008; mGlue.release.value = 0.2; mGlue.connect(master);
  const mHP = ctx.createBiquadFilter(); mHP.type = 'highpass'; mHP.frequency.value = 22; mHP.Q.value = 0.6; const mSh = ctx.createBiquadFilter(); mSh.type = 'highshelf'; mSh.frequency.value = 4500; mSh.gain.value = -4; mHP.connect(mSh); mSh.connect(mGlue); // trims infrasonic rumble, darkens the top
  const musicBus = ctx.createGain(); musicBus.gain.value = musicVol(); musicBus.connect(mHP);
  const scBus = ctx.createGain(); scBus.gain.value = 1; scBus.connect(musicBus);      // sidechain-pumped layer (strings, bass, arps, brass)
  const drumBus = ctx.createGain(); drumBus.gain.value = 0.9; drumBus.connect(musicBus);
  // noise
  const nb = ctx.createBuffer(1, SR * 2, SR); { const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const bnb = ctx.createBuffer(1, SR * 2, SR); { const d = bnb.getChannelData(0); let y = 0; for (let i = 0; i < d.length; i++) { y = (y + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = y * 3.5; } } // brown noise
  // hall reverb: synthetic stereo IR with pre-delay, early reflections and a tail that darkens over time
  function makeIR(sec, decay) { const len = Math.floor(SR * sec), b = ctx.createBuffer(2, len, SR), pre = Math.floor(SR * 0.018);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let y = 0;
      for (let i = pre; i < len; i++) { const t = (i - pre) / (len - pre); const a = 0.85 - 0.78 * Math.sqrt(t); y += a * ((Math.random() * 2 - 1) - y); d[i] = y * Math.pow(1 - t, decay) * (1.1 / Math.sqrt(a)); }
      for (let k = 0; k < 9; k++) { const i = pre + Math.floor(SR * (0.006 + Math.random() * 0.07)); if (i < len) d[i] += (Math.random() < .5 ? -1 : 1) * (0.5 - k * 0.04); } }
    return b; }
  const verb = ctx.createConvolver(); verb.buffer = makeIR(lite ? 2.4 : 3.6, 2.4); const verbIn = ctx.createGain(); verbIn.gain.value = 1; const verbOut = ctx.createGain(); verbOut.gain.value = 0.6;
  const verbHP = ctx.createBiquadFilter(); verbHP.type = 'highpass'; verbHP.frequency.value = 180;
  verbIn.connect(verbHP); verbHP.connect(verb); verb.connect(verbOut); verbOut.connect(master);
  // ping-pong-ish delay for arps / lead
  const dly = ctx.createDelay(2); dly.delayTime.value = 0.42; const fb = ctx.createGain(); fb.gain.value = 0.4; const dlp = ctx.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 2400;
  const dlyIn = ctx.createGain(); const dlyOut = ctx.createGain(); dlyOut.gain.value = 0.3; const dpan = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain(); if (dpan.pan) dpan.pan.value = 0.45;
  dlyIn.connect(dly); dly.connect(dlp); dlp.connect(fb); fb.connect(dly); dlp.connect(dpan); dpan.connect(dlyOut); dlyOut.connect(musicBus); dlyOut.connect(verbIn);
  const pan = (p) => { if (!ctx.createStereoPanner) return null; const n = ctx.createStereoPanner(); n.pan.value = Math.max(-1, Math.min(1, p)); return n; };
  function chain(nodes) { for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]); return nodes[0]; }
  function env(g, t, a, d, peak, end = 0.0001) { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(end, t + a + d); }
  let mq = null; const MQ = []; // while scheduling music, future-start sources are recorded so a song change can cancel them
  function osc(type, f, t, dur) { const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.start(t); o.stop(t + dur + 0.05); if (mq) mq.push([o, t]); if (dur < 3600) o.onended = () => { try { o.disconnect(); } catch (e) { } }; return o; }
  function nsrc(t, dur, brown = false) { const s = ctx.createBufferSource(); s.buffer = brown ? bnb : nb; s.loop = true; s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05); if (mq) mq.push([s, t]); if (dur < 3600) s.onended = () => { try { s.disconnect(); } catch (e) { } }; return s; }
  function out(node, dest, p = 0, rev = 0) { let n = node; const pn = p ? pan(p) : null; if (pn) { n.connect(pn); n = pn; } n.connect(dest); if (rev > 0) { const s = ctx.createGain(); s.gain.value = rev; n.connect(s); s.connect(verbIn); } }
  const mkBus = (dest, dly_, rev_) => { const b = ctx.createGain(); b.gain.value = 1; b.connect(dest); if (dly_) { const d = ctx.createGain(); d.gain.value = dly_; b.connect(d); d.connect(dlyIn); } if (rev_) { const r = ctx.createGain(); r.gain.value = rev_; b.connect(r); r.connect(verbIn); } return b; };
  const strFx = mkBus(scBus, 0, 0.45), arpFx = mkBus(scBus, 0.5, 0.3), leadFx = mkBus(musicBus, 0.35, 0.55), brassFx = mkBus(scBus, 0.12, 0.6), boomFx = mkBus(drumBus, 0, 0.7);
  const filt = (type, f, q = 0.7) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
  const G = v => { const g = ctx.createGain(); g.gain.value = v; return g; };

  // ---------------- permanent voices: player engine, wind, enemy engine pool ----------------
  const E = { on: false }; const EN = []; // EN: enemy engine slots
  function buildEnemyPool() { if (EN.length) return; keepAll = true; const t = ctx.currentTime;
    for (let i = 0; i < (lite ? 2 : 4); i++) { const o1 = osc('sawtooth', 90, t, 1e6), o2 = osc('triangle', 180, t, 1e6); const n = nsrc(t, 1e6); const bp = filt('bandpass', 1400, 2.5), lp = filt('lowpass', 900, 1.2), g = G(0), ng = G(0.25), p = pan(0) || G(1);
      const m2 = G(0.5); o1.connect(lp); o2.connect(m2); m2.connect(lp); n.connect(bp); bp.connect(ng); ng.connect(lp); lp.connect(g); g.connect(p); p.connect(sfxBus);
      EN.push({ o1, o2, n, bp, lp, g, p, nodes: [o1, o2, n, bp, lp, g, ng, p, m2] }); }
    keepAll = false; }
  A.engineStart = () => { if (E.on) return; E.on = true; keepAll = true; const t = ctx.currentTime;
    E.out = G(0.0001); E.out.connect(sfxBus);
    // rumble layer: low detuned saws + sub sine + brown noise
    E.r1 = osc('sawtooth', 46, t, 1e6); E.r2 = osc('sawtooth', 46.4, t, 1e6); E.sub = osc('sine', 23, t, 1e6); E.rlp = filt('lowpass', 220, 2.2); E.rg = G(0.5);
    const r2g = G(0.7), subg = G(1.2); E.r1.connect(E.rlp); E.r2.connect(r2g); r2g.connect(E.rlp); E.sub.connect(subg); subg.connect(E.rg); E.rlp.connect(E.rg); E.rg.connect(E.out);
    E.bn = nsrc(t, 1e6, true); E.blp = filt('lowpass', 160, 0.7); E.bg = G(0.6); chain([E.bn, E.blp, E.bg, E.out]);
    // turbine whine layer: two slightly beating tones through a resonant band
    E.w1 = osc('triangle', 900, t, 1e6); E.w2 = osc('sine', 1350, t, 1e6); E.wbp = filt('bandpass', 1200, 4); E.wg = G(0.0001); const w2g = G(0.6);
    E.w1.connect(E.wbp); E.w2.connect(w2g); w2g.connect(E.wbp); E.wbp.connect(E.wg); E.wg.connect(E.out); const ws = G(0.12); E.wg.connect(ws); ws.connect(verbIn);
    // turbine hiss / afterburner
    E.n = nsrc(t, 1e6); E.hbp = filt('bandpass', 900, 0.8); E.hg = G(0.0001); chain([E.n, E.hbp, E.hg, E.out]);
    E.alp = filt('lowpass', 700, 0.9); E.ag = G(0.0001); E.n.connect(E.alp); E.alp.connect(E.ag); E.ag.connect(E.out);
    // wind: separate noise, band-pass swept by a slow gust LFO
    E.wn = nsrc(t, 1e6); E.whp = filt('highpass', 300, 0.5); E.wbp2 = filt('bandpass', 700, 0.9); E.windG = G(0.0001); chain([E.wn, E.whp, E.wbp2, E.windG, sfxBus]);
    E.gust = osc('sine', 0.17, t, 1e6); const gg = G(350); E.gust.connect(gg); gg.connect(E.wbp2.frequency);
    E.lfo = osc('sine', 8, t, 1e6); const lg = G(3); E.lfo.connect(lg); lg.connect(E.r1.detune);
    keepAll = false;
    E.osc = [E.r1, E.r2, E.sub, E.bn, E.w1, E.w2, E.n, E.wn, E.gust, E.lfo];
    E.nodes = [...E.osc, E.out, E.rlp, E.rg, r2g, subg, E.blp, E.bg, E.wbp, E.wg, w2g, ws, E.hbp, E.hg, E.alp, E.ag, E.whp, E.wbp2, E.windG, gg, lg];
    E.out.gain.setTargetAtTime(1, t, 0.3);
    E.aeon = null; loadAeon(ctx).then(() => {
      if (!E.on || E.aeon) return;
      E.aeon = aeonPlay(ctx, 'engine_hum', { vol: 0.0001, dest: sfxBus, loop: true, vary: false, fadeIn: 0.35 });
    }); };
  A.engineStop = () => { if (!E.on) return; E.on = false; const t = ctx.currentTime; if (E.aeon) { try { E.aeon.stop(t); } catch (e) { } E.aeon = null; } E.out.gain.setTargetAtTime(0.0001, t, 0.08); E.windG.gain.setTargetAtTime(0.0001, t, 0.08);
    E.osc.forEach(o => { try { o.stop(t + 0.6); } catch (e) { } }); const ns = E.nodes || []; E.nodes = null; setTimeout(() => ns.forEach(n => { try { n.disconnect(); } catch (e) { } }), 900);
    for (const s of EN) s.g.gain.setTargetAtTime(0, t, 0.1); };
  // thr 0..1, spd 0..~1.3, boost 0/1, hurt 0..1
  A.engine = (thr, spd, boost = 0, hurt = 0) => { if (!E.on) return; const t = ctx.currentTime, k = 0.08; const f = 38 + thr * 20 + spd * 30 + boost * 18;
    if (E.aeon && E.aeon.gain) {
      try {
        E.aeon.gain.gain.setTargetAtTime(0.18 + thr * 0.22 + spd * 0.08 + boost * 0.16, t, k);
        if (E.aeon.src && E.aeon.src.playbackRate) E.aeon.src.playbackRate.setTargetAtTime(0.94 + thr * 0.1 + spd * 0.08 + boost * 0.08, t, k);
        E.out.gain.setTargetAtTime(0.42, t, k);
      } catch (e) { }
    }
    E.r1.frequency.setTargetAtTime(f, t, k); E.r2.frequency.setTargetAtTime(f * 1.009, t, k); E.sub.frequency.setTargetAtTime(f * 0.5, t, k);
    E.rlp.frequency.setTargetAtTime(150 + thr * 260 + boost * 500, t, k); E.rg.gain.setTargetAtTime(0.05 + thr * 0.05 + boost * 0.05, t, k);
    E.bg.gain.setTargetAtTime(0.05 + thr * 0.06 + boost * 0.1, t, k); E.blp.frequency.setTargetAtTime(120 + spd * 140 + boost * 200, t, k);
    const wf = 700 + thr * 900 + spd * 900 + boost * 700; E.w1.frequency.setTargetAtTime(wf, t, 0.15); E.w2.frequency.setTargetAtTime(wf * 1.503, t, 0.15); E.wbp.frequency.setTargetAtTime(wf * 1.2, t, 0.15);
    E.wg.gain.setTargetAtTime(0.008 + thr * 0.014 + boost * 0.01, t, k);
    E.hbp.frequency.setTargetAtTime(600 + spd * 1500 + boost * 1800, t, k); E.hg.gain.setTargetAtTime(0.004 + spd * 0.02 + boost * 0.03, t, k);
    E.ag.gain.setTargetAtTime(boost * 0.16, t, 0.12); E.alp.frequency.setTargetAtTime(500 + boost * 900, t, k);
    const w = Math.max(0, spd - 0.35); E.windG.gain.setTargetAtTime(Math.min(0.12, w * w * 0.11 + boost * 0.03), t, 0.2); E.whp.frequency.setTargetAtTime(250 + spd * 400, t, 0.2); };
  // enemy engines: list of {vol, pan, dopp, d} (nearest first). Pitch carries doppler, low-pass carries distance.
  // distinct engine voices: DART = thin high whine, WARDEN = low grinding fifth, ARBITER = deep beating drone
  const ENGV = { interceptor: { f: 124, r: 2.01, bp: 2600, lp0: 400, lp1: 3600, g: 0.08 }, gunship: { f: 56, r: 1.498, bp: 850, lp0: 220, lp1: 1700, g: 0.12 }, gate: { f: 36, r: 1.006, bp: 380, lp0: 160, lp1: 900, g: 0.2 } };
  A.enemyEngines = (list) => { buildEnemyPool(); const t = ctx.currentTime;
    EN.forEach((s, i) => { const e = list[i]; if (!e || !E.on) { s.g.gain.setTargetAtTime(0, t, 0.15); return; }
      const V = ENGV[e.type] || ENGV.interceptor; const f = V.f * e.dopp; s.o1.frequency.setTargetAtTime(f, t, 0.06); s.o2.frequency.setTargetAtTime(f * V.r, t, 0.06); s.bp.frequency.setTargetAtTime(V.bp * e.dopp, t, 0.06);
      s.lp.frequency.setTargetAtTime(V.lp0 + V.lp1 * e.vol * e.vol, t, 0.1); s.g.gain.setTargetAtTime(V.g * e.vol, t, 0.08); if (s.p.pan) s.p.pan.setTargetAtTime(e.pan, t, 0.05); }); };
  keepAll = false;

  // ---------------- SFX ----------------
  const last = {};
  const gate = (k, ms) => { const now = ctx.currentTime; if (last[k] && now - last[k] < ms / 1000) return false; last[k] = now; return true; };
  let side = 1;
  // Light cannon: tight laser "pew" (triangle, not saw/square), click transient, sub thump. Slight pitch jitter. Low node count for rapid fire.
  const shotEnds = []; const SHOT_CAP = lite ? 4 : 8;
  A.shot = (enemy = false, vol = 1, p = 0) => {
    const t0 = ctx.currentTime; while (shotEnds.length && shotEnds[0] <= t0) shotEnds.shift();
    if (vol < 0.03 || !gate(enemy ? 'se' : 'sp', enemy ? 50 : 30) || shotEnds.length >= SHOT_CAP) return; const t = t0;
    if (!enemy) { side = -side; p = side * 0.16; }
    { const key = enemy ? (vol > 0.85 ? 'shot_e_heavy' : 'shot_e') : (Math.random() < 0.22 ? 'shot_b' : 'shot_a');
      if (aeonPlay(ctx, key, { vol: vol * (enemy ? 0.72 : 0.58), pan: p, dest: sfxBus, vary: true })) { shotEnds.push(t + 0.2); return; } }
    const j = 0.96 + Math.random() * 0.08; const dur = enemy ? 0.12 : 0.085;
    const f0 = (enemy ? 1180 : 1980) * j, f1 = (enemy ? 210 : 420) * j;
    const o = osc('triangle', f0, t, dur); o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.85);
    const o2 = osc('sine', f0 * 0.5, t, dur); o2.frequency.exponentialRampToValueAtTime(f1 * 0.5, t + dur * 0.85);
    const lp = filt('lowpass', enemy ? 2400 : 3800, 0.9); lp.frequency.setValueAtTime(enemy ? 2400 : 3800, t); lp.frequency.exponentialRampToValueAtTime(enemy ? 500 : 700, t + dur);
    const g = G(0); env(g, t, 0.0012, dur - 0.002, (enemy ? 0.22 : 0.28) * vol); const g2 = G(0.55);
    o.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(g); out(g, sfxBus, p, enemy ? 0.08 : 0.06);
    const ck = osc('sine', (enemy ? 2400 : 3400) * j, t, 0.016); const cg = G(0); env(cg, t, 0.0004, 0.014, 0.13 * vol); chain([ck, cg]); out(cg, sfxBus, p);
    const s = osc('sine', enemy ? 130 : 165, t, 0.09); s.frequency.exponentialRampToValueAtTime(enemy ? 48 : 52, t + 0.07); const sg = G(0); env(sg, t, 0.001, 0.075, (enemy ? 0.22 : 0.38) * vol); chain([s, sg]); out(sg, sfxBus, p);
    shotEnds.push(t + dur + 0.05);
  };
  A.hit = (onPlayer = false, vol = 1, p = 0) => {
    if (!gate(onPlayer ? 'hp' : 'he', 55)) return; const t = ctx.currentTime;
    const aeon = aeonPlay(ctx, onPlayer ? 'hit_shield' : (Math.random() < 0.45 ? 'hit_metal' : 'hit'), { vol: vol * (onPlayer ? 0.7 : 0.55), pan: p, dest: sfxBus, vary: true });
    vol = vol * (aeon ? 0.45 : 1); // always a procedural thunk so hit-feel is not sample-only
    // weighty thunk: sub + mid body. A tight band-passed crack instead of a hissy burst.
    const sub = osc('sine', onPlayer ? 160 : 110, t, onPlayer ? 0.28 : 0.16); sub.frequency.exponentialRampToValueAtTime(onPlayer ? 42 : 50, t + (onPlayer ? 0.22 : 0.12));
    const sg = G(0); env(sg, t, 0.0015, onPlayer ? 0.26 : 0.14, (onPlayer ? 0.55 : 0.32) * vol); chain([sub, sg]); out(sg, sfxBus, p);
    const body = osc(onPlayer ? 'triangle' : 'sine', onPlayer ? 280 : 780, t, onPlayer ? 0.2 : 0.12); body.frequency.exponentialRampToValueAtTime(onPlayer ? 70 : 200, t + (onPlayer ? 0.16 : 0.1));
    const bg = G(0); env(bg, t, 0.0015, onPlayer ? 0.18 : 0.11, (onPlayer ? 0.28 : 0.16) * vol); chain([body, bg]); out(bg, sfxBus, p);
    const n = nsrc(t, onPlayer ? 0.14 : 0.07), bp = filt('bandpass', onPlayer ? 700 : 1600, 2.2); const ng = G(0); env(ng, t, 0.001, onPlayer ? 0.12 : 0.06, (onPlayer ? 0.22 : 0.14) * vol); chain([n, bp, ng]); out(ng, sfxBus, p, 0.12);
    if (!onPlayer) { const ping = osc('sine', 1400, t, 0.08); ping.frequency.exponentialRampToValueAtTime(600, t + 0.07); const pg = G(0); env(pg, t, 0.001, 0.07, 0.07 * vol); chain([ping, pg]); out(pg, sfxBus, p, 0.15); }
  };
  // derez: weighty sub boom + a tight mid body + a few glass shards (not a hiss cloud) + a crystalline ring + a digital glide
  A.explode = (vol = 1, p = 0, big = false) => {
    const t = ctx.currentTime; const D = big ? 2.0 : 1.25; hold = t + D + 1.2;
    if (aeonPlay(ctx, big ? 'explode_lg' : 'explode_sm', { vol: Math.max(0.25, vol) * (big ? 0.95 : 0.75), pan: p, dest: sfxBus, vary: true })) { duckMusic(big ? 0.35 : 0.55, big ? 1.3 : 0.9); hold = 0; return; }
    const s = osc('sine', big ? 88 : 110, t, D); s.frequency.exponentialRampToValueAtTime(22, t + D * 0.75); const sg = G(0); env(sg, t, 0.004, D * 0.95, (big ? 0.9 : 0.7) * vol); chain([s, sg]); out(sg, sfxBus, 0, 0.25);
    const s2 = osc('sine', big ? 170 : 200, t, D * 0.55); s2.frequency.exponentialRampToValueAtTime(40, t + D * 0.45); const sg2 = G(0); env(sg2, t, 0.003, D * 0.5, 0.28 * vol); chain([s2, sg2]); out(sg2, sfxBus, p);
    const n = nsrc(t, D * 0.7), lp = filt('lowpass', 2200, 1.2); lp.frequency.setValueAtTime(2200, t); lp.frequency.exponentialRampToValueAtTime(80, t + D * 0.65); const g = G(0); env(g, t, 0.003, D * 0.6, 0.5 * vol); chain([n, lp, g]); out(g, sfxBus, p, 0.4);
    const nG = lite ? 4 : (big ? 8 : 6);
    for (let i = 0; i < nG; i++) { const tt = t + 0.012 + Math.pow(i / nG, 1.5) * 0.32 + Math.random() * 0.015; const gn = nsrc(tt, 0.07), bp = filt('bandpass', 1200 + Math.random() * 2200, 6 + Math.random() * 5); const gg = G(0); env(gg, tt, 0.001, 0.04 + Math.random() * 0.05, 0.3 * vol * (1 - i / (nG + 3))); chain([gn, bp, gg]); out(gg, sfxBus, p + (Math.random() - .5) * 0.7, 0.25); }
    [1, 2.04, 3.15].slice(0, lite ? 2 : 3).forEach((r, i) => { const o = osc('sine', 540 * r, t + 0.02, 1.1); const og = G(0); env(og, t + 0.02, 0.002, 1.0 - i * 0.2, 0.055 * vol / (1 + i * 0.4)); chain([o, og]); out(og, sfxBus, p, 0.55); });
    const z = osc('triangle', 1400, t + 0.03, 0.55); for (let k = 0; k < 10; k++) z.frequency.setValueAtTime(1400 * Math.pow(0.8, k) * (0.85 + Math.random() * 0.3), t + 0.03 + k * 0.045);
    const zl = filt('lowpass', 1800); const zg = G(0); env(zg, t + 0.03, 0.004, 0.5, 0.06 * vol); chain([z, zl, zg]); out(zg, sfxBus, p, 0.35);
    duckMusic(big ? 0.35 : 0.55, big ? 1.3 : 0.9); hold = 0;
  };
  // v29: always-procedural kill punch (tight sub + crack + ring). Layers under explode; no WAV.
  A.kill = (vol = 1, p = 0, big = false) => {
    if (!gate('kill', 40)) return; const t = ctx.currentTime; const D = big ? 0.55 : 0.32;
    const s = osc('sine', big ? 95 : 130, t, D); s.frequency.exponentialRampToValueAtTime(28, t + D * 0.8);
    const sg = G(0); env(sg, t, 0.001, D * 0.9, (big ? 0.85 : 0.62) * vol); chain([s, sg]); out(sg, sfxBus, p, 0.2);
    const body = osc('triangle', big ? 220 : 280, t, D * 0.7); body.frequency.exponentialRampToValueAtTime(55, t + D * 0.55);
    const bg = G(0); env(bg, t, 0.001, D * 0.6, 0.28 * vol); chain([body, bg]); out(bg, sfxBus, p);
    const n = nsrc(t, 0.12), bp = filt('bandpass', 1800, 2.4); const ng = G(0); env(ng, t, 0.0006, 0.09, 0.28 * vol); chain([n, bp, ng]); out(ng, sfxBus, p, 0.12);
    const ck = osc('sine', 2600, t, 0.018); const cg = G(0); env(cg, t, 0.0003, 0.014, 0.2 * vol); chain([ck, cg]); out(cg, sfxBus, p);
    const ring = osc('sine', 880, t + 0.012, 0.22); ring.frequency.exponentialRampToValueAtTime(420, t + 0.2);
    const rg = G(0); env(rg, t + 0.012, 0.001, 0.2, 0.08 * vol); chain([ring, rg]); out(rg, sfxBus, p, 0.25);
  };
  // enemy flyby: doppler pitch drop + air whoosh, panned across
  A.flyby = (vol = 1, p0 = -0.6, p1 = 0.6) => { if (!gate('fly', 350)) return; const t = ctx.currentTime;
    const n = nsrc(t, 1.2), bp = filt('bandpass', 2400, 1.3); bp.frequency.setValueAtTime(2600, t); bp.frequency.exponentialRampToValueAtTime(350, t + 1.0); const g = G(0);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.5 * vol, t + 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
    const o = osc('sawtooth', 240, t, 1.1); o.frequency.setValueAtTime(240, t); o.frequency.exponentialRampToValueAtTime(125, t + 0.45); const ol = filt('lowpass', 1400); const og = G(0); env(og, t, 0.2, 0.8, 0.12 * vol);
    const pn = pan(p0) || G(1); if (pn.pan) { pn.pan.setValueAtTime(p0, t); pn.pan.linearRampToValueAtTime(p1, t + 0.6); }
    chain([n, bp, g, pn]); chain([o, ol, og, pn]); pn.connect(sfxBus); const rs = G(0.3); pn.connect(rs); rs.connect(verbIn); };
  // thunder: optional sharp crack, then long rolling rumble (several swells), synced to lightning by the caller's delay
  A.thunder = (delay = 1, inten = 1, p = 0) => { const t = ctx.currentTime + Math.max(0, delay); const D = 3.5 + inten * 3; hold = t + D + 1;
    if (inten > 0.65) { const c = nsrc(t, 0.4), hp = filt('highpass', 1200); const cg = G(0); env(cg, t, 0.002, 0.3, 0.35 * inten); chain([c, hp, cg]); out(cg, sfxBus, p, 0.5); }
    const n = nsrc(t, D, true), lp = filt('lowpass', 420, 0.8); lp.frequency.setValueAtTime(500 * (0.5 + inten), t); lp.frequency.exponentialRampToValueAtTime(70, t + D); const g = G(0);
    g.gain.setValueAtTime(0.0001, t); let tt = t; const sw = 3 + Math.floor(Math.random() * 3); for (let i = 0; i < sw; i++) { const pk = (0.9 - i * 0.12) * inten * (0.6 + Math.random() * 0.4); tt += 0.12 + Math.random() * (D / sw) * 0.7; g.gain.linearRampToValueAtTime(pk, tt); tt += 0.25 + Math.random() * 0.5; g.gain.linearRampToValueAtTime(pk * 0.35, tt); }
    g.gain.linearRampToValueAtTime(0.0001, t + D); chain([n, lp, g]); out(g, sfxBus, p * 0.6, 0.8);
    const s = osc('sine', 38, t, D * 0.6); s.frequency.exponentialRampToValueAtTime(26, t + D * 0.6); const sg = G(0); env(sg, t + 0.05, 0.3, D * 0.5, 0.25 * inten); chain([s, sg, sfxBus]); hold = 0; };
  A.lock = () => { if (!gate('lock', 120)) return; if (aeonPlay(ctx, 'missile_lock', { vol: 0.7, dest: sfxBus, vary: true })) return; const t = ctx.currentTime; for (let i = 0; i < 2; i++) { const o = osc('sine', 1500, t + i * 0.085, 0.07); const g = G(0); env(g, t + i * 0.085, 0.002, 0.06, 0.16); chain([o, g]); out(g, sfxBus, 0, 0.1); } };
  // enemy / AA lock-on warning: fast high double chirp (distinct from the player's own lock tone)
  A.lockWarn = () => { const r = aeonWarn(ctx, sfxBus, { key: 'missile_warn', vol: 0.2, rate: 0.9, gap: 0.95 }); if (r || r === false) return; if (!warnGate(ctx, 0.95)) return; const t = ctx.currentTime; const o = osc('sine', 280, t, 0.16); o.frequency.exponentialRampToValueAtTime(220, t + 0.16); const lp = filt('lowpass', 1400); const g = G(0); env(g, t, 0.004, 0.15, 0.08); chain([o, lp, g]); out(g, sfxBus); };
  // flak burst: sharp crack + chesty thump + debris hiss, panned/distance-scaled
  A.flak = (vol = 1, p = 0) => { if (vol < 0.04 || !gate('flak', 35)) return; if (aeonPlay(ctx, 'explode_sm', { vol: vol * 0.55, pan: p, dest: sfxBus, vary: true, rate: 1.08 })) return; const t = ctx.currentTime;
    const s = osc('sine', 130, t, 0.32); s.frequency.exponentialRampToValueAtTime(36, t + 0.24); const sg = G(0); env(sg, t, 0.002, 0.28, 0.55 * vol); chain([s, sg]); out(sg, sfxBus, p * 0.5);
    const n = nsrc(t, 0.28), bp = filt('bandpass', 1100, 1.3); bp.frequency.setValueAtTime(1500, t); bp.frequency.exponentialRampToValueAtTime(220, t + 0.24); const g = G(0); env(g, t, 0.001, 0.24, 0.32 * vol); chain([n, bp, g]); out(g, sfxBus, p, 0.3);
    const c = osc('sine', 2400, t, 0.02); const cg = G(0); env(cg, t, 0.0004, 0.016, 0.16 * vol); chain([c, cg]); out(cg, sfxBus, p); };
  A.flakLaunch = (vol = 1, p = 0) => { if (vol < 0.05 || !gate('flakl', 120)) return; if (aeonPlay(ctx, 'shot_e', { vol: vol * 0.5, pan: p, dest: sfxBus, vary: true, rate: 0.92 })) return; const t = ctx.currentTime;
    for (let i = 0; i < 3; i++) { const tt = t + i * 0.06; const s = osc('triangle', 210, tt, 0.12); s.frequency.exponentialRampToValueAtTime(70, tt + 0.1); const g = G(0); env(g, tt, 0.001, 0.1, 0.22 * vol); chain([s, g]); out(g, sfxBus, p, 0.2); } };
  // boss alarm: original two-tone klaxon sweep, 3 cycles
  A.bossAlarm = () => { if (!gate('boss', 3000)) return; if (aeonPlay(ctx, 'boss_alarm', { vol: 0.38, dest: sfxBus, vary: false, rate: 0.95 })) return; const t = ctx.currentTime; hold = t + 3.2;
    for (let i = 0; i < 2; i++) { const tt = t + i * 1.15; const o = osc('sine', 220, tt, 0.9), o2 = osc('triangle', 330, tt, 0.9); o.frequency.linearRampToValueAtTime(280, tt + 0.7); o2.frequency.linearRampToValueAtTime(247, tt + 0.7);
      const lp = filt('lowpass', 900, 0.8); const g = G(0); g.gain.setValueAtTime(0.0001, tt); g.gain.linearRampToValueAtTime(0.07, tt + 0.06); g.gain.setValueAtTime(0.07, tt + 0.55); g.gain.exponentialRampToValueAtTime(0.0001, tt + 0.85); o.connect(lp); o2.connect(lp); lp.connect(g); out(g, sfxBus, 0, 0.4); }
    const s = osc('sine', 48, t, 2.2); const sg = G(0); env(sg, t, 0.4, 1.8, 0.18); chain([s, sg, sfxBus]); hold = 0; };
  A.tick = () => { if (!gate('tick', 190)) return; if (aeonPlay(ctx, 'hit_tick', { vol: 0.55, dest: sfxBus, vary: true })) return; const t = ctx.currentTime; const o = osc('square', 2100, t, 0.04); const g = G(0); env(g, t, 0.001, 0.03, 0.05); chain([o, g]); out(g, sfxBus); };
  A.warn = (urgent = true) => { const gap = urgent ? 1.0 : 1.4; const r = aeonWarn(ctx, sfxBus, { key: 'missile_warn', vol: urgent ? 0.2 : 0.14, rate: urgent ? 0.92 : 0.86, gap }); if (r || r === false) return; if (!warnGate(ctx, gap)) return; const t = ctx.currentTime;
    const o = osc('sine', urgent ? 300 : 240, t, 0.18); o.frequency.exponentialRampToValueAtTime(urgent ? 240 : 200, t + 0.16); const lp = filt('lowpass', 1200); const g = G(0); env(g, t, 0.004, 0.16, 0.09); chain([o, lp, g]); out(g, sfxBus); };
  A.click = () => { if (!gate('click', 40)) return; if (aeonPlay(ctx, 'ui_click', { vol: 0.7, dest: sfxBus, vary: true })) return; const t = ctx.currentTime; const o = osc('sine', 1500, t, 0.05); o.frequency.exponentialRampToValueAtTime(750, t + 0.035); const g = G(0); env(g, t, 0.001, 0.04, 0.12); chain([o, g]); out(g, sfxBus); };
  A.gate = () => { const t = ctx.currentTime; [0, 7, 12, 19].forEach((s, i) => { const o = osc('triangle', mtof(79 + s), t + i * 0.05, 0.4); const g = G(0); env(g, t + i * 0.05, 0.004, 0.35, 0.12); chain([o, g]); out(g, sfxBus, 0, 0.5); });
    const n = nsrc(t, 0.5), bp = filt('bandpass', 4000, 2); bp.frequency.exponentialRampToValueAtTime(9000, t + 0.4); const ng = G(0); env(ng, t, 0.05, 0.35, 0.08); chain([n, bp, ng]); out(ng, sfxBus, 0, 0.4); };
  A.whoosh = (vol = 1) => { if (aeonPlay(ctx, 'whoosh', { vol: 0.75 * (vol || 1), dest: sfxBus, vary: true })) return; const t = ctx.currentTime; const n = nsrc(t, 1.2), bp = filt('bandpass', 300, 1.2); bp.frequency.setValueAtTime(300, t); bp.frequency.exponentialRampToValueAtTime(3000, t + 0.7); const g = G(0); env(g, t, 0.5, 0.6, 0.35 * vol); chain([n, bp, g]); out(g, sfxBus, 0, 0.3); };
  // v28: procedural mechanical one-shots for the lift assembly (servos, clanks, hiss, grind). No film libraries.
  A.mech = (kind = 'clank', vol = 1) => {
    const v = Math.max(0.05, vol || 1);
    if (!gate('mech_' + kind, kind === 'clank' ? 45 : kind === 'servo' ? 90 : 70)) return;
    const t = ctx.currentTime;
    if (kind === 'clank') {
      const n = nsrc(t, 0.2), bp = filt('bandpass', 1900, 3.5); const g = G(0); env(g, t, 0.001, 0.05, 0.2 * v); chain([n, bp, g]); out(g, sfxBus, 0, 0.35);
      const o = osc('triangle', 380 + Math.random() * 80, t, 0.14); o.frequency.exponentialRampToValueAtTime(120, t + 0.09);
      const g2 = G(0); env(g2, t, 0.001, 0.07, 0.22 * v); chain([o, g2]); out(g2, sfxBus, 0, 0.3);
    } else if (kind === 'servo') {
      const o = osc('sawtooth', 220, t, 0.45); o.frequency.setValueAtTime(180, t); o.frequency.linearRampToValueAtTime(520, t + 0.28); o.frequency.linearRampToValueAtTime(240, t + 0.42);
      const bp = filt('bandpass', 400, 2.2); const g = G(0); env(g, t, 0.02, 0.28, 0.14 * v); chain([o, bp, g]); out(g, sfxBus, 0, 0.2);
      const n = nsrc(t, 0.45), hp = filt('highpass', 1800, 0.7); const g2 = G(0); env(g2, t, 0.03, 0.25, 0.08 * v); chain([n, hp, g2]); out(g2, sfxBus, 0, 0.15);
    } else if (kind === 'hiss') {
      const n = nsrc(t, 0.7), bp = filt('bandpass', 2800, 0.9); const g = G(0); env(g, t, 0.06, 0.35, 0.16 * v); chain([n, bp, g]); out(g, sfxBus, 0, 0.2);
    } else if (kind === 'grind') {
      const n = nsrc(t, 0.55), bp = filt('bandpass', 700, 1.4); bp.frequency.exponentialRampToValueAtTime(1400, t + 0.4);
      const g = G(0); env(g, t, 0.04, 0.3, 0.2 * v); chain([n, bp, g]); out(g, sfxBus, 0, 0.25);
      const o = osc('square', 70, t, 0.5); const g2 = G(0); env(g2, t, 0.02, 0.3, 0.08 * v); chain([o, g2]); out(g2, sfxBus, 0, 0.2);
    } else if (kind === 'hydraulic') {
      const o = osc('sine', 90, t, 0.5); o.frequency.linearRampToValueAtTime(55, t + 0.4);
      const g = G(0); env(g, t, 0.04, 0.28, 0.18 * v); chain([o, g]); out(g, sfxBus, 0, 0.25);
      const n = nsrc(t, 0.5), bp = filt('bandpass', 900, 1.1); const g2 = G(0); env(g2, t, 0.05, 0.25, 0.1 * v); chain([n, bp, g2]); out(g2, sfxBus, 0, 0.18);
    }
  };
  // v20: ship <-> light-cycle transform (remix of Aeon wall/whoosh cues + procedural servo sweep and latches)
  A.transform = (toBike = true) => { const t = ctx.currentTime;
    aeonPlay(ctx, 'wall_derez', { vol: 0.28, dest: sfxBus, vary: true, rate: toBike ? 1.3 : 1.55 });
    aeonPlay(ctx, 'whoosh', { vol: 0.42, dest: sfxBus, vary: true, rate: toBike ? 0.82 : 1.25 });
    const o = osc('sawtooth', toBike ? 560 : 150, t, 0.5); o.frequency.exponentialRampToValueAtTime(toBike ? 130 : 620, t + 0.42); const bp = filt('bandpass', 900, 3); bp.frequency.exponentialRampToValueAtTime(toBike ? 420 : 2300, t + 0.42); const og = G(0); env(og, t, 0.02, 0.42, 0.08); chain([o, bp, og]); out(og, sfxBus, 0, 0.2);
    for (let i = 0; i < 3; i++) { const tt = t + 0.07 + i * 0.12; const n = nsrc(tt, 0.05), f = filt('bandpass', (toBike ? 2600 - i * 450 : 1700 + i * 450), 4); const g = G(0); env(g, tt, 0.001, 0.045, 0.2); chain([n, f, g]); out(g, sfxBus, (i - 1) * 0.3, 0.15); }
    const s = osc('sine', toBike ? 95 : 75, t + 0.38, 0.3); s.frequency.exponentialRampToValueAtTime(42, t + 0.62); const sg = G(0); env(sg, t + 0.38, 0.005, 0.25, 0.35); chain([s, sg, sfxBus]); };
  // v21 bike drift: procedural tyre screech (band-passed noise + wobbling squeal), retriggered while sliding; exit boost sweep
  A.drift = (k = 1) => { const t = ctx.currentTime; const d = 0.62; k = Math.max(0.2, Math.min(1, k));
    const n = nsrc(t, d), bp = filt('bandpass', 1900 + Math.random() * 500, 7); bp.frequency.linearRampToValueAtTime(1500 + Math.random() * 400, t + d); const g = G(0); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.16 * k, t + 0.05); g.gain.setValueAtTime(0.16 * k, t + d - 0.15); g.gain.linearRampToValueAtTime(0.0001, t + d); chain([n, bp, g]); out(g, sfxBus, 0, 0.08);
    const o = osc('square', 1150 + Math.random() * 120, t, d); const lfo = osc('sine', 13, t, d), lg = G(60); chain([lfo, lg, o.frequency]); const lp = filt('lowpass', 2600), og = G(0); og.gain.setValueAtTime(0.0001, t); og.gain.linearRampToValueAtTime(0.022 * k, t + 0.06); og.gain.setValueAtTime(0.022 * k, t + d - 0.15); og.gain.linearRampToValueAtTime(0.0001, t + d); chain([o, lp, og]); out(og, sfxBus); };
  A.driftBoost = (k = 1) => { const t = ctx.currentTime; const o = osc('sawtooth', 160, t, 0.5); o.frequency.exponentialRampToValueAtTime(900, t + 0.35); const bp = filt('bandpass', 700, 2); bp.frequency.exponentialRampToValueAtTime(3200, t + 0.35); const og = G(0); env(og, t, 0.02, 0.4, 0.12 * k); chain([o, bp, og]); out(og, sfxBus, 0, 0.12);
    const n = nsrc(t, 0.5), hp = filt('highpass', 1200); const ng = G(0); env(ng, t, 0.01, 0.35, 0.12 * k); chain([n, hp, ng]); out(ng, sfxBus); };
  A.shieldBreak = (k = 1) => { const t = ctx.currentTime; const n = nsrc(t, 0.7), bp = filt('bandpass', 2600, 1.2); bp.frequency.exponentialRampToValueAtTime(500, t + 0.6); const ng = G(0); env(ng, t, 0.004, 0.6, 0.22 * k); chain([n, bp, ng]); out(ng, sfxBus);
    const o = osc('square', 880, t, 0.55); o.frequency.exponentialRampToValueAtTime(110, t + 0.5); const lp = filt('lowpass', 2400); const og = G(0); env(og, t, 0.005, 0.5, 0.07 * k); chain([o, lp, og]); out(og, sfxBus); };
  A.shieldUp = (k = 1) => { const t = ctx.currentTime; const o = osc('triangle', 300, t, 0.45); o.frequency.exponentialRampToValueAtTime(1200, t + 0.4); const og = G(0); env(og, t, 0.03, 0.4, 0.07 * k); chain([o, og]); out(og, sfxBus); };
  A.repair = (k = 1) => { const t = ctx.currentTime; const o = osc('triangle', 420, t, 0.55); o.frequency.exponentialRampToValueAtTime(920, t + 0.28); o.frequency.exponentialRampToValueAtTime(1240, t + 0.48); const og = G(0); env(og, t, 0.02, 0.45, 0.08 * k); chain([o, og]); out(og, sfxBus);
    const o2 = osc('sine', 240, t, 0.4); o2.frequency.exponentialRampToValueAtTime(480, t + 0.35); const g2 = G(0); env(g2, t, 0.03, 0.3, 0.06 * k); chain([o2, g2]); out(g2, sfxBus); };
  A.boost = () => { if (aeonPlay(ctx, 'boost', { vol: 0.8, dest: sfxBus, vary: true })) return; const t = ctx.currentTime; const n = nsrc(t, 1), bp = filt('bandpass', 400, 2); bp.frequency.setValueAtTime(400, t); bp.frequency.exponentialRampToValueAtTime(5000, t + 0.5); const g = G(0); env(g, t, 0.15, 0.5, 0.4); chain([n, bp, g]); out(g, sfxBus, 0, 0.25);
    const o = osc('sawtooth', 90, t, 0.8); o.frequency.exponentialRampToValueAtTime(420, t + 0.5); const og = G(0); env(og, t, 0.1, 0.5, 0.12); const lp = filt('lowpass', 1500); chain([o, lp, og]); out(og, sfxBus);
    const s = osc('sine', 60, t, 0.6); s.frequency.exponentialRampToValueAtTime(30, t + 0.5); const sg = G(0); env(sg, t, 0.01, 0.5, 0.35); chain([s, sg, sfxBus]); };
  // victory / defeat now live in the music engine (see A.victory / A.defeat below)

  // ======================= MUSIC v8: original "GRID"-style electro-orchestral score =======================
  // Cheap persistent synth voices (bass, arp, lead, gated pad, kick, snare/clap, hats) are driven by automation only;
  // orchestral layers (strings, brass, horns, choir, taiko, timpani, impacts) are one-shot and swept.
  const M = { song: 'menu', bar: 0, on: false, combat: false, boss: false, lvl: 0, rise: false, hit: false, down: false };
  function duckMusic(to, rec) { const t = ctx.currentTime; musicBus.gain.cancelScheduledValues(t); musicBus.gain.setValueAtTime(musicBus.gain.value, t); musicBus.gain.linearRampToValueAtTime(musicVol() * to, t + 0.02); musicBus.gain.linearRampToValueAtTime(musicVol(), t + rec); }
  function pump(t, beat, depth = 0.65) { scBus.gain.setValueAtTime(1 - depth, t); scBus.gain.setTargetAtTime(1, t + 0.012, beat * 0.2); }
  const clamp1 = (x, a, b) => Math.max(a, Math.min(b, x));
  const vc = (base, x) => base + (((x - base) % 12) + 12) % 12;          // voice pitch class x in [base, base+11]
  const bassRoot = pc => 31 + (((pc - 31) % 12) + 12) % 12;              // G1..F#2
  const T = (p, v, t, tau) => p.setTargetAtTime(v, t, tau);
  function satCurve(k) { const n = 1024, c = new Float32Array(n), d = Math.tanh(k); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.tanh(k * x) / d; } return c; }

  // ---------- persistent voices ----------
  const SY = { on: false };
  function buildSynths() { if (SY.on) return; SY.on = true; const k0 = keepAll; keepAll = true; const t = ctx.currentTime + 0.01; const srcs = [], nodes = [];
    const O = (type, f, det = 0) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = det; o.start(t); srcs.push(o); nodes.push(o); return o; };
    const Nn = n => (nodes.push(n), n);
    const noise = ctx.createBufferSource(); noise.buffer = nb; noise.loop = true; noise.start(t); srcs.push(noise); nodes.push(noise);
    // BASS: detuned saws + sub-octave square through a resonant low-pass with per-note envelope, plus a sine sub
    const bass = { o: [], lp: Nn(filt('lowpass', 200, lite ? 3 : 5.5)), vca: Nn(G(0)), sub: O('sine', 40), subG: Nn(G(0)) };
    (lite ? [['sawtooth', 1, 0], ['square', 1, 0]] : [['sawtooth', 1, -12], ['sawtooth', 1, 12], ['square', 1, 0]]).forEach(([ty, r, d]) => { const o = O(ty, 60, d), g = Nn(G(ty === 'square' ? 0.3 : 0.5)); o.connect(g); g.connect(bass.lp); bass.o.push([o, r]); });
    bass.lp.connect(bass.vca); bass.vca.connect(scBus); bass.sub.connect(bass.subG); bass.subG.connect(scBus);
    // ARP pluck: square + octave saw, plucky filter, auto-panned, into the ping-pong delay bus
    const arpV = { o: [], lp: Nn(filt('lowpass', 2000, 4)), vca: Nn(G(0)), pn: Nn(pan(0) || G(1)) };
    (lite ? [['square', 1, 0]] : [['square', 1, 0], ['sawtooth', 2, 7]]).forEach(([ty, r, d]) => { const o = O(ty, 220, d), g = Nn(G(0.5)); o.connect(g); g.connect(arpV.lp); arpV.o.push([o, r]); });
    arpV.lp.connect(arpV.vca); arpV.vca.connect(arpV.pn); arpV.pn.connect(arpFx);
    // LEAD: supersaw-ish (3 saws + sub square), portamento and delayed vibrato
    const leadV = { o: [], lp: Nn(filt('lowpass', 2400, 1.6)), vca: Nn(G(0)), lfo: O('sine', 5.4), lfoG: Nn(G(0)) }; leadV.lfo.connect(leadV.lfoG);
    (lite ? [0] : [-14, 0, 14]).forEach(d => { const o = O('sawtooth', 440, d), g = Nn(G(0.42)); leadV.lfoG.connect(o.detune); o.connect(g); g.connect(leadV.lp); leadV.o.push([o, 1]); });
    if (!lite) { const o = O('square', 220), g = Nn(G(0.22)); o.connect(g); g.connect(leadV.lp); leadV.o.push([o, 0.5]); }
    leadV.lp.connect(leadV.vca); leadV.vca.connect(leadFx);
    // PAD: 4-note poly, two detuned saws per note spread L/R (stereo width) → trance-gate VCA
    const padV = { notes: [], lp: Nn(filt('lowpass', 1200, 0.9)), vca: Nn(G(0)) };
    const pl = Nn(pan(-0.6) || G(1)), pr = Nn(pan(0.6) || G(1)); pl.connect(padV.lp); pr.connect(padV.lp);
    for (let i = 0; i < (lite ? 3 : 4); i++) padV.notes.push((lite ? [[-8, padV.lp]] : [[-11, pl], [11, pr]]).map(([d, dst]) => { const o = O('sawtooth', 220, d), g = Nn(G(0.2)); o.connect(g); g.connect(dst); return o; }));
    padV.lp.connect(padV.vca); padV.vca.connect(strFx);
    // DRUMS: saturated sine kick with pitch envelope + click; snare / clap / hats share one looping noise source
    const kick = { o: O('sine', 50), sh: Nn(ctx.createWaveShaper()), vca: Nn(G(0)), cl: Nn(filt('highpass', 2500)), clG: Nn(G(0)) };
    kick.sh.curve = satCurve(2.4); kick.o.connect(kick.sh); kick.sh.connect(kick.vca); kick.vca.connect(drumBus); noise.connect(kick.cl); kick.cl.connect(kick.clG); kick.clG.connect(drumBus);
    const sn = { bp: Nn(filt('bandpass', 1900, 0.8)), vca: Nn(G(0)), body: O('triangle', 185), bG: Nn(G(0)), cbp: Nn(filt('bandpass', 1150, 1.4)), cG: Nn(G(0)), rv: Nn(G(0.45)) };
    noise.connect(sn.bp); sn.bp.connect(sn.vca); sn.vca.connect(drumBus); sn.body.connect(sn.bG); sn.bG.connect(drumBus);
    noise.connect(sn.cbp); sn.cbp.connect(sn.cG); sn.cG.connect(drumBus); sn.vca.connect(sn.rv); sn.cG.connect(sn.rv); sn.rv.connect(verbIn);
    const ht = { hp: Nn(filt('highpass', 7500, 0.7)), vca: Nn(G(0)), pn: Nn(pan(0) || G(1)) }; noise.connect(ht.hp); ht.hp.connect(ht.vca); ht.vca.connect(ht.pn); ht.pn.connect(drumBus);
    // SUB 808: sine (+ a little triangle) with a parallel saturated, high-passed copy → harmonics keep it audible on phone speakers
    const s808 = { o: O('sine', 40), tr: O('triangle', 40), vca: Nn(G(0)), tg: Nn(G(0.1)), pre: Nn(G(2.6)), sh: Nn(ctx.createWaveShaper()), hp: Nn(filt('highpass', 110, 0.7)), hg: Nn(G(0.62)) };
    s808.sh.curve = satCurve(4.5); s808.o.connect(s808.vca); s808.tr.connect(s808.tg); s808.tg.connect(s808.vca); s808.vca.connect(scBus); s808.vca.connect(s808.pre); s808.pre.connect(s808.sh); s808.sh.connect(s808.hp); s808.hp.connect(s808.hg); s808.hg.connect(scBus);
    // DRONE: long sustained contrabass / low-brass bed (detuned saw stack + 5th + sub sine), slow filter swells, glides between chords
    const drone = { o: [], lp: Nn(filt('lowpass', 180, 1.1)), vca: Nn(G(0)), dr: Nn(G(0.22)) };
    (lite ? [['sine', 0, 0, 0.8], ['sawtooth', 12, -7, 0.3], ['sawtooth', 12, 7, 0.3]] : [['sine', 0, 0, 0.9], ['sawtooth', 12, -9, 0.22], ['sawtooth', 12, 9, 0.22], ['sawtooth', 24, -6, 0.16], ['sawtooth', 24, 6, 0.16], ['sawtooth', 19, 0, 0.12]]).forEach(([ty, off, d, gv]) => { const o = O(ty, 55, d), g = Nn(G(gv)); o.connect(g); g.connect(drone.lp); drone.o.push([o, off]); });
    drone.lp.connect(drone.vca); drone.vca.connect(musicBus); drone.vca.connect(drone.dr); drone.dr.connect(verbIn);
    keepAll = k0;
    Object.assign(SY, { s808, drone, srcs, nodes, bass, arpV, leadV, padV, kick, sn, ht });
    SY.gains = [s808.vca.gain, drone.vca.gain, bass.vca.gain, bass.subG.gain, arpV.vca.gain, leadV.vca.gain, leadV.lfoG.gain, padV.vca.gain, kick.vca.gain, kick.clG.gain, sn.vca.gain, sn.bG.gain, sn.cG.gain, ht.vca.gain];
    SY.params = [drone.lp.frequency, bass.lp.frequency, arpV.lp.frequency, leadV.lp.frequency, padV.lp.frequency, kick.o.frequency, sn.body.frequency, ...srcs.filter(s => s.frequency).map(s => s.frequency)];
    if (arpV.pn.pan) SY.params.push(arpV.pn.pan); if (ht.pn.pan) SY.params.push(ht.pn.pan); }
  function destroySynths() { if (!SY.on) return; SY.on = false; const t = ctx.currentTime; SY.gains.forEach(g => { g.cancelScheduledValues(t); T(g, 0, t, 0.03); });
    SY.srcs.forEach(s => { try { s.stop(t + 0.3); } catch (e) { } }); const ns = SY.nodes; setTimeout(() => ns.forEach(n => { try { n.disconnect(); } catch (e) { } }), 600); }
  // hard cut: cancel everything scheduled in the future (pending one-shots never start; voices release); ringing tails continue
  function musicCut() { const t = ctx.currentTime;
    for (const [s, st] of MQ) if (st > t + 0.004) { try { s.stop(t); } catch (e) { } } MQ.length = 0;
    if (SY.on) { SY.gains.forEach(g => { g.cancelScheduledValues(t); T(g, 0, t, 0.04); }); SY.params.forEach(p => p.cancelScheduledValues(t)); }
    scBus.gain.cancelScheduledValues(t); T(scBus.gain, 1, t, 0.02); }

  // ---------- voice players ----------
  function vBass(t, m, dur, v, cut = 0.5, acc = 0) { const B = SY.bass, f = mtof(m); for (const [o, r] of B.o) o.frequency.setValueAtTime(f * r, t); B.sub.frequency.setValueAtTime(f > 88 ? f * 0.5 : f, t);
    B.lp.frequency.setValueAtTime(220 + 3400 * cut * cut + 900 * acc, t); T(B.lp.frequency, 140 + 420 * cut, t + 0.003, Math.max(0.025, dur * 0.32));
    T(B.vca.gain, (0.12 + 0.03 * acc) * v, t, 0.0015); T(B.vca.gain, 0, t + dur * 0.8, 0.012); T(B.subG.gain, 0.12 * v, t, 0.003); T(B.subG.gain, 0, t + dur * 0.82, 0.018); }
  function vArp(t, m, dur, v, p = 0, bright = 0.5) { const V = SY.arpV, f = mtof(m); for (const [o, r] of V.o) o.frequency.setValueAtTime(f * r, t); if (V.pn.pan) V.pn.pan.setValueAtTime(p, t);
    V.lp.frequency.setValueAtTime(1800 + 3600 * bright, t); T(V.lp.frequency, 450, t + 0.002, dur * 0.4); T(V.vca.gain, 0.28 * v, t, 0.001); T(V.vca.gain, 0, t + 0.012, dur * 0.42); }
  function vLead(t, m, dur, v) { const V = SY.leadV, f = mtof(m); for (const [o, r] of V.o) T(o.frequency, f * r, t, 0.016);
    T(V.lp.frequency, 1500 + 1700 * v, t, 0.012); T(V.lp.frequency, 1000 + 500 * v, t + 0.12, 0.35); T(V.vca.gain, 0.13 * v, t, 0.006); T(V.vca.gain, 0, t + dur, 0.05);
    T(V.lfoG.gain, 0, t, 0.01); if (dur > 0.35) T(V.lfoG.gain, 16, t + 0.22, 0.25); }
  function vPad(t, notes) { SY.padV.notes.forEach((pair, i) => { const m = notes[Math.min(i, notes.length - 1)]; pair.forEach(o => T(o.frequency, mtof(m), t, 0.006)); }); }
  function vPadGate(t, b16, pat, lvl, cut, until = 16) { const V = SY.padV; T(V.lp.frequency, cut, t, 0.05);
    if (lvl < 0.02) { T(V.vca.gain, 0, t, 0.05); return; }
    for (let i = 0; i < until; i++) { const tt = t + i * b16; if (pat[i]) { T(V.vca.gain, 0.38 * lvl, tt, 0.003); T(V.vca.gain, 0.03 * lvl, tt + b16 * 0.55, 0.014); } }
    if (until < 16) T(V.vca.gain, 0, t + until * b16, 0.01); }
  function vPadSwell(t, dur, lvl, cut) { const V = SY.padV; T(V.lp.frequency, cut, t, dur * 0.4); T(V.vca.gain, 0.3 * lvl, t, dur * 0.35); }
  const subRoot = pc => 26 + (((pc - 26) % 12) + 12) % 12;                // D1..C#2 (≈37–69 Hz): the real sub register
  // 808-style sub: quick pitch drop into the note, long sustain, parallel saturation for small speakers
  function v808(t, m, dur, v = 1) { const S = SY.s808, f = mtof(m); for (const o of [S.o, S.tr]) { o.frequency.setValueAtTime(f * 1.5, t); T(o.frequency, f, t, 0.022); }
    T(S.vca.gain, 0.3 * v, t, 0.004); T(S.vca.gain, 0.19 * v, t + 0.06, Math.max(0.1, dur * 0.5)); T(S.vca.gain, 0, t + dur * 0.92, 0.04); }
  function vDrone(t, pc, lvl, cut, tau = 0.6) { const D = SY.drone, r = subRoot(pc); for (const [o, off] of D.o) T(o.frequency, mtof(r + off), t, tau * 0.5);
    T(D.lp.frequency, cut, t, tau); T(D.vca.gain, 0.17 * lvl, t, tau); }
  function kick(t, v = 1) { const K = SY.kick; K.o.frequency.setValueAtTime(175, t); K.o.frequency.exponentialRampToValueAtTime(58, t + 0.05); K.o.frequency.exponentialRampToValueAtTime(48, t + 0.3);
    T(K.vca.gain, 0.36 * v, t, 0.0008); T(K.vca.gain, 0, t + 0.05, 0.085); T(K.clG.gain, 0.2 * v, t, 0.0002); T(K.clG.gain, 0, t + 0.003, 0.005); }
  function snare(t, v = 1, clap = true) { const S = SY.sn; T(S.vca.gain, 0.6 * v, t, 0.0005); T(S.vca.gain, 0, t + 0.01, 0.06);
    S.body.frequency.setValueAtTime(205, t); S.body.frequency.exponentialRampToValueAtTime(150, t + 0.08); T(S.bG.gain, 0.5 * v, t, 0.0005); T(S.bG.gain, 0, t + 0.006, 0.035);
    if (clap) { const g = S.cG.gain, c = 0.75 * v; T(g, c, t, 0.0003); T(g, 0.04, t + 0.006, 0.003); T(g, c, t + 0.011, 0.0003); T(g, 0.04, t + 0.017, 0.003); T(g, c * 1.1, t + 0.023, 0.0003); T(g, 0, t + 0.03, 0.055); } }
  function hat(t, open, v = 1, p = 0) { const H = SY.ht; if (H.pn.pan) H.pn.pan.setValueAtTime(p, t); T(H.vca.gain, (open ? 0.22 : 0.18) * v, t, 0.0004); T(H.vca.gain, 0, t + 0.004, open ? 0.075 : 0.014); }

  // ---------- one-shot orchestral instruments ----------
  function boom(t, v = 1) { const h0 = hold; hold = Math.max(hold, t + 1.9); const o = osc('sine', 75, t, 1.4); o.frequency.exponentialRampToValueAtTime(34, t + 1.0); const g = G(0); env(g, t, 0.004, 1.3, 0.9 * v); chain([o, g, boomFx]);
    const n = nsrc(t, 0.6, true), lp = filt('lowpass', 900, 1); lp.frequency.exponentialRampToValueAtTime(120, t + 0.5); const ng = G(0); env(ng, t, 0.003, 0.5, 0.8 * v); chain([n, lp, ng, boomFx]); hold = h0; }
  function sub(t, m, dur, v = 1) { const h0 = hold; hold = Math.max(hold, t + dur + 0.6); const o = osc('sine', mtof(m) * 1.5, t, dur); o.frequency.exponentialRampToValueAtTime(mtof(m), t + 0.05); const g = G(0); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.11 * v, t + 0.02); g.gain.setTargetAtTime(0.0001, t + dur * 0.55, dur * 0.18); chain([o, g, scBus]); hold = h0; }
  // low string section (cello/bass + violas): detuned saws, swelling filter
  const SPAN = [0, -0.55, 0.55, -0.3, 0.3];
  function strings(t, dur, notes, v = 1, bright = 0.5) { const h0 = hold; hold = Math.max(hold, t + dur + 2); const det = lite ? [-7, 7] : [-12, 0, 12];
    notes.forEach((m, ni) => { const lp = filt('lowpass', 900 + bright * 1600, 0.6); lp.frequency.setValueAtTime(300 + bright * 500, t); lp.frequency.linearRampToValueAtTime(700 + bright * 1900, t + dur * 0.7); const g = G(0);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.062 * v, t + Math.min(1.8, dur * 0.5)); g.gain.setValueAtTime(0.062 * v, t + dur - 0.05); g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.9);
      det.forEach(dc => { const o = osc('sawtooth', mtof(m), t, dur + 1); o.detune.value = dc + (Math.random() - .5) * 4; o.connect(lp); }); lp.connect(g); out(g, strFx, lite ? 0 : SPAN[ni % 5]); }); hold = h0; }
  // analog brass stab: detuned saws, pitch scoop, fast filter blat
  function brass(t, notes, dur, v = 1, dest = brassFx) { const lp = filt('lowpass', 400, 1.8); lp.frequency.setValueAtTime(300, t); lp.frequency.linearRampToValueAtTime(3300, t + 0.04); lp.frequency.exponentialRampToValueAtTime(1100, t + 0.05 + dur * 0.7);
    const g = G(0); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.1 * v, t + 0.015); g.gain.setTargetAtTime(0.065 * v, t + 0.05, 0.08); g.gain.setTargetAtTime(0.0001, t + dur, 0.1); const h0 = hold; hold = Math.max(hold, t + dur + 1.2);
    (lite ? notes : notes.concat([Math.min(...notes) - 12])).forEach(m => (lite ? [0] : [-9, 9]).forEach(dc => { const o = osc('sawtooth', mtof(m), t, dur + 0.7); o.detune.setValueAtTime(dc - 45, t); o.detune.linearRampToValueAtTime(dc, t + 0.05); o.connect(lp); })); lp.connect(g); g.connect(dest); hold = h0; }
  // low brass braam: root/octave/fifth saw stack + sub; att = swell time (slow crescendo or punchy)
  function braam(t, m, dur, v = 1, att = 0.4) { const h0 = hold; hold = Math.max(hold, t + dur + 2.5); const lp = filt('lowpass', 160, 2.4); lp.frequency.setValueAtTime(140, t); lp.frequency.exponentialRampToValueAtTime(lite ? 900 : 1400, t + Math.max(att, dur * 0.45)); lp.frequency.exponentialRampToValueAtTime(220, t + dur + 0.8);
    const g = G(0); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.11 * v, t + att); g.gain.setTargetAtTime(0.0001, t + dur, 0.3);
    (lite ? [[0, 0], [12, 4]] : [[-12, -7], [-12, 7], [0, -10], [0, 10], [12, -6], [12, 6], [7, 0], [19, 3]]).forEach(([o, dc]) => { const s = osc('sawtooth', mtof(m + o), t, dur + 1.4); s.detune.setValueAtTime(dc - 30, t); s.detune.linearRampToValueAtTime(dc, t + 0.3); s.connect(lp); });
    const sb = osc('sine', mtof(m - 12), t, dur + 1.4), sg = G(0.5); sb.connect(sg); sg.connect(lp); lp.connect(g); g.connect(brassFx); hold = h0; }
  function horn(t, m, dur, v = 1) { const h0 = hold; hold = Math.max(hold, t + dur + 1.8); const lp = filt('lowpass', 700, 1.1); lp.frequency.setValueAtTime(600, t); lp.frequency.linearRampToValueAtTime(1300 + 600 * v, t + 0.1); lp.frequency.linearRampToValueAtTime(1150, t + dur);
    const g = G(0); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.1 * v, t + 0.06); g.gain.setValueAtTime(0.1 * v, t + Math.max(0.07, dur - 0.06)); g.gain.setTargetAtTime(0.0001, t + dur, 0.09);
    (lite ? [0] : [-7, 7]).forEach(dc => { const o = osc('sawtooth', mtof(m), t, dur + 0.7); o.detune.setValueAtTime(dc - 25, t); o.detune.linearRampToValueAtTime(dc, t + 0.07); o.connect(lp); }); lp.connect(g); g.connect(brassFx); hold = h0; }
  function choir(t, notes, dur, v = 1) { const h0 = hold; hold = Math.max(hold, t + dur + 2.6); const g = G(0); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.17 * v, t + Math.min(1.5, dur * 0.45)); g.gain.setValueAtTime(0.17 * v, t + dur - 0.1); g.gain.linearRampToValueAtTime(0.0001, t + dur + 1.2);
    const f1 = filt('bandpass', 600, 5), f2 = filt('bandpass', 980, 7), f2g = G(0.6); f1.connect(g); f2.connect(f2g); f2g.connect(g);
    (lite ? notes.slice(0, 2) : notes.concat([notes[0] - 12])).forEach((m, i) => { const o = osc('sawtooth', mtof(m), t, dur + 1.3); o.detune.value = (i % 2 ? 6 : -6); o.connect(f1); o.connect(f2); }); g.connect(strFx); hold = h0; }
  function strOst(t, m, dur, v = 1, p = 0) { const lp = filt('lowpass', 3200, 0.8); const g = G(0); env(g, t, 0.005, dur, 0.17 * v); (lite ? [0] : [-6, 6]).forEach(dc => { const o = osc('sawtooth', mtof(m), t, dur); o.detune.value = dc; o.connect(lp); }); lp.connect(g); out(g, strFx, p); }
  function taiko(t, v = 1, mid = false) { const f0 = mid ? 190 : 105, f1 = mid ? 95 : 46; const o = osc('sine', f0, t, 0.8); o.frequency.exponentialRampToValueAtTime(f1, t + 0.18); const g = G(0); env(g, t, 0.002, mid ? 0.35 : 0.7, (mid ? 0.5 : 0.85) * v); chain([o, g, boomFx]);
    if (lite && mid) return; const n = nsrc(t, 0.25, true), lp = filt('lowpass', mid ? 1400 : 700, 1); const ng = G(0); env(ng, t, 0.001, 0.18, 0.7 * v); chain([n, lp, ng, boomFx]); }
  function timp(t, m, v = 1) { const h0 = hold; hold = Math.max(hold, t + 2.2); const f = mtof(m); const o = osc('sine', f * 1.05, t, 1.8); o.frequency.exponentialRampToValueAtTime(f, t + 0.1); const g = G(0); env(g, t, 0.003, 1.6, 0.55 * v); chain([o, g, boomFx]);
    if (!lite) { const o2 = osc('sine', f * 1.51, t, 0.9); const g2 = G(0); env(g2, t, 0.003, 0.7, 0.16 * v); chain([o2, g2, boomFx]); }
    const n = nsrc(t, 0.12, true), lp = filt('lowpass', 800, 1); const ng = G(0); env(ng, t, 0.001, 0.08, 0.6 * v); chain([n, lp, ng, boomFx]); hold = h0; }
  function timpRoll(t, dur, m, v = 1) { const N = lite ? 7 : 16; for (let i = 0; i < N; i++) { const k = i / N; const tt = t + dur * k; const f = mtof(m), o = osc('sine', f, tt, 0.5); const g = G(0); env(g, tt, 0.003, 0.4, (0.12 + 0.4 * k * k) * v); chain([o, g, boomFx]); } timp(t + dur, m, 1.1 * v); }
  function crash(t, v = 1) { const h0 = hold; hold = Math.max(hold, t + 3); const n = nsrc(t, 2.6), hp = filt('highpass', 4200, 0.6), bp = filt('peaking', 7500, 1); bp.gain.value = 6; const g = G(0); env(g, t, 0.002, 2.4, 0.13 * v); chain([n, hp, bp, g]); out(g, drumBus, 0.25, 0.45); hold = h0; }
  function snareRoll(t, dur, v = 1) { const h0 = hold; hold = Math.max(hold, t + dur + 0.6); const N = lite ? 6 : 14; for (let i = 0; i < N; i++) { const k = i / N, tt = t + dur * (1 - Math.pow(1 - k, 1.25)); const n = nsrc(tt, 0.12), bp = filt('bandpass', 2400, 0.7), g = G(0); env(g, tt, 0.001, 0.09, (0.08 + 0.3 * k) * v); chain([n, bp, g, drumBus]); } hold = h0; }
  function riser(t, dur, v = 1) { const h0 = hold; hold = Math.max(hold, t + dur + 1); const n = nsrc(t, dur), bp = filt('bandpass', 300, 2.5); bp.frequency.setValueAtTime(250, t); bp.frequency.exponentialRampToValueAtTime(7000, t + dur); const g = G(0); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.09 * v, t + dur); g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.03);
    chain([n, bp, g]); out(g, musicBus, 0, 0.4);
    if (!lite) { const o = osc('sawtooth', 110, t, dur); o.frequency.exponentialRampToValueAtTime(880, t + dur); const ol = filt('lowpass', 1800); const og = G(0); og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(0.028 * v, t + dur); og.gain.linearRampToValueAtTime(0.0001, t + dur + 0.03); chain([o, ol, og]); out(og, musicBus, 0, 0.5); } hold = h0; }
  // reverse-cymbal swell that cuts dead at the downbeat
  function revSwell(t, dur, v = 1) { const h0 = hold; hold = Math.max(hold, t + dur + 0.5); const n = nsrc(t, dur), hp = filt('highpass', 3000, 0.7); const g = G(0); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.11 * v, t + dur); g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.02); chain([n, hp, g]); out(g, musicBus, -0.2, 0.3); hold = h0; }
  function downlift(t, dur) { const h0 = hold; hold = Math.max(hold, t + dur + 1); const n = nsrc(t, dur), bp = filt('bandpass', 5000, 2); bp.frequency.exponentialRampToValueAtTime(200, t + dur); const g = G(0); env(g, t, 0.01, dur, 0.08); chain([n, bp, g]); out(g, musicBus, 0, 0.5); hold = h0; }
  function impact(t, v = 1) { const h0 = hold; hold = Math.max(hold, t + 4.6); boom(t, 1.25 * v); const n = nsrc(t, 2.8), lp = filt('lowpass', 6000); lp.frequency.exponentialRampToValueAtTime(240, t + 2.6); const g = G(0); env(g, t, 0.002, 2.6, 0.24 * v); chain([n, lp, g]); out(g, drumBus, 0, 0.8);
    const s = osc('sine', 74, t, 3.8); s.frequency.exponentialRampToValueAtTime(23, t + 3.4); const sg = G(0); env(sg, t, 0.005, 3.5, 0.62 * v); chain([s, sg, drumBus]);
    const s2 = osc('sine', 150, t, 1.8); s2.frequency.exponentialRampToValueAtTime(46, t + 1.4); const sg2 = G(0); env(sg2, t, 0.003, 1.5, 0.24 * v); chain([s2, sg2, drumBus]); hold = h0; }

  // ---------- pattern tables (16 steps) ----------
  const _ = null;
  const BASSP = {
    ost: [[0, _, 0, 0, 0, _, 0, 0, 0, _, 0, 0, 0, _, 0, 0], [0, 0, 12, 0, 0, 0, 12, 0, 0, 0, 12, 0, 0, 12, 0, 7], [0, 12, 0, 0, 12, 0, 0, 12, 0, 0, 12, 0, 7, 0, 12, 0]],
    electro: [[0, _, 0, _, 0, _, 0, _, 0, _, 0, _, 0, _, 0, 0], [_, 0, 12, 0, _, 0, 12, 0, _, 0, 12, 0, _, 0, 12, 12], [0, 0, 12, 0, 0, 0, 12, 0, 0, 0, 12, 0, 0, 12, 7, 12]],
    drive: [[0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 12, 0, 0, 0, 0, 12, 0, 0, 12, 0, 0, 7, 0, 12], [0, 12, 0, 12, 0, 12, 0, 12, 0, 12, 0, 12, 7, 12, 10, 12]] };
  const ARPP = { ost: [0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 4, 3, 2, 1, 2, 3], electro: [0, 2, 3, 2, 0, 2, 4, 2, 0, 2, 3, 2, 1, 3, 4, 3], drive: [0, 3, 1, 3, 2, 3, 1, 3, 0, 3, 1, 3, 2, 4, 2, 3] };
  const GATEP = { ost: [1, 0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 0, 1], electro: [1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1], drive: [1, 0, 1, 0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1] };
  const TAIKO = [[1, 0, 0, 0, 0, 0, 2, 0, 1, 0, 0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 2, 0, 0, 0, 0, 0], [1, 0, 2, 0, 1, 0, 2, 2, 1, 0, 2, 0, 1, 2, 2, 2]];
  const OST = [0, 12, 7, 12, 0, 12, 10, 7];
  // intensity layers: 0 cruise · 1 combat · 2 boss. Each level glides ≤0.5 per bar → smooth crossfades.
  const LAYERS = [{ bass: .6, arp: .25, pad: .3, ost: .55, brass: .55, choir: .3, lead: 0, taiko: .5, kit: 0, hat: .6 },
    { bass: 1, arp: .85, pad: .75, ost: .45, brass: .85, choir: .45, lead: .9, taiko: .7, kit: 1, hat: 1 },
    { bass: 1, arp: 1, pad: .9, ost: .8, brass: 1, choir: 1, lead: 1, taiko: 1, kit: 1, hat: 1 }];
  M.lay = { ...LAYERS[0] };
  function resetIntensity() { M.lvl = 0; M.rise = false; M.hit = false; M.down = false; M.lay = { ...LAYERS[0] }; }
  const arpExt = (base, tones) => { const r = vc(base, tones[0]), a = ((tones[1] - tones[0]) % 12 + 12) % 12, b = ((tones[2] - tones[0]) % 12 + 12) % 12; return [r, r + a, r + b, r + 12, r + 12 + a]; };

  // ---------- menu: dark, majestic slow build (32 bars, then alternates the two biggest stages) ----------
  function menuBar(S, bar, t, beat, b16, BL) {
    const K = S.key, ph = bar % 8, ch = S.P[ph], tones = ch[1].map(x => K + x), br = bassRoot(K + ch[0]);
    const st = bar < 32 ? (bar >> 3) : 2 + ((bar >> 3) & 1), first = ph % 2 === 0, gap = st >= 2 && ph === 7 ? 13 : 16;
    if (first) { strings(t, BL * 2, [br + 12, ...tones.map(x => vc(52, x))], 0.85 + 0.12 * st, 0.12 + 0.13 * st); sub(t, br, BL * 1.7, 0.6 + 0.1 * st); }
    if (ph === 0 && bar % 16 === 0) { braam(t, br + 12, BL * 1.8, 0.5 + 0.15 * st, st ? 0.5 : 2.6); if (st) impact(t, 0.5 + 0.15 * st); }
    else if (st >= 2 && ph % 4 === 0) braam(t, br + 12, BL * 2, 0.6, 1.8);
    vPad(t, tones.map(x => vc(52, x)).concat([vc(52, tones[0]) + 12]));
    vDrone(t, br, [0.8, 0.9, 1.05, 1.2][Math.min(st, 3)], 190 + 110 * st + 80 * (ph % 4), 0.9);
    if (st >= 1 && first) v808(t, subRoot(br), BL * 1.9, 0.5 + 0.12 * st);
    if (st >= 2 && ph % 2 === 1) v808(t + beat * 2, subRoot(br), beat * 1.6, 0.55);
    if (st === 0) vPadSwell(t, BL, 0.35 + 0.05 * ph, 500 + 60 * ph); else vPadGate(t, b16, GATEP.ost, 0.35 + 0.15 * st, 700 + 450 * st, gap);
    if (st >= 1 && ph % 4 === 0) choir(t, tones.map(x => vc(st >= 3 ? 57 : 52, x)), BL * 4, 0.45 + 0.18 * st);
    if (st >= 2 && first) S.motif[ph >> 1].forEach(([bs, off, d]) => { const tt = t + bs * beat; horn(tt, S.hornB + K + off, d * beat * 0.95, 0.6 + 0.15 * (st - 2)); if (st >= 3) horn(tt, S.hornB + 12 + K + off, d * beat * 0.95, 0.45); });
    if (st >= 1) timp(t, br + 12, 0.45 + 0.15 * st);
    if (st >= 2 && ph === 7) { timpRoll(t, beat * 3 - 0.02, br + 12, 0.8); revSwell(t + beat, beat * 2.25, 0.8); }
    if (st >= 3 && ph === 0) crash(t, 0.7);
    const ext = arpExt(55, tones);
    const H1 = hold;
    for (let i = 0; i < gap; i++) { const tt = t + i * b16; hold = Math.min(H1, tt + 1.2);
      if (st <= 2 && (i === 0 || i === 3)) { kick(tt, i ? 0.32 : 0.5); pump(tt, beat, 0.3); }          // heartbeat
      if (st >= 3 && (i === 0 || i === 10)) { kick(tt, 0.8); pump(tt, beat, 0.55); }                  // half-time drums
      if (st >= 3 && i === 8) snare(tt, 0.75, true);
      if (st >= 1) { const pat = st === 1 ? i % 2 === 0 : BASSP.ost[0][i] != null; if (pat && !(lite && i % 2)) vBass(tt, br + (st >= 3 && i % 8 === 6 ? 12 : 0), b16 * (st === 1 ? 1.7 : 0.95), 0.6 + 0.12 * st, 0.12 + 0.1 * st + 0.15 * (i / 16) * (ph === 7 ? 1 : 0), i % 4 === 0 ? 1 : 0); }
      if (st >= 2 && !(lite && i % 2)) vArp(tt, ext[ARPP.ost[i]], b16 * 0.9, 0.35 + 0.15 * (st - 2), i % 2 ? 0.4 : -0.4, 0.15);
      if (st >= 2 && i % 2 === 0) hat(tt, false, 0.3, i % 4 ? 0.3 : -0.3);
      if (st >= 3 && first && (i === 0 || i === 6) && !lite) brass(tt, tones.map(x => vc(52, x)), i ? b16 * 2 : b16 * 4, 0.7);
    }
    hold = H1;
  }

  // ---------- missions: adaptive cruise / combat / boss ----------
  function missionBar(S, bar, t, beat, b16, BL) {
    const K = S.key, tgt = M.boss ? 2 : M.combat ? 1 : 0; let rising = false;
    if (tgt > M.lvl) { if (M.rise) { M.lvl = tgt; M.rise = false; M.hit = true; } else { M.rise = true; rising = true; } }
    else { M.rise = false; if (tgt < M.lvl) { M.lvl = tgt; M.down = true; } }
    const LT = LAYERS[M.lvl], Ly = M.lay; if (!rising) for (const k in LT) Ly[k] += clamp1(LT[k] - Ly[k], -0.5, 0.5);
    const lvl = M.lvl, ph = bar % 8, B = bar % 16 >= 8, ch = S.P[ph], tones = ch[1].map(x => K + x), br = bassRoot(K + ch[0]), st = S.style, hard = lvl >= 1;
    const until = rising ? 14 : 16; // dramatic silence: the last 2 sixteenths before a drop are empty
    if (M.hit) { scBus.gain.setValueAtTime(1, t); impact(t, 1); crash(t, 1); M.hit = false; }
    else if (hard && ph === 0) { if (bar % 16 === 0) impact(t, 0.65); crash(t, bar % 16 === 0 ? 0.85 : 0.55); }
    if (M.down) { M.down = false; boom(t, 0.7); downlift(t, BL); }
    if (rising) { riser(t, BL - 2 * b16, 1); snareRoll(t + BL / 2, BL / 2 - 2 * b16, 1); revSwell(t + BL / 2, BL / 2 - 2 * b16, 0.9); T(scBus.gain, 0.04, t + until * b16, 0.012); }
    else if (ph === 7 && hard) { snareRoll(t + BL / 2, BL / 2 - 0.02, 0.75); riser(t, BL, 0.45); }
    // harmony
    if (ph % 2 === 0) strings(t, BL * 2, [br + 12, ...tones.map(x => vc(52, x))], 0.7 + 0.15 * lvl, 0.2 + 0.2 * lvl);
    vPad(t, tones.map(x => vc(55, x)).concat([vc(55, tones[0]) + 12]));
    vDrone(t, br, [0.6, 0.95, 1.2][lvl], [210, 400, 560][lvl] + 110 * (ph % 4) + (rising ? 500 : 0), lvl ? 0.45 : 1.2);
    const sr = subRoot(br);
    vPadGate(t, b16, GATEP[st], Ly.pad * (lvl === 0 && !B ? 0.5 : 1), 600 + 1200 * Ly.pad + (lvl === 2 ? 600 : 0), until);
    if (Ly.choir > 0.15 && ph % 2 === 0 && (lvl === 2 || B)) choir(t, tones.map(x => vc(lvl === 2 ? 57 : 52, x)), BL * 2, Ly.choir);
    // brass: cruise = slow swells (crescendo), combat/boss = punchy braams
    if (lvl === 0 && ph % 4 === 0) braam(t, br + 12, BL * 2.1, 0.6 * Ly.brass + 0.15, 2.4);
    if (hard && (ph === 0 || (lvl === 2 && ph === 4))) braam(t, br + 12, BL * 0.95, 0.6 + 0.2 * lvl, 0.12);
    // hero motif in the B half: cruise = horns; combat = lead synth (+horns from bar 5); boss = lead 8va + horns + low horns
    if (B) S.motif[ph].forEach(([bs, off, d]) => { if (bs * 4 >= until) return; const tt = t + bs * beat, dd = d * beat * 0.94;
      if (lvl === 0) horn(tt, S.hornB + K + off, dd, 0.55 * Ly.brass + 0.15);
      else { vLead(tt, S.leadB + K + off + (lvl === 2 ? 12 : 0), dd, Ly.lead); if (ph >= 4 || lvl === 2) horn(tt, S.hornB + K + off, dd, 0.75 * Ly.brass); if (lvl === 2 && !lite && ph >= 4) horn(tt, S.hornB - 12 + K + off, dd, 0.6); } });
    else if (!hard) T(SY.leadV.vca.gain, 0, t, 0.05);
    const BP = BASSP[st][lvl], AP = ARPP[st], TK = TAIKO[lvl], ext = arpExt(lvl === 2 ? 62 : 55, tones), bcut = [0.15, 0.4, 0.5][lvl];
    const H1 = hold;
    for (let i = 0; i < until; i++) { const tt = t + i * b16, acc = i % 4 === 0; hold = Math.min(H1, tt + 1.2); // per-step node lifetime (instruments extend it)
      const s8 = i === 0 ? (lvl ? [beat * 1.7, 0.75] : ph % 2 === 0 ? [BL * 1.9, 0.6] : null) : lvl >= 1 && i === 10 ? [b16 * 3.4, 0.62] : lvl === 2 && (i === 6 || i === 14) ? [b16 * 2.2, 0.55] : null;
      if (s8 && Ly.bass > 0.05) v808(tt, sr, s8[0], s8[1] * Math.max(0.5, Ly.bass));
      const bn = BP[i]; if (bn != null && Ly.bass > 0.05 && !(lite && i % 2 && lvl === 0)) vBass(tt, br + bn, b16 * (BP[(i + 1) % 16] == null ? 1.8 : 0.95), Ly.bass * (acc ? 1 : 0.82), bcut + (rising ? 0.35 * i / 16 : 0), acc ? 1 : 0);
      if (Ly.arp > 0.05 && (hard || i % 2 === 0) && !(lite && i % 2)) vArp(tt, ext[AP[i]] + (lvl === 2 && B && i >= 8 ? 12 : 0), b16 * 0.9, Ly.arp * (acc ? 1 : 0.75), i % 2 ? 0.38 : -0.38, 0.3 + 0.35 * lvl);
      if (Ly.ost > 0.1 && i % 2 === 0 && !(lite && hard) && !(lvl === 2 && i % 4 !== 0)) strOst(tt, br + 12 + OST[i / 2], b16 * 1.5, Ly.ost * (i % 8 === 0 ? 1 : 0.7), i % 4 ? 0.35 : -0.35);
      if (Ly.taiko > 0.05 && TK[i]) taiko(tt, Ly.taiko * (TK[i] === 2 ? 0.75 : 1), TK[i] === 2);
      if (Ly.kit > 0.05) { const kv = Ly.kit;
        if (acc || (lvl === 2 && i === 14)) { kick(tt, kv * (acc ? 1 : 0.7)); pump(tt, beat, 0.62 * kv); }
        if (i === 4 || i === 12) snare(tt, kv, true); else if (lvl === 2 && i === 15) snare(tt, 0.3 * kv, false);
        if (i % 4 === 2) hat(tt, true, kv * Ly.hat, 0.2); else if (!lite || i % 2 === 0) hat(tt, false, 0.65 * kv * Ly.hat * (i % 2 ? 0.7 : 1), i % 2 ? -0.25 : 0.1); }
      else { if (i === 0 || (i === 10 && bar % 2)) { kick(tt, i ? 0.35 : 0.55); pump(tt, beat, 0.35); }                       // cruise heartbeat
        if (Ly.hat > 0.05 && !lite) hat(tt, false, 0.4 * Ly.hat * (i % 4 === 2 ? 1 : 0.55), i % 2 ? -0.3 : 0.3); }          // cruise shaker
      if (hard && ph % 2 === 0 && S.stab.includes(i)) brass(tt, tones.map(x => vc(52, x)).concat([vc(52, tones[0]) + 12]), i === 0 ? b16 * 3 : b16 * 1.4, Ly.brass * (i === 0 ? 1 : 0.8));
      if (lvl === 2 && ph % 2 === 1 && S.hit.includes(i)) { brass(tt, tones.map(x => vc(48, x)).concat([vc(60, tones[0])]), b16 * 1.6, 1); if (!lite) timp(tt, br + 12, 0.7); }
    }
    hold = H1;
    if (lvl === 2 && ph % 4 === 3 && !rising) timpRoll(t + BL / 2, BL / 2 - 0.02, br + 12, 0.85);
  }

  // ---------- VICTORY theme: fanfare → electro-orchestral drop → bVI–bVII–I cadence ----------
  function victoryBar(S, bar, t, beat, b16, BL) {
    if (bar >= S.bars) return; const K = S.key, drop = bar >= 4 && bar <= 8, chs = bar === 8 ? [[0, bVI], [2, bVII]] : [[0, S.P[Math.min(bar, 10)]]];
    if (bar === 0 || bar === 4) { impact(t, bar ? 0.9 : 1.1); crash(t, 1); }
    chs.forEach(([bs, ch]) => { const tt = t + bs * beat, len = (bar === 8 ? 2 : 4) * beat; const tones = ch[1].map(x => K + x), br = bassRoot(K + ch[0]);
      const voic = tones.map(x => vc(57, x)).concat([vc(57, tones[0]) + 12]);
      if (bar <= 10) vDrone(tt, br, 1, bar >= 4 ? 800 : 420, 0.4);
      if (bar <= 3 || bar >= 9) v808(tt, subRoot(br), bar === 10 ? beat * 2.2 : bar === 9 ? beat * 3.8 : len * 0.85, bar >= 9 ? 0.95 : 0.6);
      if (bar <= 9) strings(tt, len, [br + 12, ...tones.map(x => vc(57, x))], 1, 0.45 + 0.04 * bar);
      if (bar < 4) { brass(tt, voic, beat * (bar === 3 ? 3.6 : 0.85), 1.05); sub(tt, br, len * 0.85, 0.7); if (bar === 1) brass(tt + beat * 2.5, voic, beat * 1.2, 0.9); }
      if (bar >= 2 && bar <= 9 && bs === 0) choir(tt, tones.map(x => vc(bar >= 4 ? 62 : 57, x)), BL, bar >= 4 ? 0.8 : 0.5);
      if (drop) { vPad(tt, tones.map(x => vc(62, x)).concat([vc(62, tones[0]) + 12]));
        const ext = arpExt(66, tones), steps = len / b16;
        for (let i = 0; i < steps; i++) { const t2 = tt + i * b16, j = (bs * 4 + i) % 16;
          { const d8 = j === 0 || (bar === 8 && j === 8) ? beat * 1.8 : j === 10 ? b16 * 3.4 : 0; if (d8) v808(t2, subRoot(br), d8, 0.7); }
          vBass(t2, br + (j % 8 === 2 || j % 8 === 6 ? 12 : 0), b16 * 0.95, 0.95, 0.55, j % 4 === 0 ? 1 : 0);
          if (!(lite && i % 2)) vArp(t2, ext[ARPP.ost[j]], b16 * 0.9, 0.85, i % 2 ? 0.4 : -0.4, 0.75); }
        vPadGate(tt, b16, GATEP.electro, 0.8, 3000, steps);
        if (bar === 8) brass(tt, voic, len * 0.92, 1.15);
        else if (bs === 0) [0, 6, 10].forEach(s => brass(tt + s * b16, voic, s ? b16 * 1.4 : b16 * 3, s ? 0.75 : 0.95)); }
      if (bar === 9) { brass(tt, voic, beat * 3.7, 1.25); braam(tt, br + 12, beat * 3.8, 0.85, 0.06); sub(tt, br, beat * 4, 0.8); impact(tt, 1.1); crash(tt, 1); }
      if (bar === 10) { brass(tt, voic.concat([vc(69, tones[0])]), beat * 1.6, 1.3); braam(tt, br + 12, beat * 2.2, 0.8, 0.04); timp(tt, br + 12, 1.2); boom(tt, 1); crash(tt, 0.9); choir(tt, tones.map(x => vc(62, x)), beat * 2.5, 0.8); } });
    if (bar === 10) { T(SY.drone.vca.gain, 0, t + beat * 3, 0.5); }
    // melody: horns alone for the fanfare, then lead synth + horns an octave down
    S.motif[bar].forEach(([bs, off, d]) => { const tt = t + bs * beat, dd = d * beat * 0.95, m = S.hornB + K + off;
      if (bar < 4) { horn(tt, m, dd, 1); if (!lite) horn(tt, m - 12, dd, 0.55); } else { vLead(tt, m, dd, 0.95); horn(tt, m - 12, dd, 0.85); if (bar === 9) horn(tt, m, dd, 0.7); } });
    // drums / percussion
    if (bar === 0) timpRoll(t + beat * 2, beat * 2 - 0.02, bassRoot(K) + 12, 0.9);
    if (bar === 1 || bar === 2) [0, 2.5, 3].forEach(b => timp(t + b * beat, bassRoot(K + S.P[bar][0]) + 12, 0.8));
    if (bar === 3) { snareRoll(t, BL - 2 * b16, 1); riser(t, BL - 2 * b16, 1); revSwell(t + beat * 2, beat * 2 - 2 * b16, 0.9); [0, 2].forEach(b => taiko(t + b * beat, 1)); }
    const H1 = hold;
    if (drop) for (let i = 0; i < 16; i++) { const tt = t + i * b16; hold = Math.min(H1, tt + 1.2);
      if (i % 4 === 0) { kick(tt, 1); pump(tt, beat, 0.55); } if (i === 4 || i === 12) snare(tt, 1, true);
      if (i % 4 === 2) hat(tt, true, 0.9, 0.2); else if (!lite || i % 2 === 0) hat(tt, false, 0.55, i % 2 ? -0.25 : 0.1);
      if (TAIKO[1][i] || (bar === 8 && i >= 8 && i % 2 === 0)) taiko(tt, bar === 8 ? 0.6 + i * 0.03 : 0.8, TAIKO[1][i] === 2); }
    hold = H1;
    if (bar === 7) snareRoll(t + BL / 2, BL / 2 - 0.02, 0.8);
    if (bar === 9) { kick(t, 1); timpRoll(t + beat, beat * 2.9, bassRoot(K) + 12, 1); }
  }

  // ---------- arranger ----------
  A.scheduleBar = (bar, t, songName = M.song) => {
    const S = SONGS[songName]; if (!S || S.kind === 'rest') return; const beat = 60 / S.bpm, b16 = beat / 4, BL = beat * 4;
    if (!SY.on) buildSynths(); dly.delayTime.setValueAtTime(beat * 0.75, t);
    const H0 = hold; hold = Math.max(H0, t + BL + 1.4); mq = MQ;
    try { if (S.kind === 'menu') menuBar(S, bar, t, beat, b16, BL); else if (S.kind === 'victory') victoryBar(S, bar, t, beat, b16, BL); else missionBar(S, bar, t, beat, b16, BL); }
    finally { hold = H0; mq = null; }
  };
  let timer = null, nextT = 0;
  function pumpSched() { if (!M.on) return; const now = ctx.currentTime; if (nextT < now - 0.25) nextT = now + 0.05; // recover after a stall
    while (nextT < now + 0.45) { let S = SONGS[M.song]; if (S.bars && M.bar >= S.bars) { M.song = S.next; M.bar = 0; resetIntensity(); S = SONGS[M.song]; }
      A.scheduleBar(M.bar++, nextT, M.song); nextT += 4 * 60 / S.bpm; }
    if (MQ.length > 64) { let k = 0; for (const e of MQ) if (e[1] > now) MQ[k++] = e; MQ.length = k; } }
  function hardSwitch(song) { musicCut(); M.song = song; M.bar = 0; resetIntensity(); nextT = ctx.currentTime + 0.06; pumpSched(); }
  A.musicStart = (song = 'menu') => { song = SONGS[song] ? song : 'm1'; if (M.on) { if (song !== M.song) hardSwitch(song); return; } buildSynths(); M.on = true; M.song = song; M.bar = 0; resetIntensity(); nextT = ctx.currentTime + 0.12; pumpSched(); timer = setInterval(pumpSched, 60); };
  A.musicSet = (song) => { song = SONGS[song] ? song : 'm1'; if (song !== M.song) hardSwitch(song); };
  A.musicStop = () => { M.on = false; clearInterval(timer); musicCut(); destroySynths(); };
  A.setCombat = v => { M.combat = !!v; };
  A.setBoss = v => { M.boss = !!v; };
  // mission complete → triumphant ~22 s theme, then the menu theme (game.js already calls Aud.fanfare() in complete())
  A.victory = () => { aeonPlay(ctx, 'ui_complete', { vol: 0.75, dest: sfxBus, vary: false }); if (!M.on) A.musicStart('victory'); else hardSwitch('victory'); };
  A.fanfare = A.victory;
  // defeat sting: falling minor brass cluster + sub boom + derez glitch; music stops, then the menu theme returns
  A.defeat = () => { const t = ctx.currentTime + 0.02; if (M.on) hardSwitch('rest'); const h0 = hold; hold = t + 6;
    const lp = filt('lowpass', 2600, 2); lp.frequency.setValueAtTime(2600, t); lp.frequency.exponentialRampToValueAtTime(140, t + 3); const g = G(0); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.11, t + 0.02); g.gain.setTargetAtTime(0.0001, t + 1.6, 0.6);
    [50, 53, 57, 62, 63].slice(0, lite ? 3 : 5).forEach((m, i) => { const o = osc('sawtooth', mtof(m), t, 3.2); o.detune.setValueAtTime((i % 2 ? 8 : -8), t); o.detune.linearRampToValueAtTime(-1000 - i * 40, t + 3); o.connect(lp); });
    lp.connect(g); out(g, musicBus, 0, 0.6); impact(t, 1); timp(t + 0.9, 38, 1); timp(t + 1.5, 33, 1.1);
    const z = osc('square', 1400, t + 0.05, 0.8); for (let k = 0; k < 12; k++) z.frequency.setValueAtTime(1400 * Math.pow(0.8, k) * (0.8 + Math.random() * 0.4), t + 0.05 + k * 0.06);
    const zl = filt('lowpass', 2200); const zg = G(0); env(zg, t + 0.05, 0.005, 0.75, 0.06); chain([z, zl, zg]); out(zg, sfxBus, 0, 0.5); hold = h0; };
  A.setMuted = (m) => { A.muted = m; master.gain.cancelScheduledValues(ctx.currentTime); master.gain.setTargetAtTime(m ? 0 : 0.9, ctx.currentTime, 0.04); };
  A.setMusicVol = v => { opts.musicVol = v; musicBus.gain.setTargetAtTime(v, ctx.currentTime, 0.2); };
  A.prepMusic = buildSynths; A.resetIntensity = resetIntensity;
  A._dbg = { kick, snare, hat, vBass, vArp, vLead, vPad, vPadGate, sub, braam, taiko, timp, strings, brass, horn, choir, strOst, impact, crash, boom };
  A.master = master; A.sfxBus = sfxBus; A.state = M; A.engineState = E; A.songs = SONGS;
  return A;
}
export { SONGS };

// ---------- lazy singleton used by the game ----------
const MUTE_KEY = 'skygrid_mute';
let inst = null, want = { music: null }, muted = false; try { muted = localStorage.getItem(MUTE_KEY) === '1'; } catch (e) { }
const names = ['shot', 'hit', 'explode', 'lock', 'tick', 'warn', 'click', 'gate', 'whoosh', 'boost', 'transform', 'drift', 'driftBoost', 'shieldBreak', 'shieldUp', 'repair', 'fanfare', 'defeat', 'engineStart', 'engineStop', 'engine', 'setCombat', 'flyby', 'thunder', 'enemyEngines', 'lockWarn', 'flak', 'flakLaunch', 'bossAlarm', 'setBoss', 'victory', 'mech', 'kill'];
export const Aud = {
  get ready() { return !!inst && inst.ctx.state === 'running'; },
  get muted() { return muted; },
  get inst() { return inst; },
  unlock() {
    try {
      if (navigator.audioSession) navigator.audioSession.type = 'playback';
      if (!inst) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return; inst = createAudio(new C({ latencyHint: 'interactive' }), { muted, lite: /[?&](ios|mobile)=1/.test(location.search) ? true : undefined });
        const b = inst.ctx.createBuffer(1, 1, 22050), s = inst.ctx.createBufferSource(); s.buffer = b; s.connect(inst.ctx.destination); s.start(0);
        loadAeon(inst.ctx); if (want.music) inst.musicStart(want.music); if (want.engine) inst.engineStart(); }
      inst.ctx.onstatechange = () => { if (inst.ctx.state !== 'running' && Aud.onNeedGesture) Aud.onNeedGesture(); };
      if (inst.ctx.state !== 'running') inst.ctx.resume().catch(() => { });
    } catch (e) { console.warn('audio unlock failed', e); }
  },
  setMuted(m) { muted = m; try { localStorage.setItem(MUTE_KEY, m ? '1' : '0'); } catch (e) { } if (inst) inst.setMuted(m); },
  toggleMute() { this.setMuted(!muted); return muted; },
  music(song) { want.music = song; if (inst) { if (inst.state.on) inst.musicSet(song); else inst.musicStart(song); } },
  engineOn(v) { want.engine = v; if (inst) v ? inst.engineStart() : inst.engineStop(); },
  suspend() { if (inst && inst.ctx.state === 'running') inst.ctx.suspend().catch(() => { }); },
  resume() { if (inst && inst.ctx.state !== 'running') inst.ctx.resume().catch(() => { }); },
};
for (const n of names) Aud[n] = (...a) => { if (inst && inst.ctx.state === 'running') inst[n](...a); };
