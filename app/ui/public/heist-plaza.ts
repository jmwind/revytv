import { dress, horizon, laneLight, type Morning } from './heist-light.ts'
import { firstCabin } from './heist-cabin.ts'
import { guest, outerwear } from './heist-crowd.ts'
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

export function plaza(renderer: T.WebGLRenderer, line: Lineup, lite: boolean, art: Morning) {
  let scene = new T.Scene(),
    camera = new T.PerspectiveCamera(55, 1, 0.12, 300)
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
  let walls: T.BufferGeometry[] = []
  scene.add(horizon(art, true), lane.ground, actors)
  let rig = modelParts()
  let box = (w: number, h: number, d: number, x: number, y: number, z: number, col: number) =>
    rig.box(col, w, h, d, v(x, y, z))
  // Timber station, illuminated windows, cable gantry and lane pennants.
  for (let sign of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      let x = sign * (12.2 + (k % 2)),
        z = -6 - k * 13
      box(7, 6, 11, x, 2.8, z, 0x302329)
      let side = x - sign * 3.55
      walls.push(new T.PlaneGeometry(11, 5.86).rotateY((-sign * Math.PI) / 2).translate(side, 2.905, z))
      // Recessed cafe windows behind a timber gallery and snow cornice.
      box(1.22, 0.22, 11.5, side - sign * 0.48, 2.96, z, 0x403030)
      box(1.25, 0.095, 11.53, side - sign * 0.48, 3.122, z, frost)
      for (let i = -2; i <= 2; i++) {
        let post = z + i * 2.71
        box(0.19, 3, 0.19, side - sign * 0.88, 1.46, post, 0x603e32)
        box(0.28, 0.42, 0.28, side - sign * 0.88, 0.21, post, 0x4f4b53)
        box(0.13, 1.09, 0.14, side - sign * 0.97, 3.69, post, 0x513935)
        if (i < 2) {
          box(0.12, 0.123, 2.74, side - sign * 0.97, 4.2, post + 1.35, 0x4b3027)
          box(0.14, 0.061, 2.74, side - sign * 0.97, 4.29, post + 1.35, frost)
          for (let j = 1; j < 12; j++) box(0.031, 1, 0.031, side - sign * 0.97, 3.68, post + 0.226 * j, ink)
        }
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
    // House lights and wayfinding.
    for (let j = 0; j < 5; j++) {
      let z = -j * 9 - 4,
        x = sign * 7.31
      box(0.08, 4.16, 0.08, x, 2.08, z, ink)
      box(0.77, 0.067, 0.09, x - sign * 0.34, 4.16, z, ink)
      box(0.123, 0.48, 0.123, x, 4.43, z, ink)
      box(0.165, 0.41, 0.165, x, 4.46, z, 0xffe5aa)
      box(0.29, 0.067, 0.29, x, 4.69, z, ink)
      if (j % 2 === 0) {
        let banner = panel(
          paint(128, 512, (c) => {
            c.fillStyle = j === 2 ? '#ad3520' : '#0b253c'
            c.fillRect(0, 0, 128, 512)
            c.fillStyle = '#efad48'
            c.fillRect(0, 478, 128, 34)
            c.translate(46, 20)
            c.rotate(Math.PI / 2)
            c.fillStyle = '#fff3dc'
            c.font = '900 69px Impact,sans-serif'
            c.fillText('REBEL STOKE', 0, 0, 435)
          }),
          0.67,
          2.47,
          x - sign * 0.37,
          2.89,
          z,
        )
        banner.rotation.y = -sign * 0.44
      }
    }
    box(0.55, 6.5, 3, sign * 7.1, 3, -48, ink)
    box(0.65, 2.3, 3.2, sign * 7.1, 1, -48, 0x1e3a50)
    for (let i = 0; i < 6; i++) box(0.69, 0.022, 3.23, sign * 7.1, 0.24 + i * 0.34, -48, 0x101e2a)
    for (let y of [2.19, 2.3, 4.9]) box(0.71, 0.055, 3.25, sign * 7.1, y, -48, brass)
    box(0.45, 2.25, 0.12, sign * 7.1, 3.58, -46.45, 0x576575)
    for (let i = 0; i < 10; i++) box(0.39, 0.046, 0.18, sign * 7.1, 2.7 + i * 0.186, -46.4, ink)
    box(5.15, 0.62, 0.61, sign * 4.43, 0.19, -48, ink)
    box(5.15, 0.066, 0.61, sign * 4.43, 0.53, -48, brass)
    for (let i = 0; i < 15; i++) {
      let x = sign * (2.08 + i * 0.33)
      rig.add(new T.BoxGeometry(0.12, 0.42, 0.066).rotateZ(0.55), brass, v(x, 0.24, -47.68))
      box(0.075, 0.56, 0.085, x, 4.96, -48, 0x495d71)
    }
    box(7, 0.065, 0.062, sign * 3.5, 4.51, -48, 0x394651)
    box(7, 0.08, 0.08, sign * 3.5, 5.28, -47.2, 0xffe2ba)
    box(0.045, 0.045, 70, sign * 3, 11.3, -36, ink)
  }
  box(16, 1.66, 7, 0, 6.25, -48, ink)
  box(16.3, 0.35, 7.3, 0, 7.15, -48, frost)
  box(14, 0.09, 0.2, 0, 5.59, -44.5, brass)
  box(12, 0.12, 1, 0, 4.8, -48, ink)
  // Festoon cables with individual luminous filaments and light bloom.
  let lights: T.BufferGeometry[] = []
  for (let j = 0; j < 2; j++) {
    let z = -9 - 14 * j
    for (let k = -12; k <= 12; k++) {
      let y = 5.12 + k * k * 0.008
      rig.add(new T.BoxGeometry(0.614, 0.018, 0.018).rotateZ(k * 0.027), ink, v(k * 0.6, y, z))
      box(0.03, 0.1, 0.03, k * 0.6, y - 0.045, z, ink)
      lights.push(new T.PlaneGeometry(0.72, 0.72).translate(k * 0.6, y - 0.13, z))
    }
  }
  let emit = new T.Mesh(
    T.mergeGeometries(lights),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader:
        'varying vec2 q;void main(){q=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 q;void main(){
      float d=length(q);
      float halo=exp(-8.*d);
      gl_FragColor=vec4(1.,.57+.46*halo,.19+.86*halo,min(1.,halo*.73+1.-smoothstep(.055,.105,d)));
    }`,
    }),
  )
  scene.add(emit)
  let wall = new T.Mesh(
    T.mergeGeometries(walls),
    new T.ShaderMaterial({
      uniforms: { wood: { value: art.wood } },
      vertexShader:
        'varying vec2 t;varying float distanceToEye;void main(){t=uv;vec4 p=modelViewMatrix*vec4(position,1.);distanceToEye=-p.z;gl_Position=projectionMatrix*p;}',
      fragmentShader: `varying vec2 t;varying float distanceToEye;uniform sampler2D wood;
      void main(){vec3 c=texture2D(wood,t).rgb;gl_FragColor=vec4(mix(c*vec3(1.08,1.,.93),vec3(.93,.77,.65),.37*smoothstep(8.,50.,distanceToEye)),1.);}`,
    }),
  )
  scene.add(wall)
  for (let part of [...walls, ...lights]) part.dispose()
  scene.add(new T.Mesh(rig.build(), mat))
  panel(
    paint(1024, 128, (c) => {
      c.fillStyle = '#07253b'
      c.fillRect(0, 0, 1024, 128)
      c.fillStyle = '#cb8732'
      c.fillRect(0, 0, 1024, 6)
      c.fillRect(0, 122, 1024, 6)
      c.fillStyle = '#ffde99'
      c.textAlign = 'center'
      c.font = '700 73px Impact, sans-serif'
      c.fillText('01    /    FIRST   GONDOLA', 512, 92)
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
  let baseShade = new T.Mesh(
    new T.PlaneGeometry(5.7, 4.7).rotateX(-Math.PI / 2),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader:
        'varying vec2 t;void main(){t=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:
        'varying vec2 t;void main(){gl_FragColor=vec4(.05,.09,.18,.84*(1.-smoothstep(.2,.49,length(t-.5))));}',
    }),
  )
  baseShade.position.set(0, 0.02, -47.83)
  scene.add(baseShade)
  scene.add(vip)
  let fleet = new T.InstancedMesh(carrier(0x217fae), cabinMat, 8)
  fleet.frustumCulled = false
  scene.add(fleet)
  let atlas = treeAtlas(),
    trees = treeMesh(atlas, 166),
    random = randomSequence()
  textures.push(atlas)
  let m = new T.Matrix4()
  for (let i = 0; i < trees.count; i++) {
    let h = 5 + random() * 10
    m.makeScale(h * 0.4, h, i % 4)
    m.elements[1] = 0.68 + random() * 0.33
    let x = (random() > 0.5 ? 1 : -1) * (10 + random() * 26)
    m.setPosition(
      i < 80 ? x : (i % 2 ? -1 : 1) * (9 + random() * 39),
      -1,
      i < 80 ? random() * 56 - 54 : -56 - random() * 16,
    )
    trees.setMatrixAt(i, m)
  }
  scene.add(trees)
  let count = line.people.length
  let gear = outerwear()
  let crowd = [0, 1, 2, 3].map((i) => new T.InstancedMesh(guest(i), gear, Math.ceil((count - i) / 4)))
  let guards = new T.InstancedMesh(guest(4), gear, line.patrol.length)
  for (let i = 0; i < guards.count; i++) guards.setColorAt(i, new T.Color(0xff2c19))
  let palette = [
    0x0c7379, 0xb34b38, 0xb6c3ca, 0xd79926, 0xf7e8cc, 0x30467e, 0x522e49, 0x192f40, 0x325449, 0xc67529,
    0x122535, 0x45839b,
  ]
  for (let i = 0; i < count; i++) {
    let tint = palette[(i * 7 + Math.floor(i / 7) * 3) % palette.length]!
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
      let size = 0.87 + 0.22 * Math.abs(Math.sin(i * 32))
      if (n.y < p.y - 0.55 && Math.abs(n.x - p.x) < 1.6) size = 0
      m.makeRotationY(Math.sin(i) * 0.39 + (i % 5 === 1 ? 1.23 : i % 11 === 0 ? -1.94 : 0))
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
    let phone = camera.aspect < 1
    let fov = phone ? 66 + 24 * rise : 55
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
      (phone ? 4.07 : 4.11) + 0.55 * follow + 0.89 * pan + 3.3 * rise - p.y,
    )
    camera.lookAt(x, 1.27 + 0.11 * rise, -3.8 * (1 - rise) - p.y)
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
