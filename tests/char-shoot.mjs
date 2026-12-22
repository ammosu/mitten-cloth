// 逐格截圖：node tests/char-shoot.mjs <資料夾> <每張推進幾格> [結束秒] [鏡頭JSON [[x,y,z],[tx,ty,tz]]]
import { open } from './browser.mjs'
import { mkdirSync, rmSync } from 'fs'
const [dir = 'out/char', every = '2', end = '10.5', cam] = process.argv.slice(2)
rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true })
const [w = 1280, h = 720, q = '?shot'] = (process.env.SHOT || '').split(',').filter(Boolean)
const { b, p, err } = await open(q, { width: +w, height: +h }); if (cam) await p.evaluate(c => __cam(...c), JSON.parse(cam))
for (let i = 0, t = 0; t < +end; i++) { t = await p.evaluate(n => __step(n), +every); await p.screenshot({ path: `${dir}/${String(i).padStart(4, '0')}.jpg`, type: 'jpeg', quality: 93 }) }
await b.close(); console.log(err.length ? err.join('\n') : 'ok'); process.exit(err.length ? 1 : 0)
