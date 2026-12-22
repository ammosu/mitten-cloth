// 跟著骨架動的圓錐膠囊碰撞體。端點每格更新一次，子步之間線性內插，所以快速動作也連續。
export class Collider {
  constructor() { this.caps = []; this.groups = [] }
  /** 一組平滑聯集的膠囊；caps: { a:[x,y,z], b, ra, rb, k } ，k 是和前面結果融合的寬度 */
  group(name, caps) {
    const g = { name, from: this.caps.length, to: this.caps.length + caps.length, c: new Float64Array(3), r: 0 }
    this.caps.push(...caps); this.groups.push(g); this[name] = g; return g
  }
  finish() {
    const n = this.caps.length
    this.p0 = new Float64Array(n * 6); this.p1 = new Float64Array(n * 6); this.p = new Float64Array(n * 6); this.q = new Float64Array(n * 6)
    this.R = new Float64Array(n * 3); this.caps.forEach((c, i) => { this.R[i * 3] = c.ra; this.R[i * 3 + 1] = c.rb - c.ra; this.R[i * 3 + 2] = c.k ?? 1 })
    this.read(this.p1); this.p0.set(this.p1); this.p.set(this.p1); this.q.set(this.p1); this.#bounds()
  }
  read(o) { this.caps.forEach((c, i) => { for (let a = 0; a < 3; a++) { o[i * 6 + a] = c.a[a]; o[i * 6 + 3 + a] = c.b[a] } }) }
  /** 換到下一格的端點 */
  advance() { this.p0.set(this.p1); this.read(this.p1) }
  sub(s0, s1) { for (let i = 0; i < this.p.length; i++) { const a = this.p0[i], d = this.p1[i] - a; this.q[i] = a + d * s0; this.p[i] = a + d * s1 } this.#bounds() }
  #bounds() {
    for (const g of this.groups) {
      const c = g.c; c.fill(0); const n = (g.to - g.from) * 2
      for (let i = g.from; i < g.to; i++) for (let a = 0; a < 3; a++) c[a] += (this.p[i * 6 + a] + this.p[i * 6 + 3 + a]) / n
      g.r = 0
      for (let i = g.from; i < g.to; i++) for (let e = 0; e < 2; e++) g.r = Math.max(g.r, Math.hypot(this.p[i * 6 + e * 3] - c[0], this.p[i * 6 + e * 3 + 1] - c[1], this.p[i * 6 + e * 3 + 2] - c[2]) + (e ? this.caps[i].rb : this.caps[i].ra))
    }
  }
  /** 這個點附近（reach 公分內）的膠囊位元遮罩；0 代表都很遠。融合寬度小於 reach，所以略過遠的不影響結果 */
  mask(g, x, y, z, reach = 1.7) {
    const G = g.c, gx = x - G[0], gy = y - G[1], gz = z - G[2], gr = g.r + reach; if (gx * gx + gy * gy + gz * gz > gr * gr) return 0
    let m = 0; const P = this.p, K = this.R
    for (let i = g.from; i < g.to; i++) {
      const o = i * 6, dx = P[o + 3] - P[o], dy = P[o + 4] - P[o + 1], dz = P[o + 5] - P[o + 2], px = x - P[o], py = y - P[o + 1], pz = z - P[o + 2]
      let t = (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz + 1e-9); t = t < 0 ? 0 : t > 1 ? 1 : t
      const qx = px - dx * t, qy = py - dy * t, qz = pz - dz * t, R = K[i * 3] + K[i * 3 + 1] * t + reach
      if (qx * qx + qy * qy + qz * qz < R * R) m |= 1 << (i - g.from)
    }
    return m
  }
  /** out = [距離, 梯度3, 表面位移3]；離群組很遠時直接回傳粗略距離 */
  sdf(g, x, y, z, out, mask = -1) {
    const G = g.c, gx = x - G[0], gy = y - G[1], gz = z - G[2], gr = g.r + 1.5, g2 = gx * gx + gy * gy + gz * gz
    if (g2 > gr * gr) return out[0] = Math.sqrt(g2) - g.r
    let d = 1e3, nx = 0, ny = 0, nz = 0, best = 1e3, bi = 0, bt = 0
    const P = this.p, K = this.R
    for (let i = g.from; i < g.to; i++) {
      if (!(mask >> (i - g.from) & 1)) continue
      const o = i * 6, k = K[i * 3 + 2]
      const dx = P[o + 3] - P[o], dy = P[o + 4] - P[o + 1], dz = P[o + 5] - P[o + 2], px = x - P[o], py = y - P[o + 1], pz = z - P[o + 2]
      let t = (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz + 1e-9); t = t < 0 ? 0 : t > 1 ? 1 : t
      const qx = px - dx * t, qy = py - dy * t, qz = pz - dz * t, l = Math.sqrt(qx * qx + qy * qy + qz * qz) + 1e-9
      const e = l - (K[i * 3] + K[i * 3 + 1] * t)
      if (e < best) { best = e; bi = o; bt = t }
      let h = 0.5 + 0.5 * (d - e) / k; h = h < 0 ? 0 : h > 1 ? 1 : h
      d += (e - d) * h - k * h * (1 - h)
      nx += (qx / l - nx) * h; ny += (qy / l - ny) * h; nz += (qz / l - nz) * h
    }
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1, Q = this.q
    out[0] = d; out[1] = nx / l; out[2] = ny / l; out[3] = nz / l
    for (let a = 0; a < 3; a++) out[4 + a] = (P[bi + a] - Q[bi + a]) * (1 - bt) + (P[bi + 3 + a] - Q[bi + 3 + a]) * bt
    return d
  }
}
