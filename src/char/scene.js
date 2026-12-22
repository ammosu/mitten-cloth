// 冬天的室內：柔焦窗景（雪由時間算出，可重現）、桌子、馬克杯與橘子
import * as THREE from 'three'
import { TABLE } from './character.js'
const LINE = '#33131a'
/** 與角色同一套的兩階卡通材質 */
export function toon(color, shade = [.74, .78, .93]) {
  const m = new THREE.MeshToonMaterial({ color })
  m.onBeforeCompile = s => {
    s.fragmentShader = s.fragmentShader.replace('#include <gradientmap_pars_fragment>', `float gSh = 1.;
      vec3 getGradientIrradiance(vec3 n, vec3 l){ return mix(vec3(${shade.join(',')}), vec3(1.), smoothstep(.22, .3, dot(n,l)) * smoothstep(.35, .65, gSh)); }`)
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace(/directLight\.color \*= \( directLight\.visible && receiveShadow \) \?/g, 'gSh = ( directLight.visible && receiveShadow ) ?'))
  }
  m.customProgramCacheKey = () => 'prop' + shade
  return m
}
const line = () => { const m = new THREE.MeshBasicMaterial({ color: LINE, side: THREE.BackSide }); m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position + normal * .09;') }; m.customProgramCacheKey = () => 'propline'; return m }
export function winter(scene) {
  const root = new THREE.Group(); root.scale.setScalar(.01); scene.add(root)
  const add = (geo, mat, x, y, z, p = root, out = true) => { const g = new THREE.Group(), a = new THREE.Mesh(geo, mat); a.castShadow = a.receiveShadow = true; g.add(a); if (out) g.add(new THREE.Mesh(geo, line())); g.position.set(x, y, z); p.add(g); return g }
  // 窗景
  const uT = { value: 0 }, bg = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 3), new THREE.ShaderMaterial({ uniforms: { uT }, depthWrite: false,
    vertexShader: 'varying vec2 p;void main(){ p=vec2(position.x,position.y+1.35); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec2 p;uniform float uT;
      float h(vec2 q){ q=fract(q*vec2(123.34,456.21)); q+=dot(q,q+45.32); return fract(q.x*q.y); }
      float box(vec2 q,vec2 c,vec2 s,float b){ vec2 d=abs(q-c)-s; return 1.-smoothstep(-b,b,max(d.x,d.y)); }
      float snow(vec2 q,float s,float v,float r,float k){ q.y+=uT*v; q.x+=sin(uT*.6+q.y*3.+k)*.03; vec2 g=q*s,i=floor(g),f=fract(g)-.5; float a=h(i+k); vec2 o=(vec2(h(i+k+3.1),h(i+k+7.7))-.5)*.5; return (1.-smoothstep(r*.35,r,length(f-o)))*step(.45,a); }
      float fir(vec2 q,float x,float w,float t){ float y=clamp((t-q.y)/1.1,0.,1.); float e=w*y*(.8+.2*sin(q.y*26.)); return (1.-smoothstep(e-.05,e+.05,abs(q.x-x)))*step(q.y,t+.02); }
      void main(){
        vec3 wall=mix(vec3(.80,.72,.66),vec3(.90,.85,.79),smoothstep(.4,2.2,p.y)); wall+=vec3(.16,.09,.02)*exp(-length((p-vec2(-.95,1.62))*vec2(1.,1.2))*2.4);
        vec3 sky=mix(vec3(.80,.87,.93),vec3(.55,.68,.80),smoothstep(.9,2.2,p.y)); vec3 o=sky;
        o=mix(o,vec3(.56,.68,.74),.75*max(fir(p,.42,.30,1.62),fir(p,1.28,.34,1.78))); o=mix(o,vec3(.40,.54,.60),.8*fir(p,.88,.32,1.5));
        o=mix(o,vec3(.94,.96,.98),1.-smoothstep(.98,1.1,p.y+.03*sin(p.x*5.)));
        o=mix(o,vec3(1.),.75*snow(p,7.,.16,.24,1.)); o=mix(o,vec3(1.),.6*snow(p+.37,11.,.11,.22,5.)); o=mix(o,vec3(1.),.4*snow(p+.71,17.,.07,.2,9.));
        float frame=box(p,vec2(.85,1.5),vec2(.78,.66),.03), glass=box(p,vec2(.47,1.5),vec2(.33,.58),.02)+box(p,vec2(1.23,1.5),vec2(.33,.58),.02);
        vec3 c=mix(wall,vec3(.97,.95,.92),frame); c=mix(c,o,clamp(glass,0.,1.));
        c=mix(c,vec3(.60,.46,.38),box(p,vec2(-1.12,1.32),vec2(.44,.02),.018));                         // 層架：書、小盆栽、暖燈
        c=mix(c,vec3(.44,.56,.60),box(p,vec2(-1.17,1.45),vec2(.04,.11),.018)); c=mix(c,vec3(.76,.42,.38),box(p,vec2(-1.08,1.435),vec2(.035,.095),.018)); c=mix(c,vec3(.88,.80,.62),box(p,vec2(-1.,1.46),vec2(.035,.12),.018));
        c=mix(c,vec3(.55,.42,.36),box(p,vec2(-.8,1.38),vec2(.012,.05),.014)); vec2 l=p-vec2(-.8,1.5); c+=vec3(.20,.12,.03)*exp(-dot(l,l)*14.);
        c=mix(c,vec3(1.,.90,.68),1.-smoothstep(-.02,.02,max(abs(l.y)-.075,abs(l.x)-(.095-.5*l.y)*.85)));
        gl_FragColor=vec4(pow(c,vec3(2.2)),1.);
        #include <colorspace_fragment>
      }` }))
  bg.position.set(0, 1.35, -1.25); bg.renderOrder = -1; scene.add(bg)
  // 桌子
  const wood = document.createElement('canvas'); wood.width = 1024; wood.height = 256; { const g = wood.getContext('2d'); g.fillStyle = '#d2a679'; g.fillRect(0, 0, 1024, 256); g.lineWidth = 2; let s = 5; const r = () => (s = s * 16807 % 2147483647) / 2147483647; g.strokeStyle = 'rgba(150,100,62,.32)'; for (let i = 0; i < 26; i++) { const y = r() * 256, x = r() * 1024, l = 90 + r() * 320; g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + l * .3, y + r() * 5, x + l * .7, y - r() * 5, x + l, y); g.stroke() } g.strokeStyle = 'rgba(110,66,42,.55)'; for (const y of [85, 170]) { g.beginPath(); g.moveTo(0, y); g.lineTo(1024, y); g.stroke() } }
  const wt = new THREE.CanvasTexture(wood); wt.colorSpace = THREE.SRGBColorSpace; wt.anisotropy = 8
  const tm = toon('#ffffff', [.70, .66, .74]); tm.map = wt
  const table = new THREE.Mesh(new THREE.BoxGeometry(240, 3, 50), tm); table.position.set(0, TABLE.y - 1.5, TABLE.z + 25); table.receiveShadow = table.castShadow = true; root.add(table)
  const edge = new THREE.Mesh(new THREE.BoxGeometry(240, .16, .16), new THREE.MeshBasicMaterial({ color: LINE })); edge.position.set(0, TABLE.y, TABLE.z); root.add(edge)
  // 馬克杯
  const V2 = (x, y) => new THREE.Vector2(x, y), cup = new THREE.LatheGeometry([V2(0, 0), V2(3.3, 0), V2(3.9, .5), V2(4.1, 2), V2(4.1, 8.6), V2(4.3, 9), V2(4, 9.2), V2(3.7, 8.8), V2(3.7, 7.6), V2(0, 7.6)], 48)
  const mug = add(cup, toon('#e9e4da'), -43, TABLE.y, 27)
  { const h = add(new THREE.TorusGeometry(2.5, .62, 12, 28, Math.PI * 1.15), toon('#e9e4da'), -4.1, 4.7, 0, mug); h.rotation.z = Math.PI * .43 }
  { const c = new THREE.Mesh(new THREE.CircleGeometry(3.68, 40), new THREE.MeshBasicMaterial({ color: '#7a4a35' })); c.rotation.x = -Math.PI / 2; c.position.y = 7.9; mug.add(c) }
  for (const [y, c] of [[2.6, '#c9414c'], [3.7, '#c9414c']]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(4.16, 4.16, .55, 48, 1, true), toon(c)); b.position.y = y; b.receiveShadow = true; mug.add(b) }
  mug.rotation.y = .5
  const steam = new THREE.Mesh(new THREE.PlaneGeometry(9, 17), new THREE.ShaderMaterial({ uniforms: { uT }, transparent: true, depthWrite: false, vertexShader: 'varying vec2 u;void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec2 u;uniform float uT; float w(float x,float k){ float c=.5+(.07+.12*u.y)*sin(u.y*7.-uT*1.7+k)+x; return 1.-smoothstep(.02,.07+.07*u.y,abs(u.x-c)); }
      void main(){ float a=max(w(-.13,0.),w(.13,2.1))*smoothstep(0.,.15,u.y)*(1.-smoothstep(.35,1.,u.y)); gl_FragColor=vec4(1.,1.,1.,a*.5); }` })); steam.position.set(-43, TABLE.y + 17.5, 27); root.add(steam)
  // 橘子
  const bump = new THREE.SphereGeometry(4, 40, 28); { const P = bump.attributes.position; for (let i = 0; i < P.count; i++) { const y = P.getY(i) / 4; P.setY(i, P.getY(i) * .8 - .45 * Math.exp(-(1 - y) * 14)) } bump.computeVertexNormals() }
  for (const [x, z, s, r] of [[45.5, 25, 1, .2], [54, 23, .94, 1.9]]) { const o = add(bump, toon('#f29a3a', [.86, .66, .62]), x, TABLE.y + 3.2 * s, z); o.scale.setScalar(s); o.rotation.set(.18, r, -.1); add(new THREE.IcosahedronGeometry(.42, 1), toon('#6f8f4e'), 0, 2.95, 0, o) }
  return { tick: t => { uT.value = t } }
}
