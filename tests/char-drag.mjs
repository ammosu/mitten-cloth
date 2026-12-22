// 戴著時從 6 處往 6 個方向硬拉 0.75 秒，量內層離手（分兩頁平行）
import { open } from './browser.mjs'
const at = [[5, 0, 3], [5, 0, -3], [12, 0, 2], [8, 5, -2], [-3, 0, 3], [11, -3, 0]]
const R = await Promise.all([at.slice(0, 3), at.slice(3)].map(async A => { const { b, p } = await open(); const r = await p.evaluate(A => {
  const s = __sim, c = s.col, o = new Float64Array(7), out = []
  for (const q of A) for (const d of [[0, 16, 0], [0, -16, 0], [0, 0, 16], [0, 0, -16], [16, 0, 0], [-16, 0, 0]]) {
    s.reset(); for (let i = 0; i < 15; i++) s.step(); let b = 0, bd = 1e9; for (let i = 0; i < s.nCloth; i++) { const e = Math.hypot(...q.map((v, a) => s.rest[i * 3 + a] - v)); if (e < bd) { bd = e; b = i } }
    const p = [...s.x.slice(b * 3, b * 3 + 3)]; s.grab(p); let m = 1e9
    for (let f = 1; f <= 45; f++) { s.drag.pos = p.map((v, a) => v + d[a] * Math.min(1, f / 15)); s.step(); if (f % 3) continue; const P = __inner(); for (let i = 0; i < P.length; i += 3) m = Math.min(m, c.sdf(c.hand, P[i], P[i + 1], P[i + 2], o)) }
    out.push([q, d, +(m * 10).toFixed(2)]) } return out }, A); await b.close(); return r }))
const L = R.flat(), bad = L.filter(r => !(r[2] >= 0)); console.log(`硬拉 ${L.length} 組，穿透 ${bad.length} 組，最近 ${Math.min(...L.map(r => r[2]))} mm`, bad.map(String)); process.exit(bad.length ? 1 : 0)
