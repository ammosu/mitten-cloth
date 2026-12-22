// 即時模式：幀率、拉扯、按鈕、手機寬度
import { chromium } from 'playwright-core'
import { homedir } from 'os'
const b = await chromium.launch({ executablePath: homedir() + '/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome', headless: true, args: ['--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] })
const p = await b.newPage({ viewport: { width: 1280, height: 720 } }), err = []
p.on('pageerror', e => err.push(e.message)); p.on('console', m => m.type() === 'error' && err.push(m.text()))
await p.goto('file://' + process.cwd() + '/dist/index.html'); await p.waitForFunction('window.__READY__')
await p.waitForTimeout(1000)
console.log('fps', await p.evaluate(() => new Promise(r => { let n = 0, t0 = performance.now(); const f = () => { n++; const d = performance.now() - t0; d > 3000 ? r((n / d * 1000).toFixed(1)) : requestAnimationFrame(f) }; f() })))
await p.waitForFunction(() => __sim.asleep, null, { timeout: 40000 })
// 把手套提起來
await p.mouse.move(640, 350); await p.mouse.down(); console.log('抓到布', await p.evaluate(() => __sim.drag?.pts.length))
await p.mouse.move(640, 130, { steps: 25 }); await p.waitForTimeout(900)
console.log('提起後最高點離桌 cm', await p.evaluate(() => { let m = -99; for (let i = 0; i < __sim.nCloth; i++) m = Math.max(m, __sim.x[i * 3 + 1]); return +(m + 24).toFixed(1) }))
await p.screenshot({ path: 'out/ui-drag.png' }); await p.mouse.up(); await p.waitForTimeout(3500)
console.log('放開後', await p.evaluate(() => ({ 休眠: __sim.asleep, NaN: __sim.x.some(Number.isNaN), 最高: +(Math.max(...[...Array(__sim.nCloth).keys()].map(i => __sim.x[i * 3 + 1])) + 24).toFixed(1) })))
await p.screenshot({ path: 'out/ui-drop.png' })
await p.click('#replay'); await p.waitForTimeout(300); console.log('重播後 t', await p.evaluate(() => __sim.t.toFixed(2)))
await p.waitForTimeout(2600); await p.click('#mesh'); await p.waitForTimeout(100); await p.screenshot({ path: 'out/ui-mesh.png' })
await p.setViewportSize({ width: 390, height: 800 }); await p.waitForTimeout(300); await p.screenshot({ path: 'out/ui-phone.png' })
await b.close(); console.log(err.length ? err.join('\n') : '無錯誤')
