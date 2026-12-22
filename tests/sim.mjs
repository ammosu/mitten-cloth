// 跑完整段，量穿透、拉伸、耗時與最終狀態
import { Sim, handPose, T, TABLE_Y, FPS } from '../src/sim.js'
import { handSDF } from '../src/hand.js'
import { loopLevel, applyLevel, vertexNormals } from '../src/mesh.js'
const th = process.argv.find(a => a.startsWith('--t='))
const s = new Sim(th ? { thickness: +th.slice(4) } : {}), o = new Float64Array(4), M = s.mesh, log = process.argv.includes('-v')
const L1 = loopLevel(s.nCloth, M.tris), L2 = loopLevel(L1.n, L1.tris)
const a = new Float64Array(L1.n * 3), b = new Float64Array(L2.n * 3), nn = new Float64Array(L2.n * 3)
console.log(`計算點 ${s.nCloth}，約束 ${s.cA.length}，細分後 ${L2.n} 點 / ${L2.tris.length / 3} 面，夾點 ${s.tip.length}`)
const d = (x, y, z, h) => { const c = Math.cos(h.a), q = Math.sin(h.a), u = x - h.x, w = y - h.y; return handSDF(c * u + q * w, -q * u + c * w, z, o) }
let minMid = 1e9, minIn = 1e9, atIn = 0, maxSt = 0, atSt = 0, ms = 0, worst = 0, nan = false, bad = 0
for (let f = 0; f < T.end * FPS; f++) {
  const t0 = performance.now(); s.step(); const dt = performance.now() - t0; if (f > 30) { ms += dt; worst = Math.max(worst, dt) }
  if (s.x.some(Number.isNaN)) { nan = true; console.log('NaN', f); break }
  const h = handPose(s.t), x = s.x
  let fm = 1e9, fs = 0
  for (let t = 0; t < M.tris.length; t += 3) { const [i, j, k] = [0, 1, 2].map(q => M.tris[t + q] * 3); fm = Math.min(fm, d((x[i] + x[j] + x[k]) / 3, (x[i + 1] + x[j + 1] + x[k + 1]) / 3, (x[i + 2] + x[j + 2] + x[k + 2]) / 3, h)) }
  applyLevel(L1, x, a); applyLevel(L2, a, b); vertexNormals(b, L2.tris, nn)
  let fi = 1e9; for (let i = 0; i < b.length; i += 3) { const H = s.opt.thickness / 2, q = d(b[i] - nn[i] * H, b[i + 1] - nn[i + 1] * H, b[i + 2] - nn[i + 2] * H, h); if (q < fi) fi = q; if (q < 0) bad++ }
  for (let i = 0; i < s.edges.length; i += 2) { const p = s.edges[i] * 3, q = s.edges[i + 1] * 3, R = s.rest; const l = Math.hypot(x[p] - x[q], x[p + 1] - x[q + 1], x[p + 2] - x[q + 2]) / Math.hypot(R[p] - R[q], R[p + 1] - R[q + 1], R[p + 2] - R[q + 2]); fs = Math.max(fs, l) }
  if (fi < minIn) { minIn = fi; atIn = s.t } if (fs > maxSt) { maxSt = fs; atSt = s.t } minMid = Math.min(minMid, fm)
  if (log && f % 20 === 0) console.log(s.t.toFixed(2), '面心', (fm * 10).toFixed(1), '內層', (fi * 10).toFixed(1), 'mm 拉伸', fs.toFixed(2), 'vmax', s.vmax.toFixed(0), 'clear', s.handClear, 'pairs', s.pairs.length / 2, dt.toFixed(1) + 'ms')
}
let lo = 1e9, hi = -1e9, cx = 0; for (let i = 0; i < s.nCloth; i++) { lo = Math.min(lo, s.x[i * 3 + 1]); hi = Math.max(hi, s.x[i * 3 + 1]); cx += s.x[i * 3] / s.nCloth }
const r = { 布中心面到手最小mm: +(minMid * 10).toFixed(2), 畫面內層到手最小mm: +(minIn * 10).toFixed(2), 發生於: +atIn.toFixed(2), 穿入頂點次數: bad, 最大拉伸: +maxSt.toFixed(3), 拉伸於: +atSt.toFixed(2), 平均ms: +(ms / (T.end * FPS - 30)).toFixed(2), 最慢ms: +worst.toFixed(1), 手已離開: s.handClear, 休眠: s.asleep, 離桌mm: +((lo - TABLE_Y) * 10).toFixed(2), 高度cm: +(hi - TABLE_Y).toFixed(2), 中心x: +cx.toFixed(1) }
console.log(r)
const ok = !nan && minIn >= 0 && s.handClear && s.asleep && lo >= TABLE_Y
console.log(ok ? 'PASS' : 'FAIL'); process.exit(ok ? 0 : 1)
