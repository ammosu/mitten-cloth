// 逐格錄影：node tests/shoot.mjs [輸出資料夾] [每張推進幾格] [near＝近景固定鏡頭]
import { chromium } from 'playwright-core'
import { mkdirSync, rmSync } from 'fs'
import { homedir } from 'os'
const [dir = 'out/frames', every = '2', near] = process.argv.slice(2)
rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true })
const b = await chromium.launch({ executablePath: homedir() + '/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome', headless: true, args: ['--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] })
const p = await b.newPage({ viewport: { width: 1280, height: 720 } }), err = []
p.on('pageerror', e => err.push(e.message)); p.on('console', m => m.type() === 'error' && err.push(m.text()))
await p.goto('file://' + process.cwd() + '/dist/index.html?shot')
await p.waitForFunction('window.__READY__', null, { timeout: 30000 }).catch(e => err.push(e.message))
if (err.length) { console.log(err.join('\n')); await b.close(); process.exit(1) }
console.log(await p.evaluate(() => { const e = __gl.getExtension('WEBGL_debug_renderer_info'); return __gl.getParameter(e.UNMASKED_RENDERER_WEBGL) }))
if (near) await p.evaluate(() => __cam([8, 6, 62], [5, -1, 0]))
for (let i = 0, t = 0; t < 8.9; i++) { t = await p.evaluate(n => __step(n), +every); await p.screenshot({ path: `${dir}/${String(i).padStart(4, '0')}.jpg`, type: 'jpeg', quality: 93 }) }
await b.close(); if (err.length) { console.log(err.join('\n')); process.exit(1) } console.log('ok')
