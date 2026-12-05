// SKYGRID — TRON-style light-jet combat prototype (Three.js)
import * as THREE from 'three';
import { Aud } from './audio.js?v=41';
import { initWeaponSfx, WSFX, sfxWallDerez, sfxWallHit, sfxWallHum } from './sfx-weapons.js?v=41'; initWeaponSfx(Aud);
import { buildCityRun, CITY_TOWER, CITY_Z } from './city.js?v=41';
import { initEnemySfx, ESFX } from './sfx-enemy.js?v=41'; initEnemySfx(Aud);
import { buildLevel1Far } from './l1env.js?v=41';
import { makeTrack } from './track.js?v=41';
import { CINE, LIFT_BEATS } from './cine.js?v=41';
import { createProg, pilotHTML, resultsHTML, shopHTML } from './prog.js?v=41';
import { createBoss, FINALE as BOSS_FINALE, BOSS_IDS, BOSS_LEVEL } from './boss.js?v=41'; // v32 boss
let BOSS = null; // v32 boss: created just before window.SKY
import { makeCityMat, ENVU, makeSky, buildCity, buildShafts, buildSentinels, buildArena, makeDust, makeLightning } from './env.js?v=41';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

const Q = new URLSearchParams(location.search);
const SPEED = Math.max(1, +Q.get('speed') || 1);
const AUTO = Q.has('auto'), GOD = Q.has('god'), INVERT = Q.has('invertY');
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const CYAN = new THREE.Color(0x5ff4ff), ORANGE = new THREE.Color(0xff6a14);

// ---------- seeded noise ----------
let seed = 1337;
function hash(x, z) { let h = (x * 374761393 + z * 668265263 + seed * 982451653) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
function vnoise(x, z) { const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi; const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  return lerp(lerp(hash(xi, zi), hash(xi + 1, zi), u), lerp(hash(xi, zi + 1), hash(xi + 1, zi + 1), u), v); }
function fbm(x, z, o = 5) { let s = 0, a = .5, f = 1; for (let i = 0; i < o; i++) { s += a * vnoise(x * f, z * f); f *= 2.03; a *= .5; } return s; }
function ridged(x, z, o = 5) { let s = 0, a = .5, f = 1; for (let i = 0; i < o; i++) { const n = 1 - Math.abs(vnoise(x * f, z * f) * 2 - 1); s += a * n * n; f *= 2.1; a *= .5; } return s; }

// ---------- renderer / scene ----------
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
const IS_IOS = Q.has('ios') || /iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const IS_MOBILE = IS_IOS || Q.has('mobile') || /Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && Math.min(screen.width, screen.height) < 900);
let viewW = innerWidth || 1, viewH = innerHeight || 1;
const isLandPhone = () => (IS_IOS || IS_MOBILE) && viewW > viewH && viewH <= 500;
let chromeReady = false;
const HUD_DPR = Math.min(window.devicePixelRatio || 1, IS_MOBILE ? 1.5 : 2);
const TERRAIN_LOD = IS_MOBILE ? 0.7 : 1;
// total render-pixel budgets per quality (WebKit kills tabs that use too much GPU memory; iPhone DPR is 3)
const PIXEL_BUDGET = IS_IOS ? { low: 0.5e6, med: 0.85e6, high: 1.3e6 } : IS_MOBILE ? { low: 0.8e6, med: 1.4e6, high: 2.5e6 } : { low: 1.2e6, med: 2.2e6, high: 6e6 };
const HALF_OK = !Q.has('rt8') && renderer.capabilities.isWebGL2 && (renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float'));
const RT_TYPE = HALF_OK ? THREE.HalfFloatType : THREE.UnsignedByteType;
const QUALITY = {
  low:  { name: 'LOW',  dpr: 1.25, msaa: 0, refl: 0,    reflEvery: 1, bloom: 0.5, oct: 3, layers: 1, dust: 250,  shafts: 2,  city: 220, flares: 1 },
  med:  { name: 'MED',  dpr: 1.5,  msaa: 0, refl: IS_IOS ? 0.25 : 0.3, reflEvery: IS_IOS ? 3 : 2, bloom: 0.5, oct: 4, layers: 1, dust: 700, shafts: 4, city: 480, flares: 1 },
  high: { name: 'HIGH', dpr: 2,    msaa: IS_IOS ? 0 : 4, refl: 0.5,  reflEvery: 1, bloom: 0.5, oct: IS_IOS ? 4 : 5, layers: IS_IOS ? 1 : 2, dust: IS_IOS ? 900 : 2200, shafts: 6, city: 900, flares: 1 },
};
let qKey = Q.get('q') || localStorage.getItem('skygrid_q') || (IS_IOS ? 'low' : IS_MOBILE ? 'med' : 'high'); if (!QUALITY[qKey]) qKey = 'med';
let QS = QUALITY[qKey];
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
const scene = new THREE.Scene();
const FOG = new THREE.Color(0x06262f);
scene.background = new THREE.Color(0x000207);
scene.fog = new THREE.FogExp2(FOG, 0.0008);
const camera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, 0.5, 16000);
const hemi = new THREE.HemisphereLight(0x2a55e0, 0x010104, 0.7); scene.add(hemi);
const sun = new THREE.DirectionalLight(0x9fe8ff, 1.2); sun.position.set(-300, 500, 200); scene.add(sun);
const FS_VERT = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
const postUniforms = { tDiffuse: { value: null }, uTime: { value: 0 }, uBoost: { value: 0 }, uRes: { value: new THREE.Vector2(innerWidth, innerHeight) }, uHit: { value: 0 },
  uFl: { value: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] }, uFlC: { value: [new THREE.Color(), new THREE.Color(), new THREE.Color(), new THREE.Color()] },
  uGrade: { value: 1 }, uBars: { value: 0 }, uFx: { value: 0 }, uImpact: { value: 0 } };
const postShader = { uniforms: postUniforms, vertexShader: FS_VERT, fragmentShader: `
  uniform sampler2D tDiffuse; uniform float uTime,uBoost,uHit,uGrade,uBars,uFx,uImpact; uniform vec2 uRes; uniform vec3 uFl[4]; uniform vec3 uFlC[4]; varying vec2 vUv;
  float h(float n){return fract(sin(n*91.345)*47453.5453);}
  void main(){ vec2 c=vUv-0.5; vec2 cc=c*vec2(uRes.x/uRes.y,1.0); float r=length(cc);
    float ca=(0.00015+0.0008*r*r)*uFx+0.0004*uFx+uBoost*0.005*r+uHit*0.008*r+uImpact*0.012*r;
    vec3 col; col.r=texture2D(tDiffuse,vUv+c*ca*1.6).r; col.g=texture2D(tDiffuse,vUv).g; col.b=texture2D(tDiffuse,vUv-c*ca*1.6).b;
    if(uBoost>0.01){ vec3 acc=vec3(0.); for(int i=1;i<=5;i++){ acc+=texture2D(tDiffuse,vUv-c*uBoost*0.028*float(i)).rgb; } col=mix(col,acc/5.0,0.4*uBoost);
      float a=atan(cc.y,cc.x); float dens=mix(70.0,110.0,uFx); float id=floor(a*dens); float n=h(id+floor(uTime*28.0)*13.7);
      float ln=smoothstep(0.74,1.0,n)*smoothstep(0.12,0.62,r)*(0.5+0.5*h(id*3.1));
      float id2=floor(a*16.0); float n2=h(id2+floor(uTime*11.0)*5.1); float thick=smoothstep(0.88,1.0,n2)*smoothstep(0.22,0.8,r);
      col+=vec3(0.55,0.97,1.0)*(ln*0.85+thick*0.55)*uBoost; }
    // lens flares: anamorphic streak, halo and ghosts for bright lights (occlusion = brightness at the light's pixel)
    float asp=uRes.x/uRes.y;
    for(int i=0;i<4;i++){ vec3 L=uFl[i]; if(L.z<0.001) continue; vec3 lc=texture2D(tDiffuse,L.xy).rgb; float occ=smoothstep(0.25,0.7,max(lc.r,max(lc.g,lc.b)));
      float I=L.z*occ; if(I<0.001) continue; vec2 d=(vUv-L.xy)*vec2(asp,1.0);
      col+=uFlC[i]*I*(exp(-abs(d.y)*160.0)*exp(-abs(d.x)*2.6)*0.55+exp(-length(d)*14.0)*0.22);
      vec2 ax=vec2(0.5)-L.xy;
      for(int k=0;k<3;k++){ float gk=float(k); vec2 gp=L.xy+ax*(0.7+gk*0.65); float rr=length((vUv-gp)*vec2(asp,1.0)); float sz=0.025+gk*0.03;
        col+=mix(uFlC[i],vec3(0.4,1.0,0.8),gk*0.3)*I*(smoothstep(sz,sz*0.55,rr)*0.02+smoothstep(sz*1.1,sz,rr)*smoothstep(sz*0.8,sz,rr)*0.03); } }
    // cinematic grade: desaturate except orange, cool shadows, gentle S-curve
    float lum=dot(col,vec3(0.2126,0.7152,0.0722)); float om=smoothstep(0.05,0.22,col.r-col.b);
    vec3 des=mix(vec3(lum),col,0.68); col=mix(col,mix(des,col,om),uGrade);
    col+=vec3(-0.006,0.004,0.014)*(1.0-smoothstep(0.0,0.25,lum))*uGrade;
    col=mix(col,col*col*(3.0-2.0*clamp(col,0.0,1.0)),0.22*uGrade);
    col*=1.0-smoothstep(0.28,0.95,r)*0.62; col+=vec3(0.0,0.012,0.03)*smoothstep(0.2,0.9,r);
    col=mix(col,col*vec3(1.0,0.35,0.2)+vec3(0.12,0.0,0.0)*smoothstep(0.3,0.9,r),uHit*smoothstep(0.25,0.9,r));
    float l2=dot(col,vec3(0.2126,0.7152,0.0722));
    col+=(vec3(-0.010,0.006,0.016)*(1.0-smoothstep(0.0,0.35,l2))+vec3(0.012,0.004,-0.010)*smoothstep(0.55,1.0,l2)*om)*uGrade;  // split tone
    col=max(col,vec3(0.0,0.006,0.010)*uGrade); col=col/(1.0+max(col-0.92,0.0)*0.6);                                        // teal-lifted blacks, roll-off
    if(uFx>0.5){ float g=h(dot(vUv,vec2(12.9,78.2))+fract(uTime*7.3))*0.022; col+=(g-0.011)*(0.6+0.8*(1.0-smoothstep(0.0,0.4,l2))); }
    if(uImpact>0.001){ float sil=smoothstep(0.18,0.62,l2); col=mix(col,mix(vec3(1.2,1.22,1.25),vec3(0.0,0.015,0.03),sil),uImpact);
      float sl=abs(cc.y-cc.x*0.18); col+=vec3(0.75,0.95,1.0)*uImpact*0.45*smoothstep(0.035,0.0,sl)*smoothstep(0.1,0.55,r);
      float sl2=abs(cc.y+cc.x*0.55); col+=vec3(1.0,0.72,0.25)*uImpact*0.28*smoothstep(0.028,0.0,sl2)*smoothstep(0.12,0.6,r); }
    float bar=uBars*0.11; col*=smoothstep(bar,bar+0.004,vUv.y)*smoothstep(bar,bar+0.004,1.0-vUv.y);
    gl_FragColor=vec4(col,1.0); }` };
let composer = null, fxaa = null, bloom, postPass, reflRT = null, reflScale = 0, curPR = 1, lastW = 0, lastH = 0;
const terrainMats = {}; const lineMats = [];
function readViewSize() {
  let w = window.innerWidth | 0, h = window.innerHeight | 0;
  const de = document.documentElement;
  const cw = (de && de.clientWidth) | 0, ch = (de && de.clientHeight) | 0;
  if (!w || !h) { w = cw; h = ch; }
  else if (cw > 0 && ch > 0) {
    const ang = (screen.orientation && typeof screen.orientation.angle === 'number') ? screen.orientation.angle : window.orientation;
    const wantLand = (ang === 90 || ang === -90 || ang === 270);
    const innerLand = w > h, clientLand = cw > ch;
    if (typeof ang === 'number' && !Number.isNaN(ang) && wantLand !== innerLand && wantLand === clientLand) { w = cw; h = ch; }
    else if (innerLand !== clientLand && cw * ch >= w * h) { w = cw; h = ch; }
  }
  return [Math.max(1, w), Math.max(1, h)];
}
function applyCanvasCss() {
  for (const el of [canvas, typeof hud2d !== 'undefined' ? hud2d : null]) {
    if (!el || !el.style) continue;
    el.style.position = 'fixed'; el.style.inset = '0'; el.style.left = '0'; el.style.top = '0'; el.style.right = '0'; el.style.bottom = '0';
    el.style.width = '100vw'; el.style.height = '100vh';
    try { el.style.height = '100dvh'; } catch (e) { }
  }
}
function pickPR() { const dpr = window.devicePixelRatio || 1; const budget = PIXEL_BUDGET[qKey]; return Math.max(0.6, Math.min(dpr, QS.dpr, Math.sqrt(budget / Math.max(1, viewW * viewH)))); }
function disposeComposer() { if (!composer) return; for (const p of composer.passes) { try { p.dispose && p.dispose(); } catch (e) { } } try { composer.dispose(); } catch (e) { composer.renderTarget1.dispose(); composer.renderTarget2.dispose(); } composer = null; }
function reflSize() { return [Math.max(64, Math.round(viewW * curPR * reflScale)), Math.max(64, Math.round(viewH * curPR * reflScale))]; }
function bindRefl() { for (const m of Object.values(terrainMats)) { if (m.uniforms.uStreak) m.uniforms.uStreak.value = STREAK(); m.uniforms.uRefl.value = reflRT ? reflRT.texture : null; m.uniforms.uReflOn.value = reflRT ? 1 : 0; } }
// full (re)build: only on startup and quality change. Everything old is disposed so GPU memory does not grow.
function buildComposer() {
  disposeComposer();
  [viewW, viewH] = readViewSize();
  curPR = pickPR(); lastW = viewW; lastH = viewH; renderer.setPixelRatio(curPR); renderer.setSize(viewW, viewH, true); applyCanvasCss();
  const rt = new THREE.WebGLRenderTarget(viewW * curPR, viewH * curPR, { type: RT_TYPE, samples: QS.msaa });
  composer = new EffectComposer(renderer, rt); composer.setPixelRatio(curPR); composer.setSize(viewW, viewH);
  composer.addPass(new RenderPass(scene, camera));
  // sanitize HDR buffer (NaN/Inf would smear across the whole frame through bloom)
  composer.addPass(new ShaderPass({ uniforms: { tDiffuse: { value: null } }, vertexShader: FS_VERT,
    fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ vec4 c=texture2D(tDiffuse,vUv); bool bad=any(isnan(c.rgb))||any(isinf(c.rgb)); gl_FragColor=bad?vec4(0.,0.,0.,1.):vec4(clamp(c.rgb,0.,24.),1.); }` }));
  bloom = new UnrealBloomPass(new THREE.Vector2(viewW * QS.bloom, viewH * QS.bloom), 0.9, 0.42, 0.72);
  if (!Q.has('nobloom')) composer.addPass(bloom);
  composer.addPass(new OutputPass());
  fxaa = null; if (!QS.msaa && qKey !== 'low' && !Q.has('nofxaa')) { fxaa = new ShaderPass(FXAAShader); fxaa.uniforms.resolution.value.set(1 / (viewW * curPR), 1 / (viewH * curPR)); composer.addPass(fxaa); }
  postPass = new ShaderPass(postShader); postPass.uniforms = postPass.material.uniforms = postUniforms; composer.addPass(postPass);
  postUniforms.uRes.value.set(viewW, viewH);
  if (reflRT) { reflRT.dispose(); reflRT = null; }
  reflScale = QS.refl; if (reflScale > 0) { const [rw, rh] = reflSize(); reflRT = new THREE.WebGLRenderTarget(rw, rh, { type: RT_TYPE }); }
  bindRefl(); for (const m of lineMats) m.resolution.set(viewW * curPR, viewH * curPR); hudResize && hudResize(); scheduleResize();
  sky.setQuality(QS); dust.setQuality(QS, curPR); if (ENV_LV.city) ENV_LV.city.setQuality(QS); if (ENV_LV.shafts) ENV_LV.shafts.setQuality(QS);
}
// cheap resize (orientation change / iOS toolbar show-hide): resize existing targets in place, never rebuild
function resize() {
  const [w, h] = readViewSize(); if (!composer) return;
  viewW = w; viewH = h;
  const nextPR = pickPR();
  const bufW = Math.round(w * nextPR), bufH = Math.round(h * nextPR);
  const mismatch = canvas.width !== bufW || canvas.height !== bufH;
  if (w === lastW && h === lastH && nextPR === curPR && !mismatch) { applyCanvasCss(); return; }
  lastW = w; lastH = h; camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix();
  curPR = nextPR; renderer.setPixelRatio(curPR); renderer.setSize(w, h, true); applyCanvasCss();
  composer.setPixelRatio(curPR); composer.setSize(w, h); postUniforms.uRes.value.set(w, h); if (fxaa) fxaa.uniforms.resolution.value.set(1 / (w * curPR), 1 / (h * curPR));
  if (bloom && bloom.setSize) try { bloom.setSize(w * QS.bloom, h * QS.bloom); } catch (e) { }
  if (reflRT) { const [rw, rh] = reflSize(); reflRT.setSize(rw, rh); }
  for (const m of lineMats) m.resolution.set(w * curPR, h * curPR); if (typeof hudResize === 'function') hudResize(); if (dust && dust.setQuality) dust.setQuality(QS, curPR);
  if (chromeReady && touch.stick === null) resetStick();
}
let resizeGen = 0, resizeTimers = [];
function scheduleResize() {
  const gen = ++resizeGen;
  for (const id of resizeTimers) clearTimeout(id);
  resizeTimers = [];
  const kick = () => { if (gen === resizeGen) resize(); };
  requestAnimationFrame(kick);
  for (const ms of [50, 100, 300, 600, 1000]) resizeTimers.push(setTimeout(() => requestAnimationFrame(kick), ms));
}
addEventListener('resize', scheduleResize);
addEventListener('orientationchange', scheduleResize);
if (window.visualViewport) visualViewport.addEventListener('resize', scheduleResize);
addEventListener('pageshow', scheduleResize);
document.addEventListener('visibilitychange', () => { if (!document.hidden) scheduleResize(); });
if (screen.orientation && screen.orientation.addEventListener) screen.orientation.addEventListener('change', scheduleResize);
function cycleQuality() { qKey = qKey === 'low' ? 'med' : qKey === 'med' ? 'high' : 'low'; QS = QUALITY[qKey]; localStorage.setItem('skygrid_q', qKey); buildComposer(); $('gfxBtn').textContent = 'GFX: ' + QS.name; if (sky && sky.setQuality) sky.setQuality(QS); CINE.setQuality(qKey); applyLevelGrade(level ? level.idx : 0); }
// WebGL context loss (iOS kills the GPU context under memory pressure): pause, remember to start lighter next time, let three restore
let ctxLost = false, lostT = 0;
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); ctxLost = true; lostT = performance.now(); try { localStorage.setItem('skygrid_q', 'low'); } catch (err) { }
  const el = document.getElementById('lost'); if (el) { el.classList.remove('hidden'); } Aud.engineOn(false); setTimeout(() => { const b = document.getElementById('lostBtn'); if (ctxLost && b) b.classList.remove('hidden'); }, 3500); });
canvas.addEventListener('webglcontextrestored', () => { ctxLost = false; try { makeShipEnv(); } catch (e) { } const el = document.getElementById('lost'); if (el) el.classList.add('hidden'); qKey = 'low'; QS = QUALITY.low; $('gfxBtn').textContent = 'GFX: LOW'; setTimeout(() => { lastW = 0; buildComposer(); }, 50); });
// keep iOS Safari from zooming / scrolling the page while playing
for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, e => e.preventDefault());
document.addEventListener('touchmove', e => { if (e.target.closest && e.target.closest('#screen')) return; e.preventDefault(); }, { passive: false });
// dispose helper for level swaps
const SHARED_MATS = new Set();
function disposeTree(o, keepMats = false) { o.traverse(n => { if (n.geometry && !SHARED_GEOS.has(n.geometry)) n.geometry.dispose(); if (!keepMats && n.material) { for (const m of [].concat(n.material)) if (!SHARED_MATS.has(m) && !lineMats.includes(m)) m.dispose(); } }); }

// ---------- sky (storm ceiling, env.js) ----------
const sky = makeSky(QS); scene.add(sky);
const dust = makeDust(2200); scene.add(dust);
CINE.init(scene);

// ---------- terrain shader (emissive edge lines + planar reflection) ----------
let POSTER = 1; const STREAK = () => (qKey === 'high' || (qKey === 'med' && !IS_IOS)) ? 1 : 0;
function terrainMaterial(line, accent, fogD = 0.0008, key = 'x', gridAmt = 1) {
  const m = new THREE.ShaderMaterial({ uniforms: { ...ENVU, uLine: { value: line }, uAcc: { value: accent }, uFog: { value: FOG }, uFogD: { value: fogD }, uGrid: { value: gridAmt }, uPoster: { value: POSTER }, uHFog: { value: 1 },
      uRefl: { value: reflRT ? reflRT.texture : null }, uReflOn: { value: reflRT ? 1 : 0 }, uTexM: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Vector3() }, uStreak: { value: STREAK() }, uReflK: { value: 1 }, uRock: { value: 0 }, uGraze: { value: 1 } },
    vertexShader: `attribute float aRidge; varying vec3 vW; varying float vD,vR; void main(){ vR=aRidge; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vec4 mv=viewMatrix*w; vD=-mv.z; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying vec3 vW; varying float vD,vR; uniform vec3 uLine,uAcc,uFog,uCam,uHaze,uFlashPos,uKey,uTowerPos; uniform float uL1,uRock,uFogD,uTime,uReflOn,uFlash,uFlashR,uGrid,uPoster,uStreak,uReflK,uHFog,uGraze; uniform sampler2D uRefl; uniform mat4 uTexM;
    float gl(vec2 p,float s,float w){ vec2 q=p/s; vec2 fw=fwidth(q); vec2 g=abs(fract(q-0.5)-0.5)/(fw*w); float l=1.0-min(min(g.x,g.y),1.0); return l*(1.0-smoothstep(0.18,0.5,max(fw.x,fw.y)));}
    float cl(float h,float s,float w){ float q=h/s; float fw=fwidth(q); float f=abs(fract(q-0.5)-0.5)/(fw*w); return (1.0-min(f,1.0))*(1.0-smoothstep(0.18,0.5,fw));}
    float road(float x,float sp,float hw){ float c=(fract(x/sp+0.5)-0.5)*sp; float fw=max(fwidth(x),0.001); return (1.0-smoothstep(fw*0.7,fw*1.8,abs(abs(c)-hw)))*(1.0-smoothstep(0.6,3.0,fw)); }
    void main(){ vec3 n=cross(dFdx(vW),dFdy(vW)); float nl=length(n); vec3 N=nl>1e-9?n/nl:vec3(0.,1.,0.); if(N.y<0.0) N=-N;
      float slope=clamp(1.0-N.y,0.0,1.0); float flatG=(1.0-smoothstep(0.03,0.12,slope))*(1.0-smoothstep(4.0,16.0,vW.y));
      float df=exp(-vD/1500.0); vec3 V=normalize(uCam-vW);
      // city grid floor: MAJOR cells only (no micro-grid / sub-panel seams — those moiré at range)
      float g1=gl(vW.xz,120.0,0.9);
      float rd=max(road(vW.x,480.0,5.0),road(vW.z,480.0,5.0));
      float pulse=smoothstep(0.97,1.0,sin(vW.z*0.012-uTime*2.4))+smoothstep(0.97,1.0,sin(vW.x*0.012-uTime*2.0));
      vec3 grid=uLine*(g1*0.55)*(0.28+0.72*df)+vec3(0.8,0.97,1.0)*rd*(0.4+0.7*pulse)*(0.3+0.7*df);
      // outlands rock: dark faceted (flat normals), key light from the city tower, ridge edge highlights
      vec3 Lk=normalize(uKey); float lam=max(dot(N,Lk),0.0);
      vec3 rock=vec3(0.003,0.006,0.011)+vec3(0.018,0.045,0.07)*lam*lam*lam+vec3(0.004,0.008,0.014)*N.y;
      float ridge=smoothstep(0.86,1.0,vR)*(1.0-smoothstep(0.55,0.85,slope)); float sil=pow(1.0-abs(dot(N,V)),6.0);
      rock+=mix(uLine,vec3(0.85,0.97,1.0),0.3)*ridge*0.16*(0.3+0.7*df)+uLine*sil*0.025;
      rock+=uAcc*cl(vW.y,45.0,1.0)*smoothstep(10.0,30.0,vW.y)*0.16*df;
      if(uRock>0.5){ float wall=smoothstep(0.28,0.7,slope); float top=1.0-wall; float hh=smoothstep(4.0,40.0,vW.y);
        float gv=gl(vec2(vW.x+vW.z*0.7,vW.y),34.0,1.0); float gh=cl(vW.y,48.0,1.6); float gt=gl(vW.xz,48.0,0.9);
        vec3 rg=uLine*((gv*0.4+gh*1.0)*wall*hh+gt*0.28*top*hh)+uAcc*gh*0.25*wall*hh;
        rg+=uLine*smoothstep(150.0,420.0,vW.y)*0.06*(0.4+0.6*wall)+uLine*sil*0.05;
        rock+=rg*(0.2+0.8*df); }
      vec3 flatC=vec3(0.00025,0.00045,0.0007)+grid*uGrid;
      if(uPoster>0.5){ // poster floor: deep black panels, a single large cell grid, fwidth fade (no micro-grid, no moiré)
        float S=80.0; vec2 cc=abs(fract(vW.xz/S-0.5)-0.5)*S; float dmin=min(cc.x,cc.y); float fwm=max(max(fwidth(vW.x),fwidth(vW.z)),1e-4);
        float hw=0.38; float lw=max(hw,fwm*0.9); float core=(1.0-smoothstep(lw-fwm*0.5,lw+fwm*0.5,dmin))*sqrt(hw/lw)*0.62;
        float far=1.0-smoothstep(0.04,0.18,fwm/S), farL=1.0-smoothstep(0.2,0.62,fwm/S);
        float halo=exp(-dmin/0.7)*0.08*far*(0.35+0.65*df); float inter=exp(-length(cc)/1.8)*far*0.32;
        vec3 lc=mix(uLine,vec3(0.75,0.95,1.0),0.12);
        core*=0.78; inter*=0.7; halo*=0.85;
        float bev=smoothstep(hw,hw+0.45,dmin)*(1.0-smoothstep(hw+0.45,hw+2.0,dmin))*0.45;
        vec3 tile=vec3(0.0002,0.0004,0.0007)+vec3(0.003,0.010,0.013)*bev*(0.25+0.75*df);
        float nearK=0.35+0.65*smoothstep(10.0,100.0,vD);
        flatC=tile+lc*(core*(0.85+0.25*df)*farL+halo+inter)*nearK*(0.35+0.65*smoothstep(5.0,45.0,uCam.y-vW.y))*uGrid+vec3(0.8,0.97,1.0)*rd*(0.22+0.45*pulse)*(0.3+0.7*df)*0.45; }
      vec3 col=mix(rock,flatC,flatG);
      // lightning illumination
      vec3 fd=uFlashPos-vW; float fdl=max(length(fd),1.0); col+=vec3(0.22,0.36,0.62)*uFlash*exp(-fdl/uFlashR)*(0.05+0.3*max(dot(N,fd/fdl),0.0));
      // wet glossy floor: planar reflection (MED/HIGH) or fake city-glow reflection (LOW)
      float F=(0.04+0.96*pow(1.0-clamp(dot(V,N),0.0,1.0),5.0))*uGraze; float wet=flatG;
      if(uReflOn>0.5){ vec4 rc=uTexM*vec4(vW,1.0); vec2 uv=rc.xy/rc.w; uv+=vec2(sin(vW.x*0.35+vW.z*0.21),cos(vW.z*0.3))*0.0012;
        if(rc.w>0.0&&uv.x>0.0&&uv.x<1.0&&uv.y>0.0&&uv.y<1.0){ vec3 rf=texture2D(uRefl,uv).rgb;
          if(uL1>0.5){ vec2 px=vec2(0.0028,0.0036); rf=(rf+texture2D(uRefl,uv+vec2(px.x,0.)).rgb+texture2D(uRefl,uv-vec2(px.x,0.)).rgb+texture2D(uRefl,uv+vec2(0.,px.y)).rgb)*0.25; rf*=0.82; }
          vec3 rfp=rf*(0.25+0.75*smoothstep(0.35,1.2,max(max(rf.r,rf.g),rf.b))); col+=mix(rf*(0.15+0.85*F)*0.6*(0.5+0.5*(1.0-g1)),rfp*(0.2+0.6*F),uPoster)*wet*uReflK;
          if(uStreak>0.5){ vec3 st=vec3(0.0); for(int k=1;k<=3;k++){ float o=0.018*float(k)*(1.0+F); st+=(max(texture2D(uRefl,uv+vec2(0.0,o)).rgb-1.1,0.0)+max(texture2D(uRefl,uv-vec2(0.0,o)).rgb-1.1,0.0))*(1.15-0.3*float(k)); } col+=st*0.22*wet*(0.4+0.6*F)*uReflK; } } col+=uHaze*F*wet*0.2*uPoster; }
      else { vec2 tw=normalize(uTowerPos.xz-vW.xz+1e-4); float tl=pow(max(dot(normalize(-V.xz+1e-4),tw),0.0),40.0+60.0*uPoster); col+=(uHaze*(1.2-0.3*uPoster)*F+vec3(0.3,0.7,0.9)*tl*0.06)*wet; }
      // height fog (low haze lit by the city) + distance fog
      float hf=(1.0-exp(-vD*0.0011))*exp(-max(vW.y,0.0)/70.0)*0.6*uHFog; float hf2=(1.0-exp(-vD*0.00045))*exp(-max(vW.y,0.0)/220.0)*0.28*uHFog; col=mix(col,uFog*1.3+uHaze*0.25,clamp(hf+hf2,0.,1.));
      float f=1.0-exp(-uFogD*uFogD*vD*vD); col=mix(col,uFog,clamp(f,0.,1.));
      col=clamp(col,0.0,20.0); if(col.r!=col.r||col.g!=col.g||col.b!=col.b) col=uFog; gl_FragColor=vec4(col,1.0); }` });
  terrainMats[key] = m; return m;
}

// ---------- level definitions ----------
const canyonX = z => 170 * Math.sin(z / 520) + 60 * Math.sin(z / 175 + 1.3);
const canyonW = z => 52 + 14 * Math.sin(z / 310);
const L1H = i => { const q = Math.sin(i * 127.1 + 311.7) * 43758.5453; return q - Math.floor(q); };
const LEVELS = [
  { name: 'AIRFIELD', obj: 'TAKE OFF  ·  4 GATES  ·  SURVIVE 4 WAVES  ·  SINK THE CARRIER', size: [4400, 5200], center: [0, -1700], seg: [200, 236], fog: 0.0006, line: 0x5ff4ff, acc: 0xbffcff, mapR: 1400, bound: 2000, maxAlt: 1350, cloud: 1150, city: [1900, -6600], par: 0, light: 0.8,
    rock: 1,
    h(x, z) { const ax = Math.abs(x); let r = ridged(x / 700 + 3, z / 700) * 420 + fbm(x / 160, z / 160, 3) * 40; const mask = smooth(260, 1100, ax) * 1.0 + smooth(-2800, -3900, z) * 0.8 + smooth(300, 900, z);
      const ar = 1 - smooth(0, 30, Math.max(Math.abs(x + 150) - 205, Math.abs(z + 300) - 205)); // flat light-cycle arena pad
      r = Math.max(0, r * clamp(mask, 0, 1.2) - 40);
      if (r > 0) { const S = 48, t = r / S, f = Math.floor(t); r = (f + smooth(0.5, 0.82, t - f)) * S; } // terraced mesas with steep cliff bands
      if (ax > 420) { const cc = Math.abs(ax - (900 + Math.sin(z / 390 + (x > 0 ? 1 : 4)) * 150 + Math.sin(z / 130) * 28)); r *= smooth(24, 100, cc); } // slot canyons
      if (ax > 520 && z > -4100 && z < 800) { const I = Math.floor(x / 520), J = Math.floor(z / 520); // flat-topped buttes on the flanks
        for (let i = I - 1; i <= I + 1; i++) for (let j = J - 1; j <= J + 1; j++) { const hh = L1H(i * 7.31 + j * 3.17); if (hh < 0.5) continue;
          const bx = (i + 0.2 + 0.6 * L1H(i * 1.7 + j * 9.1)) * 520, bz = (j + 0.2 + 0.6 * L1H(i * 4.3 + j * 2.9)) * 520; if (Math.abs(bx) < 520) continue;
          const R = 70 + 80 * L1H(i * 5.1 + j * 1.3), top = 38 * Math.round(1 + 4 * L1H(i * 2.2 + j * 6.6)), d = Math.hypot(x - bx, z - bz); if (d < R * 1.35) r = Math.max(r, top * (1 - smooth(R * 0.8, R * 1.1, d))); } }
      return r + fbm(x / 90, z / 90, 2) * 3 * (1 - ar); } },
  { name: 'CANYON RUN', obj: 'CHASE THE LEADER THROUGH THE CANYON  ·  DEREZZ 3', size: [1500, 9400], center: [0, -4400], seg: [215, 900], fog: 0.0007, line: 0x5ff4ff, acc: 0xffa040, mapR: 700, bound: 99999, ceiling: 240, cloud: 720, city: [2400, -7000], par: 0.92, light: 1.6,
    h(x, z) { const d = Math.abs(x - canyonX(z)); const w = canyonW(z); const t = smooth(w, w + 30, d);
      return t * (175 + fbm(x / 120, z / 120, 4) * 90) + (1 - t) * fbm(x / 40, z / 40, 2) * 6 + smooth(w + 30, w + 300, d) * ridged(x / 300, z / 300, 3) * 120; } },
  { name: 'OPEN GRID', obj: '3 WAVES  ·  DARTS, WARDENS AND THE ARBITER GATE CRAFT', size: [7000, 7000], center: [0, 0], seg: [260, 260], fog: 0.00042, line: 0x5ff4ff, acc: 0xff7a1f, mapR: 1800, bound: 2800, maxAlt: 1450, cloud: 1300, city: [-1500, -6000], par: 0, light: 1.3,
    h(x, z) { const r = Math.hypot(x, z); return ridged(x / 800, z / 800 + 7) * 640 * smooth(2300, 3600, r) + fbm(x / 250, z / 250, 3) * 60 * smooth(2200, 2900, r); } },
  { name: 'CITY RUN', obj: 'FLY INTO THE MEGACITY  ·  STREET CHASE  ·  DEREZZ THE TOWER GUARDIAN', size: [6400, 17000], center: [0, -5600], seg: [70, 230], fog: 0.00036, line: 0x5ff4ff, acc: 0xff7a1f, mapR: 700, bound: 99999, ceiling: 330, ceilName: 'AIR-DEFENSE GRID', cloud: 1250, city: [0, -11500], par: 0, light: 1.0,
    h(x, z) { const ax = Math.abs(x); const m = Math.max(smooth(1450, 2300, ax), smooth(-12900, -13900, z), smooth(2300, 3200, z)); return m > 0 ? ridged(x / 650, z / 650 + 3) * 620 * m + fbm(x / 200, z / 200, 3) * 50 * m : 0; } },
];
const NL = LEVELS.length;

// ---------- world objects ----------
let level = null, terrain = null, levelGroup = new THREE.Group(); scene.add(levelGroup);
const TRACK = makeTrack();
function H(x, z) { return (level ? level.h(x, z) : 0) + TRACK.height(x, z); }
let levelFloor = null;
function buildTerrain(L) {
  const sx = Math.max(60, Math.round(L.seg[0] * TERRAIN_LOD)), sz = Math.max(60, Math.round(L.seg[1] * TERRAIN_LOD)); const g = new THREE.PlaneGeometry(L.size[0], L.size[1], sx, sz); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) + L.center[0], z = p.getZ(i) + L.center[1]; p.setXYZ(i, x, L.h(x, z), z); }
  g.computeBoundingSphere();
  // ridge (convexity) per vertex from the height grid (wide stencil, high ground only) -> thin light edges on cliff crests
  { const W = sx + 1, R = new Float32Array(p.count), dx = L.size[0] / sx, dz = L.size[1] / sz, hv = i => p.getY(i), vals = [];
    for (let iz = 2; iz < sz - 1; iz++) for (let ix = 2; ix < sx - 1; ix++) { const i = iz * W + ix, h = hv(i); const lap = (hv(i - 2) + hv(i + 2) - 2 * h) / (4 * dx * dx) + (hv(i - 2 * W) + hv(i + 2 * W) - 2 * h) / (4 * dz * dz);
      const v = -lap * smooth(20, 90, h); R[i] = v; if (v > 0) vals.push(v); }
    vals.sort((a, b) => a - b); const p90 = vals.length ? vals[Math.floor(vals.length * 0.9)] : 1; for (let i = 0; i < R.length; i++) R[i] = clamp(R[i] / (p90 || 1), 0, 1);
    g.setAttribute('aRidge', new THREE.BufferAttribute(R, 1)); }
  const m = new THREE.Mesh(g, terrainMaterial(new THREE.Color(L.line).multiplyScalar(0.85), new THREE.Color(L.acc).multiplyScalar(1.0), L.fog, 'terrain')); m.material.uniforms.uRock.value = L.rock ? 1 : 0;
  // infinite grid floor under / around terrain
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(30000, 30000).rotateX(-Math.PI / 2), terrainMaterial(new THREE.Color(L.line).multiplyScalar(0.55), new THREE.Color(0), L.fog, 'floor', 0.8)); floor.geometry.setAttribute('aRidge', new THREE.BufferAttribute(new Float32Array(floor.geometry.attributes.position.count), 1));
  floor.position.y = -2; levelGroup.add(floor); levelFloor = floor;
  return m;
}
function glowMat(color, k = 2.5) { const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k) }); m.toneMapped = false; return m; }
function addRunway() {
  const g = new THREE.Group();
  const strip = new THREE.Mesh(new THREE.BoxGeometry(40, 0.4, 900), new THREE.MeshStandardMaterial({ color: 0x020508, metalness: .9, roughness: .3 }));
  strip.position.set(0, 0.2, -400); g.add(strip);
  const lights = new THREE.InstancedMesh(new THREE.BoxGeometry(0.8, 0.5, 6), glowMat(0x5ff4ff, 3), 2 * 46 + 30); let k = 0; const M = new THREE.Matrix4();
  for (let i = 0; i < 46; i++) { for (const s of [-1, 1]) { M.makeTranslation(s * 19.5, 0.5, 40 - i * 20); lights.setMatrixAt(k++, M); } }
  for (let i = 0; i < 30; i++) { M.makeTranslation(0, 0.45, 20 - i * 30); lights.setMatrixAt(k++, M); }
  g.add(lights);
  // edge rails
  for (const s of [-1, 1]) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 900), glowMat(0xff7a1f, 2)); r.position.set(s * 22, 0.3, -400); g.add(r); }
  // hangar towers
  for (let i = 0; i < 4; i++) { const t = new THREE.Mesh(new THREE.BoxGeometry(14, 30 + i * 8, 14), new THREE.MeshStandardMaterial({ color: 0x03070c, metalness: .8, roughness: .4 })); t.position.set(70 + i * 22, (30 + i * 8) / 2, -60 - i * 70);
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(t.geometry), new THREE.LineBasicMaterial({ color: new THREE.Color(0x5ff4ff).multiplyScalar(2), toneMapped: false })); t.add(e); g.add(t); }
  levelGroup.add(g);
}
let gates = [];
function addGates() {
  const pts = [[0, 70, -1250], [-90, 110, -1850], [60, 150, -2450], [0, 120, -3050]];
  gates = pts.map((p, i) => { const m = new THREE.Mesh(new THREE.TorusGeometry(22, 0.9, 8, 48), glowMat(0x5ff4ff, 3)); m.position.set(...p);
    const inner = new THREE.Mesh(new THREE.TorusGeometry(19, 0.25, 6, 48), glowMat(0xffffff, 2)); m.add(inner);
    levelGroup.add(m); return { mesh: m, pos: new THREE.Vector3(...p), passed: false, r: 22 }; });
}

// v3 environment per level: light-line city + tower beam, light shafts, patrolling sentinels, light-cycle arena
let CITYRUN = null, CITYCY = [];
let ENV_LV = { city: null, shafts: null, sentinels: null, arena: null, anchor: new THREE.Vector3(), par: 0, ref: new THREE.Vector3() };
const lightning = makeLightning(scene, (segs, c, k, w) => fatLines(segs, c, k, w));
function addScenery(L, idx) {
  const rnd = (() => { let a = 9001 + idx * 17; return () => (a = (a * 1664525 + 1013904223) >>> 0) / 4294967296; })();
  const g = new THREE.Group(); const cx = L.center[0], cz = L.center[1];
  ENVU.uBase.value = L.cloud; lightning.freq = L.light;
  const anchor = new THREE.Vector3(L.city[0], 0, L.city[1]); ENV_LV.anchor.copy(anchor); ENV_LV.par = L.par; ENV_LV.ref.set(cx, 0, idx === 1 ? 150 : cz);
  const cityG = new THREE.Group(); g.add(cityG); ENV_LV.cityG = cityG;
  ENV_LV.city = buildCity(cityG, anchor, QS, rnd, { blocks: idx !== 3 }); ENVU.uTowerPos.value.copy(anchor);
  CITYRUN = idx === 3 ? buildCityRun(g, QS, makeCityMat, ENVU, rnd) : null; if (CITYRUN) cityDecor(g);
  ENVU.uKey.value.set(anchor.x - cx, 900, anchor.z - cz).normalize();
  ENV_LV.shafts = buildShafts(cityG, anchor, QS.shafts, rnd, null);
  ENV_LV.sentinels = buildSentinels(g, new THREE.Vector3(cx, 0, cz), qKey === 'low' ? 3 : idx === 1 ? 4 : 5, rnd);
  if (idx === 1) ENV_LV.sentinels.list.forEach(s => { s.r = 700 + rnd() * 700; s.cx = (rnd() < .5 ? -1 : 1) * (1000 + rnd() * 500); s.cz = -1500 - rnd() * 6000; s.y = 430 + rnd() * 150; });
  ENV_LV.arena = idx === 0 ? buildArena(g, -150, -300, 400, glowMat, true) : null;
  ENV_LV.far = idx === 0 ? buildLevel1Far(g, qKey, 0x0f4d58, L.acc, L.line) : null;
  if (idx === 0) CINE.mount(g, qKey, { line: L.line, acc: L.acc }); else CINE.clearMount();
  TRACK.build(idx, QS, g, L.line, L.acc);
  levelGroup.add(g);
}
const _pv = new THREE.Vector3(), _pw = new THREE.Vector3();
function updateEnv(dt, t) {
  ENVU.uTime.value = t; ENVU.uCamPos.value.copy(camera.position);
  if (ENV_LV.cityG && ENV_LV.par) { ENV_LV.cityG.position.set((camera.position.x - ENV_LV.ref.x) * ENV_LV.par, 0, (camera.position.z - ENV_LV.ref.z) * ENV_LV.par); ENVU.uTowerPos.value.copy(ENV_LV.anchor).add(ENV_LV.cityG.position); }
  lightning.update(dt, camera.position); if (ENV_LV.city && ENV_LV.city.update) ENV_LV.city.update(camera.position); if (CITYRUN) CITYRUN.update(camera.position, t, dt);
  hemi.intensity = 0.7 + ENVU.uFlash.value * 0.7;
  if (ENV_LV.sentinels) ENV_LV.sentinels.update(dt, t);
  if (ENV_LV.arena) ENV_LV.arena.update(Math.min(dt, 0.05));
  if (ENV_LV.far) ENV_LV.far.update(t);
  // lens-flare sources: tower beam base, lightning
  const fl = postUniforms.uFl.value, fc = postUniforms.uFlC.value; for (const v of fl) v.z = 0;
  const put = (i, wp, I, col) => { _pv.copy(wp).project(camera); if (_pv.z > 1 || Math.abs(_pv.x) > 1.1 || Math.abs(_pv.y) > 1.1) return; fl[i].set(_pv.x * 0.5 + 0.5, _pv.y * 0.5 + 0.5, I); fc[i].set(col); };
  if (QS.flares) { _pw.set(ENVU.uTowerPos.value.x, Math.min(ENVU.uBase.value - 80, 1500), ENVU.uTowerPos.value.z); put(0, _pw, 0.35, 0x8fe8ff);
    if (lightning.flareI > 0.05) put(1, lightning.flarePos, lightning.flareI * 1.2, 0xcfe4ff);
    if (ENVU.uRays.value > 0.05) { _pw.copy(camera.position).addScaledVector(ENVU.uMoon.value, 4000); put(2, _pw, 0.22 + 0.12 * ENVU.uRays.value, 0xb8f0ff); } }
}

// v17: level-1 teal grade, moon rays, warm fill, height-fog weight, tasteful bloom
let BLOOM_CHASE = 0.9, BLOOM_COCK = 0.4;
function applyLevelGrade(idx) {
  const L1 = idx === 0;
  if (idx === 1) { FOG.set(0x041b23); ENVU.uHaze.value.set(0x0b3c48); }
  else { FOG.set(L1 ? 0x04122a : 0x06262f); ENVU.uHaze.value.set(L1 ? 0x0a2f50 : 0x0f4d58); }
  scene.fog.color.copy(FOG); if (level) scene.fog.density = level.fog * (L1 ? 0.88 : 1);
  hemi.color.set(L1 ? 0x1a6a8c : 0x2a55e0); hemi.groundColor.set(L1 ? 0x03060a : 0x010104); hemi.intensity = L1 ? 0.52 : 0.7;
  sun.color.set(L1 ? 0xb8f4ff : 0x9fe8ff); sun.intensity = L1 ? 1.45 : 1.2;
  sun.position.set(L1 ? -500 : -300, L1 ? 780 : 500, L1 ? 280 : 200);
  ENVU.uMoon.value.copy(sun.position).normalize(); ENVU.uMoonCol.value.set(L1 ? 0xb8f0ff : 0x9fe8ff);
  ENVU.uRays.value = L1 ? (qKey === 'low' ? 0.4 : 1) : 0; ENVU.uL1.value = L1 ? 1 : 0;
  postUniforms.uGrade.value = L1 ? 1.15 : 1; postUniforms.uFx.value = qKey === 'low' ? 0 : 1;
  renderer.toneMappingExposure = L1 ? 1.12 : 1.05;
  BLOOM_CHASE = L1 ? 0.86 : 0.9; BLOOM_COCK = 0.4;
  if (bloom) { bloom.strength = BLOOM_CHASE; bloom.threshold = L1 ? 0.66 : 0.72; bloom.radius = L1 ? 0.5 : 0.42; }
  if (CINE.warm) { CINE.warm.visible = L1; CINE.warm.intensity = L1 ? 0.32 : 0; }
  for (const m of Object.values(terrainMats)) if (m.uniforms.uHFog) m.uniforms.uHFog.value = L1 ? 1.35 : 1;
}

// ---------- light-jet model ----------
function edgeLines(geo, color, k = 3) { return new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), new THREE.LineBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), toneMapped: false })); }
const bodyMat = new THREE.MeshStandardMaterial({ color: 0x03060b, metalness: 0.92, roughness: 0.22, emissive: 0x00060c }); SHARED_MATS.add(bodyMat);
const lineMatCache = {};
function fatLineMat(color, k, width) { const key = color + '_' + k + '_' + width; if (lineMatCache[key]) return lineMatCache[key];
  const m = new LineMaterial({ color: 0xffffff, linewidth: width, worldUnits: false, transparent: false, toneMapped: false, fog: false }); m.color.set(color).multiplyScalar(k);
  m.resolution.set(innerWidth * renderer.getPixelRatio(), innerHeight * renderer.getPixelRatio()); lineMats.push(m); return (lineMatCache[key] = m); }
function fatLines(segs, color, k, width) { const g = new LineSegmentsGeometry(); g.setPositions(segs); const l = new LineSegments2(g, fatLineMat(color, k, width)); l.frustumCulled = false; return l; }
// ---------- trails (light ribbons) ----------
const TRAIL_N = 110;
class Trail { // v5 light-ribbon: 3 verts across (dim edge / hot core / dim edge), core whitens near the source
  constructor(color, core = 1) {
    this.pts = []; const pos = new Float32Array(TRAIL_N * 3 * 3), col = new Float32Array(TRAIL_N * 3 * 3); this.core = core;
    const idx = []; for (let i = 0; i < TRAIL_N - 1; i++) { const a = i * 3; idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3, a + 1, a + 2, a + 4, a + 2, a + 5, a + 4); }
    this.geo = new THREE.BufferGeometry(); this.geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); this.geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); this.geo.setIndex(idx);
    this.mesh = new THREE.Mesh(this.geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false }));
    this.mesh.frustumCulled = false; this.color = color.clone(); scene.add(this.mesh); this.acc = 1;
  }
  push(p, wv, w, dt) { const rec = [p.clone(), wv.clone().multiplyScalar(w)];
    if (!this.pts.length) { this.pts.unshift(rec); return; }
    const a = this.pts[0][0], aw = this.pts[0][1], d = a.distanceTo(p);
    if (d > 90) { this.pts.length = 0; this.pts.unshift(rec); return; }
    const STEP = 1.35;
    if (d >= STEP) {
      const nAdd = Math.min(10, Math.floor(d / STEP));
      for (let i = 1; i <= nAdd; i++) {
        const t = (i * STEP) / d; if (t >= 0.999) break;
        const mid = [a.clone().lerp(p, t), aw.clone().lerp(rec[1], t)];
        this.pts.unshift(mid); if (this.pts.length > TRAIL_N) this.pts.pop();
      }
      this.pts.unshift(rec); if (this.pts.length > TRAIL_N) this.pts.pop();
    } else this.pts[0] = rec; }
  update() { const pos = this.geo.attributes.position.array, col = this.geo.attributes.color.array; const n = this.pts.length; if (!n) return; const C = this.color; const cp = camera.position;
    for (let i = 0; i < TRAIL_N; i++) { const P = this.pts[Math.min(i, n - 1)]; const k = i * 9; const tp = 1 - i / TRAIL_N; const wk = i < n ? 0.3 + 0.7 * Math.pow(tp, 0.5) : 0;
      const wx = P[1].x * wk, wy = P[1].y * wk, wz = P[1].z * wk;
      pos[k] = P[0].x + wx; pos[k + 1] = P[0].y + wy; pos[k + 2] = P[0].z + wz; pos[k + 3] = P[0].x; pos[k + 4] = P[0].y; pos[k + 5] = P[0].z; pos[k + 6] = P[0].x - wx; pos[k + 7] = P[0].y - wy; pos[k + 8] = P[0].z - wz;
      const cdx = P[0].x - cp.x, cdy = P[0].y - cp.y, cdz = P[0].z - cp.z; const nf = clamp((Math.sqrt(cdx * cdx + cdy * cdy + cdz * cdz) - 1.6) / 9, 0, 1);
      const f = i < n ? nf * (Math.min(1, tp * 2.2) * (0.88 + 0.12 * Math.sin(i * 0.9)) + 0.08) : 0; const hot = Math.pow(tp, 6) * this.core;
      for (let j = 0; j < 3; j++) { const e = j === 1 ? 0.72 : 0.24; const h = j === 1 ? hot * 0.5 : 0; const o = k + j * 3; col[o] = (C.r + (1 - C.r) * h) * f * e; col[o + 1] = (C.g + (1 - C.g) * h) * f * e; col[o + 2] = (C.b + (1 - C.b) * h) * f * e; } }
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.color.needsUpdate = true; }
  dispose() { scene.remove(this.mesh); this.geo.dispose(); }
}

// ---------- particles (voxel derez) ----------
const PMAX = 2600;
const pMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ toneMapped: false }), PMAX);
pMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); pMesh.frustumCulled = false; scene.add(pMesh);
pMesh.setColorAt(0, new THREE.Color()); 
const parts = []; for (let i = 0; i < PMAX; i++) parts.push({ life: 0, pos: new THREE.Vector3(), vel: new THREE.Vector3(), c: new THREE.Color(), rot: new THREE.Euler(), s: 1, max: 1, g: 0, spin: 0, hold: 0 });
let pCursor = 0;
function spawnP(pos, vel, color, size, life, grav = 0, spin = 3) { const p = parts[pCursor]; pCursor = (pCursor + 1) % PMAX;
  p.pos.copy(pos); p.vel.copy(vel); p.c.copy(color); p.s = size; p.life = life; p.max = life; p.g = grav; p.rot.set(Math.random() * 6, Math.random() * 6, 0); p.spin = spin * (Math.random() - .5); p.hold = 0; return p; }
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
function updateParticles(dt) {
  for (let i = 0; i < PMAX; i++) { const p = parts[i];
    if (p.life <= 0) { _m4.makeScale(0, 0, 0); pMesh.setMatrixAt(i, _m4); continue; }
    if (p.hold > 0) { p.hold -= dt; _q.setFromEuler(p.rot); _m4.compose(p.pos, _q, _s.setScalar(p.s)); pMesh.setMatrixAt(i, _m4); _c.copy(p.c).multiplyScalar(p.hold < 0.06 ? 2.2 : 0.9); pMesh.setColorAt(i, _c); if (p.hold <= 0) p.pos.addScaledVector(p.vel, 0.02); continue; }
    p.life -= dt; p.vel.y -= p.g * dt; p.vel.multiplyScalar(1 - 0.9 * dt); p.pos.addScaledVector(p.vel, dt);
    const gh = H(p.pos.x, p.pos.z); if (p.pos.y < gh + p.s * .5) { p.pos.y = gh + p.s * .5; p.vel.y *= -0.3; p.vel.x *= .6; p.vel.z *= .6; }
    p.rot.x += p.spin * dt; p.rot.y += p.spin * dt * .7; const t = clamp(p.life / p.max, 0, 1);
    _q.setFromEuler(p.rot); _s.setScalar(p.s * (0.3 + 0.7 * t)); _m4.compose(p.pos, _q, _s); pMesh.setMatrixAt(i, _m4);
    _c.copy(p.c).multiplyScalar(0.2 + 2.8 * t * t); pMesh.setColorAt(i, _c); }
  pMesh.instanceMatrix.needsUpdate = true; if (pMesh.instanceColor) pMesh.instanceColor.needsUpdate = true;
}
const flashTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); const gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
const flashes = [];
const FEEL_W = new THREE.Color(1, 1, 1);
const RING_GEO = new THREE.TorusGeometry(1, 0.035, 4, 48);
const FLASH_MAT = { map: flashTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false, fog: false };
function takeFlash(ring) {
  let f = flashes.find(x => !x.busy && !!x.ring === !!ring);
  if (!f) {
    if (ring) { const m = new THREE.Mesh(RING_GEO, new THREE.MeshBasicMaterial({ color: FEEL_W, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false })); f = { s: m, ring: true, busy: false }; }
    else { const m = new THREE.SpriteMaterial({ ...FLASH_MAT, color: new THREE.Color(1, 1, 1) }); const s = new THREE.Sprite(m); f = { s, ring: false, busy: false }; }
    flashes.push(f);
  }
  f.busy = true; f.s.visible = true; if (!f.s.parent) scene.add(f.s); return f;
}
function flash(pos, color, size, life) { const f = takeFlash(false); f.life = life; f.max = life; f.size = size; f.s.material.color.copy(color).multiplyScalar(3); f.s.material.opacity = 1; f.s.position.copy(pos); f.s.scale.setScalar(size * .3); }
function ring(pos, color) { const f = takeFlash(true); f.life = 0.7; f.max = 0.7; f.size = 40; f.s.material.color.copy(color).multiplyScalar(2.2); f.s.material.opacity = 1; f.s.position.copy(pos); f.s.scale.setScalar(2); f.s.lookAt(camera.position); }
function updateFlashes(dt) { for (const f of flashes) { if (!f.busy) continue; f.life -= dt; const t = 1 - f.life / f.max;
  if (f.ring) f.s.scale.setScalar(2 + t * f.size); else f.s.scale.setScalar(f.size * (0.3 + t * 0.9));
  f.s.material.opacity = clamp(f.life / f.max, 0, 1); if (f.life <= 0) { f.busy = false; f.s.visible = false; } } }
function sparkN(n) { return Math.max(3, Math.round(n * (qKey === 'low' ? 0.4 : qKey === 'med' ? 0.72 : 1))); }
function burstN(n) { return Math.max(4, Math.round(n * (qKey === 'low' ? 0.35 : qKey === 'med' ? 0.7 : 1))); }
function sparks(pos, color, n = 10, spd = 25) { const N = sparkN(n); for (let i = 0; i < N; i++) spawnP(pos, _v.randomDirection().multiplyScalar(spd * (0.4 + Math.random())), Math.random() < .5 ? color : FEEL_W, 0.35 + Math.random() * 0.35, 0.35 + Math.random() * 0.4, 10); }
// v29 hit-feel: shake + kick, hit-stop, vibrate, juicier marker. Skips the lift intro. No per-hit allocs (pooled flashes, recycled particles).
const FEEL = { stopT: 0, stopCd: 0, kick: 0, markKill: 0, lastVib: -9, nHit: 0, nKill: 0 };
const camKick = new THREE.Vector3();
function feelCine() { return !!(CINE && (CINE.inCine() || (CINE.kind === 'lift' && CINE.t > 0))) || (typeof introT === 'number' && introT > 0.2); }
function feelUpdate(dt) {
  if (FEEL.stopT > 0) FEEL.stopT = Math.max(0, FEEL.stopT - dt);
  if (FEEL.stopCd > 0) FEEL.stopCd = Math.max(0, FEEL.stopCd - dt);
  if (FEEL.markKill > 0) FEEL.markKill = Math.max(0, FEEL.markKill - dt);
  FEEL.kick = Math.max(0, FEEL.kick - dt * 8);
  camKick.multiplyScalar(Math.exp(-14 * dt));
}
function rumble(pat) {
  if (feelCine() || !game || game.state !== 'play') return;
  const now = game.time || 0; if (now - FEEL.lastVib < 0.08) return; FEEL.lastVib = now;
  try { if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(pat); } catch (e) { }
}
function pulseHitStop(sec) { if (feelCine()) return; FEEL.stopT = Math.max(FEEL.stopT, sec); }
function juice(kind, o = {}) {
  const kill = kind === 'kill', hurt = kind === 'hurt', heavy = !!(o.heavy || (o.dmg && o.dmg > 20) || kill);
  if (kill) FEEL.nKill++; else FEEL.nHit++;
  if (o.trauma != null) addTrauma(o.trauma);
  else if (kill) { /* death FX already adds distance-scaled trauma */ }
  else if (hurt) { /* caller already added trauma */ }
  else addTrauma(heavy ? 0.24 : 0.16);
  const kAmp = kill ? 0.9 : hurt ? 0.58 : heavy ? 0.42 : 0.3;
  FEEL.kick = Math.max(FEEL.kick, kAmp);
  if (!feelCine()) {
    const a = kill ? 1.35 : hurt ? 0.85 : 0.55;
    camKick.x += (Math.random() - 0.5) * a; camKick.y += (Math.random() - 0.5) * a * 0.7;
  }
  if (o.fromPlayer) { if (game) game.hitMarker = Math.max(game.hitMarker || 0, kill ? 0.22 : 0.18); if (kill) FEEL.markKill = 0.22; }
  if (kill) pulseHitStop(0.06); else if (heavy || hurt) pulseHitStop(0.05); else if (FEEL.stopCd <= 0) { pulseHitStop(0.04); FEEL.stopCd = 0.12; }
  if (kill) rumble([16, 30, 32]); else if (hurt) rumble(30); else rumble(14);
  if (kill && Aud.kill) { const vol = o.vol != null ? o.vol : 1, pan = o.pan != null ? o.pan : 0; Aud.kill(vol, pan, !!o.big); }
}
const _sh = { inv: new THREE.Matrix4(), a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3(), l: new THREE.Vector3(), q: new THREE.Quaternion(), e: new THREE.Euler() };
function shatter(obj, col, n, vel, opt = {}) {
  if (!obj) return; obj.updateMatrixWorld(true); const src = []; let tot = 0;
  obj.traverse(o => { if (!o.isMesh || o.isInstancedMesh || !o.visible && o !== obj || !o.geometry || !o.geometry.attributes.position) return; const m = o.material; if (m && (m.blending === THREE.AdditiveBlending || m.transparent && m.opacity < 0.3)) return;
    const pa = o.geometry.attributes.position, ix = o.geometry.index; const tri = ix ? ix.count / 3 : pa.count / 3; if (tri < 1) return; src.push({ o, pa, ix, tri }); tot += Math.sqrt(tri); });
  if (!src.length) return; const W = new THREE.Color(1, 1, 1), vs = opt.vox || 0.55, seen = new Set(); _sh.inv.copy(obj.matrixWorld).invert(); obj.getWorldQuaternion(_sh.q); _sh.e.setFromQuaternion(_sh.q);
  const ctr = new THREE.Vector3().setFromMatrixPosition(obj.matrixWorld); const axis = opt.axis || 'z', sweep = opt.sweep ?? 0.45; const pts = [];
  for (let k = 0; k < n * 4 && pts.length < n; k++) { let r = Math.random() * tot, S = src[0]; for (const s of src) { r -= Math.sqrt(s.tri); if (r <= 0) { S = s; break; } }
    const f = Math.floor(Math.random() * S.tri) * 3, i0 = S.ix ? S.ix.getX(f) : f, i1 = S.ix ? S.ix.getX(f + 1) : f + 1, i2 = S.ix ? S.ix.getX(f + 2) : f + 2;
    let u = Math.random(), v = Math.random(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
    _sh.a.fromBufferAttribute(S.pa, i0); _sh.b.fromBufferAttribute(S.pa, i1); _sh.c.fromBufferAttribute(S.pa, i2); _sh.a.multiplyScalar(1 - u - v).addScaledVector(_sh.b, u).addScaledVector(_sh.c, v).applyMatrix4(S.o.matrixWorld);
    _sh.l.copy(_sh.a).applyMatrix4(_sh.inv); const key = Math.round(_sh.l.x / vs) + ',' + Math.round(_sh.l.y / vs) + ',' + Math.round(_sh.l.z / vs); if (seen.has(key)) continue; seen.add(key);
    pts.push([_sh.l.clone().divideScalar(vs).round().multiplyScalar(vs), _sh.a.clone()]); }
  let lo = 1e9, hi = -1e9; for (const [l] of pts) { lo = Math.min(lo, l[axis]); hi = Math.max(hi, l[axis]); }
  for (const [l, w] of pts) { const s = (l[axis] - lo) / Math.max(hi - lo, 1e-3); const wp = l.clone().applyMatrix4(obj.matrixWorld);
    const out = wp.clone().sub(ctr); const d = out.length() || 1; const vv = out.multiplyScalar((opt.burst || 10) * (0.5 + Math.random()) / d).add(_v.randomDirection().multiplyScalar(4)); if (vel) vv.addScaledVector(vel, 0.45);
    const P = spawnP(wp, vv, Math.random() < 0.8 ? col : W, vs * (obj.scale.x || 1) * 0.92, 1.1 + Math.random() * 1.3, opt.grav ?? 7, 5); P.rot.copy(_sh.e); P.hold = 0.04 + s * sweep + Math.random() * 0.05; }
  return pts.length;
}
const SHN = () => qKey === 'low' ? 110 : qKey === 'med' ? 190 : 280;
const SHIELD = (() => { // v22: hex energy bubble — fresnel rim, impact ripples, low-integrity flicker, break + reboot; smaller bubble around the light-cycle
  const U = { uH: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 1, -9)) }, uT: { value: 0 }, uVis: { value: 0 }, uLow: { value: 0 }, uBrk: { value: 9 }, uUp: { value: 9 }, uC: { value: new THREE.Color(0.04, 0.42, 1.0) }, uC2: { value: new THREE.Color(1.0, 0.26, 0.04) } };
  const m = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide,
    vertexShader: `varying vec3 vN,vV,vL; void main(){ vL=normalize(position); vN=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `uniform vec4 uH[4]; uniform float uT,uVis,uLow,uBrk,uUp; uniform vec3 uC,uC2; varying vec3 vN,vV,vL;
      float h21(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      void main(){ float ndv=abs(dot(normalize(vN),normalize(vV))); float fr=pow(1.0-ndv,3.0);
        vec2 p=vec2(atan(vL.z,vL.x)*(18.0/6.2832),asin(clamp(vL.y,-1.,1.))*3.2); vec2 r=vec2(1.0,1.732),hh=r*0.5;
        vec2 ga=mod(p,r)-hh, gb=mod(p-hh,r)-hh; vec2 g=dot(ga,ga)<dot(gb,gb)?ga:gb; vec2 id=p-g; vec2 ag=abs(g);
        float hd=max(dot(ag,vec2(0.5,0.866)),ag.x); float edge=smoothstep(0.38,0.49,hd); float rnd=h21(id);
        float a=uVis*(fr*0.5+edge*(0.035+0.32*fr));
        a*=0.75+0.25*sin(uT*3.0+rnd*6.28+vL.y*4.0);
        for(int i=0;i<4;i++){ float age=uT-uH[i].w; if(age<0.0||age>1.0) continue; float d=acos(clamp(dot(vL,normalize(uH[i].xyz)),-1.,1.));
          float rr=age*3.6; float ring=exp(-pow((d-rr)*6.0,2.0)); float core=exp(-d*5.0)*max(0.0,1.0-age/0.3); float k=1.0-age;
          a+=(ring*(0.1+edge*0.8)+core*(0.18+edge*0.55)+edge*0.15*exp(-d*2.0))*k*k*uVis; }
        float up=clamp(uUp,0.0,1.0); if(uUp<1.0){ float sw=1.0-abs(vL.y-(up*2.4-1.2))*3.0; a+=max(sw,0.0)*(0.25+edge)*(1.0-up); }
        float bk=uBrk; if(bk<1.0){ if(rnd<bk*1.35-0.1) discard; a+=edge*0.9*(1.0-bk)*(0.5+fr); }
        vec3 col=mix(uC,uC2,uLow); a=min(a,0.75);
        gl_FragColor=vec4(col*a,1.0); }` });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 20), m); mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = 5; scene.add(mesh);
  const SJ = new THREE.Vector3(8.5, 3.6, 9.5), SB = new THREE.Vector3(3.4, 2.55, 6.3); const sc = new THREE.Vector3().copy(SJ);
  let k = 0, last = -9, broken = false, brkT = 9, upT = 9, sput = 0; const ctr = new THREE.Vector3(), q = new THREE.Quaternion();
  const frame = () => { const p = player; const B = p && p.bk; if (B && B.m > 0.5) { const bm = bikeMesh(); ctr.copy(bm.position); ctr.y += 1.2 * BIKE_SC; q.copy(bm.quaternion); sc.copy(SB).multiplyScalar(BIKE_SC); } else { ctr.copy(p.pos); q.copy(p.q); sc.copy(SJ); } };
  return { get broken() { return broken; },
    hit(at) { const p = player; if (!p || !p.alive || !p.mesh) return; frame(); const l = at.clone().sub(ctr).applyQuaternion(q.clone().invert());
      l.set(l.x / sc.x, l.y / sc.y, l.z / sc.z); if (l.lengthSq() < 1e-4) l.set(0, 1, 0); if (broken) { sput = 0.25; return; }
      U.uH.value[k].set(l.x, l.y, l.z, U.uT.value); k = (k + 1) % 4; last = U.uT.value; },
    reset() { broken = false; brkT = 9; upT = 9; last = -9; U.uH.value.forEach(v => v.w = -9); },
    update(dt) { U.uT.value += dt; const p = player; brkT += dt; upT += dt; sput = Math.max(0, sput - dt);
      if (!p || !p.alive || !p.mesh) { mesh.visible = false; return; } const f = clamp(p.hp / (p.maxHp || 100), 0, 1); const t = U.uT.value; frame();
      if (!broken && f < 0.25 && p.hp < (p.maxHp || 100)) { broken = true; brkT = 0; // shield collapse: hex shards burst off the bubble
        const N = QS.name === 'LOW' ? 16 : 34; for (let i = 0; i < N; i++) { _v.randomDirection(); const o = _v2.set(_v.x * sc.x, _v.y * sc.y, _v.z * sc.z).applyQuaternion(q).add(ctr); spawnP(o, _w.copy(_v).applyQuaternion(q).multiplyScalar(14 + Math.random() * 16).addScaledVector(p.vel, 0.85), i % 3 ? U.uC.value : U.uC2.value, 0.35 + Math.random() * 0.35, 0.6 + Math.random() * 0.5, 6, 2); }
        flash(ctr, U.uC2.value, 6, 0.12); Aud.shieldBreak(1); showMsg('SHIELD DOWN', '', 0.9); }
      if (broken && f > 0.45) { broken = false; upT = 0; Aud.shieldUp(1); }
      const hitV = clamp(1 - (t - last) / 1.0, 0, 1); let vis = hitV, low = clamp((0.5 - f) / 0.25, 0, 1);
      if (!broken && f < 0.5) { const fl = Math.sin(t * 31.0) * Math.sin(t * 7.3 + 1.7); vis = Math.max(vis * (fl > -0.2 ? 1 : 0.25), (fl > 0.55 ? 0.28 : 0.05) * low); }
      if (broken) { low = 1; vis = sput > 0 ? 0.35 * (Math.sin(t * 60) > 0 ? 1 : 0.2) : 0; }
      if (brkT < 1) vis = Math.max(vis, 1); if (upT < 1) vis = Math.max(vis, 0.6 * (1 - upT));
      U.uVis.value = vis; U.uLow.value = low; U.uBrk.value = brkT < 1 ? brkT / 0.8 : 9; U.uUp.value = upT;
      const on = (vis > 0.01 || brkT < 0.8) && camBlend < 0.45; mesh.visible = on; if (on) { mesh.position.copy(ctr); mesh.quaternion.copy(q); mesh.scale.copy(sc); } } };
})();
function derez(plane) {
  const col = plane.team === 0 ? CYAN : ORANGE; const pos = plane.pos;
  flash(pos, col, 80, 0.55); flash(pos, FEEL_W, 36, 0.22); ring(pos, col);
  // voxels sampled over the jet's shape
  shatter(plane.mesh, col, SHN(), plane.vel, { burst: 12 });
  const nShard = burstN(90), nChunk = burstN(14);
  for (let i = 0; i < nShard; i++) { const u = Math.random(); let lx, lz;
    if (u < 0.45) { lx = (Math.random() - .5) * 1.4; lz = -5.5 + Math.random() * 9.5; } else { lx = (Math.random() * 2 - 1) * 6.4; lz = -2.2 + Math.abs(lx) * 0.55 + Math.random() * 1.0; }
    _v.set(lx, (Math.random() - .5) * .6, lz).applyQuaternion(plane.q).add(pos);
    _v2.copy(_v).sub(pos).normalize().multiplyScalar(8 + Math.random() * 30).addScaledVector(plane.vel, 0.55);
    spawnP(_v, _v2, Math.random() < 0.75 ? col : FEEL_W, 0.35 + Math.random() * 0.9, 1.2 + Math.random() * 1.6, 6 + Math.random() * 12); }
  for (let i = 0; i < nChunk; i++) spawnP(pos, _v.randomDirection().multiplyScalar(25 + Math.random() * 30).addScaledVector(plane.vel, .4), col, 1.6 + Math.random() * 1.6, 2.5 + Math.random(), 20, 6);
  { const a = audioPos(pos); Aud.explode(plane.isPlayer ? 1 : Math.max(0.35, a.vol), plane.isPlayer ? 0 : a.pan, plane.leader || plane.isPlayer); }
  addTrauma(plane.isPlayer ? 1 : clamp(1 - pos.distanceTo(camera.position) / 600, 0.15, 0.7));
  CINE.boom(pos, col, plane.isPlayer ? 1.6 : 1, !!(plane.leader || plane.isPlayer));
  { const a = audioPos(pos); juice('kill', { at: pos, color: col, fromPlayer: !plane.isPlayer, big: !!(plane.leader || plane.isPlayer), vol: plane.isPlayer ? 1 : Math.max(0.35, a.vol), pan: plane.isPlayer ? 0 : a.pan }); }
}

// ---------- bullets ----------
const BMAX = 500;
const bMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 0.22, 7), new THREE.MeshBasicMaterial({ toneMapped: false, fog: false }), BMAX);
bMesh.frustumCulled = false; bMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(bMesh); bMesh.setColorAt(0, new THREE.Color());
const bullets = []; for (let i = 0; i < BMAX; i++) bullets.push({ life: 0 }); let bCursor = 0;
const BSPD = 620;
function fireBullet(owner, pos, dir) { const b = bullets[bCursor]; bCursor = (bCursor + 1) % BMAX;
  b.pos = pos.clone(); b.vel = dir.clone().multiplyScalar(BSPD).add(owner.vel); b.life = 1.4; b.owner = owner; b.dmg = owner.dmg; b.team = owner.team; }
const _xAx = new THREE.Vector3(1, 0, 0), _dn = new THREE.Vector3(0, -1, 0);
const _seg = new THREE.Vector3(), _w = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _z = new THREE.Vector3(0, 0, 1);
const GATE_ARM = [[-28, 3, 8], [-14, 3, 8], [0, 3, 8], [14, 3, 8], [28, 3, 8], [-31, -18, 7], [31, -18, 7], [0, -6, 7]].map(([x, y, r]) => ({ c: new THREE.Vector3(x, y, 0), r }));
function gateArmor(p, start, seg) { for (const a of (p.armor || GATE_ARM)) { const t = segSphere(start, seg, _v.copy(a.c).applyQuaternion(p.q).add(p.pos), a.r); if (t >= 0) return t; } return -1; }
function updateBullets(dt) {
  for (let i = 0; i < BMAX; i++) { const b = bullets[i];
    if (b.life <= 0) { _m4.makeScale(0, 0, 0); bMesh.setMatrixAt(i, _m4); continue; }
    b.life -= dt; const start = _w.copy(b.pos); _seg.copy(b.vel).multiplyScalar(dt); b.pos.add(_seg);
    if (CITYRUN && CITYRUN.inside(b.pos)) { b.life = 0; if (Math.random() < 0.35) spawnP(b.pos, _v.randomDirection().multiplyScalar(12), b.team ? ORANGE : CYAN, 0.25, 0.3, 6); continue; }
    // hit test: segment vs sphere
    for (const p of planes) { if (!p.alive || p.team === b.team || p.parked) continue;
      const toC = _v.copy(p.pos).sub(start); const L2 = _seg.lengthSq(); const t = clamp(toC.dot(_seg) / L2, 0, 1);
      const d2 = _v2.copy(start).addScaledVector(_seg, t).distanceToSquared(p.pos);
      if (d2 < p.radius * p.radius) {
        if (p.type === 'gate') { let hw = null; for (const w of p.mesh.userData.weak) { if (w.hp > 0 && segSphere(start, _seg, w.g.getWorldPosition(_a3), w.r || 7.5) >= 0) { hw = w; break; } }
          if (hw) { b.life = 0; hitGateWeak(p, hw, hw.g.getWorldPosition(new THREE.Vector3()), b); break; }
          const ta = gateArmor(p, start, _seg); if (ta >= 0) { b.life = 0; const at = start.clone().addScaledVector(_seg, ta); sparks(at, ORANGE, 4, 14); if (b.owner === player) Aud.tick(); break; } continue; }
        if (p.isPlayer && p.evadeT > 0) { game.evadeFx = 0.7; continue; }
        b.life = 0; hitPlane(p, b, _v2.copy(start).addScaledVector(_seg, t)); break; } }
    if (b.life > 0 && b.team === 0) for (const tu of turrets) { if (tu.alive && segSphere(start, _seg, tu.pos, tu.radius) >= 0) { b.life = 0; hitTurret(tu, start.clone().addScaledVector(_seg, 0.5), b); break; } }
    if (b.life > 0 && CY.on && b.pos.y < CY.y + 12) cyclesHitBullet(b, start, _seg);
    if (b.life > 0 && EB.on && b.team === 0 && b.pos.y < H(b.pos.x, b.pos.z) + 14) ebHitBullet(b, start, _seg);
    if (b.life > 0 && b.pos.y < H(b.pos.x, b.pos.z)) { b.life = 0; sparks(b.pos, b.team ? ORANGE : CYAN, 5, 15); }
    if (b.life <= 0) { _m4.makeScale(0, 0, 0); bMesh.setMatrixAt(i, _m4); continue; }
    _q.setFromUnitVectors(_z, _v.copy(b.vel).normalize()); _s.set(1, 1, 1); _m4.compose(b.pos, _q, _s); bMesh.setMatrixAt(i, _m4);
    _c.copy(b.team ? ORANGE : CYAN).multiplyScalar(4); bMesh.setColorAt(i, _c); }
  bMesh.instanceMatrix.needsUpdate = true; if (bMesh.instanceColor) bMesh.instanceColor.needsUpdate = true;
}

// ---------- planes ----------
const planes = [];
let player = null;
const save = (() => { let s = null; try { s = JSON.parse(localStorage.getItem('skygrid') || 'null'); } catch (e) { } if (!s || typeof s !== 'object') s = {}; s.lvl = Math.max(1, Math.floor(+s.lvl) || 1); if (!s.up || typeof s.up !== 'object') s.up = { engine: 0, guns: 0, armor: 0 }; return s; })();
function persist() { try { localStorage.setItem('skygrid', JSON.stringify(save)); } catch (e) { } }
// v31 progression (prog.js): XP / pilot level / coins / upgrade tiers. RUNFX = gameplay modifiers snapshot taken at mission start.
const PROG = createProg({ legacyUp: save.up }); let RUNFX = PROG.effects(); let lockSec = 0.75;
const addScore = n => { game.score = Math.round((game.score || 0) + n * RUNFX.score); };
// ======================= v4: enemy craft, smart AI, AA turrets, flak =======================
// All designs are original: dark glossy hulls, orange/red light-lines, engine glows, animated parts.
const hullMat = new THREE.MeshStandardMaterial({ color: 0x06080c, metalness: 0.95, roughness: 0.16, emissive: 0x020101 }); SHARED_MATS.add(hullMat);
const panelMat = new THREE.MeshStandardMaterial({ color: 0x0c0f15, metalness: 0.85, roughness: 0.3 }); SHARED_MATS.add(panelMat);
const ENEMY = {
  interceptor: { name: 'DART', hp: 1, spd: 1.1, turn: 1.1, radius: 6.5, col: 0xff6a14, derez: 0xff8a2a, score: 100, tip: 5.8, eng: 'interceptor' },
  gunship: { name: 'WARDEN', hp: 2.6, spd: 0.85, turn: 0.72, radius: 10, col: 0xff3a16, derez: 0xff3010, score: 200, tip: 5.6, eng: 'gunship' },
  gate: { name: 'ARBITER', hp: 1, spd: 0.4, turn: 0.3, radius: 50, col: 0xff4a12, derez: 0xffc060, score: 1000, tip: 0, eng: 'gate' },
  sniper: { name: 'LANCE', hp: 0.9, spd: 0.95, turn: 0.85, radius: 7, col: 0xff3aa0, derez: 0xff5ab0, score: 250, tip: 5.5, eng: 'interceptor' },
  kamikaze: { name: 'BREAKER', hp: 0.7, spd: 1.3, turn: 1.25, radius: 5.5, col: 0xff2418, derez: 0xff3020, score: 150, tip: 4.4, eng: 'interceptor' },
  heavy: { name: 'BULWARK', hp: 3.6, spd: 0.78, turn: 0.6, radius: 13, col: 0xffa21a, derez: 0xffb030, score: 400, tip: 6, eng: 'gunship' },
  carrier: { name: 'CARRIER', hp: 1, spd: 0.3, turn: 0.3, radius: 125, col: 0xff4a12, derez: 0xffc060, score: 3000, tip: 0, eng: 'gate' },
};
const PULSE = []; // shared line materials that pulse
function pulseMat(color, k, w) { const m = fatLineMat(color, k, w); if (!PULSE.find(p => p.m === m)) PULSE.push({ m, base: m.color.clone(), ph: PULSE.length * 1.7 }); return m; }
function linesP(segs, color, k, w) { const g = new LineSegmentsGeometry(); g.setPositions(segs); const l = new LineSegments2(g, pulseMat(color, k, w)); l.frustumCulled = false; return l; }
const poly = (arr, pts, closed) => { for (let i = 0; i < pts.length - (closed ? 0 : 1); i++) arr.push(...pts[i], ...pts[(i + 1) % pts.length]); };
const mirrorX = pts => pts.concat(pts.slice(1, -1).reverse().map(([x, z]) => [-x, z]));
function extrudeTop(pts, depth, bevel, mat) { const s = new THREE.Shape(); pts.forEach(([x, z], i) => i ? s.lineTo(x, -z) : s.moveTo(x, -z)); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 2, curveSegments: 4 }); g.rotateX(-Math.PI / 2); g.translate(0, -depth / 2, 0); return new THREE.Mesh(g, mat); }
function engineFlame(color, r, len) { const f = new THREE.Mesh(new THREE.ConeGeometry(r, len, 10, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2.4), transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false })); f.rotation.x = Math.PI / 2; return f; }
// ======================= v11: new enemy models (original designs) =======================
const cyl = (r0, r1, len, seg = 8) => { const g = new THREE.CylinderGeometry(r0, r1, len, seg); g.rotateX(Math.PI / 2); return g; };
const tor = (r, t, a = 6, b = 24) => new THREE.TorusGeometry(r, t, a, b);
function buildSniper(g, E, u) { const c = E.col, L1 = [], L2 = [];
  // LANCE: needle fuselage, long rail-barrel with focus ring + charge lens, swept blade wings, dorsal fin, single ring engine
  const FUS = [[-9, 0.03, 0.03, 0, 0.5], [-6, 0.32, 0.24, 0, 0.6], [-2.5, 0.7, 0.46, 0.02, 0.6], [1.5, 0.9, 0.52, 0.05, 0.55], [5, 0.78, 0.46, 0.05, 0.5], [7, 0.58, 0.38, 0.05, 0.45]];
  g.add(new THREE.Mesh(sgeo('sFus', () => loftGeo(FUS)), hullMat2));
  g.add(new THREE.Mesh(sgeo('sCan', () => loftGeo([[-3, 0.03, 0.03, 0.5, 0.5], [-2.2, 0.28, 0.2, 0.56, 0.7], [-0.5, 0.36, 0.28, 0.62, 0.7], [1.2, 0.26, 0.2, 0.58, 0.7], [2, 0.04, 0.04, 0.52, 0.5]])), glassMatO));
  const bar = new THREE.Mesh(sgeo('sBar', () => cyl(0.2, 0.3, 10, 8)), panelMat2); bar.position.set(0, -0.05, -12.5); g.add(bar);
  for (const z of [-9.4, -12, -14.6]) { const r = new THREE.Mesh(sgeo('sBr', () => tor(0.44, 0.07, 6, 16)), glowMat(c, 2.2)); r.position.set(0, -0.05, z); g.add(r); }
  const lens = new THREE.Mesh(sgeo('sLens', () => new THREE.SphereGeometry(0.34, 10, 8)), glowMat(0xffd0e4, 3.4)); lens.position.set(0, -0.05, -17.7); g.add(lens); u.lens = lens;
  const fr = new THREE.Mesh(sgeo('sFr', () => tor(0.85, 0.06, 6, 20)), glowMat(0xffa0c8, 2.2)); fr.position.set(0, -0.05, -8.4); g.add(fr); u.spin.push({ o: fr, ax: 'z', s: 5 });
  const vn = new THREE.Mesh(sgeo('sVn', () => new THREE.BoxGeometry(1.7, 0.06, 0.05)), glowMat(0xffc0dc, 1.8)); fr.add(vn);
  g.add(new THREE.Mesh(sgeo('sWing', () => plateGeo(mirrorX([[0, -2], [3.4, 3], [6.6, 6.2], [6.3, 6.9], [0, 5.2]]), 0.1, 0.04)), hullMat2));
  g.add(new THREE.Mesh(sgeo('sWingP', () => { const q = plateGeo(mirrorX([[0, -0.8], [3, 3.3], [5.6, 6], [0, 4.6]]), 0.05, 0.02); q.translate(0, 0.08, 0); return q; }), panelMat2));
  for (const sd of [-1, 1]) {
    const a = new THREE.Vector3(sd * 0.9, 0.1, -1.6), b = new THREE.Vector3(sd * 6.5, 0.1, 6.1); const st = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, a.distanceTo(b)), glowMat(c, 2.8)); st.position.copy(a).add(b).multiplyScalar(0.5); st.lookAt(b); g.add(st);
    navLight(g, sd * 6.4, 0.15, 6.5, 0xffffff, u, sd < 0 ? 0 : 0.5);
    poly(L1, [[sd * 0.9, 0.13, -1.8], [sd * 6.6, 0.13, 6.2], [sd * 6.3, 0.13, 6.9], [sd * 0.9, 0.13, 5.0]], false); poly(L2, [[sd * 1.2, 0.17, 0.2], [sd * 4.6, 0.17, 4.6]], false);
    const rail = new THREE.Mesh(sgeo('sRail', () => new THREE.BoxGeometry(0.08, 0.08, 6)), glowMat(c, 2.0)); rail.position.set(sd * 0.45, 0.35, -5.2); g.add(rail); }
  const fin = new THREE.Mesh(sgeo('sFin', () => new THREE.BoxGeometry(0.1, 2.4, 3)), hullMat2); fin.position.set(0, 1.5, 4.8); fin.rotation.x = -0.35; g.add(fin);
  const fs = new THREE.Mesh(sgeo('sFinS', () => new THREE.BoxGeometry(0.12, 0.07, 2.8)), glowMat(c, 2.4)); fs.position.set(0, 2.5, 4.2); fs.rotation.x = -0.35; g.add(fs);
  poly(L1, FUS.map(([z, w, h, y]) => [w * 1.01, y, z]), false); poly(L1, FUS.map(([z, w, h, y]) => [-w * 1.01, y, z]), false); L2.push(0, 0.56, -6, 0, 0.56, -3.4);
  const fl = nozzle(g, 0, 0.05, 7, 0.62, c, L2, u); u.flame = fl;
  const rr = new THREE.Mesh(sgeo('sRR', () => tor(0.88, 0.1, 6, 20)), glowMat(c, 2.6)); rr.position.set(0, 0.05, 7.6); g.add(rr); u.spin.push({ o: rr, ax: 'z', s: 7 });
  g.add(linesP(L1, c, 2.0, 2.4)); g.add(linesP(L2, c, 1.3, 1.5)); }
function buildKami(g, E, u) { const c = E.col, L1 = [], L2 = [];
  // BREAKER: compact armoured wedge with a glowing red prow spike, spinning warning ring, delta wings and a hot core slit
  const FUS = [[-6.5, 0.03, 0.03, 0, 0.5], [-4.4, 0.5, 0.36, 0, 0.6], [-1.2, 1.0, 0.62, 0, 0.55], [2, 0.9, 0.55, 0, 0.5], [3.2, 0.6, 0.4, 0, 0.45]];
  g.add(new THREE.Mesh(sgeo('kFus', () => loftGeo(FUS)), hullMat2));
  const spike = new THREE.Mesh(sgeo('kSpike', () => { const q = new THREE.ConeGeometry(0.55, 4, 6); q.rotateX(-Math.PI / 2); return q; }), glowMat(c, 3.2)); spike.position.set(0, 0, -8.4); g.add(spike); u.glows.push(spike);
  const slit = new THREE.Mesh(sgeo('kSlit', () => new THREE.BoxGeometry(1.1, 0.14, 4.4)), glowMat(0xff4a3a, 4)); slit.position.set(0, 0.6, -0.4); g.add(slit); u.core = slit;
  g.add(new THREE.Mesh(sgeo('kWing', () => plateGeo(mirrorX([[0, -2.5], [4.4, 2.4], [4.4, 3.6], [0, 3]]), 0.14, 0.05)), hullMat2));
  for (const s of [-1, 1]) { const f = new THREE.Mesh(sgeo('kFin', () => new THREE.BoxGeometry(0.12, 2.6, 2.2)), hullMat2); f.position.set(0, s * 1.2, 2.4); g.add(f); const fg = new THREE.Mesh(sgeo('kFinG', () => new THREE.BoxGeometry(0.14, 0.08, 2.0)), glowMat(c, 2.8)); fg.position.set(0, s * 2.5, 2.4); g.add(fg); }
  for (const sd of [-1, 1]) { navLight(g, sd * 4.3, 0.1, 3.2, 0xff3020, u, sd < 0 ? 0 : 0.5); const side = new THREE.Mesh(sgeo('kSide', () => new THREE.BoxGeometry(0.07, 0.1, 5)), glowMat(c, 2.4)); side.position.set(sd * 0.96, 0.1, -0.6); g.add(side);
    poly(L1, [[sd * 0.9, 0.1, -2.4], [sd * 4.4, 0.1, 2.5], [sd * 4.4, 0.1, 3.5], [sd * 0.9, 0.1, 2.6]], false); }
  const ring = new THREE.Mesh(sgeo('kRing', () => tor(1.25, 0.12, 6, 20)), glowMat(c, 3)); ring.position.set(0, 0, -5.4); g.add(ring); u.spin.push({ o: ring, ax: 'z', s: 15 });
  const vn = new THREE.Mesh(sgeo('kVn', () => new THREE.BoxGeometry(2.4, 0.08, 0.06)), glowMat(0xffa090, 2)); ring.add(vn); const vn2 = vn.clone(); vn2.rotation.z = Math.PI / 2; ring.add(vn2);
  for (const z of [-3.2, -1.2, 0.8]) poly(L2, [[-0.9, 0.62, z], [0.9, 0.62, z]], false);
  poly(L1, FUS.map(([z, w, h, y]) => [w * 1.01, y, z]), false); poly(L1, FUS.map(([z, w, h, y]) => [-w * 1.01, y, z]), false);
  const fl = nozzle(g, 0, 0, 3.2, 0.62, c, L2, u); u.flame = fl;
  g.add(linesP(L1, c, 2.2, 2.4)); g.add(linesP(L2, c, 1.5, 1.6)); }
function buildHeavy(g, E, u) { const c = E.col, L1 = [], L2 = [];
  // BULWARK: broad armoured hull, layered dorsal plates, two missile racks with launch tubes, shield-emitter ring, quad engines, chin cannons
  const HULL = [[-11, 0.05, 0.05, 0, 0.4], [-9, 1.8, 0.9, 0, 0.6], [-5, 3.2, 1.5, 0.05, 0.5], [2, 3.8, 1.7, 0.1, 0.5], [8, 3.4, 1.5, 0.1, 0.5], [10.5, 2.4, 1.1, 0.1, 0.5]];
  g.add(new THREE.Mesh(sgeo('hHull', () => loftGeo(HULL)), hullMat2));
  g.add(new THREE.Mesh(sgeo('hTop', () => loftGeo([[-7, 0.05, 0.05, 1.3, 0.4], [-5.5, 1.8, 0.4, 1.55, 0.6], [1, 2.7, 0.5, 1.85, 0.6], [7, 2.3, 0.45, 1.75, 0.6], [9.4, 0.8, 0.3, 1.5, 0.5]])), panelMat2));
  g.add(new THREE.Mesh(sgeo('hBr', () => loftGeo([[-8.2, 0.05, 0.04, 0.55, 0.5], [-7.4, 1.0, 0.13, 0.7, 0.7], [-5.6, 1.3, 0.16, 0.86, 0.7], [-4.8, 0.05, 0.05, 0.9, 0.5]])), glassMatO));
  const eye = new THREE.Mesh(sgeo('hEye', () => new THREE.BoxGeometry(3.2, 0.16, 0.3)), glowMat(c, 3.4)); eye.position.set(0, 0.25, -9.9); g.add(eye); u.glows.push(eye);
  for (const sd of [-1, 1]) {
    const pod = new THREE.Mesh(sgeo('hPod', () => loftGeo([[-6, 0.05, 0.05, 0, 0.4], [-5, 1.4, 1.2, 0, 0.6], [4, 1.4, 1.2, 0, 0.6], [6.4, 0.05, 0.05, 0, 0.4]])), panelMat2); pod.position.set(sd * 5.7, 0, 0.5); g.add(pod);
    const strut = new THREE.Mesh(sgeo('hStrut', () => new THREE.BoxGeometry(2.6, 0.5, 6)), hullMat2); strut.position.set(sd * 3.9, -0.2, 0.5); g.add(strut);
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) { const tb = new THREE.Mesh(sgeo('hTube', () => cyl(0.36, 0.36, 0.7, 8)), hullMat2); tb.position.set(sd * 5.7 + (a - 0.5) * 1.0, (b - 0.5) * 0.9, -5.2); g.add(tb);
      const tr = new THREE.Mesh(sgeo('hTubeR', () => tor(0.34, 0.06, 5, 12)), glowMat(c, 2.4)); tr.position.set(sd * 5.7 + (a - 0.5) * 1.0, (b - 0.5) * 0.9, -5.55); g.add(tr); }
    const stp = new THREE.Mesh(sgeo('hStrip', () => new THREE.BoxGeometry(0.07, 0.09, 9)), glowMat(c, 2.4)); stp.position.set(sd * 3.9, 0.9, 0.4); g.add(stp);
    const gun = new THREE.Mesh(sgeo('hGun', () => cyl(0.16, 0.22, 4.2, 8)), panelMat2); gun.position.set(sd * 1.0, -1.0, -9); g.add(gun);
    const tg = new THREE.Mesh(sgeo('hTipG', () => new THREE.SphereGeometry(0.24, 8, 6)), glowMat(c, 3)); tg.position.set(sd * 1.0, -1.0, -11.2); g.add(tg); u.glows.push(tg);
    const fl = nozzle(g, sd * 2.2, 0.2, 10.8, 1.0, c, L2, u); if (sd > 0) u.flame = fl; else u.flame2 = fl; nozzle(g, sd * 5.7, 0, 6.4, 0.78, c, L2, u);
    navLight(g, sd * 7.1, 0.5, 1.2, 0xffffff, u, sd < 0 ? 0 : 0.5);
    poly(L1, [[sd * 0.3, 0.12, -8.8], [sd * 4.4, 0.14, -5], [sd * 7, 0.14, -5], [sd * 7, 0.14, 6.6], [sd * 3.8, 0.14, 10]], false);
    for (const zz of [-4, -1.4, 1.2, 3.8, 6.4]) poly(L2, [[sd * 0.6, 2.05, zz], [sd * 2.2, 2.0, zz]], false); }
  poly(L1, HULL.map(([z, w, h, y]) => [w * 1.01, y, z]), false); poly(L1, HULL.map(([z, w, h, y]) => [-w * 1.01, y, z]), false);
  poly(L1, HULL.map(([z, w, h, y, b]) => [w * (1 - b * 0.5), y + h + 0.01, z]), false); poly(L1, HULL.map(([z, w, h, y, b]) => [-w * (1 - b * 0.5), y + h + 0.01, z]), false);
  const rg = new THREE.Group(); rg.position.set(0, 2.9, 1.5); const r1 = new THREE.Mesh(sgeo('hRing', () => tor(2.6, 0.13, 6, 28)), glowMat(c, 2.4)); r1.rotation.x = Math.PI / 2; rg.add(r1);
  const bb = new THREE.Mesh(sgeo('hBar', () => new THREE.BoxGeometry(5.2, 0.12, 0.3)), glowMat(0xffd080, 2)); rg.add(bb); g.add(rg); u.spin.push({ o: rg, ax: 'y', s: 1.4 });
  g.add(linesP(L1, c, 2.0, 2.6)); g.add(linesP(L2, c, 1.3, 1.6)); }

// CARRIER dreadnought: central spindle hull + forked prongs, command tower, bow rail-cannon, 4 turret weak points, 2 engine weak points, shielded belly core
const CARRIER_ARM = [[-62, 0, 8], [-44, 0, 12], [-26, 0, 16], [-8, 0, 18], [10, 0, 19], [28, 0, 19], [46, 0, 18], [64, 0, 17], [82, 0, 14], [94, 0, 11]].map(([z, y, r]) => ({ c: new THREE.Vector3(0, y, z), r }))
  .concat([-78, -62, -44, -26, -8, 10, 28, 44].flatMap(z => [-1, 1].map(sd => ({ c: new THREE.Vector3(sd * 32, 0, z), r: z < -70 ? 6 : z > 40 ? 7 : 10 })))).concat([{ c: new THREE.Vector3(0, 13, 60), r: 11 }]);
function buildCarrier(g, E, u) { const c = E.col, L1 = [], L2 = [];
  const HULL = [[-72, 0.2, 0.2, 0, 0.4], [-54, 5, 2.8, 0, 0.6], [-22, 13, 5.8, 0, 0.5], [28, 16, 6.8, 0, 0.5], [70, 13.5, 6, 0, 0.5], [96, 9.5, 5, 0, 0.5]];
  const wAt = z => { for (let i = 0; i < HULL.length - 1; i++) { const a = HULL[i], b = HULL[i + 1]; if (z >= a[0] && z <= b[0]) return a[1] + (b[1] - a[1]) * (z - a[0]) / (b[0] - a[0]); } return 0; };
  g.add(new THREE.Mesh(sgeo('cHull', () => loftGeo(HULL)), hullMat2));
  g.add(new THREE.Mesh(sgeo('cDeck', () => loftGeo([[-50, 2, 0.5, 6.1, 0.4], [-20, 10.5, 0.55, 6.4, 0.4], [28, 13.5, 0.55, 7.2, 0.4], [68, 11, 0.55, 6.5, 0.4], [90, 6.5, 0.5, 5.6, 0.4]])), panelMat2));
  poly(L1, HULL.map(([z, w, h, y]) => [w * 1.01, y, z]), false); poly(L1, HULL.map(([z, w, h, y]) => [-w * 1.01, y, z]), false);
  poly(L1, HULL.map(([z, w, h, y, b]) => [w * (1 - b * 0.5), y + h + 0.02, z]), false); poly(L1, HULL.map(([z, w, h, y, b]) => [-w * (1 - b * 0.5), y + h + 0.02, z]), false);
  for (let z = -46; z <= 88; z += 9) { const w = wAt(z) * 0.82; poly(L2, [[-w, 7.4, z], [w, 7.4, z]], false); }
  for (const x of [-4.2, 4.2]) { const st = new THREE.Mesh(sgeo('cStripe', () => new THREE.BoxGeometry(0.35, 0.15, 56)), glowMat(c, 1.8)); st.position.set(x, 7.9, 30); g.add(st); }
  const PR = [[-94, 0.2, 0.2, 0, 0.4], [-80, 3.2, 2.2, 0, 0.6], [-42, 7, 3.8, 0, 0.5], [10, 8, 4.4, 0, 0.5], [46, 5.6, 3.2, 0, 0.5]];
  for (const sd of [-1, 1]) {
    const pr = new THREE.Mesh(sgeo('cProng', () => loftGeo(PR)), hullMat2); pr.position.x = sd * 32; g.add(pr);
    const pt = new THREE.Mesh(sgeo('cProngT', () => loftGeo([[-70, 2, 0.4, 4.2, 0.4], [-30, 6, 0.45, 4.5, 0.4], [10, 7, 0.45, 4.9, 0.4], [40, 4.5, 0.4, 3.9, 0.4]])), panelMat2); pt.position.x = sd * 32; g.add(pt);
    const hs = new THREE.Mesh(sgeo('cHang', () => new THREE.BoxGeometry(0.5, 2.6, 56)), glowMat(c, 2.4)); hs.position.set(sd * (32 - 7.9), 0, -8); g.add(hs);
    for (let i = 0; i < 14; i++) { const cl = new THREE.Mesh(sgeo('cChase', () => new THREE.BoxGeometry(0.4, 0.8, 3)), glowMat(0xffb060, 2.6)); cl.position.set(sd * (32 + 8.05), 0.2, -76 + i * 8.6); g.add(cl); u.chase.push({ o: cl, i }); }
    for (const z of [-14, 30]) { const sr = new THREE.Mesh(sgeo('cStrut', () => new THREE.BoxGeometry(18, 3.2, 12)), hullMat2); sr.position.set(sd * 22.5, -1, z); g.add(sr); }
    nozzle(g, sd * 32, 0, 46, 3.2, c, L2, u); navLight(g, sd * 40.2, 0, -60, 0xffffff, u, sd < 0 ? 0 : 0.5); navLight(g, sd * 24, 4.8, 40, 0xff3020, u, sd < 0 ? 0.25 : 0.75);
    poly(L1, PR.map(([z, w, h, y]) => [sd * 32 + w * 1.01, y, z]), false); poly(L1, PR.map(([z, w, h, y]) => [sd * 32 - w * 1.01, y, z]), false);
    for (let z = -60; z <= 36; z += 12) poly(L2, [[sd * 32 - 5.2, 4.7, z], [sd * 32 + 5.2, 4.7, z]], false); }
  // bow rail-cannon (main beam) between the prongs
  const bar = new THREE.Mesh(sgeo('cBar', () => cyl(1.5, 2.2, 44, 10)), hullMat2); bar.position.set(0, -1, -92); g.add(bar);
  for (const z of [-106, -98, -90]) { const r = new THREE.Mesh(sgeo('cBr', () => tor(2.5, 0.28, 6, 20)), glowMat(c, 2.2)); r.position.set(0, -1, z); g.add(r); }
  const lens = new THREE.Mesh(sgeo('cLens', () => new THREE.SphereGeometry(1.9, 12, 10)), glowMat(0xffe0d0, 3.4)); lens.position.set(0, -1, -115.5); g.add(lens); u.lens = lens;
  // command tower, glass bridge, radar
  g.add(new THREE.Mesh(sgeo('cTow', () => loftGeo([[51, 4, 6, 13, 0.5], [56, 5, 7, 13.5, 0.5], [68, 5, 7, 13.5, 0.5], [72, 3.5, 5, 13, 0.5]])), hullMat2));
  g.add(new THREE.Mesh(sgeo('cBrg', () => loftGeo([[48, 0.05, 0.05, 17.2, 0.5], [52, 5, 1.4, 17.7, 0.7], [66, 5.6, 1.5, 18, 0.7], [70, 0.05, 0.05, 17.7, 0.5]])), glassMatO));
  const mast = new THREE.Mesh(sgeo('cMast', () => new THREE.CylinderGeometry(0.4, 0.6, 10, 6)), panelMat2); mast.position.set(0, 25, 64); g.add(mast);
  const rd = new THREE.Group(); rd.position.set(0, 31, 64); const rr = new THREE.Mesh(sgeo('cRR', () => tor(4.2, 0.28, 6, 28)), glowMat(c, 2.2)); rr.rotation.x = Math.PI / 2; rd.add(rr);
  const rb = new THREE.Mesh(sgeo('cRB', () => new THREE.BoxGeometry(8.4, 0.3, 0.7)), glowMat(0xffc090, 1.8)); rd.add(rb); g.add(rd); u.spin.push({ o: rd, ax: 'y', s: 1.7 });
  navLight(g, 0, 36.4, 64, 0xffffff, u, 0); poly(L1, [[-5, 20.6, 56], [5, 20.6, 56], [5, 20.6, 68], [-5, 20.6, 68]], true);
  // weak points
  u.weak = [];
  const addWeak = (kind, x, y, z, orbR, hitR, buildExtra) => { const wp = new THREE.Group(); wp.position.set(x, y, z);
    const orb = new THREE.Mesh(new THREE.SphereGeometry(orbR, 16, 12), glowMat(0xff7a2a, 3)); wp.add(orb);
    const r1 = new THREE.Mesh(new THREE.TorusGeometry(orbR * 1.55, 0.3, 6, 28), glowMat(c, 2)); wp.add(r1); u.spin.push({ o: r1, ax: 'y', s: 1.6 });
    const r2 = new THREE.Mesh(new THREE.TorusGeometry(orbR * 1.3, 0.22, 6, 28), glowMat(0xffc080, 1.6)); r2.rotation.x = Math.PI / 2; wp.add(r2); u.spin.push({ o: r2, ax: 'x', s: -2.2 });
    const w = { g: wp, orb, hp: 0, max: 0, kind, r: hitR, bar: null, locked: false }; if (buildExtra) buildExtra(wp, w); g.add(wp); u.weak.push(w); return w; };
  for (const [x, y, z] of [[-32, 6.9, -52], [32, 6.9, -52], [-14, 9.8, 28], [14, 9.8, 28]]) {
    const base = new THREE.Mesh(sgeo('cTBase', () => new THREE.CylinderGeometry(3.6, 4.6, 2.4, 8)), hullMat2); base.position.set(x, y - 2.6, z); g.add(base);
    addWeak('turret', x, y, z, 2.4, 6.5, (wp, w) => { const hd = new THREE.Mesh(sgeo('cTHead', () => new THREE.BoxGeometry(5, 2.2, 5.4)), panelMat2); hd.position.y = -1.2; wp.add(hd);
      const br = new THREE.Group(); wp.add(br); w.bar = br; for (const s of [-1, 1]) { const b = new THREE.Mesh(sgeo('cTBar', () => { const q = new THREE.CylinderGeometry(0.42, 0.58, 9, 8); q.rotateX(Math.PI / 2); q.translate(0, 0, 5.5); return q; }), hullMat2); b.position.set(s * 1.3, -0.4, 0); br.add(b);
        const tip = new THREE.Mesh(sgeo('cTTip', () => new THREE.SphereGeometry(0.5, 8, 6)), glowMat(0xffa050, 3)); tip.position.set(s * 1.3, -0.4, 10.2); br.add(tip); } }); }
  for (const sd of [-1, 1]) { const x = sd * 12.5; const nac = new THREE.Mesh(sgeo('cNac', () => cyl(6.2, 7.2, 12, 12)), hullMat2); nac.position.set(x, 0, 99); g.add(nac);
    const nr = new THREE.Mesh(sgeo('cNR', () => tor(6.9, 0.5, 6, 24)), glowMat(c, 2.4)); nr.position.set(x, 0, 93); g.add(nr);
    const fl = nozzle(g, x, 0, 104, 4.6, c, L2, u); if (sd > 0) u.flame = fl; else u.flame2 = fl;
    addWeak('engine', x, 0, 109, 3.6, 7.5); }
  const core = addWeak('core', 0, -10.5, 14, 4.4, 7, (wp, w) => { const hs = new THREE.Mesh(sgeo('cCoreH', () => new THREE.SphereGeometry(8.4, 10, 8)), hullMat2); hs.position.y = 7; wp.add(hs); hs.scale.set(1, 0.7, 1); });
  core.locked = true;
  const stm = new THREE.Mesh(sgeo('cCoreS', () => new THREE.BoxGeometry(3, 6, 3)), hullMat2); stm.position.set(0, -4.5, 14); g.add(stm);
  const shield = new THREE.Mesh(new THREE.IcosahedronGeometry(10.5, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x66ddff).multiplyScalar(1.6), wireframe: true, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false })); core.g.add(shield); u.coreShield = shield;
  g.add(linesP(L1, c, 1.8, 2.6)); g.add(linesP(L2, 0xffb060, 1.5, 2.0)); }

function makeEnemy(type, variant) {
  const E = ENEMY[variant === 'carrier' ? 'carrier' : type], c = E.col, g = new THREE.Group(); const L1 = [], L2 = []; const u = g.userData; u.spin = []; u.glows = []; u.blink = []; u.shim = []; u.elev = []; u.chase = [];
  if (variant === 'boss') return BOSS.takeMesh(); // v32 boss
  if (variant === 'carrier') { buildCarrier(g, E, u); return g; } if (type === 'sniper') { buildSniper(g, E, u); return g; } if (type === 'kamikaze') { buildKami(g, E, u); return g; } if (type === 'heavy') { buildHeavy(g, E, u); return g; }
  if (type === 'interceptor') {
    // DART v6: faceted needle fuselage, orange-tinted glass canopy, forward-swept bevelled blade wings, canards, split canted fins, ring-shrouded engine
    const FUS = [[-7.6, 0.03, 0.03, 0.3, 0.5], [-6.0, 0.3, 0.22, 0.32, 0.6], [-3.8, 0.6, 0.4, 0.38, 0.6], [-1.2, 0.88, 0.5, 0.4, 0.55], [1.6, 0.92, 0.5, 0.4, 0.5], [3.3, 0.76, 0.45, 0.42, 0.5], [3.9, 0.62, 0.4, 0.45, 0.45]];
    g.add(new THREE.Mesh(sgeo('dFus', () => loftGeo(FUS)), hullMat2));
    g.add(new THREE.Mesh(sgeo('dCan', () => loftGeo([[-4.7, 0.03, 0.03, 0.8, 0.5], [-3.9, 0.3, 0.2, 0.86, 0.7], [-2.5, 0.38, 0.26, 0.9, 0.7], [-1.3, 0.28, 0.2, 0.86, 0.7], [-0.5, 0.05, 0.05, 0.82, 0.5]])), glassMatO));
    const wplan = [[0, -2.4], [5.2, -3.3], [5.8, -2.9], [2.0, 1.2], [0, 1.6], [-2.0, 1.2], [-5.8, -2.9], [-5.2, -3.3]];
    g.add(new THREE.Mesh(sgeo('dWing', () => plateGeo(wplan, 0.12, 0.05)), hullMat2));
    g.add(new THREE.Mesh(sgeo('dWingP', () => { const q = plateGeo([[0, -1.6], [4.2, -2.5], [4.5, -2.25], [1.7, 0.6], [0, 0.9], [-1.7, 0.6], [-4.5, -2.25], [-4.2, -2.5]], 0.05, 0.02); q.translate(0, 0.09, 0); return q; }), panelMat2));
    const slit = new THREE.Mesh(sgeo('dSlit', () => new THREE.BoxGeometry(0.1, 0.05, 2.4)), glowMat(c, 3)); slit.position.set(0, 1.17, -2.5); g.add(slit); u.glows.push(slit);
    for (const sd of [-1, 1]) {
      const a = new THREE.Vector3(sd * 0.9, 0.1, -2.5), b = new THREE.Vector3(sd * 5.2, 0.1, -3.3); const st = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, a.distanceTo(b)), glowMat(c, 2.6)); st.position.copy(a).add(b).multiplyScalar(0.5); st.lookAt(b); g.add(st);
      const tipL = new THREE.Mesh(sgeo('dTip', () => new THREE.SphereGeometry(0.16, 8, 6)), glowMat(0xffc090, 3)); tipL.position.set(sd * 5.55, 0.1, -3.05); g.add(tipL); u.glows.push(tipL);
      navLight(g, sd * 5.0, 0.2, 0.4, 0xffffff, u, sd < 0 ? 0 : 0.5);
      const side = new THREE.Mesh(sgeo('dSide', () => new THREE.BoxGeometry(0.05, 0.1, 6.6)), glowMat(c, 2.2)); side.position.set(sd * 0.9, 0.45, -0.6); g.add(side);
      poly(L1, [[sd * 0.9, 0.12, -2.4], [sd * 5.2, 0.12, -3.3], [sd * 5.8, 0.12, -2.9], [sd * 2.0, 0.12, 1.2], [sd * 0.9, 0.12, 1.5]], false);
      poly(L2, [[sd * 1.4, 0.16, -1.6], [sd * 4.4, 0.16, -2.4], [sd * 2.2, 0.16, 0.2]], false);
      const cp = new THREE.Group(); cp.position.set(sd * 0.55, 0.32, -4.6); g.add(cp); // canard
      const cn = new THREE.Mesh(sgeo('dCan2', () => plateGeo([[0, -0.4], [1.5, 0.1], [1.5, 0.35], [0, 0.45]], 0.06, 0.02)), hullMat2); if (sd < 0) cn.scale.x = -1; cp.add(cn); u.elev.push({ o: cp, sd: 0 });
      poly(L2, [[sd * 0.55, 0.36, -5.0], [sd * 2.05, 0.36, -4.5], [sd * 2.05, 0.36, -4.25]], false);
      const fs = new THREE.Shape(); [[0, 0], [2.0, 0], [2.7, 1.9], [1.8, 2.0]].forEach(([x, y], i) => i ? fs.lineTo(x, y) : fs.moveTo(x, y)); fs.closePath();
      const fin = new THREE.Mesh(sgeo('dFin', () => new THREE.ExtrudeGeometry(fs, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 1 })), hullMat2); const w = new THREE.Group(); w.position.set(sd * 0.7, 0.6, 1.3); w.rotation.z = -sd * 0.35; fin.rotation.y = -Math.PI / 2; w.add(fin); g.add(w);
      w.updateMatrixWorld(true); poly(L1, [[0.1, 0.1], [2.6, 1.9], [1.8, 2.0], [0.1, 0.1]].map(([x, y]) => new THREE.Vector3(x, y, 0.07).applyMatrix4(fin.matrixWorld).toArray()), false); }
    poly(L1, FUS.map(([z, w, h, y]) => [w * 1.01, y, z]), false); poly(L1, FUS.map(([z, w, h, y]) => [-w * 1.01, y, z]), false); L2.push(0, 1.0, -6.0, 0, 1.0, -4.8);
    const fl = nozzle(g, 0, 0.45, 3.9, 0.5, c, L2, u); u.flame = fl;
    const ring = new THREE.Mesh(sgeo('dRing', () => new THREE.TorusGeometry(0.74, 0.11, 6, 20)), glowMat(c, 2.8)); ring.position.set(0, 0.45, 4.4); g.add(ring); u.spin.push({ o: ring, ax: 'z', s: 9 });
    const vanes = new THREE.Mesh(sgeo('dVane', () => new THREE.BoxGeometry(1.3, 0.07, 0.05)), glowMat(0xffc090, 2)); ring.add(vanes); const v2 = vanes.clone(); v2.rotation.z = Math.PI / 2; ring.add(v2);
    g.add(linesP(L1, c, 2.0, 2.4)); g.add(linesP(L2, c, 1.3, 1.5));
  } else if (type === 'gunship') {
    // WARDEN v6: faceted armoured hull with layered top armour, bridge glass, eye-slit, stub wings + lofted engine pods, chin cannons, sensor ring
    const HULL = [[-8.4, 0.05, 0.05, 0, 0.4], [-7.2, 1.2, 0.55, 0, 0.6], [-5.0, 2.1, 0.9, 0.05, 0.55], [-1.2, 2.7, 1.1, 0.1, 0.5], [3.6, 2.7, 1.05, 0.1, 0.5], [5.6, 1.9, 0.9, 0.1, 0.5], [6.4, 1.2, 0.7, 0.1, 0.5]];
    g.add(new THREE.Mesh(sgeo('wHull', () => loftGeo(HULL)), hullMat2));
    g.add(new THREE.Mesh(sgeo('wTop', () => loftGeo([[-5.6, 0.05, 0.05, 0.95, 0.4], [-4.4, 1.0, 0.3, 1.05, 0.6], [-0.5, 1.5, 0.38, 1.15, 0.6], [3.6, 1.4, 0.36, 1.15, 0.6], [5.2, 0.8, 0.3, 1.05, 0.5]])), panelMat2));
    g.add(new THREE.Mesh(sgeo('wBr', () => loftGeo([[-6.3, 0.05, 0.04, 0.5, 0.5], [-5.6, 0.9, 0.13, 0.6, 0.7], [-4.4, 1.1, 0.16, 0.74, 0.7], [-3.7, 0.05, 0.05, 0.8, 0.5]])), glassMatO));
    const eye = new THREE.Mesh(sgeo('wEye', () => new THREE.BoxGeometry(2.0, 0.14, 0.2)), glowMat(c, 3.2)); eye.position.set(0, 0.2, -7.35); g.add(eye); u.glows.push(eye);
    g.add(new THREE.Mesh(sgeo('wWing', () => plateGeo(mirrorX([[0, -0.4], [4.4, 0.0], [4.9, 1.2], [4.4, 2.4], [0, 2.4]]), 0.3, 0.08)), hullMat2));
    for (const sd of [-1, 1]) {
      const pod = new THREE.Mesh(sgeo('wPod', () => loftGeo([[-0.8, 0.05, 0.05, 0, 0.3], [-0.3, 0.62, 0.62, 0, 0.6], [3.4, 0.74, 0.74, 0, 0.6], [4.3, 0.62, 0.62, 0, 0.5]])), panelMat2); pod.position.set(sd * 4.6, 0, 0); g.add(pod);
      const intake = new THREE.Mesh(sgeo('wInt', () => new THREE.TorusGeometry(0.62, 0.08, 6, 16)), glowMat(c, 1.6)); intake.position.set(sd * 4.6, 0, -0.3); g.add(intake);
      const fl = nozzle(g, sd * 4.6, 0, 4.3, 0.55, c, L2, u); if (sd > 0) u.flame = fl; else u.flame2 = fl;
      const gun = new THREE.Mesh(sgeo('wGun', () => new THREE.CylinderGeometry(0.16, 0.22, 4.2, 8)), panelMat2); gun.rotation.x = Math.PI / 2; gun.position.set(sd * 0.8, -1.0, -6.2); g.add(gun);
      const tipG = new THREE.Mesh(sgeo('wTipG', () => new THREE.SphereGeometry(0.24, 8, 6)), glowMat(c, 3)); tipG.position.set(sd * 0.8, -1.0, -8.3); g.add(tipG); u.glows.push(tipG);
      const strip = new THREE.Mesh(sgeo('wStrip', () => new THREE.BoxGeometry(0.07, 0.09, 8.6)), glowMat(c, 2.4)); strip.position.set(sd * 2.74, 0.15, 0.9); g.add(strip);
      const arm = new THREE.Mesh(sgeo('wArm', () => loftGeo([[-4.6, 0.05, 0.3, 0, 0.5], [-3.6, 0.22, 0.55, 0, 0.6], [2.4, 0.22, 0.55, 0, 0.6], [3.4, 0.05, 0.3, 0, 0.5]])), panelMat2); arm.position.set(sd * 2.62, 0.1, 0); arm.rotation.z = sd * 0.25; g.add(arm);
      navLight(g, sd * 4.95, 0.35, 1.2, 0xffffff, u, sd < 0 ? 0 : 0.5);
      poly(L2, [[sd * 4.6, 0.78, -0.2], [sd * 4.6, 0.78, 4.2]], false);
      for (const zz of [-4.0, -1.6, 0.8, 3.0]) poly(L2, [[sd * 0.5, 1.56, zz], [sd * 1.35, 1.52, zz]], false);
      poly(L1, [[sd * 0.2, 0.12, -0.3], [sd * 4.4, 0.16, 0.0], [sd * 4.9, 0.16, 1.2], [sd * 4.4, 0.16, 2.4], [sd * 2.7, 0.16, 2.4]], false); }
    poly(L1, HULL.map(([z, w, h, y]) => [w * 1.01, y, z]), false); poly(L1, HULL.map(([z, w, h, y]) => [-w * 1.01, y, z]), false);
    poly(L1, HULL.map(([z, w, h, y, b]) => [w * (1 - b * 0.5), y + h + 0.01, z]), false); poly(L1, HULL.map(([z, w, h, y, b]) => [-w * (1 - b * 0.5), y + h + 0.01, z]), false);
    const mast = new THREE.Mesh(sgeo('wMast', () => new THREE.CylinderGeometry(0.15, 0.2, 1.3, 6)), panelMat2); mast.position.set(0, 1.9, 2.4); g.add(mast);
    const radar = new THREE.Group(); radar.position.set(0, 2.6, 2.4); const rr = new THREE.Mesh(sgeo('wRR', () => new THREE.TorusGeometry(1.4, 0.1, 6, 24)), glowMat(c, 2.2)); rr.rotation.x = Math.PI / 2; radar.add(rr);
    const bar = new THREE.Mesh(sgeo('wBar', () => new THREE.BoxGeometry(2.8, 0.12, 0.25)), glowMat(0xffc090, 1.8)); radar.add(bar); g.add(radar); u.spin.push({ o: radar, ax: 'y', s: 2.4 });
    g.add(linesP(L1, c, 1.9, 2.4)); g.add(linesP(L2, c, 1.2, 1.5));
  } else {
    // ARBITER v6: bevelled gate beam with armour plates, chase-light rows, splayed legs with knee plates, hanging core with orbit ring, 3 glowing weak points
    const beamS = new THREE.Shape(); [[-38, 0], [38, 0], [31, 7], [-31, 7]].forEach(([x, y], i) => i ? beamS.lineTo(x, y) : beamS.moveTo(x, y)); beamS.closePath();
    g.add(new THREE.Mesh(sgeo('aBeam', () => { const bg = new THREE.ExtrudeGeometry(beamS, { depth: 15, bevelEnabled: true, bevelThickness: 1.2, bevelSize: 1, bevelSegments: 2 }); bg.translate(0, 0, -7.5); return bg; }), hullMat2));
    for (let i = -3; i <= 3; i++) { const pl = new THREE.Mesh(sgeo('aPlate', () => loftGeo([[-6.5, 4.2, 0.5, 0, 0.4], [6.5, 4.2, 0.5, 0, 0.4]])), panelMat2); pl.position.set(i * 9.2, 8.0, 0); g.add(pl); poly(L2, [[i * 9.2 - 3.4, 8.55, -6], [i * 9.2 + 3.4, 8.55, -6]], false); }
    for (const z of [-8.8, 8.8]) poly(L1, [[-38, 0, z], [38, 0, z], [31, 7, z], [-31, 7, z]], true);
    poly(L2, [[-26, 3.5, -8.9], [26, 3.5, -8.9]], false); poly(L2, [[-26, 3.5, 8.9], [26, 3.5, 8.9]], false);
    for (let i = 0; i < 14; i++) for (const z of [-8.95, 8.95]) { const x = -27 + i * (54 / 13); const cl = new THREE.Mesh(sgeo('aChase', () => new THREE.BoxGeometry(1.6, 0.9, 0.15)), glowMat(0xffb060, 2.4)); cl.position.set(x, 1.6, z); g.add(cl); u.chase.push({ o: cl, i }); }
    for (const sd of [-1, 1]) { const lg = sgeo('aLeg', () => { const b = new THREE.BoxGeometry(8, 36, 12); const p = b.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) { p.setX(i, p.getX(i) * 0.55); p.setZ(i, p.getZ(i) * 0.7); } b.computeVertexNormals(); return b; });
      const leg = new THREE.Mesh(lg, hullMat2); leg.position.set(sd * 31, -17, 0); leg.rotation.z = sd * 0.12; g.add(leg); leg.updateMatrixWorld(true);
      const knee = new THREE.Mesh(sgeo('aKnee', () => loftGeo([[-7, 5.0, 2.2, 0, 0.6], [7, 5.0, 2.2, 0, 0.6]])), panelMat2); knee.position.set(0, -2, 0); knee.rotation.y = Math.PI / 2; leg.add(knee);
      for (const zz of [-6, 6]) poly(L1, [[-4, 18, zz], [-2.2, -18, zz * 0.7], [2.2, -18, zz * 0.7], [4, 18, zz]].map(v => new THREE.Vector3(...v).applyMatrix4(leg.matrixWorld).toArray()), false);
      poly(L2, [[-5.2, -2, -7.2], [5.2, -2, -7.2]].map(v => new THREE.Vector3(...v).applyMatrix4(leg.matrixWorld).toArray()), false);
      const thr = new THREE.Mesh(sgeo('aThr', () => new THREE.PlaneGeometry(10, 8)), glowMat(c, 1.2)); thr.rotation.x = Math.PI / 2; thr.position.set(sd * 18, -0.9, 0); g.add(thr); u.glows.push(thr);
      navLight(g, sd * 38.5, 0.5, 0, 0xffffff, u, sd < 0 ? 0 : 0.5); }
    const core = new THREE.Mesh(sgeo('aCore', () => new THREE.CylinderGeometry(7, 3, 12, 6)), panelMat2); core.position.set(0, -6, 0); g.add(core);
    const coreEdges = new THREE.LineSegments(sgeo('aCoreE', () => new THREE.EdgesGeometry(new THREE.CylinderGeometry(7, 3, 12, 6))), new THREE.LineBasicMaterial({ color: new THREE.Color(c).multiplyScalar(2.6), toneMapped: false })); core.add(coreEdges);
    const orbit = new THREE.Mesh(sgeo('aOrb', () => new THREE.TorusGeometry(9.5, 0.25, 6, 40)), glowMat(0xffb060, 1.8)); orbit.position.set(0, -6, 0); orbit.rotation.x = Math.PI / 2; g.add(orbit); u.spin.push({ o: orbit, ax: 'z', s: 0.9 });
    u.weak = [];
    for (const [x, y] of [[-29.5, -35.5], [29.5, -35.5], [0, -13.5]]) { const wp = new THREE.Group(); wp.position.set(x, y, 0);
      const orb = new THREE.Mesh(new THREE.SphereGeometry(3.2, 16, 12), glowMat(0xff7a2a, 3)); wp.add(orb);
      const r1 = new THREE.Mesh(new THREE.TorusGeometry(5, 0.3, 6, 28), glowMat(c, 2)); wp.add(r1); u.spin.push({ o: r1, ax: 'y', s: 1.6 });
      const r2 = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.22, 6, 28), glowMat(0xffc080, 1.6)); r2.rotation.x = Math.PI / 2; wp.add(r2); u.spin.push({ o: r2, ax: 'x', s: -2.2 });
      g.add(wp); u.weak.push({ g: wp, orb, hp: 0, max: 0 }); }
    u.flame = new THREE.Object3D();
    g.add(linesP(L1, c, 1.8, 2.6)); g.add(linesP(L2, 0xffb060, 1.6, 2.0));
  }
  return g;
}
function animateEnemy(p, dt, t) { const u = p.mesh.userData; for (const s of u.spin) s.o.rotation[s.ax] += s.s * dt;
  const k = 1 + 0.35 * Math.sin(t * 6 + p.pos.x * 0.01) + (p.locking ? 1.2 * (0.5 + 0.5 * Math.sin(t * 30)) : 0); for (const gm of u.glows) gm.scale.setScalar(Math.max(0.5, k));
  if (u.flame2) u.flame2.scale.copy(u.flame.scale);
  if (u.lens) u.lens.scale.setScalar(p.locking ? 1.8 + 0.7 * Math.sin(t * 45) : 1 + 0.12 * Math.sin(t * 4));
  if (u.core) { const rk = p.ramK || 0; u.core.scale.y = 1 + 0.7 * Math.max(0, Math.sin(t * (8 + 24 * rk))); }
  for (const c of u.chase) c.o.visible = ((Math.floor(t * 9) - c.i) % 5 + 5) % 5 < 3;
  if (u.coreShield && u.coreShield.visible) { u.coreShield.rotation.y += dt * 0.7; u.coreShield.rotation.x += dt * 0.3; u.coreShield.material.opacity = 0.4 + 0.2 * Math.sin(t * 3); }
  if (p.variant === 'carrier' && u.weak && player && player.alive) for (const w of u.weak) if (w.hp > 0 && w.bar) w.bar.lookAt(player.pos);
  if (u.weak) for (const w of u.weak) { if (w.hp <= 0) continue; const s = 1 + 0.15 * Math.sin(t * 5) + (p.locking || w.chg > 0 ? 0.5 * (0.5 + 0.5 * Math.sin(t * 25)) : 0); w.orb.scale.setScalar(s); } }

// ---------- segment / sphere helper ----------
const _sv = new THREE.Vector3(), _sv2 = new THREE.Vector3();
function segSphere(start, seg, c, r) { const L2 = seg.lengthSq() || 1e-6; const t = clamp(_sv.copy(c).sub(start).dot(seg) / L2, 0, 1); return _sv2.copy(start).addScaledVector(seg, t).distanceToSquared(c) < r * r ? t : -1; }

// ---------- difficulty + fire tokens (fun, not unfair: only a few enemies may shoot at once, every burst is telegraphed) ----------
const DIFF = () => clamp((level ? level.idx : 0) * 0.45 + game.cycle * 0.4, 0, 2);
const fireTokens = new Set();
const _a1 = new THREE.Vector3(), _a2 = new THREE.Vector3(), _a3 = new THREE.Vector3();
function aiFighter(p, dt, T) {
  const A = p.ai, D = DIFF(), gs = p.type === 'gunship' || p.type === 'heavy'; const dist = p.pos.distanceTo(T.pos);
  const tF = T.fwd(_a1); const fromT = _a2.copy(p.pos).sub(T.pos).normalize();
  const onMySix = tF.dot(fromT) > 0.88 && dist < 650 && p.fwd(_a3).dot(fromT) > 0.3;
  const shot = A.lastHitAny && game.time - A.lastHitAny < 0.5; const hpF = p.hp / p.maxHp;
  A.breakCd = (A.breakCd || 0) - dt; A.fcd = (A.fcd || 0) - dt; p.in.boost = false;
  const go = (m, extra) => { A.mode = m; A.t = 0; Object.assign(A, extra || {}); };
  // ---- transitions ----
  if (A.mode === 'attack' || !A.mode) go(dist > 1700 ? 'patrol' : 'engage');
  if (A.mode === 'patrol' && (dist < 1600 || shot || game.time > (A.wakeAt ?? 6))) go('engage');
  if (hpF < 0.3 && !A.retreated && A.mode !== 'retreat') { const away = fromT.clone().setY(0).normalize(); go('retreat', { ext: p.pos.clone().addScaledVector(away, 1400).setY(Math.max(250, p.pos.y)), retreated: true }); }
  if ((onMySix || shot) && A.breakCd <= 0 && !['break', 'retreat'].includes(A.mode) && Math.random() < (gs ? 0.35 : 0.8)) {
    const sd = Math.sign(p.right(_a3).dot(fromT)) || 1; go('break', { bs: -sd, bp: 0.6 + Math.random() * 0.4, dur: 1.0 + Math.random() * 0.8 }); A.breakCd = 3.5 - D * 0.6;
    if (!gs && Math.random() < 0.55 + 0.15 * D) { p.rollT = 0.85; p.rollDir = Math.random() < .5 ? -1 : 1; } }
  if (A.mode === 'pursue' && dist < 110 && p.fwd(_a3).dot(tF) < -0.2) go('extend', { ext: p.pos.clone().addScaledVector(p.fwd(), 900).addScaledVector(p.right(), (Math.random() - .5) * 900) });
  // ---- behaviours ----
  const wantFire = []; let aimP = null;
  if (A.mode === 'patrol') { A.pa = (A.pa ?? Math.random() * 6) + dt * 0.25; const h = A.home || p.pos; const c = _a3.set(h.x + Math.cos(A.pa) * 500, h.y || 400, h.z + Math.sin(A.pa) * 500);
    if (p.wing && p.wing.alive && p.role === 'wing') c.copy(p.wing.pos).addScaledVector(p.wing.right(), 45 * p.side).addScaledVector(p.wing.fwd(), -35);
    steerTo(p, c, 0.8); p.throttle = 0.6; }
  else if (A.mode === 'engage') { // close in; wingmen flank for a pincer
    const tgt = _a3.copy(T.pos); if (p.role === 'wing' || (p.wing && p.wing.alive && p.side)) tgt.addScaledVector(T.right(), 260 * (p.side || 1)).addScaledVector(tF, -120);
    tgt.y = Math.max(tgt.y, H(tgt.x, tgt.z) + 80); steerTo(p, tgt, 1.2); p.throttle = 1; p.in.boost = dist > 1100;
    if (dist < 480 || A.t > 9) go('pursue'); }
  else if (A.mode === 'pursue') { // get on the player's tail, then lead-aim
    const lead = _a3.copy(T.pos).addScaledVector(T.vel, dist / BSPD); aimP = lead.clone();
    const behind = T.fwd(_a1).dot(_a2.copy(p.pos).sub(T.pos).normalize()) < -0.4;
    const tgt = behind || dist < 260 ? lead : lead.clone().addScaledVector(T.fwd(_a1), -170); tgt.y = Math.max(tgt.y, H(tgt.x, tgt.z) + 50);
    steerTo(p, tgt, gs ? 0.95 : 1.25); p.throttle = dist > 600 ? 1 : dist < 170 ? 0.35 : 0.75; p.in.boost = dist > 900;
    if (A.t > 11 + Math.random() * 4) go('engage'); wantFire.push(1); }
  else if (A.mode === 'break') { p.in.bank = A.bs; p.in.pitch = A.bp; p.throttle = 1; p.in.boost = !gs; if (A.t > A.dur) go(dist < 350 ? 'extend' : 'pursue', { ext: p.pos.clone().addScaledVector(p.fwd(), 800) }); }
  else if (A.mode === 'extend') { steerTo(p, A.ext, 0.9); p.throttle = 1; p.in.boost = true; if (A.t > 2.6) go('engage'); }
  else if (A.mode === 'retreat') { steerTo(p, A.ext, 1); p.throttle = 1; p.in.boost = true; if (A.t > 5 || p.pos.distanceTo(A.ext) < 200) { p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.12); go('engage'); } }
  // ---- fire control: token -> telegraphed lock -> burst inside an aim window ----
  p.locking = false;
  if (wantFire.length && aimP && T.alive) { const toA = _a1.copy(aimP).sub(p.pos); const d = toA.length(); toA.divideScalar(d || 1);
    const cone = gs ? 0.42 : 0.2; const ang = Math.acos(clamp(p.fwd(_a2).dot(toA), -1, 1)); const maxSh = 1 + Math.floor(D + 0.4);
    if (ang < cone && d < (gs ? 800 : 700) && A.fcd <= 0 && (fireTokens.has(p) || fireTokens.size < maxSh)) { fireTokens.add(p);
      if (!A.burst) { A.lock = (A.lock || 0) + dt; p.locking = true; if (A.lock > (gs ? 1.2 : 0.95) - 0.22 * D) { A.burst = (gs ? 0.9 : 0.6) + 0.15 * D; A.lock = 0; } } }
    else if (!A.burst) { A.lock = Math.max(0, (A.lock || 0) - dt * 2); if (A.lock === 0) fireTokens.delete(p); }
    if (A.burst) { A.burst -= dt; p.in.fire = ang < cone * 1.3; const err = (gs ? 0.05 : 0.04) - 0.012 * D; p.aimDir = toA.clone().add(_a2.set((Math.random() - .5) * err, (Math.random() - .5) * err, (Math.random() - .5) * err)).normalize();
      if (A.burst <= 0) { A.burst = 0; A.fcd = (gs ? 2.2 : 1.8) - 0.4 * D + Math.random(); fireTokens.delete(p); } }
  } else { if (A.burst) { A.burst = 0; A.fcd = 1; } fireTokens.delete(p); A.lock = 0; }
}

// ---------- ARBITER boss (hover craft) ----------
function stepGate(p, dt) {
  if (p.stunT > 0) { p.stunT -= dt; p.ai.charge = 0; p.ai.volley = 0; p.pos.y -= 4 * dt; if (Math.random() < 0.4) sparks(p.pos.clone().add(_v.randomDirection().multiplyScalar(30)), new THREE.Color(0.72, 0.5, 1), 4, 20); p.syncMesh(dt); return; }
  const T = player; const A = p.ai; A.t += dt; const D = DIFF();
  if (T && T.alive) { const flat = _a1.copy(p.pos).sub(T.pos).setY(0); const r = flat.length() || 1; flat.divideScalar(r);
    const want = _a2.copy(T.pos).addScaledVector(flat, clamp(r, 650, 900)); want.y = Math.max(H(want.x, want.z) + 360, 380);
    if (level.idx === 3) { const a = Math.atan2(T.pos.z - CITY_TOWER.z, T.pos.x - CITY_TOWER.x) + 0.5; want.set(CITY_TOWER.x + Math.cos(a) * 820, 270, CITY_TOWER.z + Math.sin(a) * 760); }
    const to = want.sub(p.pos); const sp = Math.min(32, to.length() * 0.4); p.vel.lerp(to.normalize().multiplyScalar(sp), 1 - Math.exp(-0.8 * dt));
    const yaw = Math.atan2(-(T.pos.x - p.pos.x), -(T.pos.z - p.pos.z)); A.yaw = (A.yaw ?? yaw); let dy = yaw - A.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI; A.yaw += clamp(dy, -0.35 * dt, 0.35 * dt);
    p.q.setFromEuler(new THREE.Euler(0, A.yaw, Math.sin(game.time * 0.5) * 0.03, 'YXZ'));
    // volley cycle: idle -> charge (telegraph, weak points flare) -> volley
    A.cd = (A.cd ?? 4) - dt; p.locking = false;
    if (A.cd <= 0 && T.pos.distanceTo(p.pos) < 1400) { A.charge = (A.charge || 0) + dt; p.locking = true; if (A.charge > 1.3 - 0.2 * D) { A.charge = 0; A.cd = 3.6 - 0.6 * D; A.volley = 6 + Math.floor(D * 2); A.vt = 0; } }
    if (A.volley > 0) { A.vt -= dt; if (A.vt <= 0) { A.vt = 0.13; A.volley--;
      for (const w of p.mesh.userData.weak) { if (w.hp <= 0) continue; const wp = w.g.getWorldPosition(_a3); const dist = wp.distanceTo(T.pos); const lead = T.pos.clone().addScaledVector(T.vel, dist / BSPD);
        const dir = lead.sub(wp).normalize(); const e = 0.045 - 0.012 * D; dir.x += (Math.random() - .5) * e; dir.y += (Math.random() - .5) * e; dir.z += (Math.random() - .5) * e; fireBullet(p, wp.clone().addScaledVector(dir, 6), dir.normalize()); }
      { const a = audioPos(p.pos); Aud.shot(true, Math.max(0.4, a.vol), a.pan); } } }
  }
  p.pos.addScaledVector(p.vel, dt); p.spd = p.vel.length(); p.syncMesh(dt);
}
function hitGateWeak(p, w, at, b) { if (w.locked) { sparks(at, new THREE.Color(0.5, 0.85, 1), 5, 16); if (b.owner === player) Aud.tick(); return; } w.hp -= b.dmg; sparks(at, ORANGE, 14, 30); flash(at, new THREE.Color(1, 0.8, 0.5), 10, 0.1); if (p.variant === 'carrier') CINE.hitFlash(0.45);
  if (b.owner === player) { game.stats.hits++; game.hitMarker = 0.12; juice('hit', { at, color: ORANGE, dmg: b.dmg, fromPlayer: true, heavy: true }); }
  { const a = audioPos(at); Aud.hit(false, Math.max(0.6, a.vol), a.pan); }
  if (w.hp <= 0) { const wp = w.g.getWorldPosition(new THREE.Vector3()); flash(wp, new THREE.Color(1, 0.6, 0.2), 70, 0.5); flash(wp, FEEL_W, 22, 0.16); ring(wp, ORANGE); for (let i = 0, n = burstN(90); i < n; i++) spawnP(wp, _v.randomDirection().multiplyScalar(10 + Math.random() * 40), Math.random() < .7 ? ORANGE : FEEL_W, 0.5 + Math.random() * 1.4, 1.2 + Math.random(), 12);
    w.g.visible = false; const a = audioPos(wp); Aud.explode(Math.max(0.5, a.vol), a.pan, false); addTrauma(0.35); CINE.boom(wp, ORANGE, 1.3, true); CINE.hitFlash(0.7); if (p.variant === 'carrier') { const left = p.mesh.userData.weak.filter(x => x.hp > 0 && x.kind === w.kind).length; ESFX.weakDown(Math.max(0.5, a.vol), a.pan); if (w.kind !== 'core') showMsg(w.kind === 'turret' ? 'TURRET DESTROYED' : 'ENGINE DESTROYED', left ? `${left} LEFT` : (w.kind === 'turret' ? 'ALL TURRETS DOWN' : 'ALL ENGINES DOWN'), 1.6); }
    else { const left = p.mesh.userData.weak.filter(x => x.hp > 0 && (p.variant !== 'boss' || x.phase === w.phase)).length; if (left) showMsg('WEAK POINT DESTROYED', `${left} LEFT`, 1.4); else if (p.variant === 'boss') ESFX.weakDown(Math.max(0.5, a.vol), a.pan); } }
  p.hp = p.mesh.userData.weak.reduce((s, x) => s + Math.max(0, x.hp), 0); p.hitT = 0.15; if (p.variant === 'carrier') { const cw = p.mesh.userData.weak.find(x => x.kind === 'core'); if (cw && cw.hp <= 0 && p.alive) p.kill(b.owner, false); } else if (p.hp <= 0 && p.alive) { if (p.variant === 'boss') BOSS.dying(p, b.owner); /* v32 boss: explosion chain, then kill */ else p.kill(b.owner, false); } }

// ---------- per-type derez ----------
function derezType(plane) {
  if (plane.variant === 'carrier') return derezCarrier(plane);
  const E = ENEMY[plane.type], col = new THREE.Color(E.derez), pos = plane.pos.clone(); const W = new THREE.Color(1, 1, 1);
  shatter(plane.mesh, col, plane.type === 'gate' ? SHN() * 1.4 : SHN(), plane.vel, { burst: plane.type === 'gate' ? 6 : 12, vox: plane.type === 'gate' ? 1.6 : plane.type === 'gunship' ? 0.8 : 0.55, sweep: plane.type === 'gate' ? 1.1 : 0.45 });
  if (plane.type === 'gunship') { // heavy chunks + secondary blasts
    flash(pos, col, 70, 0.5); ring(pos, col);
    for (let i = 0, n = burstN(170); i < n; i++) { _v.set((Math.random() - .5) * 10, (Math.random() - .5) * 2.5, (Math.random() - .5) * 14).applyQuaternion(plane.q).add(pos); spawnP(_v, _v2.copy(_v).sub(pos).normalize().multiplyScalar(6 + Math.random() * 22).addScaledVector(plane.vel, 0.5), Math.random() < .8 ? col : W, 0.7 + Math.random() * 1.8, 1.6 + Math.random() * 1.8, 14); }
    for (let k = 1; k <= 3; k++) setTimeout(() => { if (game.state === 'menu') return; const q = pos.clone().add(_v.randomDirection().multiplyScalar(8)); flash(q, col, 40, 0.35); sparks(q, col, 24, 35); const a = audioPos(q); Aud.hit(false, Math.max(0.4, a.vol), a.pan); }, k * 180);
  } else if (plane.type === 'gate') { // massive staged collapse
    flash(pos, col, 160, 0.9); flash(pos, W, 60, 0.3); ring(pos, col); ring(pos, ORANGE);
    for (let i = 0, n = burstN(620); i < n; i++) { _v.set((Math.random() - .5) * 76, -Math.random() * 40 + 6, (Math.random() - .5) * 16).applyQuaternion(plane.q).add(pos); spawnP(_v, _v2.set((Math.random() - .5) * 30, Math.random() * 20, (Math.random() - .5) * 30), Math.random() < .6 ? col : (Math.random() < .5 ? ORANGE : W), 0.8 + Math.random() * 2.6, 2.5 + Math.random() * 2.5, 9); }
    for (let k = 1; k <= 5; k++) setTimeout(() => { if (game.state === 'menu') return; const q = pos.clone().add(_v.set((Math.random() - .5) * 70, -Math.random() * 30, 0)); flash(q, col, 80, 0.5); ring(q, col); addTrauma(0.3); const a = audioPos(q); Aud.explode(Math.max(0.5, a.vol), a.pan, k === 5); }, k * 260);
  } else { // interceptor: fast fine shards
    flash(pos, col, 42, 0.38); flash(pos, W, 18, 0.16); ring(pos, col);
    for (let i = 0, n = burstN(110); i < n; i++) { _v.set((Math.random() - .5) * 11, (Math.random() - .5) * .6, -7 + Math.random() * 11).applyQuaternion(plane.q).add(pos); spawnP(_v, _v2.copy(_v).sub(pos).normalize().multiplyScalar(14 + Math.random() * 40).addScaledVector(plane.vel, 0.6), Math.random() < .75 ? col : W, 0.25 + Math.random() * 0.6, 0.9 + Math.random() * 1.2, 4, 8); }
  }
  const a = audioPos(pos); Aud.explode(Math.max(0.35, a.vol), a.pan, plane.type !== 'interceptor');
  addTrauma(clamp(1 - pos.distanceTo(camera.position) / (plane.type === 'gate' ? 1500 : 600), 0.15, 0.8));
  CINE.boom(pos, col, plane.type === 'gate' ? 2.4 : plane.type === 'gunship' || plane.type === 'heavy' ? 1.5 : 0.9, plane.type === 'gate' || plane.type === 'gunship' || plane.type === 'heavy');
  juice('kill', { at: pos, color: col, fromPlayer: true, big: plane.type === 'gate' || plane.type === 'gunship' || plane.type === 'heavy', vol: Math.max(0.35, a.vol), pan: a.pan });
}

// ======================= v11: enemy weapons (homing missiles, sniper beams, mines), archetype AI, carrier boss =======================
const LOWQ = qKey === 'low', EMAX = LOWQ ? 3 : 5;
const PINK = new THREE.Color(1, 0.3, 0.62), RED = new THREE.Color(1, 0.12, 0.08);
const clampDisk = (v, C, R) => { const dx = v.x - C.x, dz = v.z - C.z, d = Math.hypot(dx, dz); if (d > R) { v.x = C.x + dx / d * R; v.z = C.z + dz / d * R; } return v; };
function hurtPlayer(dmg, at) { const T = player; if (!T || !T.alive) return; SHIELD.hit(at); Aud.hit(true, GOD ? 0.5 : 1, 0); addTrauma(0.45); vignette(0.7); T.hitT = 0.15; juice('hurt', { at, dmg, heavy: dmg > 20 }); if (GOD) return;
  T.hp -= dmg; if (T.hp <= 0 && T.alive) T.kill(null, false); }
const EA = { v: new THREE.Vector3(), w: new THREE.Vector3(), x: new THREE.Vector3(), y: new THREE.Vector3(), q: new THREE.Quaternion() };
// ---- homing missiles ----
const ENZ = new THREE.Vector3(0, 0, -1);
const EMIS = [];
{ const body = (() => { const g = new THREE.CylinderGeometry(0.45, 0.6, 4.2, 8); g.rotateX(Math.PI / 2); return g; })();
  const tip = (() => { const g = new THREE.ConeGeometry(0.45, 1.5, 8); g.rotateX(-Math.PI / 2); g.translate(0, 0, -2.8); return g; })();
  for (let i = 0; i < 6; i++) { const m = new THREE.Group(); m.add(new THREE.Mesh(body, hullMat)); const t = new THREE.Mesh(tip, glowMat(0xff3a1a, 3)); m.add(t);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.1, 4, 10), glowMat(0xff8a2a, 3)); band.position.z = -0.8; m.add(band);
    const fl = engineFlame(0xff6a14, 0.5, 4.5); fl.position.z = 4.3; m.add(fl);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, color: new THREE.Color(1, 0.4, 0.15).multiplyScalar(3), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false, fog: false })); sp.scale.setScalar(9); sp.position.z = 2; m.add(sp);
    m.visible = false; scene.add(m); EMIS.push({ on: false, mesh: m, spr: sp, pos: m.position, dir: new THREE.Vector3(0, 0, -1), spd: 0, age: 0, lost: false }); } }
const activeMissiles = () => EMIS.filter(m => m.on).length;
function launchEMissile(owner, from, dir, o = {}) { if (activeMissiles() >= EMAX) return false; const m = EMIS.find(x => !x.on); if (!m) return false;
  m.on = true; m.lost = false; m.age = 0; m.pos.copy(from); m.dir.copy(dir).normalize(); m.dir.applyAxisAngle(_up, (Math.random() < 0.5 ? -1 : 1) * (0.35 + Math.random() * 0.4)); m.dir.normalize(); m.slot = EMIS.indexOf(m); m.spd = 95; m.vmax = 200 + 12 * DIFF(); m.turn = (1.15 + 0.12 * DIFF()) * (o.turn || 1); m.dmg = (o.dmg || 20) * (1 + 0.15 * game.cycle); m.life = 8.5; m.owner = owner; m.mesh.visible = true; m.spr.material.color.setRGB(3, 1.2, 0.45); m.warnT = 0;
  m.mesh.quaternion.setFromUnitVectors(ENZ, m.dir); { const a = audioPos(from); ESFX.missileLaunch(Math.max(0.4, a.vol), a.pan); }
  if (player && player.alive && !GOD) ESFX.missileLock(); const now = game.time; if (!game._mmsg || now - game._mmsg > 3) { game._mmsg = now; showMsg('MISSILE LAUNCH', 'ROLL TO BREAK THE LOCK · OR SHOOT IT DOWN', 1.6, true); } return true; }
function emBoom(pos, dmgPlayer, big) { flash(pos, ORANGE, big ? 70 : 34, 0.3); ring(pos, ORANGE); sparks(pos, ORANGE, big ? 40 : 22, 40); CINE.boom(pos, ORANGE, big ? 1.4 : 0.8, !!big); for (let i = 0; i < 14; i++) spawnP(pos, EA.v.randomDirection().multiplyScalar(10 + Math.random() * 26), Math.random() < .6 ? ORANGE : new THREE.Color(1, 1, 1), 0.5 + Math.random() * 0.6, 0.5 + Math.random() * 0.5, 2, 6);
  { const a = audioPos(pos); ESFX.missileBoom(Math.max(0.35, a.vol), a.pan); } const T = player; if (dmgPlayer > 0 && T && T.alive) { const d = pos.distanceTo(T.pos); if (d < 22) { if (T.evadeT > 0) game.evadeFx = 0.7; else hurtPlayer(dmgPlayer * (1 - d / 40), pos); } } addTrauma(clamp(1 - pos.distanceTo(camera.position) / 500, 0, 0.5)); }
function stepEMissiles(dt) { const T = player; let near = 1e9; game.threatM = null;
  for (const m of EMIS) { if (!m.on) continue; m.age += dt; m.spd = Math.min(m.vmax, m.spd + 140 * dt); const d = T ? m.pos.distanceTo(T.pos) : 1e9;
    if (!m.lost && T && T.alive) { EA.w.copy(T.pos).addScaledVector(T.vel, Math.min(0.5, d / m.spd * 0.5)).sub(m.pos).normalize(); const ang = Math.acos(clamp(m.dir.dot(EA.w), -1, 1)); const mx = m.turn * dt; m.dir.lerp(EA.w, ang > mx ? mx / ang : 1).normalize();
      if (T.evadeT > 0 && d < 140) { m.lost = true; game.evadeFx = 0.7; m.spr.material.color.setRGB(1, 1, 1.4); sparks(m.pos, new THREE.Color(0.7, 0.95, 1), 8, 20); } }
    m.pos.addScaledVector(m.dir, m.spd * dt); m.mesh.quaternion.setFromUnitVectors(ENZ, m.dir); CINE.missileTrail(m.slot ?? EMIS.indexOf(m), m.pos, true, true);
    if (Math.random() < 0.9) spawnP(m.pos, EA.v.set(0, 0, 0), m.lost ? new THREE.Color(0.4, 0.45, 0.5) : ORANGE, 0.9, 0.55, 0, 2);
    m.spr.material.opacity = 0.7 + 0.3 * Math.sin(game.time * 30 + m.age * 7);
    let boom = null;
    if (!m.lost && T && T.alive && d < 13) { if (T.evadeT > 0) { m.lost = true; game.evadeFx = 0.7; } else boom = 'hit'; }
    if (!boom && m.pos.y < H(m.pos.x, m.pos.z) + 1) boom = 'ground'; if (!boom && m.age > m.life) boom = 'fizzle';
    if (!boom) for (const b of bullets) { if (b.life > 0 && b.team === 0 && b.pos.distanceToSquared(m.pos) < 60) { b.life = 0; boom = 'shot'; break; } }
    if (boom) { emBoom(m.pos.clone(), boom === 'hit' ? m.dmg : 0, false); if (boom === 'shot') { game.stats.hits++; game.hitMarker = 0.12; showMsg('MISSILE SHOT DOWN', '', 0.9); } m.on = false; m.mesh.visible = false; CINE.missileTrail(m.slot ?? EMIS.indexOf(m), m.pos, false, true); continue; }
    if (!m.lost) { if (d < near) { near = d; game.threatM = m; } } }
  const W = game.threatM; game.threatD = near; if (W) { game.mwT = (game.mwT || 0) - dt; if (game.mwT <= 0) { const urg = clamp(1 - near / 1100, 0, 1); game.mwT = 1.35 - 0.45 * urg; ESFX.missileWarn(urg); } } }
// ---- sniper / cannon beams with a visible telegraph line ----
const BEAMS = [];
for (let i = 0; i < 4; i++) { const geo = new LineSegmentsGeometry(); geo.setPositions([0, 0, 0, 0, 0, -1]); const mat = new LineMaterial({ color: 0xffffff, linewidth: 2, worldUnits: false, transparent: true, depthWrite: false, toneMapped: false, fog: false });
  mat.resolution.set(innerWidth * renderer.getPixelRatio(), innerHeight * renderer.getPixelRatio()); lineMats.push(mat); const ln = new LineSegments2(geo, mat); ln.frustumCulled = false; ln.visible = false; ln.renderOrder = 5; scene.add(ln);
  BEAMS.push({ on: false, line: ln, mat, geo, from: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, -1), len: 2000 }); }
const activeBeams = () => BEAMS.filter(b => b.on).length;
function fireBeam(owner, o) { const b = BEAMS.find(x => !x.on); if (!b || activeBeams() >= 2) return null; Object.assign(b, { on: true, owner, mode: 'aim', t: 0, aimT: o.aimT, lockT: o.lockT, dmg: o.dmg, hitR: o.hitR || 9, muzzle: o.muzzle, aimAt: o.aimAt, big: !!o.big, at: 0 });
  b.muzzle(b.from); b.line.visible = true; { const a = audioPos(b.from); ESFX.sniperStart(a.pan); } return b; }
function endBeam(b) { b.on = false; b.line.visible = false; ESFX.sniperStop(); }
function stepBeams(dt) { const T = player; game.threatB = null;
  for (const b of BEAMS) { if (!b.on) continue; const o = b.owner; if (!o || !o.alive) { endBeam(b); continue; } b.t += dt; const tot = b.aimT + b.lockT;
    if (b.mode === 'aim' || b.mode === 'lock') { b.muzzle(b.from);
      if (b.mode === 'aim') { b.aimAt(EA.x); b.dir.copy(EA.x).sub(b.from).normalize(); if (b.t >= b.aimT) { b.mode = 'lock'; b.t = 0; } }
      else if (b.t >= b.lockT) { b.mode = 'fire'; b.t = 0; beamHit(b); }
      let L = 2100; for (let s = 80; s < L; s += 70) { const x = b.from.x + b.dir.x * s, y = b.from.y + b.dir.y * s, z = b.from.z + b.dir.z * s; if (y < H(x, z)) { L = s; break; } } b.len = L;
      b.at -= dt; if (b.at <= 0) { b.at = 0.09; const k = clamp((b.mode === 'aim' ? b.t : b.aimT + b.t) / tot, 0, 1); ESFX.sniperUpdate(k, audioPos(b.from).pan); }
      if (b.mode === 'lock') game.threatB = b; }
    else if (b.t >= 0.34) { endBeam(b); continue; }
    const a = b.geo.attributes.instanceStart.data.array; a[0] = b.from.x; a[1] = b.from.y; a[2] = b.from.z; a[3] = b.from.x + b.dir.x * b.len; a[4] = b.from.y + b.dir.y * b.len; a[5] = b.from.z + b.dir.z * b.len; b.geo.attributes.instanceStart.data.needsUpdate = true;
    const m = b.mat; if (b.mode === 'aim') { m.linewidth = b.big ? 3 : 2; m.color.setRGB(1.4, 0.35, 0.7).multiplyScalar(0.8 + 0.4 * Math.sin(game.time * 40)); m.opacity = 0.55 + 0.25 * Math.sin(game.time * 17); }
    else if (b.mode === 'lock') { const bl = Math.sin(b.t * 60) > 0; m.linewidth = b.big ? 6 : 4; m.color.setRGB(bl ? 1.6 : 1.3, bl ? 1.0 : 0.3, bl ? 1.0 : 0.25); m.opacity = 1; }
    else { m.linewidth = (b.big ? 22 : 14) * (1 - b.t / 0.34 * 0.6); m.color.setRGB(2.6, 1.6, 2.2); m.opacity = clamp(1 - b.t / 0.34, 0, 1); }
    if (b.mode === 'fire' && b.t < dt * 1.5) { EA.v.copy(b.from).addScaledVector(b.dir, b.len); flash(EA.v, PINK, 40, 0.3); sparks(EA.v, PINK, 14, 30); flash(b.from, PINK, 18, 0.2); } } }
function beamHit(b) { { const a = audioPos(b.from); ESFX.sniperFire(Math.max(0.5, a.vol), a.pan); } addTrauma(0.1); const T = player; if (!T || !T.alive) return;
  const t = clamp(EA.v.copy(T.pos).sub(b.from).dot(b.dir), 0, b.len); const d = EA.w.copy(b.from).addScaledVector(b.dir, t).distanceTo(T.pos);
  if (d < b.hitR + 4) { if (T.evadeT > 0) { game.evadeFx = 0.7; showMsg('BEAM EVADED', '', 0.9); } else { flash(T.pos, PINK, 30, 0.3); hurtPlayer(b.dmg * (1 + 0.15 * game.cycle), T.pos); addTrauma(0.35); } } }
// ---- enemy mines ----
const EMINES = [];
{ for (let i = 0; i < 10; i++) { const m = new THREE.Group(); const core = new THREE.Mesh(new THREE.IcosahedronGeometry(1.8, 0), hullMat); m.add(core);
    const gl = new THREE.Mesh(new THREE.IcosahedronGeometry(1.0, 0), glowMat(0xff7a1f, 3)); m.add(gl);
    const rg = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.14, 5, 18), glowMat(0xff8a2a, 2.4)); rg.rotation.x = Math.PI / 2; m.add(rg);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, color: new THREE.Color(1, 0.45, 0.12).multiplyScalar(2), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false, fog: false })); sp.scale.setScalar(12); m.add(sp);
    m.visible = false; scene.add(m); EMINES.push({ on: false, mesh: m, gl, rg, spr: sp, pos: m.position, vel: new THREE.Vector3(), age: 0 }); } }
function dropEMine(pos, vel) { const m = EMINES.find(x => !x.on); if (!m) return; m.on = true; m.age = 0; m.pos.copy(pos); m.vel.copy(vel || EA.v.set(0, 0, 0)); m.mesh.visible = true; { const a = audioPos(pos); ESFX.mineDrop(Math.max(0.35, a.vol), a.pan); } }
function stepEMines(dt) { const T = player; game.threatMine = 1e9;
  for (const m of EMINES) { if (!m.on) continue; m.age += dt; m.pos.addScaledVector(m.vel, dt); m.vel.multiplyScalar(Math.max(0, 1 - 0.7 * dt)); const gh = H(m.pos.x, m.pos.z) + 4; if (m.pos.y < gh) m.pos.y = gh;
    const armed = m.age > 1.1; m.rg.rotation.z += dt * (armed ? 4 : 1); m.gl.scale.setScalar(armed ? 1 + 0.35 * Math.sin(game.time * 14) : 0.6); m.spr.material.opacity = armed ? 0.6 + 0.4 * Math.sin(game.time * 14) : 0.25;
    const d = T && T.alive ? m.pos.distanceTo(T.pos) : 1e9; if (armed && d < game.threatMine) game.threatMine = d;
    if (armed && d < 180) { m.bt = (m.bt || 0) - dt; if (m.bt <= 0) { m.bt = 0.9 + 0.7 * d / 180; const a = audioPos(m.pos); ESFX.mineBeep(Math.max(0.3, a.vol), a.pan); } }
    let boom = false; if (armed && d < 24) { if (T.evadeT > 0) game.evadeFx = 0.7; else boom = 'hit'; }
    if (!boom) for (const b of bullets) { if (b.life > 0 && b.team === 0 && b.pos.distanceToSquared(m.pos) < 40) { b.life = 0; boom = 'shot'; break; } }
    if (!boom && m.age > 28) boom = 'fizzle';
    if (boom) { emBoom(m.pos.clone(), boom === 'hit' ? 20 : 0, false); m.on = false; m.mesh.visible = false; } } }
function v11Update(dt) { stepEMissiles(dt); stepBeams(dt); stepEMines(dt); if (game.flares > 0) game.flares -= dt; }
function v11Reset() { for (const m of EMIS) { m.on = false; m.mesh.visible = false; } for (const b of BEAMS) if (b.on) endBeam(b); for (const m of EMINES) { m.on = false; m.mesh.visible = false; } game.threatM = game.threatB = null; game.threatMine = 1e9; }

// ---- archetype AI ----
function aiSniper(p, dt, T) { const A = p.ai, D = DIFF(); const S = p.sn || (p.sn = { cd: 2.5 + Math.random() * 2, orb: Math.random() * 6.28, dir: Math.random() < .5 ? 1 : -1, beam: null });
  p.in.boost = false; p.locking = false; const toT = _a1.copy(T.pos).sub(p.pos); const dist = toT.length(); toT.divideScalar(dist || 1); S.cd -= dt; const hpF = p.hp / p.maxHp;
  const beamOn = S.beam && S.beam.on && S.beam.owner === p; if (!beamOn) S.beam = null;
  if (hpF < 0.3 && !S.fled && !beamOn) { S.fled = true; A.mode = 'retreat'; A.t = 0; A.ext = p.pos.clone().addScaledVector(_a2.copy(toT).negate().setY(0).normalize(), 1500); A.ext.y = Math.max(300, p.pos.y); }
  if (A.mode === 'retreat') { steerTo(p, A.ext, 1); p.throttle = 1; p.in.boost = true; if (A.t > 5) { p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.15); A.mode = 'hold'; } return; }
  if (beamOn) { p.locking = true; steerTo(p, _a2.copy(T.pos).addScaledVector(T.vel, 0.35), 1.1); p.throttle = 0.4; return; }
  S.orb += S.dir * dt * 0.16; const R = 830 - 60 * D; const want = _a2.set(T.pos.x + Math.cos(S.orb) * R, 0, T.pos.z + Math.sin(S.orb) * R); want.y = Math.max(T.pos.y + 70, H(want.x, want.z) + 130, 200);
  if (S.cd <= 0.25 && dist >= 470) { want.copy(T.pos).addScaledVector(T.vel, 0.4); want.y = T.pos.y + 40; }
  if (dist < 430) { want.copy(p.pos).addScaledVector(toT, -800); want.y = Math.max(want.y, p.pos.y, H(want.x, want.z) + 120); p.in.boost = true; }
  steerTo(p, want, 1.0); p.throttle = dist < 430 ? 1 : 0.75;
  if (S.cd <= 0 && dist > 430 && dist < 1500 && p.fwd(_a3).dot(toT) > 0.5 && T.alive) {
    S.beam = fireBeam(p, { muzzle: out => out.copy(p.pos).addScaledVector(p.fwd(EA.y), 13), aimAt: out => out.copy(T.pos).addScaledVector(T.vel, 0.35), aimT: 1.2 - 0.15 * D, lockT: 0.72 - 0.06 * D, dmg: 24 });
    S.cd = 4.8 - 0.8 * D + Math.random() * 1.6; if (S.beam) S.dir = -S.dir; else S.cd = 1; } }
function aiKami(p, dt, T) { const A = p.ai; p.locking = false; p.in.boost = false; const dist = p.pos.distanceTo(T.pos);
  if (game.time < (A.wakeAt ?? 0)) { steerTo(p, _a2.copy(T.pos).addScaledVector(T.fwd(_a3), 900).setY(Math.max(T.pos.y, H(T.pos.x, T.pos.z) + 150)), 0.8); p.throttle = 0.6; return; }
  const lead = _a1.copy(T.pos).addScaledVector(T.vel, clamp(dist / (p.spd + 60), 0, 1.4) * 0.85); lead.y = Math.max(lead.y, H(lead.x, lead.z) + 25);
  steerTo(p, lead, 1.7); p.throttle = 1; p.in.boost = dist > 320; p.ramK = clamp(1 - dist / 950, 0, 1);
  A.bt = (A.bt || 0) - dt; if (dist < 950 && A.bt <= 0) { A.bt = 1.2 - 0.3 * p.ramK; ESFX.kamiBeep(p.ramK); }
  if (A.pass > 0) A.pass -= dt;
  if (dist < p.radius + 10 && T.alive) { if (T.evadeT > 0) { if (!(A.pass > 0)) { A.pass = 1.5; game.evadeFx = 0.7; showMsg('RAMMER DODGED', '', 0.9); } } else if (!(A.pass > 0)) { kamiExplode(p, T); } } }
function kamiExplode(p, T) { const pos = p.pos.clone(); flash(pos, RED, 60, 0.4); flash(pos, new THREE.Color(1, 1, 1), 26, 0.15); ring(pos, RED); sparks(pos, RED, 40, 50); { const a = audioPos(pos); ESFX.kamiBoom(Math.max(0.5, a.vol), a.pan); }
  hurtPlayer(30 * (1 + 0.15 * game.cycle), pos); addTrauma(0.7); p.rammed = true; p.hp = 0; p.kill(null, false); }
function aiCutter(p, dt, T) { const A = p.ai; if (!A.cm) { A.cm = 'setup'; A.ct = 0; A.cside = Math.random() < 0.5 ? 1 : -1; } A.ct += dt;
  const tf = T.fwd(_a1).setY(0).normalize(); const tr = _a2.set(-tf.z, 0, tf.x); const dist = p.pos.distanceTo(T.pos); p.locking = false; p.in.boost = false;
  if (A.cm === 'setup') { const S = _a3.copy(T.pos).addScaledVector(tf, 540).addScaledVector(tr, A.cside * 340); S.y = Math.max(T.pos.y + 5, H(S.x, S.z) + 70); steerTo(p, S, 1.3); p.throttle = 1; p.in.boost = dist > 700;
    if (p.pos.distanceTo(S) < 170 || A.ct > 7) { A.cm = 'sweep'; A.ct = 0; } p.cutter = true; }
  else if (A.cm === 'sweep') { const E = _a3.copy(T.pos).addScaledVector(tf, 470).addScaledVector(tr, -A.cside * 430); E.y = Math.max(T.pos.y + 5, H(E.x, E.z) + 70); steerTo(p, E, 1.5); p.throttle = 1; p.in.boost = true; p.cutter = true;
    if (A.ct > 3.8 || p.pos.distanceTo(E) < 120) { A.cm = 'done'; p.cutter = false; A.mode = 'engage'; A.t = 0; } }
  else { p.cutter = false; aiFighter(p, dt, T); } }
function heavyWeapons(p, dt, T) { const S = p.hv || (p.hv = { cd: 4 + Math.random() * 3, md: 3 + Math.random() * 2, salvo: 0, st: 0, tel: 0 }); const D = DIFF();
  const toT = _a1.copy(T.pos).sub(p.pos); const dist = toT.length(); toT.divideScalar(dist || 1); const fw = p.fwd(_a2); S.cd -= dt; S.md -= dt;
  if (S.salvo > 0) { S.st -= dt; if (S.st <= 0) { S.st = 0.38; S.salvo--; const side = S.salvo % 2 ? 5.7 : -5.7; EA.v.copy(p.pos).addScaledVector(p.right(EA.w), side).addScaledVector(fw, -3); EA.x.copy(fw).multiplyScalar(0.7).addScaledVector(toT, 0.3); launchEMissile(p, EA.v, EA.x, { dmg: 20 }); } }
  else if (S.tel > 0) { S.tel -= dt; p.locking = true; if (S.tel <= 0) { S.salvo = 2 + (D > 1 ? 1 : 0); S.st = 0; } }
  else if (S.cd <= 0 && dist > 350 && dist < 1300 && fw.dot(toT) > 0.6 && activeMissiles() < EMAX && T.alive) { S.tel = 0.95; ESFX.missileLock(); S.cd = 9.5 - 2 * D + Math.random() * 2.5; }
  if (S.md <= 0 && dist < 520 && fw.dot(toT) < -0.1) { dropEMine(EA.v.copy(p.pos).addScaledVector(fw, -16), EA.w.copy(p.vel).multiplyScalar(0.12)); S.md = 4.4 - 0.7 * D + Math.random() * 1.2; } }

// ---- CARRIER boss ----
function carrierWorld(p, x, y, z, out) { return out.set(x, y, z).applyQuaternion(p.q).add(p.pos); }
function stepCarrier(p, dt) { const T = player, A = p.ai, u = p.mesh.userData, D = DIFF(); A.t += dt; const weak = u.weak; const core = weak.find(w => w.kind === 'core');
  const turs = weak.filter(w => w.kind === 'turret'), engs = weak.filter(w => w.kind === 'engine'); const tA = turs.filter(w => w.hp > 0).length, eA = engs.filter(w => w.hp > 0).length;
  if (core.locked && tA === 0 && eA === 0) { core.locked = false; u.coreShield.visible = false; ESFX.coreExpose(); showMsg('CORE EXPOSED', 'HIT THE GLOWING CORE UNDER THE HULL', 3, true); const cp = core.g.getWorldPosition(new THREE.Vector3()); flash(cp, new THREE.Color(0.5, 0.9, 1), 70, 0.5); ring(cp, CYAN); addTrauma(0.4); }
  const phase = !core.locked ? 3 : (4 - tA >= 2 || eA < 2) ? 2 : 1; if (phase !== A.phase) { const first = !A.phase; A.phase = phase; if (!first) { ESFX.bossPhase(phase); addTrauma(0.4); showMsg(`PHASE ${phase}`, phase === 2 ? 'FIGHTERS LAUNCHED · MAIN CANNON ONLINE' : 'BREAKERS LAUNCHED · ALL WEAPONS ENRAGED', 2.2, true);
      game.launchAddons(p, phase === 2 ? ['interceptor', 'interceptor'] : ['kamikaze', 'kamikaze']); A.bcd = Math.min(A.bcd ?? 8, 2.5); A.mnd = Math.min(A.mnd ?? 9, 5); } }
  const stun = p.stunT > 0; if (stun) { p.stunT -= dt; if (Math.random() < 0.5) sparks(p.pos.clone().add(EA.v.randomDirection().multiplyScalar(60)), new THREE.Color(0.72, 0.5, 1), 4, 20); }
  const sp = 0.4 + 0.3 * eA; const C = level.center; A.dr = (A.dr ?? 0.5) + dt * 0.05 * sp * (stun ? 0.2 : 1);
  const want = EA.x.set(C[0] + Math.sin(A.dr) * 520, 540 + Math.sin(A.dr * 1.7) * 50, C[1] + Math.cos(A.dr * 0.73) * 430).sub(p.pos); p.vel.lerp(want.clone().normalize().multiplyScalar(Math.min(30 * sp, want.length() * 0.2)), 1 - Math.exp(-0.7 * dt));
  if (T && T.alive) { const yaw = Math.atan2(-(T.pos.x - p.pos.x), -(T.pos.z - p.pos.z)); A.yaw = A.yaw ?? yaw; let dy = yaw - A.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI; const yawSp = ((A.beam && A.beam.on) || ((A.bcd ?? 1) <= 0) ? 0.85 : 0.65) * (stun ? 0.2 : 1); A.yaw += clamp(dy, -yawSp * dt, yawSp * dt); }
  p.q.setFromEuler(new THREE.Euler(0, A.yaw ?? 0, Math.sin(game.time * 0.4) * 0.025, 'YXZ')); p.pos.addScaledVector(p.vel, dt); p.spd = p.vel.length(); p.locking = false;
  for (const w of engs) if (w.hp <= 0 && Math.random() < 0.5) { const wp = w.g.getWorldPosition(EA.w); spawnP(wp, EA.v.randomDirection().multiplyScalar(8), new THREE.Color(0.35, 0.18, 0.1), 3 + Math.random() * 3, 1.6, 0, 2); if (Math.random() < 0.2) sparks(wp, ORANGE, 4, 25); }
  for (const w of turs) if (w.hp <= 0 && Math.random() < 0.25) spawnP(w.g.getWorldPosition(EA.w), EA.v.set(0, 8, 0), new THREE.Color(0.3, 0.2, 0.15), 2.4, 1.3, 0, 2);
  if (T && T.alive && !stun) { const dist = p.pos.distanceTo(T.pos); const k = [1, 1.25, 1.5][phase - 1];
    for (const w of turs) { if (w.hp <= 0) continue; w.cd = (w.cd ?? 2 + Math.random() * 3) - dt; w.chg = w.chg || 0;
      if (w.burst > 0) { w.bt -= dt; if (w.bt <= 0) { w.bt = 0.11; w.burst--; const wp = w.g.getWorldPosition(EA.w); const lead = EA.x.copy(T.pos).addScaledVector(T.vel, wp.distanceTo(T.pos) / BSPD); const dir = lead.sub(wp).normalize(); const e = 0.05 - 0.012 * D; dir.x += (Math.random() - .5) * e; dir.y += (Math.random() - .5) * e; dir.z += (Math.random() - .5) * e; fireBullet(p, wp.clone().addScaledVector(dir, 6), dir.normalize()); } }
      else if (w.cd <= 0 && dist < 1500 && dist > 120) { w.chg += dt; if (w.chg > 0.85 - 0.1 * D) { w.chg = 0; w.burst = 5; w.bt = 0; w.cd = (3.6 - 0.5 * D) / k + Math.random() * 1.5; const a = audioPos(w.g.getWorldPosition(EA.w)); ESFX.turretShot(Math.max(0.4, a.vol), a.pan); } } else w.chg = 0; }
    A.mcd = (A.mcd ?? 6) - dt; if (A.mq > 0) { A.mqt -= dt; if (A.mqt <= 0) { A.mqt = 0.5; A.mq--; const sd = A.mq % 2 ? 1 : -1; carrierWorld(p, sd * 14, -3, -45, EA.v); EA.y.copy(T.pos).sub(EA.v).normalize(); EA.x.set(0, 0, -1).applyQuaternion(p.q).multiplyScalar(0.55).addScaledVector(EA.y, 0.45); launchEMissile(p, EA.v, EA.x, { dmg: 22 }); } }
    else if (A.mcd <= 0 && dist < 1700 && activeMissiles() < EMAX) { A.mq = phase === 1 ? 1 : phase === 2 ? 2 : 3; A.mqt = 0; A.mcd = [10, 8, 5.8][phase - 1] + Math.random() * 2; }
    if (phase >= 2) { A.bcd = (A.bcd ?? 7) - dt; const fw = EA.y.set(0, 0, -1).applyQuaternion(p.q); const bOn = A.beam && A.beam.on && A.beam.owner === p; if (!bOn) A.beam = null; if (bOn) p.locking = true;
      if (!bOn && A.bcd <= 0 && dist > 400 && dist < 2000 && fw.dot(EA.x.copy(T.pos).sub(p.pos).normalize()) > 0.2) { A.beam = fireBeam(p, { muzzle: out => carrierWorld(p, 0, -1, -118, out), aimAt: out => out.copy(T.pos).addScaledVector(T.vel, 0.4), aimT: 2.0 - 0.2 * D, lockT: 0.9, dmg: 34, hitR: 14, big: true }); A.bcd = (phase === 3 ? 4.2 : 6.5) + Math.random() * 1.4; if (!A.beam) A.bcd = 1.2; }
      A.mnd = (A.mnd ?? 9) - dt; if (A.mnd <= 0) { A.mnd = phase === 3 ? 9 : 13; const f = EA.w.copy(T.vel); if (f.lengthSq() < 1) f.set(0, 0, -1); f.normalize(); for (let i = 0; i < 3; i++) { EA.v.copy(T.pos).addScaledVector(f, 550 + i * 160).add(EA.x.set((Math.random() - .5) * 220, (Math.random() - .5) * 90, (Math.random() - .5) * 220)); dropEMine(EA.v, null); } showMsg('MINEFIELD AHEAD', 'WATCH FOR ORANGE BEACONS', 1.6, true); } } }
  if (T && T.alive) for (const a of CARRIER_ARM) { carrierWorld(p, a.c.x, a.c.y, a.c.z, EA.v); const d = EA.v.distanceTo(T.pos); if (d < a.r + 6) { EA.w.copy(T.pos).sub(EA.v).normalize(); T.pos.copy(EA.v).addScaledVector(EA.w, a.r + 6.5); T.vel.addScaledVector(EA.w, 30); if (!(p.ramCd > game.time)) { p.ramCd = game.time + 1.1; if (T.evadeT <= 0) hurtPlayer(14, T.pos); showMsg('HULL COLLISION', '', 0.8, true); } break; } }
  p.syncMesh(dt); }
function derezCarrier(plane) { const pos = plane.pos.clone(), col = new THREE.Color(ENEMY.carrier.derez), W = new THREE.Color(1, 1, 1); ESFX.carrierDown();
  shatter(plane.mesh, col, SHN() * 1.6, plane.vel, { burst: 8, vox: 3.2, sweep: 1.6 }); flash(pos, col, 260, 1.0); flash(pos, W, 100, 0.35); ring(pos, col); ring(pos, ORANGE); addTrauma(0.9);
  for (let i = 0; i < 700; i++) { EA.v.set((Math.random() - .5) * 60, (Math.random() - .5) * 20, (Math.random() - .5) * 190).applyQuaternion(plane.q).add(pos); spawnP(EA.v, EA.w.set((Math.random() - .5) * 40, Math.random() * 25, (Math.random() - .5) * 40), Math.random() < .6 ? col : (Math.random() < .5 ? ORANGE : W), 0.9 + Math.random() * 2.8, 2.5 + Math.random() * 2.5, 9); }
  CINE.boom(pos, col, 3.2, true);
  for (let k = 1; k <= 12; k++) setTimeout(() => { if (game.state === 'menu') return; const q = pos.clone().add(EA.x.set((Math.random() - .5) * 50, (Math.random() - .5) * 14, (Math.random() - .5) * 170).applyQuaternion(plane.q)); flash(q, k % 3 ? col : W, 60 + Math.random() * 60, 0.5); ring(q, col); sparks(q, ORANGE, 24, 50); addTrauma(0.3); CINE.boom(q, col, 1.2, k % 3 === 0); const a = audioPos(q); Aud.explode(Math.max(0.5, a.vol), a.pan, k % 4 === 0); }, k * 240); }

// ---- HUD: threats + boss bar ----
function drawThreatHUD(p) { if (!p.alive) return; const IW = viewW, IH = viewH, t = game.time, fl = Math.sin(t * 22) > 0; hx.save(); hx.textAlign = 'center'; let ty = IH * 0.28;
  const M = game.threatM; if (M && M.on) { const nd = game.threatD; hx.shadowColor = '#ff2010'; hx.shadowBlur = 14; hx.fillStyle = fl ? '#ff3a22' : '#ffd0a0'; hx.font = '700 15px Orb, sans-serif'; hx.fillText('⚠ MISSILE INBOUND', IW / 2, ty); hx.font = '600 11px Orb, sans-serif';
    hx.fillText(nd < 420 ? 'ROLL NOW!' : `ROLL TO BREAK LOCK · ${Math.round(nd)}m`, IW / 2, ty + 18); ty += 38; const s = project(M.pos);
    if (!s.behind && s.x > 0 && s.x < IW && s.y > 0 && s.y < IH) { hx.strokeStyle = fl ? '#ff3a22' : '#ffb070'; hx.lineWidth = 2; const r = 15; hx.beginPath(); hx.moveTo(s.x, s.y - r); hx.lineTo(s.x + r, s.y); hx.lineTo(s.x, s.y + r); hx.lineTo(s.x - r, s.y); hx.closePath(); hx.stroke(); }
    else { EA.v.copy(M.pos).sub(camera.position).applyQuaternion(EA.q.copy(camera.quaternion).invert()); const a = Math.atan2(-EA.v.y, EA.v.x); const r = Math.min(IW, IH) * 0.36, ax = IW / 2 + Math.cos(a) * r, ay = IH / 2 + Math.sin(a) * r; const c = Math.cos(a), sn = Math.sin(a); const P = (x, y) => [ax + x * c - y * sn, ay + x * sn + y * c]; hx.fillStyle = fl ? '#ff3a22' : '#ffb070'; hx.beginPath(); hx.moveTo(...P(14, 0)); hx.lineTo(...P(-8, -9)); hx.lineTo(...P(-8, 9)); hx.closePath(); hx.fill(); } }
  const B = game.threatB; if (B && B.on) { hx.shadowColor = '#ff40a0'; hx.fillStyle = fl ? '#ffffff' : '#ff4aa8'; hx.font = '700 15px Orb, sans-serif'; hx.fillText('⚠ BEAM LOCKED — ROLL!', IW / 2, ty); ty += 20; }
  for (const e of planes) { if (!e.alive || e.type !== 'kamikaze' || !(e.ramK > 0.05)) continue; hx.fillStyle = fl ? '#ff3030' : '#ffb0a0'; hx.shadowColor = '#ff2010'; hx.font = '700 13px Orb, sans-serif'; hx.fillText(`⚠ RAMMER ${Math.round(e.pos.distanceTo(p.pos))}m`, IW / 2, ty); ty += 18; break; }
  if (game.threatMine < 320) { hx.fillStyle = '#ffa040'; hx.shadowColor = '#ff7a1f'; hx.font = '700 12px Orb, sans-serif'; hx.fillText(`⚠ MINE ${Math.round(game.threatMine)}m`, IW / 2, ty); }
  hx.shadowBlur = 0; for (const m of EMINES) { if (!m.on || m.age < 0.6) continue; const d = m.pos.distanceTo(p.pos); if (d > 900) continue; const s = project(m.pos); if (s.behind || s.x < 0 || s.x > IW || s.y < 0 || s.y > IH) continue; hx.strokeStyle = '#ff8a2a'; hx.lineWidth = 1.5; const r = clamp(2400 / d, 6, 14); hx.strokeRect(s.x - r, s.y - r, r * 2, r * 2); }
  hx.restore(); }
function drawBossBar(p) { const B = planes.find(o => o.alive && o.variant === 'carrier'); if (!B) return; const IW = viewW, IH = viewH, land = IH <= 500 && IW > IH; const w = Math.min(560, IW * (land ? 0.42 : 0.56)), x0 = (IW - w) / 2, y0 = IH > IW ? 118 : (land ? 50 : 108); const u = B.mesh.userData; const f = clamp(B.hp / B.maxHp, 0, 1);
  hx.save(); hx.textAlign = 'center'; hx.font = '700 11px Orb, sans-serif'; hx.fillStyle = '#ffc080'; hx.shadowColor = '#ff6a14'; hx.shadowBlur = 8; hx.fillText(`CARRIER DREADNOUGHT  ·  PHASE ${B.ai.phase || 1}/3`, IW / 2, y0 - 6); hx.shadowBlur = 0;
  hx.fillStyle = 'rgba(20,6,0,.7)'; hx.fillRect(x0, y0, w, 9); hx.fillStyle = '#ff7a1f'; hx.fillRect(x0, y0, w * f, 9); hx.strokeStyle = '#ffb060'; hx.lineWidth = 1; hx.strokeRect(x0 - .5, y0 - .5, w + 1, 10);
  let i = 0; const n = u.weak.length; for (const wk of u.weak) { const px = IW / 2 + (i - (n - 1) / 2) * 20; const py = y0 + 22; i++; hx.beginPath();
    if (wk.kind === 'core') { hx.moveTo(px, py - 7); hx.lineTo(px + 7, py); hx.lineTo(px, py + 7); hx.lineTo(px - 7, py); hx.closePath(); } else if (wk.kind === 'engine') hx.rect(px - 5, py - 5, 10, 10); else hx.arc(px, py, 5, 0, 7);
    if (wk.hp > 0) { hx.fillStyle = wk.locked ? 'rgba(120,200,255,.35)' : '#ffd080'; hx.fill(); hx.strokeStyle = wk.locked ? '#7fd8ff' : '#ff7a1f'; } else { hx.strokeStyle = 'rgba(255,120,60,.3)'; } hx.stroke(); }
  hx.restore(); }

// ---------- AA turrets + pooled flak ----------
const turrets = [];
const FSPD = 430, FMAX = 96;
const fMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.5, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff7a22).multiplyScalar(4), toneMapped: false, fog: false }), FMAX);
fMesh.frustumCulled = false; fMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(fMesh);
const shells = []; for (let i = 0; i < FMAX; i++) shells.push({ life: 0, pos: new THREE.Vector3(), vel: new THREE.Vector3() }); let fCursor = 0;
const burstPool = []; for (let i = 0; i < 18; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, color: new THREE.Color(1, 0.55, 0.2).multiplyScalar(3), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false, fog: false })); s.visible = false; scene.add(s); burstPool.push({ s, life: 0 }); } let bpCursor = 0;
function flakBurst(pos) { const b = burstPool[bpCursor]; bpCursor = (bpCursor + 1) % burstPool.length; b.s.position.copy(pos); b.life = 0.45; b.s.visible = true;
  sparks(pos, ORANGE, 16, 34); for (let i = 0; i < 10; i++) spawnP(pos, _v.randomDirection().multiplyScalar(14 + Math.random() * 10), ORANGE, 0.6 + Math.random() * 0.5, 0.5 + Math.random() * 0.3, 2, 6); const a = audioPos(pos); Aud.flak(Math.max(0.25, a.vol), a.pan);
  if (player && player.alive && !player.grounded) { const d = pos.distanceTo(player.pos); if (d < 28 && player.evadeT > 0) game.evadeFx = 0.7; else if (d < 28) { const dmg = 10 * (1 - d / 28) * (1 + 0.2 * game.cycle);
    if (!GOD) { player.hp -= dmg; if (player.hp <= 0) player.kill(null, false); } addTrauma(0.3 * (1 - d / 28) + 0.1); vignette(0.5); Aud.hit(true, 0.8, 0); } else if (d < 70) addTrauma(0.08); } }
function updateFlak(dt) {
  for (let i = 0; i < FMAX; i++) { const s = shells[i]; if (s.life <= 0) { _m4.makeScale(0, 0, 0); fMesh.setMatrixAt(i, _m4); continue; }
    s.life -= dt; s.fuse -= dt; s.pos.addScaledVector(s.vel, dt);
    if (s.fuse <= 0 || s.pos.y < H(s.pos.x, s.pos.z)) { flakBurst(s.pos); s.life = 0; _m4.makeScale(0, 0, 0); fMesh.setMatrixAt(i, _m4); continue; }
    _q.setFromUnitVectors(_z, _v.copy(s.vel).normalize()); _m4.compose(s.pos, _q, _s.set(1, 1, 1)); fMesh.setMatrixAt(i, _m4); }
  fMesh.instanceMatrix.needsUpdate = true;
  for (const b of burstPool) { if (b.life <= 0) continue; b.life -= dt; const t = 1 - b.life / 0.45; b.s.scale.setScalar(10 + t * 38); b.s.material.opacity = clamp(b.life / 0.45, 0, 1); if (b.life <= 0) b.s.visible = false; }
}
function makeTurretMesh() { const g = new THREE.Group(); const lm = new THREE.LineBasicMaterial({ color: new THREE.Color(0xff6a14).multiplyScalar(2.6), toneMapped: false });
  const baseG = new THREE.CylinderGeometry(6, 8.5, 3.2, 6); const base = new THREE.Mesh(baseG, hullMat); base.position.y = 1.6; base.add(new THREE.LineSegments(new THREE.EdgesGeometry(baseG), lm)); g.add(base);
  const ringM = new THREE.Mesh(new THREE.TorusGeometry(6.4, 0.22, 6, 6), glowMat(0xff6a14, 2.2)); ringM.rotation.x = Math.PI / 2; ringM.position.y = 3.25; g.add(ringM);
  const yawG = new THREE.Group(); yawG.position.y = 3.4; g.add(yawG);
  const headG = new THREE.BoxGeometry(5.2, 2.8, 5.6); const head = new THREE.Mesh(headG, panelMat); head.position.y = 1.4; head.add(new THREE.LineSegments(new THREE.EdgesGeometry(headG), lm)); yawG.add(head);
  const pitchG = new THREE.Group(); pitchG.position.y = 1.8; yawG.add(pitchG);
  for (const sd of [-1, 1]) { const br = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.45, 7.5, 8), hullMat); br.rotation.x = Math.PI / 2; br.position.set(sd * 1.3, 0, -4.2); pitchG.add(br);
    const st = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 6.5), glowMat(0xff7a22, 2.6)); st.position.set(sd * 1.3, 0.42, -4.2); pitchG.add(st);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 6), glowMat(0xffa050, 3)); tip.position.set(sd * 1.3, 0, -8.0); pitchG.add(tip); }
  const eye = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.25, 0.1), glowMat(0xff4a12, 3)); eye.position.set(0, 1.9, -2.85); yawG.add(eye);
  g.userData = { yawG, pitchG, ringM, eye, lm }; return g; }
function addTurret(x, z, yy) { const y = yy ?? H(x, z); const mesh = makeTurretMesh(); mesh.position.set(x, y - 0.4, z); levelGroup.add(mesh);
  const t = { pos: new THREE.Vector3(x, y + 5, z), mesh, vel: new THREE.Vector3(), hp: 45 * (1 + 0.25 * game.cycle), maxHp: 45 * (1 + 0.25 * game.cycle), alive: true, team: 1, isTurret: true, name: 'AA GUN', radius: 7.5, cd: 2 + Math.random() * 2, lock: 0, yaw: 0, pitch: 0 };
  t.fwd = (o = new THREE.Vector3()) => o.set(0, 0, -1); turrets.push(t); return t; }
function placeTurrets(idx) { turrets.length = 0;
  if (idx === 0) for (const [x, z] of [[210, -450], [-310, -650], [230, -1100], [-280, -1350], [170, -1850], [-180, -2150]]) addTurret(x, z);
  else if (idx === 1) [-1200, -2300, -3400, -4500, -5600, -6700, -7600].forEach((z, i) => { const sd = i % 2 ? 1 : -1; addTurret(canyonX(z) + sd * (canyonW(z) + 34), z); });
  else if (idx === 3 && CITYRUN) { const cand = CITYRUN.boxes.filter(b => b.y0 === 0 && b.y1 > 70 && b.y1 < 260 && Math.abs((b.x0 + b.x1) / 2) < 460 && (b.z0 + b.z1) / 2 < CITY_Z.highway && (b.z0 + b.z1) / 2 > CITY_Z.downtown);
    const n = QS.name === 'LOW' ? 6 : 9; let lastZ = 1e9; for (const b of cand.sort((a, c) => c.z0 - a.z0)) { const cz = (b.z0 + b.z1) / 2; if (lastZ - cz < (CITY_Z.highway - CITY_Z.downtown) / n * 0.8) continue; lastZ = cz; addTurret((b.x0 + b.x1) / 2, cz, b.y1); if (turrets.length >= n) break; }
    for (const c of CITYRUN.crossings.slice(0, 3)) addTurret(c.z % 2 ? 300 : -300, c.z, c.y1); }
  else { const a0 = Math.atan2(ENV_LV.anchor.z, ENV_LV.anchor.x); for (let i = 0; i < 7; i++) { const a = a0 + (i - 3) * 0.32, r = 1500 + (i % 3) * 300; addTurret(Math.cos(a) * r, Math.sin(a) * r); } } }
function updateTurrets(dt) { const T = player; const D = DIFF();
  for (const t of turrets) { if (!t.alive) continue; const u = t.mesh.userData; t.locking = false; if (t.stunT > 0) { t.stunT -= dt; t.lock = 0; u.ringM.rotation.z += dt * 6; continue; }
    if (!T || !T.alive || T.grounded || (tunnel && inTunnel(T.pos) && T.pos.y < tunnel.roof)) { t.lock = 0; continue; }
    const d = t.pos.distanceTo(T.pos); if (d > 1500) { t.lock = Math.max(0, t.lock - dt); continue; }
    const tt = d / FSPD; const lead = _a1.copy(T.pos).addScaledVector(T.vel, tt * (0.75 + 0.2 * D)); const to = _a2.copy(lead).sub(t.pos);
    const yaw = Math.atan2(-to.x, -to.z), pitch = Math.atan2(to.y, Math.hypot(to.x, to.z));
    let dy = yaw - t.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI; t.yaw += clamp(dy, -1.6 * dt, 1.6 * dt); t.pitch += clamp(pitch - t.pitch, -1.2 * dt, 1.2 * dt);
    u.yawG.rotation.y = t.yaw; u.pitchG.rotation.x = clamp(t.pitch, -0.1, 1.3); u.ringM.rotation.z += dt * 0.8;
    t.cd -= dt; if (t.cd <= 0) { t.lock += dt; t.locking = true; u.eye.scale.x = 1 + 0.6 * Math.sin(game.time * 30); if (t.lock > 1.4 - 0.3 * D) { t.lock = 0; t.cd = 3.4 - 0.6 * D + Math.random();
      for (let k = 0; k < 3; k++) { const s = shells[fCursor]; fCursor = (fCursor + 1) % FMAX; const spread = 26 - 7 * D; const aim = _a3.copy(lead).add(_v.set((Math.random() - .5) * spread, (Math.random() - .5) * spread, (Math.random() - .5) * spread));
        const muzzle = new THREE.Vector3(0, 1.8, -8).applyEuler(new THREE.Euler(clamp(t.pitch, -0.1, 1.3), t.yaw, 0, 'YXZ')).add(t.mesh.position).add(_v.set(0, 3.4, 0));
        s.pos.copy(muzzle); s.vel.copy(aim).sub(muzzle).normalize().multiplyScalar(FSPD * (0.96 + Math.random() * 0.08)); s.fuse = aim.distanceTo(muzzle) / FSPD + k * 0.06; s.life = s.fuse + 0.5; }
      const a = audioPos(t.pos); Aud.flakLaunch(Math.max(0.3, a.vol), a.pan); flash(t.pos.clone().add(_v.set(0, 2, 0)), ORANGE, 14, 0.12); } } else u.eye.scale.x = 1;
  } }
function hitTurret(t, at, b) { t.hp -= b.dmg; sparks(at, ORANGE, 12, 22); game.hitMarker = 0.12; game.stats.hits++; { const a = audioPos(at); Aud.hit(false, Math.max(0.5, a.vol), a.pan); juice('hit', { at, color: ORANGE, dmg: b.dmg, fromPlayer: b.owner === player, vol: Math.max(0.5, a.vol), pan: a.pan }); }
  if (t.hp <= 0 && t.alive) { t.alive = false; const p = t.pos; flash(p, ORANGE, 70, 0.55); flash(p, FEEL_W, 24, 0.18); ring(p, ORANGE); for (let i = 0, n = burstN(120); i < n; i++) spawnP(p, _v.randomDirection().multiplyScalar(8 + Math.random() * 30).setY(Math.random() * 30), Math.random() < .75 ? ORANGE : FEEL_W, 0.4 + Math.random() * 1.2, 1.2 + Math.random() * 1.4, 14);
    const u = t.mesh.userData; u.yawG.visible = false; u.ringM.visible = false; u.lm.color.set(0x401808); const a = audioPos(p); Aud.explode(Math.max(0.4, a.vol), a.pan, false);
    game.turretKills = (game.turretKills || 0) + 1; addScore(50); showMsg('AA GUN DESTROYED', '+50', 1.3); noteKill('turret'); { const a = audioPos(p); juice('kill', { at: p, color: ORANGE, fromPlayer: true, vol: Math.max(0.4, a.vol), pan: a.pan }); } } }

// ======================= v5: obstacles, light tunnel, bonus rings, searchlights =======================
const obstacles = [], bonusRings = [], beams = []; let tunnel = null;
const HAZU = { uT: { value: 0 } };
const _o1 = new THREE.Vector3(), _o2 = new THREE.Vector3();
function lightWallMat(col, a = 1) { return new THREE.ShaderMaterial({ uniforms: { uT: HAZU.uT, uC: { value: new THREE.Color(col) }, uA: { value: a } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false, fog: false,
  vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: 'varying vec2 vU; uniform float uT,uA; uniform vec3 uC; void main(){ vec2 e=min(vU,1.-vU); float edge=exp(-min(e.x,e.y)*60.); float scan=0.5+0.5*sin(vU.y*70.-uT*5.); float grid=max(step(0.94,fract(vU.x*20.)),step(0.9,fract(vU.y*10.))); float a=(0.05+0.04*scan+0.10*grid)*uA+edge*0.6; gl_FragColor=vec4(uC*a,1.); }' }); }
function boxEdges(hx, hy, hz) { const c = [], P = (x, y, z) => [x * hx, y * hy, z * hz]; for (const [a, b] of [[[-1, -1, -1], [1, -1, -1]], [[1, -1, -1], [1, 1, -1]], [[1, 1, -1], [-1, 1, -1]], [[-1, 1, -1], [-1, -1, -1]], [[-1, -1, 1], [1, -1, 1]], [[1, -1, 1], [1, 1, 1]], [[1, 1, 1], [-1, 1, 1]], [[-1, 1, 1], [-1, -1, 1]], [[-1, -1, -1], [-1, -1, 1]], [[1, -1, -1], [1, -1, 1]], [[1, 1, -1], [1, 1, 1]], [[-1, 1, -1], [-1, 1, 1]]]) c.push(...P(...a), ...P(...b)); return c; }
// kind: 'solid' (dark pylon with cyan edges) or 'wall' (orange light-wall hazard). move(o,t) may update o.c / o.yaw.
function addObstacle(kind, c, hx, hy, hz, yaw = 0, move = null, col) { const g = new THREE.Group();
  if (kind === 'solid') { g.add(new THREE.Mesh(new THREE.BoxGeometry(hx * 2, hy * 2, hz * 2), hullMat)); g.add(fatLines(boxEdges(hx, hy, hz), col || 0x5ff4ff, 2.2, 2.4)); }
  else { const pl = new THREE.Mesh(new THREE.PlaneGeometry(hx * 2, hy * 2), lightWallMat(col || 0xff5a1a)); g.add(pl); g.add(fatLines(boxEdges(hx, hy, Math.max(hz, 0.3)), col || 0xff6a14, 2.6, 2.8)); }
  g.position.copy(c); g.rotation.y = yaw; levelGroup.add(g); const o = { kind, c: c.clone(), h: new THREE.Vector3(hx, hy, hz), yaw, move, mesh: g, dmg: kind === 'wall' ? 18 : 26 }; obstacles.push(o); return o; }
function obstHit(o, p, r) { const l = _o1.copy(p).sub(o.c).applyAxisAngle(_up, -o.yaw); const ax = Math.abs(l.x), ay = Math.abs(l.y), az = Math.abs(l.z);
  const dx = Math.max(ax - o.h.x, 0), dy = Math.max(ay - o.h.y, 0), dz = Math.max(az - o.h.z, 0); const d = Math.hypot(dx, dy, dz); if (d >= r) return null; let n, pen;
  if (d > 1e-3) { n = new THREE.Vector3(Math.sign(l.x) * dx, Math.sign(l.y) * dy, Math.sign(l.z) * dz).divideScalar(d); pen = r - d; }
  else { const px = o.h.x - ax, py = o.h.y - ay, pz = o.h.z - az; if (pz <= px && pz <= py) { n = new THREE.Vector3(0, 0, Math.sign(l.z) || 1); pen = pz + r; } else if (py <= px) { n = new THREE.Vector3(0, Math.sign(l.y) || 1, 0); pen = py + r; } else { n = new THREE.Vector3(Math.sign(l.x) || 1, 0, 0); pen = px + r; } }
  return { n: n.applyAxisAngle(_up, o.yaw), pen }; }
function addRing(pos, yaw, r = 15) { const g = new THREE.Group(); const t = new THREE.Mesh(new THREE.TorusGeometry(r, 0.7, 8, 40), glowMat(0xffd060, 1.5)); g.add(t);
  const t2 = new THREE.Mesh(new THREE.TorusGeometry(r * 0.82, 0.18, 6, 40), glowMat(0xfff0b0, 1.0)); g.add(t2);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(r * 0.8, 32), lightWallMat(0xffc040, 0.2)); g.add(disc);
  g.position.copy(pos); g.rotation.y = yaw; levelGroup.add(g); const R = { pos: pos.clone(), n: new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), r, mesh: g, inner: t2, passed: false, side: null }; bonusRings.push(R); return R; }
function makeBeam(group, base, tilt, phase, col = 0xbff6ff) { // volumetric-looking sweeping searchlight (soft-edged additive cone)
  const geo = new THREE.CylinderGeometry(70, 3, 2600, 24, 1, true); geo.translate(0, 1300, 0);
  const m = new THREE.ShaderMaterial({ uniforms: { uC: { value: new THREE.Color(col) } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false, fog: false,
    vertexShader: 'varying float vY; varying vec3 vN,vV; void main(){ vY=position.y/2600.; vec4 w=modelMatrix*vec4(position,1.); vN=normalize(mat3(modelMatrix)*normal); vV=normalize(cameraPosition-w.xyz); gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: 'varying float vY; varying vec3 vN,vV; uniform vec3 uC; void main(){ float soft=pow(abs(dot(normalize(vN),normalize(vV))),2.2); float a=pow(1.-vY,1.6)*soft*0.06*(0.3+0.7*smoothstep(0.0,0.03,vY)); gl_FragColor=vec4(uC*a,1.); }' });
  const piv = new THREE.Group(); piv.position.copy(base); const mesh = new THREE.Mesh(geo, m); mesh.rotation.z = tilt; mesh.frustumCulled = false; piv.add(mesh);
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(4, 6, 4, 10), glowMat(col, 3)); piv.add(lamp); group.add(piv); beams.push({ piv, phase, sp: 0.08 + Math.random() * 0.07 }); }
const inTunnel = p => tunnel && p.z < tunnel.z0 && p.z > tunnel.z1 && Math.abs(p.x - canyonX(p.z)) < canyonW(p.z) + 26;
function buildTunnel(z0, z1) { const T = { z0, z1, roof: 84 }; tunnel = T; const N = Math.ceil((z0 - z1) / 20); const pos = [], idx = [];
  for (let i = 0; i <= N; i++) { const z = z0 - i * (z0 - z1) / N, cx = canyonX(z), w = canyonW(z) + 26; pos.push(cx - w, T.roof, z, cx + w, T.roof, z); if (i < N) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); rg.setIndex(idx); rg.computeVertexNormals();
  levelGroup.add(new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ color: 0x04070b, metalness: 0.9, roughness: 0.28, side: THREE.DoubleSide })));
  const strips = [], fr = [], fr2 = [];
  for (let i = 0; i < N; i++) { const za = z0 - i * (z0 - z1) / N, zb = z0 - (i + 1) * (z0 - z1) / N; for (const k of [-0.55, 0, 0.55]) strips.push(canyonX(za) + k * canyonW(za), T.roof - 0.4, za, canyonX(zb) + k * canyonW(zb), T.roof - 0.4, zb); }
  for (let z = z0, i = 0; z > z1; z -= 40, i++) { const cx = canyonX(z), w = canyonW(z) + 3, y0 = H(cx - w, z) - 2, y1 = H(cx + w, z) - 2; const A = i % 3 === 0 ? fr2 : fr;
    A.push(cx - w, y0, z, cx - w, T.roof - 0.5, z, cx - w, T.roof - 0.5, z, cx + w, T.roof - 0.5, z, cx + w, T.roof - 0.5, z, cx + w, y1, z); }
  levelGroup.add(fatLines(strips, 0x9ff8ff, 0.9, 1.6)); levelGroup.add(fatLines(fr, 0x5ff4ff, 0.9, 2.0)); levelGroup.add(fatLines(fr2, 0xff8a2a, 1.0, 2.2));
  for (const z of [z0, z1]) { const cx = canyonX(z), w = canyonW(z) + 3; const gate = new THREE.Mesh(new THREE.PlaneGeometry(w * 2, T.roof), lightWallMat(0x5ff4ff, 0.06)); gate.position.set(cx, T.roof / 2, z); levelGroup.add(gate);
    const ar = []; for (const d of [0, 2.5, 5]) ar.push(cx - w - d, 0, z, cx - w - d, T.roof + d, z, cx - w - d, T.roof + d, z, cx + w + d, T.roof + d, z, cx + w + d, T.roof + d, z, cx + w + d, 0, z); levelGroup.add(fatLines(ar, 0xbffcff, 1.6, 3.0)); }
  const L = z0 - z1; const yawAt = z => Math.atan2(-(canyonX(z - 1) - canyonX(z)), 1);
  const bar = (z, ph, lo, hi) => { const w = canyonW(z) + 22; return addObstacle('wall', new THREE.Vector3(canyonX(z), 40, z), w, 3.2, 1.2, yawAt(z), (o, t) => { o.c.y = lo + (hi - lo) * (0.5 + 0.5 * Math.sin(t * 1.25 + ph)); }); };
  const half = (z, ph) => { const w = canyonW(z); const cx = canyonX(z), yw = yawAt(z); return addObstacle('wall', new THREE.Vector3(cx, T.roof / 2, z), w * 0.55, T.roof / 2, 1.2, yw, (o, t) => { const off = w * 0.5 * Math.sin(t * 0.9 + ph); o.c.set(cx + Math.cos(yw) * off, T.roof / 2, z - Math.sin(yw) * off); }); };
  bar(z0 - L * 0.18, 0, 14, T.roof - 14); half(z0 - L * 0.36, 0); bar(z0 - L * 0.54, 0, 12, 40); bar(z0 - L * 0.54 - 6, Math.PI, 46, T.roof - 12); half(z0 - L * 0.72, Math.PI); bar(z0 - L * 0.88, 1.3, 14, T.roof - 14);
  for (let i = 0; i < 7; i++) { const z = z0 - L * (0.09 + i * 0.13); addRing(new THREE.Vector3(canyonX(z) + Math.sin(i * 1.7) * canyonW(z) * 0.35, i % 2 ? 58 : 32, z), yawAt(z), 12); }
}
function placeObstacles(idx) { obstacles.length = 0; bonusRings.length = 0; beams.length = 0; tunnel = null; const nb = Math.min(5, Math.max(2, QS.shafts - 1));
  if (idx === 1) { buildTunnel(-2600, -4100); for (let i = 0; i < nb; i++) { const z = -1500 - i * 1500, sd = i % 2 ? 1 : -1; makeBeam(levelGroup, new THREE.Vector3(canyonX(z) + sd * (canyonW(z) + 90), H(canyonX(z) + sd * (canyonW(z) + 90), z), z), 0.32 * sd, i); } return; }
  if (idx === 3) { if (CITYRUN) for (const c of CITYRUN.crossings) if (c.y0 > 45 && c.z < CITY_Z.plains) addRing(new THREE.Vector3(0, c.y0 - 20, c.z), 0, 13); return; }
  const C = idx === 0 ? new THREE.Vector3(0, 0, -1700) : new THREE.Vector3(0, 0, 0); const R = idx === 0 ? 760 : 950, nR = idx === 0 ? 6 : 12;
  for (let i = 0; i < nR; i++) { const a = i / nR * Math.PI * 2 + 0.4; const p = new THREE.Vector3(C.x + Math.cos(a) * R, 0, C.z + Math.sin(a) * R); p.y = H(p.x, p.z) + 170 + 90 * Math.sin(i * 1.3) + (idx === 2 ? 60 : 0); addRing(p, -a, 16); }
  const arches = idx === 0 ? [[-480, -2600, 0.3], [520, -900, -0.4]] : [[700, -500, 0.6], [-800, 300, -0.9], [200, 1050, 0.1], [-300, -1100, 1.2]];
  for (const [x, z, yw] of arches) { const span = 75, hgt = 150, gy = H(x, z); const dx = Math.cos(yw) * span, dz = -Math.sin(yw) * span;
    addObstacle('solid', new THREE.Vector3(x - dx, gy + hgt / 2, z - dz), 5, hgt / 2, 5, yw); addObstacle('solid', new THREE.Vector3(x + dx, gy + hgt / 2, z + dz), 5, hgt / 2, 5, yw); addObstacle('solid', new THREE.Vector3(x, gy + hgt + 5, z), span + 5, 5, 5, yw); }
  if (idx === 2) for (let i = 0; i < 6; i++) { const a = i * 1.05 + 0.2, r = 500 + (i % 3) * 330; const c = new THREE.Vector3(Math.cos(a) * r, 220 + (i % 2) * 160, Math.sin(a) * r); addObstacle('wall', c, 45, 26, 1, a, (o, t) => { o.yaw = a + t * 0.25; o.c.y = c.y + Math.sin(t * 0.6 + i) * 30; }); }
  for (let i = 0; i < nb; i++) { const a = i / nb * Math.PI * 2 + 0.3, r = idx === 0 ? 1500 : 2350; const x = C.x + Math.cos(a) * r, z = C.z + Math.sin(a) * r; makeBeam(levelGroup, new THREE.Vector3(x, H(x, z), z), 0.38, i * 1.7); } }
let scrapeCd = 0; const _sc = new THREE.Vector3(), _sr = new THREE.Vector3();
function scrapeCheck(dt) { const p = player; if (!p || !p.alive || p.grounded || bikeOn(p)) return; scrapeCd -= dt; if (scrapeCd > 0) return;
  const rt = _sr.set(1, 0, 0).applyQuaternion(p.q); let best = null, bd = 1e9;
  for (const [sx, sy] of [[6.5, 0], [-6.5, 0], [0, -1.5]]) { _sc.copy(p.pos).addScaledVector(rt, sx); _sc.y += sy; const g = H(_sc.x, _sc.z); const agl = _sc.y - g; if (agl < 3.2 && agl < bd) { bd = agl; best = _sc.clone(); best.y = Math.max(g, best.y - Math.max(agl, 0)); } }
  if (!best) for (const o of obstacles) { const h = obstHit(o, p.pos, 9); if (h && h.pen < 4.5) { best = p.pos.clone().addScaledVector(h.n, -(9 - h.pen)); break; } }
  if (!best && typeof cityScrape === 'function') best = cityScrape(p.pos);
  if (!best) return; scrapeCd = 0.035; const fw = p.fwd(_v2);
  for (let i = 0; i < 4; i++) spawnP(best, _v.randomDirection().multiplyScalar(10).addScaledVector(fw, -p.spd * (0.15 + Math.random() * 0.25)).add(_sc.set(0, 6 + Math.random() * 8, 0)), Math.random() < 0.6 ? ORANGE : new THREE.Color(1, 0.95, 0.8), 0.18 + Math.random() * 0.22, 0.35 + Math.random() * 0.4, 30, 8);
  if (Math.random() < 0.3) flash(best, new THREE.Color(1, 0.7, 0.35), 6, 0.06); trauma = Math.max(trauma, 0.16); if (Math.random() < 0.12) Aud.hit(true, 0.25, 0);
}
// ---------- v8 CITY RUN glue ----------
function cityCollide(p) {
  const h = CITYRUN.hit(p.pos, p.isPlayer ? 4.2 : Math.min(7, (p.radius || 6) * 0.8)); if (!h) return false;
  p.pos.addScaledVector(h.n, h.pen + 0.4); const f = p.fwd(_o1); const fd = f.dot(h.n);
  if (fd < 0) { const fn = f.clone().addScaledVector(h.n, -1.5 * fd).normalize(); if (fn.lengthSq() > 0.5) p.q.premultiply(_q.setFromUnitVectors(f, fn)).normalize(); }
  if (!p.isPlayer) { p.spd *= 0.97; return false; }
  p.obstCd = p.obstCd || 0; if (p.obstCd > 0) return false; p.obstCd = 0.8; const hard = -fd > 0.5; const dmg = hard ? 18 : 9;
  SHIELD.hit(p.pos.clone().addScaledVector(h.n, -6)); sparks(p.pos.clone().addScaledVector(h.n, -4), ORANGE, 26, 30); addTrauma(hard ? 0.6 : 0.35); vignette(0.6); Aud.hit(true, 1, 0); p.spd *= hard ? 0.7 : 0.88;
  showMsg('IMPACT', `-${dmg} INTEGRITY`, 0.8, true); if (!GOD) { p.hp -= dmg; if (p.hp <= 0) { p.kill(null, true); return true; } } return false; }
function cityScrape(pos) { if (!CITYRUN) return null; const h = CITYRUN.hit(pos, 9.5); return h && h.pen < 5.3 ? pos.clone().addScaledVector(h.n, -(9.5 - h.pen)) : null; }
// player breadcrumbs: hunters fly your exact path through the streets, then overtake
const CRUMB = []; function crumbAt(t) { if (CRUMB.length < 2 || t < CRUMB[0].t) return null; let i = CRUMB.length - 1; while (i > 0 && CRUMB[i - 1].t > t) i--; const a = CRUMB[Math.max(0, i - 1)], b = CRUMB[i]; const k = clamp((t - a.t) / Math.max(1e-4, b.t - a.t), 0, 1); return { pos: a.pos.clone().lerp(b.pos, k), q: a.q.clone().slerp(b.q, k) }; }
function chaseFix(p, dt) { const C = p.chase; C.t += dt; if (C.lag > 0.75 && C.t > C.hold) C.lag = Math.max(0.75, C.lag - dt * 0.12);
  const c = crumbAt(game.time - C.lag); if (!c || !player.alive) { p.chase = null; p.cityRunner = true; return; }
  const np = c.pos.add(C.off.clone().applyQuaternion(c.q)); p.vel.copy(np).sub(p.pos).divideScalar(Math.max(dt, 1e-3)); p.spd = clamp(p.vel.length(), 40, 220); p.pos.copy(np); p.q.copy(c.q);
  if (C.t > C.hold + 5 || C.lag <= 0.75) { p.chase = null; p.cityRunner = true; p.ai.overtake = 4; showMsg('HUNTER OVERTAKING', 'GET IT IN YOUR SIGHTS', 1.2, true); } }
function cityRunnerAI(p, dt) { const A = p.ai; A.t += dt; const P = player; if (!P) return; A.ph = A.ph ?? Math.random() * 6;
  if (P.alive && p.pos.z - P.pos.z > 1100 && P.pos.z > CITY_Z.downtown - 200) { p.pos.set((Math.random() - 0.5) * 80, CITYRUN ? CITYRUN.safeY(P.pos.z + 650, 70) : 70, P.pos.z + 650); p.q.setFromAxisAngle(_up, 0); p.spd = P.spd + 60; A.overtake = 4; }  // regroup: re-enter the avenue behind the player and overtake
  const z = Math.min(P.pos.z, p.pos.z) - 160 - (A.overtake > 0 ? 0 : 60); const dz = p.pos.z > CITY_Z.highway ? 50 : 70; const x = Math.sin(game.time * 0.6 + A.ph) * dz + (CITYRUN && Math.abs(p.pos.z - CITY_TOWER.z) < 1200 ? 0 : 0);
  const y = CITYRUN ? CITYRUN.safeY(p.pos.z - 80, 62 + 30 * Math.sin(game.time * 0.8 + A.ph)) : 80; steerTo(p, new THREE.Vector3(x, y, z), 1.3); p.in.boost = false;
  const ahead = P.pos.z - p.pos.z; const want = P.spd + clamp((230 - ahead) * 0.25, -45, 75); p.spd = lerp(p.spd, clamp(want, 50, 230), 1 - Math.exp(-1.5 * dt)); A.overtake = (A.overtake || 0) - dt;
  // rear gunner: occasional bursts back at the player when lined up
  const d = _v.copy(P.pos).sub(p.pos); const dist = d.length(); d.divideScalar(dist || 1); const back = -p.fwd(_v2).dot(d); p.in.fire = false;
  if (dist < 380 && back > 0.97 && Math.sin(game.time * 1.7 + A.ph) > 0.4) { p.in.fire = true; p.aimDir = d.clone(); } }
function chaserAI(p) { const P = player; p.in.fire = false; p.aimDir = null; if (!P || !P.alive) return; const d = _v.copy(P.pos).addScaledVector(P.vel, 0.25).sub(p.pos); const dist = d.length(); d.divideScalar(dist || 1);
  if (dist < 520 && p.fwd(_v2).dot(d) > 0.985 && p.chase.t > 1.2) { p.in.fire = true; p.aimDir = d.clone(); } }
function cityDecor(g) { CITYCY = []; const n = QS.name === 'LOW' ? 2 : 4;
  for (let i = 0; i < n; i++) { const team = i % 2; const m = cycleMesh(team); g.add(m); const hw = CITYRUN.HW[i % 2]; const col = team ? 0xff6a14 : 0x5ff4ff;
    const tr = new THREE.Mesh(new THREE.BoxGeometry(0.35, 2.8, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(2.2), transparent: true, opacity: 0.75, toneMapped: false, depthWrite: false })); g.add(tr);
    CITYCY.push({ m, tr, x: hw[0] + (i < 2 ? -7 : 7), y: hw[1] + 4, z: CITY_Z.plains - i * 700, sp: (60 + i * 9) * (i < 2 ? -1 : 1), len: 46 }); } }
function cityDecorStep(dt) { for (const c of CITYCY) { c.z += c.sp * dt; const z0 = CITY_Z.plains + 200, z1 = CITY_Z.highway - 200; if (c.z < z1) c.z = z0; if (c.z > z0) c.z = z1; const dir = Math.sign(c.sp);
    c.m.position.set(c.x, c.y + 0.4, c.z); c.m.rotation.y = dir < 0 ? 0 : Math.PI; c.tr.position.set(c.x, c.y + 1.4, c.z - dir * c.len / 2 - dir * 2); c.tr.scale.z = c.len; } }
function updateObstacles(dt) { const t = game.time; HAZU.uT.value = t;
  for (const b of beams) { b.piv.rotation.y = b.phase + t * b.sp; }
  for (const o of obstacles) if (o.move) { o.move(o, t); o.mesh.position.copy(o.c); o.mesh.rotation.y = o.yaw; }
  for (const R of bonusRings) { R.mesh.rotation.z += dt * (R.passed ? 0.2 : 0.8); if (R.passed) continue; const p = player; if (!p || !p.alive) continue;
    const s = _o2.copy(p.pos).sub(R.pos).dot(R.n); const mg = RUNFX.magnet, near = p.pos.distanceToSquared(R.pos) < (R.r * mg + 30) ** 2; if (R.side !== null && near && Math.sign(s) !== Math.sign(R.side) && _o2.copy(p.pos).sub(R.pos).addScaledVector(R.n, -s).length() < R.r * mg) {
      R.passed = true; R.mesh.children.forEach(c => { if (c.material && c.material.color) c.material.color.multiplyScalar(0.25); if (c.material && c.material.uniforms) c.material.uniforms.uA.value = 0.05; });
      addScore(50); game.rings = (game.rings || 0) + 1; PROG.runApi.ring(); p.boost = Math.min(1, p.boost + 0.35); p.hp = Math.min(p.maxHp, p.hp + 4); Aud.gate(); sparks(R.pos, new THREE.Color(1, 0.8, 0.3), 30, 30); showMsg('BONUS RING', `+50 · BOOST ⚡ · ${bonusRings.filter(r => r.passed).length}/${bonusRings.length}`, 1.1); }
    R.side = near ? s : null; }
  const p = player; if (!p || !p.alive || p.grounded || bikeOn(p)) return; p.obstCd = Math.max(0, (p.obstCd || 0) - dt);
  let hit = null; for (const o of obstacles) { const h = obstHit(o, p.pos, 4.5); if (h) { hit = { ...h, o }; break; } }
  if (!hit && tunnel && inTunnel(p.pos) && p.pos.y > tunnel.roof - 5 && p.pos.y < tunnel.roof + 7) hit = { n: new THREE.Vector3(0, p.pos.y < tunnel.roof ? -1 : 1, 0), pen: 1.5, o: { dmg: 20 } };
  if (hit) { p.pos.addScaledVector(hit.n, hit.pen + 0.3); const f = p.fwd(_o1); if (f.dot(hit.n) < 0) { const fn = f.clone().addScaledVector(hit.n, -1.6 * f.dot(hit.n)).normalize(); p.q.premultiply(_q.setFromUnitVectors(f, fn)); }
    if (p.obstCd <= 0) { p.obstCd = 0.8; if (!GOD) { p.hp -= hit.o.dmg; if (p.hp <= 0) { p.kill(null, true); return; } } p.spd *= 0.75; addTrauma(0.55); vignette(0.7); Aud.hit(true, 1, 0); SHIELD.hit(p.pos.clone().addScaledVector(hit.n, -6)); sparks(p.pos, ORANGE, 24, 30); showMsg('IMPACT', `-${hit.o.dmg} INTEGRITY`, 0.8, true); } }
  if (tunnel) { const it = inTunnel(p.pos) && p.pos.y < tunnel.roof; if (it && !game.inTun) showMsg('LIGHT TUNNEL', 'DODGE THE BARRIERS · RINGS = BONUS', 1.8); game.inTun = it; } }

// ======================= v6: refined craft (original designs) =======================
// Shared geometry cache (never disposed per-ship), procedural environment map for glossy hulls,
// faceted lofted fuselages (beveled panels), glass canopies, twin nozzles with heat shimmer, animated control surfaces.
const SHARED_GEOS = new Set(), GEOC = {};
const sgeo = (k, fn) => { let g = GEOC[k]; if (!g) { g = GEOC[k] = fn(); SHARED_GEOS.add(g); } return g; };
// sections: [z, halfW, halfH, yCenter, bevel 0..1] -> faceted octagonal loft, flat-shaded
function loftGeo(secs) { const pos = [], idx = []; const prof = (w, h, b) => { const bw = w * (1 - b * 0.5), bh = h * (1 - b * 0.5); return [[bw, h], [w, bh], [w, -bh], [bw, -h], [-bw, -h], [-w, -bh], [-w, bh], [-bw, h]]; };
  secs.forEach(([z, w, h, y, b]) => { for (const [px, py] of prof(w, h, b ?? 0.6)) pos.push(px, y + py, z); });
  const S = secs.length; for (let s = 0; s < S - 1; s++) for (let i = 0; i < 8; i++) { const a = s * 8 + i, b2 = s * 8 + (i + 1) % 8, c = a + 8, d = b2 + 8; idx.push(a, c, b2, b2, c, d); }
  const c0 = pos.length / 3; pos.push(0, secs[0][3], secs[0][0]); const c1 = c0 + 1; pos.push(0, secs[S - 1][3], secs[S - 1][0]);
  for (let i = 0; i < 8; i++) { idx.push(c0, i, (i + 1) % 8); idx.push(c1, (S - 1) * 8 + (i + 1) % 8, (S - 1) * 8 + i); }
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g = g.toNonIndexed(); g.computeVertexNormals(); return g; }
function loftSoft(secs, n = 16) { // elliptical cross-section (smooth light-cycle body, not a chamfered box)
  const pos = [], idx = [];
  const prof = (w, h) => { const pts = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; pts.push([Math.cos(a) * w, Math.sin(a) * h]); } return pts; };
  secs.forEach(([z, w, h, y]) => { for (const [px, py] of prof(w, h)) pos.push(px, y + py, z); });
  const S = secs.length;
  for (let s = 0; s < S - 1; s++) for (let i = 0; i < n; i++) { const a = s * n + i, b2 = s * n + (i + 1) % n, c = a + n, d = b2 + n; idx.push(a, c, b2, b2, c, d); }
  const c0 = pos.length / 3; pos.push(0, secs[0][3], secs[0][0]); const c1 = c0 + 1; pos.push(0, secs[S - 1][3], secs[S - 1][0]);
  for (let i = 0; i < n; i++) { idx.push(c0, i, (i + 1) % n); idx.push(c1, (S - 1) * n + (i + 1) % n, (S - 1) * n + i); }
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g = g.toNonIndexed(); g.computeVertexNormals(); return g; }
function plateGeo(pts, depth, bevel) { const s = new THREE.Shape(); pts.forEach(([x, z], i) => i ? s.lineTo(x, -z) : s.moveTo(x, -z)); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel * 0.9, bevelSegments: 1, curveSegments: 2 }); g.rotateX(-Math.PI / 2); g.translate(0, -depth / 2, 0); return g; }
// procedural studio env (dark sky, teal horizon, cyan + orange strip lights) -> PMREM, used only by ship materials
let shipEnv = null;
function makeShipEnv() { try { const es = new THREE.Scene();
    const sky = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, vertexShader: 'varying vec3 vD; void main(){ vD=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'varying vec3 vD; void main(){ float y=vD.y; vec3 c=mix(vec3(0.004,0.012,0.02),vec3(0.02,0.07,0.09),smoothstep(0.5,0.0,abs(y))); c+=vec3(0.25,0.75,0.85)*exp(-abs(y)*40.)*0.5; c+=vec3(0.5,0.9,1.0)*(smoothstep(0.012,0.0,abs(y-0.16))*1.4+smoothstep(0.02,0.0,abs(y-0.38))*0.9+smoothstep(0.03,0.0,abs(y-0.62))*0.6)*(0.6+0.4*sin(atan(vD.z,vD.x)*3.)); c+=vec3(0.01,0.03,0.04)*max(-y,0.)*0.5; float a=atan(vD.z,vD.x); c+=vec3(1.0,0.45,0.12)*smoothstep(0.985,1.0,cos(a-1.2))*smoothstep(0.05,0.25,y)*smoothstep(0.6,0.3,y)*2.0; c+=vec3(0.6,0.95,1.0)*smoothstep(0.995,1.0,cos(a+2.0))*smoothstep(0.2,0.5,y)*3.0; c+=vec3(0.7,1.,1.)*smoothstep(0.97,1.0,y)*0.6; gl_FragColor=vec4(c,1.); }' }));
    es.add(sky); const pm = new THREE.PMREMGenerator(renderer); const rt = pm.fromScene(es, 0.0, 0.1, 100); pm.dispose(); sky.geometry.dispose(); sky.material.dispose();
    if (shipEnv) shipEnv.dispose(); shipEnv = rt.texture; } catch (e) { console.warn('ship env failed', e); shipEnv = null; }
  for (const m of [bodyMat, hullMat2, panelMat2, glassMat, glassMatO, bkBody, bkPanel, bkTyre, bkSuit, bkGloss, bkGlass]) { m.envMap = shipEnv; m.needsUpdate = true; } }
const hullMat2 = new THREE.MeshStandardMaterial({ color: 0x05070b, metalness: 0.9, roughness: 0.2, envMapIntensity: 1.25, flatShading: true }); SHARED_MATS.add(hullMat2);
const panelMat2 = new THREE.MeshStandardMaterial({ color: 0x0b0f16, metalness: 0.8, roughness: 0.34, envMapIntensity: 1.0, flatShading: true }); SHARED_MATS.add(panelMat2);
const glassMat = new THREE.MeshStandardMaterial({ color: 0x062830, metalness: 1.0, roughness: 0.05, emissive: 0x05303a, envMapIntensity: 1.8, flatShading: true }); SHARED_MATS.add(glassMat);
const bkBody = new THREE.MeshStandardMaterial({ color: 0x0c121a, metalness: 0.82, roughness: 0.28, envMapIntensity: 1.25, emissive: 0x010509, flatShading: false }); SHARED_MATS.add(bkBody);
const bkPanel = new THREE.MeshStandardMaterial({ color: 0x18222e, metalness: 0.78, roughness: 0.3, envMapIntensity: 1.15, emissive: 0x02090e, flatShading: false }); SHARED_MATS.add(bkPanel);
const bkTyre = new THREE.MeshStandardMaterial({ color: 0x07090c, metalness: 0.35, roughness: 0.55, envMapIntensity: 0.7, flatShading: false }); SHARED_MATS.add(bkTyre);
const bkSuit = new THREE.MeshStandardMaterial({ color: 0x0b1017, metalness: 0.5, roughness: 0.42, envMapIntensity: 0.95, emissive: 0x010407, flatShading: false }); SHARED_MATS.add(bkSuit);
const bkGloss = new THREE.MeshStandardMaterial({ color: 0x070c13, metalness: 0.9, roughness: 0.14, envMapIntensity: 1.5, emissive: 0x01040a, flatShading: false }); SHARED_MATS.add(bkGloss);
const bkGlass = new THREE.MeshStandardMaterial({ color: 0x062830, metalness: 1.0, roughness: 0.05, emissive: 0x05303a, envMapIntensity: 1.8, flatShading: false, transparent: true, opacity: 0.92 }); SHARED_MATS.add(bkGlass);
const glassMatO = new THREE.MeshStandardMaterial({ color: 0x2a1004, metalness: 1.0, roughness: 0.05, emissive: 0x1a0700, envMapIntensity: 1.8, flatShading: true }); SHARED_MATS.add(glassMatO);
bodyMat.envMapIntensity = 1.3; bodyMat.flatShading = true;
// heat shimmer: wide faint additive cone with animated noise bands
const shimMats = [];
function shimmer(color, r, len) { const m = new THREE.ShaderMaterial({ uniforms: { uT: HAZU.uT, uC: { value: new THREE.Color(color) }, uK: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false, fog: false,
    vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec2 vU; uniform float uT,uK; uniform vec3 uC; void main(){ float n=0.5+0.5*sin(vU.y*40.-uT*38.+sin(vU.x*25.+uT*9.)*2.); float a=pow(vU.y,1.6)*(0.25+0.75*n)*0.22*uK; gl_FragColor=vec4(uC*a,1.); }' });
  const f = new THREE.Mesh(sgeo('shimCone', () => new THREE.ConeGeometry(1, 1, 14, 1, true)), m); f.scale.set(r, len, r); f.rotation.x = Math.PI / 2; return f; }
function nozzle(g, x, y, z, r, col, L, u) { const n = new THREE.Mesh(sgeo('noz', () => { const c = new THREE.CylinderGeometry(1, 1.18, 1, 12, 1, true); c.rotateX(Math.PI / 2); return c; }), panelMat2); n.scale.set(r, r, r * 2.2); n.position.set(x, y, z); g.add(n);
  const disc = new THREE.Mesh(sgeo('disc', () => new THREE.CircleGeometry(1, 16)), glowMat(col, 2.2)); disc.scale.setScalar(r * 0.95); disc.position.set(x, y, z + r * 0.6); disc.rotation.y = Math.PI; g.add(disc);
  const fl = engineFlame(col, r * 0.95, r * 7.5); fl.position.set(x, y, z + r * 1.1 + r * 3.75); g.add(fl);
  const sh = shimmer(col, r * 1.7, r * 11); sh.position.set(x, y, z + r * 1.1 + r * 5.5); g.add(sh); u.shim.push(sh);
  L.push(...ringPts(x, y, z + r * 1.1, r * 1.12, 10)); return fl; }
function ringPts(x, y, z, r, n) { const a = []; for (let i = 0; i < n; i++) { const t0 = i / n * Math.PI * 2, t1 = (i + 1) / n * Math.PI * 2; a.push(x + Math.cos(t0) * r, y + Math.sin(t0) * r, z, x + Math.cos(t1) * r, y + Math.sin(t1) * r, z); } return a; }
const blinkMat = (c) => glowMat(c, 3);
function navLight(g, x, y, z, c, u, ph) { const m = new THREE.Mesh(sgeo('nav', () => new THREE.SphereGeometry(0.13, 8, 6)), blinkMat(c)); m.position.set(x, y, z); g.add(m); u.blink.push({ o: m, ph }); }

// ---- player craft v18: arrowhead blade (sci-fi, not an airplane) ----
const JET_SPINE = [[-7.3, 0.05, 0.05, 0.16, 0.2], [-5.6, 0.26, 0.15, 0.22, 0.35], [-3.4, 0.52, 0.28, 0.30, 0.4], [-1.0, 0.70, 0.40, 0.34, 0.45], [1.2, 0.78, 0.42, 0.32, 0.4], [3.2, 0.58, 0.32, 0.26, 0.4], [4.9, 0.26, 0.18, 0.20, 0.35]];
const JET_CAN = [[-3.15, 0.04, 0.03, 0.62, 0.45], [-2.35, 0.28, 0.16, 0.72, 0.65], [-1.1, 0.34, 0.22, 0.80, 0.7], [0.15, 0.26, 0.16, 0.74, 0.65], [1.05, 0.05, 0.04, 0.64, 0.45]];
const JET_BLADE = [[0, -7.45], [0.55, -5.6], [1.35, -3.2], [2.55, -0.4], [3.85, 1.35], [4.35, 2.15], [4.25, 2.65], [2.85, 3.55], [1.55, 4.35], [0.7, 4.85], [0, 5.05]];
function makeJet(color, scale = 1) {
  const g = new THREE.Group(); const u = g.userData; u.spin = []; u.glows = []; u.blink = []; u.shim = []; u.elev = []; u.rails = []; u.missiles = []; const L1 = [], L2 = [], L3 = [];
  // v28: split the blade into L/R halves so the lift intro can unfold each wing on a hinge.
  // The two halves meet on the centerline (hidden by the spine / ridge); silhouette matches the old single plate.
  const bladeL = new THREE.Mesh(sgeo('jet18bladeL', () => plateGeo(JET_BLADE.map(([x, z]) => [-x, z]), 0.16, 0.05)), bodyMat); bladeL.name = 'wingL'; g.add(bladeL);
  const bladeR = new THREE.Mesh(sgeo('jet18bladeR', () => plateGeo(JET_BLADE, 0.16, 0.05)), bodyMat); bladeR.name = 'wingR'; g.add(bladeR);
  const inner = sgeo('jet18inner', () => { const gg = plateGeo(mirrorX([[0, -5.2], [0.7, -3.0], [1.5, -0.2], [2.2, 1.4], [2.05, 2.4], [1.1, 3.6], [0, 4.1]]), 0.10, 0.03); gg.translate(0, 0.07, 0); return gg; });
  const innerM = new THREE.Mesh(inner, panelMat2); innerM.name = 'inner'; g.add(innerM);
  const spineM = new THREE.Mesh(sgeo('jet18spine', () => loftGeo(JET_SPINE)), bodyMat); spineM.name = 'spine'; g.add(spineM);
  const canM = new THREE.Mesh(sgeo('jet18can', () => loftGeo(JET_CAN)), glassMat); canM.name = 'canopy'; g.add(canM);
  // dorsal ridge (spinal blade, not a tail fin)
  const ridgeM = new THREE.Mesh(sgeo('jet18ridge', () => plateGeo([[-0.07, -4.8], [0.07, -4.8], [0.09, 3.6], [-0.09, 3.6]], 0.55, 0.02)), panelMat2); ridgeM.name = 'ridge'; g.add(ridgeM);
  for (const sd of [-1, 1]) {
    // engine pod
    const pod = new THREE.Mesh(sgeo('jet18pod', () => { const c = new THREE.CylinderGeometry(0.34, 0.40, 2.2, 8, 1); c.rotateX(Math.PI / 2); return c; }), panelMat2);
    pod.name = sd > 0 ? 'podR' : 'podL'; pod.position.set(sd * 2.25, 0.16, 3.55); g.add(pod);
    const ring = new THREE.Mesh(sgeo('jet18ring', () => { const t = new THREE.TorusGeometry(0.42, 0.045, 6, 12); t.rotateY(Math.PI / 2); return t; }), glowMat(color, 1.7));
    ring.name = sd > 0 ? 'ringR' : 'ringL'; ring.position.set(sd * 2.25, 0.16, 4.55); g.add(ring);
    const fl = nozzle(g, sd * 2.25, 0.16, 4.55, 0.36, color, L1, u); if (sd > 0) u.flame = fl; else u.flame2 = fl;
    // vector vanes at the pod (sci-fi thrust flaps, not airplane elevons)
    const piv = new THREE.Group(); piv.name = sd > 0 ? 'vaneR' : 'vaneL'; piv.position.set(sd * 2.25, 0.16, 4.15); g.add(piv);
    const vane = new THREE.Mesh(sgeo('jet18vane', () => { const b = new THREE.BoxGeometry(0.08, 0.42, 0.7); b.translate(0, 0, 0.2); return b; }), panelMat2);
    vane.position.x = sd * 0.40; piv.add(vane); u.elev.push({ o: piv, sd });
    // missile rail + stub under the blade shoulder
    const rail = new THREE.Mesh(sgeo('jet18rail', () => new THREE.BoxGeometry(0.16, 0.08, 1.35)), panelMat2);
    rail.name = sd > 0 ? 'railR' : 'railL'; rail.position.set(sd * 2.85, -0.28, 0.7); g.add(rail);
    const railGlow = new THREE.Mesh(sgeo('jet18railG', () => new THREE.BoxGeometry(0.04, 0.03, 1.2)), glowMat(color, 1.3));
    railGlow.position.set(sd * 2.85, -0.23, 0.7); g.add(railGlow);
    const stub = new THREE.Mesh(sgeo('jet18msl', () => { const c = new THREE.CylinderGeometry(0.09, 0.07, 1.15, 6); c.rotateX(Math.PI / 2); return c; }), panelMat2);
    stub.position.set(sd * 2.85, -0.40, 0.7); g.add(stub); u.missiles.push(stub);
    const tip = new THREE.Mesh(sgeo('jet18mslt', () => { const c = new THREE.ConeGeometry(0.09, 0.22, 6); c.rotateX(-Math.PI / 2); return c; }), glowMat(color, 1.1));
    tip.position.set(sd * 2.85, -0.40, 0.02); stub.add(tip); tip.position.set(0, 0, -0.68);
    navLight(g, sd * 4.28, 0.10, 2.2, sd < 0 ? 0xff6050 : 0x70ff9a, u, sd < 0 ? 0 : 0.5);
    // edge traces on the blade
    poly(L1, JET_BLADE.map(([x, z]) => [sd * x, 0.10, z]), false);
    poly(L2, [[sd * 0.7, 0.22, -5.0], [sd * 2.0, 0.18, 0.2], [sd * 2.25, 0.16, 3.2]], false);
    poly(L3, [[sd * 2.25, 0.16, 3.2], [sd * 2.25, 0.16, 4.5]], false);
  }
  poly(L1, [[0, 0.18, -7.45], [0, 0.72, -2.4], [0, 0.70, 1.0], [0, 0.28, 4.9]], false);
  poly(L2, JET_CAN.map(([z, w, h, y]) => [0, y + h + 0.01, z]), false);
  for (const sd of [-1, 1]) poly(L2, JET_CAN.map(([z, w, h, y]) => [sd * w * 0.95, y + h * 0.45, z]), false);
  const seam1 = fatLines(L1, color, 1.45, 2.3); seam1.name = 'seam1'; g.add(seam1);
  const seam2 = fatLines(L2, color, 0.9, 1.4); seam2.name = 'seam2'; g.add(seam2);
  const seam3 = fatLines(L3, color, 0.55, 1.05); seam3.name = 'seam3'; g.add(seam3);
  const strip = new THREE.Mesh(sgeo('jet18strip', () => new THREE.BoxGeometry(0.05, 0.04, 2.6)), glowMat(color, 2.0)); strip.name = 'strip'; strip.position.set(0, 0.04, -5.4); g.add(strip);
  u.tipX = 4.28; u.tipY = 0.10; u.tipZ = 2.15;
  u.hard = [new THREE.Vector3(-2.85, -0.40, 0.15), new THREE.Vector3(2.85, -0.40, 0.15)];
  u.silPts = mirrorX(JET_BLADE);
  u.railHide = [0, 0];
  g.scale.setScalar(scale); return g;
}
function animateShip(p, dt, t) { const u = p.mesh.userData; if (!u.blink) return;
  for (const b of u.blink) { const on = ((t * 1.2 + b.ph) % 1) < 0.12; b.o.visible = on; }
  const I = p.in || {}; const pit = clamp(I.pitch || 0, -1, 1), bk = clamp(I.bank || 0, -1, 1);
  for (const e of u.elev) e.o.rotation.x += ((-pit * 0.45 + e.sd * bk * 0.35) - e.o.rotation.x) * Math.min(1, dt * 10);
  const th = p.throttle ?? 1, bo = p.boosting ? 1.6 : 1; for (const s of u.shim) s.material.uniforms.uK.value = (0.4 + th) * bo;
  if (u.chase) for (const c of u.chase) c.o.scale.setScalar(((t * 2.2 - c.i * 0.07) % 1 + 1) % 1 < 0.18 ? 1.5 : 0.55);
  if (u.flame2 && u.flame) u.flame2.scale.copy(u.flame.scale);
  if (u.missiles && u.railHide) for (let i = 0; i < u.missiles.length; i++) { u.railHide[i] = Math.max(0, (u.railHide[i] || 0) - dt); u.missiles[i].visible = u.railHide[i] <= 0; }
}

makeShipEnv();

// ======================= v6: ground light-cycle duel (cyan vs orange) =======================
// Bikes race on the floor leaving solid light-walls (pooled instanced boxes that fade with age); simple 90° AI that
// cuts opponents off; crashes derez. Player bullets derez orange cycles (+150); low flight into walls hurts.
const CY = { on: false, list: [], segs: [], half: 0, cx: 0, cz: 0, y: 0, wallM: null, edgeM: null, n: 0, score: [0, 0], kills: 0 };
const CY_SPD = 46, CY_H = 4.4, CY_LIFE = 13, CY_T = 1.0, CY_DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const _c2 = new THREE.Color();
const CY_COL = [new THREE.Color(0x5ff4ff), new THREE.Color(0xff6a14)];
function cycleMesh(team) { const g = new THREE.Group(); const c = team ? 0xff6a14 : 0x5ff4ff; const u = g.userData; u.wheels = [];
  const body = new THREE.Mesh(sgeo('cyBody', () => loftGeo([[-2.3, 0.05, 0.1, 1.05, 0.5], [-1.9, 0.38, 0.42, 1.1, 0.6], [-0.6, 0.5, 0.62, 1.25, 0.6], [0.9, 0.5, 0.6, 1.2, 0.6], [2.0, 0.42, 0.5, 1.05, 0.6], [2.5, 0.1, 0.2, 1.0, 0.5]])), hullMat2); g.add(body);
  const dome = new THREE.Mesh(sgeo('cyDome', () => loftGeo([[-1.3, 0.04, 0.04, 1.8, 0.5], [-0.8, 0.34, 0.26, 1.9, 0.7], [0.3, 0.36, 0.3, 1.95, 0.7], [1.1, 0.06, 0.06, 1.85, 0.5]])), team ? glassMatO : glassMat); g.add(dome);
  for (const z of [-1.65, 1.65]) { const w = new THREE.Group(); w.position.set(0, 0.92, z); g.add(w);
    const tyre = new THREE.Mesh(sgeo('cyTyre', () => { const t = new THREE.TorusGeometry(0.7, 0.22, 8, 22); t.rotateY(Math.PI / 2); return t; }), panelMat2); w.add(tyre);
    const rm = glowMat(c, 3); for (const sx of [-0.2, 0.2]) { const rim = new THREE.Mesh(sgeo('cyRim', () => { const t = new THREE.TorusGeometry(0.6, 0.05, 5, 22); t.rotateY(Math.PI / 2); return t; }), rm); rim.position.x = sx; w.add(rim); }
    const hub = new THREE.Mesh(sgeo('cyHub', () => { const b = new THREE.BoxGeometry(0.36, 0.08, 1.1); return b; }), glowMat(c, 1.6)); w.add(hub); const hub2 = hub.clone(); hub2.rotation.x = Math.PI / 2; w.add(hub2); u.wheels.push(w); }
  const cowl = new THREE.Mesh(sgeo('cyCowl', () => loftGeo([[-2.75, 0.05, 0.1, 1.3, 0.5], [-2.3, 0.34, 0.55, 1.35, 0.6], [-1.0, 0.36, 0.5, 1.6, 0.6], [1.2, 0.36, 0.48, 1.55, 0.6], [2.6, 0.34, 0.5, 1.3, 0.6], [2.95, 0.05, 0.1, 1.2, 0.5]])), hullMat2); g.add(cowl);
  const L = []; poly(L, [[0.52, 1.25, -1.9], [0.52, 1.5, -0.6], [0.52, 1.45, 0.9], [0.44, 1.2, 2.1]], false); poly(L, [[-0.52, 1.25, -1.9], [-0.52, 1.5, -0.6], [-0.52, 1.45, 0.9], [-0.44, 1.2, 2.1]], false); L.push(0, 1.88, -2.0, 0, 1.75, 2.3);
  g.add(fatLines(L, c, 1.8, 2.2)); const hl = new THREE.Mesh(sgeo('cyHL', () => new THREE.BoxGeometry(0.6, 0.12, 0.08)), glowMat(0xffffff, 2.5)); hl.position.set(0, 1.2, -2.35); g.add(hl);
  g.scale.setScalar(2.1); return g; }
function cyclesSetup(idx) { cyclesClear(); let cx = 0, cz = 0, half = 0;
  if (idx === 2) { half = 430; } else if (idx === 0) { cx = -150; cz = -300; half = 190; } else return;
  CY.on = true; CY.cx = cx; CY.cz = cz; CY.half = half; CY.y = H(cx, cz) + 0.4; CY.score = [0, 0]; CY.kills = 0;
  const N = QS.name === 'LOW' ? 140 : QS.name === 'MED' ? 240 : 340; CY.n = N;
  const box = sgeo('cyWall', () => { const b = new THREE.BoxGeometry(1, 1, 1); b.translate(0, 0.5, 0); return b; });
  CY.wallM = new THREE.InstancedMesh(box, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.72, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false }), N);
  CY.edgeM = new THREE.InstancedMesh(box, new THREE.MeshBasicMaterial({ toneMapped: false, fog: false }), N);
  for (const M of [CY.wallM, CY.edgeM]) { M.frustumCulled = false; M.instanceMatrix.setUsage(THREE.DynamicDrawUsage); for (let i = 0; i < N; i++) { M.setMatrixAt(i, _m4.makeScale(0, 0, 0)); M.setColorAt(i, _c.setRGB(0, 0, 0)); } levelGroup.add(M); }
  CY.segs = []; for (let i = 0; i < N; i++) CY.segs.push({ live: false, i });
  if (idx === 2) { const b = [], h = half; poly(b, [[cx - h, CY.y + 0.2, cz - h], [cx + h, CY.y + 0.2, cz - h], [cx + h, CY.y + 0.2, cz + h], [cx - h, CY.y + 0.2, cz + h]], true); levelGroup.add(fatLines(b, 0x9ff8ff, 1.2, 2.4)); }
  const per = QS.name === 'LOW' ? 2 : QS.name === 'MED' ? 3 : 4;
  for (let t = 0; t < 2; t++) for (let k = 0; k < per; k++) { const m = cycleMesh(t); levelGroup.add(m); const cy = { team: t, mesh: m, alive: false, respawn: 0.3 + k * 0.7 + t * 0.35, hp: 12, seg: null, lean: 0, wheel: 0 }; CY.list.push(cy); } }
function cyclesClear() { CY.on = false; CY.list = []; CY.segs = []; CY.wallM = CY.edgeM = null; }
function cySegAlloc(cy) { let s = CY.segs.find(x => !x.live); if (!s) { s = CY.segs.filter(x => !(x.owner && x.owner.seg === x)).reduce((a, b) => (a.born < b.born ? a : b)); } Object.assign(s, { live: true, team: cy.team, owner: cy, x0: cy.x, z0: cy.z, x1: cy.x, z1: cy.z, born: game.time, die: 0, h: CY_H }); return s; }
function cySpawn(cy) { const h = CY.half - 30; const side = Math.floor(Math.random() * 4); const r = (Math.random() * 2 - 1) * h * 0.8;
  const pts = [[CY.cx - h, CY.cz + r, 0], [CY.cx + r, CY.cz - h, 1], [CY.cx + h, CY.cz + r, 2], [CY.cx + r, CY.cz + h, 3]]; const [x, z, d] = pts[side];
  if (cyBlockedAt(x, z, 6)) { cy.respawn = 0.5; return; }
  Object.assign(cy, { x, z, d, alive: true, hp: 12, nextT: 0, lastTurn: game.time, lean: 0 }); cy.seg = cySegAlloc(cy); cy.mesh.visible = true; }
function cyBlockedAt(x, z, pad) { for (const s of CY.segs) { if (!s.live || s.h < 1.2) continue; if (x > Math.min(s.x0, s.x1) - pad && x < Math.max(s.x0, s.x1) + pad && z > Math.min(s.z0, s.z1) - pad && z < Math.max(s.z0, s.z1) + pad) return true; } return false; }
// free distance from (x,z) along dir d (ignores own current segment)
function cyFree(cy, x, z, d, max = 240) { const [dx, dz] = CY_DIRS[d]; let best = max; const T = CY_T + 0.2;
  const lim = CY.half - 4; const bx = dx > 0 ? CY.cx + lim - x : dx < 0 ? x - (CY.cx - lim) : 1e9, bz = dz > 0 ? CY.cz + lim - z : dz < 0 ? z - (CY.cz - lim) : 1e9; best = Math.min(best, bx, bz);
  for (const s of CY.segs) { if (!s.live || s.h < 1.2 || s === cy.seg) continue; const xa = Math.min(s.x0, s.x1) - T, xb = Math.max(s.x0, s.x1) + T, za = Math.min(s.z0, s.z1) - T, zb = Math.max(s.z0, s.z1) + T;
    if (dx) { if (z < za || z > zb) continue; const dd = dx > 0 ? xa - x : x - xb; if (dd > -0.5 && dd < best) best = Math.max(0, dd); }
    else { if (x < xa || x > xb) continue; const dd = dz > 0 ? za - z : z - zb; if (dd > -0.5 && dd < best) best = Math.max(0, dd); } }
  return best; }
function cyTurn(cy, nd) { cy.seg.x1 = cy.x; cy.seg.z1 = cy.z; cy.lean = (nd === (cy.d + 1) % 4 ? -1 : 1) * 0.5; cy.d = nd; cy.seg = cySegAlloc(cy); cy.lastTurn = game.time; }
function cyDerez(cy, by) { if (!cy.alive) return; cy.alive = false; cy.mesh.visible = false; cy.respawn = 3.5 + Math.random() * 2; if (cy.seg) { cy.seg.x1 = cy.x; cy.seg.z1 = cy.z; }
  for (const s of CY.segs) if (s.live && s.owner === cy && !s.die) s.die = game.time; cy.seg = null; CY.score[1 - cy.team]++;
  const p = new THREE.Vector3(cy.x, CY.y + 1.5, cy.z), col = CY_COL[cy.team]; shatter(cy.mesh, col, Math.round(SHN() * 0.7), null, { vox: 0.4, axis: 'y', sweep: 0.35, burst: 7, grav: 9 }); flash(p, col, 16, 0.3); sparks(p, col, 26, 26); ring(p, col);
  for (let i = 0; i < (QS.name === 'LOW' ? 20 : 40); i++) spawnP(p, _v.randomDirection().multiplyScalar(6 + Math.random() * 14).add(_v2.set(CY_DIRS[cy.d][0] * 20, 6, CY_DIRS[cy.d][1] * 20)), col, 0.5 + Math.random() * 0.6, 1.2 + Math.random(), 18);
  const a = audioPos(p); if (a.vol > 0.05) Aud.explode(a.vol * 0.7, a.pan, false);
  juice('kill', { at: p, color: col, fromPlayer: by === player, vol: Math.max(0.2, a.vol * 0.7), pan: a.pan });
  if (by === player) { addScore(150); CY.kills++; showMsg('LIGHT-CYCLE DEREZZED', '+150 · CYAN TEAM ADVANTAGE', 1.3); noteKill('cycle'); } }
function cyAI(cy) { const t = game.time; const fS = cyFree(cy, cy.x, cy.z, cy.d), l = (cy.d + 3) % 4, r = (cy.d + 1) % 4;
  if (fS < 16 + (cy.team ? 4 : 0)) { const fl = cyFree(cy, cy.x, cy.z, l), fr = cyFree(cy, cy.x, cy.z, r); if (Math.max(fl, fr) > 3) cyTurn(cy, fl > fr ? l : r); return; }
  if (t - cy.lastTurn < 0.55) return;
  // cut-off: an opponent running parallel nearby and behind us -> swing across its lane
  for (const o of CY.list) { if (!o.alive || o.team === cy.team || o.d !== cy.d) continue; const [dx, dz] = CY_DIRS[cy.d]; const along = (cy.x - o.x) * dx + (cy.z - o.z) * dz, lat = (o.x - cy.x) * dz - (o.z - cy.z) * dx;
    if (along > 7 && along < 45 && Math.abs(lat) > 4 && Math.abs(lat) < 34) { const nd = lat > 0 ? (cy.d + 3) % 4 : (cy.d + 1) % 4; if (cyFree(cy, cy.x, cy.z, nd) > Math.abs(lat) + 12 && Math.random() < 0.5) { cyTurn(cy, nd); return; } } }
  // hunt: turn toward the nearest opponent's projected path every so often; occasional random turn
  if (Math.random() < 0.035) { const nd = Math.random() < 0.5 ? l : r; if (cyFree(cy, cy.x, cy.z, nd) > 60) cyTurn(cy, nd); } }
function cyclesUpdate(dt) { if (!CY.on) return; const t = game.time;
  for (const cy of CY.list) {
    if (!cy.alive) { cy.respawn -= dt; if (cy.respawn <= 0) cySpawn(cy); continue; }
    const [dx, dz] = CY_DIRS[cy.d]; const step = CY_SPD * (cy.team ? 1.02 : 1) * dt; cy.nextT -= dt;
    if (cy.nextT <= 0) { cy.nextT = 0.12; cyAI(cy); }
    const [ndx, ndz] = CY_DIRS[cy.d]; cy.x += ndx * step; cy.z += ndz * step; cy.seg.x1 = cy.x - ndx * 1.2; cy.seg.z1 = cy.z - ndz * 1.2;
    const px = cy.x + ndx * 2.2, pz = cy.z + ndz * 2.2; const lim = CY.half - 1;
    if (Math.abs(px - CY.cx) > lim || Math.abs(pz - CY.cz) > lim) { cyDerez(cy, null); continue; }
    for (const s of CY.segs) { if (!s.live || s.h < 1.2 || s === cy.seg) continue; if (px > Math.min(s.x0, s.x1) - CY_T && px < Math.max(s.x0, s.x1) + CY_T && pz > Math.min(s.z0, s.z1) - CY_T && pz < Math.max(s.z0, s.z1) + CY_T) { cyDerez(cy, null); break; } }
    if (!cy.alive) continue;
    for (const o of CY.list) if (o !== cy && o.alive && Math.abs(o.x - cy.x) < 2.6 && Math.abs(o.z - cy.z) < 2.6) { cyDerez(cy, null); cyDerez(o, null); break; }
    if (!cy.alive) continue;
    cy.lean *= Math.exp(-dt * 4); cy.wheel += step / 0.9 / 1.7;
    const m = cy.mesh; m.position.set(cy.x, CY.y, cy.z); m.rotation.set(0, Math.atan2(-dx, -dz), 0); m.rotateZ(cy.lean); for (const w of m.userData.wheels) w.rotation.x = -cy.wheel; }
  // walls: age fade (shrink + dim), quick fade for derezzed owners
  for (const s of CY.segs) { const i = s.i; if (!s.live) continue; const age = t - s.born; let k = clamp((CY_LIFE - age) / 2.5, 0, 1); if (s.die) k = Math.min(k, clamp(1 - (t - s.die) / 1.2, 0, 1));
    if (k <= 0) { s.live = false; CY.wallM.setMatrixAt(i, _m4.makeScale(0, 0, 0)); CY.edgeM.setMatrixAt(i, _m4.makeScale(0, 0, 0)); continue; }
    s.h = CY_H * k; const lx = Math.abs(s.x1 - s.x0), lz = Math.abs(s.z1 - s.z0); const mx = (s.x0 + s.x1) / 2, mz = (s.z0 + s.z1) / 2;
    _m4.makeScale(Math.max(lx, 0.25), s.h, Math.max(lz, 0.25)); _m4.setPosition(mx, CY.y, mz); CY.wallM.setMatrixAt(i, _m4);
    _m4.makeScale(Math.max(lx, 0.25) + 0.05, 0.22, Math.max(lz, 0.25) + 0.05); _m4.setPosition(mx, CY.y + s.h - 0.11, mz); CY.edgeM.setMatrixAt(i, _m4);
    const col = CY_COL[s.team]; CY.wallM.setColorAt(i, _c.copy(col).multiplyScalar(0.25 + 0.75 * k)); CY.edgeM.setColorAt(i, _c.copy(col).lerp(_c2.setRGB(1, 1, 1), 0.45).multiplyScalar(3.2 * k)); }
  for (const M of [CY.wallM, CY.edgeM]) { M.instanceMatrix.needsUpdate = true; M.instanceColor.needsUpdate = true; }
  // player vs light-walls when flying very low
  const p = player; if (p && p.alive && !p.grounded && p.pos.y - CY.y < CY_H + 3) { const r = 2.6;
    for (const s of CY.segs) { if (!s.live || s.h < 0.8 || p.pos.y - CY.y > s.h + r) continue; if (p.pos.x > Math.min(s.x0, s.x1) - r && p.pos.x < Math.max(s.x0, s.x1) + r && p.pos.z > Math.min(s.z0, s.z1) - r && p.pos.z < Math.max(s.z0, s.z1) + r) {
      if (bikeOn(p)) { if (p.bk.hitCd <= 0 && p.bk.mode !== 'toAir') { p.bk.hitCd = 1; if (!GOD) { p.hp -= 20; if (p.hp <= 0) { p.kill(null, true); return; } } addTrauma(0.6); vignette(0.6); Aud.hit(true, 1, 0); sparks(p.pos, CY_COL[s.team], 30, 30); bikeJump(p, true); showMsg('LIGHT WALL', '-20 INTEGRITY · EJECTED', 1, true); } break; }
      if ((p.obstCd || 0) <= 0) { p.obstCd = 0.8; if (!GOD) { p.hp -= 20; if (p.hp <= 0) { p.kill(null, true); return; } } p.spd *= 0.8; addTrauma(0.5); vignette(0.6); Aud.hit(true, 1, 0); sparks(p.pos, CY_COL[s.team], 24, 30); showMsg('LIGHT WALL', '-20 INTEGRITY · FLY HIGHER', 0.9, true); }
      p.pos.y = CY.y + s.h + r + 0.5; const f = p.fwd(_o1); if (f.y < 0.15) p.q.premultiply(_q.setFromAxisAngle(p.right(_o2), 0.25)); break; } } } }
function cyclesHitBullet(b, start, seg) { for (const cy of CY.list) { if (!cy.alive || cy.team === b.team) continue; if (segSphere(start, seg, _a3.set(cy.x, CY.y + 1.6, cy.z), 3.4) >= 0) { b.life = 0; cy.hp -= b.dmg; sparks(_a3, ORANGE, 10, 20); flash(_a3, FEEL_W, 8, 0.08);
      if (b.owner === player) { game.hitMarker = 0.12; game.stats.hits++; juice('hit', { at: _a3, color: ORANGE, dmg: b.dmg, fromPlayer: true }); } if (cy.hp <= 0) cyDerez(cy, b.owner); return true; } } return false; }

// ======================= v20: ground light-cycle mode (player ship <-> bike) =======================
// Touch the floor gently (low + shallow descent, wings roughly level) on a flat area and the ship folds into an
// original-design light-cycle: the blade wings swing down into side fairings, hubless wheels unfold from flat.
// JUMP (button / J) launches it and it unfolds back into the ship. The bike lays a capped, fading light-wall ribbon.
const BIKE_SC = 1.3, BIKE_H = 1.5, BIKE_DUR = 0.5, BIKE_JUMP_VY = 21, BIKE_G = 26;
const BIKE_LEVELS = { 0: { maxH: 14 }, 2: { maxH: 6 } }; // AIRFIELD valley floor + OPEN GRID inner plain; CANYON / CITY: disabled (bumpy floor, buildings)
function bikeLevelOK() { return !!(level && BIKE_LEVELS[level.idx]); }
function bikeGroundOK(x, z) { const L = level && BIKE_LEVELS[level.idx]; if (!L) return false;
  if (TRACK.height(x, z) > 0.25) return true; // decks / ramps / pads are always rideable
  const h = H(x, z); if (h > L.maxH) return false;
  return Math.abs(H(x + 3, z) - H(x - 3, z)) < 2.2 && Math.abs(H(x, z + 3) - H(x, z - 3)) < 2.2; }
// v22 light-cycle: long low wheelbase, near-solid wheels with circuit-line rims, glossy canopy shell hugging a crouched
// rider, team-coloured neon seams (cheap strip geometry, no fat lines), clear ribbon emitter at the tail.
// opts.lite: merges static parts per material (enemy bikes: ~10 draw calls each) and skips sprites.
function stripGeo(pts, off, w) { const pos = []; for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1];
    const q = (p, s) => [p[0] + off[0] * w * s, p[1] + off[1] * w * s, p[2] + off[2] * w * s]; const a0 = q(a, -0.5), a1 = q(a, 0.5), b0 = q(b, -0.5), b1 = q(b, 0.5); pos.push(...a0, ...a1, ...b0, ...a1, ...b1, ...b0); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g; }
function mergeChildren(g, skip) { const by = new Map();
  for (const c of [...g.children]) { if (!c.isMesh || c.isLineSegments2 || c.isSprite || (skip && skip.has(c)) || c.children.length) continue; c.updateMatrix();
    let geo = c.geometry.index ? c.geometry.toNonIndexed() : c.geometry.clone(); geo.applyMatrix4(c.matrix); if (!geo.attributes.normal) geo.computeVertexNormals();
    if (!by.has(c.material)) by.set(c.material, []); by.get(c.material).push(geo); g.remove(c); }
  for (const [m, list] of by) { let n = 0; for (const q of list) n += q.attributes.position.count; const P = new Float32Array(n * 3), N = new Float32Array(n * 3); let o = 0;
    for (const q of list) { P.set(q.attributes.position.array, o * 3); N.set(q.attributes.normal.array, o * 3); o += q.attributes.position.count; q.dispose(); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(N, 3)); geo.computeBoundingSphere(); g.add(new THREE.Mesh(geo, m)); } }
function bikeRefs(g) { const u = g.userData = {}; u.wheels = [0, 1].map(i => { const piv = g.getObjectByName('wheel' + i); return { piv, w: piv.getObjectByName('spin') }; });
  u.blades = [-1, 1].map(sd => ({ piv: g.getObjectByName('blade' + sd), sd })); u.rider = g.getObjectByName('rider'); u.fin = g.getObjectByName('fin'); u.pool = g.getObjectByName('pool');
  u.fold = [g.getObjectByName('shell'), g.getObjectByName('canopy')].filter(Boolean); u.eng = []; g.traverse(o => { if (o.isSprite) u.eng.push(o); }); return u; }
function makeBike(color = 0x5ff4ff, opts = {}) {
  // v25: volumetric monocoque — fat disc-tires, hull that wraps the wheels, prone rider.
  // Inspired by Tron-cycle mass/wrap and Batpod tire width; original surfacing, no logos.
  const g = new THREE.Group(); const lite = !!opts.lite; const SG = (k, f) => sgeo(k + (lite ? 'L' : ''), f);
  const glowC = glowMat(color, 0.72), glowD = glowMat(color, 0.5), glowR = glowMat(color, 0.88), glowW = glowMat(0xdffcff, 1.1), glowT = glowMat(0xff3a1a, 1.05), glowV = glowMat(color, 0.8);
  for (const m of [glowC, glowD]) m.side = THREE.DoubleSide;
  const RF = 1.18, RR = 1.42, WF = 1.62, WRW = 1.98, ZF = -3.05, ZR = 3.18;

  const shell = new THREE.Mesh(SG('bk25bShell', () => loftSoft([
    [-5.25, 0.26, 0.18, 0.98],
    [-4.45, 0.55, 0.38, 1.28],
    [-3.70, 0.82, 0.48, 1.95],   // front cowl wrapping over the front disc
    [-3.05, 0.90, 0.40, 2.22],
    [-2.15, 0.98, 0.78, 1.18],   // wide mid tub (the mass between the wheels)
    [-0.7,  1.05, 0.86, 1.12],
    [ 0.6,  1.02, 0.82, 1.12],
    [ 1.70, 0.96, 0.72, 1.22],
    [ 2.50, 0.92, 0.54, 1.85],
    [ 3.18, 0.88, 0.44, 2.38],   // rear cowl over the bigger disc
    [ 4.10, 0.70, 0.34, 1.90],
    [ 5.00, 0.38, 0.18, 1.52],
    [ 5.50, 0.16, 0.10, 1.40]
  ], 16)), bkGloss);
  shell.name = 'shell'; g.add(shell);

  const canopy = new THREE.Mesh(SG('bk25bCanopy', () => loftSoft([
    [-2.45, 0.28, 0.08, 1.78], [-1.8, 0.40, 0.18, 1.98], [-1.05, 0.44, 0.20, 2.06],
    [-0.3, 0.36, 0.14, 1.94], [0.25, 0.18, 0.06, 1.72]
  ], 12)), bkGlass);
  canopy.name = 'canopy'; g.add(canopy);

  // belly pan — extra mass under the tub so the side/top views aren't a hollow gap
  const belly = new THREE.Mesh(SG('bk25bBelly', () => loftSoft([
    [-2.3, 0.72, 0.24, 0.50], [-0.7, 0.88, 0.32, 0.48], [0.7, 0.86, 0.30, 0.48], [2.15, 0.72, 0.22, 0.60]
  ], 12)), bkBody);
  g.add(belly);

  const addWheel = (z, R, W, i) => {
    const piv = new THREE.Group(); piv.name = 'wheel' + i; piv.position.set(0, R, z); g.add(piv);
    const w = new THREE.Group(); w.name = 'spin'; piv.add(w);
    // thick disc core + rounded tread (real width, not a paper-thin ring)
    w.add(new THREE.Mesh(SG('bk25bCore' + i, () => { const c = new THREE.CylinderGeometry(R * 0.90, R * 0.90, W * 0.72, lite ? 20 : 36); c.rotateZ(Math.PI / 2); return c; }), bkTyre));
    w.add(new THREE.Mesh(SG('bk25bTyre' + i, () => { const t = new THREE.TorusGeometry(R - W * 0.20, W * 0.20, lite ? 6 : 10, lite ? 20 : 36); t.rotateY(Math.PI / 2); return t; }), bkTyre));
    w.add(new THREE.Mesh(SG('bk25bHub' + i, () => { const c = new THREE.CylinderGeometry(R * 0.22, R * 0.22, W * 0.82, 14); c.rotateZ(Math.PI / 2); return c; }), bkPanel));
    for (const sx of [-1, 1]) {
      const fx = sx * W * 0.38;
      const dish = new THREE.Mesh(SG('bk25bDish' + i, () => { const c = new THREE.CylinderGeometry(R * 0.72, R * 0.55, W * 0.16, lite ? 16 : 28); c.rotateZ(Math.PI / 2); return c; }), bkPanel);
      dish.position.x = sx * W * 0.28; w.add(dish);
      const r = new THREE.Mesh(SG('bk25bRim' + i, () => { const t = new THREE.TorusGeometry(R * 0.93, 0.035, 6, lite ? 20 : 36); t.rotateY(Math.PI / 2); return t; }), glowR);
      r.position.x = fx; w.add(r);
      const r2 = new THREE.Mesh(SG('bk25bRim2' + i, () => { const t = new THREE.TorusGeometry(R * 0.48, 0.028, 5, 20); t.rotateY(Math.PI / 2); return t; }), glowD);
      r2.position.x = fx; w.add(r2);
      const cap = new THREE.Mesh(SG('bk25bCap' + i, () => new THREE.SphereGeometry(W * 0.16, 12, 8)), glowC);
      cap.position.x = sx * W * 0.42; cap.scale.set(0.55, 1, 1); w.add(cap);
    }
    if (lite) mergeChildren(w);
    // volumetric fender wrap (part of the monocoque, hugs the top ~200° of the disc)
    const fd = new THREE.Mesh(SG('bk25bFender' + i, () => {
      const t = new THREE.TorusGeometry(R + 0.10, 0.28, lite ? 6 : 8, lite ? 12 : 18, Math.PI * 1.15);
      t.rotateY(Math.PI / 2); t.rotateZ(-Math.PI * 0.5 - 0.12); return t;
    }), bkGloss);
    fd.position.set(0, R, z); fd.scale.set(W * 0.92, 1, 1); g.add(fd);
    const fl = new THREE.Mesh(SG('bk25bFenderL' + i, () => {
      const t = new THREE.TorusGeometry(R + 0.07, 0.045, 5, lite ? 12 : 18, Math.PI * 1.15);
      t.rotateY(Math.PI / 2); t.rotateZ(-Math.PI * 0.5 - 0.12); return t;
    }), glowC);
    fl.position.set(0, R, z); fl.scale.set(W * 0.7, 1, 1); g.add(fl);
  };
  addWheel(ZF, RF, WF, 0);
  addWheel(ZR, RR, WRW, 1);

  // side fairings (folded jet blades) — thick enough to read as body, not paper fins
  const bladeShape = [[0, -2.15], [0.28, -1.85], [0.36, -0.4], [0.36, 0.9], [0.28, 1.95], [0, 2.2]];
  for (const sd of [-1, 1]) {
    const piv = new THREE.Group(); piv.name = 'blade' + sd; piv.position.set(sd * 0.92, 0.95, 0.1); g.add(piv);
    const tilt = new THREE.Group(); tilt.rotation.z = sd * 0.06; piv.add(tilt);
    const plate = new THREE.Mesh(SG('bk25bBlade', () => plateGeo(bladeShape, 0.16, 0.04)), bkPanel);
    plate.rotation.z = Math.PI / 2; tilt.add(plate);
    tilt.add(new THREE.Mesh(SG('bk25bBladeL' + sd, () => stripGeo([[sd * 0.08, 0.08, -2.0], [sd * 0.08, 0.08, 2.05]], [0, 1, 0], 0.05)), glowC));
    if (lite) mergeChildren(tilt);
  }

  // neon seams along the wide shoulders, spine, and nose
  const seams = [];
  const side = [[-4.4, 1.40], [-3.4, 2.10], [-2.3, 1.55], [-0.8, 1.60], [0.6, 1.55], [1.9, 1.55], [2.8, 1.95], [3.5, 2.30], [4.4, 1.85], [5.2, 1.48]];
  for (const sd of [-1, 1]) {
    seams.push(stripGeo(side.map(([z, y]) => [sd * 0.92, y, z]), [0, 1, 0], 0.07));
    seams.push(stripGeo([[sd * 0.85, 0.82, -2.2], [sd * 0.90, 0.72, 0.2], [sd * 0.85, 0.86, 2.1]], [0, 1, 0], 0.05));
  }
  seams.push(stripGeo([[0, 1.05, -5.2], [0, 1.45, -4.2], [0, 2.15, -3.3], [0, 1.62, -2.0]], [1, 0, 0], 0.045));
  seams.push(stripGeo([[0, 1.58, 0.6], [0, 1.7, 1.8], [0, 2.28, 3.1], [0, 1.9, 4.3], [0, 1.5, 5.35]], [1, 0, 0], 0.05));
  for (const sg of seams) g.add(new THREE.Mesh(sg, glowC));

  // short control arms / bars in front of the rider
  for (const sd of [-1, 1]) {
    const bar = new THREE.Mesh(SG('bk25bBar', () => new THREE.CapsuleGeometry(0.035, 0.55, 3, 8)), bkPanel);
    bar.position.set(sd * 0.48, 1.68, -2.40); bar.rotation.set(0.55, 0, sd * 0.35); g.add(bar);
    const grip = new THREE.Mesh(SG('bk25bGrip', () => new THREE.SphereGeometry(0.05, 8, 6)), glowD);
    grip.position.set(sd * 0.58, 1.50, -2.70); g.add(grip);
  }

  // prone rider: chest down, arms stretched to the bars, legs along the rear cowl
  const rider = new THREE.Group(); rider.name = 'rider'; g.add(rider);
  rider.add(new THREE.Mesh(SG('bk25bTorso', () => loftSoft([
    [1.15, 0.22, 0.14, 1.62], [0.35, 0.28, 0.16, 1.72], [-0.55, 0.30, 0.15, 1.80], [-1.35, 0.22, 0.12, 1.86]
  ], 12)), bkSuit));
  for (const sd of [-1, 1]) {
    const sp = new THREE.Mesh(SG('bk25bPad', () => new THREE.SphereGeometry(0.13, 10, 8).scale(1.1, 0.7, 1.15)), bkPanel);
    sp.position.set(sd * 0.28, 1.86, -0.7); rider.add(sp);
  }
  const helm = new THREE.Mesh(SG('bk25bHelm', () => new THREE.SphereGeometry(0.22, 16, 12).scale(0.88, 0.9, 1.28)), bkPanel);
  helm.position.set(0, 1.98, -1.55); rider.add(helm);
  const visor = new THREE.Mesh(SG('bk25bVisor', () => new THREE.SphereGeometry(0.225, 16, 6, Math.PI * 1.5 - 0.95, 1.9, 1.25, 0.5).scale(0.88, 0.9, 1.28)), glowV);
  visor.position.copy(helm.position); rider.add(visor);
  const limb = (a, b, r, t) => {
    const d = new THREE.Vector3().subVectors(b, a); const len = Math.max(0.08, d.length());
    const m = new THREE.Mesh(SG('bk25bLimb' + t, () => new THREE.CapsuleGeometry(r, 1, 3, 8)), bkSuit);
    m.scale.y = len; m.position.copy(a).add(b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
    rider.add(m);
  };
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  for (const sd of [-1, 1]) {
    limb(V3(sd * 0.32, 1.92, -0.80), V3(sd * 0.48, 1.72, -1.80), 0.055, 'a' + sd);
    limb(V3(sd * 0.48, 1.72, -1.80), V3(sd * 0.58, 1.52, -2.65), 0.046, 'b' + sd);
    limb(V3(sd * 0.18, 1.62, 1.05), V3(sd * 0.32, 1.50, 0.15), 0.07, 'c' + sd);
    limb(V3(sd * 0.32, 1.50, 0.15), V3(sd * 0.36, 1.22, 1.55), 0.055, 'd' + sd);
  }
  rider.add(new THREE.Mesh(SG('bk25bRl', () => stripGeo([[0, 1.72, 1.05], [0, 1.84, 0.2], [0, 1.94, -0.8]], [1, 0, 0], 0.035)), glowC));
  if (lite) mergeChildren(rider);

  const hl = new THREE.Mesh(SG('bk25bHl', () => new THREE.SphereGeometry(0.12, 12, 8).scale(1.7, 0.7, 0.55)), glowW);
  hl.position.set(0, 0.95, -5.25); g.add(hl);
  const tl = new THREE.Mesh(SG('bk25bTl', () => new THREE.SphereGeometry(0.10, 10, 8).scale(2.1, 0.7, 0.5)), glowT);
  tl.position.set(0, 1.42, 5.25); g.add(tl);
  const bar = new THREE.Mesh(SG('bk25bEm', () => new THREE.SphereGeometry(0.12, 10, 8).scale(2.4, 0.7, 0.55)), glowR);
  bar.position.set(0, 1.32, 5.45); g.add(bar);
  const fin = new THREE.Mesh(SG('bk25bFin', () => loftSoft([[0, 0.03, 0.06, 0.0], [0.12, 0.05, 0.42, 0.45], [0.28, 0.05, 0.5, 0.5], [0.42, 0.025, 0.14, 0.18]], 10)), glowC);
  fin.name = 'fin'; fin.position.set(0, 0.55, 5.4); g.add(fin);
  if (!lite) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, color: new THREE.Color(color).multiplyScalar(0.22), transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }));
    s.position.set(0, 1.32, 5.65); s.scale.setScalar(1.25); g.add(s);
  }
  const pool = new THREE.Mesh(sgeo('bk25bPool', () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), new THREE.MeshBasicMaterial({ map: flashTex, color: new THREE.Color(color).multiplyScalar(0.16), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }));
  pool.name = 'pool'; pool.scale.set(4.4, 1, 11.4); pool.position.y = 0.08; pool.renderOrder = 2; g.add(pool);
  if (lite) mergeChildren(g, new Set([shell, canopy, fin, pool]));
  bikeRefs(g); return g; }
// ---- light-wall ribbon: one dynamic geometry, capped ring buffer of floor samples, fades with age ----
function makeRibbon(o) { // v27: shared light-ribbon factory (vertical wall + floor strip; player + enemy)
  const CAP = o.CAP, QMAX = CAP * 2; const pos = new Float32Array(QMAX * 4 * 3), col = new Float32Array(QMAX * 4 * 3), uv = new Float32Array(QMAX * 4 * 2), idx = [];
  for (let i = 0; i < QMAX; i++) { const a = i * 4; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2).setUsage(THREE.DynamicDrawUsage)); geo.setIndex(idx); geo.setDrawRange(0, 0);
  const mat = o.mat || new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false, fog: false, vertexColors: true,
    uniforms: { uT: { value: 0 } },
    vertexShader: 'varying vec2 vUv; varying vec3 vC,vW; void main(){ vUv=uv; vC=color; vW=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    // v27: short near-camera fade (~1.2–4.5 m, lens only), soft grazing, cap 1.15 — readable in chase on the black floor, not a wash
    fragmentShader: 'uniform float uT; varying vec2 vUv; varying vec3 vC,vW; void main(){ float y=vUv.y; float top=smoothstep(0.80,0.97,y)*(1.0-smoothstep(0.985,1.0,y)); float base=smoothstep(0.10,0.0,y); float body=0.16+0.20*(1.0-y); float scan=0.06*step(0.5,fract(vUv.x*1.4-uT*2.0)); float k=body+scan*(1.0-y)+top*1.15+base*0.55; vec3 V=cameraPosition-vW; float cd=length(V); vec3 N=cross(dFdx(vW),dFdy(vW)); float nl=length(N); float ang=nl>1e-9?abs(dot(N/nl,V/max(cd,1e-3))):1.0; k*=smoothstep(1.2,4.5,cd)*(0.78+0.22*ang); gl_FragColor=vec4(min(vC*k,vec3(1.15)),1.0); }' });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = 3; scene.add(mesh);
  const R = { x: new Float32Array(CAP), y: new Float32Array(CAP), z: new Float32Array(CAP), born: new Float32Array(CAP), life: new Float32Array(CAP), len: new Float32Array(CAP), brk: new Uint8Array(CAP), head: 0, n: 0, cum: 0, lx: 1e9, lz: 0 };
  const cap = o.cap, HGT = o.HGT || 2.3, HALF_W = o.halfW != null ? o.halfW : 0.4;
  const at = i => (R.head - R.n + i + CAP * 2) % CAP;
  const T = { R, at, HGT, mesh, mat, emit: null, t: 0,
    clear() { R.n = 0; R.head = 0; R.cum = 0; R.lx = 1e9; T.emit = null; geo.setDrawRange(0, 0); },
    cut() { R.lx = 1e9; if (R.n) R.brk[(R.head + CAP - 1) % CAP] = 1; T.emit = null; },
    push(x, y, z, life) { const k = R.head; if (R.n > 0) { const pr = (k + CAP - 1) % CAP; R.cum += Math.hypot(x - R.x[pr], z - R.z[pr]); } R.x[k] = x; R.y[k] = y; R.z[k] = z; R.born[k] = T.t; R.life[k] = life; R.len[k] = R.cum; R.brk[k] = 0; R.head = (k + 1) % CAP; R.n = Math.min(cap(), R.n + 1); R.lx = x; R.lz = z; },
    // emitter: (x,y,z) is the bike's tail on the floor; samples every ~2-3 m
    feed(x, y, z, spd, boosting) {
      const life = boosting ? o.lifeB : o.lifeN, STEP = 1.55;
      if (R.lx > 1e8) { T.push(x, y, z, life); T.emit = { x, y, z }; return; }
      const pr = (R.head + CAP - 1) % CAP; const d = Math.hypot(x - R.lx, y - R.y[pr], z - R.lz);
      if (d > 48) { T.cut(); T.push(x, y, z, life); T.emit = { x, y, z }; return; }
      if (d >= STEP) {
        const x0 = R.lx, y0 = R.y[pr], z0 = R.lz;
        const nAdd = Math.min(8, Math.floor(d / STEP));
        for (let i = 1; i <= nAdd; i++) {
          const t = (i * STEP) / d; if (t >= 0.999) break;
          T.push(x0 + (x - x0) * t, y0 + (y - y0) * t, z0 + (z - z0) * t, life);
        }
        T.push(x, y, z, life);
      }
      T.emit = { x, y, z };
    },
    alive(k) { const a = T.t - R.born[k]; return a < R.life[k]; },
    // 2D distance from point to the live wall; returns closest {d2, x, z, i} or null (grace: ignore samples younger than g s)
    near(px, pz, g = 0.15, py = null) { let best = null; for (let i = 0; i < R.n - 1; i++) { const k0 = at(i), k1 = at(i + 1); if (R.brk[k0] || !T.alive(k0) || T.t - R.born[k1] < g) continue; if (py != null && Math.abs(R.y[k0] - py) > 3.4) continue;
        const ax = R.x[k0], az = R.z[k0], bx = R.x[k1], bz = R.z[k1], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-6; const s = clamp(((px - ax) * dx + (pz - az) * dz) / L2, 0, 1); const qx = ax + dx * s - px, qz = az + dz * s - pz, d2 = qx * qx + qz * qz;
        if (!best || d2 < best.d2) best = { d2, x: ax + dx * s, z: az + dz * s, y: R.y[k0], i }; } return best; },
    breakAt(i) { for (let j = Math.max(0, i - 1); j <= Math.min(R.n - 1, i + 1); j++) R.brk[at(j)] = 1; },
    update(dt) { T.t += dt; if (!o.mat) mat.uniforms.uT.value = T.t; let q = 0; const C = o.color;
      const quad = (x0, y0, z0, a0, u0, x1, y1, z1, a1, u1) => { if (q >= QMAX) return; const o = q * 12, o2 = q * 8, h0 = HGT * (0.35 + 0.65 * Math.min(1, a0 * 1.6)), h1 = HGT * (0.35 + 0.65 * Math.min(1, a1 * 1.6));
        pos[o] = x0; pos[o + 1] = y0; pos[o + 2] = z0; pos[o + 3] = x0; pos[o + 4] = y0 + h0; pos[o + 5] = z0; pos[o + 6] = x1; pos[o + 7] = y1; pos[o + 8] = z1; pos[o + 9] = x1; pos[o + 10] = y1 + h1; pos[o + 11] = z1;
        for (let v = 0; v < 4; v++) { const a = v < 2 ? a0 : a1; col[o + v * 3] = C.r * a; col[o + v * 3 + 1] = C.g * a; col[o + v * 3 + 2] = C.b * a; }
        uv[o2] = u0; uv[o2 + 1] = 0; uv[o2 + 2] = u0; uv[o2 + 3] = 1; uv[o2 + 4] = u1; uv[o2 + 5] = 0; uv[o2 + 6] = u1; uv[o2 + 7] = 1; q++; };
      const quadF = (x0, y0, z0, a0, u0, x1, y1, z1, a1, u1) => { if (q >= QMAX) return; const tx = x1 - x0, tz = z1 - z0, tl = Math.hypot(tx, tz) || 1, px = -tz / tl * HALF_W, pz = tx / tl * HALF_W; const y0b = y0 + 0.02, y1b = y1 + 0.02; const o = q * 12, o2 = q * 8;
        pos[o] = x0 - px; pos[o + 1] = y0b; pos[o + 2] = z0 - pz; pos[o + 3] = x0 + px; pos[o + 4] = y0b; pos[o + 5] = z0 + pz; pos[o + 6] = x1 - px; pos[o + 7] = y1b; pos[o + 8] = z1 - pz; pos[o + 9] = x1 + px; pos[o + 10] = y1b; pos[o + 11] = z1 + pz;
        for (let v = 0; v < 4; v++) { const a = v < 2 ? a0 : a1; col[o + v * 3] = C.r * a; col[o + v * 3 + 1] = C.g * a; col[o + v * 3 + 2] = C.b * a; }
        uv[o2] = u0; uv[o2 + 1] = 0; uv[o2 + 2] = u0; uv[o2 + 3] = 0.12; uv[o2 + 4] = u1; uv[o2 + 5] = 0; uv[o2 + 6] = u1; uv[o2 + 7] = 0.12; q++; };
      const emitQ = (x0, y0, z0, a0, u0, x1, y1, z1, a1, u1) => { quad(x0, y0, z0, a0, u0, x1, y1, z1, a1, u1); quadF(x0, y0, z0, a0, u0, x1, y1, z1, a1, u1); };
      const alpha = k => { const age = T.t - R.born[k], rem = R.life[k] - age; const e = T.emit, tk = e ? 0.15 + 0.85 * clamp((Math.hypot(R.x[k] - e.x, R.z[k] - e.z) - 1.5) / 8, 0, 1) : 1; return clamp(rem / 2.5, 0, 1) * clamp(age / 0.06 + 0.4, 0, 1) * tk; };
      for (let i = 0; i < R.n - 1; i++) { const k0 = at(i), k1 = at(i + 1); if (R.brk[k0] || !T.alive(k0)) continue; emitQ(R.x[k0], R.y[k0], R.z[k0], alpha(k0), R.len[k0] / 6, R.x[k1], R.y[k1], R.z[k1], alpha(k1), R.len[k1] / 6); }
      if (T.emit && R.n) { const k0 = (R.head + CAP - 1) % CAP; if (!R.brk[k0] && T.alive(k0)) { const e = T.emit; emitQ(R.x[k0], R.y[k0], R.z[k0], alpha(k0), R.len[k0] / 6, e.x, e.y, e.z, 0.15, (R.len[k0] + Math.hypot(e.x - R.x[k0], e.z - R.z[k0])) / 6); } }
      geo.setDrawRange(0, q * 6); if (q) { geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true; geo.attributes.uv.needsUpdate = true; } } };
  return T; }
const BTRAIL = makeRibbon({ CAP: 200, cap: () => qKey === 'low' ? 90 : qKey === 'med' ? 140 : 196, color: new THREE.Color(0.1, 0.55, 1.45), lifeN: 10, lifeB: 13 });
let BIKE_MESH = null;
function bikeMesh() { if (!BIKE_MESH) { BIKE_MESH = makeBike(0x5ff4ff); BIKE_MESH.visible = false; scene.add(BIKE_MESH); } return BIKE_MESH; }
function bikeState(p) { return p.bk || (p.bk = { mode: 'air', t: 0, m: 0, steer: 0, lean: 0, vy: 0, cd: 0, camK: 0, flashed: false, wheel: 0, hitCd: 0, trailOn: true }); }
const bikeOn = p => !!(p && p.bk && p.bk.mode !== 'air');
function bikeHint() { let seen = false, trailSeen = false; try { seen = localStorage.getItem('skygrid_bikehint') === '1'; trailSeen = localStorage.getItem('skygrid_trailhint') === '1'; localStorage.setItem('skygrid_bikehint', '1'); if (EB.on) localStorage.setItem('skygrid_trailhint', '1'); } catch (e) { }
  if (EB.on && !trailSeen) showMsg('DRIVE THEM INTO YOUR TRAIL', 'YOUR WALL DEREZZES ENEMY BIKES  ·  JUMP THEIRS', 3.8); else if (!seen) showMsg('LIGHT-CYCLE', (IS_IOS || IS_MOBILE) ? 'JUMP · hold DRIFT · TRAIL on/off' : 'J jump · hold X to drift · T trail on/off', 3.4); else showMsg('LIGHT-CYCLE', '', 0.9); }
// called instead of crash() when the player touches the floor; returns true if it became a landing
function bikeTryLand(p) { if (!p.isPlayer || !p.alive || p.man || !bikeLevelOK()) return false; const B = bikeState(p); if (B.mode !== 'air') return true;
  if (!bikeGroundOK(p.pos.x, p.pos.z)) return false; const f = p.fwd(_v), u = p.upv(_v2);
  if (f.y < -0.5 || u.y < 0.35) return false; // steep dive or knife-edge / inverted -> still a crash
  const hard = f.y < -0.26; bikeBegin(p, hard); return true; }
function bikeBegin(p, hard) { const B = bikeState(p); const f = p.fwd(_v); B.mode = 'toBike'; B.t = 0; B.flashed = false; B.vy = 0; B.y = 0; B.steer = 0; B.drift = false; B.slip = 0; B.dc = 0; B.dbT = 0; B.airT = 0; B.lv = 0; B.yaw = Math.atan2(-f.x, -f.z);
  p.spd = clamp(p.spd * (hard ? 0.82 : 0.96), 45, 140); p.pos.y = H(p.pos.x, p.pos.z) + BIKE_H; p.hrK = 0; p.ceilK = 0; if (WALL.owners.get(p)) WALL.cut(WALL.owners.get(p));
  BTRAIL.cut(); for (const t of p.trails) t.mesh.visible = false; Aud.transform(true); addTrauma(hard ? 0.45 : 0.22); sparks(_v.set(p.pos.x, p.pos.y - BIKE_H + 0.3, p.pos.z), CYAN, hard ? 30 : 16, 22);
  if (hard && !GOD) { p.hp -= 10; if (p.hp <= 0) { p.kill(null, true); return; } showMsg('HARD LANDING', '-10 INTEGRITY', 0.9, true); vignette(0.4); } else bikeHint();
  document.body.classList.add('bikeMode'); }
function bikeJump(p, eject) { const B = bikeState(p); if (B.mode !== 'bike' && B.mode !== 'toBike') return false; B.mode = 'toAir'; B.t = 0; B.flashed = false; B.eject = !!eject; B.vy = BIKE_JUMP_VY * (eject ? 0.8 : 1);
  Aud.transform(false); Aud.whoosh(0.7); addTrauma(0.2); BTRAIL.cut(); return true; }
function bikeEndAir(p) { const B = p.bk; B.mode = 'air'; B.cd = game.time + 1.0; p.q.setFromEuler(new THREE.Euler(B.eject ? 0.48 : 0.26, B.yaw, 0, 'YXZ')); p.spd = Math.max(p.spd, 88); p.pos.y = Math.max(p.pos.y, H(p.pos.x, p.pos.z) + 6);
  for (const t of p.trails) { t.pts.length = 0; t.mesh.visible = true; } document.body.classList.remove('bikeMode'); }
// ground physics (and the jump arc); replaces flight for the player while in bike modes
const _dv = new THREE.Vector3(), SPARK_O = new THREE.Color(0.55, 0.3, 0.1);
const DRIFT_COL = [new THREE.Color(0.55, 0.3, 0.1), new THREE.Color(0.15, 0.65, 1.15), new THREE.Color(0.75, 0.95, 1.25), new THREE.Color(1.25, 0.78, 0.12)];
const driftLv = dc => dc >= 2.05 ? 3 : dc >= 1.2 ? 2 : dc >= 0.55 ? 1 : 0;
function bikeStep(p, dt) { const B = p.bk, I = p.in; B.t += dt; B.hitCd = Math.max(0, B.hitCd - dt); B.dbT = Math.max(0, (B.dbT || 0) - dt);
  const hop = (B.y || 0) > 0.05 || (B.vy || 0) > 0.4;
  const tgt = (62 + 50 * p.throttle) * (p.boosting ? 1.45 : 1) * (B.dbT > 0 ? 1.12 : 1); const keep = B.drift ? 0.22 : (B.dbT > 0 && p.spd > tgt ? 0.12 : 0.9);
  p.spd += (tgt - p.spd) * (p.boosting ? 1.6 : keep) * dt;
  const want = clamp(I.bank, -1, 1); B.steer += (want - B.steer) * Math.min(1, dt * 9);
  // v23 drift: hold to slide with a visible angle, tighter radius, speed retention, 3-level mini-turbo on release
  const canDrift = B.mode === 'bike' && p.spd > 62 && !hop; B.sharpT = (canDrift && Math.abs(B.steer) > 0.88 && p.spd > 115) ? (B.sharpT || 0) + dt : 0;
  if (!B.drift) { if (canDrift && Math.abs(want) > 0.18 && (I.drift || B.sharpT > 0.28)) { B.drift = true; B.auto = !I.drift; B.dc = 0; B.sndT = 0; B.side = Math.sign(want || 1); } }
  else if (!canDrift || Math.abs(want) < (B.auto ? 0.38 : 0.12) || (!B.auto && !I.drift) || (Math.sign(want || B.side) !== B.side && Math.abs(want) > 0.25)) {
    const lv = driftLv(B.dc); B.drift = false;
    if (lv > 0 && canDrift) { const boost = [0, 18, 34, 52][lv], hold = [0, 0.85, 1.25, 1.7][lv], sc = [0, 40, 90, 180][lv];
      p.spd = Math.min(210, p.spd + boost); B.dbT = hold; Aud.driftBoost(0.5 + 0.2 * lv); addTrauma(0.08 + 0.06 * lv);
      addScore(sc); showMsg(lv === 3 ? 'TURBO III' : lv === 2 ? 'TURBO II' : 'TURBO I', '+' + sc, 0.75); } B.dc = 0; B.lv = 0; }
  if (B.drift) { B.dc += dt * (0.75 + 0.55 * Math.abs(B.steer)); B.lv = driftLv(B.dc); B.sndT = (B.sndT || 0) - dt; if (B.sndT <= 0) { B.sndT = 0.48; Aud.drift(0.45 + 0.2 * B.lv + 0.3 * Math.min(1, p.spd / 150)); } }
  B.slip = (B.slip || 0) + ((B.drift ? -B.steer * 1.08 : 0) - (B.slip || 0)) * Math.min(1, dt * (B.drift ? 6 : 8));
  const rate = lerp(2.55, 1.6, clamp(p.spd / 160, 0, 1)) * (B.mode === 'toAir' ? 0.4 : 1) * (B.drift ? 2.05 : 1); B.yaw += (-B.steer * rate - (I.yaw || 0) * 0.6) * dt;
  B.lean += ((-B.steer * (B.drift ? 0.72 : 0.42) * clamp(p.spd / 60, 0, 1)) - B.lean) * Math.min(1, dt * 7);
  const fx = -Math.sin(B.yaw), fz = -Math.cos(B.yaw); p.pos.x += fx * p.spd * dt; p.pos.z += fz * p.spd * dt;
  const hF = H(p.pos.x + fx * 2.6, p.pos.z + fz * 2.6), hB = H(p.pos.x - fx * 2.6, p.pos.z - fz * 2.6), g = H(p.pos.x, p.pos.z); const slope = Math.atan2(hF - hB, 5.2);
  const vyaw = B.yaw + B.slip * 0.45;
  if (B.mode === 'toAir') { B.drift = false; B.vy -= BIKE_G * dt; p.pos.y += B.vy * dt; if (p.pos.y < g + BIKE_H) p.pos.y = g + BIKE_H;
    p.q.setFromEuler(new THREE.Euler(slope * (1 - B.t / BIKE_DUR) + 0.26 * smooth01(B.t / BIKE_DUR), vyaw, 0, 'YXZ')); if (B.t >= BIKE_DUR) bikeEndAir(p); }
  else {
    // hop / trampoline / dropping off a deck — stay a bike, then land
    B.y = B.y || 0; B.vy = B.vy || 0;
    const bounce = TRACK.bounce(p.pos.x, p.pos.z);
    if (B.mode === 'bike' && bounce && B.y <= 0 && B.vy <= 0 && p.spd > 52 && !B.bounced) {
      B.vy = 13 + p.spd * 0.08; B.y = 0.08; B.airT = 0; B.bounced = true; Aud.whoosh(0.65); addTrauma(0.1); flash(_v.set(p.pos.x, g + 0.6, p.pos.z), ORANGE, 10, 0.16);
    }
    if (B.pg != null && B.y <= 0 && B.pg - g > 1.6) { B.y = B.pg - g; B.vy = Math.max(B.vy, 0.1); B.airT = 0; } // walked off a terrace
    if (B.y > 0 || B.vy > 0) { B.vy -= BIKE_G * dt; B.y += B.vy * dt; B.airT = (B.airT || 0) + dt;
      if (B.y <= 0 && B.vy <= 0) { if ((B.airT || 0) > 0.65) { const sc = Math.round(28 + B.airT * 55); addScore(sc); showMsg('AIR TIME', '+' + sc, 0.8); Aud.gate(); }
        B.y = 0; B.vy = 0; B.bounced = false; B.airT = 0; } }
    p.pos.y = g + BIKE_H + Math.max(0, B.y); B.pg = g;
    p.q.setFromEuler(new THREE.Euler(slope * (B.y > 0.4 ? 0.25 : 1), vyaw, 0, 'YXZ')); if (B.mode === 'toBike' && B.t >= BIKE_DUR) { B.mode = 'bike'; B.t = 0; }
    const hA = H(p.pos.x + fx * 9, p.pos.z + fz * 9); const aheadPad = TRACK.height(p.pos.x + fx * 6, p.pos.z + fz * 6) > 0.2;
    if (B.y <= 0 && !aheadPad && (hA - g > 3.6 || !bikeGroundOK(p.pos.x + fx * 4, p.pos.z + fz * 4))) { if (bikeJump(p, true)) showMsg('TERRAIN', 'AUTO-LIFT', 0.8); } }
  p.vel.set(fx, B.mode === 'toAir' || B.y > 0 ? B.vy : 0, fz).multiplyScalar(1); p.vel.x = fx * p.spd; p.vel.z = fz * p.spd;
  B.wheel += p.spd * dt / 1.27;
  const by = B.yaw + B.slip, bx = -Math.sin(by), bz = -Math.cos(by);
  if (B.mode !== 'toAir' && B.trailOn !== false) { const ex = p.pos.x - bx * 5.55 * BIKE_SC, ez = p.pos.z - bz * 5.55 * BIKE_SC; BTRAIL.feed(ex, (B.y > 0.3 ? p.pos.y - BIKE_H : H(ex, ez)) + 0.14, ez, p.spd, p.boosting || B.drift); }
  else if (B.trailOn === false && BTRAIL.R.n) BTRAIL.clear();
  if (B.drift && B.y <= 0) { B.spT = (B.spT || 0) - dt; if (B.spT <= 0) { B.spT = qKey === 'low' ? 0.07 : 0.032; const rx = p.pos.x - bx * 2.75 * BIKE_SC, rz = p.pos.z - bz * 2.75 * BIKE_SC, sx = -bz * B.side, sz = bx * B.side;
      _dv.set(rx + sx * 0.6, H(rx, rz) + 0.25, rz + sz * 0.6);
      const col = DRIFT_COL[B.lv || 0];
      for (let i = 0, n = qKey === 'low' ? 2 : 3; i < n; i++) spawnP(_dv, _v2.set(p.vel.x * 0.92 + sx * (3 + Math.random() * 7), 1.5 + Math.random() * 4, p.vel.z * 0.92 + sz * (3 + Math.random() * 7)), col, 0.1 + Math.random() * 0.14, 0.22 + Math.random() * 0.18, 14); } }
}

// visuals: morph between jet (m=0) and bike (m=1), spinning wheels, lean, glow pool, swap flash
function bikeVisual(p, dt) { const B = p.bk; if (!B) return; const bm = bikeMesh(); const ud = bm.userData;
  const m = B.mode === 'toBike' ? smooth01(B.t / BIKE_DUR) : B.mode === 'toAir' ? 1 - smooth01(B.t / BIKE_DUR) : B.mode === 'bike' ? 1 : 0; B.m = m;
  B.camK += (((B.mode === 'toBike' || B.mode === 'bike') ? 1 : 0) - B.camK) * Math.min(1, dt * (B.mode === 'toAir' || B.mode === 'air' ? 3.2 : 6));
  const base = p.leader ? 1.25 : 1; const jm = smooth01(m / 0.62);
  p.mesh.scale.set(base * (1 - 0.72 * jm), base * (1 - 0.45 * jm), base * (1 - 0.35 * jm)); p.mesh.userData.bikeHide = m > 0.6;
  if (m > 0.6) p.mesh.visible = false;
  if (!B.flashed && ((B.mode === 'toBike' && m > 0.5) || (B.mode === 'toAir' && m < 0.5))) { B.flashed = true; const at = _v.copy(p.pos); flash(at, CYAN, 8, 0.16); sparks(at, CYAN, qKey === 'low' ? 12 : 22, 22); { const gy = H(at.x, at.z) + 0.3, N = qKey === 'low' ? 18 : 30; for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2; spawnP(_v2.set(at.x, gy, at.z), _w.set(Math.cos(a) * 34, 1.5, Math.sin(a) * 34), CYAN, 0.45, 0.4, 0, 2); } } CINE.hitFlash(0.16); }
  if (m <= 0.36) { bm.visible = false; return; }
  const k = smooth01((m - 0.36) / 0.64); bm.visible = true;
  const gy = p.pos.y - BIKE_H; bm.position.set(p.pos.x, gy, p.pos.z); bm.rotation.set(0, 0, 0); bm.quaternion.copy(p.q); bm.rotateY((B.slip || 0) * 0.5); bm.rotateZ(B.lean * k);
  bm.scale.setScalar(BIKE_SC * (0.55 + 0.45 * k));
  for (const w of ud.wheels) { w.piv.rotation.z = (1 - k) * Math.PI / 2; w.piv.scale.setScalar(0.25 + 0.75 * k); w.w.rotation.x = -B.wheel; }
  for (const b of ud.blades) { b.piv.rotation.z = -b.sd * (1 - k) * 1.42; b.piv.position.x = b.sd * (0.92 + 1.35 * (1 - k)); }
  for (const f of ud.fold) f.scale.set(1, 1, 0.6 + 0.4 * k);
  ud.rider.scale.set(1, Math.max(0.01, smooth01((k - 0.35) / 0.65)), 1); for (const s of ud.eng) s.material.opacity = (0.45 + 0.4 * (p.boosting ? 1 : 0)) * k;
  ud.fin.scale.y = k; ud.pool.visible = true; ud.pool.material.opacity = 0.85 * k * clamp(1 - (gy - H(p.pos.x, p.pos.z)) / 8, 0, 1);
  if (ud.pool.material.color) { const lv = B.drift ? (B.lv || 0) : (B.dbT > 0 ? 2 : 0); const c = DRIFT_COL[lv] || DRIFT_COL[0]; if (B.drift || B.dbT > 0) ud.pool.material.color.setRGB(c.r, c.g, c.b); else ud.pool.material.color.setRGB(0.2, 0.85, 1); }
  // bike is hidden in rider (cockpit) view
  if (camBlend > 0.55 && B.mode === 'bike') bm.visible = false;
}
// light-wall vs ground cycles (orange team) and low-flying enemy craft
function bikeTrailHits() { const p = player; if (!trailOn() || !BTRAIL.R.n) return;
  if (CY.on) for (const cy of CY.list) { if (!cy.alive || cy.team !== 1) continue; const [dx, dz] = CY_DIRS[cy.d]; const h = BTRAIL.near(cy.x + dx * 2.2, cy.z + dz * 2.2, 0.1, 0.1);
    if (h && h.d2 < 1.7 * 1.7) { BTRAIL.breakAt(h.i); cyDerez(cy, p); if (p && p.alive) showMsg('LIGHT WALL', 'CYCLE DEREZZED · +150', 1.0); } }
  for (const o of planes) { if (!o.alive || o.team === 0 || o.type === 'gate' || o.chase || o.parked) continue; const gy = H(o.pos.x, o.pos.z); if (o.pos.y - gy > BTRAIL.HGT + o.radius) continue;
    const h = BTRAIL.near(o.pos.x, o.pos.z, 0.2, o.pos.y); if (!h || h.d2 > (o.radius * 0.6 + 1.2) ** 2) continue; BTRAIL.breakAt(h.i); const at = new THREE.Vector3(h.x, gy + 1.5, h.z); flash(at, CYAN, 20, 0.2); sparks(at, CYAN, 16, 30);
    if (o.variant !== 'carrier') { sfxWallDerez(1, 0); ebBoom(o.pos.clone(), o.vel ? o.vel.clone().multiplyScalar(0.5) : new THREE.Vector3(), true); o.hp = 0; game.trailKill = true; o.kill(p, false); game.trailKill = false; showMsg('TRAIL KILL', ((ENEMY[o.type] && ENEMY[o.type].name) || 'ENEMY') + ' DEREZZED', 0.9); } else { sfxWallHit(1, 0); hitPlane(o, { dmg: o.maxHp * 0.35, owner: p }, o.pos.clone()); } } }

// v23: every N player kills restore a slice of integrity + reboot a downed shield. Not a full heal — can't out-repair a beating.
const REPAIR = { n: 0, need: 5, amt: 22, flash: 0 };
function noteKill(why, info) { const p = player; if (!p || !p.alive || game.state !== 'play') return; PROG.runApi.kill((info && info.type) || (why === 'turret' || why === 'cycle' ? why : (why === 'air' || why === 'crash') ? 'def' : 'bike'), { trail: !!(info && info.trail) || why === 'TRAIL' }); REPAIR.n++;
  const fill = $('repairFill'); if (fill) fill.style.width = (100 * Math.min(1, REPAIR.n / REPAIR.need)) + '%';
  if (REPAIR.n < REPAIR.need) return; REPAIR.n = 0; if (fill) fill.style.width = '0%';
  const room = Math.max(0, (p.maxHp || 100) - p.hp);
  const amt = room < 6 ? Math.min(8, room + 8) : Math.min(REPAIR.amt, Math.max(10, room));
  p.hp = Math.min((p.maxHp || 100), p.hp + amt);
  if (SHIELD.broken) { SHIELD.reset(); } // reboot
  SHIELD.hit(p.pos.clone().add(p.upv ? p.upv(_v).multiplyScalar(2) : _v.set(0, 2, 0)));
  flash(p.pos.clone(), CYAN, 16, 0.22); Aud.repair(1); addTrauma(0.08);
  showMsg('REPAIR +' + Math.round(amt), 'SYSTEMS RESTORED', 1.15);
  const w = $('repairWrap'); if (w) { w.classList.add('flash'); setTimeout(() => w.classList.remove('flash'), 400); } REPAIR.flash = 0.6; }
function bikeReset() { BTRAIL.clear(); if (BIKE_MESH) BIKE_MESH.visible = false; document.body.classList.remove('bikeMode'); const b = $('trailBtn'); if (b) { b.classList.add('on'); b.classList.remove('off'); } }
// ======================= v22: roaming enemy light-cycles on the L1 desert + enemy fighters that land & transform =======================
const EB_COL = new THREE.Color(1.45, 0.38, 0.06), EB_DEB = new THREE.Color(0.22, 0.07, 0.02), EB_WHITE = new THREE.Color(1, 0.85, 0.6);
const EB = { on: false, list: [], tpl: null, rib: [], landT: 0, kills: 0, pCd: 0 };
const ebMax = () => qKey === 'low' ? 8 : 10;
const wrapA = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
function ebFlat(x, z) { if (!level || level.idx !== 0) return false; if (Math.abs(x + 150) < 228 && Math.abs(z + 300) < 228) return false; // keep out of the walled arena
  if (Math.hypot(x - level.center[0], z - level.center[1]) > level.bound - 180) return false; return bikeGroundOK(x, z); }
function ebMesh() { if (!EB.tpl) { EB.tpl = makeBike(0xff6a14, { lite: true }); EB.tpl.userData = {}; } const m = EB.tpl.clone(true); bikeRefs(m); m.scale.setScalar(BIKE_SC); m.visible = false; return m; }
function ebRibbon(i) { if (!EB.rib[i]) EB.rib[i] = makeRibbon({ CAP: 64, cap: () => qKey === 'low' ? 28 : qKey === 'med' ? 40 : 52, color: EB_COL, lifeN: 6.5, lifeB: 6.5, mat: BTRAIL.mat }); return EB.rib[i]; }
function ebNew(host) { const b = { mesh: ebMesh(), alive: false, respawn: 0, host: host || null, mode: 'bike', t: 0, x: 0, z: 0, yaw: 0, spd: 65, hp: 14, lean: 0, wheel: 0, steer: 0, avT: 0, avDa: 0, tT: 0, tx: 0, tz: 0, k: 1, px: 0, pz: 0 };
  let i = 0; while (EB.list.some(o => o.ri === i)) i++; b.ri = i; b.trail = ebRibbon(i); b.trail.clear(); b.trail.mesh.visible = true; levelGroup.add(b.mesh); EB.list.push(b); return b; }
function ebClear() { for (const b of EB.list) { b.trail.clear(); if (b.host && b.host.parked) b.host.parked = false; } for (const r of EB.rib) r.clear(); EB.list = []; EB.on = false; }
function ebSetup(idx) { ebClear(); if (idx !== 0) return; EB.on = true; EB.landT = 28; EB.kills = 0; for (let i = 0; i < ebMax(); i++) { const b = ebNew(null); b.respawn = 0.2 + i * 0.25; } }
function ebTarget(b) { const P = player;
  if (TRACK && TRACK.list && Math.random() < 0.22) { const pads = TRACK.list.filter(p => p.kind === 'ramp' || p.kind === 'bounce' || p.kind === 'deck'); if (pads.length) { const p = pads[(Math.random() * pads.length) | 0]; if (ebFlat(p.x, p.z) || TRACK.height(p.x, p.z) > 0.2) { b.tx = p.x; b.tz = p.z; b.tT = 7 + Math.random() * 5; return; } } }
  for (let k = 0; k < 24; k++) { let a = Math.random() * Math.PI * 2, r = 300 + Math.random() * 700, ox = b.x, oz = b.z;
    if (P && Math.random() < 0.7) { ox = P.pos.x; oz = P.pos.z; r = 80 + Math.random() * 520; }
    const x = ox + Math.sin(a) * r, z = oz + Math.cos(a) * r; if (ebFlat(x, z)) { b.tx = x; b.tz = z; b.tT = 8 + Math.random() * 8; return; } } b.tx = b.x - Math.sin(b.yaw) * 300; b.tz = b.z - Math.cos(b.yaw) * 300; b.tT = 4; }
function ebSpawn(b) { const P = player; const cx = P ? P.pos.x : level.center[0], cz = P ? P.pos.z : level.center[1];
  for (let k = 0; k < 40; k++) { const a = Math.random() * Math.PI * 2, r = 260 + Math.random() * 1150, x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r;
    if (!ebFlat(x, z) || !ebFlat(x + 20, z) || !ebFlat(x, z + 20)) continue; if (EB.list.some(o => o !== b && o.alive && Math.hypot(o.x - x, o.z - z) < 90)) continue;
    Object.assign(b, { x, z, px: x, pz: z, yaw: Math.random() * Math.PI * 2, spd: 58 + Math.random() * 24, hp: 14, alive: true, mode: 'bike', k: 1, lean: 0, avT: 0, safeT: game.time + 1.8 }); b.trail.clear(); ebTarget(b); b.mesh.visible = true; return true; }
  b.respawn = 1.5; return false; }
function ebRay(x, z, yaw, d) { const fx = -Math.sin(yaw), fz = -Math.cos(yaw); return ebFlat(x + fx * d * 0.5, z + fz * d * 0.5) && ebFlat(x + fx * d, z + fz * d); }
function ebWallAhead(b, x, z, yaw, d) { const fx = -Math.sin(yaw), fz = -Math.cos(yaw); const pts = [[x + fx * d, z + fz * d], [x + fx * d * 0.5, z + fz * d * 0.5]]; const hit = (tr, g) => { if (!tr || !tr.R.n) return false; for (const [px, pz] of pts) { const h = tr.near(px, pz, g, null); if (h && h.d2 < 49) return true; } return false; }; if (trailOn() && hit(BTRAIL, 0.25)) return true; for (const o of EB.list) if (o.alive && o.trail && hit(o.trail, o === b ? 0.9 : 0.55)) return true; return false; }
function ebPath(b, x, z, yaw, d) { return ebRay(x, z, yaw, d) && !ebWallAhead(b, x, z, yaw, d); }
// visual morph for hosted bikes (k: 0 = jet, 1 = bike)
function ebPose(b) { const m = b.mesh, ud = m.userData, k = b.k; const gy = H(b.x, b.z); m.position.set(b.x, gy + (b.y || 0), b.z); m.rotation.set(0, b.yaw, 0);
  const hF = H(b.x - Math.sin(b.yaw) * 3, b.z - Math.cos(b.yaw) * 3), hB = H(b.x + Math.sin(b.yaw) * 3, b.z + Math.cos(b.yaw) * 3); m.rotateX(Math.atan2(hF - hB, 6)); m.rotateZ(b.lean * k);
  m.scale.setScalar(BIKE_SC * (0.55 + 0.45 * k)); for (const w of ud.wheels) { w.piv.rotation.z = (1 - k) * Math.PI / 2; w.piv.scale.setScalar(0.25 + 0.75 * k); w.w.rotation.x = -b.wheel; }
  for (const bl of ud.blades) { bl.piv.rotation.z = -bl.sd * (1 - k) * 1.42; bl.piv.position.x = bl.sd * (0.92 + 1.35 * (1 - k)); }
  if (ud.rider) ud.rider.scale.set(1, Math.max(0.01, smooth01((k - 0.35) / 0.65)), 1); if (ud.fin) ud.fin.scale.y = Math.max(0.01, k); }
function ebBoom(at, vel, big) { // dramatic break-up: core flash, hot sparks, flat floor shockwave, heavy debris chunks with gravity
  const lo = QS.name === 'LOW'; flash(at, EB_COL, big ? 20 : 16, 0.3); flash(at, EB_WHITE, 6, 0.1); sparks(at, ORANGE, lo ? 22 : 40, 40);
  const gy = H(at.x, at.z) + 0.4; for (let i = 0, n = lo ? 16 : 30; i < n; i++) { const a = i / n * Math.PI * 2; spawnP(_v.set(at.x, gy, at.z), _v2.set(Math.cos(a) * 46, 0.6, Math.sin(a) * 46).addScaledVector(vel, 0.3), EB_COL, 0.42, 0.55, 0, 2); }
  for (let i = 0, n = lo ? 6 : 12; i < n; i++) spawnP(at, _v2.set((Math.random() - 0.5) * 26, 10 + Math.random() * 18, (Math.random() - 0.5) * 26).addScaledVector(vel, 0.45), Math.random() < 0.3 ? EB_DEB : EB_COL, 0.6 + Math.random() * 0.9, 1.8 + Math.random() * 1.2, 26, 7);
  const a = audioPos(at); if (a.vol > 0.03) Aud.explode(Math.max(0.35, a.vol), a.pan, big); const d = at.distanceTo(camera.position); addTrauma(clamp(0.5 - d / 500, 0, 0.45)); }
function ebKill(b, by, how) { if (!b.alive) return; b.alive = false; const fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw); const at = new THREE.Vector3(b.x, H(b.x, b.z) + 1.9, b.z), vel = new THREE.Vector3(fx * b.spd, 0, fz * b.spd);
  b.mesh.updateMatrixWorld(true); shatter(b.mesh, ORANGE, Math.round(SHN() * 0.75), vel, { vox: 0.42, axis: 'z', sweep: 0.18, burst: 16, grav: 14 }); b.mesh.visible = false; ebBoom(at, vel, how === 'TRAIL');
  b.trail.cut(); b.respawn = how === 'CLASH' ? 7 + Math.random() * 3 : 6 + Math.random() * 4;
  if (how === 'CLASH') { if (player && player.alive && Math.hypot(player.pos.x - b.x, player.pos.z - b.z) < 700) { addScore(50); showMsg('TRAIL CLASH', '+50', 0.8); } }
  else if (by === player && player) { addScore(200); EB.kills++; game.hitMarker = 0.15; juice('kill', { at, color: EB_COL, fromPlayer: true, big: how === 'TRAIL' }); showMsg(how === 'TRAIL' ? 'TRAIL KILL' : how === 'RAM' ? 'RAMMED' : 'LIGHT-CYCLE DESTROYED', '+200', 1.1); if (!b.host) noteKill(how || 'bike'); }
  if (b.host) { const h = b.host; h.parked = false; h.pos.copy(at); h.mesh.position.copy(at); h.mesh.visible = false; if (h.alive) { h.hp = 0; h.kill(by === player ? player : null, false); } b.dead = true; } }
function ebHitBullet(bl, start, seg) { for (const b of EB.list) { if (!b.alive || b.mode === 'land') continue; if (segSphere(start, seg, _a3.set(b.x, H(b.x, b.z) + 1.8, b.z), 3.8) >= 0) { bl.life = 0; b.hp -= bl.dmg; sparks(_a3, ORANGE, 10, 20); flash(_a3, FEEL_W, 8, 0.08);
      if (bl.owner === player) { game.hitMarker = 0.12; game.stats.hits++; juice('hit', { at: _a3, color: ORANGE, dmg: bl.dmg, fromPlayer: true }); } if (b.hp <= 0) ebKill(b, bl.owner, 'GUN'); return true; } } return false; }
// an enemy fighter glides down to a flat patch, folds into a light-cycle, rides, then jumps and becomes a fighter again
function ebTryLand() { const P = player; if (!P || !P.alive) return; if (EB.list.filter(b => b.host).length >= 2) return;
  const C = planes.filter(o => o.alive && o.team === 1 && !o.parked && !o.chase && !o.leader && (o.type === 'interceptor' || o.type === 'sniper') && o.pos.distanceTo(P.pos) > 260 && o.pos.distanceTo(P.pos) < 2400 && o.pos.y < 700);
  if (!C.length) return 'nocand'; const o = C[Math.floor(Math.random() * C.length)]; const f = o.fwd(_v).setY(0); if (f.lengthSq() < 1e-4) f.set(0, 0, -1); f.normalize();
  let spot = null; for (const d of [260, 340, 200, 420, 160]) for (const s of [0, 0.5, -0.5, 1, -1]) { if (spot) break; const c = Math.cos(s), sn = Math.sin(s); const dx = f.x * c - f.z * sn, dz = f.x * sn + f.z * c; const x = o.pos.x + dx * d, z = o.pos.z + dz * d; if (ebFlat(x, z) && ebRay(x, z, Math.atan2(-dx, -dz), 60)) spot = { x, z, yaw: Math.atan2(-dx, -dz) }; }
  if (!spot) return 'nospot'; o.parked = 'land'; o._sc0 = o.mesh.scale.x; const b = ebNew(o); Object.assign(b, { alive: true, mode: 'land', t: 0, from: o.pos.clone(), x: spot.x, z: spot.z, yaw: spot.yaw, spd: Math.max(70, (o.spd || 90) * 0.7), hp: 16, k: 0, ride: 16 + Math.random() * 14 }); ebTarget(b); }
function ebUpdate(dt) { if (!EB.on) return; const P = player, t = game.time; const lo = QS.name === 'LOW';
  EB.landT -= dt; if (EB.landT <= 0) { EB.landT = 18 + Math.random() * 14; ebTryLand(); }
  for (const b of EB.list) {
    if (b.host && !b.host.alive && !b.dead) { if (b.alive) { b.alive = false; b.mesh.visible = false; ebBoom(new THREE.Vector3(b.x, H(b.x, b.z) + 2, b.z), new THREE.Vector3(), false); } b.dead = true; b.trail.cut(); }
    if (b.dead) continue;
    if (!b.alive) { if (b.host) continue; b.respawn -= dt; if (b.respawn <= 0) ebSpawn(b); continue; }
    const h = b.host;
    if (b.mode === 'land') { b.t += dt; const D = 3.0, u = clamp(b.t / D, 0, 1), e = u * u * (3 - 2 * u); const gy = H(b.x, b.z) + BIKE_H;
      const fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw); const mid = _v.set(b.x - fx * 160, gy + 30, b.z - fz * 160);
      const p0 = b.from, q = new THREE.Vector3().copy(p0).multiplyScalar((1 - e) * (1 - e)).addScaledVector(mid, 2 * e * (1 - e)).add(_v2.set(b.x, gy, b.z).multiplyScalar(e * e));
      const dir = q.clone().sub(h.pos); if (dir.lengthSq() > 1e-4) { _m4.lookAt(_v2.set(0, 0, 0), dir.normalize().negate(), _up); h.q.setFromRotationMatrix(_m4); }
      h.pos.copy(q); h.mesh.position.copy(q); h.mesh.quaternion.copy(h.q); h.mesh.visible = true; b.mesh.visible = false;
      if (u >= 1) { b.mode = 'toBike'; b.t = 0; const at = new THREE.Vector3(b.x, gy - 1, b.z); flash(at, EB_COL, 18, 0.25); sparks(at, ORANGE, 18, 22);
        for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2; spawnP(_v.set(b.x, gy - BIKE_H + 0.3, b.z), _v2.set(Math.cos(a) * 30, 0.4, Math.sin(a) * 30), EB_COL, 0.35, 0.45, 0, 2); }
        if (h.pos.distanceTo(camera.position) < 600) Aud.transform(true); }
      continue; }
    if (b.mode === 'toBike' || b.mode === 'toAir') { b.t += dt; const u = clamp(b.t / BIKE_DUR, 0, 1); b.k = b.mode === 'toBike' ? smooth01(u) : 1 - smooth01(u);
      if (h) { const jm = smooth01(b.k / 0.62), s0 = h._sc0 || 1; h.mesh.scale.set(s0 * (1 - 0.72 * jm), s0 * (1 - 0.45 * jm), s0 * (1 - 0.35 * jm)); h.mesh.visible = b.k < 0.6; h.pos.set(b.x, H(b.x, b.z) + BIKE_H + (b.y || 0), b.z); h.mesh.position.copy(h.pos); h.q.setFromEuler(new THREE.Euler(b.mode === 'toAir' ? 0.4 * u : 0, b.yaw, 0, 'YXZ')); h.mesh.quaternion.copy(h.q); }
      b.mesh.visible = b.k > 0.36;
      if (b.mode === 'toAir') { b.vy = (b.vy ?? 21) - BIKE_G * dt; b.y = Math.max(0, (b.y || 0) + b.vy * dt); }
      if (u >= 1) { if (b.mode === 'toBike') { b.mode = 'bike'; h.parked = 'bike'; h.mesh.visible = false; b.k = 1; }
        else { // back to a fighter
          h.parked = false; h.mesh.scale.setScalar(h._sc0 || 1); h.mesh.visible = true; h.pos.set(b.x, H(b.x, b.z) + BIKE_H + (b.y || 0) + 2, b.z); h.q.setFromEuler(new THREE.Euler(0.45, b.yaw, 0, 'YXZ')); h.spd = Math.max(h.spd || 0, 110);
          if (h.vel) h.vel.copy(h.fwd(_v)).multiplyScalar(h.spd); if (h._pp) h._pp.copy(h.pos); b.alive = false; b.dead = true; b.mesh.visible = false; b.trail.cut(); continue; } }
    }
    // --- ride (also during the transforms, slower) ---
    const ride = b.mode === 'bike' ? 1 : 0.5;
    b.tT -= dt; if (b.tT <= 0 || Math.hypot(b.tx - b.x, b.tz - b.z) < 70) ebTarget(b);
    if (P && P.alive && Math.hypot(P.pos.x - b.x, P.pos.z - b.z) > 1800 && !h) { b.alive = false; b.mesh.visible = false; b.trail.cut(); b.respawn = 0.5; continue; }
    const want = Math.atan2(-(b.tx - b.x), -(b.tz - b.z)); let da = wrapA(want - b.yaw);
    b.avT -= dt; if (b.avT <= 0) { b.avT = 0.22; b.avDa = null; if (!ebPath(b, b.x, b.z, b.yaw, 34)) { for (const c of (da >= 0 ? [0.5, -0.5, 1.0, -1.0, 1.6, -1.6, 2.4, -2.4] : [-0.5, 0.5, -1.0, 1.0, -1.6, 1.6, -2.4, 2.4])) if (ebPath(b, b.x, b.z, b.yaw + c, 34)) { b.avDa = c; break; } if (b.avDa === null) b.avDa = 2.6; } }
    if (b.avDa != null) da = b.avDa;
    const st = clamp(da * 1.6, -1, 1); b.steer += (st - b.steer) * Math.min(1, dt * 6); b.yaw = wrapA(b.yaw + b.steer * 1.45 * dt);
    b.lean += (b.steer * -0.4 - b.lean) * Math.min(1, dt * 6);
    const fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw); const sp = b.spd * ride * (b.avDa != null ? 0.75 : 1); const nx = b.x + fx * sp * dt, nz = b.z + fz * sp * dt;
    b.px = b.x; b.pz = b.z; const ok = ebFlat(nx, nz) || TRACK.height(nx, nz) > 0.2; if (ok) { b.x = nx; b.z = nz; } else { b.yaw += 2.6 * dt; }
    // hop: trampolines and dropping off a terrace
    b.y = b.y || 0; b.vy = b.vy || 0; const gh = H(b.x, b.z);
    if (b.mode === 'bike' && TRACK.bounce(b.x, b.z) && b.y <= 0 && b.vy <= 0 && !b.bounced && sp > 50) { b.vy = 12 + sp * 0.06; b.y = 0.08; b.bounced = true; }
    if (b.pg != null && b.y <= 0 && b.pg - gh > 1.6) { b.y = b.pg - gh; b.vy = Math.max(b.vy, 0.1); }
    if (b.y > 0 || b.vy > 0) { b.vy -= BIKE_G * dt; b.y += b.vy * dt; if (b.y <= 0 && b.vy <= 0) { b.y = 0; b.vy = 0; b.bounced = false; } }
    b.pg = gh;
    b.wheel += sp * dt / 1.27 / BIKE_SC;
    if (b.mode !== 'toAir') { const ex = b.x - fx * 5.55 * BIKE_SC, ez = b.z - fz * 5.55 * BIKE_SC; b.trail.feed(ex, (b.y > 0.3 ? gh + b.y : gh) + 0.14, ez, sp, false); }
    if (h) { h.pos.set(b.x, H(b.x, b.z) + BIKE_H + (b.y || 0), b.z); if (b.mode === 'bike') { b.ride -= dt; if (b.ride <= 0 || (P && P.alive && P.pos.y - H(P.pos.x, P.pos.z) > 60 && b.ride < 8 && Math.random() < dt * 0.3)) { b.mode = 'toAir'; b.t = 0; b.vy = 21; b.y = 0; b.trail.cut(); if (h.pos.distanceTo(camera.position) < 600) { Aud.transform(false); Aud.whoosh(0.5); } } } }
    ebPose(b);
    // --- collisions ---
    if (!P || !P.alive) continue; const gy = H(b.x, b.z);
    if (trailOn() && BTRAIL.R.n) { const hh = BTRAIL.near(b.x + fx * 3, b.z + fz * 3, 0.12, gh + (b.y || 0)); if (hh && hh.d2 < 2.1 * 2.1) { BTRAIL.breakAt(hh.i); ebKill(b, P, 'TRAIL'); continue; } }
    const rp = WALL.owners.get(P); if (rp && rp.n > 1) { const A = { x: b.px, y: gy + 1.6, z: b.pz }, B = { x: b.x + fx * 2.5, y: gy + 1.6, z: b.z + fz * 2.5 }; const hw = WALL.hit(rp, A, B, 2.2, 2.4, 0.3); if (hw) { ebKill(b, P, 'TRAIL'); continue; } }
    if ((b.y || 0) <= 0.35 && t > (b.safeT || 0) && t > (EB.ffCd || 0)) { let clashed = false; for (const o of EB.list) { if (o === b || !o.alive || !o.trail || !o.trail.R.n) continue; const hh = o.trail.near(b.x + fx * 3, b.z + fz * 3, 0.18, gh + (b.y || 0)); if (hh && hh.d2 < 2.1 * 2.1) { o.trail.breakAt(hh.i); EB.ffCd = t + 0.55; ebKill(b, null, 'CLASH'); clashed = true; break; } } if (clashed) continue; }
    const pg = P.pos.y - H(P.pos.x, P.pos.z); if (pg < 6 && Math.hypot(P.pos.x - b.x, P.pos.z - b.z) < 6.5) { ebKill(b, P, 'RAM'); if (!GOD) { P.hp -= 6; if (P.hp <= 0) { P.kill(null, true); continue; } } SHIELD.hit(_v.set(b.x, gy + 2, b.z)); addTrauma(0.4); continue; }
  }
  // the player touching an enemy light-wall (own walls never hurt the player)
  if (P && P.alive && t > EB.pCd && P.pos.y - H(P.pos.x, P.pos.z) < 4.2) { const pf = P.fwd(_v); for (const b of EB.list) { if (!b.trail.R.n) continue; const hh = b.trail.near(P.pos.x + pf.x * 2.5, P.pos.z + pf.z * 2.5, 0.25, P.pos.y);
      if (hh && hh.d2 < 1.7 * 1.7) { EB.pCd = t + 0.9; b.trail.breakAt(hh.i); const at = new THREE.Vector3(hh.x, hh.y + 1.4, hh.z); flash(at, EB_COL, 18, 0.2); sparks(at, ORANGE, 16, 26); sfxWallHit(1, 0); SHIELD.hit(at); addTrauma(0.4); vignette(0.5);
        if (!GOD) { P.hp -= 10; if (P.hp <= 0) { P.kill(null, true); break; } } showMsg('ENEMY LIGHT WALL', 'JUMP OVER IT', 0.9, true); break; } } }
  EB.list = EB.list.filter(b => { if (b.dead && b.host) { levelGroup.remove(b.mesh); b.trail.cut(); return false; } return true; });
  for (const r of EB.rib) if (r) r.update(dt); // v27: enemy ribbons were fed but never built into the mesh — trails were collision-only
}

class Plane {
  constructor(opts) {
    Object.assign(this, { team: 1, isPlayer: false, hp: 60, maxHp: 60, dmg: 4, fireRate: 9, maxSpd: 95, minSpd: 38, radius: 7, name: 'DRONE', leader: false, turnK: 0.8 }, opts);
    this.pos = opts.pos.clone(); this.q = new THREE.Quaternion(); if (opts.yaw) this.q.setFromAxisAngle(_up, opts.yaw);
    this.vel = new THREE.Vector3(); this.spd = opts.spd ?? 70; this.throttle = opts.throttle ?? 0.7; this.alive = true; this.fireCd = 0; this.gunSide = 0;
    this.in = { bank: 0, pitch: 0, yaw: 0, fire: false, boost: false }; this.boost = 1; this.boosting = false; this.boostCd = 0; this.grounded = !!opts.grounded; this.gPitch = 0; this.hitT = 0; this.kickT = 0; this.kickSide = 0;
    this.type = this.team === 0 ? 'player' : (opts.type || 'interceptor');
    if (this.type !== 'player') { const E = ENEMY[opts.variant === 'carrier' ? 'carrier' : this.type]; if (!opts.noScale) { this.hp *= E.hp; this.maxHp *= E.hp; this.maxSpd *= E.spd; this.turnK *= E.turn; this.radius = opts.radius || E.radius; } if (!opts.name) this.name = E.name; this.tipX = E.tip; }
    this.mesh = this.type === 'player' ? makeJet(0x5ff4ff, this.leader ? 1.25 : 1) : makeEnemy(this.type, opts.variant); scene.add(this.mesh);
    const tc = this.team === 0 ? CYAN : ORANGE; this.trails = this.type === 'gate' ? [] : [new Trail(tc), new Trail(tc)];
    this.muzzle = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, color: tc.clone().multiplyScalar(4), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }));
    this.muzzle.scale.setScalar(0); scene.add(this.muzzle);
    this.ai = { mode: 'attack', t: 0, jink: 0, jb: 0, jp: 0 }; this.ceilK = 0; this.man = null; this.evadeT = 0;
    planes.push(this); this.syncMesh();
  }
  fwd(out = new THREE.Vector3()) { return out.set(0, 0, -1).applyQuaternion(this.q); }
  right(out = new THREE.Vector3()) { return out.set(1, 0, 0).applyQuaternion(this.q); }
  upv(out = new THREE.Vector3()) { return out.set(0, 1, 0).applyQuaternion(this.q); }
  bankAngle() { const r = this.right(_v), u = this.upv(_v2); return Math.atan2(-r.y, u.y); }
  step(dt) {
    if (!this.alive) return;
    if (this.type === 'gate') { if (this.variant === 'boss') BOSS.step(this, dt); /* v32 boss */ else if (this.variant === 'carrier') stepCarrier(this, dt); else stepGate(this, dt); return; }
    const I = this.in;
    const wasBoost = this.boosting; this.boosting = !!(I.boost && this.boost > 0.03 && !this.grounded);
    { if (this.boosting) { this.boost = Math.max(0, this.boost - (this.boostDrain ?? 0.28) * dt); this.boostCd = 1.2; } else { this.boostCd -= dt; if (this.boostCd <= 0) this.boost = Math.min(1, this.boost + (this.boostRegen ?? 0.16) * dt); } if (this.isPlayer && this.boosting && !wasBoost) { Aud.boost(); addTrauma(0.25); } }
    const tgtSpd = (this.minSpd + (this.maxSpd - this.minSpd) * this.throttle) * (this.boosting ? (this.isPlayer ? 1.45 : 1.3) : 1);
    if (this.isPlayer && bikeOn(this)) bikeStep(this, dt);
    else if (this.grounded) {
      this.spd = Math.min(tgtSpd, this.spd + (tgtSpd > this.spd ? 18 : -25) * dt); if (this.throttle < .05) this.spd = Math.max(0, this.spd - 20 * dt);
      const canLift = this.spd > 52; if (canLift) this.gPitch = clamp(this.gPitch + I.pitch * 0.6 * dt, 0, 0.3); else this.gPitch = Math.max(0, this.gPitch - dt);
      const yaw = new THREE.Euler().setFromQuaternion(this.q, 'YXZ').y + (-I.bank * 0.4 * dt) * (this.spd > 3 ? 1 : 0);
      this.q.setFromEuler(new THREE.Euler(this.gPitch, yaw, 0, 'YXZ'));
      this.fwd(this.vel).multiplyScalar(this.spd); this.pos.addScaledVector(this.vel, dt);
      this.pos.y = H(this.pos.x, this.pos.z) + 1.4 + this.gPitch * 4;
      if (this.gPitch > 0.12) { this.grounded = false; this.onTakeoff && this.onTakeoff(); Aud.whoosh(); }
    } else {
      // arcade flight: stick sets target bank, pitch rate, bank induces turn
      if (this.isPlayer) this.rotPlayer(dt, I); else {
      const bank = this.bankAngle(); const stall = this.spd < this.minSpd + 15 && this.fwd(_v).y > 0.15; const tb = stall ? 0 : clamp(I.bank, -1, 1) * 1.25;
      let err = tb - bank; if (err > Math.PI) err -= 2 * Math.PI; if (err < -Math.PI) err += 2 * Math.PI;
      const rollRate = clamp(err * 4.5, -3.2, 3.2);
      this.q.multiply(_q.setFromAxisAngle(_z, -rollRate * dt)); if (this.rollT > 0) { this.rollT -= dt; this.q.multiply(_q.setFromAxisAngle(_z, this.rollDir * 9.5 * dt)); }
      let pr = clamp(I.pitch, -1, 1); const fy0 = this.fwd(_v).y, uy0 = Math.sign(this.upv(_v2).y) || 1;
      if (this.spd < this.minSpd + 15 && fy0 > 0.15) pr = Math.min(pr * uy0, -0.7) * uy0;
      if (fy0 > 0.85) pr = Math.min(pr * uy0, (0.85 - fy0) * 6) * uy0; if (fy0 < -0.85) pr = Math.max(pr * uy0, (-0.85 - fy0) * 6) * uy0;
      this.q.multiply(_q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), pr * 1.25 * dt));
      this.q.multiply(_q.setFromAxisAngle(_up, -I.yaw * 0.5 * dt));
      const turn = -Math.sin(this.bankAngle()) * this.turnK * Math.max(0, this.upv(_v).y) * dt;
      this.q.premultiply(_q.setFromAxisAngle(_up, turn)); this.q.normalize(); }
      const f = this.fwd(_v);
      this.spd += ((tgtSpd * (this.isPlayer ? 1 - 0.45 * this.ceilK : 1) - this.spd) * (this.boosting ? 1.2 : 0.4) - f.y * 9.8 * (this.isPlayer ? 0.8 : 0.9)) * dt;
      if (this.isPlayer && !this.grounded) this.spd -= (Math.abs(this.bv || 0) * 0.6 + Math.abs(this.pv || 0) * 0.8 + (this.knifeK || 0) * 3.0) * dt;
      if (this.man && this.spd < 62) this.spd = Math.min(62, this.spd + 30 * dt); this.spd = clamp(this.spd, this.minSpd, this.maxSpd * 1.55);
      this.vel.copy(f).multiplyScalar(this.spd); this.pos.addScaledVector(this.vel, dt);
      if (this.chase) chaseFix(this, dt); else if (CITYRUN && cityCollide(this)) return;
      if (this.pos.y < H(this.pos.x, this.pos.z) + 1.6) { if (!(this.isPlayer && bikeTryLand(this))) { this.crash(); return; } }
    }
    // guns
    this.fireCd -= dt; this.muzzle.scale.setScalar(Math.max(0, this.muzzle.scale.x - dt * 40));
    if (I.fire && this.fireCd <= 0 && !this.grounded) {
      this.fireCd = 1 / this.fireRate; this.gunSide ^= 1; const sd = this.gunSide ? 1 : -1;
      const gp = new THREE.Vector3(sd * 1.6, 0, -3).applyQuaternion(this.q).add(this.pos);
      const dir = this.aimDir ? this.aimDir.clone() : this.fwd();
      const spread = this.spread || 0.006; dir.x += (Math.random() - .5) * spread; dir.y += (Math.random() - .5) * spread; dir.z += (Math.random() - .5) * spread; dir.normalize();
      fireBullet(this, gp, dir); if (this.isPlayer) { game.stats.shots++; pulseCock('fire'); addTrauma(0.04); } audioShot(this); this.muzzle.position.copy(gp).addScaledVector(dir, 1.5); this.muzzle.scale.setScalar(4 + Math.random() * 2);
    }
    this.hitT = Math.max(0, this.hitT - dt); this.kickT = Math.max(0, (this.kickT || 0) - dt); this.evadeT = Math.max(0, this.evadeT - dt);
    this.syncMesh(dt);
  }
  syncMesh(dt = 0) {
    this.mesh.position.copy(this.pos); this.mesh.quaternion.copy(this.q);
    if (this.kickT > 0) { const kk = Math.min(1, this.kickT / 0.2); this.mesh.position.addScaledVector(this.fwd(_v), -1.35 * kk); this.mesh.position.addScaledVector(this.right(_v2), -0.4 * (this.kickSide || 0) * kk); this.mesh.quaternion.multiply(_q.setFromAxisAngle(_z, -0.06 * (this.kickSide || 0) * kk)); }
    const fl = this.mesh.userData.flame; fl.scale.set(1, 0.6 + this.throttle * 1.2 + Math.random() * .2, 1);
    animateShip(this, dt, game.time); if (this.type !== 'player') animateEnemy(this, dt, game.time);
    if (this.isPlayer && this.bk) bikeVisual(this, dt);
    if (dt && !(this.isPlayer && bikeOn(this))) { const ud = this.mesh.userData || {}; const tx = ud.tipX || this.tipX || 6.6, ty = ud.tipY || 0.1, tz = ud.tipZ != null ? ud.tipZ : (this.tipX ? 2.0 : 3.45); for (let s = 0; s < this.trails.length; s++) { const tip = _v.set(s ? tx : -tx, ty, tz).multiplyScalar(this.type === 'player' && this.leader ? 1.25 : 1).applyQuaternion(this.q).add(this.pos);
      const sd = s ? 1 : -1; const wv = this.upv(_v2).multiplyScalar(0.8).addScaledVector(this.right(_w), sd * 0.6); this.trails[s].push(tip, wv, 0.2 * (this.leader || this.type === 'gunship' ? 1.25 : 1), dt); this.trails[s].update(); } }
  }
  // ---- player flight: quaternion rate control (no pitch clamps -> full vertical + manual loops), soft ceiling, maneuvers ----
  rotPlayer(dt, I) {
    const f = this.fwd(new THREE.Vector3()), u = this.upv(new THREE.Vector3()), M = this.man;
    if (M && !this.maneuverStep(dt, f)) return;
    const sx = clamp(I.bank, -1, 1), sy = clamp(I.pitch, -1, 1); const steep = Math.abs(f.y);
    // v25: continuous barrel only while ROLL / Q / E is held (LOOP is a loop). Energy bar drains, then it rolls out level.
    { const lh = loopHold, held = lh.on && game.time - lh.t0 > lh.delay; if (!lh.on) W.rollLock = false;
      const want = held && lh.kind === 'roll' && !M && !this.grounded && !W.rollLock && W.loopE > 0 && this.pos.y - H(this.pos.x, this.pos.z) > 28;
      if (held && !W.rollLock && W.loopE <= 0) { W.rollLock = true; showMsg('ROLL ENERGY EMPTY', 'LEVELLING OUT', 1); WSFX.loopWarn(); }
      this.hrK = this.hrK || 0; if (want && this.hrK < 0.05) { Aud.whoosh(0.7); }
      this.hrK += ((want ? 1 : 0) - this.hrK) * (1 - Math.exp(-(want ? 12 : 6) * dt)); if (this.hrK < 0.003) this.hrK = 0;
      if (want) { W.loopE = Math.max(0, W.loopE - dt / 6.5); W.loopIdle = 0; this.hrDir = lh.dir || 1; if (this.hrK > 0.5) this.evadeT = Math.max(this.evadeT, 0.12); } }
    // v23 knife-edge: target bank goes to ~90° with a full stick / lock; auto-level eases back when released; pitching in that pose pulls the nose around the horizon
    const bank = Math.atan2(-this.right(_w).y, this.upv(_v2).y);
    const lock = I.knife || 0; // -1 / 0 / +1
    if (lock) this.knife = lock; else if (Math.abs(sx) < 0.28) this.knife = 0;
    // v25: a normal full stick banks ~73° so body-pitch still yaws tightly (v23). 90° knife only when locked (hold ROLL at ~90°, or a committed hard-stick).
    const wantB = lock ? lock * 1.58 : sx * 1.28;
    const held = Math.abs(sx) > 0.18 || lock;
    const upright = u.y > -0.2 && steep < 0.88; let rollTgt;
    if (upright) { let err = wantB - bank; if (err > Math.PI) err -= 2 * Math.PI; if (err < -Math.PI) err += 2 * Math.PI; const snap = held ? 5.4 : 2.7; rollTgt = clamp(err * snap, -3.6, 3.6); }
    else rollTgt = sx * 2.4;
    // v25: tight rates (v23 authority). A fast follow gives a hint of mass without delaying the turn.
    this.bv = this.bv || 0; this.bvd = this.bvd || 0; this.pv = this.pv || 0; this.pvd = this.pvd || 0; this.slip = this.slip || 0;
    const wn = 26, zc = 0.82;
    this.bvd += (wn * wn * (rollTgt - this.bv) - 2 * zc * wn * this.bvd) * dt; this.bv += this.bvd * dt;
    const pTgt = sy * 1.35;
    this.pvd += (wn * wn * (pTgt - this.pv) - 2 * zc * wn * this.pvd) * dt; this.pv += this.pvd * dt;
    const hk = this.hrK || 0; const rollRate = this.bv * (1 - hk);
    this.q.multiply(_q.setFromAxisAngle(_z, -rollRate * dt));
    if (hk > 0.001) { this.q.multiply(_q.setFromAxisAngle(_z, -(this.hrDir || 1) * 7.6 * hk * dt));
      this.q.premultiply(_q.setFromAxisAngle(_up, -sx * 0.8 * hk * dt)); const pn = _v2.crossVectors(f, _up); if (pn.lengthSq() > 1e-4) { pn.normalize(); this.q.premultiply(_q.setFromAxisAngle(pn, sy * 1.35 * hk * dt)); } }
    this.q.multiply(_q.setFromAxisAngle(_xAx, this.pv * (1 - hk) * dt));
    this.slip += ((-this.bv * 0.05 - I.yaw * 0.5) - this.slip) * (1 - Math.exp(-7 * dt));
    this.q.multiply(_q.setFromAxisAngle(_up, this.slip * dt));
    const b2 = Math.atan2(-this.right(_w).y, this.upv(_v2).y);
    const liftY = _v2.y;
    // v30: stable bank sign so pull/yaw doesn't flip at 0; continuous knife blend
    if (!this._bSign || Math.abs(b2) > 0.12) this._bSign = Math.sign(b2) || this._bSign || 1;
    const knife = clamp((Math.abs(b2) - 0.55) / 0.95, 0, 1);
    // coordinated world-yaw: keep a solid floor at knife-edge so heading still follows the bank
    const turn = -Math.sin(b2) * this.turnK * (0.42 + 0.58 * Math.max(0, liftY)) * dt * (1 - hk);
    const pull = -sy * this._bSign * knife * 1.75 * this.turnK * dt * (1 - hk);
    this.q.premultiply(_q.setFromAxisAngle(_up, turn + pull));
    // v30: when the lift vector points sideways, the nose sags toward the earth.
    // The old horizon-hold (drive fy → 0 while knife and no stick) was "низ не пускається".
    // Pull fights the sag; leave LOOP/ROLL (hk) and modest banks alone.
    if (hk < 0.05) {
      const lost = clamp((1 - Math.max(0, liftY) - 0.45) / 0.55, 0, 1);
      const fy = this.fwd(_w).y;
      const pn = _v2.crossVectors(this.fwd(_f), _up);
      if (pn.lengthSq() > 1e-4) {
        pn.normalize();
        const drop = lost * (0.42 - sy * 0.75);
        if (Math.abs(drop) > 1e-4) this.q.premultiply(_q.setFromAxisAngle(pn, -drop * dt));
        // light cruise damping only when nearly level, never on a knife
        if (knife < 0.18 && Math.abs(sy) < 0.12 && Math.abs(fy) > 0.28) this.q.premultiply(_q.setFromAxisAngle(pn, -fy * 0.3 * (1 - knife) * dt));
      }
    }
    this.knifeK = knife; this.softCeiling(dt); this.q.normalize();
  }
  softCeiling(dt) { // gentle nose-down + thrust fade near the limit instead of a hard clamp
    const L = level; const lim = L.ceiling ? L.ceiling - 25 : (L.maxAlt || 1e9) - 90; const over = this.pos.y - lim; this.ceilK = clamp(over / (L.ceiling ? 50 : 160), 0, 1);
    if (this.ceilK > 0 && !this.man) { const f = this.fwd(_w); if (f.y > -0.35) { const n = _v2.crossVectors(f, _dn); if (n.lengthSq() > 1e-4) { n.normalize(); this.q.premultiply(_q.setFromAxisAngle(n, this.ceilK * 1.1 * dt)); } } } }
  startMan(type, dir = 1) {
    if (!this.alive || this.grounded || bikeOn(this) || this.man || game.state !== 'play') return false; if ((this.manCd || 0) > game.time) return false;
    if (type === 'loop' && this.pos.y - H(this.pos.x, this.pos.z) < 40) { showMsg('TOO LOW', 'CLIMB BEFORE LOOPING', 1); return false; }
    this.man = { type, dir: dir || 1, t: 0, a: 0, k0: 0, phase: 0, side: this.right(new THREE.Vector3()), dur: type === 'roll' ? 0.72 : type === 'loop' ? 3.0 : 1.7 };
    if (type === 'roll') { this.evadeT = 0.8; Aud.whoosh(0.8); breakLocks(this); } else Aud.whoosh(0.55);
    return true; }
  maneuverStep(dt, f) { // returns true when the maneuver ended this frame (normal control resumes)
    const M = this.man; M.t += dt; const e = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
    if (M.type === 'roll') { const k = M.t / M.dur, a = (e(k) - e(M.k0)) * Math.PI * 2; M.k0 = k; this.q.multiply(_q.setFromAxisAngle(_z, -M.dir * a));
      this.pos.addScaledVector(M.side, M.dir * 24 * Math.PI / (2 * M.dur) * Math.sin(Math.min(k, 1) * Math.PI) * dt); if (k >= 1) return this.endMan(1.0); }
    else if (M.type === 'loop' || M.type === 'immel') {
      if (M.phase === 0) { const bank = Math.atan2(-this.right(_w).y, this.upv(_v2).y); if (Math.abs(bank) > 0.08 && M.t < 1.1) { this.q.multiply(_q.setFromAxisAngle(_z, clamp(bank * 7, -6, 6) * dt)); return false; } M.phase = 1; M.t = 0; }
      if (M.phase === 1) { const total = M.type === 'loop' ? Math.PI * 2 : Math.PI, rate = total / (M.type === 'loop' ? 3.0 : 1.55); const da = Math.min(rate * dt, total - M.a); M.a += da; this.q.multiply(_q.setFromAxisAngle(_xAx, da));
        if (this.pos.y - H(this.pos.x, this.pos.z) < 18 && this.fwd(_w).y < -0.2) return this.endMan(0.5); // safety abort
        if (M.a >= total - 1e-4) { if (M.type === 'loop') return this.endMan(1.5); M.phase = 2; M.t = 0; M.k0 = 0; } }
      else if (M.phase === 2) { const k = M.t / 0.55, a = (e(k) - e(M.k0)) * Math.PI; M.k0 = k; this.q.multiply(_q.setFromAxisAngle(_z, -M.dir * a)); if (k >= 1) return this.endMan(1.5); }
    }
    this.q.normalize(); return false; }
  endMan(cd) { this.man = null; this.manCd = game.time + cd * 0.6; return true; }
  crash() { if (!this.alive) return;
    if (this.isPlayer && GOD) { this.spd = Math.max(this.minSpd, this.spd * 0.7); this.pos.y = Math.max(this.pos.y, H(this.pos.x, this.pos.z) + 10); this.q.slerp(_q.setFromEuler(new THREE.Euler(-0.12, new THREE.Euler().setFromQuaternion(this.q, 'YXZ').y, 0, 'YXZ')), 0.5); addTrauma(0.2); return; }
    this.hp = 0; this.kill(null, true); }
  kill(by, crashed) {
    this.alive = false; fireTokens.delete(this); if (ENEMY[this.type]) derezType(this); else derez(this); scene.remove(this.mesh); scene.remove(this.muzzle); disposeTree(this.mesh); this.muzzle.material.dispose();
    const tr = this.trails; setTimeout(() => tr.forEach(t => t.dispose()), 1500);
    game.onDeath(this, by, crashed);
  }
}
function audioPos(pos) { const d = pos.distanceTo(camera.position); const r = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion); const rel = pos.clone().sub(camera.position).normalize(); return { d, pan: clamp(rel.dot(r) * 1.1, -1, 1), vol: clamp(1 - d / 1100, 0, 1) }; }
function audioShot(pl) { if (pl.isPlayer) Aud.shot(false, 1, 0); else { const a = audioPos(pl.pos); Aud.shot(true, a.vol * 0.9, a.pan); } }
function hitPlane(p, b, at) {
  { const a = audioPos(at); if (p.isPlayer) Aud.hit(true, GOD ? 0.5 : 1, 0); else Aud.hit(false, Math.max(0.5, a.vol), a.pan); }
  if (p.isPlayer) SHIELD.hit(at);
  if (p.isPlayer && GOD) { sparks(at, ORANGE, 6); return; }
  if (!p.isPlayer) p.ai.lastHitAny = game.time;
  p.hp -= b.dmg * (p.type === 'heavy' ? 0.7 : 1) * (p.isPlayer && bikeOn(p) ? 1.3 : 1); p.hitT = 0.15; if (p.isPlayer) pulseCock('hit'); sparks(at, p.team ? ORANGE : CYAN, 14 + (b.dmg > 20 ? 10 : 0), 26); flash(at, FEEL_W, 10, 0.1); if (!p.isPlayer && b.dmg > 20) { CINE.hitFlash(0.5); CINE.boom(at, p.team ? ORANGE : CYAN, 0.7, false); }
  if (p.isPlayer) { addTrauma(0.22); vignette(0.6); juice('hurt', { at, dmg: b.dmg, heavy: b.dmg > 20 }); } else if (b.owner === player) { game.stats.hits++; game.hitMarker = 0.12; p.ai.lastHit = game.time; juice('hit', { at, color: p.team ? ORANGE : CYAN, dmg: b.dmg, fromPlayer: true }); }
  if (p.hp <= 0 && p.alive) p.kill(b.owner, false);
}

// ---------- AI ----------
function terrainProbe(p, secs) { const f = p.fwd(_v); let worst = 1e9; for (const t of secs) { const x = p.pos.x + f.x * p.spd * t, z = p.pos.z + f.z * p.spd * t, y = p.pos.y + f.y * p.spd * t; worst = Math.min(worst, y - H(x, z)); } return worst; }
function steerTo(p, target, aggression = 1) {
  if (level.ceiling) { target = target.clone(); target.y = Math.min(target.y, level.ceiling - 120); }
  const d = _v.copy(target).sub(p.pos); const dist = d.length(); d.divideScalar(dist || 1);
  const ld = d.clone().applyQuaternion(p.q.clone().invert()); // local: -z fwd, +x right, +y up
  const yawErr = Math.atan2(ld.x, -ld.z); const pitchErr = Math.atan2(ld.y, Math.hypot(ld.x, ld.z));
  p.in.bank = clamp(yawErr * 1.6 * aggression, -1, 1);
  const fy = p.fwd(_v2).y; p.in.pitch = clamp(pitchErr * 2.5, -1, 1); if (Math.abs(pitchErr) > Math.abs(yawErr) * 0.8) p.in.bank *= 0.35; if (fy > 0.6 && pitchErr < 0.3) p.in.pitch = Math.min(p.in.pitch, -0.3);
  return { dist, yawErr, pitchErr, ld };
}
function aiThink(p, dt) {
  if (!p.alive || p.type === 'gate') return;
  if (p.chase) { chaserAI(p); return; } if (p.cityRunner) { cityRunnerAI(p, dt); return; }
  if (level.idx === 3 && !p.isPlayer && p.type === 'interceptor' && player && player.alive && p.pos.z - player.pos.z > 650 && player.pos.z > CITY_Z.downtown) { p.cityRunner = true; cityRunnerAI(p, dt); return; }
  const A = p.ai; A.t += dt; p.in.fire = false; p.aimDir = null; p.in.yaw = 0;
  let tgt = null, tgtPlane = null;
  const enemies = planes.filter(o => o.alive && o.team !== p.team);
  if (p.isPlayer && level.idx === 0 && gates.some(g => !g.passed)) { tgt = gates.find(g => !g.passed).pos; }
  else if (p.isPlayer && (enemies.length === 0 || Q.has('hunt')) && turrets.some(t => t.alive)) { const tu = turrets.filter(t => t.alive).reduce((a, b) => a.pos.distanceToSquared(p.pos) < b.pos.distanceToSquared(p.pos) ? a : b); tgt = tu.pos.clone(); const fl = p.pos.distanceTo(tu.pos); tgt.y += fl > 500 ? 140 : 10; }
  else if (p.isPlayer && enemies.length === 0) { tgt = p.pos.clone().add(p.fwd().setY(0).normalize().multiplyScalar(500)); tgt.y = Math.max(150, H(tgt.x, tgt.z) + 120); }
  else if (enemies.length) { tgtPlane = enemies.reduce((a, b) => a.pos.distanceToSquared(p.pos) < b.pos.distanceToSquared(p.pos) ? a : b); }
  if (p.grounded) { p.throttle = 1; p.in.pitch = p.spd > 55 ? 1 : 0; p.in.bank = 0; return; }
  if (p.isPlayer && level.idx === 3 && CITYRUN && !p.grounded) { const z = p.pos.z - 200; const t = new THREE.Vector3(Math.sin(game.time * 0.3) * 40, CITYRUN.safeY(p.pos.z - 120, 75), z);
    if (tgtPlane && p.pos.distanceTo(tgtPlane.pos) < 500 && tgtPlane.pos.z < p.pos.z) t.lerp(tgtPlane.pos, 0.5); steerTo(p, t, 1.3); p.throttle = 0.85;
    if (tgtPlane) { const d = tgtPlane.pos.clone().sub(p.pos); const dl = d.length(); d.divideScalar(dl || 1); if (dl < 650 && p.fwd(_v2).dot(d) > 0.96) { p.in.fire = true; p.aimDir = d; } } if (p.pos.z < CITY_Z.downtown + 300) { tgt = null; } else { tgtPlane = null; tgt = null; return; } }
  else if (p.isPlayer && level.idx === 1 && !p.grounded) { const ahead = enemies.filter(e => e.pos.z < p.pos.z).sort((a, b) => b.pos.z - a.pos.z)[0];
    const z = p.pos.z - 140; const t = new THREE.Vector3(canyonX(z), 55, z); if (ahead) { const k = clamp(1 - (p.pos.z - ahead.pos.z) / 500, 0, 0.8); t.lerp(ahead.pos.clone().addScaledVector(ahead.vel, 0.4), k); }
    steerTo(p, t, 1.4); p.throttle = 1; tgtPlane = null; tgt = null; }
  else if (p.isLeaderRunner) { // canyon leader: follow canyon centerline ahead, rubber-band to player
    const z = p.pos.z - 150; tgt = new THREE.Vector3(canyonX(z) + Math.sin(game.time * 0.8 + (p.gap || 0)) * canyonW(z) * 0.35, 50 + 18 * Math.sin(game.time * .7 + (p.gap || 0)), z);
    const gap = player && player.alive ? p.pos.distanceTo(player.pos) : 300; const others = planes.some(o => o.alive && o.team === p.team && o !== p); const want = p.leader && !others ? 170 : (p.gap || 160); p.throttle = clamp((gap - want) / 250, 0.0, p.leader ? 0.75 : 0.9);
    if (player && player.pos.z < p.pos.z - 30) p.throttle = 1; // got overtaken
    if (A.lastHit && game.time - A.lastHit < 1.2) tgt.x += Math.sin(game.time * 6) * 20;
    steerTo(p, tgt, 1.4); tgtPlane = null;
    // tail gunner: shoots back at a pursuer sitting in its six
    if (player && player.alive && gap < 420) { const dp = player.pos.clone().sub(p.pos).normalize(); if (p.fwd(_v).dot(dp) < -0.94 && Math.sin(game.time * 1.3 + (p.gap || 0)) > 0) { p.aimDir = dp; p.in.fire = true; } }
  } else if (tgtPlane && !p.isPlayer) { if (p.type === 'sniper') aiSniper(p, dt, tgtPlane); else if (p.type === 'kamikaze') aiKami(p, dt, tgtPlane); else { if (p.role2 === 'cutter') aiCutter(p, dt, tgtPlane); else aiFighter(p, dt, tgtPlane); if (p.type === 'heavy') heavyWeapons(p, dt, tgtPlane); }
  } else if (tgtPlane) {
    const dist = tgtPlane.pos.distanceTo(p.pos);
    const lead = aimPoint(tgtPlane, p).addScaledVector(tgtPlane.vel, dist / BSPD); const aimP = lead.clone(); lead.y = clamp(lead.y, H(lead.x, lead.z) + 60, p.isPlayer ? 1e9 : 800);
    const behindMe = tgtPlane.fwd(_v2).dot(p.pos.clone().sub(tgtPlane.pos).normalize()) > 0.85 && dist < 450;
    if (!p.isPlayer && A.mode === 'attack' && dist < 110 && p.fwd().dot(tgtPlane.fwd()) < -0.3) { A.mode = 'extend'; A.t = 0; A.ext = p.pos.clone().add(p.right().multiplyScalar(Math.random() < .5 ? 600 : -600)).add(p.fwd().multiplyScalar(400)); A.ext.y = Math.max(A.ext.y, H(A.ext.x, A.ext.z) + 150); }
    if (!p.isPlayer && A.mode === 'attack' && A.t > 7 + Math.random() * 3) { A.mode = 'cruise'; A.t = 0; const f = p.fwd().setY(0).normalize(); A.ext = p.pos.clone().addScaledVector(f, 3000); A.ext.y = clamp(p.pos.y, H(A.ext.x, A.ext.z) + 150, 600); }
    if (A.mode === 'cruise') { steerTo(p, A.ext, 0.6); p.in.bank += Math.sin(game.time * 0.9 + p.pos.x) * 0.25; p.throttle = 0.55; if (A.t > 4.5 - 0.5 * Math.min(game.cycle, 3) || (A.lastHit && game.time - A.lastHit < 0.1 && A.t > 1.5)) { A.mode = 'attack'; A.t = 0; } }
    else if (A.mode === 'extend') { steerTo(p, A.ext); p.throttle = 1; if (A.t > 3.5) { A.mode = 'attack'; A.t = 0; } }
    else {
      if (!p.isPlayer && behindMe && Math.sin(game.time * 0.7 + p.pos.z * 0.01) > -0.1) { A.jink -= dt; if (A.jink <= 0) { A.jink = 0.8 + Math.random() * 1.2; A.jb = (Math.random() * 2 - 1) * 0.75; A.jp = Math.random() * 1.0 - .5; }
        p.in.bank = A.jb; p.in.pitch = A.jp; p.throttle = 1; }
      else { const s = steerTo(p, lead, p.isPlayer ? 1.4 : 1.1); p.throttle = p.isPlayer ? (dist < 120 ? 0.5 : 1) : dist > 700 ? 1 : dist < 160 ? 0.35 : 0.75;
        const ang = Math.acos(clamp(p.fwd().dot(aimP.clone().sub(p.pos).normalize()), -1, 1));
        if (ang < (p.isPlayer ? 0.12 : 0.07 + 0.03 * game.cycle) && dist < (p.isPlayer ? 800 : 650)) p.in.fire = true; }
    }
  } else if (tgt) { steerTo(p, tgt, 1.2); p.throttle = 0.85; }
  // boundary
  const L = level; const bc = new THREE.Vector3(L.center[0], 0, L.center[1]);
  if (Math.hypot(p.pos.x - bc.x, p.pos.z - bc.z) > L.bound * 0.9) { const c = bc.clone(); c.y = 250; steerTo(p, c); }
  if (L.ceiling && p.pos.y > L.ceiling - 70 && (!p.isPlayer || AUTO)) { p.in.pitch = -0.8; p.in.bank *= 0.3; }
  if (p.pos.y > (L.maxAlt || 1e9) - 150) { const c = p.pos.clone().add(p.fwd().setY(0).normalize().multiplyScalar(400)); c.y = L.maxAlt * 0.5; const keep = p.in.fire; steerTo(p, c); p.in.fire = keep; }
  // terrain avoidance (overrides)
  const clr = terrainProbe(p, [0.4, 0.9, 1.5, 2.2]);
  if (clr < 45) {
    if (L.idx === 1 && p.pos.y - H(p.pos.x, p.pos.z) > 25 && p.pos.y < 170) { const keep = p.in.fire, ad = p.aimDir; steerTo(p, new THREE.Vector3(canyonX(p.pos.z - 90), 55, p.pos.z - 90), 1.8); p.in.fire = keep; p.aimDir = ad; if (clr < 12) p.in.pitch = Math.max(p.in.pitch, 0.6); }
    else { p.in.bank *= clr < 20 ? 0 : 0.4; p.in.pitch = 1; p.throttle = 1; if (Math.abs(p.bankAngle()) > 1.2) p.in.bank = 0; } }
  if (L.idx === 1 && !p.isLeaderRunner) { // canyon: keep near centerline
    const cx = canyonX(p.pos.z - 120); if (Math.abs(p.pos.x - canyonX(p.pos.z)) > canyonW(p.pos.z) * 0.6 && clr > 20) { const t = new THREE.Vector3(cx, 50, p.pos.z - 150); const keep = p.in.fire; steerTo(p, tgtPlane ? tgtPlane.pos.clone().lerp(t, 0.6) : t, 1.3); p.in.fire = keep; } }
}

// ---------- input ----------
const keys = {};
addEventListener('keydown', e => { keys[e.code] = true; if (e.code === 'KeyP' || e.code === 'Escape') game.togglePause(); if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault(); });
addEventListener('keyup', e => { keys[e.code] = false; if (e.code === 'KeyL' || e.code === 'KeyQ' || e.code === 'KeyE') loopRelease(); });
const touch = { boost: false, boostId: null, stick: null, sx: 0, sy: 0, x: 0, y: 0, fire: false, fireId: null, thrId: null };
const stickEl = $('stick'), stickKnob = stickEl.querySelector('i');
let mouseFire = false;
function resetStick() {
  touch.stick = null; touch.x = touch.y = 0; stickKnob.style.transform = ''; stickEl.classList.remove('active');
  stickEl.style.left = ''; stickEl.style.top = ''; stickEl.style.bottom = ''; stickEl.style.margin = '';
  if (isLandPhone()) { stickEl.classList.add('well'); stickEl.style.display = 'block'; }
  else { stickEl.classList.remove('well'); stickEl.style.display = 'none'; }
}
canvas.addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse') { if (e.button === 0) mouseFire = true; return; }
  const leftZone = isLandPhone() ? 0.5 : 0.6;
  if (e.clientX < innerWidth * leftZone && touch.stick === null) { touch.stick = e.pointerId; touch.x = touch.y = 0; stickKnob.style.transform = '';
    if (isLandPhone()) { const r = stickEl.getBoundingClientRect(); const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      if (r.width > 10 && Math.hypot(e.clientX - cx, e.clientY - cy) < 130) { touch.sx = cx; touch.sy = cy; stickEl.classList.remove('well'); stickEl.classList.add('active'); return; } }
    stickEl.classList.remove('well'); stickEl.classList.add('active'); stickEl.style.display = 'block';
    stickEl.style.left = e.clientX + 'px'; stickEl.style.top = e.clientY + 'px'; stickEl.style.bottom = 'auto'; stickEl.style.margin = '-60px 0 0 -60px';
    touch.sx = e.clientX; touch.sy = e.clientY; }
});
addEventListener('pointermove', e => { if (e.pointerId === touch.stick) { const dx = e.clientX - touch.sx, dy = e.clientY - touch.sy; const l = Math.hypot(dx, dy), m = 55, k = l > m ? m / l : 1;
  touch.x = dx * k / m; touch.y = dy * k / m; stickKnob.style.transform = `translate(${dx * k}px,${dy * k}px)`; }
  if (e.pointerId === touch.thrId) setThrFromY(e.clientY); });
addEventListener('pointerup', e => { if (e.pointerType === 'mouse' && e.button === 0) mouseFire = false; if (e.pointerId === touch.stick) resetStick();
  if (e.pointerId === touch.fireId) { touch.fire = false; touch.fireId = null; $('fire').classList.remove('on'); } if (e.pointerId === touch.boostId) { touch.boost = false; touch.boostId = null; $('boost').classList.remove('on'); } if (e.pointerId === touch.thrId) touch.thrId = null; });
addEventListener('pointercancel', e => { if (e.pointerId === touch.boostId) { touch.boost = false; touch.boostId = null; $('boost').classList.remove('on'); } if (e.pointerId === touch.stick) resetStick(); if (e.pointerId === touch.fireId) { touch.fire = false; touch.fireId = null; $('fire').classList.remove('on'); } });
$('boost').addEventListener('pointerdown', e => { e.stopPropagation(); touch.boost = true; touch.boostId = e.pointerId; $('boost').classList.add('on'); });
$('fire').addEventListener('pointerdown', e => { e.stopPropagation(); touch.fire = true; touch.fireId = e.pointerId; $('fire').classList.add('on'); });
let thrInput = null;
function setThrFromY(y) { const r = $('thrTrack').getBoundingClientRect(); thrInput = clamp(1 - (y - r.top) / r.height, 0, 1); }
$('throttle').addEventListener('pointerdown', e => { e.stopPropagation(); touch.thrId = e.pointerId; setThrFromY(e.clientY); });
// tilt
const tilt = { on: false, b0: 0, g0: 0, b: 0, g: 0 };
function onOrient(e) { tilt.b = e.beta || 0; tilt.g = e.gamma || 0; }
$('tiltBtn').addEventListener('click', async () => {
  if (!tilt.on) { try { if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) { const r = await DeviceOrientationEvent.requestPermission(); if (r !== 'granted') return; } } catch (e) { return; }
    addEventListener('deviceorientation', onOrient); tilt.on = true; setTimeout(() => { tilt.b0 = tilt.b; tilt.g0 = tilt.g; }, 150); }
  else { removeEventListener('deviceorientation', onOrient); tilt.on = false; }
  $('tiltBtn').textContent = 'TILT: ' + (tilt.on ? 'ON' : 'OFF');
});
$('pauseBtn').addEventListener('click', () => game.togglePause());
// aim point: for the ARBITER, the live weak point nearest the crosshair; otherwise the target's centre
function aimPoint(t, p) { if (t.type !== 'gate') return t.pos.clone(); const f = p.fwd(); let best = null, bd = -2;
  for (const w of t.mesh.userData.weak) { if (w.hp <= 0 || w.locked) continue; const wp = w.g.getWorldPosition(new THREE.Vector3()); const d = wp.clone().sub(p.pos).normalize().dot(f); if (d > bd) { bd = d; best = wp; } } return best || t.pos.clone(); }
// barrel roll breaks enemy / AA locks in progress (the dodge window)
function breakLocks(p) { let n = 0; for (const e of planes) { if (!e.alive || e.team === p.team || e.pos.distanceTo(p.pos) > 1400) continue; if (e.ai.lock > 0 || e.ai.burst > 0 || e.locking) n++; e.ai.lock = 0; e.ai.burst = 0; e.ai.fcd = Math.max(e.ai.fcd || 0, 0.8); if (e.type === 'gate') { e.ai.charge = 0; e.ai.volley = 0; } fireTokens.delete(e); }
  for (const t of turrets) if (t.alive && t.pos.distanceTo(p.pos) < 1600) { if (t.lock > 0.2) n++; t.lock = 0; t.cd = Math.max(t.cd, 0.6); }
  if (n) { game.evadeFx = 1; showMsg('EVADED', `${n} LOCK${n > 1 ? 'S' : ''} BROKEN`, 1); } }
const lastTap = {};
function doubleTap(code) { const now = performance.now(); const ok = lastTap[code] && now - lastTap[code] < 260; lastTap[code] = ok ? 0 : now; return ok; }
function tryRoll(dir) { if (player && player.alive) player.startMan('roll', dir); }
function tryLoop(full) { if (!player || !player.alive) return; const M = player.man; if (full && M && M.type === 'immel' && M.phase <= 1 && M.a < Math.PI * 0.6) { M.type = 'loop'; M.dur = 3.0; return; } player.startMan(full ? 'loop' : 'immel', 1); }
addEventListener('keydown', e => { if (e.repeat || game.state !== 'play' || game.paused) return;
  if (e.code === 'KeyQ' || e.code === 'KeyE') {
    const dir = e.code === 'KeyQ' ? -1 : 1;
    const ba = player && player.bankAngle ? Math.abs(player.bankAngle()) : 0;
    if (ba > 0.95) loopPress('roll', dir, 9); else loopPress('roll', dir, 0.18);
  } else if (e.code === 'KeyL') { const now = performance.now(), dbl = now - loopTapT < 420; loopTapT = now; tryLoop(dbl); }
    else if (e.code === 'KeyK') tryLoop(true);
  else if (e.code === 'KeyC') toggleCam();
  else if (e.code === 'KeyJ') tryJump();
  else if (e.code === 'KeyT') toggleTrail();
  else if ((e.code === 'KeyA' || e.code === 'ArrowLeft') && doubleTap('L')) tryRoll(-1); else if ((e.code === 'KeyD' || e.code === 'ArrowRight') && doubleTap('R')) tryRoll(1); });
let loopTapT = 0;
$('rollBtn').addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); const sx = touch.stick !== null ? touch.x : tilt.on ? clamp((innerWidth > innerHeight ? tilt.b - tilt.b0 : tilt.g - tilt.g0) / 30, -1, 1) : 0; const ba = player && player.bankAngle ? player.bankAngle() : 0; const rd = (sx < -0.2 || ba < -0.35) ? -1 : 1;
  // v25: already on a knife-edge (~90°) → hold locks the side; otherwise tap = one barrel, hold = continuous roll
  const knifeNow = Math.abs(ba) > 0.95 || Math.abs(sx) > 0.84;
  if (knifeNow) loopPress('roll', rd, 9); else loopPress('roll', rd, 0.2);
  loopHold.id = e.pointerId; $('rollBtn').classList.add('on'); setTimeout(() => $('rollBtn').classList.remove('on'), 250); });
$('loopBtn').addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); const now = performance.now(), dbl = now - loopTapT < 420; loopTapT = now; tryLoop(dbl); $('loopBtn').classList.add('on'); setTimeout(() => $('loopBtn').classList.remove('on'), 250); });
function tryJump() { if (player && player.alive && bikeOn(player)) bikeJump(player, false); }
(() => { const b = $('driftBtn'); if (!b) return; b.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); touch.drift = true; touch.driftId = e.pointerId; b.classList.add('on'); });
  const up = e => { if (e.pointerId === touch.driftId) { touch.drift = false; touch.driftId = null; b.classList.remove('on'); } }; addEventListener('pointerup', up); addEventListener('pointercancel', up); })();
(() => { const b = $('jumpBtn'); if (!b) return; b.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); b.classList.add('on'); setTimeout(() => b.classList.remove('on'), 220); tryJump(); }); })();
function trailOn() { return !player || !player.bk || player.bk.trailOn !== false; }
function toggleTrail() { if (!player) return; const B = bikeState(player); B.trailOn = B.trailOn === false; const on = B.trailOn !== false; if (!on) BTRAIL.clear(); const b = $('trailBtn'); if (b) { b.classList.toggle('on', on); b.classList.toggle('off', !on); } showMsg(on ? 'TRAIL ON' : 'TRAIL OFF', on ? 'LIGHT-WALL ARMED' : 'NO TRAIL KILLS', 0.8); Aud.click(); }
(() => { const b = $('trailBtn'); if (!b) return; b.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); toggleTrail(); }); })();
(() => { const b = $('camBtn'); if (!b) return; b.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); toggleCam(); }); })();
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, e => { if (loopHold.id !== null && e.pointerId === loopHold.id) loopRelease(); });
addEventListener('blur', () => { loopRelease(); });
function readPlayerInput(dt) {
  const p = player; if (!p || !p.alive) return;
  if (AUTO) { aiThink(p, dt); p.in.boost = Q.has('boost'); const t = game.lockTarget; if (t && t.alive) { const dist = t.pos.distanceTo(p.pos); const d = aimPoint(t, p).addScaledVector(t.vel, dist / BSPD).sub(p.pos).normalize(); if (p.fwd().dot(d) > Math.cos(0.15) && dist < (t.type === 'gate' ? 950 : 800)) { p.aimDir = d; p.in.fire = true; } } return; }
  let bank = 0, pitch = 0, yaw = 0;
  if (keys.KeyA || keys.ArrowLeft) bank -= 1; if (keys.KeyD || keys.ArrowRight) bank += 1;
  if (keys.KeyW || keys.ArrowUp) pitch += 1; if (keys.KeyS || keys.ArrowDown) pitch -= 1;
  const onBike = bikeOn(p);
  if (keys.KeyZ) yaw -= 1; if (keys.KeyX && !onBike) yaw += 1; // X is DRIFT on the light-cycle; rudder is Z / (flight only) X
  if (touch.stick !== null) { bank += touch.x; pitch += -touch.y; }
  if (tilt.on) { const landscape = innerWidth > innerHeight; let rb = landscape ? (tilt.b - tilt.b0) : (tilt.g - tilt.g0); let rp = landscape ? (tilt.g - tilt.g0) : (tilt.b - tilt.b0);
    if (landscape && (screen.orientation?.angle === 270 || window.orientation === -90)) { rb = -rb; rp = -rp; }
    bank += clamp(rb / 30, -1, 1); pitch += clamp(-rp / 25, -1, 1); }
  if (INVERT) pitch = -pitch;
  p.in.bank = clamp(bank, -1, 1); p.in.pitch = clamp(pitch, -1, 1); p.in.yaw = yaw;
  // knife-edge: hold the stick hard over, or hold ROLL only once already ~90° banked.
  // Hold ROLL near the horizon stays a continuous barrel (meter); a short tap is one roll.
  { const sx = p.in.bank; const ba = p.bankAngle ? Math.abs(p.bankAngle()) : 0;
    p.knifeHold = (Math.abs(sx) > 0.84 ? (p.knifeHold || 0) + dt : 0);
    // only lock a knife with ROLL if we are not already in a continuous barrel (which will pass 90°)
    const rolling = (p.hrK || 0) > 0.2 || (loopHold.on && loopHold.kind === 'roll' && loopHold.delay < 8 && game.time - loopHold.t0 > loopHold.delay);
    const rollKnife = !!(loopHold.on && ba > 0.95 && !rolling);
    if (rollKnife && loopHold.delay < 8) loopHold.delay = 9;
    p.in.knife = (p.knifeHold > 0.55 || rollKnife) ? Math.sign(sx || p.knife || (p.bankAngle ? p.bankAngle() : 1)) : 0; }
  p.in.boost = !!(keys.ShiftLeft || keys.ShiftRight || keys.KeyB || touch.boost) || (AUTO && Q.has('boost')); p.in.drift = !!(onBike && (keys.KeyX || touch.drift));
  if (keys.KeyR) p.throttle = clamp(p.throttle + dt * 0.6, 0, 1);
  if (keys.ControlLeft || keys.ControlRight || keys.KeyF) p.throttle = clamp(p.throttle - dt * 0.6, 0, 1);
  if (thrInput !== null) { p.throttle = thrInput; thrInput = null; }
  const fireHeld = !!(keys.Space || touch.fire || mouseFire);
  // gentle aim assist toward the locked target
  p.aimDir = null; const t = game.lockTarget;
  if (t && t.alive) { const dist = t.pos.distanceTo(p.pos); const lead = aimPoint(t, p).addScaledVector(t.vel, dist / BSPD); const d = lead.sub(p.pos).normalize();
    if (p.fwd().dot(d) > Math.cos(0.11) && dist < 900) p.aimDir = d; }
  p.in.fire = wStep(dt, fireHeld);
}

// ======================= v9: weapons (cannon / seeker missiles / charge disc / EMP / light-mines) + hold-to-loop =======================
const WDEF = [
  { k: 'cannon', name: 'LIGHT CANNON', short: 'GUN', col: '#5ff4ff', hint: 'HOLD' },
  { k: 'missile', name: 'SEEKER MISSILES', short: 'MSL', col: '#ffd060', ammo: 6, regen: 7, cd: 0.45, hint: 'LOCK + TAP' },
  { k: 'disc', name: 'CHARGE DISC', short: 'DISC', col: '#a8fbff', cd: 0.8, hint: 'HOLD · RELEASE' },
  { k: 'emp', name: 'EMP PULSE', short: 'EMP', col: '#c49bff', cd: 20, hint: 'TAP · AREA STUN' },
  { k: 'mine', name: 'LIGHT MINES', short: 'MINE', col: '#ff9a40', ammo: 4, regen: 9, cd: 0.5, hint: 'TAP · DROP BEHIND' },
];
const W = { latch: false, cur: 0, ammo: WDEF.map(d => d.ammo || 0), regenT: WDEF.map(() => 0), cd: WDEF.map(() => 0), lockT: null, lock: 0, locked: false, charge: 0, charging: false, prevFire: false, tickT: 0, loopE: 1, loopIdle: 9, empFx: 0, selT: 0 };
const _w1 = new THREE.Vector3(), _w2 = new THREE.Vector3(), _w3 = new THREE.Vector3();
const GOLD = new THREE.Color(1, 0.78, 0.3), VIOLET = new THREE.Color(0.72, 0.5, 1), MINEC = new THREE.Color(0.55, 0.95, 1);
const MMAX = 16, missiles = []; for (let i = 0; i < MMAX; i++) missiles.push({ life: 0, pos: new THREE.Vector3(), dir: new THREE.Vector3(), tgt: null });
const msMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.45, 0.45, 3.4), new THREE.MeshBasicMaterial({ toneMapped: false, fog: false }), MMAX);
msMesh.frustumCulled = false; msMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); msMesh.setColorAt(0, _c.set(1, 1, 1)); scene.add(msMesh);
const NMAX = 8, mines = []; for (let i = 0; i < NMAX; i++) mines.push({ life: 0, pos: new THREE.Vector3(), vel: new THREE.Vector3() });
const mnMesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1.7, 0), new THREE.MeshBasicMaterial({ toneMapped: false, wireframe: true }), NMAX);
mnMesh.frustumCulled = false; mnMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mnMesh.setColorAt(0, _c.set(1, 1, 1)); scene.add(mnMesh);
const discs = []; for (let i = 0; i < 4; i++) { const g = new THREE.Group();
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1, 0.11, 6, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 1.6, 1.8).multiplyScalar(2.2), toneMapped: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  const core = new THREE.Mesh(new THREE.CircleGeometry(0.8, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 0.9, 1.1), toneMapped: false, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  const spokes = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.55, 6, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.5, 1.5), toneMapped: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  g.add(rim, core, spokes); g.visible = false; scene.add(g); discs.push({ g, life: 0, pos: new THREE.Vector3(), vel: new THREE.Vector3(), hit: new Set() }); }
const empMat = new THREE.ShaderMaterial({ uniforms: { uA: { value: 0 }, uT: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false, fog: false,
  vertexShader: 'varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); vP = position; gl_Position = projectionMatrix*mv; }',
  fragmentShader: 'uniform float uA; uniform float uT; varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ float f = 1.0-abs(dot(vN,vV)); f = pow(f,2.2); float bands = 0.55+0.45*sin(vP.y*18.0 - uT*30.0); float hex = step(0.92, fract(atan(vP.z,vP.x)*7.6394))+step(0.9, fract(vP.y*6.0)); vec3 c = mix(vec3(0.55,0.35,1.0), vec3(0.4,1.0,1.0), f); gl_FragColor = vec4(c*(f*2.4*bands + hex*0.25*f + 0.06)*uA*2.2, 1.0); }' });
const empMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 20), empMat); empMesh.visible = false; empMesh.frustumCulled = false; scene.add(empMesh);
const empRing = new THREE.Mesh(new THREE.TorusGeometry(1, 0.01, 4, 96), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.8, 0.6, 1.6).multiplyScalar(1.4), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false })); empRing.rotation.x = Math.PI / 2; empMesh.add(empRing);
const EMP_R = 460; let empWave = null;
const chargeOrb = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, color: new THREE.Color(0.5, 1.4, 1.6), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false, fog: false })); chargeOrb.visible = false; scene.add(chargeOrb);
function wReset() { W.ammo = WDEF.map(d => d.ammo || 0); W.regenT.fill(0); W.cd.fill(0); W.lockT = null; W.lock = 0; W.locked = false; W.loopE = 1; W.loopIdle = 9; W.prevFire = false; if (W.charging) WSFX.chargeStop(); W.charging = false; W.charge = 0;
  for (const m of missiles) m.life = 0; for (const n of mines) n.life = 0; for (const d of discs) { d.life = 0; d.g.visible = false; } empWave = null; empMesh.visible = false; chargeOrb.visible = false; loopHold.on = false; }
function wSelect(i) { i = ((i % WDEF.length) + WDEF.length) % WDEF.length; if (i === W.cur) return; if (W.charging) { W.charging = false; W.charge = 0; WSFX.chargeStop(); chargeOrb.visible = false; } W.cur = i; W.selT = 1.4; W.lockT = null; W.lock = 0; W.locked = false; W.prevFire = true; WSFX.select(i);
  const b = document.getElementById('wpnBtn'); if (b) { b.querySelector('span').textContent = WDEF[i].short; b.style.setProperty('--wc', WDEF[i].col); } }
function wTargets() { const out = planes.filter(o => o.alive && o.team !== 0); for (const t of turrets) if (t.alive) out.push(t); return out; }
function wStep(dt, fire) { // player weapon logic; returns whether the cannon should fire this frame
  const p = player; if (!p || !p.alive) return false; W.selT = Math.max(0, W.selT - dt);
  for (let i = 0; i < WDEF.length; i++) { const d = WDEF[i]; const was = W.cd[i] > 0; W.cd[i] = Math.max(0, W.cd[i] - dt); if (was && W.cd[i] === 0 && d.k === 'emp') WSFX.empReady();
    if (d.ammo && W.ammo[i] < d.ammo) { W.regenT[i] += dt; if (W.regenT[i] >= d.regen) { W.regenT[i] = 0; W.ammo[i]++; } } else W.regenT[i] = 0; }
  const D = WDEF[W.cur];
  if (D.k === 'missile') { const f = p.fwd(_w1); let best = null, bd = Math.cos(0.3);
    for (const t of wTargets()) { const to = _w2.copy(t.pos).sub(p.pos); const dist = to.length(); if (dist > 1800 || dist < 30) continue; const dd = to.divideScalar(dist).dot(f); if (dd > bd + (t === W.lockT ? -0.04 : 0)) { bd = dd; best = t; } }
    if (best !== W.lockT) { W.lockT = best; W.lock = 0; } else if (best) W.lock = Math.min(1, W.lock + dt / lockSec);
    const nl = !!best && W.lock >= 1; if (nl && !W.locked) WSFX.lockTick(true); W.locked = nl; W.tickT -= dt; if (best && !W.locked && W.tickT <= 0) { WSFX.lockTick(false); W.tickT = 0.13; } }
  else { W.lockT = null; W.lock = 0; W.locked = false; }
  const press = (fire && !W.prevFire) || W.latch; W.latch = false; W.prevFire = fire; if (press && !fire && WDEF[W.cur].k === 'disc') fire = true; const i = W.cur;
  if (D.k === 'cannon') return fire;
  if (p.grounded) return false;
  if (D.k === 'missile' || D.k === 'mine') { if (press) { if (W.ammo[i] > 0 && W.cd[i] <= 0) { W.ammo[i]--; W.cd[i] = D.cd; if (W.ammo[i] < D.ammo && W.regenT[i] === 0) W.regenT[i] = 0.001; if (D.k === 'missile') { let t = W.locked ? W.lockT : null, soft = false; if (!t) { const c = W.lockT || game.lockTarget; if (c && c.alive !== false) { const to = _w2.copy(c.pos).sub(p.pos); if (to.length() < 1600 && to.normalize().dot(p.fwd(_w1)) > Math.cos(0.5)) { t = c; soft = true; } } } launchMissile(t, soft); } else dropMine(); } else WSFX.empty(); } }
  else if (D.k === 'disc') { if (fire && W.cd[i] <= 0) { if (!W.charging) { W.charging = true; W.charge = 0; WSFX.chargeStart(); } W.charge = Math.min(1, W.charge + dt / 1.25); WSFX.charge(W.charge); }
    if (!fire && W.charging) { fireDisc(W.charge); W.charging = false; WSFX.chargeStop(); W.cd[i] = D.cd + 0.4 * W.charge; } }
  else if (D.k === 'emp') { if (press) { if (W.cd[i] <= 0) { W.cd[i] = D.cd; fireEMP(); } else WSFX.empty(); } }
  return false; }
// --- seeker missiles ---
let msSide = 1;
function missileHardpoint(p, side, out) {
  const hp = p.mesh && p.mesh.userData && p.mesh.userData.hard;
  const loc = hp ? hp[side > 0 ? 1 : 0] : null;
  if (loc) return out.copy(loc).multiplyScalar(p.mesh.scale.x).applyQuaternion(p.q).add(p.pos);
  return out.copy(p.pos).addScaledVector(p.right(_w1), side * 2.85).addScaledVector(p.upv(_w2), -0.4).addScaledVector(p.fwd(_w3), 0.2);
}
function launchMissile(tgt, soft = false) { const p = player; const m = missiles.find(x => x.life <= 0) || missiles[0]; msSide = -msSide;
  missileHardpoint(p, msSide, m.pos); m.dir.copy(p.aimDir || p.fwd(_w3));
  m.dir.applyAxisAngle(p.upv(_w2), msSide * 0.12); m.dir.applyAxisAngle(p.right(_w1), -0.18); m.dir.normalize();
  m.spd = p.spd * 0.62; m.tgt = tgt; m.turn = soft ? 1.3 : 2.2; m.turn1 = soft ? 2.6 : 5.4; m.spiral = msSide * (9 + Math.random() * 7); m.life = 6; m.age = 0; m.dmg = Math.max(50, p.dmg * 11) * RUNFX.missileDmg; m.slot = missiles.indexOf(m);
  m.lit = false; m.side = msSide;
  flash(m.pos, GOLD, 5, 0.08);
  for (let k = 0; k < 12; k++) spawnP(m.pos, _v.randomDirection().multiplyScalar(3).addScaledVector(p.vel, 0.45).addScaledVector(p.upv(_w2), -2.4), new THREE.Color(0.65, 0.7, 0.75), 1.0, 0.75, -3);
  if (p.muzzle) { p.muzzle.position.copy(m.pos); p.muzzle.scale.setScalar(1.8 + Math.random() * 0.6); }
  p.kickT = 0.2; p.kickSide = msSide; addTrauma(0.12); pulseCock('fire', 0.2);
  if (p.mesh && p.mesh.userData.railHide) p.mesh.userData.railHide[msSide > 0 ? 1 : 0] = 0.9;
  WSFX.missile(1, msSide * 0.4); if (tgt && !soft) showMsg('FOX THREE', tgt.name || 'AA SITE', 0.7); game.stats.shots++; }
function missileBoom(m, at) { m.life = 0; flash(at, GOLD, 42, 0.32); flash(at, new THREE.Color(1, 1, 1), 16, 0.12); sparks(at, ORANGE, 18, 38); CINE.boom(at, GOLD, 0.85, false); CINE.missileTrail(m.slot || 0, at, false, false); for (let k = 0; k < 16; k++) spawnP(at, _v.randomDirection().multiplyScalar(18 + Math.random() * 22), Math.random() < 0.5 ? GOLD : ORANGE, 0.7 + Math.random() * 0.6, 0.5 + Math.random() * 0.4, 6);
  const a = audioPos(at); Aud.explode(Math.max(0.35, a.vol) * 0.8, a.pan, false);
  for (const o of planes) { if (!o.alive || o.team === 0 || o.type === 'gate') continue; const d = o.pos.distanceTo(at); if (d < 40 && d > 0.01) hitPlane(o, { dmg: m.dmg * 0.35 * (1 - d / 40), owner: player }, o.pos.clone()); } }
function stepMissiles(dt) { let any = false;
  for (let i = 0; i < MMAX; i++) { const m = missiles[i]; if (m.life <= 0) { _m4.makeScale(0, 0, 0); msMesh.setMatrixAt(i, _m4); CINE.missileTrail(i, m.pos, false, false); continue; } any = true;
    m.life -= dt; m.age += dt;
    if (!m.lit) {
      if (m.age < 0.15) { m.spd = Math.max(28, m.spd - 18 * dt); m.dir.y -= 2.4 * dt; m.dir.normalize(); }
      else { m.lit = true; m.spd += 90; flash(m.pos, GOLD, 4, 0.08); for (let k = 0; k < 6; k++) spawnP(m.pos, _v.randomDirection().multiplyScalar(5).addScaledVector(m.dir, 8), GOLD, 0.7, 0.5, 2); }
    } else m.spd = Math.min(580, m.spd + 420 * dt);
    const t = m.tgt;
    const turnNow = lerp(m.turn || 2.2, m.turn1 || 4.5, clamp((m.age - 0.2) / 0.7, 0, 1));
    if (t && t.alive && m.age > 0.28 && m.lit) { const dist = t.pos.distanceTo(m.pos); const aimAt = (t.type === 'gate' ? aimPoint(t, player) : t.pos.clone()).addScaledVector(t.vel || _v.set(0, 0, 0), clamp(dist / m.spd, 0, 1.6) * 0.8);
      const want = aimAt.sub(m.pos).normalize(); const ang = Math.acos(clamp(m.dir.dot(want), -1, 1)); if (ang > 1e-4) { const k = Math.min(1, turnNow * dt / ang); m.dir.lerp(want, k).normalize(); } }
    if (m.age < 1.1 && m.spiral) { _w3.set(0, 1, 0).cross(m.dir); if (_w3.lengthSq() < 1e-4) _w3.set(1, 0, 0).cross(m.dir); _w3.normalize(); m.dir.addScaledVector(_w3, Math.sin(m.age * 9.5) * m.spiral * 0.012 * dt).normalize(); }
    const start = _w1.copy(m.pos); m.pos.addScaledVector(m.dir, m.spd * dt); const seg = _w2.copy(m.pos).sub(start);
    if (Math.random() < (QS.name === 'LOW' ? 0.55 : 1)) { if (!m.lit) spawnP(start, _v.randomDirection().multiplyScalar(3).addScaledVector(m.dir, -8), new THREE.Color(0.55, 0.58, 0.6), 1.2, 0.85, -2); else { spawnP(start, _v.copy(m.dir).multiplyScalar(-20).add(_w3.randomDirection().multiplyScalar(3)), Math.random() < 0.7 ? GOLD : new THREE.Color(1, 1, 1), 0.9, 0.6, 0, 6); if (QS.name !== 'LOW') spawnP(_w3.copy(start).addScaledVector(seg, 0.5), _v.randomDirection().multiplyScalar(2), new THREE.Color(0.55, 0.5, 0.45), 1.3, 0.9, -1.5, 2); } }
    let hit = false;
    for (const o of planes) { if (!o.alive || o.team === 0) continue;
      if (o.type === 'gate') { for (const w of o.mesh.userData.weak) { if (w.hp <= 0) continue; const wp = w.g.getWorldPosition(new THREE.Vector3()); if (segSphere(start, seg, wp, 12) >= 0) { hitGateWeak(o, w, wp, { dmg: m.dmg, owner: player }); missileBoom(m, wp); hit = true; break; } }
        if (!hit && segSphere(start, seg, o.pos, o.radius * 0.8) >= 0) { missileBoom(m, m.pos.clone()); hit = true; } if (hit) break; continue; }
      if (segSphere(start, seg, o.pos, o.radius + 6) >= 0) { const at = o.pos.clone(); hitPlane(o, { dmg: m.dmg, owner: player }, at); missileBoom(m, at); hit = true; break; } }
    if (!hit) for (const tu of turrets) { if (tu.alive && segSphere(start, seg, tu.pos, tu.radius + 5) >= 0) { hitTurret(tu, tu.pos.clone(), { dmg: m.dmg * 1.3, owner: player }); missileBoom(m, tu.pos.clone()); hit = true; break; } }
    if (!hit && CY.on && m.pos.y < CY.y + 14) { const b = { team: 0, dmg: m.dmg, owner: player, life: 1 }; if (cyclesHitBullet(b, start, seg)) { missileBoom(m, m.pos.clone()); hit = true; } }
    if (!hit && (m.pos.y < H(m.pos.x, m.pos.z) + 0.5 || (CITYRUN && CITYRUN.inside(m.pos)) || m.life <= 0)) { missileBoom(m, m.pos.clone()); hit = true; }
    if (hit) { _m4.makeScale(0, 0, 0); msMesh.setMatrixAt(i, _m4); continue; }
    _q.setFromUnitVectors(_z, m.dir); _m4.compose(m.pos, _q, _s.set(1, 1, 1)); msMesh.setMatrixAt(i, _m4); _c.copy(GOLD).multiplyScalar(m.lit ? 6 : 1.6); msMesh.setColorAt(i, _c); CINE.missileTrail(i, m.pos, !!m.lit, false); }
  msMesh.instanceMatrix.needsUpdate = true; if (msMesh.instanceColor) msMesh.instanceColor.needsUpdate = true; return any; }
// --- charge disc ---
function fireDisc(k) { const p = player; const d = discs.find(x => x.life <= 0) || discs[0]; const dir = (p.aimDir || p.fwd(_w1)).clone();
  d.pos.copy(p.pos).addScaledVector(dir, 6); d.vel.copy(dir).multiplyScalar(560 + 160 * k).add(p.vel); d.life = 1.7; d.k = k; d.r = 3 + 7 * k; d.dmg = 20 + 85 * k; d.pierce = k > 0.85 ? 4 : k > 0.45 ? 2 : 1; d.hit.clear(); d.g.visible = true; d.g.scale.setScalar(d.r);
  d.g.children[0].material.color.setRGB(0.6, 1.6, 1.8).multiplyScalar(1.4 + 1.6 * k);
  flash(d.pos, CYAN, 5 + 9 * k, 0.12); WSFX.disc(k); addTrauma(0.1 + 0.3 * k); pulseCock('fire', 0.18); chargeOrb.visible = false; game.stats.shots++;
  if (k > 0.85) showMsg('DISC · FULL CHARGE', '', 0.6); }
function discHit(d, at, n = 10) { sparks(at, CYAN, n, 30); flash(at, new THREE.Color(0.7, 1, 1), 12 + 10 * d.k, 0.14); d.pierce--; if (d.pierce <= 0) discEnd(d, at); }
function discEnd(d, at) { d.life = 0; d.g.visible = false; flash(at, CYAN, 20 + 20 * d.k, 0.2); for (let k = 0; k < 14; k++) spawnP(at, _v.randomDirection().multiplyScalar(20 + 20 * Math.random()), CYAN, 0.5 + Math.random() * 0.4, 0.5, 4); }
function stepDiscs(dt) {
  for (const d of discs) { if (d.life <= 0) continue; d.life -= dt; const start = _w1.copy(d.pos); d.pos.addScaledVector(d.vel, dt); const seg = _w2.copy(d.pos).sub(start);
    for (const o of planes) { if (!o.alive || o.team === 0 || d.hit.has(o) || d.life <= 0) continue;
      if (o.type === 'gate') { let hw = null; for (const w of o.mesh.userData.weak) { if (w.hp > 0 && segSphere(start, seg, w.g.getWorldPosition(_w3), 7.5 + d.r) >= 0) { hw = w; break; } }
        if (hw) { d.hit.add(o); const wp = hw.g.getWorldPosition(new THREE.Vector3()); hitGateWeak(o, hw, wp, { dmg: d.dmg, owner: player }); discEnd(d, wp); break; }
        const ta = gateArmor(o, start, seg); if (ta >= 0) { discEnd(d, start.clone().addScaledVector(seg, ta)); break; } continue; }
      if (segSphere(start, seg, o.pos, o.radius + d.r) >= 0) { d.hit.add(o); const at = o.pos.clone(); hitPlane(o, { dmg: d.dmg, owner: player }, at); discHit(d, at, 14); } }
    if (d.life > 0) for (const tu of turrets) { if (tu.alive && !d.hit.has(tu) && segSphere(start, seg, tu.pos, tu.radius + d.r) >= 0) { d.hit.add(tu); hitTurret(tu, tu.pos.clone(), { dmg: d.dmg, owner: player }); discHit(d, tu.pos.clone()); if (d.life <= 0) break; } }
    if (d.life > 0 && CY.on && d.pos.y < CY.y + 12 + d.r) { const b = { team: 0, dmg: d.dmg, owner: player, life: 1 }; if (cyclesHitBullet(b, start, seg)) discHit(d, d.pos.clone(), 8); }
    if (d.life > 0 && (d.pos.y < H(d.pos.x, d.pos.z) + 1 || (CITYRUN && CITYRUN.inside(d.pos)))) discEnd(d, d.pos.clone());
    if (d.life <= 0) { d.g.visible = false; if (d.life > -1) d.life = 0; continue; }
    d.g.position.copy(d.pos); d.g.lookAt(_w3.copy(d.pos).add(d.vel)); d.g.children[2].rotation.z += dt * 24; d.g.children[0].rotation.z -= dt * 9; const fade = clamp(d.life / 0.3, 0, 1); d.g.scale.setScalar(d.r * (0.6 + 0.4 * fade));
    if (Math.random() < (QS.name === 'LOW' ? 0.5 : 1)) spawnP(_w3.copy(d.pos).add(_v.randomDirection().multiplyScalar(d.r * 0.8)), _v.copy(d.vel).multiplyScalar(0.05), CYAN, 0.45 + 0.4 * d.k, 0.35, 0, 8); }
  if (W.charging && player && player.alive) { const k = W.charge; chargeOrb.visible = true; chargeOrb.position.copy(player.pos).addScaledVector(player.fwd(_w1), 6.5).addScaledVector(player.upv(_w2), -0.3);
    const pulse = 1 + 0.15 * Math.sin(game.time * (20 + 30 * k)); chargeOrb.scale.setScalar((0.9 + 2.8 * k) * pulse); chargeOrb.material.color.setRGB(0.4, 1.2, 1.4).multiplyScalar(0.45 + 0.9 * k);
    if (Math.random() < 0.3 + 0.6 * k) { const off = _v.randomDirection().multiplyScalar(4 + 4 * k); const pp = spawnP(_w3.copy(chargeOrb.position).add(off), off.multiplyScalar(-3).add(player.vel), k > 0.95 ? new THREE.Color(1, 1, 1) : CYAN, 0.3, 0.32, 0, 6); }
  } else chargeOrb.visible = false; }
// --- EMP pulse ---
function fireEMP() { const p = player; empWave = { c: p.pos.clone(), t: 0, hit: new Set() }; empMesh.visible = true; WSFX.emp(); addTrauma(0.45); vignette(0.35); flash(p.pos, VIOLET, 50, 0.3); flash(p.pos, new THREE.Color(1, 1, 1), 14, 0.12); pulseCock('emp'); pulseCock('fire', 0.2);
  for (let k = 0; k < (QS.name === 'LOW' ? 40 : 90); k++) spawnP(p.pos, _v.randomDirection().multiplyScalar(80 + Math.random() * 120), Math.random() < 0.6 ? VIOLET : CYAN, 0.5 + Math.random() * 0.6, 0.7 + Math.random() * 0.4, 0, 10);
  breakLocks(p); game.empCount = 0; }
function stepEMP(dt) { if (!empWave) return; const E = empWave; E.t += dt; const k = clamp(E.t / 0.6, 0, 1), r = EMP_R * (1 - Math.pow(1 - k, 3)); if (player && player.alive) E.c.lerp(player.pos, 0.5);
  empMesh.position.copy(E.c); empMesh.scale.setScalar(Math.max(1, r)); empMat.uniforms.uA.value = clamp(1.25 - E.t / 0.9, 0, 1); empRing.material.opacity = clamp(1.3 - E.t / 0.8, 0, 1); empMat.uniforms.uT.value = game.time;
  for (const o of planes) { if (!o.alive || o.team === 0 || E.hit.has(o)) continue; if (o.pos.distanceTo(E.c) < r) { E.hit.add(o); o.stunT = o.type === 'gate' ? 2.2 : 3.6; o.locking = false; o.ai.lock = 0; o.ai.burst = 0; fireTokens.delete(o); game.empCount++;
      hitPlane(o, { dmg: o.type === 'gate' ? 0 : 14, owner: player }, o.pos.clone()); flash(o.pos, VIOLET, 30, 0.3); sparks(o.pos, VIOLET, 14, 30); } }
  for (const t of turrets) { if (!t.alive || E.hit.has(t)) continue; if (t.pos.distanceTo(E.c) < r) { E.hit.add(t); t.stunT = 5; t.lock = 0; game.empCount++; hitTurret(t, t.pos.clone(), { dmg: 16, owner: player }); flash(t.pos, VIOLET, 22, 0.3); } }
  if (CY.on) for (const cy of CY.list) { if (!cy.alive || cy.team === 0 || E.hit.has(cy)) continue; _w1.set(cy.x, CY.y + 1.6, cy.z); if (_w1.distanceTo(E.c) < r) { E.hit.add(cy); cy.hp -= 40; sparks(_w1, VIOLET, 8, 20); if (cy.hp <= 0) cyDerez(cy, player); } }
  for (const s of shells) if (s.life > 0 && s.pos.distanceTo(E.c) < r) { s.life = 0; flash(s.pos, VIOLET, 10, 0.2); }
  for (const b of bullets) if (b.life > 0 && b.team === 1 && b.pos.distanceTo(E.c) < r) b.life = 0;
  if (E.t > 0.62 && !E.msg) { E.msg = true; showMsg('EMP PULSE', game.empCount ? `${game.empCount} TARGET${game.empCount > 1 ? 'S' : ''} STUNNED` : 'NO TARGETS IN RANGE', 1.2); }
  if (E.t > 0.95) { empWave = null; empMesh.visible = false; } }
function stunAI(p, dt) { p.stunT -= dt; p.in.fire = false; p.in.boost = false; p.aimDir = null; p.locking = false; p.ai.lock = 0; p.ai.burst = 0; fireTokens.delete(p);
  p.in.bank = Math.sin(game.time * 6 + p.pos.x) * 0.7; p.in.yaw = 0; p.in.pitch = p.pos.y - H(p.pos.x, p.pos.z) < 120 ? 0.6 : -0.05;
  if (Math.random() < 0.25) spawnP(_w1.copy(p.pos).add(_v.randomDirection().multiplyScalar(p.radius)), _v.randomDirection().multiplyScalar(8), Math.random() < 0.5 ? VIOLET : new THREE.Color(1, 1, 1), 0.35, 0.3, 0, 8); }
// --- light-mines ---
function dropMine() { const p = player; const n = mines.find(x => x.life <= 0) || mines.reduce((a, b) => a.life < b.life ? a : b);
  n.pos.copy(p.pos).addScaledVector(p.fwd(_w1), -9).addScaledVector(p.upv(_w2), -1.5); n.vel.copy(p.vel).multiplyScalar(0.18); n.life = 28; n.age = 0; n.dmg = Math.max(70, p.dmg * 16);
  WSFX.mine(); flash(n.pos, MINEC, 12, 0.2); }
function mineBoom(n) { n.life = 0; const at = n.pos.clone(); flash(at, MINEC, 70, 0.35); flash(at, new THREE.Color(1, 1, 1), 24, 0.15); sparks(at, CYAN, 24, 44); ring(at, CYAN);
  for (let k = 0; k < 20; k++) spawnP(at, _v.randomDirection().multiplyScalar(20 + Math.random() * 30), Math.random() < 0.5 ? MINEC : new THREE.Color(1, 1, 1), 0.6 + Math.random() * 0.6, 0.6, 3);
  const a = audioPos(at); Aud.explode(Math.max(0.35, a.vol), a.pan, false);
  for (const o of planes) { if (!o.alive || o.team === 0) continue; const d = o.pos.distanceTo(at);
    if (o.type === 'gate') { for (const w of o.mesh.userData.weak) { if (w.hp <= 0) continue; const wp = w.g.getWorldPosition(new THREE.Vector3()); if (wp.distanceTo(at) < 45) hitGateWeak(o, w, wp, { dmg: n.dmg * 0.6, owner: player }); } continue; }
    if (d < 60) hitPlane(o, { dmg: n.dmg * (d < 25 ? 1 : 1 - (d - 25) / 45), owner: player }, o.pos.clone()); } }
function stepMines(dt) { let tick = false;
  for (let i = 0; i < NMAX; i++) { const n = mines[i]; if (n.life <= 0) { _m4.makeScale(0, 0, 0); mnMesh.setMatrixAt(i, _m4); continue; }
    n.life -= dt; n.age += dt; n.vel.multiplyScalar(Math.exp(-1.6 * dt)); n.pos.addScaledVector(n.vel, dt); const gh = H(n.pos.x, n.pos.z) + 6; if (n.pos.y < gh) n.pos.y = gh;
    if (CITYRUN && CITYRUN.inside(n.pos)) n.vel.multiplyScalar(-0.3);
    if (n.age > 0.6) { for (const o of planes) { if (!o.alive || o.team === 0) continue; if (o.pos.distanceTo(n.pos) < (o.type === 'gate' ? 60 : 32 + o.radius)) { mineBoom(n); break; } } }
    if (n.life > 0 && n.life < 0.1) mineBoom(n);
    if (n.life <= 0) { _m4.makeScale(0, 0, 0); mnMesh.setMatrixAt(i, _m4); continue; }
    const blink = (n.age * 2.5) % 1 < 0.18; if (blink && !n.bl) tick = true; n.bl = blink;
    _q.setFromEuler(_e3.set(n.age * 1.7, n.age * 2.3, 0)); _m4.compose(n.pos, _q, _s.setScalar(n.age < 0.6 ? 0.4 + n.age : 1 + (blink ? 0.25 : 0))); mnMesh.setMatrixAt(i, _m4); _c.copy(MINEC).multiplyScalar(blink ? 5 : 2.2); mnMesh.setColorAt(i, _c); }
  mnMesh.instanceMatrix.needsUpdate = true; if (mnMesh.instanceColor) mnMesh.instanceColor.needsUpdate = true; }
const _e3 = new THREE.Euler();
function wUpdate(dt) { stepMissiles(dt); stepDiscs(dt); stepEMP(dt); stepMines(dt);
  if (W.charging && (!player || !player.alive)) { W.charging = false; WSFX.chargeStop(); chargeOrb.visible = false; }
  const looping = !!(player && (player.hrK || 0) > 0.5);
  if (looping) W.loopIdle = 0; else { W.loopIdle += dt; if (W.loopIdle > 0.8) W.loopE = Math.min(1, W.loopE + dt / 5); }
  const lb = document.getElementById('rollBtn'); if (lb) { const kk = Math.round(W.loopE * 50) / 50; if (lb._k !== kk) { lb._k = kk; lb.style.setProperty('--k', kk); lb.style.setProperty('--lc', kk < 0.25 ? '#ff7a2a' : '#5ff4ff'); } lb.classList.toggle('looping', !!looping); } }
// hold-to-loop input state
const loopHold = { on: false, t0: 0, id: null, dir: 1, delay: 0.2, kind: '', tp: 0 };
function loopPress(kind, dir, delay) { loopHold.on = true; loopHold.t0 = game.time; loopHold.kind = kind; loopHold.dir = dir || 1; loopHold.delay = delay || 0.2; loopHold.tp = performance.now(); }
// ROLL: a quick tap = one barrel; holding past the delay = continuous barrel (meter). LOOP is handled on press (tap = Immelmann, double-tap / K = full loop).
function loopRelease() { if (loopHold.on && loopHold.kind === 'roll' && loopHold.delay < 8 && performance.now() - loopHold.tp < loopHold.delay * 1000 + 20) tryRoll(loopHold.dir || 1); loopHold.on = false; loopHold.id = null; }
// --- HUD: weapon rack, ammo / cooldown, lock-on, charge ring, loop bar ---
function rr(x, y, w, h, r) { hx.beginPath(); hx.moveTo(x + r, y); hx.lineTo(x + w - r, y); hx.quadraticCurveTo(x + w, y, x + w, y + r); hx.lineTo(x + w, y + h - r); hx.quadraticCurveTo(x + w, y + h, x + w - r, y + h); hx.lineTo(x + r, y + h); hx.quadraticCurveTo(x, y + h, x, y + h - r); hx.lineTo(x, y + r); hx.quadraticCurveTo(x, y, x + r, y); hx.closePath(); }
function drawWeaponsHUD(p) { if (!p.alive) return; const IW = viewW, IH = viewH, portrait = IH > IW, small = IH <= 500 || IW < 900, land = !portrait && IH <= 500;
  // lock-on reticle
  if (W.cur === 1 && W.lockT && W.lockT.alive !== false) { const s = project(W.lockT.pos); if (!s.behind) { const k = W.lock, sz = W.locked ? 22 : 60 - 38 * k, rot = W.locked ? 0 : game.time * 3;
      hx.save(); hx.translate(s.x, s.y); hx.rotate(rot + Math.PI / 4); hx.strokeStyle = W.locked ? '#ffe070' : 'rgba(255,208,96,.8)'; hx.shadowColor = '#ffb020'; hx.shadowBlur = 12; hx.lineWidth = W.locked ? 2.5 : 1.5; hx.strokeRect(-sz, -sz, sz * 2, sz * 2); hx.restore();
      hx.fillStyle = W.locked ? '#ffe070' : 'rgba(255,208,96,.8)'; hx.font = '700 10px Orb, sans-serif'; hx.fillText(W.locked ? (Math.sin(game.time * 16) > -0.3 ? 'LOCKED' : '') : 'LOCKING ' + Math.round(k * 100) + '%', s.x, s.y + sz + 18); hx.font = '600 10px Orb, sans-serif'; } }
  // charge ring around the crosshair
  if (W.charging) { const c = project(p.pos.clone().add(p.fwd().multiplyScalar(350))); if (!c.behind) { const k = W.charge; hx.lineWidth = 4; hx.strokeStyle = 'rgba(95,244,255,.2)'; hx.beginPath(); hx.arc(c.x, c.y, 30, 0, 7); hx.stroke();
      hx.strokeStyle = k >= 1 ? '#ffffff' : '#7ff8ff'; hx.shadowColor = '#5ff4ff'; hx.shadowBlur = 14; hx.beginPath(); hx.arc(c.x, c.y, 30, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2); hx.stroke(); hx.lineWidth = 1.5;
      hx.fillStyle = '#bffcff'; hx.font = '700 9px Orb, sans-serif'; hx.fillText(k >= 1 ? 'FULL CHARGE' : 'CHARGING', c.x, c.y + 48); hx.font = '600 10px Orb, sans-serif'; } }
  // weapon rack
  const n = WDEF.length, sw = land ? 44 : small ? 50 : 82, sh = land ? 24 : small ? 30 : 38, gap = land ? 3 : small ? 4 : 6, total = n * sw + (n - 1) * gap;
  const rightClear = land ? Math.min(250, Math.max(180, IW * 0.26)) : 0;
  const x0 = land ? Math.max(8, (IW - rightClear) / 2 - total / 2) : IW / 2 - total / 2;
  const y0 = land ? IH - 48 : portrait ? IH - 250 : IH - (small ? 44 : 64);
  const rackCx = x0 + total / 2;
  hx.textAlign = 'center';
  const showRack = !portrait && camBlend < 0.45;
  if (showRack) for (let i = 0; i < n; i++) { const D = WDEF[i], x = x0 + i * (sw + gap), sel = i === W.cur; const cdk = D.cd ? W.cd[i] / (D.k === 'emp' ? D.cd : D.cd + (D.k === 'disc' ? 0.4 : 0)) : 0; const empty = D.ammo && W.ammo[i] === 0;
    hx.shadowBlur = sel ? 14 : 0; hx.shadowColor = D.col; rr(x, y0, sw, sh, 4); hx.fillStyle = sel ? 'rgba(8,30,40,.78)' : 'rgba(0,12,20,.5)'; hx.fill(); hx.lineWidth = sel ? 2 : 1; hx.strokeStyle = sel ? D.col : 'rgba(150,230,255,.35)'; hx.stroke(); hx.shadowBlur = 0;
    if (cdk > 0) { hx.fillStyle = 'rgba(255,255,255,.12)'; hx.fillRect(x + 1, y0 + 1, (sw - 2) * cdk, sh - 2); }
    hx.fillStyle = empty ? 'rgba(255,120,60,.8)' : sel ? '#fff' : 'rgba(190,240,255,.75)'; hx.font = (small ? '700 9px' : '700 11px') + ' Orb, sans-serif'; hx.fillText(D.short, x + sw / 2, y0 + (small ? 13 : 16));
    if (!small) { hx.font = '600 7px Orb, sans-serif'; hx.fillStyle = 'rgba(160,230,255,.6)'; hx.textAlign = 'left'; hx.fillText(String(i + 1), x + 4, y0 + 9); hx.textAlign = 'center'; }
    // ammo pips / ready state
    const py = y0 + sh - (small ? 7 : 9);
    if (D.ammo) { const pw = Math.min(6, (sw - 12) / D.ammo - 2); const px0 = x + sw / 2 - (D.ammo * (pw + 2) - 2) / 2; for (let a = 0; a < D.ammo; a++) { hx.fillStyle = a < W.ammo[i] ? D.col : 'rgba(255,255,255,.15)'; hx.fillRect(px0 + a * (pw + 2), py, pw, 3); }
      if (W.ammo[i] < D.ammo) { hx.fillStyle = 'rgba(255,255,255,.35)'; hx.fillRect(x + 6, py + 4, (sw - 12) * (W.regenT[i] / D.regen), 1); } }
    else { hx.font = '600 7px Orb, sans-serif'; hx.fillStyle = cdk > 0 ? 'rgba(255,170,90,.9)' : D.col; hx.fillText(D.k === 'cannon' ? '∞' : cdk > 0 ? (W.cd[i]).toFixed(D.k === 'emp' ? 0 : 1) + 's' : 'READY', x + sw / 2, py + 3); } }
  // selected-weapon caption (always; it is the only rack element in portrait)
  if (camBlend < 0.45) { const D = WDEF[W.cur]; const cy0 = showRack ? y0 - 8 : y0; const a = showRack ? clamp(W.selT, 0, 1) : 1; const cx = showRack ? rackCx : IW / 2;
    if (a > 0) { hx.globalAlpha = a; hx.font = (small ? '700 10px' : '700 12px') + ' Orb, sans-serif'; hx.fillStyle = D.col; hx.shadowColor = D.col; hx.shadowBlur = 10; let t = D.name; if (!showRack) { t += D.ammo ? `  ${W.ammo[W.cur]}/${D.ammo}` : W.cd[W.cur] > 0 ? `  ${W.cd[W.cur].toFixed(0)}s` : ''; }
      hx.fillText(t, cx, cy0); hx.font = '600 8px Orb, sans-serif'; hx.fillStyle = 'rgba(190,240,255,.7)'; hx.shadowBlur = 0; hx.fillText(D.hint, cx, cy0 + (showRack ? -14 : 12)); hx.globalAlpha = 1; } }
  // loop energy bar
  { const looping = (p.hrK || 0) > 0.5; const bw = showRack ? Math.min(total, 220) : 150, bx = (showRack ? rackCx : IW / 2) - bw / 2, by = showRack ? y0 + sh + (small ? 4 : 9) : y0 + 26; const e = W.loopE;
    if (!bikeOn(p) && p.alive) { hx.fillStyle = 'rgba(0,12,20,.55)'; hx.fillRect(bx, by, bw, small ? 4 : 5); const col = e < 0.25 ? '#ff7a2a' : looping ? '#ffffff' : '#5ff4ff'; hx.fillStyle = col; hx.shadowColor = col; hx.shadowBlur = looping ? 12 : 6; hx.fillRect(bx, by, bw * e, small ? 4 : 5); hx.shadowBlur = 0;
      hx.font = '700 7px Orb, sans-serif'; hx.textAlign = 'right'; hx.fillStyle = looping ? '#fff' : 'rgba(160,240,255,.8)'; hx.fillText('ROLL', bx - 5, by + 5); hx.textAlign = 'center'; } }
  hx.lineWidth = 1.5; hx.font = '600 10px Orb, sans-serif'; }
// phone weapon-cycle button + roll-energy ring on the ROLL button (injected; index.html is owned by the PWA worker)
(() => { const st = document.createElement('style'); st.textContent = `#wpnBtn{right:calc(222px + env(safe-area-inset-right,0px));bottom:calc(36px + env(safe-area-inset-bottom,0px));--wc:#5ff4ff;border-color:var(--wc);flex-direction:column}
#wpnBtn span{color:var(--wc)}#wpnBtn::after{content:'WPN';position:absolute;bottom:7px;font-size:6px;letter-spacing:1px;color:rgba(200,245,255,.7)}
@media (max-height:500px){#wpnBtn{right:calc(188px + env(safe-area-inset-right,0px));bottom:calc(20px + env(safe-area-inset-bottom,0px))}}
@media (orientation:portrait){#wpnBtn{right:calc(146px + env(safe-area-inset-right,0px));bottom:calc(36px + env(safe-area-inset-bottom,0px))}}
@media (orientation:landscape) and (max-height:500px){#wpnBtn{width:50px;height:50px;right:calc(172px + var(--sar, env(safe-area-inset-right,0px)));bottom:calc(22px + var(--sab, env(safe-area-inset-bottom,0px)))}}
#camBtn{right:calc(222px + env(safe-area-inset-right,0px));bottom:calc(118px + env(safe-area-inset-bottom,0px))}
@media (max-height:500px){#camBtn{right:calc(188px + env(safe-area-inset-right,0px));bottom:calc(98px + env(safe-area-inset-bottom,0px))}}
@media (orientation:portrait){#camBtn{right:calc(48px + env(safe-area-inset-right,0px));bottom:calc(214px + env(safe-area-inset-bottom,0px))}}
@media (orientation:landscape) and (max-height:500px){#camBtn{width:50px;height:50px;right:calc(138px + var(--sar, env(safe-area-inset-right,0px)));bottom:calc(104px + var(--sab, env(safe-area-inset-bottom,0px)))}}
#rollBtn::before{content:'';position:absolute;inset:-6px;border-radius:50%;background:conic-gradient(var(--lc,#5ff4ff) calc(var(--k,1)*360deg),rgba(95,244,255,.1) 0);-webkit-mask:radial-gradient(circle,transparent 64%,#000 66%,#000 74%,transparent 76%);mask:radial-gradient(circle,transparent 64%,#000 66%,#000 74%,transparent 76%);pointer-events:none}
#rollBtn::after{content:'TAP · HOLD';position:absolute;bottom:6px;font-size:6px;letter-spacing:1px;color:rgba(200,245,255,.65)}#loopBtn::after{content:'TAP · x2';position:absolute;bottom:6px;font-size:6px;letter-spacing:1px;color:rgba(200,245,255,.65)}
#rollBtn.looping{background:radial-gradient(circle,rgba(255,255,255,.5),rgba(95,244,255,.15) 70%)}`; document.head.appendChild(st);
  const b = document.createElement('div'); b.id = 'wpnBtn'; b.className = 'mbtn'; b.innerHTML = '<span>GUN</span>'; const lb = document.getElementById('loopBtn'); lb.parentNode.insertBefore(b, lb.nextSibling);
  b.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); wSelect(W.cur + 1); b.classList.add('on'); setTimeout(() => b.classList.remove('on'), 200); }); })();
addEventListener('keydown', e => { if (game.state !== 'play' || game.paused) return; if (e.code === 'Space' && !e.repeat) W.latch = true; const m = /^Digit([1-5])$/.exec(e.code); if (m) wSelect(+m[1] - 1); });
addEventListener('pointerdown', e => { if (skipEat) return; if (game.state === 'play' && e.pointerType === 'mouse' && e.button === 0) W.latch = true; });
document.getElementById('fire').addEventListener('pointerdown', () => { if (skipEat) return; if (game.state === 'play') W.latch = true; });
let wheelT = 0; addEventListener('wheel', e => { if (game.state !== 'play' || game.paused || Math.abs(e.deltaY) < 4) return; const now = performance.now(); if (now - wheelT < 140) return; wheelT = now; wSelect(W.cur + (e.deltaY > 0 ? 1 : -1)); }, { passive: true });

// ======================= v10: light walls (Tron ribbons) =======================
const WALL = (() => {
  const CAP_P = 170, CAP_E = 28, MAXE = 10, MAXQ = CAP_P + CAP_E * MAXE;
  const pos = new Float32Array(MAXQ * 12), col = new Float32Array(MAXQ * 12), uv = new Float32Array(MAXQ * 8), idx = new Uint16Array(MAXQ * 6);
  for (let q = 0; q < MAXQ; q++) { const o = q * 4, k = q * 6; idx.set([o, o + 1, o + 2, o + 2, o + 1, o + 3], k); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2).setUsage(THREE.DynamicDrawUsage)); geo.setIndex(new THREE.BufferAttribute(idx, 1)); geo.setDrawRange(0, 0);
  const mat = new THREE.ShaderMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false, fog: false,
    vertexShader: 'varying vec3 vC; varying vec2 vU; void main(){ vC = color; vU = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec3 vC; varying vec2 vU; void main(){ float e = smoothstep(0.7,1.0,abs(vU.y*2.0-1.0)); float g = smoothstep(0.9,1.0,abs(fract(vU.x)*2.0-1.0)); gl_FragColor = vec4(min(vC*(0.3 + e*1.6 + g*0.5), vec3(1.15)), 1.0); }' });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = 5; scene.add(mesh);
  const C_P = new THREE.Color(0.08, 0.5, 1.45), C_E = new THREE.Color(1.5, 0.5, 0.12);
  function mk(cap) { return { cap, x: new Float32Array(cap), y: new Float32Array(cap), z: new Float32Array(cap), born: new Float32Array(cap), life: new Float32Array(cap), dead: new Uint8Array(cap), len: new Float32Array(cap), head: 0, n: 0, lx: 1e9, ly: 0, lz: 0, cum: 0 }; }
  const owners = new Map(); // plane -> ring
  let q = 0, T = 0;
  function ring(p) { let r = owners.get(p); if (!r) { r = mk(p.isPlayer ? (QS.name === 'LOW' ? 90 : QS.name === 'MED' ? 130 : CAP_P) : CAP_E); owners.set(p, r); } return r; } // v21: long player wall, quality-capped
  function at(r, i) { return (r.head - r.n + i + r.cap * 2) % r.cap; } // i-th oldest
  function push(r, p, life) { const k = r.head; r.x[k] = p.x; r.y[k] = p.y; r.z[k] = p.z; r.born[k] = T; r.life[k] = life; r.dead[k] = 0; if (r.n > 0) { const pr = (k + r.cap - 1) % r.cap; r.cum += Math.hypot(p.x - r.x[pr], p.z - r.z[pr]); } r.len[k] = r.cum; r.head = (k + 1) % r.cap; r.n = Math.min(r.cap, r.n + 1); }
  function cut(r) { r.lx = 1e9; if (r.n) { const k = (r.head + r.cap - 1) % r.cap; r.dead[k] = 1; } } // break the ribbon (teleport / respawn)
  function seg2(ax, az, bx, bz, cx, cz, dx, dz) { // closest points of two 2D segments -> [s, t, dist2]
    const d1x = bx - ax, d1z = bz - az, d2x = dx - cx, d2z = dz - cz, rx = ax - cx, rz = az - cz; const a = d1x * d1x + d1z * d1z, e = d2x * d2x + d2z * d2z, f = d2x * rx + d2z * rz; let s, t;
    if (a < 1e-6 && e < 1e-6) { s = t = 0; } else if (a < 1e-6) { s = 0; t = clamp(f / e, 0, 1); } else { const c = d1x * rx + d1z * rz; if (e < 1e-6) { t = 0; s = clamp(-c / a, 0, 1); } else { const b = d1x * d2x + d1z * d2z, den = a * e - b * b; s = den > 1e-6 ? clamp((b * f - c * e) / den, 0, 1) : 0; t = (b * s + f) / e; if (t < 0) { t = 0; s = clamp(-c / a, 0, 1); } else if (t > 1) { t = 1; s = clamp((b - c) / a, 0, 1); } } }
    const px = ax + d1x * s - (cx + d2x * t), pz = az + d1z * s - (cz + d2z * t); return [s, t, px * px + pz * pz]; }
  // test mover segment A->B (radius r) against a ring; returns {k, at} of the first wall segment hit, or null
  function hit(r, A, B, rad, h, grace) { for (let i = 0; i < r.n - 1; i++) { const k0 = at(r, i), k1 = at(r, i + 1); if (r.dead[k0]) continue; const age = T - r.born[k1]; if (age < grace || age > r.life[k1]) continue;
      const [s, t, d2] = seg2(A.x, A.z, B.x, B.z, r.x[k0], r.z[k0], r.x[k1], r.z[k1]); if (d2 > rad * rad) continue;
      const my = A.y + (B.y - A.y) * s, wy = r.y[k0] + (r.y[k1] - r.y[k0]) * t; if (Math.abs(my - wy) < h + rad * 0.6) return { k: k1, i, x: r.x[k0] + (r.x[k1] - r.x[k0]) * t, y: wy, z: r.z[k0] + (r.z[k1] - r.z[k0]) * t }; } return null; }
  function breakAt(r, i) { for (let j = Math.max(0, i - 1); j <= Math.min(r.n - 2, i + 1); j++) r.dead[at(r, j)] = 1; }
  const _A = { x: 0, y: 0, z: 0 }, _B = { x: 0, y: 0, z: 0 }, _P = { x: 0, y: 0, z: 0 };
  const W = { owners, T: () => T, ring, hit, cut, on: true,
    clear() { owners.clear(); geo.setDrawRange(0, 0); sfxWallHum(0, 0); },
    setActive(v) { W.on = v; mesh.visible = v; },
    update(dt) { if (!W.on) return; T += dt; const pl = player; const lowQ = QS.name === 'LOW', maxE = lowQ ? 4 : QS.name === 'MED' ? 7 : MAXE;
      // choose enemies that get walls (nearest, within range), refreshed twice a second
      W.selT = (W.selT || 0) - dt; if (W.selT <= 0) { W.selT = 0.5; const L = planes.filter(o => o.alive && o.team !== 0 && o.type !== 'gate' && !o.chase && pl && pl.alive && o.pos.distanceToSquared(pl.pos) < 1300 * 1300).sort((a, b) => a.pos.distanceToSquared(pl.pos) - b.pos.distanceToSquared(pl.pos)); for (const o of planes) o.wallOn = false; for (let i = 0; i < Math.min(maxE, L.length); i++) L[i].wallOn = true; for (const o of planes) if (o.alive && o.cutter) o.wallOn = true; }
      for (const o of planes) { if (!o.alive) { if (owners.has(o)) owners.delete(o); continue; } if (o.type === 'gate' || o.parked) continue; const isP = o.isPlayer; if (!(isP || o.wallOn) || o.grounded || (isP && bikeOn(o))) { if (!isP && owners.has(o) && !o.wallOn) { /* let it fade */ } if ((o.grounded || bikeOn(o)) && isP) { const r = owners.get(o); if (r) cut(r); } continue; }
        const r = ring(o); const sp = Math.max(0.07 * (o.spd || 80), 16) * (isP ? 1 : 1.25);
        _P.x = o.pos.x - o.vel.x * 0.04; _P.y = o.pos.y; _P.z = o.pos.z - o.vel.z * 0.04;
        if (r.lx > 1e8 || (_P.x - r.lx) ** 2 + (_P.y - r.ly) ** 2 + (_P.z - r.lz) ** 2 > sp * sp) { if (r.lx < 1e8 && (_P.x - r.lx) ** 2 + (_P.z - r.lz) ** 2 > 260 * 260) cut(r); push(r, _P, isP ? (o.boosting ? 14 : 11) : 2.3); r.lx = _P.x; r.ly = _P.y; r.lz = _P.z; } }
      // collisions
      if (pl && pl.alive && !pl.grounded) { const rp = owners.get(pl);
        if (rp) for (const o of planes) { if (!o.alive || o.team === 0 || o.type === 'gate' || o.chase || o.parked || !o._pp) continue; _A.x = o._pp.x; _A.y = o._pp.y; _A.z = o._pp.z; _B.x = o.pos.x; _B.y = o.pos.y; _B.z = o.pos.z;
          const h = hit(rp, _A, _B, o.radius * 0.55 + 1, 5.5, 0.3); if (h) { breakAt(rp, h.i); wallBoom(h, C_P); if (o.variant !== 'carrier') { { const a = audioPos(o.pos); sfxWallDerez(Math.max(0.5, a.vol), a.pan); } ebBoom(o.pos.clone(), o.vel ? o.vel.clone().multiplyScalar(0.5) : new THREE.Vector3(), true); showMsg('TRAIL KILL', ((ENEMY[o.type] && ENEMY[o.type].name) || 'ENEMY') + ' · +' + ((ENEMY[o.type] && ENEMY[o.type].score) || 100), 1.0); o.hp = 0; game.trailKill = true; o.kill(pl, false); game.trailKill = false; } else if ((o.wallCd || 0) < T) { o.wallCd = T + 0.8; { const a = audioPos(o.pos); sfxWallHit(Math.max(0.5, a.vol), a.pan); } hitPlane(o, { dmg: o.maxHp * 0.3, owner: pl }, o.pos.clone()); showMsg('LIGHT WALL', 'DIRECT HIT', 0.7); } } }
        if (!(pl.evadeT > 0) && (W.pCd || 0) < T) { _A.x = pl._pp ? pl._pp.x : pl.pos.x; _A.y = pl._pp ? pl._pp.y : pl.pos.y; _A.z = pl._pp ? pl._pp.z : pl.pos.z; _B.x = pl.pos.x; _B.y = pl.pos.y; _B.z = pl.pos.z;
          for (const [o, r] of owners) { if (o === pl || !o.alive) continue; const h = hit(r, _A, _B, pl.radius * 0.6 + 1, 6, 0.25); if (h) { breakAt(r, h.i); W.pCd = T + 0.9; wallBoom(h, C_E); if (!GOD) { pl.hp -= 8; if (pl.hp <= 0) { pl.kill(o, false); break; } } pl.spd *= 0.93; addTrauma(0.4); vignette(0.5); SHIELD.hit(new THREE.Vector3(h.x, h.y, h.z)); sfxWallHit(1, 0); showMsg('LIGHT WALL', 'BARREL ROLL TO PASS THROUGH', 0.9, true); break; } } } }
      { let md = 1e9, mx = 0; if (pl && pl.alive) for (const [o, r] of owners) { if (o === pl || !o.alive) continue; for (let i = 0; i < r.n; i++) { const k = at(r, i); if (r.dead[k] || T - r.born[k] > r.life[k]) continue; const dx = r.x[k] - pl.pos.x, dy = r.y[k] - pl.pos.y, dz = r.z[k] - pl.pos.z, d = dx * dx + dy * dy + dz * dz; if (d < md) { md = d; mx = dx; } } }
        const rr = _v.set(1, 0, 0).applyQuaternion(camera.quaternion); sfxWallHum(md < 1e8 ? clamp(1 - Math.sqrt(md) / 150, 0, 1) : 0, clamp(mx / (Math.sqrt(md) + 1) * rr.x * 1.1, -1, 1)); }
      for (const o of planes) { if (!o._pp) o._pp = new THREE.Vector3(); o._pp.copy(o.pos); }
      // build ribbon geometry
      q = 0; for (const [o, r] of owners) { const isP = o.isPlayer, H2 = isP ? 6.5 : 7, base = isP ? C_P : C_E; let prevK = -1; const cp = camera.position, op = o.pos; const fp = k => { if (!isP) return 1; const dx = r.x[k] - op.x, dy = r.y[k] - op.y, dz = r.z[k] - op.z, ds = Math.sqrt(dx * dx + dy * dy + dz * dz), ex = r.x[k] - cp.x, ey = r.y[k] - cp.y, ez = r.z[k] - cp.z, dc = Math.sqrt(ex * ex + ey * ey + ez * ez); return clamp((ds - 10) / 55, 0, 1) * clamp((dc - 6) / 60, 0, 1); };
        for (let i = 0; i < r.n && q < MAXQ; i++) { const k = at(r, i); const age = T - r.born[k]; if (age > r.life[k]) { prevK = -1; continue; } if (prevK >= 0 && !r.dead[prevK]) { const k0 = prevK; const f0 = fp(k0), f1 = fp(k), a0 = clamp((r.life[k0] - (T - r.born[k0])) / (isP ? 3 : 0.7), 0, 1) * clamp((T - r.born[k0]) / 0.05 + 0.3, 0, 1) * f0 * f0, a1 = clamp((r.life[k] - age) / (isP ? 3 : 0.7), 0, 1) * clamp(age / 0.05 + 0.3, 0, 1) * f1 * f1, h0 = H2 * (0.3 + 0.7 * f0), h1 = H2 * (0.3 + 0.7 * f1); const o4 = q * 12, u4 = q * 8; const x0 = r.x[k0], y0 = r.y[k0], z0 = r.z[k0], x1 = r.x[k], y1 = r.y[k], z1 = r.z[k];
            pos[o4] = x0; pos[o4 + 1] = y0 - h0; pos[o4 + 2] = z0; pos[o4 + 3] = x0; pos[o4 + 4] = y0 + h0; pos[o4 + 5] = z0; pos[o4 + 6] = x1; pos[o4 + 7] = y1 - h1; pos[o4 + 8] = z1; pos[o4 + 9] = x1; pos[o4 + 10] = y1 + h1; pos[o4 + 11] = z1;
            for (let v = 0; v < 4; v++) { const a = v < 2 ? a0 : a1; col[o4 + v * 3] = base.r * a; col[o4 + v * 3 + 1] = base.g * a; col[o4 + v * 3 + 2] = base.b * a; }
            const ua = r.len[k0] / 36, ub = r.len[k] / 36; uv[u4] = ua; uv[u4 + 1] = 0; uv[u4 + 2] = ua; uv[u4 + 3] = 1; uv[u4 + 4] = ub; uv[u4 + 5] = 0; uv[u4 + 6] = ub; uv[u4 + 7] = 1; q++; }
          prevK = k; }
        // connect the newest sample to the ship's tail so the ribbon is unbroken
        if (!isP && r.n && q < MAXQ && o.alive && !o.grounded) { const k0 = (r.head + r.cap - 1) % r.cap; if (!r.dead[k0] && T - r.born[k0] < r.life[k0]) { const a0 = clamp((r.life[k0] - (T - r.born[k0])) / 0.7, 0, 1), o4 = q * 12, u4 = q * 8; const tx = o.pos.x - o.vel.x * 0.05, ty = o.pos.y, tz = o.pos.z - o.vel.z * 0.05;
            pos[o4] = r.x[k0]; pos[o4 + 1] = r.y[k0] - H2; pos[o4 + 2] = r.z[k0]; pos[o4 + 3] = r.x[k0]; pos[o4 + 4] = r.y[k0] + H2; pos[o4 + 5] = r.z[k0]; pos[o4 + 6] = tx; pos[o4 + 7] = ty - H2; pos[o4 + 8] = tz; pos[o4 + 9] = tx; pos[o4 + 10] = ty + H2; pos[o4 + 11] = tz;
            for (let v = 0; v < 4; v++) { const a = v < 2 ? a0 : 1; col[o4 + v * 3] = base.r * a; col[o4 + v * 3 + 1] = base.g * a; col[o4 + v * 3 + 2] = base.b * a; }
            const ua = r.len[k0] / 36, ub = (r.len[k0] + Math.hypot(tx - r.x[k0], tz - r.z[k0])) / 36; uv[u4] = ua; uv[u4 + 1] = 0; uv[u4 + 2] = ua; uv[u4 + 3] = 1; uv[u4 + 4] = ub; uv[u4 + 5] = 0; uv[u4 + 6] = ub; uv[u4 + 7] = 1; q++; } } }
      geo.setDrawRange(0, q * 6); for (const n of ['position', 'color', 'uv']) geo.attributes[n].needsUpdate = true; },
    // light AI avoidance: enemies look ~0.9 s ahead for the player's wall and (60%) jink away
    steer(p, dt) { if (!W.on || p.chase || p.cityRunner || p.type === 'gate' || !player || !player.alive) return; const rp = owners.get(player); if (!rp) return;
      p.wAv = (p.wAv || 0) - dt; p.wChk = (p.wChk || 0) - dt;
      if (p.wChk <= 0) { p.wChk = 0.12; if (p.wAv <= 0) { _A.x = p.pos.x; _A.y = p.pos.y; _A.z = p.pos.z; _B.x = p.pos.x + p.vel.x * 0.9; _B.y = p.pos.y + p.vel.y * 0.9; _B.z = p.pos.z + p.vel.z * 0.9; const h = hit(rp, _A, _B, p.radius + 8, 4.2, 0.2); if (h && Math.random() < 0.6) { p.wAv = 0.8; p.wB = Math.random() < 0.5 ? -1 : 1; } } }
      if (p.wAv > 0) { p.in.bank = p.wB; p.in.pitch = 0.9; p.in.fire = false; } } };
  function wallBoom(h, c) { const at = new THREE.Vector3(h.x, h.y, h.z); flash(at, c, 26, 0.22); sparks(at, c, 14, 34); for (let k = 0; k < 8; k++) spawnP(at, _v.randomDirection().multiplyScalar(12 + Math.random() * 16), c, 0.5, 0.5, 3); const a = audioPos(at); Aud.explode(Math.max(0.3, a.vol) * 0.6, a.pan, false); }
  return W; })();

// ---------- camera ----------
const smooth01 = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
const hudEl = document.getElementById('hud'); hudEl.style.transition = 'opacity .6s';
let introT = 0, INTRO = 3.2; const _io = new THREE.Vector3(), _il = new THREE.Vector3();
let trauma = 0, skipEat = false; function addTrauma(a) { trauma = Math.min(1, trauma + a); }
function cineActive() { return game && game.state === 'play' && !game.paused && (introT > 0.05 || CINE.inCine()); }
function liftSfx(kind) {
  if (kind === 'rumbleStart') { Aud.thunder(0, 0.42, 0); Aud.whoosh(0.4); sfxWallHum(0.5, 0); }
  else if (kind === 'rumbleStop') sfxWallHum(0, 0);
  else if (kind === 'lock') { Aud.gate(); Aud.whoosh(0.45); }
  else if (kind === 'snap') Aud.click();
  else if (kind === 'assemble') { Aud.whoosh(0.8); if (Aud.mech) Aud.mech('grind', 0.7); }
  else if (kind === 'ignite') Aud.boost();
  else if (kind === 'liftoff') Aud.whoosh(1);
  else if (Aud.mech && /^(clank|servo|hiss|grind|hydraulic)$/.test(kind)) Aud.mech(kind);
}
function skipCine() {
  if (!cineActive() || performance.now() < (CINE.armT || 0)) return false;
  introT = 0; CINE.skip(); postUniforms.uBars.value = 0;
  const el = document.getElementById('skipHint'); if (el) el.classList.remove('on');
  if (hudEl) hudEl.style.opacity = '';
  if (hud2d) hud2d.style.opacity = '';
  document.body.classList.remove('cine');
  return true;
}
const _cq = new THREE.Quaternion(), camQ = new THREE.Quaternion(), camPos = new THREE.Vector3();
// ---------- v18: cockpit v2 (curved canopy) + floor ship reflection ----------
let camFP = false, camBlend = 0;
try { camFP = localStorage.getItem('skygrid_cam') === 'cockpit'; } catch (e) { }
// BLOOM_CHASE / BLOOM_COCK set by applyLevelGrade
const cockG = new THREE.Group(); cockG.visible = false; cockG.frustumCulled = false; cockG.renderOrder = 8;
const cockU = { stick: null, thr: null, att: null, attBall: null, ctx: null, tex: null, lastMfd: 0, fireT: 0, empT: 0, sparkT: 0, wpn: null, warn: null, gun: null, boostBar: null, boss: null, crack: null, crackMat: null, sparks: null, rim: null, rimCol: null, btns: null };
let camBoost = 0;
(function makeCockpitFrame() {
  // v18: curved canopy + sculpted dash. All static metal/dark/neon merged (few draw calls).
  // Neon and lights stay tone-mapped and under the bloom threshold so the canopy does not wash out.
  const metal = new THREE.MeshStandardMaterial({ color: 0x1a2832, metalness: 0.72, roughness: 0.4, emissive: 0x0c2430, emissiveIntensity: 0.9, toneMapped: true });
  const dark = new THREE.MeshStandardMaterial({ color: 0x101820, metalness: 0.55, roughness: 0.55, emissive: 0x08141c, emissiveIntensity: 0.8, toneMapped: true });
  const neon = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x5ff4ff).multiplyScalar(0.52), toneMapped: true });
  const neonD = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x2a7a88).multiplyScalar(0.7), toneMapped: true });
  const bake = (geo, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    const g = geo.clone();
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)));
    return g;
  };
  const mergeGeoms = (geos) => {
    let pc = 0, ic = 0;
    for (const g of geos) {
      if (!g.getAttribute('normal')) g.computeVertexNormals();
      if (!g.getAttribute('uv')) { const n = g.getAttribute('position').count; const uv = new Float32Array(n * 2); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); }
      pc += g.getAttribute('position').count; ic += g.index ? g.index.count : g.getAttribute('position').count;
    }
    const pos = new Float32Array(pc * 3), nrm = new Float32Array(pc * 3), uv = new Float32Array(pc * 2), idx = new Uint32Array(ic);
    let po = 0, io = 0;
    for (const g of geos) {
      const p = g.getAttribute('position'), n = g.getAttribute('normal'), u = g.getAttribute('uv');
      pos.set(p.array, po * 3); if (n) nrm.set(n.array, po * 3); if (u) uv.set(u.array, po * 2);
      if (g.index) { const a = g.index.array; for (let i = 0; i < a.length; i++) idx[io++] = a[i] + po; }
      else { for (let i = 0; i < p.count; i++) idx[io++] = i + po; }
      po += p.count;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    out.setIndex(new THREE.BufferAttribute(idx, 1));
    for (const g of geos) g.dispose();
    return out;
  };
  const tube = (pts, r, segs = 16, rad = 5) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], p[1], p[2]))), segs, r, rad, false);
  const metalG = [], darkG = [], neonG = [];

  // Wraparound arched canopy (no center strut — center view stays clear)
  const arch = [[-0.78, -0.34, -0.62], [-0.82, -0.06, -0.88], [-0.70, 0.28, -1.02], [-0.38, 0.48, -1.08], [0, 0.54, -1.10], [0.38, 0.48, -1.08], [0.70, 0.28, -1.02], [0.82, -0.06, -0.88], [0.78, -0.34, -0.62]];
  metalG.push(tube(arch, 0.018, 20, 5));
  neonG.push(tube(arch, 0.007, 20, 4));
  // rear brow
  const brow = [[-0.62, 0.30, -0.40], [-0.30, 0.42, -0.36], [0, 0.46, -0.34], [0.30, 0.42, -0.36], [0.62, 0.30, -0.40]];
  metalG.push(tube(brow, 0.016, 12, 5));
  neonG.push(tube(brow, 0.006, 12, 4));
  // side rails, curved back from the arch ends to the brow
  for (const sd of [-1, 1]) {
    metalG.push(tube([[sd * 0.78, -0.34, -0.62], [sd * 0.74, 0.02, -0.50], [sd * 0.62, 0.30, -0.40]], 0.015, 8, 5));
    neonG.push(tube([[sd * 0.79, -0.33, -0.60], [sd * 0.75, 0.02, -0.49], [sd * 0.63, 0.30, -0.39]], 0.006, 8, 4));
    // sleek tapered struts well off-center
    metalG.push(tube([[sd * 0.46, 0.42, -1.06], [sd * 0.42, 0.10, -0.94], [sd * 0.40, -0.30, -0.78]], 0.009, 8, 4));
  }
  // curved bottom coaming (smile)
  const coam = [[-0.80, -0.34, -0.60], [-0.42, -0.30, -0.78], [0, -0.28, -0.86], [0.42, -0.30, -0.78], [0.80, -0.34, -0.60]];
  metalG.push(tube(coam, 0.016, 14, 5));
  neonG.push(tube(coam, 0.0065, 14, 4));

  // Alert rim (same arch, slightly thicker visual — color swaps on warn/damage)
  const rimGeo = tube(arch.map(p => [p[0] * 1.01, p[1] + 0.002, p[2] - 0.004]), 0.0045, 20, 4);
  const rimCol = new THREE.Color(0x5ff4ff).multiplyScalar(0.45);
  const rimMat = new THREE.MeshBasicMaterial({ color: rimCol, toneMapped: true });
  const rim = new THREE.Mesh(rimGeo, rimMat); rim.frustumCulled = false; cockG.add(rim); cockU.rim = rim; cockU.rimCol = rimCol;

  // Sculpted dashboard: five wedge segments in a smile, plus side consoles
  for (let i = -2; i <= 2; i++) {
    const a = i * 0.18, x = Math.sin(a) * 0.62, z = -0.58 - Math.cos(a) * 0.08, y = -0.355;
    darkG.push(bake(new THREE.BoxGeometry(0.34, 0.15, 0.36), x, y, z, 0.38, 0, -a * 0.55));
    metalG.push(bake(new THREE.BoxGeometry(0.33, 0.016, 0.34), x, y + 0.078, z - 0.01, 0.38, 0, -a * 0.55));
  }
  neonG.push(bake(new THREE.BoxGeometry(1.05, 0.004, 0.008), 0, -0.268, -0.52, 0.15, 0, 0));
  // side consoles, angled in
  for (const sd of [-1, 1]) {
    darkG.push(bake(new THREE.BoxGeometry(0.22, 0.12, 0.30), sd * 0.72, -0.34, -0.48, 0.22, 0, sd * -0.35));
    metalG.push(bake(new THREE.BoxGeometry(0.20, 0.012, 0.26), sd * 0.72, -0.275, -0.47, 0.22, 0, sd * -0.35));
  }
  // dense button rows as a cheap canvas strip on the lip (updated with MFDs)
  const bcv = document.createElement('canvas'); bcv.width = 512; bcv.height = 64;
  const btx = new THREE.CanvasTexture(bcv);
  btx.minFilter = THREE.LinearFilter; btx.magFilter = THREE.LinearFilter; btx.generateMipmaps = false;
  if ('SRGBColorSpace' in THREE) btx.colorSpace = THREE.SRGBColorSpace;
  const btnMat = new THREE.MeshBasicMaterial({ map: btx, toneMapped: true, color: 0xc8dce0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const btn = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.075), btnMat);
  btn.position.set(0, -0.252, -0.50); btn.rotation.x = -0.95; btn.frustumCulled = false; cockG.add(btn);
  cockU.btns = { ctx: bcv.getContext('2d'), tex: btx };

  const addMerged = (geos, mat) => { const m = new THREE.Mesh(mergeGeoms(geos), mat); m.frustumCulled = false; cockG.add(m); return m; };
  addMerged(metalG, metal); addMerged(darkG, dark); addMerged(neonG, neon);

  // wraparound glass + glints (very low opacity, tone-mapped)
  const glass = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0.35, 1.05), new THREE.MeshBasicMaterial({ color: 0x071820, transparent: true, opacity: 0.05, depthWrite: false, toneMapped: true, side: THREE.DoubleSide }));
  glass.scale.set(0.86, 0.62, 1.12); glass.position.set(0, 0.02, -0.12); glass.frustumCulled = false; cockG.add(glass);
  const glintMat = new THREE.MeshBasicMaterial({ color: 0xa8e8f0, transparent: true, opacity: 0.07, depthWrite: false, toneMapped: true });
  const glintA = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.035), glintMat);
  glintA.position.set(-0.18, 0.32, -0.92); glintA.rotation.z = 0.45; glintA.frustumCulled = false; cockG.add(glintA);
  const glintB = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.02), glintMat);
  glintB.position.set(0.34, 0.22, -0.90); glintB.rotation.z = -0.3; glintB.frustumCulled = false; cockG.add(glintB);

  // low-HP crack / glitch overlay on the glass
  const ccv = document.createElement('canvas'); ccv.width = 256; ccv.height = 256;
  const cctx = ccv.getContext('2d');
  cctx.clearRect(0, 0, 256, 256);
  cctx.strokeStyle = 'rgba(180,220,230,0.85)'; cctx.lineWidth = 1.2;
  const cracks = [[128, 40, 90, 90, 70, 150, 40, 200], [128, 40, 170, 80, 200, 140, 230, 190], [90, 90, 130, 130, 110, 200], [170, 80, 160, 160, 200, 220]];
  for (const c of cracks) { cctx.beginPath(); cctx.moveTo(c[0], c[1]); for (let i = 2; i < c.length; i += 2) cctx.lineTo(c[i], c[i + 1]); cctx.stroke(); }
  cctx.strokeStyle = 'rgba(255,80,40,0.35)'; cctx.lineWidth = 0.8;
  cctx.beginPath(); cctx.moveTo(70, 150); cctx.lineTo(128, 180); cctx.lineTo(200, 140); cctx.stroke();
  const ctex = new THREE.CanvasTexture(ccv); ctex.minFilter = THREE.LinearFilter; ctex.generateMipmaps = false;
  const crackMat = new THREE.MeshBasicMaterial({ map: ctex, transparent: true, opacity: 0, depthWrite: false, toneMapped: true, side: THREE.DoubleSide });
  const crack = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0.35, 1.05), crackMat);
  crack.scale.set(0.855, 0.615, 1.115); crack.position.set(0, 0.02, -0.12); crack.frustumCulled = false; crack.visible = false; cockG.add(crack);
  cockU.crack = crack; cockU.crackMat = crackMat;

  // live MFD (one canvas, three slightly splayed screens, nicer styling)
  const cv = document.createElement('canvas'); cv.width = 768; cv.height = 256;
  const ctx = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv);
  tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false;
  if ('SRGBColorSpace' in THREE) tex.colorSpace = THREE.SRGBColorSpace;
  const mfdMat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: true, color: 0xffffff, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const mfd = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.22), mfdMat);
  mfd.position.set(0, -0.278, -0.445); mfd.rotation.x = -0.88; mfd.frustumCulled = false; cockG.add(mfd);
  cockU.ctx = ctx; cockU.tex = tex; cockU.mfd = mfd;

  // 5 physical weapon buttons (instanced)
  const wGeo = new THREE.CylinderGeometry(0.016, 0.018, 0.012, 8);
  const wMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: true });
  const wpn = new THREE.InstancedMesh(wGeo, wMat, 5); wpn.frustumCulled = false; wpn.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  if (wpn.instanceColor) wpn.instanceColor.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < 5; i++) {
    _m4.compose(new THREE.Vector3((i - 2) * 0.048, -0.248, -0.455), _q.setFromEuler(new THREE.Euler(0.4, 0, 0)), _s.set(1, 1, 1));
    wpn.setMatrixAt(i, _m4); wpn.setColorAt(i, new THREE.Color(0x1a333c));
  }
  cockG.add(wpn); cockU.wpn = wpn;

  // lights: gun/muzzle, missile warn (L+R), boss, boost bar
  const lamp = (c, r, x, y, z) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(0.7), toneMapped: true })); m.position.set(x, y, z); m.frustumCulled = false; cockG.add(m); return m; };
  cockU.gun = lamp(0x5ff4ff, 0.018, 0.0, -0.228, -0.40);
  cockU.warn = [lamp(0xff4a30, 0.022, -0.52, -0.210, -0.58), lamp(0xff4a30, 0.022, 0.52, -0.210, -0.58)];
  cockU.boss = lamp(0xff9a40, 0.018, 0.30, -0.220, -0.48);
  const bb = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.01, 0.012), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff9a40).multiplyScalar(0.35), toneMapped: true }));
  bb.position.set(-0.58, -0.268, -0.42); bb.frustumCulled = false; cockG.add(bb); cockU.boostBar = bb;

  // damage sparks (hidden until hit / low HP)
  const sparks = new THREE.Group(); sparks.visible = false; sparks.frustumCulled = false;
  const spMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff6a30).multiplyScalar(0.7), toneMapped: true, transparent: true, opacity: 0.85, depthWrite: false });
  for (let i = 0; i < 5; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.004), spMat); s.position.set((i - 2) * 0.16, -0.24 - (i % 2) * 0.04, -0.48); sparks.add(s); }
  cockG.add(sparks); cockU.sparks = sparks;

  // flight stick (center) with trigger light
  const stick = new THREE.Group(); stick.frustumCulled = false;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.016, 0.14, 7), metal); shaft.position.y = 0.07; stick.add(shaft);
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.055, 7), metal); grip.position.y = 0.13; grip.rotation.x = 0.25; stick.add(grip);
  const trig = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.022, 0.010), neonD); trig.position.set(0, 0.105, 0.018); stick.add(trig); cockU.trig = trig;
  const hat = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.01, 0.016), neonD); hat.position.y = 0.162; stick.add(hat);
  stick.position.set(0.02, -0.355, -0.40); cockG.add(stick); cockU.stick = stick;

  // throttle lever, left console
  const thr = new THREE.Group(); thr.frustumCulled = false;
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.02, 0.10), metal); thr.add(base);
  const lever = new THREE.Group(); const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.09, 6), metal); rod.position.y = 0.045; lever.add(rod);
  const knob = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.016, 0.018), neonD); knob.position.y = 0.09; lever.add(knob);
  lever.position.z = 0.02; thr.add(lever); thr.position.set(-0.58, -0.30, -0.42); cockG.add(thr); cockU.thr = lever; cockU.thrKnob = knob;

  // attitude indicator (ball + ring)
  const att = new THREE.Group(); att.frustumCulled = false;
  const ringA = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.004, 6, 16), neonD); att.add(ringA);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.030, 12, 8), new THREE.MeshBasicMaterial({ color: 0x0a1820, toneMapped: true })); att.add(ball);
  const hor = new THREE.Mesh(new THREE.PlaneGeometry(0.056, 0.004), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffb060).multiplyScalar(0.7), toneMapped: true })); hor.position.z = 0.031; ball.add(hor);
  att.position.set(-0.22, -0.248, -0.455); att.rotation.x = -0.3; cockG.add(att); cockU.att = att; cockU.attBall = ball;
})();
scene.add(cockG);
function pulseCock(kind, v) {
  if (kind === 'fire') cockU.fireT = Math.max(cockU.fireT, v || 0.16);
  else if (kind === 'emp') cockU.empT = Math.max(cockU.empT, v || 0.9);
  else if (kind === 'hit') cockU.sparkT = Math.max(cockU.sparkT, v || 0.35);
}
function updateMfd(force) {
  const c = cockU.ctx, tex = cockU.tex; if (!c || !tex) return;
  const now = performance.now(); if (!force && now - cockU.lastMfd < 125) return; cockU.lastMfd = now;
  const p = player, Wd = WDEF, wcur = W.cur;
  const emp = cockU.empT > 0, low = p ? p.hp / p.maxHp < 0.35 : false;
  c.fillStyle = emp ? '#120418' : '#02080c'; c.fillRect(0, 0, 768, 256);
  const panel = (x, y, w, h, title) => {
    c.fillStyle = 'rgba(10,36,44,0.96)'; c.strokeStyle = low ? 'rgba(255,110,50,0.9)' : 'rgba(95,244,255,0.9)'; c.lineWidth = 2.5;
    c.beginPath(); const r = 12; c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r); c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h); c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r); c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = 'rgba(95,244,255,0.55)'; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(x + 6, y + 16); c.lineTo(x + 6, y + 6); c.lineTo(x + 16, y + 6); c.moveTo(x + w - 6, y + 16); c.lineTo(x + w - 6, y + 6); c.lineTo(x + w - 16, y + 6); c.stroke();
    c.fillStyle = '#b4ffff'; c.font = '800 18px Orb, sans-serif'; c.textAlign = 'left'; c.fillText(title, x + 16, y + 24);
  };
  panel(8, 8, 244, 240, 'FLT'); panel(262, 8, 244, 240, 'SYS'); panel(516, 8, 244, 240, 'RADAR');
  const row = (x, y, k, v, col) => { c.fillStyle = '#8ad4de'; c.font = '700 16px Orb, sans-serif'; c.textAlign = 'left'; c.fillText(k, x, y); c.fillStyle = col || '#f4ffff'; c.font = '800 30px Orb, sans-serif'; c.textAlign = 'right'; c.fillText(v, x + 216, y); };
  const bar = (x, y, w, h, k, col) => { c.fillStyle = '#06151a'; c.fillRect(x, y, w, h); c.strokeStyle = col; c.lineWidth = 1; c.strokeRect(x, y, w, h); c.fillStyle = col; c.fillRect(x + 2, y + 2, Math.max(0, (w - 4) * clamp(k, 0, 1)), h - 4); };
  if (p) {
    const alt = Math.max(0, Math.round(p.pos.y - H(p.pos.x, p.pos.z)));
    row(24, 70, 'SPD', String(Math.round(p.spd * 3.6)), p.boosting ? '#ffb060' : '#e8ffff');
    row(24, 114, 'ALT', String(alt), '#e8ffff');
    row(24, 158, 'THR', Math.round(p.throttle * 100) + '%', p.boosting ? '#ffb060' : '#e8ffff');
    bar(24, 190, 212, 18, p.throttle, p.boosting ? '#ff9a40' : '#5ff4ff');
    if (p.boosting) { c.fillStyle = '#ff9a40'; c.font = '700 12px Orb, sans-serif'; c.textAlign = 'left'; c.fillText('AB', 24, 228); bar(50, 216, 186, 10, p.boost, '#ff9a40'); }
    const D = Wd[wcur]; const hp = clamp(p.hp / p.maxHp, 0, 1);
    row(278, 70, 'WPN', D.short, D.col);
    const ammo = D.ammo ? (W.ammo[wcur] + '/' + D.ammo) : (D.k === 'disc' && W.charging ? Math.round(W.charge * 100) + '%' : D.k === 'emp' ? (W.cd[wcur] > 0 ? Math.ceil(W.cd[wcur]) + 's' : 'RDY') : 'OK');
    row(278, 114, D.k === 'emp' ? 'CHG' : 'AMMO', ammo, D.col);
    row(278, 158, 'HP', Math.round(hp * 100) + '%', hp < 0.35 ? '#ff6a14' : '#e8ffff');
    bar(278, 190, 212, 18, hp, hp < 0.35 ? '#ff6a14' : '#5ff4ff');
    const B = planes.find(o => o.alive && o.variant === 'carrier');
    if (B) { c.fillStyle = '#ff9a40'; c.font = '800 14px Orb, sans-serif'; c.textAlign = 'left'; c.fillText('BOSS  PHASE ' + (B.ai.phase || 1) + '/3', 278, 228); }
  }
  const cx = 638, cy = 148, R = 82;
  c.fillStyle = '#021018'; c.beginPath(); c.arc(cx, cy, R, 0, 7); c.fill();
  c.strokeStyle = 'rgba(95,244,255,.5)'; c.lineWidth = 1.4; c.beginPath(); c.arc(cx, cy, R, 0, 7); c.stroke();
  c.strokeStyle = 'rgba(95,244,255,.2)'; c.beginPath(); c.arc(cx, cy, R * 0.66, 0, 7); c.arc(cx, cy, R * 0.33, 0, 7); c.moveTo(cx - R, cy); c.lineTo(cx + R, cy); c.moveTo(cx, cy - R); c.lineTo(cx, cy + R); c.stroke();
  const sweep = (game.time || 0) * 1.6;
  c.strokeStyle = 'rgba(95,244,255,.35)'; c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + Math.sin(sweep) * R, cy - Math.cos(sweep) * R); c.stroke();
  if (p && level) {
    const f = p.fwd(_v); const heading = Math.atan2(f.x, -f.z); const sc = R / Math.max(400, level.mapR * 0.55);
    const to = (x, z) => { const dx = x - p.pos.x, dz = z - p.pos.z, cs = Math.cos(-heading), sn = Math.sin(-heading); return [cx + (dx * cs - dz * sn) * sc, cy + (dx * sn + dz * cs) * sc]; };
    c.save(); c.beginPath(); c.arc(cx, cy, R - 1, 0, 7); c.clip();
    let n = 0;
    for (const e of planes) {
      if (!e.alive || e === p) continue; if (++n > 14) break;
      let [x, y] = to(e.pos.x, e.pos.z); const l = Math.hypot(x - cx, y - cy);
      if (l > R - 4) { const k = (R - 4) / l; x = cx + (x - cx) * k; y = cy + (y - cy) * k; }
      c.fillStyle = e.locking ? '#ff3020' : (e.leader || e.type === 'gate' || e.type === 'gunship' ? '#ff6a14' : '#ff9a40');
      c.beginPath(); c.arc(x, y, 3.2, 0, 7); c.fill();
    }
    c.restore();
    c.fillStyle = '#fff'; c.beginPath(); c.moveTo(cx, cy - 9); c.lineTo(cx + 6, cy + 7); c.lineTo(cx, cy + 2); c.lineTo(cx - 6, cy + 7); c.closePath(); c.fill();
  }
  // scanlines
  c.fillStyle = 'rgba(0,0,0,0.18)'; for (let y = 8; y < 256; y += 3) c.fillRect(0, y, 768, 1);
  if (emp) {
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 10; i++) { const y = Math.random() * 256, h = 4 + Math.random() * 18; c.fillStyle = Math.random() < 0.5 ? 'rgba(180,80,255,0.35)' : 'rgba(80,255,255,0.25)'; c.fillRect(0, y, 768, h); }
    const ox = (Math.random() - 0.5) * 28; c.drawImage(c.canvas, ox, (Math.random() - 0.5) * 8);
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = '#e0a0ff'; c.font = '800 22px Orb, sans-serif'; c.textAlign = 'center'; c.fillText('// SIGNAL LOSS //', 384, 140);
  }
  if (low && !emp) { c.fillStyle = 'rgba(255,40,20,' + (0.08 + 0.08 * Math.sin((game.time || 0) * 18)) + ')'; c.fillRect(0, 0, 768, 256); }
  tex.needsUpdate = true;
  // button strip
  const b = cockU.btns; if (b && b.ctx) {
    const bc = b.ctx; bc.fillStyle = '#071016'; bc.fillRect(0, 0, 512, 64);
    for (let i = 0; i < 18; i++) { const on = ((game.time || 0) * 3 + i * 0.4) % 3 < (p && p.boosting ? 1.6 : 0.4); bc.fillStyle = on ? '#2a6a74' : '#122028'; bc.fillRect(8 + i * 14, 8, 10, 10); bc.fillStyle = on ? '#5ff4ff' : '#1a3338'; bc.beginPath(); bc.arc(13 + i * 14, 36, 4, 0, 7); bc.fill(); }
    if (p && p.boosting) { bc.fillStyle = '#ff9a40'; bc.fillRect(400, 8, 100, 48); bc.fillStyle = '#1a0c00'; bc.font = '800 18px Orb, sans-serif'; bc.textAlign = 'center'; bc.fillText('AB', 450, 38); }
    b.tex.needsUpdate = true;
  }
}
function syncCockpit(k, dt = 0.016) {
  const on = k > 0.08;
  cockG.visible = on;
  if (bloom) bloom.strength = BLOOM_CHASE + (BLOOM_COCK - BLOOM_CHASE) * k;
  if (!on) return;
  cockG.position.copy(camera.position);
  cockG.quaternion.copy(camera.quaternion);
  const s = 0.4 + 0.6 * clamp((k - 0.08) / 0.5, 0, 1);
  cockG.scale.setScalar(s);
  if (cockU.mfd) {
    // On wide short phones (844x390) the RADAR MFD's right edge sat under FIRE/BOOST.
    const aspect = viewW / Math.max(1, viewH);
    const k = clamp((aspect - 1.65) / 0.45, 0, 1);
    cockU.mfd.scale.set(1 - 0.30 * k, 1 - 0.08 * k, 1);
    cockU.mfd.position.set(-0.125 * k, -0.280 - 0.010 * k, -0.450 - 0.02 * k);
  }
  const p = player; dt = Math.min(0.05, dt || 0.016);
  cockU.fireT = Math.max(0, cockU.fireT - dt);
  cockU.empT = Math.max(0, cockU.empT - dt);
  cockU.sparkT = Math.max(0, cockU.sparkT - dt);
  if (p && p.in && p.in.fire && WDEF[W.cur] && WDEF[W.cur].k === 'cannon') cockU.fireT = Math.max(cockU.fireT, 0.08);
  if (cockU.stick && p) {
    const I = p.in || {};
    let zx = -(I.bank || 0) * 0.28, xx = (I.pitch || 0) * 0.22;
    const M = p.man; if (M) { if (M.type === 'roll') zx += -M.dir * 0.9 * Math.sin((M.a || M.t || 0) * 2); else xx += 0.5 * Math.sin((M.a || 0) * 0.8); }
    cockU.stick.rotation.z = zx; cockU.stick.rotation.x = xx;
  }
  if (cockU.thr && p) {
    const bo = p.boosting ? 1 : (p.throttle || 0);
    const ang = -0.15 - bo * 0.85 - (p.boosting ? 0.35 : 0);
    cockU.thr.rotation.x = ang;
    if (cockU.thrKnob) cockU.thrKnob.material.color.set(p.boosting ? 0xcc7a30 : 0x2a7a88).multiplyScalar(p.boosting ? 0.8 : 0.7);
  }
  if (cockU.attBall && p) {
    let bank = 0, pitch = 0; try { bank = p.bankAngle(); } catch (e) { }
    try { pitch = Math.asin(clamp(p.fwd(_v).y, -1, 1)); } catch (e) { }
    cockU.attBall.rotation.z = -bank; cockU.attBall.rotation.x = pitch;
  }
  if (cockU.wpn) {
    for (let i = 0; i < 5; i++) {
      const D = WDEF[i]; const sel = i === W.cur;
      const col = sel ? new THREE.Color(D.col || 0x5ff4ff).multiplyScalar(0.75) : new THREE.Color(0x1a333c);
      cockU.wpn.setColorAt(i, col);
    }
    if (cockU.wpn.instanceColor) cockU.wpn.instanceColor.needsUpdate = true;
  }
  const fireOn = cockU.fireT > 0;
  if (cockU.gun) cockU.gun.material.color.set(fireOn ? 0x9ff8ff : 0x1a333c).multiplyScalar(fireOn ? 0.85 : 0.5);
  if (cockU.trig) cockU.trig.material.color.set(fireOn ? 0x9ff8ff : 0x2a7a88).multiplyScalar(fireOn ? 0.85 : 0.7);
  let lockOn = false, inbound = !!(game.threatM && game.threatM.on);
  if (p) for (const e of planes) { if (e.alive && e.locking && e !== p) { lockOn = true; break; } }
  const blink = Math.sin((game.time || 0) * 22) > 0;
  const warnOn = (inbound || lockOn) && blink;
  if (cockU.warn) for (const w of cockU.warn) { w.visible = true; w.material.color.set(warnOn ? 0xff4a30 : 0x2a1010).multiplyScalar(warnOn ? 0.9 : 0.4); }
  const B = planes.find(o => o.alive && o.variant === 'carrier');
  if (cockU.boss) { const onB = !!B; cockU.boss.material.color.set(onB ? 0xff9a40 : 0x2a1a10).multiplyScalar(onB && blink ? 0.85 : 0.4); }
  if (cockU.boostBar && p) {
    const kB = p.boosting ? 1 : (p.boost || 0) * 0.35;
    cockU.boostBar.material.color.set(p.boosting ? 0xff9a40 : 0x6a3a18).multiplyScalar(0.4 + 0.5 * kB);
    cockU.boostBar.scale.set(0.6 + 1.2 * (p.boosting ? 1 : p.throttle || 0), 1, 1);
  }
  const hp = p ? p.hp / p.maxHp : 1;
  if (p && p.hitT > 0) cockU.sparkT = Math.max(cockU.sparkT, p.hitT);
  const dmg = hp < 0.4 || cockU.sparkT > 0;
  if (cockU.crack) { const a = hp < 0.45 ? clamp((0.45 - hp) / 0.45, 0, 1) * 0.7 : 0; cockU.crack.visible = a > 0.04 || cockU.empT > 0; if (cockU.crackMat) cockU.crackMat.opacity = Math.max(a, cockU.empT > 0 ? 0.35 : 0); }
  if (cockU.sparks) {
    const show = dmg && (cockU.sparkT > 0 || (hp < 0.35 && Math.sin((game.time || 0) * 17) > 0.3));
    cockU.sparks.visible = !!show;
    if (show) for (const s of cockU.sparks.children) { s.position.x += (Math.random() - 0.5) * 0.01; s.visible = Math.random() > 0.35; }
  }
  if (cockU.rim && cockU.rimCol) {
    if (warnOn) cockU.rimCol.set(0xff4a30).multiplyScalar(0.7);
    else if (hp < 0.3) cockU.rimCol.set(0xff6a14).multiplyScalar(0.55);
    else if (B) cockU.rimCol.set(0xff9a40).multiplyScalar(0.5);
    else cockU.rimCol.set(0x5ff4ff).multiplyScalar(0.45);
    cockU.rim.material.color.copy(cockU.rimCol);
  }
  if (k > 0.35) updateMfd(false);
}

function setCamFP(on, snap) {
  camFP = !!on;
  if (snap) camBlend = (camFP && introT <= 0) ? 1 : 0;
  try { localStorage.setItem('skygrid_cam', camFP ? 'cockpit' : 'chase'); } catch (e) { }
  const b = document.getElementById('camBtn'); if (b) { b.classList.toggle('on', camFP); b.setAttribute('aria-pressed', camFP ? 'true' : 'false'); }
}
function toggleCam() { setCamFP(!camFP); if (Aud && Aud.click) Aud.click(); }
setCamFP(camFP, false);

// Sharp floor silhouette + soft glow of the player's ship (readable on iPhone LOW).
// A view-ray projected 3D mesh smeared thin triangles and hid the neon outline;
// this stamps a crisp planform (yaw-aligned, pitch-foreshortened) with a glow halo.
let shipGhost = null, ghostMat = null, ghostGlow = null, ghostEdge = null;
function makeShipGhost() {
  if (shipGhost) return shipGhost;
  const pts = (typeof JET_BLADE !== 'undefined') ? mirrorX(JET_BLADE) : [[0, -7.4], [4.3, 2.2], [0, 5.0], [-4.3, 2.2]];
  const shape = new THREE.Shape();
  pts.forEach(([x, z], i) => i ? shape.lineTo(x, -z) : shape.moveTo(x, -z));
  shape.closePath();
  const silGeo = new THREE.ShapeGeometry(shape, 2);
  const silMat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(0x9af6ff) }, uOp: { value: 0.92 }, uGlow: { value: new THREE.Color(0x5ee4f0) } },
    vertexShader: `varying vec2 vUv; void main(){ vUv=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 uColor,uGlow; uniform float uOp; varying vec2 vUv;
      void main(){
        float r=length(vUv)/5.4;
        float edge=smoothstep(0.0,0.18,r)*smoothstep(1.05,0.78,r);
        vec3 col=mix(uColor,uGlow,clamp(edge,0.0,1.0));
        float a=uOp*(0.72+0.28*edge);
        gl_FragColor=vec4(col,a);
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: true, fog: false,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4
  });
  const underMat = new THREE.MeshBasicMaterial({ color: 0x021018, transparent: true, opacity: 0.7, depthWrite: false, toneMapped: true, fog: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const under = new THREE.Mesh(silGeo, underMat); under.rotation.x = -Math.PI / 2; under.position.y = -0.01; under.scale.set(1.08, 1.08, 1); under.frustumCulled = false;
  const sil = new THREE.Mesh(silGeo, silMat); sil.rotation.x = -Math.PI / 2; sil.frustumCulled = false;
  // crisp outline
  const loop = [];
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; loop.push(a[0], 0.02, a[1], b[0], 0.02, b[1]); }
  const edge = fatLines(loop, 0xb4ffff, 1.25, 2.4);
  edge.traverse(o => {
    if (o.material) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = 0.9; o.material.depthWrite = false; o.material.toneMapped = true; o.material.fog = false; }
    o.frustumCulled = false;
  });
  // soft glow halo
  const gcv = document.createElement('canvas'); gcv.width = 128; gcv.height = 128;
  const gcx = gcv.getContext('2d');
  const grd = gcx.createRadialGradient(64, 64, 8, 64, 64, 62);
  grd.addColorStop(0, 'rgba(140,240,255,0.85)'); grd.addColorStop(0.35, 'rgba(80,210,230,0.4)'); grd.addColorStop(1, 'rgba(40,160,190,0)');
  gcx.fillStyle = grd; gcx.fillRect(0, 0, 128, 128);
  const gtex = new THREE.CanvasTexture(gcv); gtex.minFilter = THREE.LinearFilter; gtex.generateMipmaps = false;
  const glowMatG = new THREE.MeshBasicMaterial({ map: gtex, transparent: true, opacity: 0.7, depthWrite: false, toneMapped: true, fog: false, side: THREE.DoubleSide });
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(16, 20), glowMatG); glow.rotation.x = -Math.PI / 2; glow.position.y = 0.02; glow.frustumCulled = false;
  const root = new THREE.Group(); root.add(glow); root.add(under); root.add(sil); root.add(edge);
  root.visible = false; root.frustumCulled = false; root.renderOrder = 2; scene.add(root);
  shipGhost = root; ghostMat = silMat; ghostGlow = glowMatG; ghostEdge = edge;
  return root;
}
function syncShipGhost() {
  if (!shipGhost) makeShipGhost();
  if (CINE.kind === 'lift' && CINE.t > 0) { shipGhost.visible = false; return; }
  const p = player;
  const play = !!(p && p.alive && game.state === 'play' && camBlend < 0.7 && !(p.bk && p.bk.m > 0.3));
  if (!play) { shipGhost.visible = false; return; }
  const gy = H(p.pos.x, p.pos.z);
  const h = p.pos.y - gy;
  // stay clear through typical flight (80–150), fade out only very high
  const fade = clamp(1 - Math.max(0, h - 90) / 260, 0, 1);
  if (fade < 0.05 || h < 0.8 || camera.position.y < gy + 0.8) { shipGhost.visible = false; return; }
  const f = p.fwd(_v);
  const yaw = Math.atan2(-f.x, -f.z);
  const flat = clamp(Math.hypot(f.x, f.z), 0.28, 1);
  const sc = p.mesh ? p.mesh.scale.x : 1;
  shipGhost.visible = true;
  // sit clearly above terrain AND the 0.4-thick runway slab on level 1
  shipGhost.position.set(p.pos.x, gy + 0.62, p.pos.z);
  shipGhost.rotation.set(0, yaw, 0);
  shipGhost.scale.set(sc * 1.12, 1, sc * flat * 1.12);
  if (ghostMat) ghostMat.uniforms.uOp.value = 0.78 + 0.18 * fade;
  if (ghostGlow) ghostGlow.opacity = 0.5 + 0.3 * fade;
}

function drawCockpitLadder(p) {
  if (camBlend < 0.28 || !p || !p.alive) return;
  const a = clamp((camBlend - 0.28) / 0.55, 0, 1);
  const cx = viewW / 2, cy = viewH * 0.46;
  const fwd = p.fwd(_v); const pitch = Math.asin(clamp(fwd.y, -1, 1)) * 180 / Math.PI;
  let bank = 0; try { bank = p.bankAngle(); } catch (e) { }
  hx.save(); hx.translate(cx, cy); hx.rotate(-bank * 0.9);
  hx.shadowBlur = 0; hx.lineWidth = 1.2;
  hx.strokeStyle = `rgba(160,250,255,${0.5 * a})`; hx.fillStyle = `rgba(191,252,255,${0.7 * a})`;
  hx.font = '600 8px Orb, sans-serif';
  const px = viewH / 58;
  for (let d = -40; d <= 40; d += 10) {
    if (!d) continue;
    const y = -(d - pitch) * px; if (Math.abs(y) > viewH * 0.34) continue;
    const w = d % 20 === 0 ? 26 : 16;
    hx.beginPath(); hx.moveTo(-w - 6, y); hx.lineTo(-8, y); hx.moveTo(8, y); hx.lineTo(w + 6, y); hx.stroke();
    if (d % 20 === 0) { hx.textAlign = 'right'; hx.fillText(String(d), -w - 10, y + 3); hx.textAlign = 'left'; hx.fillText(String(d), w + 10, y + 3); }
  }
  const hy = pitch * px;
  hx.strokeStyle = `rgba(255,170,80,${0.4 * a})`;
  hx.beginPath(); hx.moveTo(-64, hy); hx.lineTo(-14, hy); hx.moveTo(14, hy); hx.lineTo(64, hy); hx.stroke();
  hx.restore();
}

function updateCamera(dt, snap) {
  const p = player; if (!p) return;
  const target = p.alive ? p : null;
  const wantFP = !!(camFP && introT <= 0 && !(CINE.kind === 'lift' && CINE.t > 0));
  if (snap) camBlend = wantFP ? 1 : 0;
  else camBlend += ((wantFP ? 1 : 0) - camBlend) * (1 - Math.exp(-6 * dt));
  const k = camBlend * camBlend * (3 - 2 * camBlend);
  if (target) {
    { let tq = p.q; if ((p.hrK || 0) > 0.01) { const f = p.fwd(_v); if (Math.abs(f.y) < 0.97) { _m4.lookAt(_v2.set(0, 0, 0), f, _up); _q.setFromRotationMatrix(_m4); tq = _cq.copy(p.q).slerp(_q, clamp(p.hrK * 1.2, 0, 1)); } }
      tq = _cq.copy(tq); if (camQ.dot(tq) < 0) tq.set(-tq.x, -tq.y, -tq.z, -tq.w); // v30: shortest-path slerp (r186 Quaternion has no negate)
      camQ.slerp(tq, snap ? 1 : 1 - Math.exp(-(7 + 8 * (p.bk ? smooth01(p.bk.camK) : 0)) * dt)); }
    const portrait = viewH > viewW;
    camBoost += (((p.boosting && p.alive) ? 1 : 0) - camBoost) * (snap ? 1 : 1 - Math.exp(-5 * dt));
    const bkK = p.bk ? smooth01(p.bk.camK) : 0;
    const distBase = (15 + p.spd * 0.012) * (portrait ? 1.5 : 1);
    const dist = lerp(distBase * (1 - 0.2 * camBoost), (14.4 + p.spd * 0.016) * (portrait ? 1.38 : 1) * (1 - 0.1 * camBoost), bkK);
    { const gz = 1 - 0.55 * bkK; for (const m of Object.values(terrainMats)) if (m.uniforms.uGraze) m.uniforms.uGraze.value = gz; }
    const altH = p.pos.y - H(p.pos.x, p.pos.z);
    const lowLook = clamp((50 - altH) / 40, 0, 1) * (1 - bkK); // look down a little when low so the floor reflection stays in frame
    const offY = lerp((portrait ? 8 : 6.0) * (1 - 0.06 * camBoost) + 5 * lowLook, portrait ? 6.6 : 5.9, bkK);
    const off = new THREE.Vector3(0, offY, dist).applyQuaternion(camQ);
    const chaseWant = p.pos.clone().add(off); const ghC = H(chaseWant.x, chaseWant.z) + 3; if (chaseWant.y < ghC) chaseWant.y = ghC;
    const cockOff = new THREE.Vector3(0, lerp(0.72, 0.62, bkK), lerp(0.55, -0.6, bkK)).applyQuaternion(camQ);
    const cockWant = p.pos.clone().add(cockOff);
    const want = chaseWant.lerp(cockWant, k);
    camPos.lerp(want, snap ? 1 : 1 - Math.exp(-(7.2 + 5 * camBoost + 16 * bkK) * dt));
    camera.position.copy(camPos);
    const pu = new THREE.Vector3(0, 1, 0).applyQuaternion(camQ), pf = new THREE.Vector3(0, 0, -1).applyQuaternion(camQ);
    const bkChase = 0.35 * clamp((0.8 - Math.abs(pf.y)) / 0.3, 0, 1) * clamp((pu.y - 0.05) / 0.4, 0, 1);
    // v30: keep a little world-up when the ship is on its side so camera.up / lookAt don't flicker around the 0.1 threshold
    const bkMin = 0.14 * clamp((0.5 - Math.abs(pu.y)) / 0.5, 0, 1);
    const bk = lerp(Math.max(bkChase, bkMin), 0.08, k);
    const up = pu.lerp(_up, bk).normalize(); camera.up.copy(up);
    camera.lookAt(p.pos.clone().add(p.fwd().multiplyScalar(lerp(lerp(40, 26, bkK), 28, k) + 10 * camBoost)).addScaledVector(up, lerp(lerp(3, 0.4, bkK), 0.15, k) - 7 * lowLook * (1 - k)));
    if (introT > 0) { // v7 intro fly-by: arc from ahead-right of the ship round to the chase position, letterboxed
      introT = Math.max(0, introT - (snap ? 0 : dt)); const ik = 1 - introT / INTRO, e = ik * ik * (3 - 2 * ik); const yaw = Math.atan2(-p.fwd().x, -p.fwd().z);
      const L1 = level && level.idx === 0; const ph = (1 - e) * (L1 ? 3.05 : 2.5), r = lerp(L1 ? 78 : 46, 16, e), hh = lerp(L1 ? 22 : 14, 6, e);
      _io.set(Math.sin(ph) * r, hh, Math.cos(ph) * r).applyAxisAngle(_up, yaw).add(p.pos); const gh = H(_io.x, _io.z) + 2; if (_io.y < gh) _io.y = gh;
      const b = smooth01((ik - 0.72) / 0.28); camera.position.lerpVectors(_io, camPos, b); camera.up.lerp(_up, 1 - b).normalize();
      _il.copy(p.pos).lerp(p.pos.clone().add(p.fwd().multiplyScalar(40)), b); camera.lookAt(_il);
    }
    postUniforms.uBars.value = lerp(postUniforms.uBars.value, introT > 0.35 ? 1 : 0, 1 - Math.exp(-5 * Math.max(dt, 0.016)));
    const hudO = introT > 0.5 ? '0.15' : ''; if (hudEl.style.opacity !== hudO) hudEl.style.opacity = hudO;
    const fovChase = (portrait ? 80 : 64) + (p.spd - 40) * 0.08 + camBoost * 8 + 5 * bkK;
    const fovCock = (portrait ? 78 : 70) + (p.spd - 40) * 0.06 + camBoost * 5;
    camera.fov = lerp(camera.fov, lerp(fovChase, fovCock, k), 1 - Math.exp(-5 * dt)); if (p.boosting) trauma = Math.max(trauma, 0.12);
    camera.near = k > 0.45 ? 0.12 : 0.5;
  } else { camera.lookAt(p.pos); }
  CINE.applyCamera(camera, { player: p, cock: k > 0.45, introT, chasePos: camPos }, dt);
  trauma = Math.max(0, trauma - dt * 1.4); const s = trauma * trauma;
  { const tt = postUniforms.uTime.value;
    if (s > 0) { camera.position.x += (Math.sin(tt * 47.1) * 2.8 + Math.sin(tt * 23.3) * 1.2) * s;
      camera.position.y += (Math.cos(tt * 41.7) * 2.5 + Math.sin(tt * 19.1)) * s; camera.rotateZ(Math.sin(tt * 33.0) * 0.05 * s); }
    if (!feelCine()) {
      camera.position.add(camKick);
      if (FEEL.kick > 0) { const k = FEEL.kick; camera.position.x += Math.sin(tt * 91.0) * k * 1.2; camera.position.y += Math.cos(tt * 77.0) * k * 0.95; camera.rotateZ(Math.sin(tt * 61.0) * 0.03 * k); }
    }
    if (p && p.alive && !bikeOn(p) && !snap) {
      const spdK = clamp((p.spd - 95) / 85, 0, 1);
      const manK = Math.min(1, Math.abs(p.bv || 0) * 0.12 + Math.abs(p.pv || 0) * 0.15 + (p.hrK || 0) * 0.45 + (p.boosting ? 0.55 : 0) * (0.6 + 0.4 * camBoost));
      const vib = spdK * 0.045 + manK * 0.07;
      if (vib > 0.002) {
        camera.position.x += Math.sin(tt * 63.0) * vib * 0.22;
        camera.position.y += Math.cos(tt * 71.0) * vib * 0.16;
        camera.rotateZ(Math.sin(tt * 52.0) * vib * 0.01);
      }
    }
  }
  const cineOn = introT > 0.2 || CINE.inCine();
  postUniforms.uBars.value = lerp(postUniforms.uBars.value, cineOn ? 1 : 0, 1 - Math.exp(-5 * Math.max(dt, 0.016)));
  const hudO = (cineOn && (introT > 0.5 || CINE.inCine()) && !(CINE.inCine() && CINE.t <= 0.35)) ? '0.14' : '';
  if (hudEl.style.opacity !== hudO) hudEl.style.opacity = hudO;
  if (hud2d) hud2d.style.opacity = (CINE.kind === 'lift' && CINE.t > 0.2) ? '0' : '';
  document.body.classList.toggle('cine', !!cineOn);
  const skip = document.getElementById('skipHint'); if (skip) skip.classList.toggle('on', cineOn);
  const liftOn = CINE.kind === 'lift' && CINE.t > 0;
  if (p && p.mesh) p.mesh.visible = !(p.alive && k > 0.55) || (CINE.inCine() && !liftOn);
  if (liftOn && p && p.mesh) p.mesh.visible = false;
  if (p && p.mesh && p.mesh.userData.bikeHide) p.mesh.visible = false;
  if (!CINE.inCine()) syncCockpit(k * (1 - (p && p.bk ? smooth01(p.bk.camK) : 0)), dt); else { cockG.visible = false; if (p && p.mesh && !liftOn) p.mesh.visible = true; }
  camera.updateProjectionMatrix();
}

// ---------- HUD ----------
const hud2d = $('hud2d'), hx = hud2d.getContext('2d');
function hudResize() { hud2d.width = viewW * HUD_DPR; hud2d.height = viewH * HUD_DPR; applyCanvasCss(); }
hudResize();
const mm = $('minimap'), mx = mm.getContext('2d');
let msgTimer = 0;
function showMsg(t, sub = '', dur = 2.2, orange = false) { const m = $('msg'); m.innerHTML = t + (sub ? `<small>${sub}</small>` : ''); m.style.opacity = 1; m.classList.toggle('orange', orange); msgTimer = dur; }
let vigT = 0; function vignette(a) { vigT = Math.max(vigT, a); }
function project(v) { const p = v.clone().project(camera); return { x: (p.x * .5 + .5) * viewW, y: (-p.y * .5 + .5) * viewH, z: p.z, behind: p.z > 1 }; }
function drawHUD(dt) {
  hx.setTransform(HUD_DPR, 0, 0, HUD_DPR, 0, 0); hx.clearRect(0, 0, viewW, viewH);
  const p = player; if (!p) return;
  hx.lineWidth = 1.5; hx.font = '600 10px Orb, sans-serif'; hx.textAlign = 'center';
  // crosshair
  if (p.alive) { const c = project(p.pos.clone().add(p.fwd().multiplyScalar(350)));
    if (!c.behind) { hx.strokeStyle = 'rgba(160,250,255,.9)'; hx.shadowColor = '#5ff4ff'; hx.shadowBlur = 8; hx.beginPath(); hx.arc(c.x, c.y, 14, 0, Math.PI * 2);
      for (const [a, b] of [[[-26, 0], [-16, 0]], [[16, 0], [26, 0]], [[0, -26], [0, -16]], [[0, 16], [0, 26]]]) { hx.moveTo(c.x + a[0], c.y + a[1]); hx.lineTo(c.x + b[0], c.y + b[1]); } hx.stroke();
      if (game.hitMarker > 0) {
        const kill = FEEL.markKill > 0; const u = kill ? FEEL.markKill : game.hitMarker;
        const pop = 1 + 0.85 * Math.min(1, u / 0.07); const a = 6 * pop, b = (kill ? 16 : 13) * pop;
        hx.strokeStyle = kill ? '#ffe7a0' : '#fff'; hx.shadowColor = kill ? '#ffb040' : '#fff'; hx.shadowBlur = kill ? 18 : 12; hx.lineWidth = kill ? 2.6 : 2;
        hx.beginPath(); for (const s of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { hx.moveTo(c.x + s[0] * a, c.y + s[1] * a); hx.lineTo(c.x + s[0] * b, c.y + s[1] * b); } hx.stroke();
        if (kill) { hx.beginPath(); hx.arc(c.x, c.y, 10 * pop, 0, Math.PI * 2); hx.stroke(); }
        hx.lineWidth = 1.5; hx.shadowBlur = 8;
      } } }
  // enemy target boxes
  let best = null, bestD = 1e9; const cx = viewW / 2, cy = viewH / 2;
  let anyLock = false;
  const tlist = planes.filter(e => e.alive && e.team !== p.team); for (const t of turrets) if (t.alive && t.pos.distanceToSquared(p.pos) < 1800 * 1800) tlist.push(t);
  for (const e of tlist) { const dist = e.pos.distanceTo(p.pos); const s = project(e.pos); if (e.locking) anyLock = true;
    const on = !s.behind && s.x > 0 && s.x < viewW && s.y > 0 && s.y < viewH;
    if (on) { const sz = e.type === 'gate' ? clamp(1400 / dist * 24, 30, 150) : clamp(1400 / dist * (e.type === 'gunship' ? 8 : e.isTurret ? 5 : 6), e.isTurret ? 10 : 16, 70); const locked = e === game.lockTarget; const col = locked ? '#ff3b2a' : e.isTurret ? '#ffb040' : '#ff8a2a';
      hx.strokeStyle = col; hx.shadowColor = col; hx.shadowBlur = 10; hx.lineWidth = locked ? 2 : 1.5; const L = sz * 0.35;
      hx.beginPath(); if (e.isTurret) { hx.moveTo(s.x, s.y - sz); hx.lineTo(s.x + sz, s.y); hx.lineTo(s.x, s.y + sz); hx.lineTo(s.x - sz, s.y); hx.closePath(); }
      else for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const x0 = s.x + sx * sz, y0 = s.y + sy * sz; hx.moveTo(x0, y0 - sy * L); hx.lineTo(x0, y0); hx.lineTo(x0 - sx * L, y0); if (e.type === 'gunship') { hx.moveTo(x0 - sx * 4, y0 - sy * L * 0.6); hx.lineTo(x0 - sx * 4, y0 - sy * 4); hx.lineTo(x0 - sx * L * 0.6, y0 - sy * 4); } } hx.stroke();
      if (!locked) { hx.fillStyle = col; hx.font = '600 8px Orb, sans-serif'; hx.fillText(e.isTurret ? 'AA' : e.type === 'gunship' ? 'GS' : e.type === 'gate' ? 'BOSS' : e.type === 'sniper' ? 'SNIPER' : e.type === 'kamikaze' ? 'RAMMER' : e.type === 'heavy' ? 'HEAVY' : '', s.x, s.y + sz + 11); hx.font = '600 10px Orb, sans-serif'; }
      if (e.type === 'gate') for (const w of e.mesh.userData.weak) { if (w.hp <= 0 || w.locked) continue; const ws = project(w.g.getWorldPosition(_v)); if (ws.behind) continue; const r = clamp(1400 / dist * 5, 6, 24); hx.strokeStyle = '#ffd080'; hx.beginPath(); hx.arc(ws.x, ws.y, r, 0, 7); hx.moveTo(ws.x - r - 5, ws.y); hx.lineTo(ws.x - r + 3, ws.y); hx.moveTo(ws.x + r - 3, ws.y); hx.lineTo(ws.x + r + 5, ws.y); hx.stroke();
        hx.fillStyle = 'rgba(255,90,40,.3)'; hx.fillRect(ws.x - r, ws.y + r + 3, r * 2, 3); hx.fillStyle = '#ffd080'; hx.fillRect(ws.x - r, ws.y + r + 3, r * 2 * clamp(w.hp / w.max, 0, 1), 3); }
      if (e.locking) { const k = 0.5 + 0.5 * Math.sin(game.time * 25); hx.strokeStyle = `rgba(255,50,30,${0.45 + 0.55 * k})`; hx.shadowColor = '#ff2a10'; hx.lineWidth = 2; hx.beginPath(); hx.arc(s.x, s.y, sz * 1.4 + k * 5, 0, 7); hx.stroke(); hx.fillStyle = '#ff5a40'; hx.fillText('LOCKING', s.x, s.y - sz - 15); hx.lineWidth = 1.5; }
      if (locked) { hx.strokeRect(s.x - sz, s.y - sz, sz * 2, sz * 2); }
      // HP bar
      const w = sz * 2; hx.shadowBlur = 0; hx.fillStyle = 'rgba(255,90,40,.25)'; hx.fillRect(s.x - sz, s.y - sz - 9, w, 4); hx.fillStyle = col; hx.fillRect(s.x - sz, s.y - sz - 9, w * clamp(e.hp / e.maxHp, 0, 1), 4);
      if (locked) { hx.fillStyle = col; hx.fillText(`${e.name}  ${Math.round(dist)}M`, s.x, s.y + sz + 14); }
      if (locked) { const lead = project((e.isTurret ? e.pos.clone() : aimPoint(e, p)).addScaledVector(e.vel, dist / BSPD)); if (!lead.behind) { hx.strokeStyle = '#fff'; hx.beginPath(); hx.moveTo(lead.x, lead.y - 7); hx.lineTo(lead.x + 7, lead.y); hx.lineTo(lead.x, lead.y + 7); hx.lineTo(lead.x - 7, lead.y); hx.closePath(); hx.stroke(); } }
      const dc = Math.hypot(s.x - cx, s.y - cy) + dist * 0.15 + (e.isTurret ? 120 : 0); if (dc < bestD && dist < 1600) { bestD = dc; best = e; }
    } else if (!e.isTurret) { // edge arrow
      let dx = s.x - cx, dy = s.y - cy; if (s.behind) { dx = -dx; dy = -dy; } const a = Math.atan2(dy, dx); const r = Math.min(viewW, viewH) * 0.42;
      const ax = cx + Math.cos(a) * r, ay = cy + Math.sin(a) * r; hx.save(); hx.translate(ax, ay); hx.rotate(a); hx.fillStyle = e.locking ? (Math.sin(game.time * 25) > 0 ? '#ff2010' : '#ffffff') : e.leader || e.type !== 'interceptor' ? '#ff3b2a' : '#ff8a2a'; if (e.type === 'gate') hx.scale(1.6, 1.6); hx.shadowColor = '#ff6a14'; hx.shadowBlur = 8;
      hx.beginPath(); hx.moveTo(12, 0); hx.lineTo(-6, -8); hx.lineTo(-2, 0); hx.lineTo(-6, 8); hx.closePath(); hx.fill(); hx.restore(); }
  }
  if (anyLock && p.alive) { const k = Math.sin(game.time * 18) > -0.2; if (k) { hx.fillStyle = '#ff4a30'; hx.shadowColor = '#ff2010'; hx.shadowBlur = 14; hx.font = '700 15px Orb, sans-serif'; hx.fillText('⚠ LOCK-ON WARNING ⚠', cx, viewH * 0.22); hx.font = '600 10px Orb, sans-serif'; hx.shadowBlur = 0; } Aud.lockWarn(); }
  if (best !== game.lockTarget && best) Aud.lock(); game.lockTarget = best; if (p.alive && p.aimDir && p.in.fire === false) Aud.tick(); Aud.setBoss(planes.some(o => o.alive && o.type === 'gate')); Aud.setCombat(planes.some(o => o.alive && o.team !== p.team && o.pos.distanceToSquared(p.pos) < 900 * 900));
  // next gate marker
  if (level.idx === 0) { const g = gates.find(g => !g.passed); if (g) { const s = project(g.pos); if (!s.behind) { hx.strokeStyle = '#bffcff'; hx.shadowColor = '#5ff4ff'; hx.shadowBlur = 10; hx.beginPath(); hx.arc(s.x, s.y, 8, 0, 7); hx.stroke(); hx.fillStyle = '#bffcff'; hx.fillText(`GATE ${gates.indexOf(g) + 1}  ${Math.round(g.pos.distanceTo(p.pos))}m`, s.x, s.y - 14); } } }
  if (game.evadeFx > 0 && p.alive) { game.evadeFx -= dt; hx.fillStyle = `rgba(160,250,255,${clamp(game.evadeFx * 1.6, 0, 1)})`; hx.shadowColor = '#5ff4ff'; hx.shadowBlur = 12; hx.font = '700 13px Orb, sans-serif'; hx.fillText('EVADE', viewW / 2, viewH / 2 + 48); hx.font = '600 10px Orb, sans-serif'; }
  if (p.man && p.alive) { hx.fillStyle = 'rgba(160,250,255,.8)'; hx.fillText(p.man.type === 'roll' ? 'BARREL ROLL' : p.man.type === 'loop' ? 'LOOP' : p.man.type === 'cloop' ? (p.man.exitA == null ? 'LOOP ∞  HOLD' : 'LEVELLING OUT') : 'IMMELMANN', viewW / 2, viewH * 0.78); }
  if (p.alive && !bikeOn(p) && (p.knifeK || 0) > 0.55 && (p.hrK || 0) < 0.3) { hx.fillStyle = 'rgba(180,250,255,.9)'; hx.shadowColor = '#5ff4ff'; hx.shadowBlur = 10; hx.font = '700 12px Orb, sans-serif'; hx.fillText('KNIFE-EDGE', viewW / 2, viewH * 0.74); hx.font = '600 10px Orb, sans-serif'; hx.shadowBlur = 0; }
  if (p.alive && bikeOn(p) && p.bk) { const B = p.bk;
    if (B.trailOn === false) { hx.fillStyle = 'rgba(255,180,80,.9)'; hx.font = '700 11px Orb, sans-serif'; hx.fillText('TRAIL OFF', viewW / 2, viewH * 0.16); hx.font = '600 10px Orb, sans-serif'; }
    if (B.drift || B.dbT > 0 || (B.dc || 0) > 0.08) {
      const lv = B.drift ? (B.lv || 0) : (B.dbT > 0 ? 2 : 0); const cols = ['#ff9a40', '#5fd4ff', '#e8ffff', '#ffd060'];
      const w = Math.min(160, viewW * 0.22), h = 7, x = (viewW - w) / 2, y = viewH * 0.82;
      const t0 = 0.55, t1 = 1.2, t2 = 2.05, mx = 2.4; const frac = B.drift ? Math.min(1, (B.dc || 0) / mx) : (B.dbT > 0 ? 1 : 0);
      hx.shadowBlur = 0; hx.fillStyle = 'rgba(0,10,16,.55)'; hx.fillRect(x - 1, y - 1, w + 2, h + 2);
      hx.strokeStyle = 'rgba(95,244,255,.45)'; hx.strokeRect(x - 1, y - 1, w + 2, h + 2);
      hx.fillStyle = cols[lv]; hx.shadowColor = cols[lv]; hx.shadowBlur = 8; hx.fillRect(x, y, w * frac, h);
      hx.shadowBlur = 0; hx.fillStyle = 'rgba(255,255,255,.25)'; for (const t of [t0, t1, t2]) hx.fillRect(x + w * (t / mx), y, 1, h);
      hx.fillStyle = cols[lv]; hx.font = '700 9px Orb, sans-serif'; hx.fillText(B.drift ? (lv ? ('TURBO ' + 'I'.repeat(lv)) : 'DRIFT') : 'BOOST', viewW / 2, y - 6); hx.font = '600 10px Orb, sans-serif';
    } }
  if (camBlend > 0.25) drawCockpitLadder(p);
  hx.shadowBlur = 0; drawWeaponsHUD(p); hx.shadowBlur = 0; drawThreatHUD(p); drawBossBar(p);
  drawMinimap();
}
function drawMinimap() {
  const W = mm.width, R = W / 2 - 6, R0 = R, p = player; mx.setTransform(1, 0, 0, 1, 0, 0); mx.clearRect(0, 0, W, W);
  mx.save(); mx.translate(W / 2, W / 2);
  mx.beginPath(); mx.arc(0, 0, R, 0, 7); mx.fillStyle = 'rgba(0,14,24,.72)'; mx.fill(); mx.lineWidth = 3; mx.strokeStyle = '#5ff4ff'; mx.shadowColor = '#5ff4ff'; mx.shadowBlur = 12; mx.stroke(); mx.shadowBlur = 0;
  mx.lineWidth = 1; mx.strokeStyle = 'rgba(95,244,255,.25)'; mx.beginPath(); mx.arc(0, 0, R * .5, 0, 7); mx.moveTo(-R, 0); mx.lineTo(R, 0); mx.moveTo(0, -R); mx.lineTo(0, R); mx.stroke();
  mx.clip();
  const f = p.fwd(); const heading = Math.atan2(f.x, -f.z); const sc = R / level.mapR;
  const toMap = (x, z) => { const dx = x - p.pos.x, dz = z - p.pos.z; const c = Math.cos(-heading), s = Math.sin(-heading); return [(dx * c - dz * s) * sc, (dx * s + dz * c) * sc]; };
  if (level.idx === 3 && CITYRUN) { mx.fillStyle = 'rgba(95,244,255,.16)'; mx.strokeStyle = 'rgba(95,244,255,.45)'; mx.lineWidth = 1; let n = 0;
    CITYRUN.query(p.pos, level.mapR * 1.1, b => { if (n++ > 260) return true; const deckB = b.y0 > 1; const c = [toMap(b.x0, b.z0), toMap(b.x1, b.z0), toMap(b.x1, b.z1), toMap(b.x0, b.z1)]; mx.beginPath(); mx.moveTo(c[0][0], c[0][1]); for (let i = 1; i < 4; i++) mx.lineTo(c[i][0], c[i][1]); mx.closePath(); if (deckB) { mx.strokeStyle = 'rgba(255,160,64,.5)'; mx.stroke(); mx.strokeStyle = 'rgba(95,244,255,.45)'; } else { mx.fill(); mx.stroke(); } });
    const [tx, ty] = toMap(CITY_TOWER.x, CITY_TOWER.z); const dd = Math.hypot(tx, ty); const k = dd > R0 - 8 ? (R0 - 8) / dd : 1; mx.fillStyle = '#bffcff'; mx.shadowColor = '#5ff4ff'; mx.shadowBlur = 10; mx.beginPath(); mx.arc(tx * k, ty * k, 5, 0, 7); mx.fill(); mx.shadowBlur = 0; }
  if (level.idx === 1) { mx.strokeStyle = 'rgba(255,160,64,.6)'; mx.lineWidth = 2; mx.beginPath(); for (let z = p.pos.z + 800; z > p.pos.z - 900; z -= 40) { for (const sd of [-1, 1]) {} const [a, b] = toMap(canyonX(z), z); z === p.pos.z + 800 ? mx.moveTo(a, b) : mx.lineTo(a, b); } mx.stroke(); }
  if (level.idx === 0) { const [a, b] = toMap(0, -400); mx.save(); mx.translate(a, b); mx.rotate(-heading); mx.fillStyle = 'rgba(95,244,255,.35)'; mx.fillRect(-20 * sc, -450 * sc, 40 * sc, 900 * sc); mx.restore();
    for (const g of gates) { const [x, y] = toMap(g.pos.x, g.pos.z); mx.strokeStyle = g.passed ? 'rgba(95,244,255,.3)' : '#bffcff'; mx.lineWidth = 2; mx.beginPath(); mx.arc(x, y, 5, 0, 7); mx.stroke(); } }
  for (const R of bonusRings) { const [x, y] = toMap(R.pos.x, R.pos.z); if (Math.hypot(x, y) > R0 - 4) continue; mx.strokeStyle = R.passed ? 'rgba(255,208,96,.25)' : '#ffd060'; mx.lineWidth = 1.5; mx.beginPath(); mx.arc(x, y, 3.5, 0, 7); mx.stroke(); }
  if (CY.on) { mx.lineWidth = 1.5; for (const sg of CY.segs) { if (!sg.live) continue; const [a, b] = toMap(sg.x0, sg.z0), [c2, d2] = toMap(sg.x1, sg.z1); if (Math.hypot(a, b) > R0 && Math.hypot(c2, d2) > R0) continue; mx.strokeStyle = sg.team ? 'rgba(255,106,20,.55)' : 'rgba(95,244,255,.55)'; mx.beginPath(); mx.moveTo(a, b); mx.lineTo(c2, d2); mx.stroke(); }
    for (const cy of CY.list) { if (!cy.alive) continue; const [x, y] = toMap(cy.x, cy.z); if (Math.hypot(x, y) > R0 - 3) continue; mx.fillStyle = cy.team ? '#ff6a14' : '#9ff8ff'; mx.fillRect(x - 2, y - 2, 4, 4); } }
  if (tunnel) { mx.strokeStyle = 'rgba(191,252,255,.9)'; mx.lineWidth = 5; mx.beginPath(); for (let z = Math.min(tunnel.z0, p.pos.z + 800); z > Math.max(tunnel.z1, p.pos.z - 900); z -= 40) { const [a, b] = toMap(canyonX(z), z); z === Math.min(tunnel.z0, p.pos.z + 800) ? mx.moveTo(a, b) : mx.lineTo(a, b); } mx.stroke(); }
  for (const t of turrets) { const [x, y] = toMap(t.pos.x, t.pos.z); if (Math.hypot(x, y) > R - 4) continue; mx.shadowBlur = t.alive ? 6 : 0; mx.shadowColor = '#ffa040'; mx.fillStyle = t.alive ? (t.locking ? '#ff3020' : '#ffb040') : 'rgba(255,140,60,.25)'; mx.fillRect(x - 3.5, y - 3.5, 7, 7); if (t.alive) { mx.strokeStyle = 'rgba(255,176,64,.35)'; mx.lineWidth = 1; mx.beginPath(); mx.arc(x, y, 1500 * sc, 0, 7); if (t.locking) mx.stroke(); } }
  for (const e of planes) { if (!e.alive || e.isPlayer) continue; let [x, y] = toMap(e.pos.x, e.pos.z); const l = Math.hypot(x, y); if (l > R - 6) { x *= (R - 6) / l; y *= (R - 6) / l; }
    mx.fillStyle = e.locking ? '#ff2010' : e.leader || e.type === 'gunship' ? '#ff3b2a' : e.type === 'gate' ? '#ffc060' : '#ff8a2a'; mx.shadowColor = '#ff6a14'; mx.shadowBlur = 8; mx.save(); mx.translate(x, y);
    const eh = Math.atan2(e.vel.x, -e.vel.z) - heading; mx.rotate(eh); mx.beginPath();
    if (e.type === 'gate') { mx.fillRect(-10, -4, 20, 4); mx.fillRect(-10, 0, 4, 8); mx.fillRect(6, 0, 4, 8); }
    else if (e.type === 'gunship') { mx.moveTo(0, -7); mx.lineTo(6, 0); mx.lineTo(0, 7); mx.lineTo(-6, 0); mx.closePath(); mx.fill(); }
    else { mx.moveTo(0, -7); mx.lineTo(4.5, 5); mx.lineTo(-4.5, 5); mx.closePath(); mx.fill(); }
    mx.restore(); }
  mx.shadowBlur = 10; mx.shadowColor = '#5ff4ff'; mx.fillStyle = '#fff'; mx.beginPath(); mx.moveTo(0, -11); mx.lineTo(8, 9); mx.lineTo(0, 4); mx.lineTo(-8, 9); mx.closePath(); mx.fill();
  mx.restore();
}
// enemy engine loops (nearest few, 3D-panned, doppler-shifted) + flyby whooshes
const SOUND_C = 340;
function enemyAudio() { const cam = camera.position, pv = player.vel; const list = [];
  for (const o of planes) { if (!o.alive || o === player) continue; const a = audioPos(o.pos); if (a.d > (o.type === 'gate' ? 1600 : 1100)) { o._ad = a.d; continue; }
    const dir = _v.copy(o.pos).sub(cam).normalize(); const vr = o.vel.dot(dir) - pv.dot(dir); // >0: separating
    const dopp = clamp(SOUND_C / (SOUND_C + vr), 0.55, 1.8); list.push({ d: a.d, vol: Math.pow(clamp(1 - a.d / 1100, 0, 1), 1.6), pan: a.pan, dopp, type: (ENEMY[o.type] || ENEMY.interceptor).eng });
    if (o._ad !== undefined && o._ad < 140 && a.d > o._ad && o._closing && Math.abs(vr) > 40) { Aud.flyby(clamp(1 - o._ad / 140, 0.3, 1), -a.pan, a.pan); o._closing = false; }
    if (a.d < (o._ad ?? 1e9)) o._closing = true; o._ad = a.d; }
  list.sort((a, b) => a.d - b.d); Aud.enemyEngines(list); }
function updateDomHud(dt) {
  const p = player; if (!p) return;
  const hpPct = clamp(p.hp / p.maxHp, 0, 1); $('hpFill').style.width = (hpPct * 100) + '%'; $('hpFill').classList.toggle('low', hpPct < 0.35);
  $('kills').textContent = game.kills; $('spd').textContent = Math.round(p.spd * 3.6); $('alt').textContent = Math.max(0, Math.round(p.pos.y - H(p.pos.x, p.pos.z)));
  $('thrFill').style.height = `calc(${p.throttle * 100}% - 4px)`; $('thrKnob').style.bottom = `calc(${p.throttle * 100}% - 3px)`; $('thrVal').textContent = Math.round(p.throttle * 100) + '%';
  $('obj').innerHTML = game.objText(); $('boostFill').style.width = (p.boost * 100) + '%'; $('boostWrap').classList.toggle('active', p.boosting);
  if (p.alive && !game.paused) { Aud.engineOn(true); Aud.engine(p.throttle, clamp((p.spd - 38) / 100, 0, 1.3), p.boosting ? 1 : 0); enemyAudio(); } else Aud.engineOn(false);
  if (msgTimer > 0) { msgTimer -= dt; if (msgTimer <= 0) $('msg').style.opacity = 0; }
  vigT = Math.max(0, vigT - dt * 1.5); $('vignette').style.opacity = vigT;
  let w = '', landHint = false;
  if (p.alive && bikeOn(p)) { w = ''; }
  else if (p.alive && !p.grounded && bikeLevelOK() && p.pos.y - H(p.pos.x, p.pos.z) < 22 && p.fwd(_w).y > -0.45 && p.fwd(_w).y < 0.08 && p.upv(_w).y > 0.5 && bikeGroundOK(p.pos.x, p.pos.z) && !CITYRUN) { w = '▼ TOUCH DOWN · LIGHT-CYCLE'; landHint = true; }
  else if (p.alive && !p.grounded) { const clr = terrainProbe(p, [0.6, 1.2, 1.8]); const lowOk = CY.on && Math.abs(p.pos.x - CY.cx) < CY.half && Math.abs(p.pos.z - CY.cz) < CY.half && p.fwd(_w).y > -0.12 && p.pos.y - CY.y > 6; if (clr < 25 && !lowOk) w = '▲ PULL UP ▲'; else if (lowOk && p.pos.y - CY.y < 18) w = 'LOW PASS · LIGHT-CYCLE ARENA'; else if (level.ceiling && p.pos.y > level.ceiling - 25) w = p.pos.y > level.ceiling + 15 ? `ABOVE THE ${level.ceilName || 'CANYON'} · DIVE ${game.outT > 0 ? '· ' + Math.max(0, 3 - game.outT).toFixed(1) + 's' : ''}` : (level.ceilName ? level.ceilName + ' ▼' : 'CANYON CEILING ▼');
    else if (level.maxAlt && p.pos.y > level.maxAlt - 90) w = p.pos.y > level.maxAlt + 60 ? `ALTITUDE LIMIT · DIVE ${game.outT > 0 ? '· ' + Math.max(0, 3 - game.outT).toFixed(1) + 's' : ''}` : 'SOFT CEILING ▼  ENGINES THROTTLING'; else if (Math.hypot(p.pos.x - level.center[0], p.pos.z - level.center[1]) > level.bound) w = 'GRID BOUNDARY · TURN BACK'; }
  if (!w && CITYRUN && p.alive && !p.grounded && CITYRUN.hit(_w.copy(p.pos).addScaledVector(p.fwd(_v2), p.spd * 0.7), 6)) w = '⚠ STRUCTURE AHEAD';
  const we = $('warn'); if (we.textContent !== w) we.textContent = w; we.classList.toggle('on', !!w); we.classList.toggle('land', landHint); if (w && !landHint) Aud.warn(true); else if (p.alive && hpPct < 0.3) Aud.warn(false);
}

// ---------- game flow ----------
const game = {
  state: 'menu', time: 0, kills: 0, levelKills: 0, cycle: 0, lockTarget: null, hitMarker: 0, paused: false, stats: { shots: 0, hits: 0 },
  objText() { const L = level; if (!L) return '';
    if (L.idx === 0) { const gp = gates.filter(g => g.passed).length; if (player.grounded) return player.spd > 52 ? 'PULL UP TO TAKE OFF ▲' : 'THROTTLE UP ▲  ·  ACCELERATE ON THE RUNWAY';
      if (gp < gates.length) return `FLY THROUGH GATES  ${gp}/${gates.length}`; { const B = planes.find(o => o.alive && o.variant === 'carrier'); const compact = isLandPhone(); if (B) { const u = B.mesh.userData, k = x => u.weak.filter(w => w.kind === x && w.hp > 0).length; const co = u.weak.find(w => w.kind === 'core'); return compact ? `CARRIER  T ${k('turret')}/4  E ${k('engine')}/2  CORE ${co.locked ? 'SHIELD' : 'OPEN'}` : `SINK THE CARRIER  ·  TURRETS ${k('turret')}/4  ·  ENGINES ${k('engine')}/2  ·  CORE ${co.locked ? 'SHIELDED' : 'EXPOSED'}`; } return compact ? `WAVE ${(this.wave || 0) + 1}/${this.waves ? this.waves.length : 5}  ·  ${this.levelKills}/${this.need}` : `WAVE ${(this.wave || 0) + 1}/${this.waves ? this.waves.length : 5}  ·  DEREZZED ${this.levelKills}/${this.need}`; } }
    const pts = `  ·  ${this.score | 0} PTS` + (CY.on ? `  ·  CYCLES <span style="color:#9ff8ff">${CY.score[0]}</span>:<span style="color:#ff8a3a">${CY.score[1]}</span>` : '');
    if (L.idx === 3) { const sec = ['PLAINS', 'HIGHWAYS', 'DOWNTOWN', 'TOWER'][Math.max(0, this.sector)]; const togo = Math.max(0, Math.round((player.pos.z - CITY_TOWER.z) / 100) / 10); return `${sec} · ${togo.toFixed(1)} KM TO TOWER  ·  DEREZZED ${this.levelKills}/${this.need}  ·  AA ${turrets.filter(t => !t.alive).length}/${turrets.length}`; }
    if (L.idx === 1) return pts.slice(5) + `  ·  CHASE THE LEADER  ·  DEREZZED ${this.levelKills}/${this.need}  ·  AA ${turrets.filter(t => !t.alive).length}/${turrets.length}`;
    const aa = turrets.length ? `  ·  AA ${turrets.filter(t => !t.alive).length}/${turrets.length}` : '';
    return `WAVE ${(this.wave || 0) + 1}/${(this.waves || [1]).length}  ·  DEREZZED ${this.levelKills}/${this.need}${aa}${pts}`; },
  start(idx) {
    document.body.classList.remove('pgScreen');
    // cleanup
    for (const p of planes) { scene.remove(p.mesh); scene.remove(p.muzzle); if (p.alive) disposeTree(p.mesh); p.muzzle.material.dispose(); p.trails.forEach(t => t.dispose()); } planes.length = 0;
    for (const f of flashes) { scene.remove(f.s); f.s.material.dispose(); if (f.ring) f.s.geometry.dispose(); } flashes.length = 0;
    wReset(); v11Reset(); WALL.clear(); bikeReset(); ebClear(); SHIELD.reset(); REPAIR.n = 0; REPAIR.flash = 0; { const f = $('repairFill'); if (f) f.style.width = '0%'; } TRACK.clear(); for (const k of ['pCd', 'selT']) WALL[k] = 0; bullets.forEach(b => b.life = 0); parts.forEach(p => p.life = 0); shells.forEach(s => s.life = 0); burstPool.forEach(b => { b.life = 0; b.s.visible = false; }); fireTokens.clear(); turrets.length = 0; this.waves = null; this.wave = 0; this.waveT = 0; this.turretKills = 0;
    if (BOSS) BOSS.reset(); this.bossOn = null; // v32 boss
    disposeTree(levelGroup); levelGroup.clear(); if (terrain) { scene.remove(terrain); terrain.geometry.dispose(); terrain.material.dispose(); } gates = []; for (const k of Object.keys(terrainMats)) delete terrainMats[k];
    CITYRUN = null; CITYCY = []; CRUMB.length = 0; for (const m of Object.values(terrainMats)) if (m.uniforms.uReflK) m.uniforms.uReflK.value = 1; this.cityPlan = null; this.sector = -1;
    CINE.reset(); level = Object.assign({}, LEVELS[idx], { idx }); scene.fog.density = level.fog; POSTER = idx === 1 ? 0 : 1; seed = 1337 + idx * 101; terrain = buildTerrain(level); applyLevelGrade(idx); if (idx === 3) for (const m of Object.values(terrainMats)) { m.uniforms.uReflK.value = 0.45; m.uniforms.uGrid.value *= 0.75; } scene.add(terrain);
    this.cycle = Math.floor((save.lvl - 1) / 3); this.levelKills = 0; this.time = 0; this.state = 'play'; this.spawned = false; this.ended = false;
    RUNFX = PROG.effects(); lockSec = RUNFX.lockSec; WDEF[1].ammo = 6 + RUNFX.missileAmmo; WDEF[1].regen = RUNFX.missileRegen; REPAIR.amt = 22 + RUNFX.repairAmt; W.ammo = WDEF.map(d => d.ammo || 0); PROG.runApi.begin(idx, this.cycle); this.result = null; this.trailKill = false;
    const pst = { team: 0, isPlayer: true, name: 'YOU', maxHp: 100 * RUNFX.hp, dmg: 4 * RUNFX.dmg, fireRate: 11 * RUNFX.rate, maxSpd: 105 * RUNFX.spd, boostDrain: 0.28 * RUNFX.boostDrain, boostRegen: 0.16 * RUNFX.boostRegen, radius: 6, turnK: 1.22 };
    pst.hp = pst.maxHp;
    const bhp = 60 * (1 + 0.25 * this.cycle);
    const bot = (pos, yaw, extra = {}) => new Plane(Object.assign({ pos, yaw, hp: bhp, maxHp: bhp, dmg: 3 + this.cycle, fireRate: 6, maxSpd: 92 + 4 * this.cycle, spread: 0.03 - 0.006 * Math.min(this.cycle, 3), spd: 75 }, extra));
    this.bot = bot;
    if (idx === 0) {
      addRunway(); addGates(); addScenery(level, 0);
      const skipIntro0 = CAMO || Q.has('nointro');
      player = new Plane(Object.assign(pst, { pos: new THREE.Vector3(0, 1.4, skipIntro0 ? 20 : 72), grounded: true, throttle: 0, spd: 0 }));
      player.onTakeoff = () => showMsg('AIRBORNE', 'FLY THROUGH THE GATES');
      this.need = 2;
    } else if (idx === 1) {
      const z0 = 150; player = new Plane(Object.assign(pst, { pos: new THREE.Vector3(canyonX(z0), 45, z0), throttle: 0.75, spd: 80 }));
      player.q.setFromAxisAngle(_up, Math.atan2(-(canyonX(z0 - 40) - canyonX(z0)), 40));
      const cy = z => Math.atan2(-(canyonX(z - 40) - canyonX(z)), 40);
      bot(new THREE.Vector3(canyonX(-150), 50, -150), cy(-150), { isLeaderRunner: true, gap: 170, name: 'DART-1', fireRate: 4 });
      bot(new THREE.Vector3(canyonX(-450), 55, -450), cy(-450), { isLeaderRunner: true, gap: 300, name: 'DART-2', fireRate: 4 });
      bot(new THREE.Vector3(canyonX(-800), 50, -800), cy(-800), { leader: true, type: 'gunship', noScale: true, maxSpd: 92 + 4 * this.cycle, isLeaderRunner: true, gap: 430, name: 'WARDEN LEADER', hp: bhp * 2, maxHp: bhp * 2, radius: 10, fireRate: 5 });
      addScenery(level, 1);
      this.need = 3;
    } else if (idx === 3) {
      addScenery(level, 3);
      player = new Plane(Object.assign(pst, { pos: new THREE.Vector3(0, 110, 1850), throttle: 0.8, spd: 88 }));
      const LOWC = IS_IOS && qKey === 'low';
      // scripted encounters by distance along the route
      this.cityPlan = [
        { z: 300, n: 3, f: () => { for (let i = 0; i < 3; i++) { const b = bot(new THREE.Vector3((i - 1) * 260, 190 + i * 25, -2600 - i * 120), 0, { type: 'interceptor', name: 'DART-' + (i + 1), fireRate: 6 }); b.ai.home = b.pos.clone(); b.ai.wakeAt = this.time + 1 + i * 0.4; b.ai.mode = 'patrol'; } showMsg('HIGHWAY BELT', 'DARTS INBOUND', 1.6); } },
        { z: CITY_Z.highway - 150, n: 2, f: () => this.spawnHunters(2) },
        { z: -7300, n: 2, f: () => { for (let i = 0; i < 2; i++) { const b = bot(new THREE.Vector3((i ? 1 : -1) * 40, 80, player.pos.z - 700 - i * 150), Math.PI, { type: 'interceptor', name: 'RUNNER-' + (i + 1), fireRate: 5 }); b.cityRunner = true; b.q.setFromAxisAngle(_up, 0); } showMsg('STREET RUNNERS AHEAD', 'CHASE THEM DOWN THE AVENUE', 1.6); } },
        ...(LOWC ? [] : [{ z: -8400, n: 2, f: () => this.spawnHunters(2) }]),
        { z: CITY_Z.downtown + 250, n: 3, f: () => { const T = CITY_TOWER; const b = bot(new THREE.Vector3(T.x + 700, 270, T.z + 500), 0, { type: 'gate', name: 'TOWER GUARDIAN', spd: 0 }); const wh = 70 * (1 + 0.25 * this.cycle); b.mesh.userData.weak.forEach(w => { w.hp = w.max = wh; }); b.hp = b.maxHp = wh * 3; b.ai.cd = 4;
            for (let i = 0; i < 2; i++) { const g = bot(new THREE.Vector3(T.x + (i ? 600 : -600), 220, T.z + 900), 0, { type: 'gunship', name: 'WARDEN-' + (i + 1), dmg: (3 + this.cycle) * 1.4, fireRate: 7 }); g.ai.home = g.pos.clone(); g.ai.mode = 'patrol'; g.ai.wakeAt = this.time + 1.5; }
            showMsg('THE TOWER', 'DEREZZ THE GUARDIAN', 2.2, true); addTrauma(0.3); } },
      ];
      this.need = this.cityPlan.reduce((a, c) => a + c.n, 0);
    } else {
      addScenery(level, 2);
      player = new Plane(Object.assign(pst, { pos: new THREE.Vector3(0, 320, 1600), throttle: 0.8, spd: 85 }));
      const LOWC = IS_IOS && qKey === 'low';
      this.waves = LOWC ? [['i', 'i', 'i'], ['g', 'i', 'i'], ['B', 'i']] : [['i', 'i', 'i', 'i'], ['g', 'g', 'i', 'i'], ['B', 'i', 'i']];
      this.need = this.waves.flat().length; this.wave = 0; this.spawnWave(0, true);
    }
    placeTurrets(idx); placeObstacles(idx); cyclesSetup(idx); ebSetup(idx); this.score = 0; this.rings = 0; this.inTun = false;
    camQ.copy(player.q);
    const skipIntro = CAMO || Q.has('nointro');
    // L1: lift cinematic replaces the flyby. Other levels keep the short chase-cam intro.
    INTRO = idx === 0 ? 0 : idx === 1 ? 2.4 : 3.2;
    introT = skipIntro ? 0 : INTRO;
    postUniforms.uBars.value = 0;
    CINE.armT = performance.now() + 450;
    if (idx === 0 && !skipIntro) {
      const origin = new THREE.Vector3(0, 0, 72);
      CINE.beginLift({
        origin, floorY: 0, qKey, player, scene, floor: levelFloor, terrain,
        makeShip: (c) => makeJet(c, 1),
        sfx: liftSfx, onEnd: () => {
          showMsg(`LVL ${save.lvl} · ${level.name}`, level.obj, 3.2);
          postUniforms.uBars.value = 0;
        }
      });
      postUniforms.uBars.value = 1;
    }
    updateCamera(0, true);
    $('lvlNum').textContent = save.lvl; $('missionName').textContent = level.name;
    musicFor(idx); $('screen').classList.add('hidden'); $('hud').classList.remove('hidden'); resetStick();
    if (!(idx === 0 && !skipIntro)) showMsg(`LVL ${save.lvl} · ${level.name}`, level.obj, 3.2);
    if (this.bossTest) { introT = 0; this.spawnBoss(this.bossTest, true); } // v32 boss: ?boss=1/2/3
  },
  spawnHunters(n) { const P = player; for (let i = 0; i < n; i++) { const lag = 2.2 + i * 0.6; const c = crumbAt(this.time - lag) || { pos: P.pos.clone().add(new THREE.Vector3(0, 0, 200)), q: P.q.clone() };
      const b = this.bot(c.pos.clone(), 0, { type: 'interceptor', name: 'HUNTER-' + (i + 1), fireRate: 5, spread: 0.04 }); b.q.copy(c.q); b.chase = { lag, t: 0, hold: 6 + i * 2.5, off: new THREE.Vector3(i ? 9 : -9, 3 + i * 2, 0) }; flash(b.pos, ORANGE, 30, 0.3); }
    showMsg('HUNTERS ON YOUR SIX', 'THEY FLY YOUR LINE · STAY FAST', 1.8, true); Aud.warn(true); },
  spawnWave(i, first) { if (level.idx === 0) return this.spawnL1Wave(i); const W = this.waves[i]; const f = first ? new THREE.Vector3(0, 0, -1) : player.fwd().setY(0).normalize(); const r = new THREE.Vector3(-f.z, 0, f.x);
    const base = first ? new THREE.Vector3(0, 0, -200) : player.pos.clone().addScaledVector(f, 1500); base.x = clamp(base.x, -1800, 1800); base.z = clamp(base.z, -1800, 1800);
    const bhp = 60 * (1 + 0.25 * this.cycle); const made = []; let n = { i: 0, g: 0 };
    W.forEach((k, j) => { if (k === 'B') { const pos = base.clone().addScaledVector(f, 400); pos.y = Math.max(H(pos.x, pos.z) + 380, 420);
        const b = this.bot(pos, Math.atan2(f.x, f.z), { type: 'gate', name: 'ARBITER', spd: 0 }); const wh = 70 * (1 + 0.25 * this.cycle); b.mesh.userData.weak.forEach(w => { w.hp = w.max = wh; }); b.hp = b.maxHp = wh * 3; b.ai.cd = 5; made.push(b); return; }
      const type = k === 'g' ? 'gunship' : 'interceptor'; const idxT = ++n[k]; const slot = made.filter(m => m.type !== 'gate').length; const pair = Math.floor(slot / 2), side = slot % 2 ? 1 : -1;
      const pos = base.clone().addScaledVector(r, (pair - 0.5) * 520 + side * 70).addScaledVector(f, side * 30); pos.y = Math.max(H(pos.x, pos.z) + 220, 280 + pair * 70 + Math.random() * 60);
      const b = this.bot(pos, Math.atan2(f.x, f.z), { type, name: (type === 'gunship' ? 'WARDEN-' : 'DART-') + (i + 1) + idxT, side, role: slot % 2 ? 'wing' : 'lead', dmg: (3 + this.cycle) * (type === 'gunship' ? 1.4 : 1), fireRate: type === 'gunship' ? 7 : 6 });
      b.ai.home = pos.clone(); b.ai.wakeAt = this.time + 2 + j * 0.5; b.ai.mode = 'patrol'; made.push(b); });
    const fs = made.filter(m => m.type !== 'gate'); for (let j = 0; j + 1 < fs.length; j += 2) { fs[j].wing = fs[j + 1]; fs[j + 1].wing = fs[j]; }
    if (W.includes('B')) { Aud.bossAlarm(); showMsg('⚠ WARNING ⚠', 'ARBITER GATE CRAFT INBOUND · SHOOT ITS 3 GLOWING CORES', 4, true); }
    else showMsg(`WAVE ${i + 1}/${this.waves.length}`, W.map(k => k === 'g' ? 'WARDEN' : 'DART').reduce((a, k) => (a[k] = (a[k] || 0) + 1, a), Object.create(null)) && Object.entries(W.reduce((a, k) => { const nm = k === 'g' ? 'WARDEN GUNSHIP' : 'DART INTERCEPTOR'; a[nm] = (a[nm] || 0) + 1; return a; }, {})).map(([k, v]) => `${v}× ${k}`).join(' · '), 2.6, true); },
  launchAddons(boss, types) { types.forEach((type, i) => { const sd = i % 2 ? 1 : -1; const pos = carrierWorld(boss, sd * 14, -4, -50, new THREE.Vector3()); const f = new THREE.Vector3(0, 0, -1).applyQuaternion(boss.q);
      const b = this.bot(pos, Math.atan2(-f.x, -f.z), { type, addon: true, name: (type === 'kamikaze' ? 'BREAKER' : 'DART') + '-X' + (i + 1), side: sd, role: i ? 'wing' : 'lead', dmg: 3 + this.cycle, fireRate: 6, spd: 110 }); b.ai.mode = type === 'kamikaze' ? 'hunt' : 'engage'; b.ai.wakeAt = this.time + 0.8; flash(pos, ORANGE, 40, 0.3); sparks(pos, ORANGE, 14, 30); }); },
  spawnL1Wave(i) { const W = this.waves[i], P = player, C = new THREE.Vector3(0, 0, -1700); const f = C.clone().sub(P.pos).setY(0); if (f.length() < 450) f.copy(P.fwd()).setY(0); f.normalize(); const r = new THREE.Vector3(-f.z, 0, f.x);
    const base = P.pos.clone().addScaledVector(f, 1300); clampDisk(base, C, 1750); const made = []; const face = pos => Math.atan2(-(P.pos.x - pos.x), -(P.pos.z - pos.z)); let nd = 0;
    W.forEach((k, j) => { const side = j % 2 ? 1 : -1, pair = j >> 1;
      if (k === 'C') { const pos = C.clone().addScaledVector(r, 650); pos.y = 560; const b = this.bot(pos, face(pos), { type: 'gate', variant: 'carrier', name: 'CARRIER', spd: 0, dmg: 5 + this.cycle }); const m = 1 + 0.25 * this.cycle;
        for (const w of b.mesh.userData.weak) w.hp = w.max = ({ turret: 60, engine: 110, core: 180 })[w.kind] * m; b.hp = b.maxHp = b.mesh.userData.weak.reduce((s2, w) => s2 + w.hp, 0); b.armor = CARRIER_ARM; made.push(b); return; }
      const type = k === 's' ? 'sniper' : k === 'k' ? 'kamikaze' : k === 'H' ? 'heavy' : 'interceptor'; let pos;
      if (k === 'k') { const ang = side * (1.1 + 0.25 * pair); const c = Math.cos(ang), sn = Math.sin(ang); const d = f.clone().negate(); pos = P.pos.clone().add(new THREE.Vector3(d.x * c - d.z * sn, 0, d.x * sn + d.z * c).multiplyScalar(-1300)); }
      else if (k === 's') pos = base.clone().addScaledVector(r, side * (650 + pair * 200)).addScaledVector(f, 300);
      else pos = base.clone().addScaledVector(r, side * (380 + pair * 140)).addScaledVector(f, pair * 60);
      clampDisk(pos, C, 1800); pos.y = Math.max(H(pos.x, pos.z) + 200, P.pos.y + (k === 's' ? 120 : -20 + pair * 40), 260);
      const nm = { interceptor: 'DART', sniper: 'LANCE', kamikaze: 'BREAKER', heavy: 'BULWARK' }[type] + '-' + (i + 1) + (j + 1);
      const b = this.bot(pos, face(pos), { type, name: nm, side, role: j % 2 ? 'wing' : 'lead', dmg: (3 + this.cycle) * (type === 'heavy' ? 1.3 : 1), fireRate: type === 'heavy' ? 6 : type === 'sniper' ? 4 : 6, spd: 90 });
      if (k === 'c') b.role2 = 'cutter'; b.ai.home = pos.clone(); b.ai.wakeAt = this.time + 1.5 + j * 0.3; b.ai.mode = type === 'kamikaze' ? 'hunt' : type === 'sniper' ? 'hold' : 'engage'; made.push(b); });
    const fs = made.filter(m => m.type === 'interceptor'); for (let j = 0; j + 1 < fs.length; j += 2) { fs[j].wing = fs[j + 1]; fs[j + 1].wing = fs[j]; }
    const names = { d: 'DART', c: 'DART CUTTER', s: 'LANCE SNIPER', k: 'BREAKER RAMMER', H: 'BULWARK HEAVY', C: 'CARRIER' }; const cnt = {}; W.forEach(k => { cnt[names[k]] = (cnt[names[k]] || 0) + 1; });
    const tips = ['FLANKING PINCER · KEEP MOVING', 'ROLL WHEN THE PINK BEAM LINE LOCKS ON YOU', 'SHOOT RAMMERS BEFORE CONTACT · ROLL THROUGH ORANGE WALLS', 'ROLL TO BREAK MISSILE LOCK · SHOOT MISSILES DOWN'];
    if (W.includes('C')) { Aud.bossAlarm(); const boss = made.find(o => o.variant === 'carrier');
      const warn = () => showMsg('⚠ WARNING ⚠', 'CARRIER DREADNOUGHT · DESTROY ITS TURRETS + ENGINES, THEN THE CORE', 4.2, true);
      if (boss && !CAMO && !Q.has('nointro')) { showMsg('CARRIER INBOUND', 'TAP TO SKIP', 2.2, true); CINE.beginBoss(boss, warn); } else warn(); }
    else { showMsg(`WAVE ${i + 1}/${this.waves.length}`, Object.entries(cnt).map(([k, v]) => `${v}× ${k}`).join(' · ') + '<br>' + (tips[i] || ''), 3.2, true); if (i === 2) CINE.armEvent(); } },
  spawnL1Drones() { if (this.spawned) return; this.spawned = true; const LW = IS_IOS && qKey === 'low';
    this.waves = LW ? [['d', 'd'], ['d', 'd', 's'], ['c', 'c', 'k', 's'], ['H', 'd', 'k'], ['C']] : [['d', 'd'], ['d', 'd', 'd', 's'], ['c', 'c', 'k', 'k', 's'], ['H', 'd', 'd', 'k', 's'], ['C']];
    this.need = this.waves.flat().length; this.wave = 0; this.spawnWave(0, true); return;
    const f = player.fwd().setY(0).normalize(); const arr = [];
    for (let i = 0; i < 2; i++) { const p = player.pos.clone().addScaledVector(f, 1300).add(new THREE.Vector3((i ? 1 : -1) * 200, 0, 0)); p.y = Math.max(player.pos.y + 60, H(p.x, p.z) + 150);
      const b = this.bot(p, Math.atan2(f.x, f.z), { name: 'DART-' + (i + 1), spd: 80, side: i ? 1 : -1, role: i ? 'wing' : 'lead' }); b.ai.mode = 'engage'; arr.push(b); } arr[0].wing = arr[1]; arr[1].wing = arr[0];
    showMsg('HOSTILES INBOUND', '2 DART INTERCEPTORS', 2.2, true); },
  onDeath(p, by, crashed) {
    if (p.isPlayer) { this.state = 'dead'; this.finishRun('dead'); Aud.defeat(); showMsg('DEREZZED', crashed ? 'YOU HIT THE GRID' : 'SHOT DOWN', 3, true); setTimeout(() => this.screenDead(), 2200); return; }
    if (p.variant === 'boss') return this.onBossDeath(p, by); // v32 boss
    this.kills++; if (!p.addon) this.levelKills++; addScore(p.type === 'gate' ? (p.variant ? 3000 : 1000) : p.leader ? 250 : (ENEMY[p.type] || ENEMY.interceptor).score);
    if (by === player && player && player.alive) noteKill(crashed ? 'crash' : 'air', { type: p.variant === 'carrier' ? 'carrier' : p.type, trail: !!this.trailKill });
    showMsg(p.variant === 'carrier' ? 'CARRIER DESTROYED' : p.type === 'gate' ? 'ARBITER DESTROYED' : p.leader ? 'LEADER DEREZZED' : `${(ENEMY[p.type] || ENEMY.interceptor).name} DEREZZED`, crashed ? 'CRASHED INTO TERRAIN' : `+${p.type === 'gate' ? (p.variant ? 3000 : 1000) : p.leader ? 250 : (ENEMY[p.type] || ENEMY.interceptor).score}`, 1.6);
    if (level.idx === 3 && p.type === 'gate' && player.alive) { showMsg('GUARDIAN DOWN', 'THE CITY GRID COLLAPSES', 2.2); addTrauma(0.6); planes.filter(o => o.alive && o.team === 1 && o !== p).forEach((o, i) => setTimeout(() => { if (o.alive && game.state === 'play') o.kill(player, false); }, 400 + i * 260)); }
    if (p.variant === 'carrier' || p.type === 'gate' || p.type === 'gunship' || p.type === 'heavy' || p.leader) CINE.punchKill(p.variant === 'carrier' || p.type === 'gate' ? 'boss' : 'big');
    if (p.variant === 'carrier' && player.alive) { showMsg('CARRIER DESTROYED', 'AIRFIELD SECURED', 2.6); planes.filter(o => o.alive && o.team === 1 && o !== p).forEach((o, i) => setTimeout(() => { if (o.alive && game.state === 'play') o.kill(player, false); }, 500 + i * 300)); }
    if ((level.idx === 0 ? p.variant === 'carrier' : this.levelKills >= this.need) && !this.ended && player.alive && !this.bossOn) { // v32 boss: missions 2-4 end with a boss
      const bk = level.idx ? BOSS_FINALE[level.idx] : null; if (bk && !Q.has('noboss')) { this.bossOn = bk; showMsg('⚠ WARNING ⚠', 'MASSIVE SIGNATURE INBOUND', 2.2, true); Aud.bossAlarm(); setTimeout(() => { if (this.state === 'play' && player.alive && this.bossOn === bk) this.spawnBoss(bk); }, 2400); }
      else { this.ended = true; setTimeout(() => this.complete(), 1800); } }
  },
  // v32 boss -------------------------------------------------------------------------------------------------
  spawnBoss(id, test) { if (!player || !player.alive || this.state !== 'play') return null; this.waves = null; this.cityPlan = null; this.bossOn = id;
    if (test) for (const o of planes) if (o.alive && o.team === 1) { o.alive = false; scene.remove(o.mesh); scene.remove(o.muzzle); disposeTree(o.mesh); o.trails.forEach(t => t.dispose()); o.trails = []; }
    return BOSS.spawn(id, { cycle: this.cycle, test, intro: (!CAMO && !Q.has('nointro')) || Q.has('bossintro') }); },
  onBossDeath(p, by) { const r = BOSS.defeated(p); this.kills++; const pts = Math.round(5000 * (1 + 0.25 * this.cycle)); addScore(pts); PROG.runApi.boss(r); this.lastBoss = r;
    CINE.punchKill('boss'); addTrauma(0.9); showMsg(r.name + ' DESTROYED', `+${pts} · ${Math.floor(r.time / 60)}:${String(Math.floor(r.time % 60)).padStart(2, '0')}`, 2.8, true);
    planes.filter(o => o.alive && o.team === 1 && o !== p).forEach((o, i) => setTimeout(() => { if (o.alive && game.state === 'play') o.kill(player, false); }, 400 + i * 250));
    if (!this.ended && player.alive) { this.ended = true; setTimeout(() => this.complete(), 2800); } },
  complete() { if (!player.alive) return; this.state = 'complete'; this.finishRun('win'); Aud.fanfare(); if (!this.bossTest) save.lvl++; /* v32 boss: test fights don't advance */ persist(); showMsg('MISSION COMPLETE', '', 2); setTimeout(() => this.screenUpgrade(), 1200); },
  step(dt) {
    this.time += dt; this.hitMarker = Math.max(0, this.hitMarker - dt);
    if (CINE.frozen()) return;
    if (this.state === 'play' && player && player.alive) PROG.runApi.tick(dt);
    readPlayerInput(dt);
    for (const p of planes) if (!p.isPlayer && !p.parked) { if (p.stunT > 0 && p.type !== 'gate') stunAI(p, dt); else { aiThink(p, dt); WALL.steer(p, dt); } }
    for (const p of planes) if (!p.parked) p.step(dt);
    WALL.update(dt);
    updateBullets(dt); if (BOSS) BOSS.update(dt); /* v32 boss */ wUpdate(dt); updateTurrets(dt); updateFlak(dt); v11Update(dt); updateObstacles(dt); cyclesUpdate(dt); BTRAIL.update(dt); bikeTrailHits(); ebUpdate(dt); SHIELD.update(dt); scrapeCheck(dt); TRACK.update(this.time);
    for (const pm of PULSE) pm.m.color.copy(pm.base).multiplyScalar(0.8 + 0.3 * Math.sin(this.time * 3 + pm.ph));
    if (this.waves && this.wave < this.waves.length - 1 && player.alive) { const alive = planes.filter(o => o.alive && o.team === 1).length;
      if (alive <= 1 && !this.waveT) this.waveT = this.time + (alive ? 4 : 2); if (this.waveT && this.time > this.waveT) { this.waveT = 0; this.spawnWave(++this.wave); } }
    if (level.idx === 0) { for (const g of gates) { if (g.passed || !player.alive) continue; if (player.pos.distanceTo(g.pos) < g.r) { g.passed = true; Aud.gate(); g.mesh.material.color.set(0x5ff4ff).multiplyScalar(0.6); g.mesh.children[0].material.color.set(0x000000);
      sparks(g.pos, CYAN, 30, 30); showMsg(`GATE ${gates.indexOf(g) + 1}/${gates.length}`, '', 1.1); if (gates.every(x => x.passed)) this.spawnL1Drones(); } }
      if (!this.spawned && !player.grounded && this.time > 75) this.spawnL1Drones(); }
    // penalty zones
    if (player.alive && !player.grounded) { const outB = level.idx === 3 ? (Math.abs(player.pos.x) > 1500 || player.pos.z > 2700 || player.pos.z < -13300) : Math.hypot(player.pos.x - level.center[0], player.pos.z - level.center[1]) > level.bound; const outC = (level.ceiling && player.pos.y > level.ceiling + 15) || player.pos.y > (level.maxAlt || 1e9) + 60;
      this.outT = (outB || outC) ? (this.outT || 0) + dt : 0; if (this.outT > 3 && !GOD) { player.hp -= 6 * dt; vignette(0.3); if (player.hp <= 0) player.kill(null, false); } }
    if (level.idx === 3 && player.alive) {
      if (!CRUMB.length || this.time - CRUMB[CRUMB.length - 1].t > 0.04) { CRUMB.push({ t: this.time, pos: player.pos.clone(), q: player.q.clone() }); if (CRUMB.length > 220) CRUMB.shift(); }
      if (this.cityPlan) for (const c of this.cityPlan) if (!c.done && player.pos.z < c.z) { c.done = true; c.f(); }
      const sz = player.pos.z, sec = sz > CITY_Z.plains ? 0 : sz > CITY_Z.highway ? 1 : sz > CITY_Z.downtown ? 2 : 3;
      if (sec !== this.sector) { if (this.sector >= 0) showMsg(['GRID PLAINS', 'HIGHWAY BELT', 'DOWNTOWN', 'TOWER PLAZA'][sec], ['', 'ELEVATED HIGHWAYS · LIGHT-RAIL', 'NEON STREET CANYONS · STAY LOW', 'THE GUARDIAN WAITS'][sec], 1.6); this.sector = sec; }
      cityDecorStep(dt); }
    if (level.idx === 1) { // canyon: if leader escaped far ahead, loop it back
      if (player.alive && player.pos.z < -8500 && !this.ended && !this.bossOn) { this.ended = true; this.state = 'dead'; this.finishRun('dead'); showMsg('TARGETS ESCAPED', 'END OF THE CANYON', 3, true); setTimeout(() => this.screenDead('Targets escaped at the end of the canyon.'), 2200); } }
  },
  togglePause() { sfxWallHum(0, 0); if (this.state !== 'play') return; this.paused = !this.paused; if (this.paused) this.screen('<h2>PAUSED</h2>', [['RESUME', () => { this.paused = false; $('screen').classList.add('hidden'); }], ['RESTART MISSION', () => { this.paused = false; this.finishRun('quit'); this.start(level.idx); }]]); },
  screen(body, btns) { $('screen').classList.remove('menu', 'shop', 'results'); document.body.classList.remove('pgScreen'); $('screenBody').innerHTML = body; const b = $('screenBtns'); b.innerHTML = ''; for (const [t, fn] of btns) { const e = document.createElement('button'); e.textContent = t; e.onclick = fn; b.appendChild(e); } $('screen').classList.remove('hidden'); },
  screenMenu() {
    Aud.music('menu');
    this.screen(`<h2>MISSION ${save.lvl} · ${LEVELS[(save.lvl - 1) % NL].name}</h2>${pilotHTML(PROG)}<span class="blurb">Four missions: airfield takeoff, canyon chase, open-grid dogfight, city run.</span><div class="lvhead">SELECT MISSION <small>tap one, then LAUNCH</small></div><div class="lvsel">${LEVELS.map((L, i) => `<button class="lvb${(save.lvl - 1) % NL === i ? ' on' : ''}" data-lv="${i}"><b>${i + 1}</b>${L.name}${i === 3 ? '<em>NEW</em>' : ''}</button>`).join('')}</div><details class="ctlBox"><summary>CONTROLS</summary><div class="ctl">
      <div><b>TOUCH</b></div><div><b>KEYBOARD / MOUSE</b></div>
      <div>Left side: drag = stick</div><div>W/S or ↑/↓ = climb / dive</div>
      <div>Left slider = throttle</div><div>A/D or ←/→ = bank &amp; turn</div>
      <div>FIRE = guns · BOOST = afterburner</div><div>R / F = throttle ± · Shift or B = boost</div>
      <div>TILT button = steer by tilting</div><div>J = JUMP (light-cycle back to the sky) · touch the floor gently to become a light-cycle · X (hold) + steer = DRIFT, release for a boost</div><div>Space or left click = fire · P = pause · M = mute</div><div>ROLL = barrel roll (dodges locks) · tilt stick for direction</div><div>Q / E or double-tap A / D = barrel roll</div><div>ROLL tap = barrel roll · HOLD ROLL (or hold LOOP) = keep rolling while the ROLL bar drains</div><div>LOOP tap = Immelmann · double-tap = full loop</div><div>Q / E tap = roll · HOLD Q / E = continuous roll · L = Immelmann / double = loop · K = full loop · Z / X = rudder · C = cockpit camera</div><div>LIGHT WALLS: every jet leaves a glowing wall — cyan = yours (enemies that hit it derez), orange = theirs (hurts you; roll to pass through). Boost = longer wall.</div><div>WEAPONS: 1 cannon · 2 seeker missiles (lock, tap) · 3 charge disc (hold, release) · 4 EMP pulse · 5 light-mines · mouse wheel or WPN button = cycle</div></div></details>`,
      [[`LAUNCH ▶ ${LEVELS[(save.lvl - 1) % NL].name}`, () => this.start((save.lvl - 1) % NL)], [this.shopLabel(), () => this.screenShop(() => this.screenMenu())], ['RESET PROGRESS', ev => this.armReset(ev, 'RESET PROGRESS', () => this.screenMenu())]]);
    this.shopGlow(); $('screen').classList.add('menu'); document.querySelectorAll('.lvsel button').forEach(b => b.onclick = () => { const li = +b.dataset.lv; save.lvl = save.lvl - ((save.lvl - 1) % NL) + li; persist(); this.screenMenu(); });
  },
  // ---- v31 progression screens
  finishRun(outcome) { const r = PROG.runApi.finish(outcome, { score: this.score | 0 }); if (r) this.result = r; return r; },
  shopLabel() { return PROG.affordable() ? 'UPGRADES ●' : 'UPGRADES'; },
  shopGlow() { const bs = $('screenBtns').querySelectorAll('button'); if (bs[1] && PROG.affordable()) bs[1].classList.add('pgGlow'); },
  resetAll() { save.lvl = 1; save.up = { engine: 0, guns: 0, armor: 0 }; persist(); PROG.reset(); RUNFX = PROG.effects(); },
  armReset(ev, label, after) { const b = ev && ev.currentTarget; if (b && b.dataset.arm !== '1') { b.dataset.arm = '1'; b.textContent = 'TAP AGAIN TO CONFIRM'; b.classList.add('pgDanger'); setTimeout(() => { if (b.isConnected) { b.dataset.arm = ''; b.textContent = label; b.classList.remove('pgDanger'); } }, 3000); return; } this.resetAll(); after(); },
  screenShop(back) {
    const render = (hit) => { const sc = $('screenBody').scrollTop; this.screen(shopHTML(PROG), [['BACK', back], ['RESET ALL', ev => this.armReset(ev, 'RESET ALL', () => render())]]); $('screen').classList.add('shop'); document.body.classList.add('pgScreen'); $('screenBody').scrollTop = sc;
      if (hit) { const c = document.querySelector(`.pgCard[data-id="${hit}"]`); if (c) c.classList.add('bought'); }
      document.querySelectorAll('.pgBuy[data-buy]').forEach(b => b.onclick = () => { const r = PROG.buy(b.dataset.buy); if (r.ok) { try { Aud.gate(); } catch (e) { } RUNFX = PROG.effects(); render(r.id); } else { b.classList.add('shake'); setTimeout(() => b.classList.remove('shake'), 350); } }); };
    render(); },
  animateXpBar(res) { const f = $('pgBarFill'), n = $('pgLvNum'); if (!f) return; const a = res.after, to = Math.round(a.frac * 100);
    if (!res.levelUps.length) { setTimeout(() => { if (f.isConnected) f.style.width = to + '%'; }, 350); return; }
    setTimeout(() => { if (f.isConnected) f.style.width = '100%'; }, 350);
    setTimeout(() => { if (!f.isConnected) return; f.style.transition = 'none'; f.style.width = '0%'; if (n) n.textContent = a.lvl; void f.offsetWidth; f.style.transition = ''; f.style.width = to + '%'; }, 1150); },
  screenResults(res, why) {
    const next = (save.lvl - 1) % NL, win = res.outcome === 'win';
    const extra = (why ? `<div class="pgNote">${why}</div>` : '') + (win ? `<div class="pgNote">NEXT MISSION ▶ <b>${LEVELS[next].name}</b>${next === 0 ? ' · CAMPAIGN LOOP CLEARED — ENEMIES GET TOUGHER' : ''}</div>` : '');
    this.screen(resultsHTML(PROG, res, { extra }), [[win ? `NEXT ▶ ${LEVELS[next].name}` : 'RETRY', () => this.start(win ? next : level.idx)], [this.shopLabel(), () => this.screenShop(() => this.screenResults(res, why))], ['MENU', () => { $('hud').classList.add('hidden'); this.state = 'menu'; this.screenMenu(); }]]);
    $('screen').classList.add('results'); document.body.classList.add('pgScreen'); this.shopGlow(); this.animateXpBar(res); if (res.levelUps.length) { try { Aud.fanfare(); } catch (e) { } } },
  screenDead(why) { const res = this.result || this.finishRun('dead'); if (res) return this.screenResults(res, why);
    this.screen(`<h2 class="orange">${why ? 'MISSION FAILED' : 'DEREZZED'}</h2>${why || ''} Mission ${level.name} failed. Upgrades kept.`, [['RETRY', () => this.start(level.idx)], ['MENU', () => { $('hud').classList.add('hidden'); this.state = 'menu'; this.screenMenu(); }]]); },
  screenUpgrade() { const res = this.result || this.finishRun('win'); this.screenResults(res); },
};
// v9: service-worker updates for the iOS home-screen app: re-register with updateViaCache:'none' (precache-manifest.js
// is pulled by importScripts and would otherwise sit in the HTTP cache), check for updates on launch / resume / every 10 min,
// and when a new worker takes control: reload straight away from the menu, or show an 'UPDATE READY' toast mid-mission.
(() => { if (!('serviceWorker' in navigator) || /[?&]nosw=1/.test(location.search)) return; const SW = navigator.serviceWorker; let had = !!SW.controller, reloading = false;
  const check = () => SW.getRegistration().then(r => { if (r) r.update().catch(() => { }); }).catch(() => { });
  addEventListener('load', () => { SW.register('sw.js', { updateViaCache: 'none' }).then(r => { if (r.waiting) r.waiting.postMessage('skip-waiting'); r.addEventListener('updatefound', () => { const w = r.installing; if (w) w.addEventListener('statechange', () => { if (w.state === 'installed' && SW.controller) w.postMessage('skip-waiting'); }); }); }).catch(() => { }); setTimeout(check, 4000); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); }); setInterval(check, 600000);
  SW.addEventListener('controllerchange', () => { if (!had) { had = true; return; } if (reloading) return;
    if (game.state === 'menu') { reloading = true; location.reload(); return; }
    let t = document.getElementById('updToast'); if (!t) { t = document.createElement('button'); t.id = 'updToast'; t.textContent = 'UPDATE READY · TAP TO RELOAD'; t.style.cssText = 'position:fixed;left:50%;top:calc(10px + env(safe-area-inset-top));transform:translateX(-50%);z-index:20;padding:8px 14px;font-size:10px;border:1px solid #ff9a3c;color:#fff;background:rgba(40,14,0,.85);box-shadow:0 0 14px rgba(255,106,20,.5)';
      t.onclick = () => { reloading = true; location.reload(); }; document.body.appendChild(t); } }); })();
// v32 boss: context for public/boss.js
BOSS = createBoss({ scene, qKey: () => qKey, fatLines: linesP, player: () => player, bot: (pos, yaw, extra) => game.bot(pos, yaw, extra), H, ceil: () => (level && (level.ceiling || level.maxAlt)) || 1400, canyonX: z => (level && level.idx === 1 ? canyonX(z) : null),
  flash, ring, sparks, CINE, addTrauma, audioPos, Aud, juice, showMsg, hurtPlayer, launchEMissile, evade: () => { game.evadeFx = 0.7; },
  intro: (p, def, onEnd) => { showMsg(def.name + ' INBOUND', 'TAP TO SKIP', 2.2, true); CINE.beginBoss(p, onEnd); },
  homeFor: (id, def) => { const P = player, f = P.fwd().setY(0); if (f.lengthSq() < 1e-4) f.set(0, 0, -1); f.normalize(); const h = P.pos.clone().addScaledVector(f, id === 'serpent' ? 700 : 650);
    if (level.idx === 3) { h.x = clamp(h.x, -1200, 1200); h.z = clamp(h.z, -12900, 2300); h.y = Math.min((level.ceiling || 330) - 80, Math.max(H(h.x, h.z) + 120, def.alt)); }
    else if (level.idx === 1) { h.z = clamp(h.z, -7900, 200); h.x = canyonX(h.z); h.y = Math.min(H(h.x, h.z) + def.alt, (level.ceiling || 240) - 40); }
    else { clampDisk(h, new THREE.Vector3(level.center[0], 0, level.center[1]), (level.bound || 2000) - 500); h.y = Math.max(H(h.x, h.z) + def.alt, def.alt); } return h; },
  spawnDrone: (pos, type, i) => { const P = player; const yaw = Math.atan2(-(P.pos.x - pos.x), -(P.pos.z - pos.z)); const b = game.bot(pos.clone(), yaw, { type, addon: true, name: (type === 'kamikaze' ? 'BREAKER' : 'DART') + '-B' + (i + 1), side: i % 2 ? 1 : -1, role: i % 2 ? 'wing' : 'lead', dmg: 3 + game.cycle, fireRate: 6, spd: 110 }); b.ai.mode = type === 'kamikaze' ? 'hunt' : 'engage'; b.ai.wakeAt = game.time + 0.8; return b; },
  hitWeak: (p, w, dmg) => hitGateWeak(p, w, w.g.getWorldPosition(new THREE.Vector3()), { dmg, owner: player }) });
window.SKY = { boss: BOSS, bossHit: (w, dmg) => { const p = BOSS.plane(); if (p) hitGateWeak(p, w, w.g.getWorldPosition(new THREE.Vector3()), { dmg, owner: player }); }, prog: PROG, runFx: () => RUNFX, shield: SHIELD, track: TRACK, repair: REPAIR, noteKill, toggleTrail, trailOn, keys, eb: EB, ebLand: ebTryLand, ebKill, camFP: () => camFP, camBlend: () => camBlend, setCamFP, toggleCam, cockG, cockU, pulseCock, camBoost: () => camBoost, shipGhost: () => shipGhost, updateMfd, resize, scheduleResize, readViewSize, view: () => [viewW, viewH], wall: WALL, beams: BEAMS, emis: EMIS, emines: EMINES, launchEMissile, dropEMine, fireBeam, CARRIER_ARM, wpn: { W, WDEF, select: wSelect, step: wStep, launchMissile, fireDisc, fireEMP, dropMine, loopHold, missiles, mines }, city: () => CITYRUN, crumbs: CRUMB, cyDerez: (c, b) => cyDerez(c, b), sentinels: () => ENV_LV.sentinels, shield: SHIELD, shatter, hitPlane: (p, d, at) => hitPlane(p, (d && typeof d === "object" && d.dmg != null) ? d : { dmg: d, owner: null }, at), makeJet, makeEnemy, cycleMesh, scene, levelGroup, lightning, ENVU, renderer, Aud, buildComposer: () => buildComposer(), cycleQuality, disposeTree, camera, game, camo: () => CAMO, bloom: () => bloom, terrain: () => terrain, floor: () => levelFloor, postU: postUniforms, planes: () => planes, turrets: () => turrets, cycles: () => CY, obstacles: () => obstacles, canyonX, canyonW, rings: () => bonusRings, tunnel: () => tunnel, makeEnemy, ENEMY, scene, flakBurst, shells, player: () => player, level: () => level, save, start: i => game.start(i), gates: () => gates, cine: CINE, skipCine, liftBeats: LIFT_BEATS, pilot: CINE.pilot, introT: () => introT, setIntroT: v => { introT = v; }, updateCamera, trauma: () => trauma, addTrauma, qKey: () => qKey, timeScale: () => CINE.timeScale(), feel: () => FEEL, juice, sparkN, burstN, camKick: () => camKick,
  bike: { state: () => player && player.bk, trail: BTRAIL, mesh: bikeMesh, begin: h => bikeBegin(player, !!h), jump: () => bikeJump(player, false), ok: (x, z) => bikeGroundOK(x, z), toggleTrail },
  tick: (n = 1) => { for (let i = 0; i < n; i++) { game.step(STEP); updateParticles(STEP); updateFlashes(STEP); updateCamera(STEP); feelUpdate(STEP); CINE.impact = Math.max(0, CINE.impact - STEP * 14); } drawHUD(STEP * n); updateDomHud(STEP * n); } };

// ---------- debug overlay (?debug) ----------
const CAMO = Q.get('cam') ? Q.get('cam').split(',').map(Number) : null; // screenshot camera override: ?cam=x,y,z,tx,ty,tz
const DEBUG = Q.has('debug'); let dbgEl = null, dbgN = 0, dbgT = 0, dbgFps = 0;
function debugHud(now) { if (!dbgEl) { dbgEl = document.createElement('pre'); dbgEl.style.cssText = 'position:fixed;left:4px;top:70px;z-index:9;font:10px monospace;color:#8f8;background:rgba(0,0,0,.5);margin:0;padding:3px;pointer-events:none;white-space:pre'; document.body.appendChild(dbgEl); }
  dbgN++; if (now - dbgT > 500) { dbgFps = dbgN * 1000 / (now - dbgT); dbgN = 0; dbgT = now; const i = renderer.info, A = Aud.inst;
    dbgEl.textContent = `fps ${dbgFps.toFixed(0)}  q=${qKey} pr=${curPR.toFixed(2)} ${renderer.domElement.width}x${renderer.domElement.height}\ngeo ${i.memory.geometries} tex ${i.memory.textures} prog ${i.programs ? i.programs.length : '-'}\ncalls ${i.render.calls} tris ${(i.render.triangles / 1000).toFixed(0)}k  rt=${HALF_OK ? 'half' : 'u8'}${IS_IOS ? ' iOS' : ''}\naudio nodes ${A ? A.liveNodes() : '-'} ${A ? A.ctx.state : ''}`; } }
renderer.info.autoReset = true;

// ---------- audio / tools UI ----------
const unlockEvents = ['pointerdown', 'touchend', 'keydown', 'click'];
function unlockAudio() { Aud.unlock(); if (Aud.ready) { unlockEvents.forEach(e => removeEventListener(e, unlockAudio, true)); } }
const armUnlock = () => unlockEvents.forEach(e => addEventListener(e, unlockAudio, true));
armUnlock(); Aud.onNeedGesture = () => { if (!document.hidden) armUnlock(); }; // iOS 'interrupted' state (call, lock screen, tab switch) needs a new gesture
document.addEventListener('visibilitychange', () => document.hidden ? Aud.suspend() : Aud.resume());
function refreshMute() { $('muteBtn').textContent = 'SND: ' + (Aud.muted ? 'OFF' : 'ON'); $('muteBtn').classList.toggle('off', Aud.muted); }
$('muteBtn').addEventListener('click', () => { Aud.toggleMute(); refreshMute(); }); refreshMute();
(() => { const b = $('gfxBtn'); if (!b) return; b.textContent = 'GFX: ' + QS.name; let lock = 0;
  const go = e => { if (e) { e.preventDefault(); e.stopPropagation(); } const now = performance.now(); if (now - lock < 400) return; lock = now; b.classList.add('tap'); setTimeout(() => b.classList.remove('tap'), 200); cycleQuality(); };
  b.addEventListener('pointerdown', e => { e.stopPropagation(); });
  b.addEventListener('pointerup', go);
  b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); });
})();
addEventListener('keydown', e => { if (e.code === 'KeyM') { Aud.toggleMute(); refreshMute(); } });
// v16: Fullscreen API where the browser allows it (Android, many iPads). iPhone Safari does not
// support element.requestFullscreen, so the tab bar can only go away via Add to Home Screen.
(function setupFullscreenChrome() {
  const isStandalone = () => !!(navigator.standalone || (window.matchMedia && (matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches)));
  const fsRoot = () => document.documentElement;
  const canFS = () => !!(fsRoot().requestFullscreen || fsRoot().webkitRequestFullscreen);
  const inFS = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
  function toggleFS() {
    try {
      if (inFS()) { const ex = document.exitFullscreen || document.webkitExitFullscreen; if (ex) { const r = ex.call(document); if (r && r.catch) r.catch(() => {}); } }
      else { const el = fsRoot(), req = el.requestFullscreen || el.webkitRequestFullscreen; if (req) { const r = req.call(el, { navigationUI: 'hide' }); if (r && r.catch) r.catch(() => {}); } }
    } catch (e) { }
  }
  function syncFS() {
    const b = $('fsBtn'); if (!b) return;
    const isIPhoneUA = /iPhone/i.test(navigator.userAgent);
    const show = canFS() && !isStandalone() && !isIPhoneUA;
    b.classList.toggle('hidden', !show);
    b.classList.toggle('on', inFS());
    b.textContent = inFS() ? 'EXIT' : 'FULL';
    b.title = inFS() ? 'Exit full screen' : 'Full screen';
  }
  const fb = $('fsBtn'); if (fb) fb.addEventListener('click', e => { e.stopPropagation(); toggleFS(); });
  document.addEventListener('fullscreenchange', syncFS);
  document.addEventListener('webkitfullscreenchange', syncFS);
  syncFS();
  // One-time hint on iPhone Safari (not standalone): Add to Home Screen is the only way to hide the tab bar.
  const hint = $('hsHint'), hx = $('hsHintX');
  let seen = false; try { seen = localStorage.getItem('skygrid_hs_hint') === '1'; } catch (e) { }
  const showHint = IS_IOS && !isStandalone() && !seen && !inFS();
  if (hint) {
    hint.classList.toggle('hidden', !showHint);
    hint.setAttribute('aria-hidden', showHint ? 'false' : 'true');
    const hide = () => { hint.classList.add('hidden'); hint.setAttribute('aria-hidden', 'true'); try { localStorage.setItem('skygrid_hs_hint', '1'); } catch (e) { } };
    if (hx) hx.addEventListener('click', e => { e.stopPropagation(); hide(); });
  }
})();
document.addEventListener('pointerdown', e => { if (e.target.closest && e.target.closest('button, .card')) Aud.click(); }, true);
const MUSIC = ['m1', 'm2', 'm3', 'm4']; // original per-mission tracks (D minor 100, G minor 118, F minor 126 bpm)
function musicFor(idx) { Aud.music(MUSIC[idx]); }
// thunder synced to lightning (sound delay ~ distance)
lightning.onStrike = (pos, r, inten) => { const a = audioPos(pos); Aud.thunder(clamp(r / 1400, 0.15, 4.5), clamp(1.15 - r / 6500, 0.3, 1) * (0.6 + 0.4 * inten), a.pan); };

document.addEventListener('pointerdown', e => { if (skipCine()) { skipEat = true; setTimeout(() => { skipEat = false; }, 80); } }, true);
addEventListener('keydown', e => { if (e.repeat) return; if ((e.code === 'Space' || e.code === 'Enter') && skipCine()) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);

// ---------- loop ----------
let last = performance.now(), acc = 0; const STEP = 1 / 60;
const mirrorCam = new THREE.PerspectiveCamera(); const texM = new THREE.Matrix4(), biasM = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
let reflFrame = 0; const _f = new THREE.Vector3(), _u = new THREE.Vector3();
function renderReflection() {
  if (!reflRT || !terrain) return; reflFrame++;
  mirrorCam.fov = camera.fov; mirrorCam.aspect = camera.aspect; mirrorCam.near = camera.near; mirrorCam.far = 9000; mirrorCam.updateProjectionMatrix();
  _f.set(0, 0, -1).applyQuaternion(camera.quaternion); _u.set(0, 1, 0).applyQuaternion(camera.quaternion);
  mirrorCam.position.set(camera.position.x, -camera.position.y + 0.5, camera.position.z); mirrorCam.up.set(_u.x, -_u.y, _u.z);
  mirrorCam.lookAt(camera.position.x + _f.x, -(camera.position.y + _f.y) + 0.5, camera.position.z + _f.z); mirrorCam.updateMatrixWorld();
  texM.copy(biasM).multiply(mirrorCam.projectionMatrix).multiply(mirrorCam.matrixWorldInverse);
  for (const m of Object.values(terrainMats)) { m.uniforms.uTexM.value.copy(texM); m.uniforms.uCam.value.copy(camera.position); }
  if (QS.reflEvery > 1 && reflFrame % QS.reflEvery) return;
  const tv = terrain.visible, fv = levelFloor ? levelFloor.visible : true, cv = cockG.visible, gv = shipGhost ? shipGhost.visible : false, pv = (player && player.mesh) ? player.mesh.visible : false;
  terrain.visible = false; if (levelFloor) levelFloor.visible = false; cockG.visible = false; if (shipGhost) shipGhost.visible = false; if (player && player.mesh) player.mesh.visible = false;
  const sp = sky.position.clone(); sky.position.copy(mirrorCam.position);
  const prevT = renderer.toneMapping; renderer.setRenderTarget(reflRT); renderer.clear(); renderer.render(scene, mirrorCam); renderer.setRenderTarget(null);
  sky.position.copy(sp); terrain.visible = tv; if (levelFloor) levelFloor.visible = fv; cockG.visible = cv; if (shipGhost) shipGhost.visible = gv; if (player && player.mesh) player.mesh.visible = pv;
}
let boostAmt = 0;
let MENU = null; const _mc = new THREE.Vector3(), _mt = new THREE.Vector3();
function menuScene(on, t, dt) {
  if (!MENU && on) { const jet = makeJet(0x5ff4ff); jet.position.set(-30, 7, -40); scene.add(jet); const cy = [cycleMesh(0), cycleMesh(1)]; cy.forEach(c => scene.add(c)); MENU = { jet, cy, fake: { mesh: jet, in: {} } }; }
  if (!MENU) return; MENU.jet.visible = on; MENU.cy.forEach(c => c.visible = on); if (!on) return;
  const J = MENU.jet; J.position.y = 14 + Math.sin(t * 0.9) * 0.6; 
  try { animateShip(MENU.fake, dt, t); } catch (e) { }
  MENU.cy.forEach((c, i) => { const a = t * (0.42 + i * 0.05) + i * 3.1, r = 26 + i * 9; c.position.set(J.position.x + Math.cos(a) * r, 0.4, J.position.z + Math.sin(a) * r * 0.8); c.rotation.y = -a + (i ? 0.1 : 0); });
  // orbit on the side away from the city so the skyline and tower beam frame the ship
  const ax = ENV_LV.anchor.x - J.position.x, az = ENV_LV.anchor.z - J.position.z, base = Math.atan2(ax, az) + Math.PI, ang = base + Math.sin(t * 0.06) * 0.22 + 0.95;
  const r = 17 + Math.sin(t * 0.11) * 2.5; _mc.set(J.position.x + Math.sin(ang) * r, 17.5 + Math.sin(t * 0.17) * 1.5, J.position.z + Math.cos(ang) * r);
  _mt.copy(J.position); _mt.y += 6; const wide = innerWidth > innerHeight * 1.2; if (wide) { const rx = Math.cos(ang), rz = -Math.sin(ang), k = innerWidth > 900 ? 7 : 6; _mt.x -= rx * k; _mt.z -= rz * k; } else _mt.y -= 3.5;
  J.rotation.set(Math.sin(t * 0.7) * 0.03, Math.atan2(-ax, -az) + 0.18 + Math.sin(t * 0.21) * 0.08, Math.sin(t * 0.5) * 0.06); // nose (-z) 3/4 toward the lens
  camera.position.copy(_mc); camera.up.set(0, 1, 0); camera.lookAt(_mt); camera.rotation.z += Math.sin(t * .15) * 0.02;
  camera.fov = lerp(camera.fov, viewH > viewW ? 74 : 46, 0.1); camera.updateProjectionMatrix();
}
function frame(now) {
requestAnimationFrame(frame);
  let dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (game.state !== 'menu' && level && !game.paused) {
    feelUpdate(dt * SPEED);
    const ts = CINE.timeScale(); const froze = FEEL.stopT > 0 && !feelCine();
    if (!froze) acc += dt * SPEED * ts; let n = 0; const cap = 4 * SPEED; while (acc >= STEP && n < cap) { game.step(STEP); updateParticles(STEP); updateFlashes(STEP); acc -= STEP; n++; if (FEEL.stopT > 0 && !feelCine()) { acc = 0; break; } } if (n >= cap) acc = 0;
    updateCamera(Math.min(dt * SPEED, 0.1)); for (const m of Object.values(terrainMats)) m.uniforms.uTime.value = game.time;
    drawHUD(dt); updateDomHud(dt);
    const pb = player && player.alive && player.boosting ? 1 : 0; boostAmt = lerp(boostAmt, pb, 1 - Math.exp(-6 * dt)); const base = player ? clamp((player.spd - 70) / 80, 0, 1) * 0.12 : 0;
    { const p = player; const spdK = (p && p.alive && !p.grounded) ? clamp(((p.spd || 0) - 95) / 90, 0, 0.5) * (bikeOn(p) ? 0.7 : 1) : 0; postUniforms.uBoost.value = Math.max(boostAmt, base * (1 - boostAmt), spdK); } postUniforms.uHit.value = clamp(vigT, 0, 1) * 0.6;
  } else if (game.state === 'menu') { postUniforms.uBars.value = 0; const t = now / 1000; menuScene(true, t, dt); Aud.engineOn(false); postUniforms.uBoost.value = 0; postUniforms.uHit.value = 0; }
  else if (game.paused) Aud.engineOn(false);
  if (game.state !== 'menu' && MENU && MENU.jet.visible) menuScene(false);
  if (game.state === 'play') syncShipGhost(); else if (shipGhost) shipGhost.visible = false;
  postUniforms.uTime.value = now / 1000; CINE.applyPost(postUniforms, qKey);
  if (CAMO) { camera.position.set(CAMO[0], CAMO[1], CAMO[2]); camera.lookAt(CAMO[3], CAMO[4], CAMO[5]); }
  updateEnv(Math.min(dt, 0.1) * (game.paused ? 0 : 1), now / 1000);
  if (game.state === 'play' && !game.paused) CINE.update(dt, { camera, player, time: game.time, qKey, H, flash, ring, sparks, spawnP, CYAN, ORANGE });
  sky.position.copy(camera.position);
  if (ctxLost || !composer) return;
  renderReflection();
  composer.render();
  if (DEBUG) debugHud(now);
}
{ const st = document.createElement('style'); st.textContent = `
#screen.menu{background:linear-gradient(90deg,rgba(0,4,8,.55),rgba(0,0,0,0) 55%),linear-gradient(0deg,rgba(0,0,0,.5),rgba(0,0,0,0) 40%)}
#screen.menu .panel{background:linear-gradient(160deg,rgba(0,14,22,.62),rgba(0,4,10,.5));box-shadow:0 0 40px rgba(95,244,255,.14),inset 0 0 30px rgba(95,244,255,.05)}
#screen.menu .title{font-size:clamp(40px,9vw,72px);letter-spacing:.24em;text-shadow:0 0 10px var(--c),0 0 34px var(--c),0 0 80px rgba(95,244,255,.5)}
#screen.menu .title span{color:#fff;text-shadow:0 0 10px #ff9a3c,0 0 34px #ff6a14,0 0 70px rgba(255,106,20,.5)}
.lvhead{margin:10px 0 2px;font-size:11px;letter-spacing:.22em;color:#fff;text-shadow:0 0 8px var(--c)}.lvhead small{font-size:8px;letter-spacing:.12em;color:rgba(190,240,255,.7);margin-left:6px}
.lvsel{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin:6px 0 4px;max-width:520px}
.lvsel button.lvb{position:relative;display:flex;flex-direction:column;align-items:center;gap:2px;font-size:10px;padding:8px 4px 7px;opacity:.75;min-height:44px;letter-spacing:.08em;white-space:nowrap}
.lvsel button.lvb b{font-size:16px;line-height:1;color:var(--c);text-shadow:0 0 8px var(--c)}
.lvsel button.lvb em{position:absolute;top:-7px;right:-4px;font-style:normal;font-size:7px;padding:1px 4px;background:#ff6a14;color:#fff;border-radius:3px;box-shadow:0 0 8px #ff6a14}
.lvsel button.lvb.on{opacity:1;border-color:#ff9a3c;color:#fff;box-shadow:0 0 14px rgba(255,106,20,.55);background:rgba(255,106,20,.12)}.lvsel button.lvb.on b{color:#ffb070;text-shadow:0 0 10px #ff6a14}
@media (max-height:500px){.nextUp{padding:5px 10px;margin:4px auto}.nextUp b{font-size:18px}.nextUp i{display:none}.lvsel button.lvb em{top:-3px;right:-2px}.lvsel button.lvb{font-size:8px;padding:5px 2px 4px;min-height:36px}.lvsel button.lvb b{font-size:13px}.lvhead{margin-top:4px}}
.nextUp{margin:10px auto 6px;padding:10px 14px;border:1px solid #ff9a3c;box-shadow:0 0 18px rgba(255,106,20,.4),inset 0 0 18px rgba(255,106,20,.15);max-width:460px;text-align:center}
.nextUp small{display:block;font-size:9px;letter-spacing:.25em;color:#ffb070}.nextUp b{display:block;font-size:clamp(20px,4.5vw,30px);letter-spacing:.18em;color:#fff;text-shadow:0 0 12px #ff6a14,0 0 30px #ff6a14}.nextUp i{display:block;font-style:normal;font-size:10px;color:rgba(220,240,255,.8);margin-top:3px}
.ctlBox{margin-top:8px}.ctlBox summary{cursor:pointer;font-size:11px;letter-spacing:.2em;color:var(--c);list-style:none;padding:6px}.ctlBox summary::-webkit-details-marker{display:none}
.ctlBox summary::before{content:"▸ "}.ctlBox[open] summary::before{content:"▾ "}
@media (max-width:899px),(max-height:500px){#screen.menu{justify-content:flex-start;align-items:flex-end;padding:0 0 max(46px,calc(env(safe-area-inset-bottom,0px) + 40px)) max(12px,env(safe-area-inset-left,0px))}
 #screen.menu .panel{max-width:300px;padding:10px 14px;text-align:left;background:linear-gradient(160deg,rgba(0,14,22,.5),rgba(0,4,10,.35));max-height:calc(100dvh - 20px - env(safe-area-inset-top,0px) - env(safe-area-inset-bottom,0px))}
 #screen.menu .title{font-size:30px;letter-spacing:.18em}#screen.menu .sub{margin-bottom:4px;font-size:9px}#screen.menu #screenBody{font-size:10px;margin-bottom:6px}#screen.menu #screenBody h2{font-size:14px;margin:2px 0 4px}
 #screen.menu .blurb{display:none}#screen.menu #screenBtns{justify-content:flex-start;gap:8px}#screen.menu #screenBtns button{padding:7px 10px;font-size:11px}}
@media (max-width:899px) and (orientation:portrait){#screen.menu{align-items:flex-end;justify-content:center}#screen.menu .panel{max-width:94vw}}
@media (orientation:landscape) and (max-height:500px){#screen.menu .panel{max-width:min(380px,72vw)}}
@media (min-width:900px) and (min-aspect-ratio:6/5){#screen.menu{justify-content:flex-start;align-items:flex-end;padding:0 0 7vh 6vw}#screen.menu .panel{max-width:470px;text-align:left}#screen.menu #screenBtns{justify-content:flex-start}}
`; document.head.appendChild(st); }
// menu backdrop uses level 1 terrain
level = Object.assign({}, LEVELS[0], { idx: 0 }); terrain = buildTerrain(level); scene.add(terrain); addRunway(); addScenery(level, 0); applyLevelGrade(0); level = null;
buildComposer();
const lvParam = Q.get('level'), bossParam = parseInt(Q.get('boss')) || 0; // v32 boss: ?boss=1 BASTION · 2 VIPER RAIL · 3 HALO CORE
if (bossParam >= 1 && bossParam <= 3) { const id = BOSS_IDS[bossParam - 1]; game.bossTest = id; game.start(BOSS_LEVEL[id]); }
else if (lvParam) { const li = clamp(parseInt(lvParam) - 1, 0, NL - 1); if ((save.lvl - 1) % NL !== li) save.lvl = save.lvl - ((save.lvl - 1) % NL) + li; game.start(li); } else game.screenMenu();
chromeReady = true; resetStick();
requestAnimationFrame(frame);
