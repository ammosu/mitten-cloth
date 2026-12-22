import { mittenSDF, surfaceNets } from './hand.js'


/** 產生開口的連指手套計算網格 */
export function buildMitten(h = 0.66, sdf = mittenSDF, lo = [-7, -5], hi = [21, 10, 5], CUFF_X = -5.6, CLEAR = 0.5) {
  const f = (x, y, z) => sdf(x, y, z) - CLEAR
  const net = surfaceNets(f, [CUFF_X - 3 * h, ...lo], hi, h)
  // 切開口
  const keep = net.pos.map(p => p[0] > CUFF_X)
  const quads0 = net.quads.filter(q => q.every(i => keep[i]))
  const map = new Map(), pos = []
  const quads = quads0.map(q => q.map(i => { if (!map.has(i)) { map.set(i, pos.length); pos.push(net.pos[i].slice()) } return map.get(i) }))
  // 邊界
  const cnt = new Map()
  for (const q of quads) for (let i = 0; i < 4; i++) { const k = ek(q[i], q[(i + 1) % 4]); cnt.set(k, (cnt.get(k) || 0) + 1) }
  const border = new Set()
  for (const [k, c] of cnt) if (c === 1) k.split('_').forEach(i => border.add(+i))
  // 切向放鬆，讓網格均勻，再投影回等值面
  const nb = pos.map(() => new Set())
  for (const q of quads) for (let i = 0; i < 4; i++) { nb[q[i]].add(q[(i + 1) % 4]); nb[q[(i + 1) % 4]].add(q[i]) }
  for (let it = 0; it < 12; it++) {
    const old = pos.map(p => p.slice())
    pos.forEach((p, i) => {
      let c = [0, 0, 0], n = 0
      for (const j of nb[i]) if (!border.has(i) || border.has(j)) { for (let a = 0; a < 3; a++) c[a] += old[j][a]; n++ }
      for (let a = 0; a < 3; a++) p[a] += (c[a] / n - p[a]) * 0.5
      if (border.has(i)) p[0] = CUFF_X + 0.3
      for (let r = 0; r < 2; r++) {
        const e = 0.01, d = f(...p)
        const gr = [f(p[0] + e, p[1], p[2]) - d, f(p[0], p[1] + e, p[2]) - d, f(p[0], p[1], p[2] + e) - d]
        const l = Math.hypot(...gr) || 1
        for (let a = border.has(i) ? 1 : 0; a < 3; a++) p[a] -= d * gr[a] / l
      }
    })
  }
  const tris = []
  const D = (a, b) => Math.hypot(pos[a][0] - pos[b][0], pos[a][1] - pos[b][1], pos[a][2] - pos[b][2])
  for (const [a, b, c, d] of quads) D(a, c) < D(b, d) ? tris.push(a, b, c, a, c, d) : tris.push(a, b, d, b, c, d)
  return { pos, quads, tris, border }
}
export const ek = (a, b) => a < b ? a + '_' + b : b + '_' + a

/** Loop 細分一層，回傳稀疏權重（每格只要做乘加）與新三角形 */
export function loopLevel(nv, tris) {
  const edges = new Map()
  for (let t = 0; t < tris.length; t += 3) for (let i = 0; i < 3; i++) {
    const a = tris[t + i], b = tris[t + (i + 1) % 3], c = tris[t + (i + 2) % 3], k = ek(a, b)
    if (!edges.has(k)) edges.set(k, { a, b, o: [], id: nv + edges.size })
    edges.get(k).o.push(c)
  }
  const nb = Array.from({ length: nv }, () => []), bn = Array.from({ length: nv }, () => [])
  for (const e of edges.values()) {
    nb[e.a].push(e.b); nb[e.b].push(e.a)
    if (e.o.length === 1) { bn[e.a].push(e.b); bn[e.b].push(e.a) }
  }
  const start = [0], idx = [], w = []
  const row = list => { for (const [i, v] of list) { idx.push(i); w.push(v) } start.push(idx.length) }
  for (let i = 0; i < nv; i++) {
    if (bn[i].length) row([[i, 1 - bn[i].length / 8], ...bn[i].map(j => [j, 1 / 8])])
    else {
      const n = nb[i].length, be = (5 / 8 - (3 / 8 + Math.cos(2 * Math.PI / n) / 4) ** 2) / n
      row([[i, 1 - n * be], ...nb[i].map(j => [j, be])])
    }
  }
  for (const e of edges.values()) row(e.o.length === 2
    ? [[e.a, 3 / 8], [e.b, 3 / 8], [e.o[0], 1 / 8], [e.o[1], 1 / 8]] : [[e.a, .5], [e.b, .5]])
  const out = [], E = (a, b) => edges.get(ek(a, b)).id
  for (let t = 0; t < tris.length; t += 3) {
    const [a, b, c] = [tris[t], tris[t + 1], tris[t + 2]], x = E(a, b), y = E(b, c), z = E(c, a)
    out.push(a, x, z, x, b, y, z, y, c, x, y, z)
  }
  return { n: nv + edges.size, start: Uint32Array.from(start), idx: Uint32Array.from(idx), w: Float32Array.from(w), tris: out }
}
export function applyLevel(L, src, dst) {
  for (let i = 0; i < L.n; i++) {
    let x = 0, y = 0, z = 0
    for (let k = L.start[i]; k < L.start[i + 1]; k++) { const j = L.idx[k] * 3, w = L.w[k]; x += src[j] * w; y += src[j + 1] * w; z += src[j + 2] * w }
    dst[i * 3] = x; dst[i * 3 + 1] = y; dst[i * 3 + 2] = z
  }
}
export function vertexNormals(pos, tris, out) {
  out.fill(0)
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t] * 3, b = tris[t + 1] * 3, c = tris[t + 2] * 3
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2]
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2]
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx
    for (const i of [a, b, c]) { out[i] += x; out[i + 1] += y; out[i + 2] += z }
  }
  for (let i = 0; i < out.length; i += 3) { const l = Math.hypot(out[i], out[i + 1], out[i + 2]) || 1; out[i] /= l; out[i + 1] /= l; out[i + 2] /= l }
}
