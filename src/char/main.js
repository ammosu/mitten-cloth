import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { Character, TABLE, T } from './character.js'
import { Sim } from './cloth.js'
import { gloveView } from './glove-view.js'

/** 手套自己互穿：布料邊穿過別處三角形的次數（計算網格，忽略相鄰） */
function selfCross(sim) {
  const x = sim.x, tr = sim.mesh.tris, H = 1.2, g = new Map(), key = (a, b, c) => (a + 512) * 1048576 + (b + 512) * 1024 + c + 512; let hits = 0
  for (let t = 0; t < tr.length; t += 3) { const c = [0, 1, 2].map(a => Math.floor((x[tr[t] * 3 + a] + x[tr[t + 1] * 3 + a] + x[tr[t + 2] * 3 + a]) / 3 / H)), k = key(...c); g.has(k) ? g.get(k).push(t) : g.set(k, [t]) }
  for (let e = 0; e < sim.edges.length; e += 2) {
    const p = sim.edges[e], q = sim.edges[e + 1], P = [0, 1, 2].map(a => x[p * 3 + a]), d = [0, 1, 2].map(a => x[q * 3 + a] - P[a]), c = P.map((v, a) => Math.floor((v + d[a] / 2) / H))
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) for (const t of g.get(key(c[0] + i, c[1] + j, c[2] + k)) ?? []) {
      const a = tr[t], b = tr[t + 1], f = tr[t + 2]; if (a === p || a === q || b === p || b === q || f === p || f === q) continue
      const e1 = [0, 1, 2].map(m => x[b * 3 + m] - x[a * 3 + m]), e2 = [0, 1, 2].map(m => x[f * 3 + m] - x[a * 3 + m]), X = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], D = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2]
      const h = X(d, e2), det = D(e1, h); if (Math.abs(det) < 1e-9) continue
      const s = P.map((v, m) => v - x[a * 3 + m]), u = D(s, h) / det, w = X(s, e1), v = D(d, w) / det, l = D(e2, w) / det; if (u >= 0 && v >= 0 && u + v <= 1 && l >= 0 && l <= 1) hits++
    }
  }
  return hits
}
const manual = new URLSearchParams(location.search).has('shot'), $ = id => document.getElementById(id)
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: manual })
renderer.setPixelRatio(manual ? 1 : Math.min(devicePixelRatio, 2)); renderer.shadowMap.enabled = true
document.body.prepend(renderer.domElement)
const scene = new THREE.Scene()
const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = .2
{ // 柔焦的室內背景
  const c = document.createElement('canvas'); c.width = 512; c.height = 288; const g = c.getContext('2d'), l = g.createLinearGradient(0, 0, 0, 288)
  l.addColorStop(0, '#b9c4cb'); l.addColorStop(1, '#d9d8d2'); g.fillStyle = l; g.fillRect(0, 0, 512, 288); g.filter = 'blur(16px)'
  g.fillStyle = '#eef2f1'; g.fillRect(300, 20, 150, 150); g.fillStyle = '#9fb0b8'; g.fillRect(366, 10, 12, 170); g.fillStyle = '#8fa0a8'; g.fillRect(20, 60, 90, 260); g.fillStyle = '#c8b79f'; g.fillRect(130, 170, 90, 120)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; scene.background = t
}
const cam = new THREE.PerspectiveCamera(22, 1, .05, 20), ctl = new OrbitControls(cam, renderer.domElement)
ctl.enableDamping = true; ctl.minDistance = .5; ctl.maxDistance = 3; ctl.maxPolarAngle = 1.7
const sun = new THREE.DirectionalLight('#fff3e6', 2.7); sun.position.set(-.9, 2.5, 1.9); sun.target.position.set(0, 1.15, .1); sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0004; sun.shadow.normalBias = .004; sun.shadow.radius = 4
Object.assign(sun.shadow.camera, { left: -.6, right: .6, top: .6, bottom: -.6, near: .3, far: 4 }); scene.add(sun, sun.target, new THREE.HemisphereLight('#e9f1ff', '#c4a88c', .75))
const table = new THREE.Mesh(new THREE.BoxGeometry(2.4, .03, .5), new THREE.MeshStandardMaterial({ color: '#c79b6e', roughness: .6 }))
table.position.set(0, TABLE.y / 100 - .015, TABLE.z / 100 + .25); table.receiveShadow = table.castShadow = true; scene.add(table)

const ch = await Character.load(window.VRM_URL)
scene.add(ch.vrm.scene)
const sim = new Sim(ch), view = gloveView(sim); scene.add(view.root)

let auto = true; ctl.addEventListener('start', () => { auto = false })
const KEYS = [[0, 0, 1.34, 1.86, .01, 1.235], [1.1, -.04, 1.37, 1.66, 0, 1.25], [2.05, -.04, 1.36, 1.62, .01, 1.25], [2.9, -.04, 1.37, 1.72, .01, 1.24], [4.7, -.03, 1.4, 1.68, .01, 1.235], [6.7, .01, 1.58, 1.68, .015, 1.205], [8.2, .04, 1.62, 1.78, .02, 1.225]]
function camera() {
  const t = Math.min(sim.t, 8.2); let i = 0; while (i < KEYS.length - 2 && t > KEYS[i + 1][0]) i++
  const a = KEYS[i], b = KEYS[i + 1], u = THREE.MathUtils.smootherstep(t, a[0], b[0]), L = k => a[k] + (b[k] - a[k]) * u
  cam.position.set(L(1), L(2), L(3) + .1); ctl.target.set(L(4), L(5), .06); cam.lookAt(ctl.target)
}
const draw = () => { auto ? camera() : ctl.update(); view.sync(); renderer.render(scene, cam) }

const ray = new THREE.Raycaster(), mp = new THREE.Vector2(), plane = new THREE.Plane(), hit = new THREE.Vector3(), A = new THREE.Vector3()
const aim = e => { mp.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2); ray.setFromCamera(mp, cam) }
renderer.domElement.addEventListener('pointerdown', e => {
  aim(e); const r = ray.intersectObject(view.mitten)[0]; if (!r) return
  ctl.enabled = false; plane.setFromNormalAndCoplanarPoint(cam.getWorldDirection(A), r.point); sim.grab(r.point.multiplyScalar(100).toArray()); renderer.domElement.setPointerCapture(e.pointerId)
}, true)
addEventListener('pointermove', e => { if (!sim.drag) return; aim(e); if (ray.ray.intersectPlane(plane, hit)) { hit.multiplyScalar(100); if (hit.z > TABLE.z) hit.y = Math.max(hit.y, TABLE.y + .5); sim.drag.pos = hit.toArray() } })
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { sim.drag = null; ctl.enabled = true })
let cost = 0, slow = false, acc = 0, last = 0        // cost：每格模擬毫秒，太慢就一次畫面只算一格（變慢動作而不是卡頓）
$('replay').onclick = () => { sim.reset(); auto = true }
$('slow').onclick = e => { slow = !slow; e.currentTarget.setAttribute('aria-pressed', slow) }
$('mesh').onclick = e => { const on = !view.wire.visible; view.showMesh(on); e.currentTarget.setAttribute('aria-pressed', on) }
$('stiff').oninput = e => { sim.opt.shape = +e.target.value; sim.asleep = false; sim.still = 0 }
$('thick').oninput = e => { sim.opt.thickness = +e.target.value; sim.asleep = false; sim.still = 0 }
function size() { renderer.setSize(innerWidth, innerHeight); cam.aspect = innerWidth / innerHeight; cam.fov = cam.aspect > 1.4 ? 22 : 2 * Math.atan(Math.tan(11 * Math.PI / 180) * 1.4 / cam.aspect) * 180 / Math.PI; cam.updateProjectionMatrix() }
addEventListener('resize', size); size(); draw()
function frame(now) { requestAnimationFrame(frame); acc = Math.min(acc + (now - last) / 1000 * (slow ? .25 : 1), .05); last = now; let n = 0; while (acc >= 1 / 60 && n++ < (cost > 11 ? 1 : 3)) { const t0 = performance.now(); sim.step(); cost += (performance.now() - t0 - cost) * .05; acc -= 1 / 60 } draw() }
if (manual) {
  document.body.classList.add('shot')
  { const k = new URLSearchParams(location.search).get('shape'); if (k !== null) sim.opt.shape = +k }
  window.__step = n => { for (let i = 0; i < n; i++) sim.step(); draw(); return sim.t }
  window.__cam = (p, t) => { auto = false; cam.position.set(...p); ctl.target.set(...t); ctl.update() }
  // 全程量測：手套內層對碰撞體、真實皮膚頂點凸出碰撞體多少
  window.__measure = (thickness = .75, shape = .035) => {
    sim.opt.thickness = thickness; sim.opt.shape = shape; sim.reset()
    const o = new Float64Array(7), col = sim.col, r = { 計算點: sim.nCloth, 內層最近mm: 1e9, 於: 0, 穿入次數: 0, 皮膚凸出mm: -1e9, 凸出於: 0, 最大拉伸: 0, 拉伸於: 0, 離身體mm: 1e9, 手離桌mm: 1e9, 離左手mm: 1e9, 右腕最大: 0, 左腕最大: 0, 自穿次數: 0, 自穿於: '', NaN: false, ms: 0, 最慢ms: 0 }, R = sim.rest, x = sim.x; let N = 0
    while (sim.t < T.end) {
      const t0 = performance.now(); sim.step(); const dt = performance.now() - t0; N++; r.ms += dt; if (N > 20) r.最慢ms = Math.max(r.最慢ms, dt)
      if (x.some(Number.isNaN)) { r.NaN = true; break }
      if (N % 2) continue
      if (N % 12 === 0) { const h = selfCross(sim); if (h) { r.自穿次數 += h; r.自穿於 += `${sim.t.toFixed(1)}:${h} ` } }
      { const w = ch.wrist('right'); if (w > r.右腕最大) { r.右腕最大 = w; r.右腕於 = sim.t } if (N % 24 === 0) (r.右腕歷程 ??= []).push(Math.round(w)); r.右腕結尾 = w; r.左腕最大 = Math.max(r.左腕最大, ch.wrist('left')) }
      for (let i = 0; i < sim.nCloth; i++) { const d = col.sdf(col.body, x[i * 3], x[i * 3 + 1], x[i * 3 + 2], o) * 10; if (d < r.離身體mm) r.離身體mm = d }
      if (!sim.handClear || (sim.t > T.hover && sim.t < T.back)) {
        const P = view.innerPoints(); let m = 1e9; for (let i = 0; i < P.length; i += 3) { const d = col.sdf(col.hand, P[i], P[i + 1], P[i + 2], o); if (d < m) m = d; if (d < 0) r.穿入次數++ } if (m * 10 < r.內層最近mm) { r.內層最近mm = m * 10; r.於 = sim.t }
        if (N % 12 === 0 && sim.t < T.rel + .6) for (const q of ch.glovePts()) { const d = col.sdf(col.hand, ...q, o) * 10; if (d > r.皮膚凸出mm) { r.皮膚凸出mm = d; r.凸出於 = sim.t; r.凸出點 = q.map(v => +v.toFixed(1)) } }
      }
      if (sim.t > T.carry && N % 16 === 0) for (const q of ch.leftPts()) for (let i = 0; i < sim.nCloth; i += 3) r.離左手mm = Math.min(r.離左手mm, Math.hypot(x[i * 3] - q[0], x[i * 3 + 1] - q[1], x[i * 3 + 2] - q[2]) * 10)
      if (N % 24 === 0) for (const q of [...ch.glovePts(), ...ch.leftPts(), ...ch.handPts()]) if (q[2] > TABLE.z) r.手離桌mm = Math.min(r.手離桌mm, (q[1] - TABLE.y) * 10)
      for (let i = 0; i < sim.edges.length; i += 2) { const p = sim.edges[i] * 3, q = sim.edges[i + 1] * 3, l = Math.hypot(x[p] - x[q], x[p + 1] - x[q + 1], x[p + 2] - x[q + 2]) / Math.hypot(R[p] - R[q], R[p + 1] - R[q + 1], R[p + 2] - R[q + 2]); if (l > r.最大拉伸) { r.最大拉伸 = l; r.拉伸於 = sim.t } }
    }
    r.ms /= N; let lo = 1e9, hi = -1e9; const c = [0, 0, 0]; for (let i = 0; i < sim.nCloth; i++) { lo = Math.min(lo, x[i * 3 + 1]); hi = Math.max(hi, x[i * 3 + 1]); for (let a = 0; a < 3; a++) c[a] += x[i * 3 + a] / sim.nCloth }
    Object.assign(r, { 手已離開: sim.handClear, 休眠: sim.asleep, 捏住點數: sim.pinned, 捏合誤差: ch.pinchPose.cost.map(v => +v.toFixed(2)).join('/'), 離桌cm: lo - TABLE.y, 高cm: hi - TABLE.y, 中心: c.map(v => +v.toFixed(1)).join(' ') })
    r.右腕歷程 = r.右腕歷程.join(' ')
    for (const k in r) if (typeof r[k] === 'number') r[k] = +r[k].toFixed(2)
    return r
  }
} else requestAnimationFrame(t => { last = t; frame(t) })
draw(); await new Promise(r => setTimeout(r, 200)); draw()
window.__view = view; window.__screen = q => { A.fromArray(q).multiplyScalar(.01).project(cam); return [(A.x + 1) / 2 * innerWidth, (1 - A.y) / 2 * innerHeight] }
window.__inner = view.innerPoints; window.__sim = sim; window.__ch = ch; window.__gl = renderer.getContext(); window.__READY__ = true
