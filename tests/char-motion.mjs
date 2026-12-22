// 動作連貫度：手套重心、手、頭的速度與突跳；頭髮穿進袖子／手套的深度；手套被拉長多少
import { open } from './browser.mjs'
const { b, p, err } = await open(process.argv[2] ?? '?shot')
const r = await p.evaluate(() => {
  const s = __sim, c = __ch, hum = c.vrm.humanoid, V = c.f.constructor, W = n => hum.getNormalizedBoneNode(n).getWorldPosition(new V()).multiplyScalar(100)
  const js = [...c.vrm.springBoneManager.joints].filter(j => /Hair/.test(j.bone.name) && j.child), len = () => { let a = [0, 0, 0], b = [0, 0, 0], n = 0, m = 0; for (let i = 0; i < s.nCloth; i++) { const x = s.rest[i * 3]; if (x > 12) { for (let k = 0; k < 3; k++) a[k] += s.x[i * 3 + k]; n++ } else if (x < -2) { for (let k = 0; k < 3; k++) b[k] += s.x[i * 3 + k]; m++ } } return Math.hypot(...a.map((v, k) => v / n - b[k] / m)) }
  s.reset(); const L0 = len(), T = [], names = ['手套', '右手', '頭'], prev = [], pv = [], pk = names.map(() => ({ 速: 0, 速於: 0, 跳: 0, 跳於: 0 })); let hs = 0, hsAt = 0, hg = 0, hgAt = 0, swing = 0, swAt = 0, stretch = 0, stAt = 0
  const seg = (q, a, b) => { const d = b.clone().sub(a), t = Math.min(1, Math.max(0, q.clone().sub(a).dot(d) / d.lengthSq())); return q.distanceTo(a.clone().addScaledVector(d, t)) }
  while (s.t < 9.6) {
    s.step(); const g = new V(); for (let i = 0; i < s.nCloth; i++) g.x += s.x[i * 3], g.y += s.x[i * 3 + 1], g.z += s.x[i * 3 + 2]; g.multiplyScalar(1 / s.nCloth)
    const now = [g, W('rightHand'), W('head')]
    now.forEach((q, k) => { if (prev[k]) { const v = q.clone().sub(prev[k]).multiplyScalar(60); const sp = v.length(); if (sp > pk[k].速) { pk[k].速 = sp; pk[k].速於 = s.t } if (pv[k]) { const a = v.distanceTo(pv[k]); if (a > pk[k].跳) { pk[k].跳 = a; pk[k].跳於 = s.t } } pv[k] = v } prev[k] = q })
    const l = len() / L0; if (l > stretch) { stretch = l; stAt = s.t }
    if (s.frame % 4) continue
    const A = ['right', 'left'].map(d => [W(d + 'UpperArm'), W(d + 'LowerArm')]), H = now[2]
    for (const j of js) { const q = j.child.getWorldPosition(new V()).multiplyScalar(100)
      for (const [a, e] of A) { const d = 5 - seg(q, a, a.clone().lerp(e, .8)); if (d > hs) { hs = d; hsAt = s.t } }
      if (s.handClear && s.t < 7) { let m = 1e9; for (let i = 0; i < s.nCloth; i += 5) m = Math.min(m, Math.hypot(q.x - s.x[i * 3], q.y - s.x[i * 3 + 1], q.z - s.x[i * 3 + 2])); if (1.2 - m > hg) { hg = 1.2 - m; hgAt = s.t } }
      const w = Math.abs(q.x - H.x); if (w > swing) { swing = w; swAt = s.t } }
  }
  const f = v => +v.toFixed(2); return { 動作: Object.fromEntries(names.map((n, k) => [n, `最快 ${f(pk[k].速)} cm/s @${f(pk[k].速於)}  單格速度突變 ${f(pk[k].跳)} cm/s @${f(pk[k].跳於)}`])), 頭髮進袖cm: `${f(hs)} @${f(hsAt)}`, 頭髮進手套cm: `${f(hg)} @${f(hgAt)}`, 頭髮最外cm: `${f(swing)} @${f(swAt)}`, 手套拉長: `${f(stretch)} 倍 @${f(stAt)}` }
}); console.log(r, err.join()); await b.close()
