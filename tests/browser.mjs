import { chromium } from 'playwright-core'
import { homedir } from 'os'
export async function open(query = '?shot', size = { width: 1280, height: 720 }) {
  const b = await chromium.launch({ executablePath: homedir() + '/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome', args: ['--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'] })
  const p = await b.newPage({ viewport: size }), err = []
  p.on('pageerror', e => err.push(e.stack || e.message)); p.on('console', m => m.type() === 'error' && err.push(m.text()))
  await p.goto('file://' + process.cwd() + '/dist/character.html' + query)
  for (let i = 0; i < 250 && !err.length && !await p.evaluate(() => window.__READY__); i++) await p.waitForTimeout(100)
  if (!err.length && !await p.evaluate(() => window.__READY__)) err.push('載入逾時')
  if (err.length) { console.log(err.join('\n')); await b.close(); process.exit(1) }
  return { b, p, err }
}
