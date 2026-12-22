// XPBD 小步長布料模擬（純 CPU，固定步長，可重現）。單位 cm、秒。
import { handSDF } from './hand.js'
import { buildMitten, ek } from './mesh.js'

export const FPS = 60, SUB = 14
export const TABLE_Y = -24
const DT = 1 / FPS / SUB
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * t * (t * (6 * t - 15) + 10) }

// 時間表（秒）
export const T = { bite: 0.9, pull: 1.2, out: 3.9, gone: 4.8, carry: 4.9, lay: 6.7, release: 6.9, end: 9 }

/** 手的姿勢：平移＋繞 Z 轉 */
export function handPose(t) {
  const p = ss(T.pull, T.out, t), q = ss(T.out - 0.3, T.gone, t)
  const wig = Math.sin((t - T.pull) * 5.2) * ss(T.pull, T.pull + 0.4, t) * (1 - ss(T.out - 0.8, T.out, t))
  return { x: -25 * p - 34 * q, y: 0.5 * wig - 2 * q, a: 0.055 * wig }
}
/** 夾子（代替嘴唇）的位置 */
export function clipPose(t) {
  const inn = 1 - ss(0, T.bite, t), c = ss(T.carry, T.lay, t), up = ss(T.release, T.release + 1.1, t)
  return { x: 14 * inn + 11 * c + 10 * up, y: 2.5 * inn - 20.6 * c + 20 * up, grip: ss(T.bite - 0.15, T.bite, t) * (1 - ss(T.release, T.release + 0.15, t)) }
}

export class Sim {
  constructor(opt = {}) {
    this.opt = { thickness: 0.42, muHand: 0.12, muTable: 0.9, ...opt }
    const M = this.mesh = buildMitten()
    this.nCloth = M.pos.length
    // 毛球：兩條細繩，各 5 點，最後一點是球
    this.pom = []
    const pos = M.pos.map(p => p.slice())
    const anchor = near(pos, [-2.6, -2.9, 1.2], this.nCloth)
    for (let s = 0; s < 2; s++) {
      const ids = [anchor]
      for (let k = 1; k <= 5; k++) { ids.push(pos.length); const a = M.pos[anchor]; pos.push([a[0] + (s - .5) * .25 * k, a[1] - 0.62 * k * (s ? 1 : .8), a[2] + .35]) }
      this.pom.push(ids)
    }
    const n = this.n = pos.length
    this.rest = Float64Array.from(pos.flat())
    this.x = this.rest.slice(); this.p = this.rest.slice(); this.v = new Float64Array(n * 3)
    this.rad = new Float64Array(n); for (const r of this.pom) this.rad[r[5]] = 0.95
    this.#constraints()
    this.tip = []
    let mx = -1e9; for (let i = 0; i < this.nCloth; i++) mx = Math.max(mx, this.rest[i * 3])
    for (let i = 0; i < this.nCloth; i++) {
      // 夾力由指尖往外漸減，避免夾口邊緣把布扯長
      const d = Math.hypot(mx - this.rest[i * 3], this.rest[i * 3 + 1] - 0.2), w = 1 - ss(0.9, 3.4, d)
      if (w > 0.01) this.tip.push({ i, w: w * w })
    }
    this.tipX = mx
    this.drag = null
    this.reset()
  }
  reset() {
    this.x.set(this.rest); this.p.set(this.rest); this.v.fill(0)
    this.t = 0; this.frame = 0; this.still = 0; this.asleep = false; this.pairs = []; this.handClear = false; this.drag = null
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
        const ring = ax < 0.3 ? 1 - ss(-1.5, 3.5, x) : 0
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
          if (d > 1.0) continue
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
    const o = new Float64Array(4), half = opt.thickness / 2, G = 981 * DT * DT
    if (this.asleep && !this.drag) { this.t += 1 / FPS; this.frame++; return }
    if (this.handClear) this.#broad()
    let vmax = 0, hmin = 1e9
    for (let s = 0; s < SUB; s++) {
      const t0 = this.t + s * DT, t1 = t0 + DT
      const h0 = handPose(t0), h1 = handPose(t1), clip = clipPose(t1)
      const c1 = Math.cos(h1.a), s1 = Math.sin(h1.a), c0 = Math.cos(h0.a), s0 = Math.sin(h0.a)
      const air = 1 - 1.2 * DT
      for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) {
        const k = i * 3 + a; p[k] = x[k]; x[k] += v[k] * DT * air - (a === 1 ? G : 0)
      }
      // 1. 拉伸／剪切／彎曲
      for (let i = 0; i < cA.length; i++) {
        const a = cA[i] * 3, b = cB[i] * 3
        const dx = x[a] - x[b], dy = x[a + 1] - x[b + 1], dz = x[a + 2] - x[b + 2]
        const l = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9, e = l - cL[i]
        const f = -e / (2 + (e > 0 ? (l > 1.45 * cL[i] ? 0 : cS[i]) : cC[i])) / l
        x[a] += dx * f; x[a + 1] += dy * f; x[a + 2] += dz * f
        x[b] -= dx * f; x[b + 1] -= dy * f; x[b + 2] -= dz * f
      }
      // 2. 夾子與滑鼠：弱彈簧，抓住的點不豁免碰撞
      if (clip.grip > 0) {
        const pinch = this.handClear ? 0.35 : 0.8, k0 = 0.4 * clip.grip
        for (const { i, w } of this.tip) {
          const a = i * 3, k = k0 * w
          x[a] += (this.rest[a] + clip.x - x[a]) * k; x[a + 1] += (this.rest[a + 1] + clip.y - x[a + 1]) * k; x[a + 2] += (this.rest[a + 2] * pinch - x[a + 2]) * k
        }
      }
      if (this.drag) for (const { i, o: d } of this.drag.pts) {
        const a = i * 3; for (let c = 0; c < 3; c++) { let m = (this.drag.pos[c] + d[c] - x[a + c]) * 0.04; x[a + c] += Math.max(-.06, Math.min(.06, m)) }
      }
      // 3. 自碰撞（手離開後才開）
      const P = this.pairs, sd = Math.max(0.5, opt.thickness + 0.08)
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
        const a = i * 3, pen = TABLE_Y + half + rad[i] - x[a + 1]
        if (pen <= 0) continue
        x[a + 1] += pen
        const tx = x[a] - p[a], tz = x[a + 2] - p[a + 2], l = Math.hypot(tx, tz) + 1e-12
        const f = Math.min(1, opt.muTable * (pen + G) / l); x[a] -= tx * f; x[a + 2] -= tz * f
        if (p[a + 1] < x[a + 1]) p[a + 1] = x[a + 1]   // 著地丟掉垂直速度，不彈跳
      }
      // 5a. 三角形面心也要在手外面（只檢查上一次離手近的面）
      if (!this.handClear) {
        const tr = this.mesh.tris, m = half + 0.14
        if (s % 7 === 0) this.nearT = []
        for (let q = 0, L = s % 7 === 0 ? tr.length / 3 : this.nearT.length; q < L; q++) {
          const t = s % 7 === 0 ? q * 3 : this.nearT[q], a = tr[t] * 3, b = tr[t + 1] * 3, c = tr[t + 2] * 3
          const wx = (x[a] + x[b] + x[c]) / 3 - h1.x, wy = (x[a + 1] + x[b + 1] + x[c + 1]) / 3 - h1.y, lz = (x[a + 2] + x[b + 2] + x[c + 2]) / 3
          const lx = c1 * wx + s1 * wy, ly = -s1 * wx + c1 * wy
          if (lx > 20) continue
          const d = handSDF(lx, ly, lz, o)
          if (s % 7 === 0 && d < m + 0.3) this.nearT.push(t)
          if (d >= m) continue
          const pen = m - d, nx = (c1 * o[1] - s1 * o[2]) * pen, ny = (s1 * o[1] + c1 * o[2]) * pen, nz = o[3] * pen
          for (const i of [a, b, c]) { x[i] += nx; x[i + 1] += ny; x[i + 2] += nz }
        }
      }
      // 5b. 最後把所有點投影到手外側（含被夾住的點）
      if (h1.x > -58) for (let i = 0; i < n; i++) {
        const a = i * 3, m = (rad[i] || half) + 0.14
        for (let it = 0; it < 2; it++) {
          const wx = x[a] - h1.x, wy = x[a + 1] - h1.y
          const lx = c1 * wx + s1 * wy, ly = -s1 * wx + c1 * wy, lz = x[a + 2]
          if (lx > 20 || ly > 10 || ly < -8) break
          const d = handSDF(lx, ly, lz, o); if (i < nCloth && d < hmin) hmin = d
          if (d >= m) break
          const nx = c1 * o[1] - s1 * o[2], ny = s1 * o[1] + c1 * o[2], nz = o[3], pen = m - d
          x[a] += nx * pen; x[a + 1] += ny * pen; x[a + 2] += nz * pen
          if (it) continue
          // 摩擦：相對於手表面的切向位移
          const ox = h0.x + c0 * lx - s0 * ly, oy = h0.y + s0 * lx + c0 * ly
          const hx = h1.x + c1 * lx - s1 * ly - ox, hy = h1.y + s1 * lx + c1 * ly - oy
          let rx = x[a] - p[a] - hx, ry = x[a + 1] - p[a + 1] - hy, rz = x[a + 2] - p[a + 2]
          const rn = rx * nx + ry * ny + rz * nz; rx -= rn * nx; ry -= rn * ny; rz -= rn * nz
          const l = Math.hypot(rx, ry, rz) + 1e-12, f = Math.min(1, opt.muHand * pen / l)
          x[a] -= rx * f; x[a + 1] -= ry * f; x[a + 2] -= rz * f
        }
      }
      for (let k = 0; k < n * 3; k++) { v[k] = (x[k] - p[k]) / DT }
      if (s === SUB - 1) for (let k = 0; k < n * 3; k++) { const q = Math.abs(v[k]); if (q > vmax) vmax = q }
    }
    this.t += 1 / FPS; this.frame++; this.vmax = vmax
    if (!this.handClear && this.t > T.out - 0.5 && hmin > 1.2) this.handClear = true
    // 休眠
    if (this.t > T.release + 0.6 && !this.drag) {
      const k = vmax > 25 ? 0.97 : this.t > T.release + 1.3 ? 0.5 : 0.8; for (let i = 0; i < n * 3; i++) v[i] *= k
      let e = 0; for (let i = 0; i < n * 3; i++) e += v[i] * v[i]
      this.still = Math.sqrt(e / n) < 2.5 && vmax < 40 ? this.still + 1 : 0   // 看整體均方根，不被單點抖動卡住
      if (this.still > 20) { this.asleep = true; v.fill(0) }
    }
  }
  /** 抓住離 pt 最近的一小塊布 */
  grab(pt) {
    const pts = [], x = this.x
    for (let i = 0; i < this.nCloth; i++) { const d = [0, 1, 2].map(a => x[i * 3 + a] - pt[a]); if (Math.hypot(...d) < 1.2) pts.push({ i, o: d }) }
    this.drag = { pts, pos: [...pt] }; this.asleep = false; this.still = 0
  }
}
function near(pos, q, n) { let b = 0, d = 1e9; for (let i = 0; i < n; i++) { const e = Math.hypot(pos[i][0] - q[0], pos[i][1] - q[1], pos[i][2] - q[2]); if (e < d) { d = e; b = i } } return b }
