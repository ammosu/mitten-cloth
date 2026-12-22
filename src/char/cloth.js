// 角色版 XPBD 布料：碰撞對象是跟著骨架動的膠囊。單位 cm、秒。
import * as THREE from 'three'
import { buildMitten, ek } from '../mesh.js'
import { T, TABLE, ss } from './character.js'

export const FPS = 60, SUB = +(new URLSearchParams(location.search).get('sub') ?? 14)
const TABLE_Y = TABLE.y
const CLEAR = 0.68, CUFF = -4.3
const DT = 1 / FPS / SUB
export class Sim {
  constructor(ch, opt = {}) {
    this.opt = { thickness: 0.75, muHand: 0.1, muTable: 0.9, bend: 7e-6, shape: 0.035, ...opt }
    this.ch = ch; this.col = ch.collider; ch.reset()
    // 以戴著時的手形（手的本地座標）長出連指手套
    const inv = ch.handFrame().invert(), v = new THREE.Vector3()
    const caps = this.col.caps.slice(this.col.hand.from, this.col.hand.to).map(c => ({ a: v.set(...c.a).applyMatrix4(inv).toArray(), b: v.set(...c.b).applyMatrix4(inv).toArray(), ra: c.ra, rb: c.rb }))
    caps[0].a = [-14, 0, 0]; caps[0].b = [-.5, 0, 0]; caps[0].ra = caps[0].rb   // 以直手腕生成，袖口才會是正圓；開始時再彎上去
    const ext = (c, d, r) => { const u = c.b.map((q, i) => q - c.a[i]), l = Math.hypot(...u); c.b = c.b.map((q, i) => q + u[i] / l * d); c.rb += r }
    ext(caps[7], .7, .12); for (const i of [10, 13, 16, 19]) ext(caps[i], 1.5, .1)
    const K = i => i < 1 ? 1 : i < 5 ? 1.5 : i < 8 ? .8 : 1.3
    const order = [0, 1, 2, 3, 4, ...caps.keys()].filter((q, i, l) => l.indexOf(q) === i).sort((p, q) => (p >= 5 && p < 8) - (q >= 5 && q < 8))
    const sdf = (x, y, z) => {
      let d = 1e3
      for (const i of order) { const c = caps[i], u = [c.b[0] - c.a[0], c.b[1] - c.a[1], c.b[2] - c.a[2]], p = [x - c.a[0], y - c.a[1], z - c.a[2]]
        const t = Math.min(1, Math.max(0, (p[0] * u[0] + p[1] * u[1] + p[2] * u[2]) / (u[0] ** 2 + u[1] ** 2 + u[2] ** 2)))
        const e = Math.hypot(p[0] - u[0] * t, p[1] - u[1] * t, p[2] - u[2] * t) - c.ra - (c.rb - c.ra) * t, k = K(i), h = Math.min(1, Math.max(0, .5 + .5 * (d - e) / k))
        d += (e - d) * h - k * h * (1 - h) }
      return d
    }
    const M = this.mesh = buildMitten(0.62, sdf, [-7, -7], [20, 14, 6], CUFF, CLEAR)
    this.nCloth = M.pos.length
    this.pom = []
    const pos = M.pos.map(p => p.slice())
    const anchor = near(pos, [-1.9, -1.2, 3], this.nCloth)
    for (let s = 0; s < 2; s++) {
      const ids = [anchor]
      for (let k = 1; k <= 5; k++) { ids.push(pos.length); const a = M.pos[anchor]; pos.push([a[0] - 0.45 * k * (s ? 1 : .8), a[1] + (s - .5) * .3 * k, a[2] + .9]) }
      this.pom.push(ids)
    }
    const n = this.n = pos.length
    this.rest = Float64Array.from(pos.flat())      // 手的本地座標
    this.x = new Float64Array(n * 3); this.p = new Float64Array(n * 3); this.v = new Float64Array(n * 3)
    this.rad = new Float64Array(n); for (const r of this.pom) this.rad[r[5]] = 0.8
    this.fat = new Float64Array(n); for (let i = 0; i < this.nCloth; i++) this.fat[i] = .75 * Math.sqrt(Math.max(0, 1 - ((this.rest[i * 3] + 3.4) / .78) ** 2))   // 袖口捲邊的厚度，桌面與身體要讓開
    this.#constraints()
    // 會進嘴裡的一小塊，咬力由尖端往外漸減
    let mx = -1e9, my = 0; for (let i = 0; i < this.nCloth; i++) if (this.rest[i * 3] > mx) { mx = this.rest[i * 3]; my = this.rest[i * 3 + 1] }
    this.tip = []; this.inMouth = new Uint8Array(n)
    for (let i = 0; i < this.nCloth; i++) {
      const w = 1 - ss(0.8, 2.9, Math.hypot(mx - this.rest[i * 3], this.rest[i * 3 + 1] - my))
      if (w > 0.01) { this.tip.push({ i, w: w * w, o: [0, 0, 0] }); this.inMouth[i] = 1 }
    }
    // 形狀記憶：沿長度重疊的幾段，各自做 shape matching（段內回彈、段間可彎）
    this.zones = [-3, 1.5, 6, 10.5, 15].map(c => {
      const id = [], w = []; for (let i = 0; i < this.nCloth; i++) { const u = Math.abs(this.rest[i * 3] - c) / 6; if (u < 1) { id.push(i); w.push((1 - u * u) ** 2) } }
      const W = w.reduce((a, b) => a + b), m = [0, 1, 2].map(a => id.reduce((s, i, k) => s + this.rest[i * 3 + a] * w[k], 0) / W)
      return { id: Uint32Array.from(id), w: Float64Array.from(w), W, r: Float64Array.from(id.flatMap(i => [0, 1, 2].map(a => this.rest[i * 3 + a] - m[a]))), q: [0, 0, 0, 1] }
    })
    this.reset()
  }
  reset() {
    this.ch.grabAt = null; this.pin = []; this.pinGrip = 0; this.ch.reset()
    const F = this.ch.handFrame(), v = new THREE.Vector3(), c0 = this.col.p1, w = new THREE.Vector3(c0[0] - c0[3], c0[1] - c0[4], c0[2] - c0[5]).normalize()
    const bend = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(-1, 0, 0), w.transformDirection(F.clone().invert())), q0 = new THREE.Quaternion(), q = new THREE.Quaternion()
    for (let i = 0; i < this.n; i++) v.fromArray(this.rest, i * 3).applyQuaternion(q.copy(q0).slerp(bend, 1 - ss(-3, .8, this.rest[i * 3]))).applyMatrix4(F).toArray(this.x, i * 3)
    this.p.set(this.x); this.v.fill(0); this.bit = false; this.pinch = 1
    for (const z of this.zones) { const q = new THREE.Quaternion().setFromRotationMatrix(F); z.q = [q.x, q.y, q.z, q.w] }
    this.t = 0; this.frame = 0; this.still = 0; this.asleep = false; this.pairs = []; this.handClear = false; this.drag = null; this.clearFor = 0
    for (let i = 0; i < 10; i++) this.step()          // 開場前先讓布安定
    this.t = 0; this.frame = 0; this.v.fill(0)
  }
  #constraints() {
    const R = this.rest, quads = this.mesh.quads, seen = new Set(), A = [], B = [], L = [], C = [], K = []
    const add = (a, b, c, comp) => {
      const k = ek(a, b); if (seen.has(k)) return; seen.add(k)
      A.push(a); B.push(b); L.push(Math.hypot(R[a * 3] - R[b * 3], R[a * 3 + 1] - R[b * 3 + 1], R[a * 3 + 2] - R[b * 3 + 2])); C.push(comp || c); K.push(c)
    }
    this.edges = []
    const opp = new Map()
    for (const q of quads) {
      for (let i = 0; i < 4; i++) {
        const a = q[i], b = q[(i + 1) % 4], k = ek(a, b)
        const x = (R[a * 3] + R[b * 3]) / 2, ax = Math.abs(R[a * 3] - R[b * 3])
        // 腕部繞圈方向放軟（羅紋彈性），其餘拉伸硬、壓縮軟
        const ring = ax < 0.3 ? 1 - ss(-1.6, 2.4, x) : 0
        const c = 8e-7 * (1 - ring) + 1.1e-5 * ring
        if (!seen.has(k)) this.edges.push(a, b)
        add(a, b, c, c * 6)
        if (!opp.has(k)) opp.set(k, [])
        opp.get(k).push([q[(i + 3) % 4], q[(i + 2) % 4], a, b])
      }
      add(q[0], q[2], 8e-6, 2e-5); add(q[1], q[3], 8e-6, 2e-5)
    }
    // 彎曲：隔一格的兩點距離
    for (const l of opp.values()) if (l.length === 2) {
      const [p, q] = l, m = p[2] === q[3] ? [q[1], q[0]] : [q[0], q[1]]
      add(p[0], m[0], this.opt.bend ?? 2.2e-5); add(p[1], m[1], this.opt.bend ?? 2.2e-5)
    }
    for (const r of this.pom) for (let k = 1; k < 6; k++) add(r[k - 1], r[k], 1e-7)
    // 固定亂序，減少 Gauss-Seidel 的方向偏差
    const o = A.map((_, i) => i); let s = 7
    for (let i = o.length - 1; i > 0; i--) { s = (s * 16807) % 2147483647; const j = s % (i + 1);[o[i], o[j]] = [o[j], o[i]] }
    this.cA = Uint32Array.from(o, i => A[i]); this.cB = Uint32Array.from(o, i => B[i])
    this.cL = Float64Array.from(o, i => L[i]); this.cS = Float64Array.from(o, i => K[i] / DT / DT); this.cC = Float64Array.from(o, i => C[i] / DT / DT)
  }
  /** 自碰撞候選：每格建一次空間雜湊，子步重複使用 */
  #broad() {
    const { x, rest } = this, n = this.nCloth, H = 1.1, map = new Map(), P = this.pairs = []
    const key = (i, j, k) => (i + 512) * 1048576 + (j + 512) * 1024 + (k + 512)
    for (let i = 0; i < n; i++) {
      const a = Math.floor(x[i * 3] / H), b = Math.floor(x[i * 3 + 1] / H), c = Math.floor(x[i * 3 + 2] / H)
      for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) for (let w = -1; w < 2; w++) {
        const l = map.get(key(a + u, b + v, c + w)); if (!l) continue
        for (const j of l) {
          const d = (x[i * 3] - x[j * 3]) ** 2 + (x[i * 3 + 1] - x[j * 3 + 1]) ** 2 + (x[i * 3 + 2] - x[j * 3 + 2]) ** 2
          if (d > 1.3) continue
          const r = (rest[i * 3] - rest[j * 3]) ** 2 + (rest[i * 3 + 1] - rest[j * 3 + 1]) ** 2 + (rest[i * 3 + 2] - rest[j * 3 + 2]) ** 2
          if (r > 1.5) P.push(i, j)
        }
      }
      const k = key(a, b, c); map.has(k) ? map.get(k).push(i) : map.set(k, [i])
    }
  }
  /** 推進一格（1/60 秒） */
  step() {
    const { x, p, v, n, nCloth, cA, cB, cL, cS, cC, rad, opt } = this
    const o = new Float64Array(7), col = this.col, half = opt.thickness / 2, G = 981 * DT * DT
    const give = 1 + (this.giveMax ?? 14) * ss(T.pull, T.pull + .3, this.t) * (1 - ss(T.pop - .05, T.pop + .32, this.t))   // 用力時毛線被撐鬆，鬆脫就縮回
    // 戴著時由手撐住形狀，挺度設上限；離手後 0.35 秒內回到設定值
    this.clearFor = this.handClear ? (this.clearFor ?? 0) + 1 : 0
    const worn = Math.min(opt.shape, this.wornMax ?? .02), stiff = worn + (opt.shape - worn) * Math.min(1, this.clearFor / 21)
    const muHand = opt.muHand + .45 * ss(T.pull - .1, T.pull + .1, this.t) * (1 - ss(T.pop - .1, T.pop + .05, this.t))   // 繃緊時卡住手，鬆脫後才滑
    this.ch.update(this.t + 1 / FPS, 1 / FPS)
    this.#mouth(); this.#pinch()
    if (this.t > T.back) this.ch.gazeAt = { x: 4, y: 166, z: 165 }; else if (this.t > T.out) this.ch.gazeAt = { x: this.x[0], y: this.x[1], z: this.x[2] }; else this.ch.gazeAt = null
    if (this.asleep && !this.drag) { this.col.sub(1, 1); this.t += 1 / FPS; this.frame++; return }
    if (this.handClear) this.#broad()
    let vmax = 0, hmin = 1e9
    for (let s = 0; s < SUB; s++) {
      col.sub(s / SUB, (s + 1) / SUB)
      const grip = this.grip, u1 = (s + 1) / SUB
      const air = 1 - (1.2 + 5 * this.pinGrip) * DT      // 捏著搬的時候多一點阻力，不甩成鐘擺
      for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) {
        const k = i * 3 + a; p[k] = x[k]; x[k] += v[k] * DT * air - (a === 1 ? G : 0)
      }
      // 1. 拉伸／剪切／彎曲
      for (let i = 0; i < cA.length; i++) {
        const a = cA[i] * 3, b = cB[i] * 3
        const dx = x[a] - x[b], dy = x[a + 1] - x[b + 1], dz = x[a + 2] - x[b + 2]
        const l = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9, e = l - cL[i]
        const f = -e / (2 + (e > 0 ? (l > 1.45 * cL[i] ? 0 : cS[i] * give) : cC[i])) / l
        x[a] += dx * f; x[a + 1] += dy * f; x[a + 2] += dz * f
        x[b] -= dx * f; x[b + 1] -= dy * f; x[b + 2] -= dz * f
      }
      this.#shape(stiff)
      // 2. 嘴唇與滑鼠：弱彈簧，抓住的點不豁免碰撞
      for (const [list, g] of [[this.tip, grip], [this.pin, this.pinGrip]]) if (g > 0) for (const q of list) {
        const a = q.i * 3, k = .4 * g * q.w
        for (let c = 0; c < 3; c++) x[a + c] += (q.t0[c] + (q.t1[c] - q.t0[c]) * u1 - x[a + c]) * k
      }
      if (this.drag) for (const { i, o: d } of this.drag.pts) {
        const a = i * 3; for (let c = 0; c < 3; c++) { let m = (this.drag.pos[c] + d[c] - x[a + c]) * 0.04; x[a + c] += Math.max(-.06, Math.min(.06, m)) }
      }
      // 3. 自碰撞（手離開後才開）
      const P = this.pairs, sd = Math.max(0.46, opt.thickness + 0.06)
      for (let i = 0; i < P.length; i += 2) {
        const a = P[i] * 3, b = P[i + 1] * 3, dx = x[a] - x[b], dy = x[a + 1] - x[b + 1], dz = x[a + 2] - x[b + 2]
        const d2 = dx * dx + dy * dy + dz * dz; if (d2 >= sd * sd) continue
        const l = Math.sqrt(d2) + 1e-9, f = (sd - l) / l * 0.3
        x[a] += dx * f; x[a + 1] += dy * f; x[a + 2] += dz * f; x[b] -= dx * f; x[b + 1] -= dy * f; x[b + 2] -= dz * f
      }
      // 毛球不穿進手套
      for (const r of this.pom) {
        const b = r[5] * 3
        for (let i = 0; i < nCloth; i++) {
          const a = i * 3, dy = x[b + 1] - x[a + 1]; if (dy > 1.3 || dy < -1.3) continue
          const dx = x[b] - x[a], dz = x[b + 2] - x[a + 2], d2 = dx * dx + dy * dy + dz * dz
          if (d2 < 1.44) { const l = Math.sqrt(d2) + 1e-9, f = (1.2 - l) / l * 0.5; x[b] += dx * f; x[b + 1] += dy * f; x[b + 2] += dz * f }
        }
      }
      // 4. 桌面
      for (let i = 0; i < n; i++) {
        const a = i * 3, pen = TABLE_Y + half + rad[i] + this.fat[i] - x[a + 1]
        if (pen <= 0 || pen > 3 || x[a + 2] < TABLE.z) continue
        x[a + 1] += pen
        const tx = x[a] - p[a], tz = x[a + 2] - p[a + 2], l = Math.sqrt(tx * tx + tz * tz) + 1e-12
        const f = Math.min(1, opt.muTable * (pen + G) / l); x[a] -= tx * f; x[a + 2] -= tz * f
        if (p[a + 1] < x[a + 1]) p[a + 1] = x[a + 1]   // 著地丟掉垂直速度，不彈跳
      }
      // 5a. 三角形面心也要在手外面
      const tr = this.mesh.tris, fm = half + 0.13, fresh = s % 7 === 0
      if (!this.handClear || (this.t > T.hover && this.t < T.rel + .9)) {
        if (fresh) { this.nearT = []; this.nearM = [] }
        for (let q = 0, L = fresh ? tr.length / 3 : this.nearT.length; q < L; q++) {
          const t = fresh ? q * 3 : this.nearT[q], a = tr[t] * 3, b = tr[t + 1] * 3, c = tr[t + 2] * 3
          const cx = (x[a] + x[b] + x[c]) / 3, cy = (x[a + 1] + x[b + 1] + x[c + 1]) / 3, cz = (x[a + 2] + x[b + 2] + x[c + 2]) / 3
          const mk = fresh ? col.mask(col.hand, cx, cy, cz) : this.nearM[q]; if (!mk) continue
          const d = col.sdf(col.hand, cx, cy, cz, o, mk)
          if (fresh && d < fm + 0.4) { this.nearT.push(t); this.nearM.push(mk) }
          if (d >= fm) continue
          const pen = fm - d
          for (const i of [a, b, c]) { x[i] += o[1] * pen; x[i + 1] += o[2] * pen; x[i + 2] += o[3] * pen }
        }
      }
      // 5b. 所有點投影到身體與手的外側，手放最後
      for (const g of [col.body, col.head, col.hand]) { const MK = g.mk ??= new Int32Array(n); for (let i = 0; i < n; i++) {
        if (g === col.head && this.inMouth[i] && this.bit) continue
        const a = i * 3, m = (rad[i] || half) + 0.13 + (g === col.body ? this.fat[i] : 0), mu = g === col.hand ? muHand : 0.3
        if (fresh) MK[i] = col.mask(g, x[a], x[a + 1], x[a + 2]); if (!MK[i]) continue
        for (let it = 0; it < 2; it++) {
          const d = col.sdf(g, x[a], x[a + 1], x[a + 2], o, MK[i]); if (g === col.hand && i < nCloth && d < hmin) hmin = d
          if (d >= m) break
          const nx = o[1], ny = o[2], nz = o[3], pen = m - d
          x[a] += nx * pen; x[a + 1] += ny * pen; x[a + 2] += nz * pen
          if (it) continue
          let rx = x[a] - p[a] - o[4], ry = x[a + 1] - p[a + 1] - o[5], rz = x[a + 2] - p[a + 2] - o[6]
          const rn = rx * nx + ry * ny + rz * nz; rx -= rn * nx; ry -= rn * ny; rz -= rn * nz
          const l = Math.sqrt(rx * rx + ry * ry + rz * rz) + 1e-12, f = Math.min(1, mu * pen / l)
          x[a] -= rx * f; x[a + 1] -= ry * f; x[a + 2] -= rz * f
        }
      } }
      for (let k = 0; k < n * 3; k++) { v[k] = (x[k] - p[k]) / DT }
      if (s === SUB - 1) for (let k = 0; k < n * 3; k++) { const q = Math.abs(v[k]); if (q > vmax) vmax = q }
    }
    this.t += 1 / FPS; this.frame++; this.vmax = vmax
    if (!this.handClear && this.t > T.out - 0.5 && hmin > 1.2) this.handClear = true
    // 休眠
    if (this.t > T.rel + .5 && !this.drag) {
      const k = vmax > 25 ? 0.97 : this.t > T.rel + 1.7 ? 0.25 : this.t > T.rel + 1.1 ? 0.5 : 0.8; for (let i = 0; i < n * 3; i++) v[i] *= k
      let e = 0; for (let i = 0; i < n * 3; i++) e += v[i] * v[i]
      this.still = Math.sqrt(e / n) < (this.t > T.rel + 2 ? 15 : this.t > T.rel + 1.3 ? 6 : 2.5) && vmax < (this.t > T.rel + 2 ? 200 : 60) ? this.still + 1 : 0   // 看整體均方根，不被單點抖動卡住
      if (this.still > 20) { this.asleep = true; v.fill(0) }
    }
  }
  /** 每段求最佳旋轉（Müller 2016 的迭代四元數，沿用上一步結果），把點拉回記憶形狀 */
  #shape(al) {
    if (!al) return
    const x = this.x
    for (const z of this.zones) {
      const { id, w, r, q } = z, n = id.length; let cx = 0, cy = 0, cz = 0
      for (let k = 0; k < n; k++) { const i = id[k] * 3, g = w[k]; cx += x[i] * g; cy += x[i + 1] * g; cz += x[i + 2] * g }
      cx /= z.W; cy /= z.W; cz /= z.W
      let a0 = 0, a1 = 0, a2 = 0, b0 = 0, b1 = 0, b2 = 0, c0 = 0, c1 = 0, c2 = 0     // A = Σ w (x-c) rᵀ，欄向量 a,b,c
      for (let k = 0; k < n; k++) { const i = id[k] * 3, g = w[k], X = (x[i] - cx) * g, Y = (x[i + 1] - cy) * g, Z = (x[i + 2] - cz) * g, u = r[k * 3], v = r[k * 3 + 1], t = r[k * 3 + 2]
        a0 += X * u; a1 += Y * u; a2 += Z * u; b0 += X * v; b1 += Y * v; b2 += Z * v; c0 += X * t; c1 += Y * t; c2 += Z * t }
      let R
      for (let it = 0; it < 3; it++) {
        R = rot(q)
        const ox = R[1] * a2 - R[2] * a1 + R[4] * b2 - R[5] * b1 + R[7] * c2 - R[8] * c1, oy = R[2] * a0 - R[0] * a2 + R[5] * b0 - R[3] * b2 + R[8] * c0 - R[6] * c2, oz = R[0] * a1 - R[1] * a0 + R[3] * b1 - R[4] * b0 + R[6] * c1 - R[7] * c0
        const d = Math.abs(R[0] * a0 + R[1] * a1 + R[2] * a2 + R[3] * b0 + R[4] * b1 + R[5] * b2 + R[6] * c0 + R[7] * c1 + R[8] * c2) + 1e-9, l = Math.hypot(ox, oy, oz) / d
        if (l < 1e-7) break
        const s = Math.sin(l / 2) / (l * d), X = ox * s, Y = oy * s, Z = oz * s, W = Math.cos(l / 2), [a, b, c, e] = q
        q[0] = W * a + X * e + Y * c - Z * b; q[1] = W * b - X * c + Y * e + Z * a; q[2] = W * c + X * b - Y * a + Z * e; q[3] = W * e - X * a - Y * b - Z * c
        const m = Math.hypot(...q); for (let k = 0; k < 4; k++) q[k] /= m
      }
      R = rot(q)
      for (let k = 0; k < n; k++) { const i = id[k] * 3, g = al * w[k], u = r[k * 3], v = r[k * 3 + 1], t = r[k * 3 + 2]
        x[i] += (cx + R[0] * u + R[3] * v + R[6] * t - x[i]) * g; x[i + 1] += (cy + R[1] * u + R[4] * v + R[7] * t - x[i + 1]) * g; x[i + 2] += (cz + R[2] * u + R[5] * v + R[8] * t - x[i + 2]) * g }
    }
  }
  /** 嘴唇：咬下那一刻記住布在頭部座標的位置，之後跟著頭走，並慢慢抿扁 */
  #mouth() {
    const t1 = this.t + 1 / FPS, on = t1 >= T.bite && t1 < T.drop, v = new THREE.Vector3(), M = this.ch.vrm.humanoid.getNormalizedBoneNode('head').matrixWorld
    if (on && !this.bit) {
      const inv = M.clone().invert(), m = this.ch.mouth(new THREE.Vector3())
      this.lipN = this.ch.n.clone().transformDirection(inv); this.lipO = m.multiplyScalar(.01).applyMatrix4(inv).multiplyScalar(100)
      for (const q of this.tip) { v.fromArray(this.x, q.i * 3).multiplyScalar(.01).applyMatrix4(inv).multiplyScalar(100); q.o = v.toArray(); q.t1 = [...this.x.slice(q.i * 3, q.i * 3 + 3)] }
      this.bit = true; this.pinch = 1
    }
    this.grip = on ? ss(T.bite, T.bite + .12, t1) : 0
    if (!on) { if (t1 >= T.drop + .3) this.bit = false; return }
    if (this.handClear) this.pinch += (.55 - this.pinch) * .06
    for (const q of this.tip) {
      v.fromArray(q.o); const h = v.clone().sub(this.lipO).dot(this.lipN); v.addScaledVector(this.lipN, h * (this.pinch - 1))
      q.t0 = q.t1; q.t1 = v.multiplyScalar(.01).applyMatrix4(M).multiplyScalar(100).toArray()
    }
  }
  /** 拇指食指：先追蹤手套上要抓的位置，捏合時記住那一小塊布在手座標的位置 */
  #pinch() {
    const t1 = this.t + 1 / FPS, x = this.x, R = this.rest, v = new THREE.Vector3(), M = this.ch.vrm.humanoid.getNormalizedBoneNode('rightHand').matrixWorld
    if (t1 > T.out && t1 < T.reached - .4) {
      const c = [0, 0, 0]; let k = 0; this.grabIds ??= (() => { let m = -1e9; for (let i = 0; i < this.nCloth; i++) m = Math.max(m, R[i * 3 + 1]); return [...Array(this.nCloth).keys()].filter(i => R[i * 3 + 1] > m - 2.4) })()   // 拇指套前端
      for (const i of this.grabIds) { for (let a = 0; a < 3; a++) c[a] += x[i * 3 + a]; k++ }
      v.set(...c).multiplyScalar(1 / k); this.ch.grabAt ? this.ch.grabAt.lerp(v, .15) : this.ch.grabAt = v.clone()
    }
    const on = t1 >= T.pinch - .1 && t1 < T.rel + .05
    if (on && !this.pin.length) {
      const P = this.ch.pinchPoint(), inv = M.clone().invert(); this.pinO = P.clone().multiplyScalar(.01).applyMatrix4(inv).multiplyScalar(100)
      for (let i = 0; i < this.nCloth; i++) { const d = Math.hypot(x[i * 3] - P.x, x[i * 3 + 1] - P.y, x[i * 3 + 2] - P.z), w = 1 - ss(.7, 1.9, d); if (w > .02) { v.fromArray(x, i * 3).multiplyScalar(.01).applyMatrix4(inv).multiplyScalar(100); this.pin.push({ i, w, o: v.toArray(), t1: [...x.slice(i * 3, i * 3 + 3)] }) } }
      this.pinned = this.pin.length
    }
    this.pinGrip = on ? ss(T.pinch - .1, T.pinch + .1, t1) : 0; if (!on) { if (t1 > T.rel) this.pin = []; return }
    const sq = 1 - .5 * ss(T.pinch - .1, T.pinch + .15, t1)
    for (const q of this.pin) { v.fromArray(q.o); v.y = this.pinO.y + (v.y - this.pinO.y) * sq; q.t0 = q.t1; q.t1 = v.multiplyScalar(.01).applyMatrix4(M).multiplyScalar(100).toArray() }
  }
  /** 抓住離 pt 最近的一小塊布 */
  grab(pt) {
    const pts = [], x = this.x
    for (let i = 0; i < this.nCloth; i++) { const d = [0, 1, 2].map(a => x[i * 3 + a] - pt[a]); if (Math.hypot(...d) < 1.2) pts.push({ i, o: d }) }
    this.drag = { pts, pos: [...pt] }; this.asleep = false; this.still = 0
  }
}
function near(pos, q, n) { let b = 0, d = 1e9; for (let i = 0; i < n; i++) { const e = Math.hypot(pos[i][0] - q[0], pos[i][1] - q[1], pos[i][2] - q[2]); if (e < d) { d = e; b = i } } return b }

// 四元數 → 旋轉矩陣（欄優先）
function rot([x, y, z, w]) { return [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)] }
