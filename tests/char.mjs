// 角色版量測：node tests/char.mjs [厚度:挺度...]（各厚度平行跑）
import { open } from './browser.mjs'
const L = process.argv.slice(2).map(a => a.split(':').map(Number)); if (!L.length) L.push([.75, .035])
const ok = await Promise.all(L.map(async ([t, k = .035]) => { const { b, p, err } = await open(); const r = await p.evaluate(([t, k]) => __measure(t, k), [t, k]); await b.close()
  const pass = !r.NaN && !err.length && r.內層最近mm > 0 && r.皮膚凸出mm < 1 && r.手離桌mm > 0 && r.手已離開 && r.休眠; console.log('厚度', t, '挺度', k, r, err.join(), pass ? 'PASS' : 'FAIL'); return pass }))
process.exit(ok.every(Boolean) ? 0 : 1)
