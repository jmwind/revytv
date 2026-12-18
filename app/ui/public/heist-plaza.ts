import { dress, horizon, laneLight, type Morning } from './heist-light.ts'
import { firstCabin } from './heist-cabin.ts'
import { guest, outerwear } from './heist-crowd.ts'
import * as T from './terrain-three.ts'
import { modelParts } from './mountain-lifts.ts'
import { createRider } from './ski-rider.ts'
import { riderState, type Grid } from './ski-course.ts'
import { village } from './heist-village.ts'
import { snowfall } from './ski-snow.ts'
import { platform, type Lineup } from './heist-story.ts'

const v = (x: number, y: number, z: number) => new T.Vector3(x, y, z)
const ink = 0x14233a,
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

export function plaza(renderer: T.WebGLRenderer, line: Lineup, lite: boolean, art: Morning, grid: Grid) {
  let scene = new T.Scene(),
    camera = new T.PerspectiveCamera(55, 1, 0.12, 830)
  let prior = renderer.getPixelRatio()
  let textures: T.Texture[] = []
  let mat = new T.MeshPhongMaterial({ vertexColors: true, shininess: 6 })
  let sun = new T.DirectionalLight(0xffc084, 4.2)
  sun.position.set(-7, 11, -22)
  scene.add(sun, new T.HemisphereLight(0xd4e4ff, 0x958c9a, 2.16))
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
  let lane = laneLight(art, lite)
  let actors = new T.Scene()
  scene.add(horizon(art, true), lane.ground, actors)
  let animateLift = village(scene, grid, art, mat, textures, paint, panel)
  let vip = firstCabin(art.peaks)
  vip.position.set(0, 0.14, -48)
  panel(
    paint(512, 128, (c) => {
      c.fillStyle = '#101d27'
      c.fillRect(0, 0, 512, 128)
      c.fillStyle = '#ffcc63'
      c.textAlign = 'center'
      c.font = 'bold 64px Georgia'
      c.fillText('REVELSTOKE', 256, 72, 470)
      c.font = 'bold 22px sans-serif'
      c.fillText('P R I V A T E    /    0 1', 256, 111)
    }),
    1.87,
    0.46,
    0,
    0.603,
    -46.59,
  )
  scene.add(vip)
  let m = new T.Matrix4()
  let count = line.people.length
  let gear = outerwear()
  let crowd = [0, 1, 2, 3].map((i) => new T.InstancedMesh(guest(i), gear, Math.ceil((count - i) / 4)))
  let guards = new T.InstancedMesh(guest(4), gear, line.patrol.length)
  for (let i = 0; i < guards.count; i++) guards.setColorAt(i, new T.Color(0xff2c19))
  let palette = [
    0x0c7379, 0xb34b38, 0xb6c3ca, 0xd79926, 0xf7e8cc, 0x30467e, 0x522e49, 0x192f40, 0x325449, 0xc67529,
    0x122535, 0x45839b, 0xb52857, 0xb2d446, 0x284054, 0xf36127, 0x169adb,
  ]
  for (let i = 0; i < count; i++) {
    let tint = palette[(i * 7 + Math.floor(i / 3) * 3) % palette.length]!
    crowd[i % 4]!.setColorAt(Math.floor(i / 4), new T.Color(tint))
  }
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
    if (mesh === shadow) scene.add(mesh)
    else actors.add(mesh)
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
    badge.box(ink, 0.26, 0.046, 0.02, v(0, 0.39, z))
    badge.box(ink, 0.56, 0.056, 0.02, v(0, 0.263, z))
    for (let i = 0; i < 10; i++)
      badge.box(ink, 0.017 + (i % 3) * 0.008, 0.16, 0.02, v(i * 0.055 - 0.25, -0.297, z))
    for (let sign of [-1, 1])
      badge.add(new T.BoxGeometry(0.099, 0.371, 0.032).rotateZ(0.77 * sign), ink, v(0.102 * sign, 0.02, z))
  }
  let gold = badge.build()
  let cards = line.cards.map(() => new T.Mesh(gold, mat))
  scene.add(...cards)
  let hero = createRider(),
    state = riderState(),
    flakes = snowfall(lite)
  actors.add(hero.root)
  dress(hero)
  scene.add(flakes.mesh)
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
        .scale(scale.set(1.28, 1, 2.28))
        .setPosition(x, 0.009, z),
    )
  }
  function draw() {
    let p = line.player,
      t = p.time
    flakes.clock.value = t
    gear.uniforms.time!.value = t
    state.s = p.step
    state.edge = p.lean * 0.52
    state.impact = p.cooldown * 0.73
    hero.pose(state, 0.139 * Math.sin(p.step * 1.27), Math.sin(p.cooldown * 2 * Math.PI))
    hero.head.rotation.y += 0.19 * Math.sin(t * 1.9)
    hero.torso.rotation.y += 0.11 * Math.sin(p.step * 1.27)
    hero.torso.position.y += 0.012 * Math.sin(t * 3.2)
    hero.root.position.set(p.x, 0.012, -p.y)
    hero.root.rotation.y = -p.lean * 0.6
    for (let i = 0; i < count; i++) {
      let n = line.people[i]!,
        z = -n.y
      let size = 0.94 + 0.106 * Math.sin(2.73 + i * 34.41)
      if (n.y < p.y - 0.55 && Math.abs(n.x - p.x) < 1.6) size = 0
      m.makeRotationY(Math.sin(i * 14.63) * 0.56 + (i % 5 === 1 ? 1.23 : i % 11 === 0 ? -1.94 : 0))
      if (n.fall) m.multiply(fall.makeRotationZ(-Math.sign(n.x - n.home) * Math.min(1, n.fall * 3) * 1.23))
      crowd[i % 4]!.setMatrixAt(Math.floor(i / 4), m.scale(scale.setScalar(size)).setPosition(n.x, 0.013, z))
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
    animateLift(t)
    for (let mesh of [shadow, ...crowd, guards]) mesh.instanceMatrix.needsUpdate = true
    // Pull up above the queue so both the skier and Cabin 01 stay in the
    // portrait frame even when approaching from the outermost lane.
    let approach = Math.min(1, Math.max(0, (p.y - platform + 8) / 8))
    let pan = approach * approach * (3 - 2 * approach)
    let rise = camera.aspect < 1 ? pan : 0
    let phone = camera.aspect < 1
    let fov = phone ? 66 + 24 * rise : 55 + 9 * pan
    if (camera.fov !== fov) {
      camera.fov = fov
      camera.updateProjectionMatrix()
    }
    let x = p.x * (0.93 - 0.43 * pan)
    let follow = Math.min(1, p.y * 0.16)
    let lift = phone ? 2.48 : 2.29
    camera.position.set(
      x + 0.29 * (1 - pan),
      lift + (3.28 - lift) * pan + 5 * rise + 0.36 * follow * (1 - pan) + Math.sin(p.step) * 0.026,
      (phone ? 4.07 : 4.11) + 0.55 * follow + 1.48 * pan + 2.71 * rise - p.y,
    )
    camera.lookAt(x, 1.27 + 0.11 * rise + 0.79 * (pan - rise), -3.8 * (1 - rise) - p.y)
    camera.rotateZ(-p.lean * 0.025)
    lane.draw(renderer, actors, p.y)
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
    lane.dispose()
    renderer.setPixelRatio(prior)
  }
  return { resize, draw, dispose, compile: () => renderer.compile(scene, camera) }
}
