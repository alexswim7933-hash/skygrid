// SKYGRID Aeon cues: compact AAC derivatives of Shapeforms' Aeon (Unity Asset Store).
// Raw WAVs are never shipped. If a cue fails to load, callers keep their procedural fallback.
const FILES = {
  shot_a: ['shot-a-1.m4a', 'shot-a-2.m4a', 'shot-a-3.m4a'],
  shot_b: ['shot-b.m4a'],
  shot_e: ['shot-e.m4a'],
  shot_e_heavy: ['shot-e-heavy.m4a'],
  missile_launch: ['missile-launch.m4a'],
  missile_lock: ['missile-lock.m4a'],
  missile_warn: ['missile-warn.m4a'],
  sniper_charge: ['sniper-charge.m4a'],
  sniper_fire: ['sniper-fire.m4a'],
  disc: ['disc.m4a'],
  explode_sm: ['explode-sm.m4a'],
  explode_lg: ['explode-lg.m4a'],
  explode_boss: ['explode-boss.m4a'],
  hit: ['hit.m4a'],
  hit_metal: ['hit-metal.m4a'],
  hit_shield: ['hit-shield.m4a'],
  hit_tick: ['hit-tick.m4a'],
  engine_hum: ['engine-hum.m4a'],
  boost: ['boost.m4a'],
  whoosh: ['whoosh.m4a'],
  wall_hum: ['wall-hum.m4a'],
  wall_derez: ['wall-derez.m4a'],
  wall_hit: ['wall-hit.m4a'],
  mine: ['mine.m4a'],
  mine_beep: ['mine-beep.m4a'],
  boss_alarm: ['boss-alarm.m4a'],
  ui_click: ['ui-click.m4a'],
  ui_confirm: ['ui-confirm.m4a'],
  ui_complete: ['ui-complete.m4a'],
};

// Quoted paths (relative to this module) so tools/pwa-build.js can precache the cues.
export const AEON_PRECACHE = [
  './sfx/aeon/shot-a-1.m4a', './sfx/aeon/shot-a-2.m4a', './sfx/aeon/shot-a-3.m4a',
  './sfx/aeon/shot-b.m4a', './sfx/aeon/shot-e.m4a', './sfx/aeon/shot-e-heavy.m4a',
  './sfx/aeon/missile-launch.m4a', './sfx/aeon/missile-lock.m4a', './sfx/aeon/missile-warn.m4a',
  './sfx/aeon/sniper-charge.m4a', './sfx/aeon/sniper-fire.m4a', './sfx/aeon/disc.m4a',
  './sfx/aeon/explode-sm.m4a', './sfx/aeon/explode-lg.m4a', './sfx/aeon/explode-boss.m4a',
  './sfx/aeon/hit.m4a', './sfx/aeon/hit-metal.m4a', './sfx/aeon/hit-shield.m4a', './sfx/aeon/hit-tick.m4a',
  './sfx/aeon/engine-hum.m4a', './sfx/aeon/boost.m4a', './sfx/aeon/whoosh.m4a',
  './sfx/aeon/wall-hum.m4a', './sfx/aeon/wall-derez.m4a', './sfx/aeon/wall-hit.m4a',
  './sfx/aeon/mine.m4a', './sfx/aeon/mine-beep.m4a', './sfx/aeon/boss-alarm.m4a',
  './sfx/aeon/ui-click.m4a', './sfx/aeon/ui-confirm.m4a', './sfx/aeon/ui-complete.m4a',
  './sfx/aeon/LICENSE-NOTE.txt',
];

const buffers = Object.create(null);
let loadedCtx = null, loadP = null;

function decodeBuf(ctx, raw) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const ok = b => { if (!settled) { settled = true; resolve(b); } };
    const err = e => { if (!settled) { settled = true; reject(e); } };
    try {
      const p = ctx.decodeAudioData(raw.slice(0), ok, err);
      if (p && typeof p.then === 'function') p.then(ok, err);
    } catch (e) { err(e); }
  });
}

export function aeonHas(key) { return !!(buffers[key] && buffers[key].length); }

export function loadAeon(ctx) {
  if (!ctx) return Promise.resolve(false);
  if (loadedCtx === ctx && Object.keys(buffers).length) return Promise.resolve(true);
  if (loadP && loadedCtx === ctx) return loadP;
  loadedCtx = ctx;
  const base = new URL('./sfx/aeon/', import.meta.url);
  loadP = Promise.all(Object.entries(FILES).map(async ([key, names]) => {
    const arr = [];
    for (const n of names) {
      try {
        const res = await fetch(new URL(n, base), { cache: 'force-cache' });
        if (!res.ok) continue;
        const buf = await decodeBuf(ctx, await res.arrayBuffer());
        if (buf && buf.length) arr.push(buf);
      } catch (e) { /* leave this take out; procedural fallback stays */ }
    }
    if (arr.length) buffers[key] = arr;
  })).then(() => Object.keys(buffers).length > 0).catch(() => false);
  return loadP;
}

export function aeonPlay(ctx, key, opts = {}) {
  const list = buffers[key];
  if (!ctx || !list || !list.length) return null;
  const dest = opts.dest;
  if (!dest) return null;
  const vol = opts.vol == null ? 1 : opts.vol;
  const pan = opts.pan || 0;
  const vary = opts.vary !== false && !opts.loop;
  const rate = (opts.rate || 1) * (vary ? (0.97 + Math.random() * 0.06) : 1);
  const buf = list[(Math.random() * list.length) | 0];
  const t = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = !!opts.loop;
  src.playbackRate.value = Math.max(0.5, Math.min(2, rate));
  const g = ctx.createGain();
  const v = Math.max(0.0001, vol);
  if (opts.fadeIn > 0) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + opts.fadeIn); }
  else g.gain.value = v;
  src.connect(g);
  let node = g;
  if (pan && ctx.createStereoPanner) {
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    g.connect(p); node = p;
  }
  node.connect(dest);
  try { src.start(t, opts.offset || 0); } catch (e) { return null; }
  if (!opts.loop) {
    const dur = (buf.duration - (opts.offset || 0)) / Math.max(0.5, src.playbackRate.value) + 0.05;
    try { src.stop(t + dur); } catch (e) { }
  }
  return {
    src, gain: g,
    stop(at) {
      const tt = at == null ? ctx.currentTime : at;
      try { g.gain.cancelScheduledValues(tt); g.gain.setTargetAtTime(0.0001, tt, 0.04); src.stop(tt + 0.25); } catch (e) { }
    },
  };
}

// Shared incoming-warning voice: one ping at a time, ducked and low-passed under combat SFX.
let warnUntil = 0, warnLive = null;
const warnBuses = new WeakMap();
function warnBus(ctx, dest) {
  let n = warnBuses.get(dest);
  if (!n || n.ctx !== ctx) {
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400; lp.Q.value = 0.65;
    const g = ctx.createGain(); g.gain.value = 0.5;
    lp.connect(g); g.connect(dest);
    n = { ctx, in: lp };
    warnBuses.set(dest, n);
  }
  return n.in;
}
/** Play a soft warning. Returns the voice, false if rate-limited, or null if the cue is missing. */
export function aeonWarn(ctx, dest, opts = {}) {
  if (!ctx || !dest) return null;
  const t = ctx.currentTime;
  const gap = opts.gap == null ? 0.9 : opts.gap;
  if (t < warnUntil) return false;
  const v = aeonPlay(ctx, opts.key || 'missile_warn', {
    vol: opts.vol == null ? 0.22 : opts.vol,
    dest: warnBus(ctx, dest),
    vary: false,
    rate: opts.rate == null ? 0.9 : opts.rate,
    pan: opts.pan || 0,
  });
  if (!v) return null;
  if (warnLive) { try { warnLive.stop(); } catch (e) { } }
  warnLive = v;
  const dur = v.src.buffer ? (v.src.buffer.duration / Math.max(0.5, v.src.playbackRate.value || 1)) : 0.7;
  warnUntil = t + Math.max(gap, dur * 0.95);
  return v;
}
export function warnGate(ctx, gap = 0.9) {
  if (!ctx) return false;
  const t = ctx.currentTime;
  if (t < warnUntil) return false;
  warnUntil = t + gap;
  return true;
}
