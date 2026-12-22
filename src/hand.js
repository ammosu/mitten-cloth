// 手與手套的 SDF。單位 cm；手腕在原點，手指朝 +X，拇指側 +Y。
// 畫面上的手由同一個函式取等值面，所以「看到的手」就是「碰撞的手」。

// 圓錐膠囊：ax,ay,az, bx,by,bz, ra, rb
const FOREARM = [[-40, 0.5, 0, 0, 0.5, 0, 2.5, 2.0], [-40, -0.5, 0, 0, -0.5, 0, 2.5, 2.0]]
const PALM = [
  [0.5, 1.0, 0, 8.6, 2.8, 0, 1.6, 1.12], [0.5, 0.4, 0, 8.9, 0.95, 0.1, 1.6, 1.15],
  [0.5, -0.3, 0, 8.6, -0.9, 0.05, 1.6, 1.1], [0.5, -0.9, 0, 8.0, -2.6, 0, 1.6, 1.0],
]
const FINGERS = [
  [8.6, 2.8, 0, 12.2, 3.15, 0, 0.92, 0.82], [12.2, 3.15, 0, 15.2, 3.1, -0.5, 0.82, 0.68],
  [8.9, 0.95, 0.1, 13.0, 1.05, 0.1, 0.95, 0.85], [13.0, 1.05, 0.1, 16.3, 1.0, -0.45, 0.85, 0.7],
  [8.6, -0.9, 0.05, 12.5, -1.0, 0.05, 0.9, 0.8], [12.5, -1.0, 0.05, 15.4, -1.0, -0.5, 0.8, 0.66],
  [8.0, -2.6, 0, 11.0, -2.95, 0, 0.8, 0.7], [11.0, -2.95, 0, 13.3, -2.9, -0.4, 0.7, 0.58],
]
const THUMB = [[1.8, 1.4, -0.2, 5.2, 4.2, -0.5, 1.5, 1.15], [5.2, 4.2, -0.5, 9.4, 5.9, -0.6, 1.1, 0.82]]

// 距離與梯度寫進 g，避免每次配置記憶體
const g = new Float64Array(4)
function cap(c, x, y, z) {
  const dx = c[3] - c[0], dy = c[4] - c[1], dz = c[5] - c[2]
  const px = x - c[0], py = y - c[1], pz = z - c[2]
  let t = (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz)
  t = t < 0 ? 0 : t > 1 ? 1 : t
  const qx = px - dx * t, qy = py - dy * t, qz = pz - dz * t
  const l = Math.sqrt(qx * qx + qy * qy + qz * qz) + 1e-9
  g[0] = l - (c[6] + (c[7] - c[6]) * t); g[1] = qx / l; g[2] = qy / l; g[3] = qz / l
}
// o = smin(o, g)
function smin(o, k) {
  let h = 0.5 + 0.5 * (o[0] - g[0]) / k
  h = h < 0 ? 0 : h > 1 ? 1 : h
  o[0] = o[0] + (g[0] - o[0]) * h - k * h * (1 - h)
  for (let i = 1; i < 4; i++) o[i] += (g[i] - o[i]) * h
}
function group(o, list, k, x, y, z) { for (const c of list) { cap(c, x, y, z); smin(o, k) } }

/** 手的 SDF：out = [距離, 梯度xyz] */
export function handSDF(x, y, z, out) {
  out[0] = 1e3; out[1] = out[2] = out[3] = 0
  group(out, FOREARM, 1.0, x, y, z)
  if (x > -8) { group(out, PALM, 1.0, x, y, z); group(out, THUMB, 0.9, x, y, z); group(out, FINGERS, 0.22, x, y, z) }
  const l = Math.hypot(out[1], out[2], out[3]) || 1
  out[1] /= l; out[2] /= l; out[3] /= l
  return out[0]
}

// 連指手套：四指併成一個腔、指尖多留一截（給夾子咬），拇指自己一個腔
const TIP = 1.6
const MITT_F = FINGERS.map((c, i) => i % 2 ? [c[0], c[1], c[2], c[3] + TIP, c[4] * 0.8, 0, c[6], c[7] + 0.1] : c)
const MITT_T = [THUMB[0], [5.2, 4.2, -0.5, 10.2, 6.2, -0.6, 1.15, 0.95]]
const m = new Float64Array(4)
export function mittenSDF(x, y, z) {
  m[0] = 1e3
  group(m, FOREARM, 1.5, x, y, z); group(m, PALM, 1.8, x, y, z)
  group(m, MITT_F, 1.6, x, y, z); group(m, MITT_T, 0.9, x, y, z)
  return m[0]
}

/** Naive surface nets：回傳 { pos:[], quads:[] }，法線朝外 */
export function surfaceNets(f, min, max, h) {
  const n = [0, 1, 2].map(i => Math.ceil((max[i] - min[i]) / h) + 1)
  const id = (i, j, k) => i + n[0] * (j + n[1] * k)
  const v = new Float32Array(n[0] * n[1] * n[2])
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++)
    v[id(i, j, k)] = f(min[0] + i * h, min[1] + j * h, min[2] + k * h)
  const cell = new Int32Array(v.length).fill(-1), pos = [], quads = []
  const C = [...Array(8).keys()].map(i => [i & 1, i >> 1 & 1, i >> 2 & 1])
  const E = []
  for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) if (!(a & b)) E.push([a, a | b])
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    let sx = 0, sy = 0, sz = 0, c = 0
    for (const [a, b] of E) {
      const A = C[a], B = C[b]
      const va = v[id(i + A[0], j + A[1], k + A[2])], vb = v[id(i + B[0], j + B[1], k + B[2])]
      if (va < 0 === vb < 0) continue
      const t = va / (va - vb)
      sx += A[0] + (B[0] - A[0]) * t; sy += A[1] + (B[1] - A[1]) * t; sz += A[2] + (B[2] - A[2]) * t; c++
    }
    if (!c) continue
    cell[id(i, j, k)] = pos.length
    pos.push([min[0] + (i + sx / c) * h, min[1] + (j + sy / c) * h, min[2] + (k + sz / c) * h])
  }
  const S = [1, n[0], n[0] * n[1]]
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) {
    const o = id(i, j, k)
    for (let a = 0; a < 3; a++) {
      if (v[o] < 0 === v[o + S[a]] < 0) continue
      const u = S[(a + 1) % 3], w = S[(a + 2) % 3]
      const q = [cell[o - u - w], cell[o - w], cell[o], cell[o - u]]
      if (q.includes(-1)) continue
      quads.push(v[o] < 0 ? q : q.reverse())
    }
  }
  return { pos, quads }
}
