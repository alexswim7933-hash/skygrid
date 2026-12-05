// SKYGRID v31 — progression: XP / pilot level / coins / jet upgrades. Pure logic + small HTML builders.
// Everything tunable lives in CFG below. State is one versioned localStorage record ('skygrid_prog_v1').
// No game imports here on purpose: game.js feeds it events (kill / ring / tick / finish) and renders the strings it returns.

export const KEY = 'skygrid_prog_v1';
export const VERSION = 1;

// ------------------------------------------------------------------ tuning
export const CFG = {
  maxLevel: 30,
  // XP needed to go from pilot level n to n+1:  base + lin*(n-1) + quad*(n-1)^2   (L1→2 = 90, L5→6 = 346, L10→11 = 936)
  levelCurve: { base: 90, lin: 40, quad: 6 },
  levelUpCoins: { base: 30, per: 5 },                // coins granted on reaching level n:  base + per*n
  rewards: {
    kill: { xp: 10, coins: 4 },                      // per kill, times the weight of the target
    weights: { interceptor: 1, kamikaze: 1, sniper: 1.3, gunship: 2, heavy: 2.5, gate: 8, carrier: 12, turret: 0.8, cycle: 0.8, bike: 0.8, crash: 1, def: 1 },
    trail: { xp: 8, coins: 3 },                      // extra per light-wall / trail kill
    combo: { window: 5, step: 0.1, maxMult: 1.5, minStreak: 3, bonusXp: 6, bonusCoins: 3, bonusCap: 10 }, // kills <5 s apart chain; ×1.1 per link up to ×1.5; best streak ≥3 pays a bonus
    survival: { xpPerSec: 0.8, coinsPerSec: 0.25, capSec: 180 },
    ring: { xp: 5, coins: 3 },                       // bonus ring
    complete: { xp: 150, coins: 120, perCycle: 0.15 }, // mission cleared; +15 % per campaign loop
    boss: { xp: 300, coins: 220, perCycle: 0.2, fastSec: 90, fastXp: 80, fastCoins: 60 }, // v32: boss destroyed (+20 %/loop); beat it under 90 s for the FAST bonus
  },
  // Five upgrades × five tiers. costs[i] = coins to buy tier i+1. fx(t) = gameplay modifiers at tier t, show(t) = [label, text] lines for the shop.
  upgrades: [
    { id: 'engine', name: 'THRUSTERS', tag: 'SPEED · BOOST', max: 5, costs: [60, 110, 180, 270, 400],
      fx: t => ({ spd: 1 + 0.04 * t, boostDrain: 1 - 0.06 * t, boostRegen: 1 + 0.10 * t }),
      show: t => [['TOP SPEED', '+' + 4 * t + '%'], ['BOOST USE', '-' + 6 * t + '%'], ['RECHARGE', '+' + 10 * t + '%']] },
    { id: 'armor', name: 'HULL', tag: 'ARMOR · REPAIR', max: 5, costs: [60, 110, 180, 270, 400],
      fx: t => ({ hp: 1 + 0.10 * t, repairAmt: 2 * t }),
      show: t => [['INTEGRITY', '+' + 10 * t + '%'], ['REPAIR PULSE', '+' + 2 * t]] },
    { id: 'cannon', name: 'CANNONS', tag: 'DAMAGE · RATE', max: 5, costs: [70, 120, 200, 300, 440],
      fx: t => ({ dmg: 1 + 0.08 * t, rate: 1 + 0.05 * t }),
      show: t => [['DAMAGE', '+' + 8 * t + '%'], ['FIRE RATE', '+' + 5 * t + '%']] },
    { id: 'missile', name: 'SEEKERS', tag: 'LOCK · MISSILES', max: 5, costs: [70, 120, 200, 300, 440],
      fx: t => ({ lockSec: 0.75 - 0.08 * t, missileAmmo: Math.floor(t / 2), missileRegen: 7 - 0.5 * t, missileDmg: 1 + 0.06 * t }),
      show: t => [['LOCK TIME', (0.75 - 0.08 * t).toFixed(2) + 's'], ['RACK', String(6 + Math.floor(t / 2))], ['RELOAD', (7 - 0.5 * t).toFixed(1) + 's']] },
    { id: 'salvage', name: 'SALVAGE', tag: 'COINS · SCORE · MAGNET', max: 5, costs: [60, 100, 170, 250, 380],
      fx: t => ({ coin: 1 + 0.08 * t, score: 1 + 0.08 * t, magnet: 1 + 0.12 * t }),
      show: t => [['COINS', '+' + 8 * t + '%'], ['SCORE', '+' + 8 * t + '%'], ['RING PULL', '+' + 12 * t + '%']] },
  ],
};

const clampInt = (v, lo, hi) => { v = Math.floor(Number(v)); if (!Number.isFinite(v)) v = lo; return Math.min(hi, Math.max(lo, v)); };
const UP = id => CFG.upgrades.find(u => u.id === id);
export const needForLevel = n => { const c = CFG.levelCurve, k = n - 1; return Math.round(c.base + c.lin * k + c.quad * k * k); };
// cumulative XP at which level n starts
export function xpAtLevel(n) { let s = 0; for (let i = 1; i < n; i++) s += needForLevel(i); return s; }
export function levelInfo(xp) {
  xp = Math.max(0, xp | 0); let lvl = 1;
  while (lvl < CFG.maxLevel && xp >= xpAtLevel(lvl + 1)) lvl++;
  const base = xpAtLevel(lvl), need = lvl >= CFG.maxLevel ? 0 : needForLevel(lvl), into = xp - base;
  return { lvl, into, need, frac: need ? Math.min(1, into / need) : 1, max: lvl >= CFG.maxLevel };
}

// ------------------------------------------------------------------ storage (safe: private mode / quota / corrupt JSON never throws)
function memStore() { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } }; }
export function defaultState() {
  const tiers = {}; for (const u of CFG.upgrades) tiers[u.id] = 0;
  return { v: VERSION, xp: 0, coins: 0, tiers, stats: { runs: 0, wins: 0, kills: 0, trail: 0, bestStreak: 0, bestScore: 0, earned: 0, spent: 0 } };
}
export function sanitize(raw) {
  const d = defaultState(); if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return d;
  d.xp = clampInt(raw.xp, 0, 1e9); d.coins = clampInt(raw.coins, 0, 1e9);
  const t = raw.tiers && typeof raw.tiers === 'object' ? raw.tiers : {};
  for (const u of CFG.upgrades) d.tiers[u.id] = clampInt(t[u.id], 0, u.max);
  const s = raw.stats && typeof raw.stats === 'object' ? raw.stats : {};
  for (const k of Object.keys(d.stats)) d.stats[k] = clampInt(s[k], 0, 1e9);
  return d;
}

// ------------------------------------------------------------------ factory
export function createProg(opts = {}) {
  let store; try { store = opts.storage || localStorage; store.getItem(KEY); } catch (e) { store = memStore(); }
  const P = { cfg: CFG, key: KEY, state: defaultState(), last: null, run: null };

  function load() {
    let raw = null; try { const s = store.getItem(KEY); if (s) raw = JSON.parse(s); } catch (e) { raw = null; }
    if (raw && typeof raw === 'object' && raw.v > VERSION) raw = null; // unknown future format: don't misread it
    if (raw) { P.state = sanitize(raw); return; }
    P.state = defaultState();
    // one-time migration from the old free-pick upgrades (engine / guns / armor MK levels)
    const lg = opts.legacyUp; if (lg && typeof lg === 'object') { P.state.tiers.engine = clampInt(lg.engine, 0, UP('engine').max); P.state.tiers.cannon = clampInt(lg.guns, 0, UP('cannon').max); P.state.tiers.armor = clampInt(lg.armor, 0, UP('armor').max); if (P.state.tiers.engine + P.state.tiers.cannon + P.state.tiers.armor) P.save(); }
  }
  P.save = () => { try { store.setItem(KEY, JSON.stringify(P.state)); return true; } catch (e) { return false; } };
  P.reset = () => { P.state = defaultState(); P.last = null; P.run = null; try { store.removeItem(KEY); } catch (e) { } P.save(); };
  P.reload = load;

  P.tier = id => P.state.tiers[id] | 0;
  P.level = () => levelInfo(P.state.xp);
  P.cost = id => { const u = UP(id); if (!u) return null; const t = P.tier(id); return t >= u.max ? null : u.costs[t]; };
  P.canBuy = id => { const c = P.cost(id); return c != null && P.state.coins >= c; };
  P.buy = id => { const u = UP(id); if (!u) return { ok: false, reason: 'unknown' }; const c = P.cost(id); if (c == null) return { ok: false, reason: 'max' }; if (P.state.coins < c) return { ok: false, reason: 'coins', need: c - P.state.coins };
    P.state.coins -= c; P.state.tiers[id]++; P.state.stats.spent += c; P.save(); return { ok: true, id, tier: P.state.tiers[id], cost: c }; };
  P.affordable = () => CFG.upgrades.filter(u => P.canBuy(u.id)).length;
  // merged gameplay modifiers for the current tiers (all neutral at tier 0)
  P.effects = (tiers = P.state.tiers) => { const e = { spd: 1, hp: 1, dmg: 1, rate: 1, boostDrain: 1, boostRegen: 1, repairAmt: 0, lockSec: 0.75, missileAmmo: 0, missileRegen: 7, missileDmg: 1, coin: 1, score: 1, magnet: 1 };
    for (const u of CFG.upgrades) Object.assign(e, u.fx(tiers[u.id] | 0)); return e; };

  // ---------------- one run (mission attempt)
  const R = P.runApi = {};
  R.begin = (idx = 0, cycle = 0) => { P.run = { idx, cycle, t: 0, kills: 0, wKills: 0, wCombo: 0, trail: 0, rings: 0, streak: 0, best: 0, last: -99, xpK: 0, coinK: 0, xpC: 0, coinC: 0, done: false, res: null }; P.last = null; };
  R.tick = dt => { const r = P.run; if (r && !r.done) r.t += dt; };
  R.kill = (kind = 'def', info = {}) => { const r = P.run; if (!r || r.done) return 0; const K = CFG.rewards, C = K.combo;
    const w = K.weights[kind] != null ? K.weights[kind] : K.weights.def;
    r.streak = (r.t - r.last <= C.window) ? r.streak + 1 : 1; r.last = r.t; if (r.streak > r.best) r.best = r.streak;
    const mult = Math.min(C.maxMult, 1 + C.step * (r.streak - 1));
    const bx = K.kill.xp * w, bc = K.kill.coins * w;
    r.kills++; r.wKills += w; r.xpK += bx; r.coinK += bc; r.xpC += bx * (mult - 1); r.coinC += bc * (mult - 1);
    if (info.trail) { r.trail++; r.trailXp = (r.trailXp || 0) + K.trail.xp; r.trailCoin = (r.trailCoin || 0) + K.trail.coins; }
    return mult; };
  R.boss = (info = {}) => { const r = P.run; if (!r || r.done) return; (r.bosses = r.bosses || []).push({ id: info.id || 'boss', name: info.name || 'BOSS', time: +info.time || 0 }); }; // v32
  R.ring = () => { const r = P.run; if (r && !r.done) r.rings++; };
  R.comboMult = () => { const r = P.run; if (!r) return 1; const C = CFG.rewards.combo; return (r.t - r.last <= C.window) ? Math.min(C.maxMult, 1 + C.step * (r.streak - 1)) : 1; };
  // outcome: 'win' | 'dead' | 'quit'. Idempotent: the second call returns the first result. Applies XP/coins and saves.
  R.finish = (outcome = 'dead', ctx = {}) => { const r = P.run; if (!r) return null; if (r.done) return r.res;
    const K = CFG.rewards, S = P.state, E = P.effects(), rows = [];
    const tAlive = Math.min(r.t, K.survival.capSec);
    const C = K.combo, nB = r.best >= C.minStreak ? Math.min(C.bonusCap, r.best - C.minStreak + 1) : 0;
    const R2 = (label, detail, xp, coins) => rows.push({ label, detail, xp: Math.round(xp), coins: Math.round(coins) });
    R2('KILLS', '×' + r.kills, r.xpK, r.coinK);
    if (r.trail) R2('LIGHT-WALL KILLS', '×' + r.trail, r.trailXp, r.trailCoin);
    if (r.xpC > 0.5 || nB) R2('COMBO', r.best >= 2 ? 'BEST ×' + r.best : '', r.xpC + nB * C.bonusXp, r.coinC + nB * C.bonusCoins);
    R2('SURVIVAL', Math.floor(r.t / 60) + ':' + String(Math.floor(r.t % 60)).padStart(2, '0'), tAlive * K.survival.xpPerSec, tAlive * K.survival.coinsPerSec);
    if (r.rings) R2('BONUS RINGS', '×' + r.rings, r.rings * K.ring.xp, r.rings * K.ring.coins);
    if (r.bosses) for (const b of r.bosses) { const BK = K.boss, m = 1 + BK.perCycle * (r.cycle | 0), fast = b.time > 0 && b.time <= BK.fastSec; R2('BOSS', b.name + ' · ' + Math.floor(b.time / 60) + ':' + String(Math.floor(b.time % 60)).padStart(2, '0') + (fast ? ' FAST' : ''), (BK.xp + (fast ? BK.fastXp : 0)) * m, (BK.coins + (fast ? BK.fastCoins : 0)) * m); } // v32
    if (outcome === 'win') { const m = 1 + K.complete.perCycle * (r.cycle | 0); R2('MISSION COMPLETE', m > 1 ? '+' + Math.round((m - 1) * 100) + '% LOOP' : '', K.complete.xp * m, K.complete.coins * m); }
    let sumX = 0, sumC = 0; for (const x of rows) { sumX += x.xp; sumC += x.coins; }
    const salvage = Math.round(sumC * (E.coin - 1)); if (salvage > 0) rows.push({ label: 'SALVAGE', detail: '+' + Math.round((E.coin - 1) * 100) + '% COINS', xp: 0, coins: salvage, bonus: true });
    const xpGain = sumX, coinGain = sumC + salvage;
    const before = levelInfo(S.xp); S.xp = clampInt(S.xp + xpGain, 0, 1e9); const after = levelInfo(S.xp);
    const levelUps = []; let lvlCoins = 0; for (let l = before.lvl + 1; l <= after.lvl; l++) { const c = CFG.levelUpCoins.base + CFG.levelUpCoins.per * l; lvlCoins += c; levelUps.push({ lvl: l, coins: c }); }
    S.coins = clampInt(S.coins + coinGain + lvlCoins, 0, 1e9);
    const st = S.stats; st.runs++; if (outcome === 'win') st.wins++; st.kills += r.kills; st.trail += r.trail; st.bestStreak = Math.max(st.bestStreak, r.best); st.earned += coinGain + lvlCoins; if (ctx.score) st.bestScore = Math.max(st.bestScore, ctx.score | 0);
    P.save();
    const res = { outcome, mission: r.idx, time: r.t, kills: r.kills, trail: r.trail, best: r.best, rings: r.rings, score: ctx.score | 0, rows, xp: xpGain, coins: coinGain, lvlCoins, levelUps, before, after, totalCoins: S.coins, newAffordable: P.affordable() };
    r.done = true; r.res = res; P.last = res; return res; };

  load();
  return P;
}

// ------------------------------------------------------------------ HTML (strings; game.js wires the buttons)
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export function pilotHTML(P, cls = '') {
  const L = P.level(), pct = Math.round(L.frac * 100);
  return `<div class="pgPilot ${cls}"><span class="pgLv">PILOT LV <b>${L.lvl}</b></span><span class="pgBar"><i style="width:${pct}%"></i></span><span class="pgXp">${L.max ? 'MAX' : L.into + '/' + L.need + ' XP'}</span><span class="pgCoin">◈ <b>${P.state.coins}</b></span></div>`;
}
export function resultsHTML(P, res, o = {}) {
  const head = res.outcome === 'win' ? 'MISSION COMPLETE' : 'DEREZZED';
  const b = res.before, a = res.after;
  const rows = res.rows.map(r => `<div class="pgRow${r.bonus ? ' bonus' : ''}"><span>${esc(r.label)}</span><em>${esc(r.detail)}</em><b>${r.xp ? '+' + r.xp : ''}</b><b class="c">${r.coins ? '+' + r.coins : ''}</b></div>`).join('');
  const ups = res.levelUps.map(u => `<div class="pgLvUp">▲ PILOT LEVEL ${u.lvl} <small>+◈${u.coins}</small></div>`).join('');
  const barStart = Math.round(b.frac * 100);
  return `<h2 class="${res.outcome === 'win' ? '' : 'orange'}">${head}</h2>
  <div class="pgPilot res"><span class="pgLv">PILOT LV <b id="pgLvNum">${b.lvl}</b></span><span class="pgBar"><i id="pgBarFill" style="width:${barStart}%"></i></span><span class="pgXp">${a.max ? 'MAX' : a.into + '/' + a.need + ' XP'}</span><span class="pgCoin">◈ <b>${res.totalCoins}</b></span></div>
  ${ups}
  <div class="pgRows"><div class="pgRow hd"><span>EARNED</span><em></em><b>XP</b><b class="c">◈</b></div>${rows}<div class="pgRow tot"><span>TOTAL</span><em>${res.lvlCoins ? 'INCL. LEVEL BONUS ◈' + res.lvlCoins : ''}</em><b>+${res.xp}</b><b class="c">+${res.coins + res.lvlCoins}</b></div></div>${o.extra || ''}`;
}
export function shopHTML(P) {
  const cards = CFG.upgrades.map(u => {
    const t = P.tier(u.id), cost = P.cost(u.id), now = u.show(t), nxt = t < u.max ? u.show(t + 1) : null;
    const pips = Array.from({ length: u.max }, (_, i) => `<i class="${i < t ? 'on' : ''}"></i>`).join('');
    const lines = now.map((l, i) => `<div class="pgSt"><span>${l[0]}</span><b>${l[1]}</b>${nxt ? `<em>▸ ${nxt[i][1]}</em>` : ''}</div>`).join('');
    const can = cost != null && P.state.coins >= cost;
    const btn = cost == null ? `<button class="pgBuy max" disabled>MAX</button>` : `<button class="pgBuy${can ? ' can' : ''}" data-buy="${u.id}"${can ? '' : ' aria-disabled="true"'}>◈ ${cost}</button>`;
    return `<div class="pgCard${can ? ' can' : ''}${cost == null ? ' max' : ''}" data-id="${u.id}"><div class="pgNm">${u.name}</div><div class="pgTg">${u.tag}</div><div class="pgPips">${pips}</div>${lines}${btn}</div>`;
  }).join('');
  return `<h2>UPGRADES</h2>${pilotHTML(P)}<div class="pgShop">${cards}</div>`;
}
