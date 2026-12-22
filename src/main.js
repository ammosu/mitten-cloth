import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { Sim, handPose, clipPose, TABLE_Y, T } from './sim.js'
import { handSDF, surfaceNets } from './hand.js'
import { loopLevel, applyLevel, vertexNormals } from './mesh.js'

const manual = new URLSearchParams(location.search).has('shot')
const $ = id => document.getElementById(id)
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: manual })
renderer.setPixelRatio(manual ? 1 : Math.min(devicePixelRatio, 2))
renderer.shadowMap.enabled = true
renderer.toneMapping = THREE.NeutralToneMapping
document.body.prepend(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color('#cfd6dc')
const pm = new THREE.PMREMGenerator(renderer)
scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture
scene.environmentIntensity = 0.28
renderer.toneMappingExposure = 0.92
const cam = new THREE.PerspectiveCamera(27, 1, 1, 600)
const ctl = new OrbitControls(cam, renderer.domElement)
cam.position.set(2, 19, 70); ctl.target.set(-1, -3, 0); ctl.enableDamping = true
ctl.minDistance = 30; ctl.maxDistance = 160; ctl.maxPolarAngle = 1.62
const sun = new THREE.DirectionalLight('#ffe9d0', 2.5)
sun.position.set(-38, 40, 22); sun.target.position.set(6, -12, 0); sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.12; sun.shadow.radius = 5
Object.assign(sun.shadow.camera, { left: -50, right: 50, top: 40, bottom: -40, near: 1, far: 150 })
scene.add(sun, sun.target, new THREE.HemisphereLight('#eaf2ff', '#b08d6a', 0.35))

// 桌面
const table = new THREE.Mesh(new THREE.BoxGeometry(170, 3, 70), new THREE.MeshStandardMaterial({ color: '#c99f74', roughness: 0.62 }))
table.position.y = TABLE_Y - 1.5; table.receiveShadow = true
table.material.onBeforeCompile = s => {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP=position;')
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <color_fragment>', `
    float w=vP.z+sin(vP.x*.07)*1.6+sin(vP.x*.19+vP.z*.4)*.35;
    diffuseColor.rgb*=.94+.06*sin(w*5.)*sin(w*1.7+1.);`)
}
scene.add(table)

// 手：等值面就是碰撞面
const o4 = new Float64Array(4)
const hm = surfaceNets((x, y, z) => handSDF(x, y, z, o4), [-22, -5.5, -4], [18.5, 8.2, 4], 0.24)
const hp = [], hn = [], hi = []
for (const p of hm.pos) { const d = handSDF(...p, o4); for (let a = 0; a < 3; a++) p[a] -= d * o4[a + 1]; handSDF(...p, o4); hp.push(...p); hn.push(o4[1], o4[2], o4[3]) }
for (const [a, b, c, d] of hm.quads) hi.push(a, b, c, a, c, d)
const hg = new THREE.BufferGeometry()
hg.setAttribute('position', new THREE.Float32BufferAttribute(hp, 3)); hg.setAttribute('normal', new THREE.Float32BufferAttribute(hn, 3)); hg.setIndex(hi)
const hand = new THREE.Group()
const skin = new THREE.Mesh(hg, new THREE.MeshPhysicalMaterial({ color: '#f0bfa3', roughness: 0.55, sheen: 0.5, sheenColor: '#ff9c82', sheenRoughness: 0.5 }))
const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(3.7, 60, 8, 40), new THREE.MeshStandardMaterial({ color: '#a92c33', roughness: 0.9 }))
sleeve.rotation.z = Math.PI / 2; sleeve.position.x = -46
for (const m of [skin, sleeve]) { m.castShadow = m.receiveShadow = true; hand.add(m) }
scene.add(hand)

// 夾子
const clip = new THREE.Group(), jaws = []
const wood = new THREE.MeshStandardMaterial({ color: '#e0b883', roughness: 0.6 })
for (const s of [1, -1]) {
  const sh = new THREE.Shape()
  sh.moveTo(-5, 0); sh.lineTo(-4.6, .75); sh.lineTo(4.4, .95); sh.quadraticCurveTo(5, .9, 5, .4); sh.lineTo(4.6, 0.25); sh.lineTo(1, 0); sh.closePath()
  const g = new THREE.ExtrudeGeometry(sh, { depth: 1.5, bevelSize: .12, bevelThickness: .12, bevelSegments: 2 })
  g.translate(0, 0, -.75); g.rotateX(Math.PI / 2 * s)
  const m = new THREE.Mesh(g, wood); m.castShadow = m.receiveShadow = true; jaws.push(m); clip.add(m)
}
const spring = new THREE.Mesh(new THREE.TorusGeometry(1.15, .16, 10, 30), new THREE.MeshStandardMaterial({ color: '#b9bec4', metalness: 1, roughness: .3 }))
spring.rotation.y = Math.PI / 2; spring.position.x = .6; spring.castShadow = true; clip.add(spring)
scene.add(clip)

// 手套外觀：計算網格 → Loop 細分兩次 → 內外兩層＋收邊
const sim = new Sim()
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
  for (let k = 0; k < 3; k++) { const ph = x * 0.95 + k * 2.094, c = y - 0.4 - 1.25 * Math.sin(ph), w = .66, top = .72 + .28 * Math.cos(2 * ph); h = Math.max(h, Math.sqrt(Math.max(0, 1 - (c / w) ** 2)) * top) }
  disp[i] = .42 * h * face * sst(x, .2, 1.4) * (1 - sst(x, 14.5, 16.5))
  const rib = 1 - sst(x, -1.2, -.6), trim = 1 - sst(x, -4.5, -3.8)
  disp[i] += .09 * rib * (1 - trim) * (Math.cos(Math.atan2(z, y) * 18) + .4) + .34 * trim
}
const idx = [...L2.tris], inner = []
for (let t = 0; t < L2.tris.length; t += 3) inner.push(L2.tris[t] + N, L2.tris[t + 2] + N, L2.tris[t + 1] + N)
{ // 收邊
  const c = new Map(), T3 = L2.tris
  for (let t = 0; t < T3.length; t += 3) for (let i = 0; i < 3; i++) { const a = T3[t + i], b = T3[t + (i + 1) % 3], k = a < b ? a * N + b : b * N + a; c.has(k) ? c.set(k, null) : c.set(k, [a, b]) }
  for (const e of c.values()) if (e) { const [a, b] = e; inner.push(b, a, a + N, b, a + N, b + N) }
}
const attrs = { position: pos, normal: nrm, aRest: rst, aRestN: rsn }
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
        float len=.16+.5*(1.-smoothstep(-4.6,-3.9,aRest.x));
        transformed+=objectNormal*len*uS; transformed.y-=len*uS*uS*.35;`)
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vR,vRN;uniform float uS;
      float h3(vec3 p){p=fract(p*vec3(.1031,.11369,.13787));p+=dot(p,p.yzx+19.19);return fract((p.x+p.y)*p.z);}
      // 平針：每一針是一個 V
      float knit(vec2 q){ vec2 c=vec2(q.x/.62,q.y/.46); float fx=fract(c.x)-.5; float s=fract(c.y-abs(fx)*1.1)-.5;
        float strand=sqrt(max(0.,1.-4.*s*s)); float lobe=sqrt(max(0.,1.-pow(abs(abs(fx)-.25)*4.,2.))); return strand*lobe; }
      float knitAll(){ vec3 w=pow(abs(vRN),vec3(4.));w/=w.x+w.y+w.z; return knit(vR.yx)*w.z+knit(vR.zx)*w.y+knit(vR.yz)*w.x; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float kh=knitAll();
        float trim=1.-smoothstep(-4.4,-4.1,vR.x);
        float red=max(step(abs(vR.x+3.15),.3),step(abs(vR.x+1.95),.3))*(1.-trim);
        vec3 wc=mix(vec3(.84,.79,.74),vec3(.60,.035,.05),red);
        diffuseColor.rgb=wc*mix(mix(.5,1.08,kh),1.,trim);
        if(uS>0.){ vec3 g=vR*mix(9.,6.5,trim); vec3 c=floor(g),f=fract(g)-.5; float r=h3(c+3.7);
          if(r<.25+uS*.6||length(f)>.62*(1.-uS*.75)) discard; diffuseColor.rgb=wc*(.85+.3*uS); }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if(uS==0.){ float H=kh*.085*(1.-trim); vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition);
          float hx=dFdx(H),hy=dFdy(H); vec3 r1=cross(sy,normal),r2=cross(normal,sx); float dt=dot(sx,r1);
          normal=normalize(abs(dt)*normal-sign(dt)*(hx*r1+hy*r2)); }`)
  }
  m.customProgramCacheKey = () => 'wool'
  return m
}
const mitten = new THREE.Mesh(gAll, wool(0)); mitten.castShadow = mitten.receiveShadow = true; scene.add(mitten)
const fur = []
for (let i = 1; i <= 7; i++) { const f = new THREE.Mesh(gOut, wool(i / 7)); f.receiveShadow = true; fur.push(f); scene.add(f) }
for (const m of [mitten, ...fur]) m.frustumCulled = false

// 計算網格檢視
const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(sim.nCloth * 3), 3).setUsage(THREE.DynamicDrawUsage)); wg.setIndex(sim.edges)
const wire = new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: '#12505f' })); wire.frustumCulled = false; wire.visible = false; scene.add(wire)

// 毛球與繩
const red = new THREE.MeshStandardMaterial({ color: '#b01a26', roughness: 1 })
const hairs = (() => { const g = new THREE.ConeGeometry(.045, 1, 4, 1, true); g.translate(0, .5, 0); return g })()
const poms = sim.pom.map(r => {
  const G = new THREE.Group(), core = new THREE.Mesh(new THREE.SphereGeometry(.72, 20, 14), red), n = 900
  const im = new THREE.InstancedMesh(hairs, red, n), q = new THREE.Quaternion(), M = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0)
  for (let i = 0; i < n; i++) { const y = 1 - 2 * (i + .5) / n, a = i * 2.39996, s = Math.sqrt(1 - y * y), d = new THREE.Vector3(Math.cos(a) * s, y, Math.sin(a) * s); q.setFromUnitVectors(up, d); M.compose(new THREE.Vector3(), q, new THREE.Vector3(1, .88 + .14 * ((i * 7919 % 101) / 101), 1)); im.setMatrixAt(i, M) }
  core.castShadow = im.receiveShadow = true; G.add(core, im)
  const strings = [0, 1, 2, 3, 4].map(() => { const c = new THREE.Mesh(new THREE.CapsuleGeometry(.11, 1, 4, 8), red); c.castShadow = true; scene.add(c); return c })
  scene.add(G); return { r, G, strings }
})

const A = new THREE.Vector3(), C = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0)
// 自動運鏡：跟著動作走；使用者一動鏡頭就交給使用者
let auto = true
ctl.addEventListener('start', () => { auto = false })
const KEYS = [[0, 2, 17, 70, -1, -3, 0], [1.8, 2, 17, 70, -1, -3, 0], [3.2, 6, 14, 78, 3, -9, 0], [4.9, 10, 10, 72, 8, -10, 0], [6.9, 22, 10, 56, 21, -20, 0], [8.2, 25, 16, 42, 25, -23, 0]]
function autoCam() {
  const t = Math.min(sim.t, 8.2); let i = 0; while (i < KEYS.length - 2 && t > KEYS[i + 1][0]) i++
  const a = KEYS[i], b = KEYS[i + 1], u = THREE.MathUtils.smootherstep(t, a[0], b[0]), L = k => a[k] + (b[k] - a[k]) * u
  cam.position.set(L(1), L(2), L(3)); ctl.target.set(L(4), L(5), L(6)); cam.lookAt(ctl.target)
}
function sync() {
  if (auto) autoCam()
  const x = sim.x, H = sim.opt.thickness / 2
  applyLevel(L1, x, a1); applyLevel(L2, a1, mid); vertexNormals(mid, L2.tris, nor)
  for (let i = 0; i < N; i++) for (let a = 0; a < 3; a++) {
    const k = i * 3 + a, n = nor[k]; pos[k] = mid[k] + n * (H + disp[i]); pos[k + N * 3] = mid[k] - n * H; nrm[k] = n; nrm[k + N * 3] = -n
  }
  for (let i = 0; i < N; i++) if (pos[i * 3 + 1] < TABLE_Y + .02) pos[i * 3 + 1] = TABLE_Y + .02
  B.position.needsUpdate = B.normal.needsUpdate = true
  if (wire.visible) { const p = wg.attributes.position; for (let i = 0; i < sim.nCloth * 3; i++) p.array[i] = x[i]; p.needsUpdate = true }
  const h = handPose(sim.t), c = clipPose(sim.t)
  hand.position.set(h.x, h.y, 0); hand.rotation.z = h.a; hand.visible = h.x > -57
  clip.position.set(sim.tipX + 3.1 + c.x, .2 + c.y, 0)
  const gap = (sim.handClear ? .95 : 1.75) * c.grip + 2.5 * (1 - c.grip); jawGap += (gap - jawGap) * (manual ? .3 : .2)
  jaws.forEach((j, i) => { const s = i ? -1 : 1; j.position.z = s * .25; j.rotation.y = s * Math.atan2(jawGap - .25, 4.8) })
  for (const { r, G, strings } of poms) {
    G.position.fromArray(x, r[5] * 3)
    strings.forEach((m, k) => { A.fromArray(x, r[k] * 3); C.fromArray(x, r[k + 1] * 3); m.position.copy(A).add(C).multiplyScalar(.5); C.sub(A); m.scale.set(1, C.length(), 1); m.quaternion.setFromUnitVectors(UP, C.normalize()) })
  }
}
let jawGap = 2.5

// 滑鼠拉布
const ray = new THREE.Raycaster(), mp = new THREE.Vector2(), plane = new THREE.Plane(), hit = new THREE.Vector3()
const aim = e => { mp.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2); ray.setFromCamera(mp, cam) }
renderer.domElement.addEventListener('pointerdown', e => {
  aim(e); const r = ray.intersectObject(mitten)[0]; if (!r) return
  ctl.enabled = false; plane.setFromNormalAndCoplanarPoint(cam.getWorldDirection(A), r.point); sim.grab(r.point.toArray()); renderer.domElement.setPointerCapture(e.pointerId)
}, true)
addEventListener('pointermove', e => { if (!sim.drag) return; aim(e); if (ray.ray.intersectPlane(plane, hit)) { hit.y = Math.max(hit.y, TABLE_Y + .5); sim.drag.pos = hit.toArray() } })
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { sim.drag = null; ctl.enabled = true })

let slow = false, acc = 0, last = 0
$('replay').onclick = () => { sim.reset(); jawGap = 2.5; auto = true }
$('slow').onclick = e => { slow = !slow; e.currentTarget.setAttribute('aria-pressed', slow) }
$('mesh').onclick = e => { wire.visible = !wire.visible; mitten.visible = !wire.visible; fur.forEach(f => f.visible = !wire.visible); e.currentTarget.setAttribute('aria-pressed', wire.visible) }
$('thick').oninput = e => { sim.opt.thickness = +e.target.value; sim.asleep = false; sim.still = 0 }
function size() { renderer.setSize(innerWidth, innerHeight); cam.aspect = innerWidth / innerHeight; cam.fov = cam.aspect > 1.5 ? 27 : 2 * Math.atan(Math.tan(27 * Math.PI / 360) * 1.5 / cam.aspect) * 180 / Math.PI; cam.updateProjectionMatrix() }
addEventListener('resize', size); size()
function frame(now) {
  requestAnimationFrame(frame)
  acc = Math.min(acc + (now - last) / 1000 * (slow ? .25 : 1), .05); last = now
  let n = 0; while (acc >= 1 / 60 && n++ < 3) { sim.step(); acc -= 1 / 60 }
  if (!auto) ctl.update(); sync(); renderer.render(scene, cam)
}
ctl.update(); sync(); renderer.render(scene, cam)
if (manual) {
  document.body.classList.add('shot')
  window.__step = n => { for (let i = 0; i < n; i++) { sim.step(); sync() } renderer.render(scene, cam); return sim.t }
  window.__cam = (p, t) => { auto = false; cam.position.set(...p); ctl.target.set(...t); ctl.update() }
} else requestAnimationFrame(t => { last = t; frame(t) })
window.__sim = sim; window.__gl = renderer.getContext(); window.__READY__ = true
