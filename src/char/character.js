// 角色：載入 VRM、骨架動作、由皮膚量出碰撞膠囊。場景單位是公尺，布料與碰撞用公分。
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm'
import { Collider } from './collider.js'

const V = (...a) => new THREE.Vector3(...a), D = Math.PI / 180
export const TABLE = { y: 99, z: 13.5 }                       // 桌面高度與靠身體那一側的邊
export const T = { open: .55, bite: 1.05, pull: 1.35, pop: 2.15, out: 3.0, hover: 3.6, reached: 4.35, pinch: 4.65, drop: 4.9, carry: 5.05, laid: 6.8, rel: 6.95, back: 8.1, end: 9.7 }
export const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * t * (t * (6 * t - 15) + 10) }
const THUMB = +(new URLSearchParams(location.search).get('thumb') ?? -18)
const FING = ['Index', 'Middle', 'Ring', 'Little'], SEG = ['Proximal', 'Intermediate', 'Distal']

export class Character {
  static async load(url) {
    const l = new GLTFLoader(); l.register(p => new VRMLoaderPlugin(p))
    const c = new Character(); c.vrm = (await l.loadAsync(url)).userData.vrm; c.#init(); return c
  }
  curl = 0; curlV = 0
  tuck = { to: 15, a: -.1, b: .3 }                // 抽手時拇指收攏的角度與時機（相對鬆脫）
  set = { x: -9.5, y: 15, z: 25.5 }            // 放桌時捏合點的位置
  #init() {
    const { vrm } = this
    VRMUtils.combineSkeletons(vrm.scene); vrm.scene.traverse(o => { o.frustumCulled = false; if (o.isMesh) o.castShadow = o.receiveShadow = true })
    vrm.update(0); vrm.scene.updateMatrixWorld(true)
    this.rest = {}; for (const n of ['rightUpperArm', 'rightLowerArm', 'rightHand', 'leftUpperArm', 'leftLowerArm', 'leftHand', 'head']) this.rest[n] = this.at(n)
    this.at0 = Object.fromEntries(['hips', 'spine', 'chest', 'upperChest'].map(n => [n, this.at(n)]))
    for (const c of vrm.springBoneManager?.colliders ?? []) if (c.shape.radius > .02 && !/Head/.test(c.parent?.name)) c.shape.radius += .012   // 頭髮離寬鬆上衣遠一點
    vrm.scene.traverse(o => { for (const m of [].concat(o.material ?? [])) if (/^Tops/.test(m.name) && !m.isOutline) { m.color.set('#5f8f96'); m.shadeColorFactor.set('#3f6480') } })   // 上衣換成灰綠，奶白手套才跳得出來
    this.restAll = new Proxy({}, { get: (_, n) => this.rest[n] })
    // 嘴巴中心：取「aa」表情會移動的嘴部頂點
    this.#measure()
    const head = vrm.humanoid.getNormalizedBoneNode('head')
    this.mouthLocal = head.worldToLocal(this.mouth0.clone().multiplyScalar(.01))
    // 咬住那一刻的嘴巴位置，手腕路徑以它為基準
    this.f = V(.6, .74, -.32).normalize(); this.n = V(0, .4, .92)
    this.#body(T.bite); this.mBite = this.mouth(V())
    this.collider = this.#collider()
    // 由實際指尖位置反推手腕該到哪裡，讓手套尖端剛好進到嘴裡
    this.pose(T.bite); this.#sync()
    const m = this.links[this.midTip], tip = V(...m[3]), dir = tip.clone().sub(V(...m[0])).normalize(), w = this.at('rightHand')
    this.W1 = this.mBite.clone().sub(tip.sub(w)).addScaledVector(dir, -1.25).add(V(0, -1.1, 0))
  }
  /** 手套碰得到的皮膚（手腕往前臂 8 公分以內） */
  glovePts() { this.gloveIdx ??= (() => { const w = this.at('rightHand'), e = this.at('rightLowerArm').sub(w).normalize(); return this.handPts().map((p, i) => [V(...p).sub(w).dot(e), i]).filter(q => q[0] < 8).map(q => q[1]) })(); const P = this.handPts(); return this.gloveIdx.map(i => P[i]) }
  at(n) { return this.vrm.humanoid.getRawBoneNode(n).getWorldPosition(V()).multiplyScalar(100) }
  mouth(o) { return o.copy(this.mouthLocal).applyMatrix4(this.vrm.humanoid.getNormalizedBoneNode('head').matrixWorld).multiplyScalar(100) }
  skinPoints(re) {
    const out = [], v = V()
    this.vrm.scene.traverse(o => {
      if (!o.isSkinnedMesh) return
      const I = o.geometry.attributes.skinIndex, W = o.geometry.attributes.skinWeight
      for (const i of new Set(o.geometry.index.array)) { let b = 0; for (let k = 1; k < 4; k++) if (W.getComponent(i, k) > W.getComponent(i, b)) b = k
        if (re.test(o.name + '|' + o.skeleton.bones[I.getComponent(i, b)].name)) out.push([o, i]) }
    })
    return () => out.map(([o, i]) => { o.getVertexPosition(i, v); return v.applyMatrix4(o.matrixWorld).multiplyScalar(100).toArray() })
  }
  #measure() {
    const { vrm } = this, sum = V(), v = V(), a = V(); let w = 0
    const mm = []; vrm.scene.traverse(o => { if (o.isSkinnedMesh && o.morphTargetInfluences && /FACE|SKIN/.test([].concat(o.material)[0].name)) mm.push(o) })
    const grab = () => mm.map(o => [...Array(o.geometry.attributes.position.count).keys()].map(i => { o.getVertexPosition(i, v); return v.clone().applyMatrix4(o.matrixWorld).multiplyScalar(100) }))
    const A = grab(); vrm.expressionManager.setValue('aa', 1); vrm.expressionManager.update(); const B = grab(); vrm.expressionManager.setValue('aa', 0); vrm.expressionManager.update()
    let front = -1e9
    A.forEach((L, m) => L.forEach((p, i) => { const d = p.distanceTo(B[m][i]); if (d > .15 && Math.abs(p.x) < 1.2) front = Math.max(front, p.z) }))
    A.forEach((L, m) => L.forEach((p, i) => { const d = p.distanceTo(B[m][i]); if (d > .15 && Math.abs(p.x) < .6 && p.z > front - .5) { sum.addScaledVector(a.copy(p).add(B[m][i]).multiplyScalar(.5), d); w += d } }))
    this.mouth0 = sum.multiplyScalar(1 / w)
    // 手部：各膠囊半徑由 T-pose 皮膚量
    const pts = this.skinPoints(/Body.*\|J_(Bip|Roll)_R_(Hand|LowerArm|Index|Middle|Ring|Little|Thumb)/)().map(p => V(...p))
    const J = n => this.at('right' + n), chains = {}
    const X = V(-1, 0, 0)
    for (const f of FING) { const c = SEG.map(s => J(f + s)); const e = Math.min(...pts.filter(p => Math.abs(p.z - c[2].z) < .75 && p.x < c[2].x).map(p => p.x)); chains[f] = [...c, V(e, c[2].y, c[2].z)] }
    { const c = ['Metacarpal', 'Proximal', 'Distal'].map(s => J('Thumb' + s)), d = c[2].clone().sub(c[1]).normalize(); let m = 0; for (const p of pts) { a.copy(p).sub(c[2]); const t = a.dot(d); if (a.addScaledVector(d, -t).length() < 1.1) m = Math.max(m, t) } chains.Thumb = [...c, c[2].clone().addScaledVector(d, m)] }
    // 每個關節取一段皮膚截面，量中心與半徑（骨頭通常不在手指正中央）
    const slice = (p, d, half, keep) => {
      const u = Math.abs(d.y) < .9 ? V(0, 1, 0) : V(1, 0, 0); u.addScaledVector(d, -u.dot(d)).normalize(); const w = d.clone().cross(u), m = [1e9, -1e9, 1e9, -1e9]
      for (const s of pts) { a.copy(s).sub(p); if (Math.abs(a.dot(d)) > half) continue; const e = a.dot(u), g = a.dot(w); if (!keep(e, g)) continue; m[0] = Math.min(m[0], e); m[1] = Math.max(m[1], e); m[2] = Math.min(m[2], g); m[3] = Math.max(m[3], g) }
      return m[0] > m[1] ? null : { off: u.multiplyScalar((m[0] + m[1]) / 2).addScaledVector(w, (m[2] + m[3]) / 2), r: Math.max(m[1] - m[0], m[3] - m[2]) / 2, ry: (m[1] - m[0]) / 2 }
    }
    this.chains = {}
    for (const [f, c] of Object.entries(chains)) {
      const th = f === 'Thumb', off = [], r = []
      for (let i = 0; i < 3; i++) { const d = c[i + 1].clone().sub(c[i]).normalize(), q = slice(c[i], d, .7, (e, g) => th ? Math.hypot(e, g) < 1.5 : Math.abs(g) < .8 && Math.abs(e) < 1.4) || { off: V(), r: .75 }; off.push(q.off); r.push(Math.min(q.r, th ? 1.35 : .85)) }
      const d = c[3].clone().sub(c[2]), len = d.length(); r.push(r[2] * .85); off.push(d.multiplyScalar((len - r[3]) / len).add(off[2])); this.chains[f] = { r, off }
    }
    // 手掌四條與前臂
    this.palm = FING.map((f, i) => {
      const k = chains[f][0], one = x => { const p = V(x, 127.6, k.z), q = slice(p, X, .8, (e, g) => Math.abs(g) < .95 && Math.abs(e) < 2.5) || { off: V(), ry: 1.2 }; return { p: p.addScaledVector(V(0, 1, 0), q.off.y), r: q.ry } }
      return [one(this.rest.rightHand.x - 1.6), one(k.x + .5)]
    })
    const fa = x => { const p = V(x, this.rest.rightHand.y, this.rest.rightHand.z), q = slice(p, X, 1.2, (e, g) => Math.hypot(e, g) < 4.5) || { off: V(), r: 2.4 }; return { p: p.add(q.off), r: q.r } }
    this.fore = [fa(-37), fa(-52.5)]
    // 上衣（寬鬆）各高度的前後與左右範圍，做成橫放的膠囊
    const top = this.skinPoints(/Body_[1-4]\|J_(Bip_C|Sec_[RL]_Bust|Sec_[RL]_TopsUpperLeg|Bip_[RL]_Shoulder)/)().filter(q => q[1] < 129 && q[1] > 96)
    this.torso = [[100, 'hips'], [105, 'spine'], [110, 'chest'], [115, 'chest'], [120, 'upperChest'], [124.5, 'upperChest']].map(([y, bone]) => {
      const L = top.filter(q => Math.abs(q[1] - y) < 3.2 && Math.abs(q[0]) < 16), z = L.map(q => q[2]), x = L.map(q => Math.abs(q[0])), z1 = Math.max(...z), z0 = Math.min(...z), r = (z1 - z0) / 2
      return { y, bone, z: (z0 + z1) / 2, r, w: Math.max(1, Math.min(13, Math.max(...x)) - r) }
    })
    this.leftPts = this.skinPoints(/Body.*\|J_Bip_L_(Hand|Index|Middle|Ring|Little|Thumb)/)
    this.handPts = this.skinPoints(/Body.*\|J_(Bip|Roll)_R_(Hand|LowerArm|Index|Middle|Ring|Little|Thumb)/)
  }
  /** 世界旋轉寫成 normalized 骨頭的本地旋轉（父先子後呼叫） */
  #setWorld(name, q) { const b = this.vrm.humanoid.getNormalizedBoneNode(name); b.quaternion.copy(b.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q)); b.updateMatrixWorld(true) }
  #arm(side, W, f, n, pole) {
    const s = side === 'right' ? -1 : 1, h = this.vrm.humanoid, R = this.rest
    const S = h.getNormalizedBoneNode(side + 'UpperArm').getWorldPosition(V()).multiplyScalar(100)
    const a = R[side + 'UpperArm'].distanceTo(R[side + 'LowerArm']), b = R[side + 'LowerArm'].distanceTo(R[side + 'Hand'])
    const d = W.clone().sub(S), L = Math.min(d.length(), a + b - .05); d.normalize()
    const x = (a * a - b * b + L * L) / (2 * L), y = Math.sqrt(Math.max(0, a * a - x * x))
    const p = pole.clone().addScaledVector(d, -pole.dot(d)).normalize()
    const E = S.clone().addScaledVector(d, x).addScaledVector(p, y), w = S.clone().addScaledVector(d, L)
    const u = E.clone().sub(S).normalize(), l = w.sub(E).normalize(), hinge = u.clone().cross(l).normalize().multiplyScalar(-s)
    const q = (dir, up) => { const X = dir.clone().multiplyScalar(s), Y = up.clone().addScaledVector(dir, -up.dot(dir)).normalize(); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, X.clone().cross(Y))) }
    this.#setWorld(side + 'UpperArm', q(u, hinge)); this.#setWorld(side + 'LowerArm', q(l, hinge)); this.#setWorld(side + 'Hand', q(f, n))
  }
  /** 手的 T-pose 座標向量轉到目前的手掌方向 */
  #turn(o, f, n) { const Y = n.clone().addScaledVector(f, -n.dot(f)).normalize(), X = f.clone().negate(), Z = X.clone().cross(Y); return X.multiplyScalar(o.x).addScaledVector(Y, o.y).addScaledVector(Z, o.z) }
  /** 食指與拇指的關節角 q，以 w 的比例混入目前姿勢 */
  #fingers(q, w = 1) {
    const B = n => this.vrm.humanoid.getNormalizedBoneNode('right' + n).rotation, mix = (e, x, y, z) => e.set(e.x + (x - e.x) * w, e.y + (y - e.y) * w, e.z + (z - e.z) * w)
    mix(B('IndexProximal'), 0, 0, q[0]); mix(B('IndexIntermediate'), 0, 0, q[1]); mix(B('IndexDistal'), 0, 0, q[2])
    mix(B('ThumbMetacarpal'), q[3], q[4], q[5]); mix(B('ThumbProximal'), 0, q[6], q[7]); mix(B('ThumbDistal'), 0, q[8], q[9])
  }
  /** 解出拇指與食指指腹隔著 gap 公分相對的關節角（座標下降，T-pose 手掌朝下） */
  #solvePinch(gap, q0) {
    const H = this.vrm.humanoid.getNormalizedBoneNode('rightHand'), I = this.links[10], Th = this.links[7], cI = this.collider0[10], cT = this.collider0[7], rest = [32, 34, 16, 0, 0, 0, 0, 0, 0, 0].map(v => v * D), lim = [[-10, 70], [0, 75], [0, 45], [-60, 60], [-45, 45], [-45, 45], [-35, 35], [-25, 25], [-45, 25], [-20, 20]]
    const cost = q => {
      this.#fingers(q); H.updateMatrixWorld(true); this.#sync(); const i = V(...I[3]), t = V(...Th[3]), d = i.clone().sub(t), L = cI.rb + cT.rb + gap
      const e = d.distanceTo(V(0, L, 0)), di = i.clone().sub(V(...I[0])).normalize(), dt = t.clone().sub(V(...Th[0])).normalize()
      return e * e * 4 + 2 * Math.max(0, di.y + .75 > 0 ? 0 : -di.y - .75) + 1.2 * Math.max(0, -dt.x < .2 ? .2 + dt.x : 0) + q.reduce((u, v, k) => u + (v - rest[k]) ** 2 * (k > 6 ? .5 : .25), 0)
    }
    let q = [...q0], c = cost(q)
    for (let st = 16 * D; st > .2 * D; st *= .7) for (let r = 0; r < 4; r++) for (let k = 0; k < q.length; k++) for (const s of [st, -st]) { const v = [...q]; v[k] = Math.min(lim[k][1] * D, Math.max(lim[k][0] * D, v[k] + s)); const e = cost(v); if (e < c) { c = e; q = v } }
    cost(q); const m = V(...I[3]).add(V(...Th[3])).multiplyScalar(.5).sub(this.at0R)
    return { q, c, off: m }
  }
  /** 手腕彎折角度（前臂方向與手掌方向的夾角） */
  wrist(sd) { const h = this.vrm.humanoid, p = n => h.getNormalizedBoneNode(sd + n).getWorldPosition(V()), w = p('Hand'); return w.clone().sub(p('LowerArm')).angleTo(p('MiddleProximal').sub(w)) / D }
  /** 拇指與食指指尖中心（世界座標，公分） */
  pinchPoint() { return V(...this.links[10][3]).add(V(...this.links[7][3])).multiplyScalar(.5) }
  /** 軀幹與頭 */
  #body(t) {
    const h = this.vrm.humanoid, B = n => h.getNormalizedBoneNode(n)
    const bite = ss(.3, T.bite, t) * (1 - ss(T.pull, T.pull + .5, t)), tug = ss(T.pull, T.pull + .5, t) * (1 - ss(T.out - .4, T.out + .5, t))
    const st = ss(T.pull, T.pull + .45, t) * (1 - ss(T.pop - .03, T.pop + .13, t)), rc = ss(T.pop - .02, T.pop + .22, t) * (1 - ss(T.pop + .2, T.pop + .85, t))   // 使力／鬆脫後往後彈
    const lean = .95 * ss(T.out, T.reached, t) * (1 - ss(T.carry, T.laid, t)), look = ss(T.drop + .3, T.laid, t) * (1 - .85 * ss(T.back - .5, T.back + .4, t)), end = ss(T.back - .4, T.back + .5, t), br = Math.sin(t * 1.9) * .6
    B('spine').rotation.set((br * .5 + 13 * lean + 2 * bite - 3 * st - 3 * rc) * D, 0, (-.8 * st + .8 * rc) * D)
    B('chest').rotation.set((3 * lean) * D, (-3 * bite) * D, 0)
    B('neck').rotation.set((4 * bite - 5 * tug + 2 * lean + 5 * look + 2 * st - 2.5 * rc) * D, (-5 * bite + 3 * tug) * D, 0)
    B('head').rotation.set((3 * bite - 6 * tug + 1 * lean + 9 * look + 3 * st - 3.5 * rc - 3 * end) * D, (-6 * bite + 4 * tug + 4 * look + 1.2 * Math.sin(t * 22) * st) * D, (2 * bite - 1.5 * tug + 3 * look - 1.5 * st + 1.5 * rc + 5 * end) * D)
    B('hips').updateMatrixWorld(true)
  }
  pose(t) {
    const { vrm } = this, h = vrm.humanoid, L = (a, b, u) => a.clone().lerp(b, u)
    this.#body(t)
    // 右手：抬手 → 咬住 → 沿手指反方向抽出 → 從側面靠近 → 捏住 → 放到桌上 → 收回
    const W1 = this.W1 ?? this.mBite.clone().addScaledVector(this.f, -15)
    const W0 = V(-15, 117, 20), W2 = W1.clone().add(V(-12, -18, 7)), WH = V(-25, 121, 21), W3 = V(-25, TABLE.y + 3.5, 23)
    const up = ss(0, T.bite - .08, t), pull = .19 * ss(T.pull, T.pop - .1, t) + .81 * ss(T.pop - .08, T.out - .02, t), aw = ss(T.out - .15, T.hover, t), rc = ss(T.hover - .15, T.reached, t), bk = ss(T.rel + .45, T.back, t)
    const c1 = ss(T.carry, T.carry + 1, t), c2 = ss(T.carry + .75, T.laid, t), rt = ss(T.rel + .12, T.rel + .75, t)
    const strain = ss(T.pull, T.pull + .35, t) * (1 - ss(T.pop - .05, T.pop + .12, t)), wig = Math.sin((t - T.pull) * 24) * .35 * strain   // 使力時手微微發抖
    const fr = ss(T.pop + .25, T.out - .05, t)     // 手指一離開手套，手腕就順著前臂轉正
    const f = L(L(L(L(L(L(V(.45, .78, .32), this.f, up), V(.5, .84, -.12), pull), V(.5, .32, .8), fr), V(.8, .36, .3), aw), V(.8, .28, .37), c2), V(.3, .02, .95), bk).normalize()
    const n = L(L(L(L(L(V(-.35, -.2, .92), this.n, up), V(-.45, .75, .5), fr), V(-.3, .12, 1), aw), V(-.27, .22, .96), c2), V(0, 1, .05), bk); f.x += wig * .03; f.normalize()
    // 捏合點的路徑：手套上的抓取點 → 往前帶離身體 → 放低到剛好碰桌就放開，讓有型的手套自己倒平
    const G = (this.grabAt?.clone() ?? V(-2, 129, 14)).add(V(0, 0, 1.4)), P = L(L(G, V(this.set.x + 1, TABLE.y + this.set.y + 4, 26), c1), V(this.set.x, TABLE.y + this.set.y, this.set.z), c2);
    const Wp = P.clone().sub(this.#turn(this.pinchOff ?? V(-9, -2, 3), f, n)).add(V(-8.5, 1.6, .5).multiplyScalar(rt))   // 放開後先沿手指反方向退出
    const W = L(L(L(L(L(W0, W1, up), W2, pull), WH, aw), Wp, rc), W3, bk); W.x += wig * .5; W.y += Math.sin(bk * Math.PI) * 1.2
    this.#arm('right', W, f, n, L(L(V(-.8, -.8, -.1), V(-1, -.4, -.4), fr), V(-.35, -1, -.25), Math.max(bk, c2 * .8)))
    this.#arm('left', V(26.5, TABLE.y + 4.7 + .105 * Math.max(0, this.curl), 20 - 1.6 * strain), V(.06, .0045 * Math.max(0, this.curl), .95).normalize(), V(0, 1, 0), V(.35, -1, -.25))
    // 手指：戴著時微彎併攏；靠近時張開，捏合、放開後放鬆
    const free = ss(T.out - .2, T.hover, t), hold = ss(T.hover, T.reached - .25, t) * (1 - bk), shut = ss(T.reached, T.pinch, t) * (1 - ss(T.rel, T.rel + .3, t))
    for (const [sd, s] of [['right', 1], ['left', -1]]) FING.forEach((F, i) => {
      const c = sd === 'right' ? (9 + 5 * pull * (1 - free) + (3 + i * 2) * free) : 9
      const k = sd === 'right' && i ? hold : 0, m = (v, to) => (v + (to - v) * k) * D * s     // 捏的時候中指到小指收起來
      h.getNormalizedBoneNode(sd + F + 'Proximal').rotation.set(0, (1.5 - i) * -1.2 * D * s, m(c, 26 + i * 8))
      h.getNormalizedBoneNode(sd + F + 'Intermediate').rotation.set(0, 0, m(c * 1.1, 40 + i * 6))
      h.getNormalizedBoneNode(sd + F + 'Distal').rotation.set(0, 0, m(c * .7, 20))
    })
    const tk = (THUMB + (this.tuck.to - THUMB) * ss(T.pop + this.tuck.a, T.pop + this.tuck.b, t) * (1 - free) + (14 - THUMB) * free) * D       // 戴著時張開，抽手時收攏
    h.getNormalizedBoneNode('rightThumbMetacarpal').rotation.set(0, -tk * .7, 0); h.getNormalizedBoneNode('rightThumbProximal').rotation.set(0, -tk * .5, 0); h.getNormalizedBoneNode('rightThumbDistal').rotation.set(0, 0, 0)
    h.getNormalizedBoneNode('leftThumbMetacarpal').rotation.set(0, THUMB * .7 * D, 0); h.getNormalizedBoneNode('leftThumbProximal').rotation.set(0, THUMB * .5 * D, 0)
    if (this.pinchPose && hold > 0) this.#fingers(this.pinchPose.wide.map((v, i) => v + (this.pinchPose.shut[i] - v) * shut), hold)
    // 左手：用力時抓緊桌面、鬆脫時彈回、最後輕點兩下；手指與手套共用彈簧角度
    const cl = 20 * ss(T.pull, T.pull + .3, t) * (1 - ss(T.pop, T.pop + .06, t)) - 11 * (Math.max(0, Math.sin((t - T.back - .35) * 11)) * (t > T.back + .35 && t < T.back + .35 + Math.PI * 3 / 11 ? 1 : 0))
    if (t < (this.lt ?? 0)) { this.curl = this.curlV = 0; this.lt = t }
    for (this.lt ??= t; this.lt < t - 1e-6; this.lt += 1 / 240) { this.curlV += ((cl - this.curl) * 900 - this.curlV * 24) / 240; this.curl += this.curlV / 240 }
    for (const F of FING) h.getNormalizedBoneNode('left' + F + 'Proximal').rotation.z -= this.curl * .55 * D, h.getNormalizedBoneNode('left' + F + 'Intermediate').rotation.z -= this.curl * .45 * D
    // 表情
    const E = vrm.expressionManager, bl = c => Math.max(0, 1 - Math.abs(t - c) / .09)
    E.setValue('aa', .85 * ss(T.open, T.bite - .12, t) * (1 - ss(T.bite - .08, T.bite + .1, t)) + .6 * ss(T.drop - .1, T.drop + .06, t) * (1 - ss(T.drop + .3, T.drop + .6, t)))
    E.setValue('ih', .22 * ss(T.bite - .05, T.bite + .1, t) * (1 - ss(T.drop - .1, T.drop, t)))
    E.setValue('blink', Math.min(1, bl(.35) + bl(3.3) + bl(5.75) + bl(T.back - .1) + ss(T.pull, T.pull + .25, t) * (1 - ss(T.pop - .02, T.pop + .1, t))))
    if (vrm.lookAt) { vrm.lookAt.target = this.gaze ??= new THREE.Object3D(); const g = this.gazeAt ?? W; this.gaze.position.set(g.x, g.y, g.z).multiplyScalar(.01); this.gaze.updateMatrixWorld() }
    E.setValue('angry', .7 * ss(T.pull, T.pull + .25, t) * (1 - ss(T.pop, T.pop + .15, t)))
    E.setValue('surprised', .4 * ss(T.pop + .02, T.pop + .12, t) * (1 - ss(T.pop + .5, T.pop + .95, t)))
    E.setValue('happy', .5 * ss(T.back - .3, T.back + .3, t))
    h.update(); vrm.scene.updateMatrixWorld(true)
  }
  /** 完整更新（含頭髮擺動、表情） */
  update(t, dt) { this.pose(t); this.placeGuards?.(); for (const c of this.ownGuards ?? []) c.updateWorldMatrix(true, false); this.vrm.update(dt)   // 自己加的碰撞體要這樣更新，函式庫才會算碰撞矩陣
   ; this.vrm.scene.updateMatrixWorld(true); this.#sync(); this.collider.advance() }
  reset() { this.pose(0); this.vrm.springBoneManager?.reset(); this.vrm.update(0); this.vrm.scene.updateMatrixWorld(true); this.#sync(); this.collider.advance(); this.collider.advance() }
  #collider() {
    const c = new Collider(), H = this.vrm.humanoid; this.links = []
    const cap = (bone, off, bone2, off2, ra, rb, k) => { const o = { a: [0, 0, 0], b: [0, 0, 0], ra, rb, k }; this.links.push([o.a, H.getNormalizedBoneNode(bone), off, o.b, H.getNormalizedBoneNode(bone2), off2]); return o }
    const z = V(), hand = []
    const R = this.rest, L = (bone, p) => p.clone().sub(R[bone] ?? this.restAll[bone])
    hand.push(cap('rightLowerArm', L('rightLowerArm', this.fore[0].p), 'rightLowerArm', L('rightLowerArm', this.fore[1].p), this.fore[0].r, this.fore[1].r, .5))
    this.palm.forEach(([p, q]) => hand.push(cap('rightHand', L('rightHand', p.p), 'rightHand', L('rightHand', q.p), p.r, q.r, .7)))
    for (const f of ['Thumb', ...FING]) { const { r, off } = this.chains[f], N = (f === 'Thumb' ? ['Metacarpal', 'Proximal', 'Distal'] : SEG).map(s => 'right' + f + s), k = f === 'Thumb' ? .5 : .12
      hand.push(cap(N[0], off[0], N[1], off[1], r[0], r[1], k), cap(N[1], off[1], N[2], off[2], r[1], r[2], k), cap(N[2], off[2], N[2], off[3], r[2], r[3], k)); if (f === 'Middle') this.midTip = this.links.length - 1 }
    this.#cover(hand)
    c.group('hand', hand)
    c.group('head', [cap('head', V(0, 7, 1.5), 'head', V(0, 3.4, 2.4), 7.2, 5.0, 1)])
    c.group('body', [cap('neck', V(0, -3, 0), 'head', V(0, -1, 0), 4.2, 3.6, 1), ...this.torso.map(({ y, bone, z, r, w }) => { const o = this.at0[bone]; return cap(bone, V(-w, y - o.y, z - o.z), bone, V(w, y - o.y, z - o.z), r, r, 2) })])
    this.#sync(); c.finish(); return c
  }
  /** 逐步加大半徑，直到皮膚都被膠囊包住 */
  #cover(hand) {
    // 先在 T-pose，再到實際動作的幾個時刻（手腕、手指彎曲後皮膚會凸出一點）
    this.vrm.humanoid.resetNormalizedPose(); this.vrm.humanoid.update(); this.vrm.scene.updateMatrixWorld(true); this.glovePts(); this.#grow(hand)
    this.collider0 = hand; this.at0R = this.vrm.humanoid.getNormalizedBoneNode('rightHand').getWorldPosition(V()).multiplyScalar(100)
    const shut = this.#solvePinch(1.75, [32, 34, 16, 0, -10, 0, -5, 0, 0, 0].map(v => v * D)), wide = this.#solvePinch(5, shut.q)
    this.pinchPose = { shut: shut.q, wide: wide.q, cost: [shut.c, wide.c] }; this.pinchOff = shut.off; this.vrm.humanoid.resetNormalizedPose()
    for (const t of [0, T.bite, (T.pull + T.out) / 2, T.out, T.hover + .4, T.reached, T.pinch + .1]) { this.pose(t); this.vrm.nodeConstraintManager?.update(); this.vrm.scene.updateMatrixWorld(true); this.#grow(hand) }
  }
  #grow(hand) {
    this.#sync(); const pts = this.glovePts()
    for (let it = 0; it < 14; it++) {
      const grow = hand.map(() => [0, 0])
      for (const p of pts) {
        let bd = 1e9, bi = 0, bt = 0
        hand.forEach((c, i) => { const u = c.b.map((v, a) => v - c.a[a]), q = p.map((v, a) => v - c.a[a]), t = Math.min(1, Math.max(0, (q[0] * u[0] + q[1] * u[1] + q[2] * u[2]) / (u[0] ** 2 + u[1] ** 2 + u[2] ** 2))), d = Math.hypot(...q.map((v, a) => v - u[a] * t)) - c.ra - (c.rb - c.ra) * t; if (d < bd) { bd = d; bi = i; bt = t } })
        if (bd > .02) { const e = bt > .5 ? 1 : 0; grow[bi][e] = Math.max(grow[bi][e], bd) }
      }
      hand.forEach((c, i) => { c.ra += grow[i][0] * .5; c.rb += grow[i][1] * .5 })
    }
  }
  #sync() { const v = V(), f = (o, b, p) => v.copy(p).multiplyScalar(.01).applyMatrix4(b.matrixWorld).multiplyScalar(100).toArray(o); for (const [a, ba, oa, b, bb, ob] of this.links) { f(a, ba, oa); f(b, bb, ob) } }
  /** 左手的鏡像座標（同樣是 +X 指尖、+Y 拇指側、+Z 手背，所以是左手系） */
  leftFrame() { const m = this.vrm.humanoid.getNormalizedBoneNode('leftHand').matrixWorld, x = V(), y = V(), z = V(), p = V().setFromMatrixPosition(m).multiplyScalar(100); m.extractBasis(x, y, z); return new THREE.Matrix4().makeBasis(x.normalize(), z.normalize(), y.normalize()).setPosition(p) }
  /** 頭髮碰撞：袖子放大，並加上跟著手套走的球 */
  hairGuards(n) {
    const sb = this.vrm.springBoneManager, hair = [...sb.joints].filter(j => /Hair/.test(j.bone.name)), proto = [...sb.colliders].find(c => /Hand/.test(c.parent?.name))
    for (const c of sb.colliders) if (/_R_UpperArm/.test(c.parent?.name)) c.shape.radius += .022; else if (/_L_(UpperArm|LowerArm)/.test(c.parent?.name)) c.shape.radius *= .8
    const g = { colliders: Array.from({ length: n }, () => { const c = new proto.constructor(new proto.shape.constructor({ radius: .047, offset: V() })); this.vrm.scene.parent?.add(c); (this.guardRoot ??= []).push(c); return c }), name: 'glove' }
    const armL = c => /_L_(UpperArm|LowerArm|Hand)/.test(c.parent?.name)
    // 左臂換成往前偏的膠囊：後髮會被推到手臂後面，而不是被往外撥
    const back = { name: 'armBack', colliders: [...sb.colliders].filter(c => /_L_UpperArm|_L_LowerArm/.test(c.parent?.name)).map(c => { const k = new c.constructor(new c.shape.constructor({ radius: .085, offset: c.shape.offset.clone().add(V(0, 0, this.hairZ ?? .045)), tail: c.shape.tail.clone().add(V(0, 0, this.hairZ ?? .045)) })); c.parent.add(k); return k }) }
    for (const j of hair) { if (/_(0[5-9]|10)$/.test(j.bone.name)) j.colliderGroups = j.colliderGroups.map(q => ({ ...q, colliders: q.colliders.filter(c => !armL(c)) })).concat(back)
      j.colliderGroups.push(g); j.settings.dragForce = Math.max(j.settings.dragForce, .65) }
    this.ownGuards = [...g.colliders, ...back.colliders]; const q = +(new URLSearchParams(location.search).get('hz') ?? 0); if (q) for (const c of back.colliders) { c.shape.offset.z += q; c.shape.tail.z += q }
    return g.colliders
  }
  /** 手的本地座標：+X 指尖、+Y 拇指側、+Z 手背 */
  handFrame() { const m = this.vrm.humanoid.getNormalizedBoneNode('rightHand').matrixWorld, x = V(), y = V(), z = V(), p = V().setFromMatrixPosition(m).multiplyScalar(100); m.extractBasis(x, y, z); return new THREE.Matrix4().makeBasis(x.negate().normalize(), z.normalize(), y.normalize()).setPosition(p) }
}
