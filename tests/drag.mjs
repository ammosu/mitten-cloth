// 戴著時從多個位置往各方向用力拉，檢查面心與頂點是否穿進手
import { Sim, handPose } from '../src/sim.js'
import { handSDF } from '../src/hand.js'
const o = new Float64Array(4), tr = new Sim(); let worst = 1e9, fail = 0, n = 0
for (const at of [[5, 0, 2.5], [5, 0, -2.5], [12, 0, 2], [9, 6, 0], [-4, 0, 2.5], [14, -3, 0]])
  for (const dir of [[0, 18, 0], [0, -18, 0], [0, 0, 18], [0, 0, -18], [18, 0, 0], [-18, 0, 0]]) {
    tr.reset(); for (let i = 0; i < 20; i++) tr.step()
    let b = 0, bd = 1e9; for (let i = 0; i < tr.nCloth; i++) { const d = Math.hypot(...at.map((v, a) => tr.x[i * 3 + a] - v)); if (d < bd) { bd = d; b = i } }
    const p = [...tr.x.slice(b * 3, b * 3 + 3)]; tr.grab(p); let m = 1e9
    for (let f = 1; f <= 45; f++) {
      tr.drag.pos = p.map((v, a) => v + dir[a] * Math.min(1, f / 15)); tr.step()
      const h = handPose(tr.t), c = Math.cos(h.a), s = Math.sin(h.a), T = tr.mesh.tris, x = tr.x
      for (let t = 0; t < T.length; t += 3) { const [i, j, k] = [T[t] * 3, T[t + 1] * 3, T[t + 2] * 3], u = (x[i] + x[j] + x[k]) / 3 - h.x, v = (x[i + 1] + x[j + 1] + x[k + 1]) / 3 - h.y; m = Math.min(m, handSDF(c * u + s * v, -s * u + c * v, (x[i + 2] + x[j + 2] + x[k + 2]) / 3, o)) }
    }
    n++; worst = Math.min(worst, m); if (m < 0 || tr.x.some(Number.isNaN)) { fail++; console.log('穿透', at, dir, (m * 10).toFixed(1) + 'mm') }
  }
console.log(`拉扯 ${n} 組，失敗 ${fail}，布中心面離手最近 ${(worst * 10).toFixed(1)} mm`); process.exit(fail ? 1 : 0)
