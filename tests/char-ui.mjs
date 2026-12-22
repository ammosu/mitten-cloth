// 即時模式：幀率、拉布、重播、網格、手機寬度
import { open } from './browser.mjs'
const { b, p, err } = await open('')
const fps = () => p.evaluate(() => new Promise(r => { let n = 0, t0 = performance.now(), s0 = __sim.t; const f = () => { n++; const d = performance.now() - t0; d > 2500 ? r(`${(n / d * 1000).toFixed(1)} fps，模擬速度 ${((__sim.t - s0) / d * 1000).toFixed(2)}×`) : requestAnimationFrame(f) }; f() }))
await p.evaluate(() => document.getElementById('replay').click()); console.log('脫手套時', await fps()); console.log('垂掛落桌時', await fps())
await p.waitForFunction(() => __sim.asleep, null, { timeout: 30000 })
const xy = await p.evaluate(() => { const s = __sim; let i = 0; for (let k = 0; k < s.nCloth; k++) if (s.x[k * 3 + 1] > s.x[i * 3 + 1]) i = k; return __screen([...s.x.slice(i * 3, i * 3 + 3)]) })
await p.mouse.move(xy[0], xy[1] + 6); await p.mouse.down(); console.log('抓到布點', await p.evaluate(() => __sim.drag?.pts.length ?? 0))
await p.mouse.move(xy[0], xy[1] - 160, { steps: 20 }); await p.waitForTimeout(800); await p.screenshot({ path: 'out/cui-drag.png' })
console.log('最高離桌 cm', await p.evaluate(() => +(Math.max(...[...Array(__sim.nCloth).keys()].map(i => __sim.x[i * 3 + 1])) - 99).toFixed(1)))
await p.mouse.up(); await p.waitForTimeout(2500); console.log('放開後休眠', await p.evaluate(() => __sim.asleep), 'NaN', await p.evaluate(() => __sim.x.some(Number.isNaN)))
await p.click('#mesh'); await p.click('#replay'); await p.waitForTimeout(1900); await p.screenshot({ path: 'out/cui-mesh.png' })
await p.setViewportSize({ width: 390, height: 800 }); await p.waitForTimeout(300); await p.screenshot({ path: 'out/cui-phone.png' })
await b.close(); console.log(err.length ? err.join('\n') : '無錯誤')
