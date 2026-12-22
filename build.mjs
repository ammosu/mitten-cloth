import { build } from 'esbuild'
import { readFileSync, writeFileSync, mkdirSync } from 'fs'
mkdirSync('dist', { recursive: true })
const html = readFileSync('src/index.html', 'utf8')
async function make(entry, out, head = '') {
  const r = await build({ entryPoints: [entry], bundle: true, minify: true, format: 'esm', write: false })
  const js = r.outputFiles[0].text.replace(/<\/script/g, '<\\/script')
  writeFileSync(out, (head ? html.replace('min="0.2" max="0.6" step="0.02" value="0.42"', 'min="0.3" max="0.85" step="0.05" value="0.75"').replace('</label></div>', '</label><label>挺度<input id="stiff" type="range" min="0.01" max="0.06" step="0.005" value="0.035"></label></div>') : html).replace('<script type="module">', () => head + '<script type="module">').replace('/*BUNDLE*/', () => js)); console.log(out)
}
const vrm = readFileSync('assets/vrm/VRM1_Constraint_Twist_Sample.vrm').toString('base64')
await Promise.all([make('src/main.js', 'dist/index.html'), make('src/char/main.js', 'dist/character.html', `<script>window.VRM_URL="data:application/octet-stream;base64,${vrm}"</script>`)])
