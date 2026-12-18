import * as T from './terrain-three.ts'
import { cabinArtwork, carrier, modelParts } from './mountain-lifts.ts'
import { createRider } from './ski-rider.ts'
import { riderState } from './ski-course.ts'
import { treeAtlas, treeMesh } from './ski-forest.ts'
import { randomSequence, snowfall } from './ski-snow.ts'
import { platform, type Lineup } from './heist-story.ts'

const v = (x: number, y: number, z: number) => new T.Vector3(x, y, z)
const ink = 0x14233a,
  frost = 0xe5f3ff,
  brass = 0xffbe45
function paint(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  let c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d')!)
  let texture = new T.CanvasTexture(c)
  texture.colorSpace = 'srgb'
  return texture
}

// A backlit range behind the near 3D treeline. Bake the ridges once.
function sunrise() {
  return paint(2048, 768, (c) => {
    let rand = randomSequence()
    let sky = c.createLinearGradient(0, 0, 0, 575)
    ;['#183465', '#6081ba', '#e2979b', '#ffd594', '#ffe5c6'].forEach((s, i) => sky.addColorStop(i / 4, s))
    c.fillStyle = sky
    c.fillRect(0, 0, 2048, 768)
    for (let i = 0; i < 520; i++) {
      c.fillStyle = 'rgba(255,206,184,.07)'
      c.beginPath()
      c.ellipse(rand() * 2048, rand() * 390, rand() * 160, rand() * 6, -0.06, 0, Math.PI * 2)
      c.fill()
    }
    let sun = c.createRadialGradient(796, 363, 20, 796, 363, 210)
    sun.addColorStop(0, '#fffadc')
    sun.addColorStop(0.23, '#ffbc6399')
    sun.addColorStop(1, '#ffac6200')
    c.fillStyle = sun
    c.fillRect(0, 0, 2048, 768)
    for (let i = 0; i < 3; i++) {
      let h = 0
      for (let x = 0; x < 2048; x++) {
        h = h * 0.94 + (rand() - 0.5) * 11
        let wave = x * 0.014 + 0.7 * i
        let y = 355 + i * 95 + 78 * Math.sin(wave) + 36 * Math.cos(2.4 * wave) + 12 * Math.sin(6.1 * wave) + h
        c.fillStyle = ['#ab8296', '#66678a', '#394969'][i]!
        c.fillRect(x, y, 1, 768)
        c.fillStyle = Math.cos(wave) > 0.12 ? '#ffd7b6' : '#a5acc4'
        c.globalAlpha = 0.82 - i * 0.25
        c.fillRect(
          x,
          y,
          1,
          Math.max(0, 440 + i * 62 - y) * (0.76 + Math.sin(wave * 11) * 0.068 + rand() * 0.065),
        )
        c.globalAlpha = 1
      }
    }
  })
}

function plazaSnow() {
  return paint(1024, 2048, (c) => {
    let rand = randomSequence()
    let sky = c.createLinearGradient(0, 0, 1024, 300)
    sky.addColorStop(0, '#ffdfb6')
    sky.addColorStop(0.4, '#e9deeb')
    sky.addColorStop(0.7, '#c2cfeb')
    sky.addColorStop(1, '#798fb8')
    c.fillStyle = sky
    c.fillRect(0, 0, 1024, 2048)
    for (let i = 0; i < 1050; i++) {
      c.strokeStyle = i % 2 ? '#fff7ea3d' : '#34497421'
      let x = rand() * 1024,
        y = rand() * 2048
      c.lineWidth = rand() * 2
      c.beginPath()
      c.moveTo(x, y)
      c.lineTo(x + rand() * 30 - 15, y + rand() * 310)
      c.stroke()
    }
    for (let i = 0; i < 32000; i++) {
      c.fillStyle = i % 3 ? '#ffffff48' : '#30466622'
      c.fillRect(rand() * 1024, rand() * 2048, rand() * 3, rand() * 2)
    }
    c.scale(32, 32)
    c.translate(16, 54)
    for (let x of [-7, 7]) {
      c.fillStyle = '#3c496544'
      for (let y = 0; y <= 45; y += 3) {
        c.save()
        c.translate(x, -y)
        c.rotate(0.42)
        c.fillRect(0, 0, 3.1, 0.09)
        c.restore()
      }
    }
    c.fillStyle = '#364d7a66'
    c.fillRect(-9, -54, 18, 10)
    c.strokeStyle = '#f691205c'
    c.lineWidth = 0.08
    for (let x of [-5.6, 5.6]) {
      for (let i = 1; i < 44; i += 2) {
        c.beginPath()
        c.moveTo(x - 0.4, -i)
        c.lineTo(x, -i - 0.45)
        c.lineTo(x + 0.4, -i)
        c.stroke()
      }
    }
  })
}

// Low-poly articulated silhouettes for the crowd. One instanced draw per
// outfit type, with lean, stagger, scale and jacket tint varying per rider.
function extra(guard: boolean, style = 0) {
  let { box, add, build } = modelParts()
  let shell = guard ? 0xf23228 : 0xffffff
  function ball(col: number, x: number, y: number, z: number, w: number, h: number, d: number) {
    add(new T.SphereGeometry(1, 9, 6).scale(w, h, d), col, v(x, y, z))
  }
  add(new T.CylinderGeometry(0.26, 0.208, 0.56, 10), shell, v(0, 1.19, 0))
  ball(shell, 0, 1.44, 0, 0.262, 0.113, 0.193)
  ball(ink, 0, 0.91, 0.03, 0.224, 0.152, 0.18)
  ball(ink, 0, 1.61, -0.04, 0.145, 0.175, 0.147)
  ball(guard || style === 1 ? frost : 0x293957, 0, 1.724, -0.045, 0.159, 0.123, 0.173)
  ball(brass, 0, 1.652, -0.158, 0.146, 0.067, 0.071)
  ball(ink, 0, 1.665, -0.04, 0.163, 0.036, 0.175)
  ball(shell, 0, 1.46, 0.128, 0.21, 0.104, 0.15)
  if (guard || style === 0) {
    ball(guard ? 0xca1825 : 0x344154, 0, 1.24, 0.198, 0.176, 0.262, 0.111)
    for (let side of [-1, 1]) box(ink, 0.035, 0.36, 0.036, v(0.104 * side, 1.24, 0.28))
    box(ink, 0.28, 0.085, 0.09, v(0, 1.11, 0.246))
  } else if (style === 1) {
    add(new T.CylinderGeometry(0.249, 0.237, 0.12, 10), ink, v(0, 1.28, 0))
    ball(shell, 0, 1.435, 0.192, 0.2, 0.13, 0.119)
  } else {
    ball(ink, 0, 1.43, 0.159, 0.227, 0.114, 0.149)
    ball(shell, 0, 1.864, -0.04, 0.068, 0.068, 0.068)
    add(new T.CylinderGeometry(0.228, 0.224, 0.062, 10), ink, v(0, 1.061, 0))
  }
  if (guard)
    for (let z of [-0.255, 0.314]) {
      box(frost, 0.27, 0.08, 0.034, v(0, 1.29, z))
      box(frost, 0.08, 0.27, 0.034, v(0, 1.29, z))
    }
  for (let s of [-1, 1]) {
    for (let i of [0, 1]) {
      add(
        new T.CylinderGeometry(0.115 - i * 0.017, 0.096 - i * 0.02, 0.425, 7).rotateX(i ? -0.22 : 0.22),
        ink,
        v(0.119 * s, 0.702 - i * 0.371, -0.021),
      )
    }
    box(0x233043, 0.146, 0.18, 0.34, v(0.126 * s, 0.14, -0.036))
    box(0x11233a, 0.104, 0.038, 1.62, v(0.126 * s, 0.037, -0.072))
    ball(shell, 0.271 * s, 1.251, 0, 0.086, 0.262, 0.102)
    add(new T.CylinderGeometry(0.084, 0.067, 0.28, 7).rotateX(1.1), shell, v(0.298 * s, 1.052, -0.122))
    ball(ink, 0.308 * s, 0.982, -0.245, 0.081, 0.091, 0.085)
    add(new T.CylinderGeometry(0.012, 0.012, 1.23, 5).rotateX(-0.44), ink, v(0.33 * s, 0.56, -0.033))
  }
  return build()
}

export function plaza(renderer: T.WebGLRenderer, line: Lineup, lite: boolean) {
  let scene = new T.Scene(),
    camera = new T.PerspectiveCamera(55, 1, 0.12, 300)
  let prior = renderer.getPixelRatio()
  let textures: T.Texture[] = []
  let mat = new T.MeshPhongMaterial({ vertexColors: true, shininess: 6 })
  let sun = new T.DirectionalLight(0xffd399, 2.35)
  sun.position.set(-9, 6, 1)
  scene.add(sun, new T.HemisphereLight(0xeef4ff, 0x8b8db4, 1.94))
  function panel(t: T.Texture, w: number, h: number, x: number, y: number, z: number) {
    textures.push(t)
    let mesh = new T.Mesh(
      new T.PlaneGeometry(w, h),
      new T.MeshPhongMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, color: 0, specular: 0 }),
    )
    mesh.position.set(x, y, z)
    scene.add(mesh)
    return mesh
  }
  panel(sunrise(), 380, 142, 0, 25, -108)
  let ground = panel(plazaSnow(), 32, 64, 0, 0, -22)
  ground.rotation.x = -Math.PI / 2
  ground.material.map!.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
  let rig = modelParts()
  let box = (w: number, h: number, d: number, x: number, y: number, z: number, col: number) =>
    rig.box(col, w, h, d, v(x, y, z))
  // Timber station, illuminated windows, cable gantry and lane pennants.
  for (let sign of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      let x = sign * (12.2 + (k % 2)),
        z = -6 - k * 13
      box(7, 6, 11, x, 2.8, z, 0x513441)
      for (let j = 0; j < 21; j++) box(0.12, 0.18, 11, x - sign * 3.5, j * 0.28, z, 0x966043)
      for (let i = -2; i < 3; i++)
        for (let y of [1.4, 4.2]) {
          box(0.15, 1.84, 1.7, x - sign * 3.58, y, z + i * 2.1, ink)
          box(0.17, 1.55, 1.44, x - sign * 3.6, y, z + i * 2.1, (i + k) % 3 ? 0xffbd68 : 0x425071)
          box(0.19, 1.72, 0.07, x - sign * 3.62, y, z + i * 2.1, ink)
        }
      for (let s of [-1, 1]) {
        let roof = new T.BoxGeometry(5, 0.37, 12.4).rotateZ(-s * 0.52)
        rig.add(roof, 0x21374c, v(x + s * 2.1, 6.7, z))
        rig.add(new T.BoxGeometry(5.15, 0.38, 12.6).rotateZ(-s * 0.52), frost, v(x + s * 2.1, 7, z))
      }
    }
    for (let j = 0; j <= 45; j += 3) {
      box(0.09, 1.26, 0.09, sign * 7, 0.6, -j, ink)
      box(0.125, 0.22, 0.125, sign * 7, 1.16, -j, brass)
      box(0.05, 0.05, 3, sign * 7, 0.94, -j - 1.5, 0xc33827)
    }
    for (let j = 0; j < 5; j++) {
      let z = -j * 9 - 3
      box(0.12, 4.6, 0.12, sign * 7.4, 2.3, z, ink)
      box(1.05, 0.12, 0.44, sign * 7.07, 4.55, z, ink)
      box(0.82, 0.1, 0.29, sign * 7, 4.46, z, 0xffecb1)
      box(0.8, 2.8, 0.06, sign * 6.95, 2.9, z, j % 2 ? 0xfc562f : 0x1474aa)
      for (let k = 0; k < 3; k++)
        rig.add(
          new T.BoxGeometry(0.88, 0.14, 0.08).rotateZ(0.48 * sign),
          frost,
          v(sign * 6.95, 3.65 - k * 0.36, z),
        )
    }
    box(0.55, 6.5, 3, sign * 7.1, 3, -48, ink)
    box(0.65, 2.3, 3.2, sign * 7.1, 1, -48, 0x1578ad)
    box(0.045, 0.045, 70, sign * 3, 11.3, -36, ink)
  }
  box(16, 1.66, 7, 0, 6.25, -48, ink)
  box(16.3, 0.35, 7.3, 0, 7.15, -48, frost)
  box(14, 0.09, 0.2, 0, 5.59, -44.5, brass)
  box(12, 0.12, 1, 0, 4.8, -48, ink)
  for (let k = -9; k <= 9; k++) {
    let y = 5.4 + k * k * 0.013
    box(0.86, 0.036, 0.036, k * 0.8, y, -20, ink)
    rig.add(new T.SphereGeometry(0.094, 8, 6), k % 2 ? brass : frost, v(k * 0.8, y - 0.095, -20))
  }
  scene.add(new T.Mesh(rig.build(), mat))
  panel(
    paint(1024, 128, (c) => {
      c.fillStyle = '#07253b'
      c.fillRect(0, 0, 1024, 128)
      c.fillStyle = '#ffd262'
      c.textAlign = 'center'
      c.font = '900 89px sans-serif'
      c.fillText('↓  FIRST CABIN  ↓', 512, 96)
    }),
    12,
    1.45,
    0,
    6.28,
    -44.47,
  )
  let glass = cabinArtwork()
  textures.push(glass)
  let cabinMat = new T.MeshPhongMaterial({ map: glass, vertexColors: true, shininess: 58 })
  let vip = new T.Mesh(carrier(0xffcb18), cabinMat)
  vip.scale.setScalar(74)
  vip.position.set(0, 4.8, -48)
  scene.add(vip)
  let fleet = new T.InstancedMesh(carrier(0x4298b5), cabinMat, 8)
  fleet.frustumCulled = false
  scene.add(fleet)
  let atlas = treeAtlas(),
    trees = treeMesh(atlas, 166),
    random = randomSequence()
  textures.push(atlas)
  let m = new T.Matrix4()
  for (let i = 0; i < trees.count; i++) {
    let h = 6 + random() * 12
    m.makeScale(h * 0.4, h, i % 4)
    m.elements[1] = 0.68 + random() * 0.33
    let x = (random() > 0.5 ? 1 : -1) * (10 + random() * 26)
    m.setPosition(i < 80 ? x : random() * 86 - 43, -1, i < 80 ? random() * 56 - 54 : -56 - random() * 16)
    trees.setMatrixAt(i, m)
  }
  scene.add(trees)
  let count = line.people.length
  let crowd = [0, 1, 2].map((i) => new T.InstancedMesh(extra(false, i), mat, Math.ceil((count - i) / 3)))
  let guards = new T.InstancedMesh(extra(true), mat, line.patrol.length)
  let palette = [0x30bfae, 0xeb6869, 0x9caed6, 0xffb72c, 0xf7efde, 0x437cf7, 0xb572bc, 0x2c617d]
  for (let mesh of crowd)
    for (let i = 0; i < mesh.count; i++)
      mesh.setColorAt(i, new T.Color(palette[Math.floor(random() * palette.length)]!))
  let shadow = new T.InstancedMesh(
    new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader:
        'varying vec2 t;void main(){t=uv; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}',
      fragmentShader:
        'varying vec2 t;void main(){gl_FragColor=vec4(.09,.14,.26,.54*(1.-smoothstep(.1,.5,length(t-.5))));}',
    }),
    count + guards.count + 1,
  )
  for (let mesh of [guards, ...crowd, shadow]) {
    mesh.frustumCulled = false
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    scene.add(mesh)
  }
  let warning = new T.Mesh(
    new T.PlaneGeometry(4.4, 4.4).rotateX(-Math.PI / 2),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader:
        'varying vec2 t;void main(){t=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:
        'varying vec2 t;void main(){float d=length(t-.5);gl_FragColor=vec4(.96,.12,.06,(.18+.55*step(.476,d))*step(d,.5));}',
    }),
  )
  let zones = line.patrol.map(() => warning.clone())
  scene.add(...zones)
  let badge = modelParts()
  badge.box(brass, 0.77, 0.95, 0.096, v(0, 0, 0))
  for (let z of [-0.058, 0.058]) {
    badge.box(ink, 0.56, 0.15, 0.02, v(0, 0.22, z))
    badge.box(ink, 0.47, 0.32, 0.02, v(0, -0.14, z))
  }
  let gold = badge.build()
  let cards = line.cards.map(() => new T.Mesh(gold, mat))
  scene.add(...cards)
  let hero = createRider(),
    state = riderState(),
    flakes = snowfall(lite)
  scene.add(hero.root, flakes.mesh)
  function resize() {
    let { clientWidth: w, clientHeight: h } = renderer.domElement
    if (!w || !h) return
    renderer.setDrawingBufferSize(w, h, Math.min(prior, Math.sqrt((lite ? 740000 : 2000000) / (w * h))))
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  let scale = v(1, 1, 1),
    fall = new T.Matrix4()
  function shade(i: number, x: number, z: number) {
    shadow.setMatrixAt(
      i,
      m
        .makeRotationY(-0.33)
        .scale(scale.set(2.75, 1, 1.75))
        .setPosition(x + 0.49, 0.009, z + 0.18),
    )
  }
  function draw() {
    let p = line.player,
      t = p.time
    flakes.clock.value = t
    state.s = p.step
    state.edge = p.lean * 0.52
    state.impact = p.cooldown * 1.5
    hero.pose(state)
    hero.root.position.set(p.x, 0.012, -p.y)
    hero.root.rotation.y = -p.lean * 0.6
    for (let i = 0; i < count; i++) {
      let n = line.people[i]!,
        z = -n.y
      let size = 0.9 + 0.12 * Math.abs(Math.sin(i * 32))
      if (n.y < p.y - 0.55 && Math.abs(n.x - p.x) < 1.6) size = 0
      m.makeRotationY(Math.sin(t + i * 21) * 0.22 + Math.sin(i) * 0.46 + (i % 5 === 1 ? 1.3 : 0))
      if (n.fall) m.multiply(fall.makeRotationZ(-Math.sign(n.x - n.home) * Math.min(1, n.fall * 3) * 1.23))
      crowd[i % 3]!.setMatrixAt(Math.floor(i / 3), m.scale(scale.setScalar(size)).setPosition(n.x, 0.013, z))
      shade(i, n.x, z)
    }
    for (let [i, g] of line.patrol.entries()) {
      let a = Math.cos(t * (0.94 + i * 0.14) + i * 2.1)
      guards.setMatrixAt(i, m.makeRotationY(Math.PI + a * 1.45).setPosition(g.x, 0.02, -g.y))
      zones[i]!.position.set(g.x, 0.02, -g.y)
      shade(count + i, g.x, -g.y)
    }
    shade(shadow.count - 1, p.x, -p.y)
    for (let [i, b] of cards.entries()) {
      let card = line.cards[i]!
      b.visible = !card.taken
      b.position.set(card.x, 1.25 + 0.21 * Math.sin(t * 3), -card.y)
      b.rotation.y = t * 2
    }
    for (let i = 0; i < 8; i++) {
      let z = (((i % 4) * 17 + t * 2.3) % 68) - 69
      let depth = i < 4 ? z : -70 - z
      // Cull cabins between the lifted camera and the platform.
      if (camera.aspect < 1 && p.y > platform - 7 && depth > -p.y - 2) depth = 20
      fleet.setMatrixAt(i, m.makeScale(72, 72, 72).setPosition(i < 4 ? -3 : 3, 11.3, depth))
    }
    for (let mesh of [shadow, ...crowd, guards, fleet]) mesh.instanceMatrix.needsUpdate = true
    // Pull up above the queue so both the skier and Cabin 01 stay in the
    // portrait frame even when approaching from the outermost lane.
    let approach = Math.min(1, Math.max(0, (p.y - platform + 8) / 8))
    let pan = approach * approach * (3 - 2 * approach)
    let rise = camera.aspect < 1 ? pan : 0
    let fov = camera.aspect < 1 ? 68 + 22 * rise : 53
    if (camera.fov !== fov) {
      camera.fov = fov
      camera.updateProjectionMatrix()
    }
    let x = p.x * (0.93 - 0.43 * pan)
    camera.position.set(x, 3.28 + 5 * rise + Math.sin(p.step) * 0.032, 5.1 + 3.3 * rise - p.y)
    camera.lookAt(x, 1.38, -3.8 * (1 - rise) - p.y)
    camera.rotateZ(-p.lean * 0.025)
    renderer.render(scene, camera)
  }
  function dispose() {
    let mats = new Set<T.MeshPhongMaterial | T.ShaderMaterial>()
    scene.traverse((o) => {
      if (o instanceof T.Mesh) {
        o.geometry.dispose()
        mats.add(o.material)
        if (o instanceof T.InstancedMesh) o.dispose()
      }
    })
    for (let a of mats) a.dispose()
    for (let a of textures) a.dispose()
    renderer.setPixelRatio(prior)
  }
  return { resize, draw, dispose }
}
