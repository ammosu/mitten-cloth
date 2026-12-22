// 手套外觀：計算網格細分、內外兩層、麻花、針織凹凸、短毛、毛球。單位公分，整組縮成公尺。
import * as THREE from 'three'
import { loopLevel, applyLevel, vertexNormals } from '../mesh.js'
const TOON = new URLSearchParams(location.search).get('look') !== 'real'
export function gloveView(sim) {
  const scene = new THREE.Group(); scene.scale.setScalar(.01)
  const A = new THREE.Vector3(), C = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0)
// 手套外觀：計算網格 → Loop 細分兩次 → 內外兩層＋收邊
const L1 = loopLevel(sim.nCloth, sim.mesh.tris), L2 = loopLevel(L1.n, L1.tris), N = L2.n
const a1 = new Float32Array(L1.n * 3), mid = new Float32Array(N * 3), nor = new Float32Array(N * 3)
const pos = new Float32Array(N * 6), nrm = new Float32Array(N * 6), rst = new Float32Array(N * 6), rsn = new Float32Array(N * 6)
applyLevel(L1, sim.rest, a1); applyLevel(L2, a1, mid); vertexNormals(mid, L2.tris, nor)
rst.set(mid); rst.set(mid, N * 3); rsn.set(nor); rsn.set(nor, N * 3)
const sst = THREE.MathUtils.smoothstep
const disp = new Float32Array(N)
for (let i = 0; i < N; i++) {
  const x = mid[i * 3], y = mid[i * 3 + 1], z = mid[i * 3 + 2], face = sst(Math.abs(nor[i * 3 + 2]), .55, .9)
  // 麻花：三股交錯
  let h = 0
  for (let k = 0; k < 3; k++) { const ph = x * 1.15 + k * 2.094, c = y - 0.1 - 1.0 * Math.sin(ph), w = .56, top = .72 + .28 * Math.cos(2 * ph); h = Math.max(h, Math.sqrt(Math.max(0, 1 - (c / w) ** 2)) * top) }
  disp[i] = .5 * h * face * sst(x, .6, 1.6) * (1 - sst(x, 12.2, 14))
  const rib = 1 - sst(x, -.6, 0), trim = 1 - sst(x, -3.0, -2.75), th = Math.atan2(z, y)
  // 袖口：圓鼓鼓的捲邊，表面有一點絨毛球的起伏
  const roll = Math.sqrt(Math.max(0, 1 - ((x + 3.4) / .78) ** 2))
  disp[i] += .09 * rib * (1 - trim) * (Math.cos(th * 16) + .4) + (TOON ? .95 * roll * (1 + .13 * Math.sin(th * 11 + x * 2.2)) : .42 * trim)
}
const idx = [...L2.tris], inner = []
for (let t = 0; t < L2.tris.length; t += 3) inner.push(L2.tris[t] + N, L2.tris[t + 2] + N, L2.tris[t + 1] + N)
{ // 收邊
  const c = new Map(), T3 = L2.tris
  for (let t = 0; t < T3.length; t += 3) for (let i = 0; i < 3; i++) { const a = T3[t + i], b = T3[t + (i + 1) % 3], k = a < b ? a * N + b : b * N + a; c.has(k) ? c.set(k, null) : c.set(k, [a, b]) }
  for (const e of c.values()) if (e) { const [a, b] = e; inner.push(b, a, a + N, b, a + N, b + N) }
}
const ins = new Float32Array(N * 6); ins.fill(1, N * 3)      // 內層標記
const attrs = { position: pos, normal: nrm, aRest: rst, aRestN: rsn, aIn: ins }
const mk = ix => { const g = new THREE.BufferGeometry(); for (const k in B) g.setAttribute(k, B[k]); g.setIndex(ix); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 300); return g }
const B = Object.fromEntries(Object.entries(attrs).map(([k, v]) => [k, new THREE.BufferAttribute(v, 3)]))
B.position.setUsage(THREE.DynamicDrawUsage); B.normal.setUsage(THREE.DynamicDrawUsage)
const gAll = mk([...idx, ...inner]), gOut = mk(idx)

function wool(shell) {
  const m = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 1, sheen: 0.25, sheenColor: '#fff4ea', sheenRoughness: 0.7 })
  m.onBeforeCompile = s => {
    s.uniforms.uS = { value: shell }
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aRest,aRestN;varying vec3 vR,vRN;uniform float uS;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vR=aRest;vRN=aRestN;
        float len=.18+.5*(1.-smoothstep(-3.6,-3.0,aRest.x));
        transformed+=objectNormal*len*uS; transformed.y-=len*uS*uS*.35;`)
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vR,vRN;uniform float uS;
      float h3(vec3 p){p=fract(p*vec3(.1031,.11369,.13787));p+=dot(p,p.yzx+19.19);return fract((p.x+p.y)*p.z);}
      // 平針：每一針是一個 V
      float knit(vec2 q){ vec2 c=vec2(q.x/.72,q.y/.54); float fx=fract(c.x)-.5; float s=fract(c.y-abs(fx)*1.1)-.5;
        float strand=sqrt(max(0.,1.-4.*s*s)); float lobe=sqrt(max(0.,1.-pow(abs(abs(fx)-.25)*4.,2.))); return strand*lobe; }
      float knitAll(){ vec3 w=pow(abs(vRN),vec3(4.));w/=w.x+w.y+w.z; return knit(vR.yx)*w.z+knit(vR.zx)*w.y+knit(vR.yz)*w.x; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float kh=knitAll();
        float trim=1.-smoothstep(-3.4,-3.1,vR.x);
        float red=max(step(abs(vR.x+2.45),.24),step(abs(vR.x+1.45),.24))*(1.-trim);
        vec3 wc=mix(vec3(.84,.79,.74),vec3(.60,.035,.05),red);
        diffuseColor.rgb=wc*mix(mix(.5,1.08,kh),1.,trim);
        if(uS>0.){ vec3 g=vR*mix(9.,6.5,trim); vec3 c=floor(g),f=fract(g)-.5; float r=h3(c+3.7);
          if(r<.25+uS*.6||length(f)>.62*(1.-uS*.75)) discard; diffuseColor.rgb=wc*(.85+.3*uS); }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if(uS==0.){ float H=kh*.0013*(1.-trim); vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition);
          float hx=dFdx(H),hy=dFdy(H); vec3 r1=cross(sy,normal),r2=cross(normal,sx); float dt=dot(sx,r1);
          normal=normalize(abs(dt)*normal-sign(dt)*(hx*r1+hy*r2)); }`)
  }
  m.customProgramCacheKey = () => 'wool'
  return m
}
// 卡通版：照角色 MToon 的參數（硬色階、偏藍的陰影色、0.8 mm 深紅褐描線）
const SHADE = 'vec3(.81,.84,.97)'
function toonize(m, knitLines) {
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aRest,aRestN,aIn;varying vec3 vR,vRN;varying float vIn;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvR=aRest;vRN=aRestN;vIn=aIn.x;')
    s.fragmentShader = s.fragmentShader.replace('#include <gradientmap_pars_fragment>', `
      float gSh = 1.;
      vec3 getGradientIrradiance(vec3 n, vec3 l){ float d=dot(n,l); return mix(${SHADE}, vec3(1.), smoothstep(.22, .3, d) * smoothstep(.35, .65, gSh)); }`)
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace(/directLight\.color \*= \( directLight\.visible && receiveShadow \) \?/g, 'gSh = ( directLight.visible && receiveShadow ) ?'))
      .replace('#include <common>', `#include <common>
      varying vec3 vR,vRN;varying float vIn;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float trim=1.-smoothstep(-2.75,-2.7,vR.x);
        float red=max(step(abs(vR.x+2.1),.24),step(abs(vR.x+1.2),.24));
        vec3 wc=mix(mix(vec3(.97,.93,.86),vec3(1.,.985,.95),trim),vec3(.80,.10,.13),red);
        ${knitLines ? `
        // 麻花：每股的邊緣畫線，被別股蓋住的地方不畫
        float face=smoothstep(.55,.9,abs(vRN.z))*smoothstep(.6,1.6,vR.x)*(1.-smoothstep(12.2,14.,vR.x)), ink=0.;
        float hk[3]; float ck[3];
        for(int k=0;k<3;k++){ float ph=vR.x*1.15+float(k)*2.094; ck[k]=(vR.y-.1-sin(ph))/.56; hk[k]=sqrt(max(0.,1.-ck[k]*ck[k]))*(.72+.28*cos(2.*ph)); }
        for(int k=0;k<3;k++){ float o=max(hk[(k+1)%3],hk[(k+2)%3]); float e=abs(abs(ck[k])-.92); ink=max(ink,(1.-smoothstep(.0,1.5*fwidth(ck[k])+.02,e))*step(o,hk[k]+.25)); }
        ink*=face;
        // 袖口羅紋
        float rib=(1.-smoothstep(-.6,0.,vR.x))*step(-2.6,vR.x)*(1.-red);
        float ra=atan(vR.z,vR.y)*16./6.2832; float rf=abs(fract(ra)-.5); ink=max(ink,rib*(1.-smoothstep(.0,2.*fwidth(ra)+.03,rf-.0))*.8);
        wc=mix(mix(wc,vec3(.62,.50,.47),ink),vec3(.66,.55,.52),step(.5,vIn));` : ''}
        diffuseColor.rgb=wc;`)
  }
  m.customProgramCacheKey = () => 'toon' + knitLines
  return m
}
const outlineMat = new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { uW: { value: .08 } },
  vertexShader: 'attribute vec3 aRest;varying float vX;uniform float uW;void main(){ vX=aRest.x; gl_Position=projectionMatrix*modelViewMatrix*vec4(position+normal*uW,1.); }',
  fragmentShader: 'varying float vX;void main(){ if(vX<-3.5) discard; gl_FragColor=vec4(.20,.075,.09,1.); }' })
const mitten = new THREE.Mesh(gAll, TOON ? toonize(new THREE.MeshToonMaterial(), true) : wool(0)); mitten.castShadow = mitten.receiveShadow = true; scene.add(mitten)
const fur = []
const line = new THREE.Mesh(gOut, outlineMat); line.frustumCulled = false; line.visible = TOON; scene.add(line)
for (let i = 1; i <= (TOON ? 0 : 7); i++) { const f = new THREE.Mesh(gOut, wool(i / 7)); f.receiveShadow = true; fur.push(f); scene.add(f) }
for (const m of [mitten, ...fur]) m.frustumCulled = false

// 計算網格檢視
const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(sim.nCloth * 3), 3).setUsage(THREE.DynamicDrawUsage)); wg.setIndex(sim.edges)
const wire = new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: '#12505f' })); wire.frustumCulled = false; wire.visible = false; scene.add(wire)

// 毛球與繩
const red = TOON ? toonize(new THREE.MeshToonMaterial(), false) : new THREE.MeshStandardMaterial({ color: '#b01a26', roughness: 1 })
if (TOON) red.onBeforeCompile = (f => s => { f(s); s.fragmentShader = s.fragmentShader.replace('diffuseColor.rgb=wc;', 'diffuseColor.rgb=vec3(.80,.10,.13);') })(red.onBeforeCompile)
const redLine = new THREE.MeshBasicMaterial({ color: '#33131a', side: THREE.BackSide })
const bumpy = r => { const g = new THREE.IcosahedronGeometry(1, 5), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(P, i).normalize(), k = 1 + .1 * Math.max(0, Math.sin(v.x * 8) * Math.sin(v.y * 8 + 1) * Math.sin(v.z * 8 + 2) * 2.5); P.setXYZ(i, v.x * r * k, v.y * r * k, v.z * r * k) } g.computeVertexNormals(); return g }
const hairs = (() => { const g = new THREE.ConeGeometry(.045, 1, 4, 1, true); g.translate(0, .5, 0); return g })()
const poms = sim.pom.map(r => {
  const G = new THREE.Group(), core = new THREE.Mesh(TOON ? bumpy(.78) : new THREE.SphereGeometry(.6, 20, 14), red), n = TOON ? 0 : 900
  if (TOON) { const o = new THREE.Mesh(bumpy(.86), redLine); G.add(o) }
  const im = new THREE.InstancedMesh(hairs, red, n), q = new THREE.Quaternion(), M = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0)
  for (let i = 0; i < n; i++) { const y = 1 - 2 * (i + .5) / n, a = i * 2.39996, s = Math.sqrt(1 - y * y), d = new THREE.Vector3(Math.cos(a) * s, y, Math.sin(a) * s); q.setFromUnitVectors(up, d); M.compose(new THREE.Vector3(), q, new THREE.Vector3(1, .72 + .12 * ((i * 7919 % 101) / 101), 1)); im.setMatrixAt(i, M) }
  core.castShadow = im.receiveShadow = true; G.add(core, im)
  const strings = [0, 1, 2, 3, 4].map(() => { const c = new THREE.Mesh(new THREE.CapsuleGeometry(.11, 1, 4, 8), red); c.castShadow = true; scene.add(c); return c })
  scene.add(G); return { r, G, strings }
})

  // 左手那隻：同一個形狀鏡像後跟著左手走，不做模擬（手一直撐在桌上）
  const ch = sim.ch, left = TOON && (() => {
    const lp = new Float32Array(N * 6), ln = new Float32Array(N * 6), gB = {}, lm = new Float32Array(N * 3), lr = new Float32Array(N * 3), src = new Float64Array(sim.nCloth * 3)
    for (const k in B) gB[k] = B[k]; gB.position = new THREE.BufferAttribute(lp, 3); gB.normal = new THREE.BufferAttribute(ln, 3)
    const geo = ix => { const g = new THREE.BufferGeometry(); for (const k in gB) g.setAttribute(k, gB[k]); const f = [...ix]; for (let i = 0; i < f.length; i += 3) [f[i], f[i + 1]] = [f[i + 1], f[i]]; g.setIndex(f); return g }
    const m = new THREE.Mesh(geo([...idx, ...inner]), mitten.material), o = new THREE.Mesh(geo(idx), outlineMat); m.castShadow = m.receiveShadow = true
    const balls = [0, 1].map(() => { const G = new THREE.Group(), c = new THREE.Mesh(bumpy(.78), red); c.castShadow = true; G.add(c, new THREE.Mesh(bumpy(.86), redLine)); const s = new THREE.Mesh(new THREE.CapsuleGeometry(.11, 1, 4, 8), red); scene.add(G, s); return { G, s } })
    for (const q of [m, o]) { q.frustumCulled = false; scene.add(q) }
    const e = new THREE.Vector3(), last = new THREE.Vector3(9, 9, 9), v = new THREE.Vector3(), q0 = new THREE.Quaternion(), qb = new THREE.Quaternion(), qq = new THREE.Quaternion(), X = new THREE.Vector3(-1, 0, 0)
    const bake = () => {
      const F = ch.leftFrame(), h = n => ch.vrm.humanoid.getNormalizedBoneNode('left' + n).getWorldPosition(new THREE.Vector3()).multiplyScalar(100)
      const wrist = h('Hand'), dir = h('LowerArm').sub(wrist).normalize(), inv = F.clone().invert(); e.copy(dir).add(wrist).applyMatrix4(inv).normalize()
      const P = v.clone().setFromMatrixPosition(F).add(dir.clone().multiplyScalar(5)); P.y += ch.curl; if (P.distanceTo(last) < .02) return; last.copy(P); const cu = ch.curl * Math.PI / 180
      qb.setFromUnitVectors(X, e)
      for (let i = 0; i < sim.nCloth; i++) { v.fromArray(sim.rest, i * 3); { const u = cu * THREE.MathUtils.smoothstep(v.x, 5, 11.5) * (1 - THREE.MathUtils.smoothstep(v.y, 4, 5.5)), dx = v.x - 6.5, c = Math.cos(u), q = Math.sin(u), z = v.z; if (dx > -1.5) { v.x = 6.5 + dx * c + z * q; v.z = z * c - dx * q } } v.applyQuaternion(qq.copy(q0).slerp(qb, 1 - THREE.MathUtils.smoothstep(sim.rest[i * 3], -3, .8))).applyMatrix4(F); src[i * 3] = v.x; src[i * 3 + 1] = Math.max(v.y, 99 + .45 + sim.fat[i]); src[i * 3 + 2] = v.z }
      applyLevel(L1, src, a1); applyLevel(L2, a1, lm); vertexNormals(lm, L2.tris, lr)
      const H = sim.opt.thickness / 2
      for (let i = 0; i < N; i++) for (let a = 0; a < 3; a++) { const k = i * 3 + a, n = -lr[k]; lp[k] = lm[k] + n * (H + disp[i]); lp[k + N * 3] = lm[k] - n * H; ln[k] = n; ln[k + N * 3] = -n }
      gB.position.needsUpdate = gB.normal.needsUpdate = true
      const an = sim.pom[0][0] * 3
      balls.forEach(({ G, s }, k) => { A.fromArray(src, an); C.copy(A).add(v.set(1.6 + k * 1.5, 0, 1.2 - k * 1.3)); C.y = 99 + .8; G.position.copy(C); s.position.copy(A).add(C).multiplyScalar(.5); C.sub(A); s.scale.set(1, C.length(), 1); s.quaternion.setFromUnitVectors(UP, C.normalize()) })
    }
    return { bake }
  })()
  const guards = ch.hairGuards(5), guardZ = [-2.5, 1.5, 6, 10.5].map(c => { const l = []; for (let i = 0; i < sim.nCloth; i += 7) if (Math.abs(sim.rest[i * 3] - c) < 2.2) l.push(i); return l }); { const l = []; for (let i = 0; i < sim.nCloth; i += 3) if (sim.rest[i * 3 + 1] > 5) l.push(i); guardZ.push(l); guards[4].shape.radius = .032 }   // 最後一顆給拇指套

  ch.placeGuards = () => guards.forEach((g, k) => { A.set(0, 0, 0); for (const i of guardZ[k]) A.add(C.fromArray(sim.x, i * 3)); g.position.copy(A).multiplyScalar(.01 / guardZ[k].length) })

  function sync() {
    if (left) left.bake()
    const x = sim.x, H = sim.opt.thickness / 2
    applyLevel(L1, x, a1); applyLevel(L2, a1, mid); vertexNormals(mid, L2.tris, nor)
    for (let i = 0; i < N; i++) for (let a = 0; a < 3; a++) {
      const k = i * 3 + a, n = nor[k]; pos[k] = mid[k] + n * (H + disp[i]); pos[k + N * 3] = mid[k] - n * H; nrm[k] = n; nrm[k + N * 3] = -n
    }
    B.position.needsUpdate = B.normal.needsUpdate = true
    if (wire.visible) { const p = wg.attributes.position; for (let i = 0; i < sim.nCloth * 3; i++) p.array[i] = x[i]; p.needsUpdate = true }
    for (const { r, G, strings } of poms) {
      G.position.fromArray(x, r[5] * 3)
      strings.forEach((m, k) => { A.fromArray(x, r[k] * 3); C.fromArray(x, r[k + 1] * 3); m.position.copy(A).add(C).multiplyScalar(.5); C.sub(A); m.scale.set(1, C.length(), 1); m.quaternion.setFromUnitVectors(UP, C.normalize()) })
    }
  }
  /** 內層頂點（公分），給穿透測試用 */
  const innerPoints = () => { const H = sim.opt.thickness / 2; applyLevel(L1, sim.x, a1); applyLevel(L2, a1, mid); vertexNormals(mid, L2.tris, nor); const o = new Float32Array(N * 3); for (let k = 0; k < N * 3; k++) o[k] = mid[k] - nor[k] * H; return o }
  const showMesh = on => { wire.visible = on; mitten.visible = !on; line.visible = TOON && !on; fur.forEach(f => f.visible = !on) }
  return { root: scene, mitten, wire, sync, innerPoints, showMesh }
}
