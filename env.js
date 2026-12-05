// SKYGRID v3 environment: storm ceiling, lightning, light-line city + central tower beam, light shafts,
// patrolling sentinels, light-cycle arena, particulate dust. Original designs inspired by the film's look
// (dark silhouettes in cloud, self-lit light lines, cyan/white with orange accents). No external assets.
import * as THREE from 'three';

const V3 = () => new THREE.Vector3();
export const ENVU = {
  uTime: { value: 0 }, uFlash: { value: 0 }, uFlashPos: { value: V3() }, uFlashR: { value: 2600 },
  uTowerPos: { value: new THREE.Vector3(2400, 0, -7000) }, uBase: { value: 1150 }, uHaze: { value: new THREE.Color(0x0f4d58) },
  uKey: { value: new THREE.Vector3(0.3, 0.45, -1).normalize() }, uCamPos: { value: V3() },
  uMoon: { value: new THREE.Vector3(-0.45, 0.72, 0.35).normalize() }, uMoonCol: { value: new THREE.Color(0xb8f0ff) }, uRays: { value: 0 }, uL1: { value: 0 },
};
const FS = `float h1(float n){return fract(sin(n*127.1)*43758.5453);} float h2(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
  float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }`;

// ---------- storm sky ----------
export function makeSky(QS) {
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, defines: { OCT: QS.oct || 4, LAYERS: QS.layers || 1 },
    uniforms: { ...ENVU },
    vertexShader: `varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec3 vP; uniform float uTime,uFlash,uFlashR,uBase,uRays; uniform vec3 uFlashPos,uTowerPos,uHaze,uCamPos,uMoon,uMoonCol; uniform float uL1; ${FS}
    float gD=0.0;
    float fbm(vec2 p){ float s=0., a=.5; for(int i=0;i<OCT;i++){ s+=a*n2(p); p=mat2(1.6,1.2,-1.2,1.6)*p+vec2(3.1,7.7); a*=.5; } return s; }
    vec4 layer(vec3 d, float base, float sc, float sp, float thick){
      float dist=max(base-uCamPos.y,140.0)/max(d.y,0.015); vec2 p=uCamPos.xz+d.xz*dist;
      vec2 q=p/sc+vec2(uTime*sp,uTime*sp*0.4);
      vec2 w=vec2(fbm(q*0.9+vec2(0.0,uTime*0.01)),fbm(q*0.9+vec2(5.2,1.3)-uTime*0.012));
      float c=fbm(q+w*1.8); float c2=fbm(q+w*1.8+vec2(0.035,0.02));
      float dens=smoothstep(0.32-thick,0.78,c); gD=dens; float rim=clamp((c-c2)*10.0,0.,1.);
      float tg=exp(-length(p-uTowerPos.xz)/2400.0); float core=exp(-length(p-uTowerPos.xz)/500.0);
      vec3 col=vec3(0.004,0.011,0.016)*(0.25+2.4*dens*dens);
      col+=uHaze*(0.25+0.6*(1.0-dens))*exp(-dist/14000.0);
      col+=vec3(0.06,0.20,0.32)*tg*(0.35+0.9*dens)+vec3(0.5,0.85,1.0)*core*(0.6+dens)*0.45;
      col+=vec3(0.03,0.07,0.11)*rim*(0.5+2.5*tg)*(0.4+dens);
      float fl=min(uFlash,0.85)*exp(-length(p-uFlashPos.xz)/uFlashR);
      col+=vec3(0.38,0.54,0.92)*fl*(0.32+1.15*dens)*(1.0-0.28*rim);
      float fade=exp(-dist/26000.0);
      return vec4(col, fade);
    }
    void main(){ vec3 d=normalize(vP); float y=d.y;
      vec3 haze=uHaze*0.9;
      vec3 col=vec3(0.0,0.002,0.006);
      if(y>0.0){
        vec4 L=layer(d,uBase,1100.0,0.004,0.0);
        col=mix(haze,L.rgb,L.a);
        #if LAYERS>1
        vec4 L2=layer(d,uBase-260.0,700.0,0.009,-0.12); float a2=smoothstep(0.4,0.85,gD)*L2.a*0.75;
        col=mix(col,L2.rgb*0.8,a2);
        #endif
        col=mix(col,haze,smoothstep(0.16,0.0,y)*0.85);
        col+=uHaze*0.55*exp(-y*7.0);                               // luminous sky, brighter toward the horizon
      } else col=mix(haze,vec3(0.0,0.003,0.008),smoothstep(0.0,-0.25,y));
      col+=uHaze*1.4*exp(-abs(y)*70.0)+vec3(0.5,0.95,1.0)*exp(-abs(y)*420.0)*0.45*(1.0-0.55*uL1);  // + thin bright horizon line
                                // bright haze band at the horizon (city glow)
      if(uL1>0.001){ // v22 L1 cinematic dusk: indigo zenith -> teal -> violet/ember horizon band, stars, distant megastructure skyline
        float yy=max(y,0.0); vec3 zen=vec3(0.006,0.008,0.036), mid=vec3(0.010,0.045,0.075), hor=vec3(0.07,0.035,0.11);
        vec3 grad=mix(mix(hor,mid,smoothstep(0.0,0.18,yy)),zen,smoothstep(0.18,0.75,yy));
        float sunA=pow(max(dot(normalize(d.xz+1e-5),normalize(vec2(-0.55,-0.83))),0.0),6.0);
        grad+=vec3(0.20,0.06,0.12)*sunA*exp(-yy*8.0)+vec3(0.03,0.12,0.16)*exp(-yy*14.0);
        float cm=(y>0.0)?(1.0-gD*0.85):1.0; col=mix(col,grad+col*0.35,uL1*0.7*cm*step(-0.02,y));
        if(y>0.12){ vec2 sp=vec2(atan(d.z,d.x)*160.0,y*220.0); vec2 si=floor(sp); float st=step(0.985,h2(si)); vec2 sf=fract(sp)-0.5;
          col+=vec3(0.55,0.75,1.0)*st*smoothstep(0.35,0.0,length(sf))*(0.5+0.5*sin(uTime*2.0+h2(si*1.7)*30.0))*smoothstep(0.12,0.4,y)*(1.0-gD)*0.35*uL1; }
        float azm=atan(d.x,d.z); float sky2=0.0;
        for(int k=0;k<2;k++){ float fk=float(k); float N=mix(70.0,130.0,fk); float u=azm*N/6.2832+fk*13.0; float ci=floor(u), cf=fract(u);
          float hh=h1(ci*1.37+fk*7.0); float tall=step(0.82,h1(ci*3.1+fk)); float ht=(0.006+0.022*hh*hh+0.03*tall*h1(ci*5.7))*(1.0-0.45*fk);
          float wdt=0.25+0.6*h1(ci*9.3); float inb=step(abs(cf-0.5),wdt*0.5);
          float ins=inb*step(y,ht)*step(-0.005,y);
          if(ins>0.5&&sky2<0.5){ sky2=1.0; vec3 sc=mix(vec3(0.004,0.010,0.018),uHaze*0.55,0.35+0.4*fk);
            float tip=smoothstep(0.0012,0.0,abs(y-ht))*(0.5+0.5*tall); float win=step(0.8,h2(floor(vec2(cf*12.0,y*900.0))+ci))*0.12*(1.0-fk);
            vec3 lc2=(h1(ci*2.9)>0.9)?vec3(1.0,0.35,0.08):vec3(0.2,0.75,1.0);
            col=mix(col,sc+lc2*(tip*0.55+win)*(1.0-0.5*fk),uL1); } }
      }
      vec2 tw=normalize(uTowerPos.xz-uCamPos.xz); float az=dot(normalize(d.xz+1e-5),tw);
      col+=vec3(0.15,0.42,0.6)*exp(-abs(y)*22.0)*pow(max(az,0.0),18.0)*0.7;  // city glow on horizon
      col+=vec3(0.5,0.7,1.0)*min(uFlash,0.85)*0.05*smoothstep(-0.1,0.3,y);
      // v17: moon disc + cheap god-ray spokes (uRays gates intensity; 0 on other levels)
      vec3 md=normalize(uMoon); float mu=max(dot(d,md),0.0);
      col+=uMoonCol*(pow(mu,700.0)*2.4+pow(mu,18.0)*0.28+pow(mu,6.0)*0.08)*step(0.0,y+0.02);
      if(uRays>0.001){ float ang=atan(d.x-md.x*d.y,d.z-md.z*d.y); float sp=pow(abs(sin(ang*7.0+uTime*0.04)),10.0);
        float shaft=sp*pow(mu,2.4)*smoothstep(0.0,0.18,y)*smoothstep(0.95,0.35,y);
        col+=uMoonCol*shaft*0.16*uRays*(0.65+0.35*gD); }
      gl_FragColor=vec4(col,1.0); }` });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(8000, 40, 20), m); mesh.renderOrder = -10; mesh.frustumCulled = false;
  mesh.setQuality = QS => { m.defines.OCT = QS.oct; m.defines.LAYERS = QS.layers; m.needsUpdate = true; };
  return mesh;
}

// ---------- city + tower ----------
const cityMat = (hz = 0.00011, det = 1) => new THREE.ShaderMaterial({ fog: false, uniforms: { ...ENVU, uHz: { value: hz }, uDet: { value: det } },
  vertexShader: `attribute float aSeed; varying vec3 vL,vN,vW,vS; varying float vSeed;
    void main(){ vL=position; vN=normal; vSeed=aSeed; vec4 w=modelMatrix*instanceMatrix*vec4(position,1.); vW=w.xyz;
      vS=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz)); gl_Position=projectionMatrix*viewMatrix*w; }`,
  fragmentShader: `varying vec3 vL,vN,vW,vS; varying float vSeed; uniform float uFlash,uBase,uTime,uHz,uDet; uniform vec3 uHaze,uCamPos,uFlashPos,uTowerPos; ${FS}
    float ln(float d,float fw,float w){ return 1.0-smoothstep(fw*w*0.5,fw*w*1.6,d); }
    void main(){ vec3 an=abs(vN); float yw=vL.y*vS.y; float e=0.0;
      vec3 lc=mix(vec3(0.3,0.82,1.0),vec3(0.8,0.98,1.0),h1(vSeed*3.1)*0.45); if(h1(vSeed*7.3)>0.95) lc=vec3(1.0,0.42,0.1);
      if(an.y<0.5){ float u=an.x>0.5?vL.z:vL.x; float su=an.x>0.5?vS.z:vS.x; float uw=u*su;
        float fu=fwidth(uw); e+=ln((0.5-abs(u))*su,fu,1.6)*0.8;                                  // vertical corner lines
        float sp=mix(14.0,70.0,h1(vSeed*1.7)); float dy=abs(fract(yw/sp+0.5)-0.5)*sp; float fy=fwidth(yw);
        e+=ln(dy,fy,1.2)*step(0.72,h1(vSeed*2.3+floor(yw/sp)*0.37))*0.6*smoothstep(5.0,12.0,sp/max(fy,1e-4));                      // horizontal ribbons
        if(h1(vSeed*5.3)>0.8){ float vs=mix(8.0,26.0,h1(vSeed*9.1)); float dv=abs(fract(uw/vs+0.5)-0.5)*vs; e+=ln(dv,fu,1.0)*0.28*smoothstep(0.15,0.9,vL.y)*smoothstep(5.0,12.0,vs/max(fu,1e-4)); }
        e+=ln((1.0-vL.y)*vS.y,fy,2.5)*1.2;                                                     // roof edge
        if(uDet>0.5){ vec2 wc=vec2(uw/7.0,yw/11.0); vec2 ci=floor(wc), cf=fract(wc); vec2 fwc=fwidth(wc);    // v7: lit window cells
          float lit=step(0.86-0.1*h1(vSeed*4.7),h2(ci+vSeed*31.0)); float flick=0.75+0.25*sin(uTime*(0.5+h2(ci*1.3))*2.0+ci.x);
          vec2 wb=smoothstep(vec2(0.18),vec2(0.18)+fwc,cf)*smoothstep(vec2(0.82),vec2(0.82)-fwc,cf); float ww=wb.x*wb.y;
          float fade=1.0-smoothstep(0.25,0.6,max(fwc.x,fwc.y)); ww=mix(0.42,ww,fade);                  // far: average coverage, no aliasing
          e+=lit*ww*flick*0.32*smoothstep(0.03,0.12,vL.y)*(1.0-smoothstep(0.93,0.99,vL.y)); }
      } else { e+=ln((0.5-max(abs(vL.x),abs(vL.z)))*max(vS.x,vS.z),fwidth(vL.x*vS.x)+fwidth(vL.z*vS.z),2.0); }
      float dist=length(vW-uCamPos); e*=mix(1.0,0.45,smoothstep(1500.0,9000.0,dist))*mix(0.5,1.0,smoothstep(120.0,1400.0,dist));
      vec3 col=vec3(0.002,0.005,0.01)*(0.5+(1.0-vL.y)*0.8)+lc*e*0.7;
      vec2 tw=uTowerPos.xz-vW.xz; float tl=length(tw); if(an.y<0.5&&tl>1.0){ vec3 nn=normalize(vN*vec3(1.0,0.0,1.0)+1e-5); float rim=max(dot(nn.xz,tw/tl),0.0);
        col+=vec3(0.05,0.16,0.22)*rim*rim*exp(-tl/2200.0)*(0.3+0.7*vL.y); }                       // v7: rim light from the tower beam
      col+=vec3(0.02,0.08,0.11)*exp(-max(vW.y,0.0)/60.0)*0.6;                                           // ground-glow at the base
      col+=vec3(0.015,0.025,0.045)*uFlash*exp(-length(vW.xz-uFlashPos.xz)/3000.0);
      col=mix(col,uHaze*0.9,(1.0-exp(-dist*uHz))*0.8);
      col=mix(col,uHaze*0.7,smoothstep(uBase-200.0,uBase+250.0,vW.y));                        // swallowed by the cloud ceiling
      gl_FragColor=vec4(col,1.0); }` });
const addMat = (frag, uni = {}) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide, uniforms: { ...ENVU, ...uni },
  vertexShader: `varying vec3 vL,vW,vNw; void main(){ vL=position; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vNw=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`, fragmentShader: frag });
export const makeCityMat = (hz, det) => cityMat(hz, det);
export function buildCity(group, anchor, QS, rnd, opt = {}) {
  const box = new THREE.BoxGeometry(1, 1, 1); box.translate(0, 0.5, 0);
  const MAXN = 900; const mesh = new THREE.InstancedMesh(box, cityMat(0.00011, QS.city >= 400 ? 1 : 0), MAXN); const seeds = new Float32Array(MAXN);
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), s = V3(), p = V3(); let k = 0;
  const put = (x, z, w, h, d, sd) => { if (k >= MAXN) return; M.compose(p.set(x, -2, z), q, s.set(w, h, d)); mesh.setMatrixAt(k, M); seeds[k++] = sd; };
  // central tower: stacked tapered tiers rising into the cloud ceiling
  if (opt.blocks !== false) [[620, 1000], [480, 1700], [360, 2400], [240, 3000], [120, 3700]].forEach(([w, h], i) => put(anchor.x, anchor.z, w, h, w * 0.8, 0.13 + i * 0.11));
  if (opt.blocks !== false) [[-520, 0, 150, 1600], [520, 0, 150, 1500], [0, -480, 170, 1900], [0, 460, 130, 1300]].forEach(([dx, dz, w, h], i) => put(anchor.x + dx, anchor.z + dz, w, h, w, 0.61 + i * 0.07)); // flanking spires
  // rectilinear city blocks around it, denser and taller near the tower
  const cells = []; const S = 140;
  for (let i = -30; i <= 30; i++) for (let j = -20; j <= 16; j++) { const r = Math.hypot(i * S, j * S); if (r < 700 || r > 4200) continue; cells.push([i, j, r]); }
  cells.sort((a, b) => a[2] - b[2] + (rnd() - 0.5) * 900);
  if (opt.blocks !== false) for (const [i, j, r] of cells) { if (k >= MAXN) break; if (rnd() < 0.25) continue; const fall = Math.exp(-r / 1100);
    const w = 50 + rnd() * 95, d = 50 + rnd() * 95, h = 140 + rnd() * 380 + fall * (700 + rnd() * 1400) * (rnd() < 0.12 ? 1.6 : 1);
    put(anchor.x + i * S + (rnd() - .5) * 30, anchor.z + j * S + (rnd() - .5) * 30, w, h, d, rnd()); }
  mesh.geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1)); mesh.userData.total = k; mesh.count = Math.min(k, QS.city || k);
  mesh.frustumCulled = false; group.add(mesh);
  // light beam from the tower into the clouds
  const beamG = new THREE.CylinderGeometry(1, 1, 1, 16, 1, true); beamG.translate(0, 0.5, 0);
  const beamMat = addMat(`varying vec3 vL,vW,vNw; uniform vec3 uCamPos; uniform float uBase,uTime,uK;
    void main(){ vec3 V=normalize(uCamPos-vW); float f=pow(abs(dot(vNw,V)),uK); float y=vL.y;
      float a=f*smoothstep(0.0,0.03,y)*(1.0-smoothstep(uBase+300.0,uBase+2200.0,vW.y)*0.85)*(0.85+0.15*sin(uTime*3.0+vW.y*0.01));
      gl_FragColor=vec4(vec3(0.6,0.92,1.0)*a*1.6,1.0); }`, { uK: { value: 2.0 } });
  const beam = new THREE.Mesh(beamG, beamMat); beam.scale.set(22, 5200, 22); beam.position.set(anchor.x, 1500, anchor.z); group.add(beam);
  const glowMat = beamMat.clone(); glowMat.uniforms = { ...ENVU, uK: { value: 3.5 } }; glowMat.fragmentShader = beamMat.fragmentShader.replace('*1.6', '*0.07');
  const glow = new THREE.Mesh(beamG, glowMat); glow.scale.set(170, 5200, 170); glow.position.copy(beam.position); group.add(glow);
  // v7: distant skyline ring, follows the camera so the megacity always fills the horizon
  const RN = 360, ring = new THREE.InstancedMesh(box, cityMat(0.000075, 0), RN), rs = new Float32Array(RN); const ta = Math.atan2(anchor.z, anchor.x); let rk = 0;
  for (let i = 0; i < RN; i++) { const a = ta + (rnd() - 0.5) * Math.PI * 2 * (i < RN * 0.6 ? 0.45 : 1); const r = 9000 + rnd() * 1800; const near = Math.cos(a - ta) * 0.5 + 0.5;
    const w = 160 + rnd() * 380, h = 250 + rnd() * 700 + near * near * (500 + rnd() * 1400) * (rnd() < 0.15 ? 1.7 : 1);
    M.compose(p.set(Math.cos(a) * r, -2, Math.sin(a) * r), q.setFromAxisAngle(V3().set(0, 1, 0), -a), s.set(w, h, w * (0.6 + rnd() * 0.6))); ring.setMatrixAt(rk, M); rs[rk++] = rnd(); }
  ring.geometry = box.clone(); ring.geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(rs, 1)); ring.frustumCulled = false; ring.userData.total = RN; ring.count = Math.min(RN, Math.round(QS.city * 0.8)); group.parent ? group.parent.add(ring) : group.add(ring);
  return { mesh, ring, beamTop: new THREE.Vector3(anchor.x, 1900, anchor.z), update(cam) { ring.position.set(cam.x, 0, cam.z); },
    setQuality: QS => { mesh.count = Math.min(mesh.userData.total, QS.city); ring.count = Math.min(RN, Math.round(QS.city * 0.8)); mesh.material.uniforms.uDet.value = QS.city >= 400 ? 1 : 0; } };
}

// ---------- volumetric-looking light shafts (soft additive cones from the cloud base) ----------
export function buildShafts(group, center, n, rnd, avoid) {
  const g = new THREE.CylinderGeometry(1, 1.9, 1, 20, 1, true); g.translate(0, -0.5, 0);
  const mat = addMat(`varying vec3 vL,vW,vNw; uniform vec3 uCamPos; uniform float uTime,uFlash; uniform mat4 modelMatrix;
    void main(){ vec3 V=normalize(uCamPos-vW); float f=pow(abs(dot(vNw,V)),3.0); float y=-vL.y;
      float R=length(modelMatrix[0].xyz)*1.9; float cd=length(uCamPos.xz-modelMatrix[3].xz); f*=smoothstep(R*1.1,R*2.6,cd); // never veil the camera from inside
      float a=f*smoothstep(0.0,0.25,y)*smoothstep(1.0,0.45,y)*(0.75+0.25*sin(uTime*0.4+vW.x*0.002));
      float dist=length(vW-uCamPos); a*=smoothstep(60.0,400.0,dist);
      gl_FragColor=vec4(vec3(0.38,0.7,0.95)*a*(0.022+0.12*uFlash),1.0); }`);
  const list = [];
  for (let i = 0; i < 12; i++) { let x, z, tries = 0; do { const a = rnd() * 6.283, r = 700 + rnd() * 2600; x = center.x + Math.cos(a) * r; z = center.z + Math.sin(a) * r; } while (avoid && avoid(x, z) && tries++ < 20);
    const m = new THREE.Mesh(g, mat); const r = 260 + rnd() * 380; m.scale.set(r, ENVU.uBase.value + 20, r); m.position.set(x, ENVU.uBase.value, z); m.renderOrder = 2; group.add(m); list.push(m); }
  const set = n => list.forEach((m, i) => m.visible = i < n); set(n); return { setQuality: QS => set(QS.shafts) };
}

// ---------- sentinels: original recognizer-like patrol craft (dark frame, light-line edges, searchlight) ----------
export function buildSentinels(group, center, count, rnd) {
  const dark = new THREE.MeshBasicMaterial({ color: 0x00030a, fog: false });
  const lm = c => new THREE.LineBasicMaterial({ color: new THREE.Color(c).multiplyScalar(3.3), toneMapped: false, fog: false });
  const coneG = new THREE.ConeGeometry(1, 1, 18, 1, true); coneG.translate(0, -0.5, 0);
  const coneMat = c => addMat(`varying vec3 vL,vW,vNw; uniform vec3 uCamPos; uniform vec3 uC;
    void main(){ vec3 V=normalize(uCamPos-vW); float f=pow(abs(dot(vNw,V)),1.6); float y=-vL.y; gl_FragColor=vec4(uC*f*(1.0-y)*smoothstep(0.0,0.08,y)*0.11,1.0); }`, { uC: { value: new THREE.Color(c) } });
  const list = [];
  for (let i = 0; i < count; i++) { const orange = i % 3 === 0; const c = orange ? 0xff6a14 : 0x5ff4ff; const R = new THREE.Group(); const L = lm(c);
    // wide angular crown, two splayed hanging blades with a gap between, and a hexagonal core
    const parts = [[0, 0, 0, 380, 34, 80, 0], [-150, -120, 0, 44, 250, 64, 0.22], [150, -120, 0, 44, 250, 64, -0.22], [-210, -250, 0, 90, 26, 90, 0], [210, -250, 0, 90, 26, 90, 0], [0, -38, 0, 140, 46, 110, 0], [0, 40, 0, 160, 30, 50, 0]];
    for (const [x, y, z, sx, sy, sz, rz] of parts) { const g = new THREE.BoxGeometry(sx, sy, sz); const m = new THREE.Mesh(g, dark); m.position.set(x, y, z); m.rotation.z = rz; m.add(new THREE.LineSegments(new THREE.EdgesGeometry(g), L)); R.add(m); }
    const slit = new THREE.Mesh(new THREE.BoxGeometry(110, 4, 112), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(3), toneMapped: false, fog: false })); slit.position.set(0, -62, 0); R.add(slit);
    const cone = new THREE.Mesh(coneG, coneMat(c)); cone.scale.set(140, 900, 140); cone.position.set(0, -62, 0); R.add(cone);
    const glowM = new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(3.2), toneMapped: false, fog: false }); const pulse = [];
    for (const [x, y, z, sx, sy, sz] of [[0, -18, 0, 360, 3, 6], [-150, -244, 0, 8, 6, 92], [150, -244, 0, 8, 6, 92], [-210, -264, 0, 92, 3, 6], [210, -264, 0, 92, 3, 6], [0, 56, 0, 150, 3, 6]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), glowM); b.position.set(x, y, z); R.add(b); }
    for (const sx of [-1, 1]) { const n = new THREE.Mesh(new THREE.BoxGeometry(14, 14, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff3020).multiplyScalar(4), toneMapped: false, fog: false })); n.position.set(sx * 190, 0, 0); R.add(n); pulse.push(n); }
    R.userData.pulse = pulse;
    const sc = 0.9 + rnd() * 0.5; R.scale.setScalar(sc); group.add(R);
    list.push({ R, cx: center.x + (rnd() - .5) * 1600, cz: center.z + (rnd() - .5) * 1600, r: 800 + rnd() * 1300, w: (0.03 + rnd() * 0.025) * (rnd() < .5 ? -1 : 1), a: rnd() * 6.28, y: 380 + rnd() * 260, ph: rnd() * 6 }); }
  return { update(dt, t) { for (const s of list) { s.a += s.w * dt; const x = s.cx + Math.cos(s.a) * s.r, z = s.cz + Math.sin(s.a) * s.r; s.R.position.set(x, s.y + Math.sin(t * 0.35 + s.ph) * 18, z);
    const dx = -Math.sin(s.a) * Math.sign(s.w), dz = Math.cos(s.a) * Math.sign(s.w); s.R.rotation.set(0, Math.atan2(dx, dz), Math.sin(t * 0.3 + s.ph) * 0.03); const on = ((t + s.ph) % 1.4) < 0.15; for (const n of s.R.userData.pulse) n.visible = on; } }, list };
}

// ---------- light-cycle arena (airfield) ----------
export function buildArena(group, ox, oz, size, glowMat, noCycles = false) {
  const A = new THREE.Group(); A.position.set(ox, 0, oz); group.add(A); const half = size / 2;
  const floorMat = new THREE.ShaderMaterial({ fog: false, uniforms: { ...ENVU, uS: { value: size } },
    vertexShader: `varying vec2 vP; varying vec3 vW; void main(){ vP=position.xz; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `varying vec2 vP; varying vec3 vW; uniform float uS,uTime,uFlash; uniform vec3 uCamPos;
      float gl(vec2 p,float s,float w){ vec2 q=p/s; vec2 fw=fwidth(q); vec2 g=abs(fract(q-0.5)-0.5)/(fw*w); return (1.0-min(min(g.x,g.y),1.0))*(1.0-smoothstep(0.2,0.5,max(fw.x,fw.y))); }
      void main(){ float g=gl(vP,100.0,1.15); vec2 e=uS*0.5-abs(vP); float b=1.0-smoothstep(0.0,max(fwidth(e.x),fwidth(e.y))*3.0,min(e.x,e.y)-1.0);
        vec3 col=vec3(0.00025,0.0005,0.0008)+vec3(0.35,0.85,1.0)*(g*0.42)+vec3(0.85,0.97,1.0)*b*0.55;
        gl_FragColor=vec4(col,1.0); }` });
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), floorMat); fl.position.y = 0.35; A.add(fl);
  const wallM = new THREE.MeshStandardMaterial({ color: 0x02050a, metalness: 0.9, roughness: 0.25 });
  for (const [x, z, w, d] of [[0, -half, size, 2], [0, half, size, 2], [-half, 0, 2, size], [half, 0, 2, size]]) { const g = new THREE.BoxGeometry(w, 5, d); const m = new THREE.Mesh(g, wallM); m.position.set(x, 2.5, z); A.add(m);
    const top = new THREE.Mesh(new THREE.BoxGeometry(w + 0.2, 0.22, d + 0.2), glowMat(0x9ff8ff, 1.3)); top.position.set(x, 5.1, z); A.add(top); }
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const p = new THREE.Mesh(new THREE.BoxGeometry(1.2, 14, 1.2), glowMat(0x5ff4ff, 1.2)); p.position.set(x * half, 7, z * half); A.add(p); }
  // cycles with light-wall ribbons
  const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]]; const cycles = [];
  const bodyM = new THREE.MeshStandardMaterial({ color: 0x03060b, metalness: 0.9, roughness: 0.2 });
  (noCycles ? [] : [[0x5ff4ff, -40, -40, 0], [0xff6a14, 40, 40, 2], [0x9ff8ff, -40, 50, 3]]).forEach(([c, x, z, d], i) => {
    const m = new THREE.Group(); const body = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.0, 3.8), bodyM); body.position.y = 1.0; m.add(body);
    for (const s of [-1.3, 1.3]) { const w = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.13, 6, 20), glowMat(c, 3.2)); w.rotation.y = Math.PI / 2; w.position.set(0, 0.75, s); m.add(w); }
    const strip = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.12, 3.9), glowMat(c, 3)); strip.position.y = 1.3; m.add(strip); m.scale.setScalar(2.2); A.add(m);
    const MAXP = 16; const pos = new Float32Array(MAXP * 2 * 3); const idx = []; for (let k = 0; k < MAXP - 1; k++) { const a = k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx);
    const wm = new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(1.6), transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false });
    const wall = new THREE.Mesh(g, wm); wall.frustumCulled = false; A.add(wall);
    cycles.push({ m, x, z, d, spd: 26 + i * 3, pts: [[x, z]], t: 1 + i, wall, pos, MAXP });
  });
  const ahead = (c, d) => { const [dx, dz] = DIRS[d]; const lim = half - 8; return dx ? (dx > 0 ? lim - c.x : c.x + lim) : (dz > 0 ? lim - c.z : c.z + lim); };
  function update(dt) { for (const c of cycles) { const [dx, dz] = DIRS[c.d]; c.x += dx * c.spd * dt; c.z += dz * c.spd * dt; c.t -= dt;
      if (ahead(c, c.d) < 6 || c.t < 0) { const opts = [(c.d + 1) % 4, (c.d + 3) % 4].filter(nd => ahead(c, nd) > 25); const nd = opts.length ? opts[Math.floor(Math.random() * opts.length)] : (c.d + 2) % 4;
        c.pts.push([c.x, c.z]); if (c.pts.length > c.MAXP - 1) c.pts.shift(); c.d = nd; c.t = 1.2 + Math.random() * 2.5; }
      c.m.position.set(c.x, 0.35, c.z); c.m.rotation.y = Math.atan2(DIRS[c.d][0], DIRS[c.d][1]);
      const all = c.pts.concat([[c.x - dx * 4, c.z - dz * 4]]); let len = 0; for (let k = all.length - 1; k > 0; k--) len += Math.abs(all[k][0] - all[k - 1][0]) + Math.abs(all[k][1] - all[k - 1][1]);
      while (len > 220 && all.length > 2) { const a = all[0], b = all[1]; const sl = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]); if (len - sl > 220) { all.shift(); c.pts.shift(); len -= sl; } else { const k = (len - 220) / sl; a[0] += (b[0] - a[0]) * k; a[1] += (b[1] - a[1]) * k; len = 220; } }
      const P = c.pos; for (let k = 0; k < c.MAXP; k++) { const q = all[Math.min(k, all.length - 1)]; P.set([q[0], 0.4, q[1], q[0], 4.2, q[1]], k * 6); }
      c.wall.geometry.attributes.position.needsUpdate = true; c.wall.geometry.setDrawRange(0, (all.length - 1) * 6); } }
  return { update };
}

// ---------- particulate dust around the camera ----------
export function makeDust(maxN) {
  const S = 240; const pos = new Float32Array(maxN * 3), r = new Float32Array(maxN);
  for (let i = 0; i < maxN; i++) { pos[i * 3] = Math.random() * S; pos[i * 3 + 1] = Math.random() * S; pos[i * 3 + 2] = Math.random() * S; r[i] = Math.random(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aR', new THREE.BufferAttribute(r, 1));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, uniforms: { ...ENVU, uS: { value: S }, uPR: { value: 1 } },
    vertexShader: `attribute float aR; uniform vec3 uCamPos; uniform float uS,uPR,uTime,uL1; varying float vA,vE;
      void main(){ vec3 p=position+vec3(uTime*(1.5+aR*2.0),sin(uTime*0.3+aR*20.0)*3.0,uTime*0.8);
        vec3 w=p+uS*floor((uCamPos-p)/uS+0.5); vec4 mv=viewMatrix*vec4(w,1.); float d=-mv.z;
        gl_PointSize=uPR*(1.0+aR*2.2)*55.0/max(d,1.0); vA=smoothstep(uS*0.5,uS*0.25,length(w-uCamPos))*smoothstep(2.0,10.0,d)*(0.4+0.6*aR); vE=uL1*step(0.88,aR); vA*=1.0+uL1*0.35;
        gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying float vA,vE; uniform float uFlash; void main(){ float r=length(gl_PointCoord-0.5); float a=smoothstep(0.5,0.0,r)*vA; vec3 c=mix(vec3(0.5,0.82,1.0),vec3(1.0,0.45,0.12),vE); gl_FragColor=vec4(c*a*(0.55+uFlash*1.5),1.0); }` });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 5;
  pts.setQuality = (QS, pr) => { g.setDrawRange(0, Math.min(maxN, QS.dust)); m.uniforms.uPR.value = pr; };
  return pts;
}

// ---------- lightning: schedule, flash envelope, bolt geometry ----------
export function makeLightning(scene, fatLines) {
  const L = { next: 3, pulses: [], bolt: null, boltT: 0, pos: new THREE.Vector3(), onStrike: null, freq: 1, flarePos: new THREE.Vector3(), flareI: 0 };
  function boltSegs(top, bottomY) { const segs = []; const walk = (p, len, dir, depth) => { let a = p.clone(); const steps = depth ? 6 : 14;
      for (let i = 0; i < steps; i++) { const b = a.clone().add(new THREE.Vector3((Math.random() - .5) * len * 0.9 + dir.x * len * 0.5, -len * (0.6 + Math.random() * 0.5), (Math.random() - .5) * len * 0.9 + dir.z * len * 0.5));
        segs.push(a.x, a.y, a.z, b.x, b.y, b.z); if (depth < 1 && Math.random() < 0.28) walk(b, len * 0.6, new THREE.Vector3(Math.random() - .5, 0, Math.random() - .5), depth + 1); a = b; if (a.y < bottomY) break; } };
    walk(top, (top.y - bottomY) / 12, new THREE.Vector3(), 0); return segs; }
  L.strike = (cam, intensity = Math.random(), at = null) => {
    if (at) L.pos.copy(at); else { const a = Math.random() * 6.283, rad = 1200 + Math.random() * 5200; L.pos.set(cam.x + Math.cos(a) * rad, ENVU.uBase.value, cam.z + Math.sin(a) * rad); }
    const r = Math.hypot(L.pos.x - cam.x, L.pos.z - cam.z);
    const n = 2 + Math.floor(Math.random() * 3); let t = 0; L.pulses = []; for (let i = 0; i < n; i++) { L.pulses.push([t, 0.5 + Math.random() * 0.35]); t += 0.05 + Math.random() * 0.14; }
    if (L.bolt) { scene.remove(L.bolt); L.bolt.geometry.dispose(); L.bolt = null; }
    if (at || Math.random() < 0.55) { L.bolt = fatLines(boltSegs(L.pos.clone(), at ? ENVU.uBase.value * 0.35 : (Math.random() < 0.6 ? 0 : ENVU.uBase.value * 0.4)), 0xd8ecff, 4, 2.2); scene.add(L.bolt); L.boltT = t + 0.12; }
    L.flarePos.set(L.pos.x, ENVU.uBase.value - 60, L.pos.z);
    if (L.onStrike) L.onStrike(L.pos, r, intensity); return t; };
  L.update = (dt, cam) => { L.next -= dt; if (L.next < 0) { L.strike(cam); L.next = (5 + Math.random() * 9) / L.freq; L.t = 0; }
    L.t = (L.t || 0) + dt; let f = 0; for (const [t0, k] of L.pulses) { const x = L.t - t0; if (x >= 0) f = Math.max(f, k * Math.exp(-x * 14)); }
    ENVU.uFlash.value = Math.min(f, 0.85); ENVU.uFlashPos.value.copy(L.pos); L.flareI = Math.min(f * 0.9, 0.8);
    if (L.bolt) { L.boltT -= dt; L.bolt.visible = f > 0.12; if (L.boltT < 0) { scene.remove(L.bolt); L.bolt.geometry.dispose(); L.bolt = null; } } };
  return L;
}
