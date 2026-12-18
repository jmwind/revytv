import * as T from './terrain-three.ts'
import { latLonToXZ, RELIEF } from './terrain-data.ts'
import { RESORT_LIFTS } from './mackenzie-terrain.ts'
import { cabinArtwork, carrier, modelParts } from './mountain-lifts.ts'
import { treeAtlas, treeMesh } from './ski-forest.ts'
import { randomSequence } from './ski-snow.ts'
import type { Grid } from './ski-course.ts'
import type { Morning } from './heist-light.ts'

const v = (x: number, y: number, z: number) => new T.Vector3(x, y, z)
const steel = 0xa2aab1,
  slate = 0x263341,
  snow = 0xe5edff,
  cedar = 0x905333,
  blue = 0x077ecc

// Looking south from the north side of the village. +X is west, -Z south.
// Lower station and tower spacing © OpenStreetMap contributors (ODbL)
// https://www.openstreetmap.org/copyright. The loading apron is levelled
// separately since a single cell of the phone DEM spans the whole queue.
export function lowerLift(grid: Grid) {
  let [base, mid] = RESORT_LIFTS.find((l) => l.kind === 'gondola')!.points
  let [x, z] = latLonToXZ(...base!),
    [mx, mz] = latLonToXZ(...mid!)
  let yaw = -Math.atan2(mz - z, mx - x)
  let east = Math.cos(yaw),
    south = -Math.sin(yaw)
  let originX = 17 * east,
    originZ = 51 + 17 * south
  let zero = grid.height(x, z)
  function height(west: number, north: number) {
    let dx = -west - originX,
      dz = -north - originZ
    let h = ((grid.height(x + dx / 1000, z + dz / 1000) - zero) * 1000) / RELIEF
    let blend = T.MathUtils.smoothstep(Math.max(dx, Math.abs(dz) - 70), 0, 35)
    return -0.23 + Math.max(0, h) * blend
  }
  // Chainage from the end of the drive, in metres along the lift line.
  let towers = [0, 5, 60, 147, 244, 344, 443].map((d, i) => {
    let floor = height(-originX - d * east, -originZ - d * south)
    return { d, floor, rope: i === 0 ? 4.67 : floor + (i === 1 ? 5.8 : 13.5) }
  })
  function rope(d: number) {
    let i = 1
    while (i < towers.length - 1 && d > towers[i]!.d) i++
    let a = towers[i - 1]!,
      b = towers[i]!
    let t = (d - a.d) / (b.d - a.d)
    return a.rope + (b.rope - a.rope) * t - 0.085 * (b.d - a.d) * t * (1 - t)
  }
  return { height, rope, towers, yaw }
}

type Paint = (w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) => T.CanvasTexture
type Panel = (t: T.Texture, w: number, h: number, x: number, y: number, z: number) => T.Mesh

// Reference views: the resort's Village & Parking Map and the platform,
// drive and breakover photos at liftblog.com/revelation-gondola-revelstoke-bc/.
export function village(
  scene: T.Scene,
  grid: Grid,
  art: Morning,
  mat: T.MeshPhongMaterial,
  textures: T.Texture[],
  paint: Paint,
  panel: Panel,
) {
  let { height, rope, towers, yaw } = lowerLift(grid)
  let rand = randomSequence()
  let rig = modelParts()
  let box = (w: number, h: number, d: number, x: number, y: number, z: number, color: number) =>
    rig.box(color, w, h, d, v(x, y, z))
  // Sweep a gridded patch out onto the lower mountain with denser samples
  // near the snow front. The gameplay surface covers the central apron.
  let land = new T.PlaneGeometry(1, 1, 96, 80).rotateX(-Math.PI / 2)
  let pos = land.getAttribute('position')
  for (let i = 0; i < pos.count; i++) {
    let x = 130 - 820 * (0.5 - pos.getX(i)) ** 2,
      z = 35 - 710 * (0.5 - pos.getZ(i)) ** 2
    pos.setXYZ(i, x, height(x, z), z)
  }
  land.computeVertexNormals()
  scene.add(
    new T.Mesh(
      land,
      new T.ShaderMaterial({
        uniforms: { ice: { value: art.ice } },
        vertexShader: `varying vec3 p;varying float light;
      void main(){p=position;light=dot(normal,vec3(-.68,.43,-.57));gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
        fragmentShader: `varying vec3 p;varying float light;uniform sampler2D ice;
      void main(){
        float grain=texture2D(ice,p.xz*.027).g-.8;
        vec3 c=mix(vec3(.59,.68,.82),vec3(1.,.86,.74),smoothstep(.25,.57,light+grain*.6));
        gl_FragColor=vec4(mix(c+grain*.37,vec3(.73,.77,.86),smoothstep(50.,510.,length(p))),1.);
      }`,
      }),
    ),
  )
  let atlas = treeAtlas(),
    trees = treeMesh(atlas, 2200)
  textures.push(atlas)
  let m = new T.Matrix4()
  for (let i = 0; i < trees.count; i++) {
    let x = -17 - rand() * 405,
      z = -78 - rand() ** 2 * 288
    if (i < 580) {
      x = -46 - rand() ** 1.5 * 120
      z = 4 - rand() * 137
    }
    let cross = Math.cos(yaw) * (z + 51) + Math.sin(yaw) * x
    if (Math.abs(cross) < 13) z += cross < 0 ? -17 : 17
    let h = 6 + rand() * 16
    m.makeScale(h * (0.22 + rand() * 0.21), h, i % 4)
    m.elements[1] = 0.68 + rand() * 0.44
    trees.setMatrixAt(i, m.setPosition(x, height(x, z) - 0.8, z))
  }
  scene.add(trees)

  // The jog in the shopfront and the two wings across the village plaza
  // leave open snow on the uphill side of the maze.
  let walls: T.BufferGeometry[] = []
  function wing(x: number, z: number, angle: number, bays: number, h: number) {
    let origin = v(x, 0, z)
    let at = (u: number, y: number, d: number) =>
      v(u, y, d)
        .applyAxisAngle(v(0, 1, 0), angle)
        .add(origin)
    let w = 19 * bays
    rig.box(0x553e39, w, h + 0.4, 16, at(0, h / 2 - 0.22, -8), angle)
    rig.box(slate, w + 2, 0.48, 18, at(0, h + 0.16, -8), angle)
    rig.box(snow, w + 2.1, 0.35, 18.1, at(0, h + 0.53, -8), angle)
    for (let k = 0; k < bays; k++) {
      let u = -w / 2 + 9.5 + k * 19
      function face(a: number, depth: number, rot: number) {
        let p = at(a, h / 2 - 0.16, depth)
        walls.push(new T.PlaneGeometry(19, h + 0.32).rotateY(angle + rot).translate(p.x, p.y, p.z))
      }
      face(u, 0.05, 0)
      if (!k) face(-w / 2 - 0.06, -8, -Math.PI / 2)
      if (k === bays - 1) face(w / 2 + 0.06, -8, Math.PI / 2)
      for (let side of [-1, 1]) {
        let post = u + side * 4.45
        rig.box(cedar, 0.42, h, 0.42, at(post, h / 2, 0.15), angle)
        rig.box(0x746960, 0.61, h * 0.21, 0.61, at(post, h * 0.105, 0.22), angle)
        for (let level of [0.26, 0.45, 0.64, 0.84]) {
          rig.box(0x532d23, 5, 0.2, 0.74, at(u + side * 7, level * h, 0.22), angle)
          rig.box(snow, 5, 0.078, 0.77, at(u + side * 7, level * h + 0.14, 0.23), angle)
        }
      }
      rig.box(0x635f5a, 1.6, 2.2, 2, at(u + 6, h + 1, -3), angle)
      rig.box(snow, 1.98, 0.26, 2.32, at(u + 6, h + 2.2, -3), angle)
    }
  }
  wing(31, -9, -Math.PI / 2, 3, 17)
  wing(38, -43, -2.35, 1, 17)
  wing(44, -60, -Math.PI / 2, 1, 17)
  wing(17, -79, 0, 1, 16)
  wing(-6, -91, -0.79, 2, 16)
  wing(57, -105, 0, 2, 17)
  scene.add(
    new T.Mesh(
      T.mergeGeometries(walls),
      new T.ShaderMaterial({
        uniforms: { wood: { value: art.wood } },
        vertexShader:
          'varying vec2 t;varying float depth;void main(){t=uv;vec4 p=modelViewMatrix*vec4(position,1.);depth=-p.z;gl_Position=projectionMatrix*p;}',
        fragmentShader:
          'varying vec2 t;varying float depth;uniform sampler2D wood;void main(){vec3 c=texture2D(wood,t).rgb;gl_FragColor=vec4(mix(c,vec3(.91,.76,.72),.43*smoothstep(15.,140.,depth)),1.);}',
      }),
    ),
  )
  for (let part of walls) part.dispose()
  // Snow-capped timber information board at the back of the line.
  for (let x of [-10.38, -7.44]) box(0.21, 4.43, 0.21, x, 2.15, -10, cedar)
  box(3.86, 0.23, 0.46, -8.91, 4.28, -10, cedar)
  box(3.89, 0.13, 0.48, -8.91, 4.45, -10, snow)
  panel(
    paint(512, 512, (c) => {
      let g = c.createLinearGradient(0, 0, 0, 512)
      g.addColorStop(0, '#567189')
      g.addColorStop(1, '#122031')
      c.fillStyle = g
      c.fillRect(0, 0, 512, 512)
      for (let j = 0; j < 3; j++) {
        c.fillStyle = ['#cadddf', '#718898', '#233749'][j]!
        c.beginPath()
        c.moveTo(0, 512)
        for (let x = 0; x <= 512; x += 4)
          c.lineTo(
            x,
            205 + j * 51 + 43 * Math.sin(x * 0.017 + j * 2) + 24 * Math.cos(x * 0.044) + rand() * 12,
          )
        c.lineTo(512, 512)
        c.fill()
      }
      c.textAlign = 'center'
      c.fillStyle = 'white'
      c.font = 'bold 72px Georgia'
      c.fillText('WELCOME', 256, 110, 455)
      c.font = 'bold 62px Georgia'
      c.fillText('REVELSTOKE', 256, 399, 462)
      c.font = 'bold 22px sans-serif'
      c.fillText('M O U N T A I N   R E S O R T', 256, 439)
    }),
    2.75,
    2.75,
    -8.91,
    2.75,
    -9.98,
  )
  // Ploughed berm beside the return trail, with uneven wind-packed edges.
  let bank = new T.PlaneGeometry(4.5, 32, 12, 56).rotateX(-Math.PI / 2)
  let edge = bank.getAttribute('position')
  for (let i = 0; i < edge.count; i++) {
    let x = edge.getX(i),
      z = edge.getZ(i)
    let h = (1 - (x / 2.25) ** 2) * (1 - (z / 16) ** 6) * (0.77 + 0.15 * Math.cos(z) + rand() * 0.21)
    edge.setXYZ(i, x + 0.48 * Math.sin(z * 0.57) - 10.83, h - 0.08, z - 21)
  }
  bank.computeVertexNormals()
  scene.add(
    new T.Mesh(
      bank,
      new T.ShaderMaterial({
        uniforms: { ice: { value: art.ice } },
        vertexShader:
          'varying vec3 p,n;void main(){p=position;n=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}',
        fragmentShader: `varying vec3 p,n;uniform sampler2D ice;
    void main(){float grain=texture2D(ice,p.xz*.31).g-.8;
    vec3 c=mix(vec3(.54,.63,.81),vec3(1.,.91,.82),smoothstep(.41,.75,dot(n,vec3(-.42,.51,-.74))+grain));
    gl_FragColor=vec4(c+grain*.66,1.);}`,
      }),
    ),
  )
  // Ski racks on the hotel side, in groups with a gap for foot traffic.
  let topsheets = [0x223541, 0x208ea3, 0x9b2028, 0xd76c28, 0x303138, 0xd9c269]
  for (let rack = 0; rack < 5; rack++) {
    let z = -8 - rack * 7
    box(0.13, 0.16, 4.6, 10, 1.24, z, cedar)
    for (let end of [-2, 2])
      for (let side of [-1, 1])
        rig.add(
          new T.BoxGeometry(0.09, 1.51, 0.12).rotateZ(0.36 * side),
          slate,
          v(10 + 0.25 * side, 0.65, z + end),
        )
    for (let k = 0; k < 16; k++) {
      if (rand() < 0.22) continue
      let y = 0.77 + rand() * 0.23,
        tint = topsheets[Math.floor(rand() * topsheets.length)]!
      for (let j of [-1, 1]) {
        let along = z - 1.98 + k * 0.26 + j * 0.061
        rig.add(new T.BoxGeometry(0.034, y * 2, 0.112).rotateZ(-0.28), tint, v(9.84, y, along))
        box(0.074, 0.131, 0.083, 9.81, y, along, slate)
        box(0.051, 0.055, 0.114, 9.84 + (y - 0.14) * 0.28, y * 1.91 - 0.14, along, snow)
      }
    }
  }
  // Powder-day corrals, alternating fabric crowd barriers and open rails.
  for (let s of [-1, 1]) {
    let x = s * 7.35
    for (let j = 0; j < 16; j++) {
      let z = -j * 2.7 - 2
      let color = j > 12 ? 0xefaf24 : steel
      for (let y of [0.19, 1.13]) box(0.047, 0.047, 2.71, x, y, z - 1.35, color)
      box(0.056, 1.15, 0.056, x, 0.575, z, color)
      box(0.56, 0.045, 0.09, x, 0.027, z, color)
      if (j % 4 === 0 || j % 4 === 1) {
        box(0.038, 0.8, 2.68, x, 0.66, z - 1.35, 0x124d79)
        box(0.044, 0.052, 2.68, x, 0.31, z - 1.35, 0x228cc7)
      } else for (let k = 1; k < 12; k++) box(0.025, 0.94, 0.025, x, 0.66, z - k * 0.225, color)
    }
    {
      let z = -23
      box(0.095, 3.08, 0.095, x, 1.54, z, slate)
      panel(
        paint(384, 128, (c) => {
          c.fillStyle = '#074982'
          c.fillRect(0, 0, 384, 128)
          c.strokeStyle = '#c1e8ff'
          c.lineWidth = 4
          c.strokeRect(6, 6, 372, 116)
          c.fillStyle = 'white'
          c.textAlign = 'center'
          c.font = 'bold 56px sans-serif'
          c.fillText(s < 0 ? '↑  SINGLES' : '↑  GROUPS', 192, 84, 344)
        }),
        1.66,
        0.55,
        x,
        2.74,
        z + 0.055,
      )
    }
  }
  // Short fabric snow fence along the edge of the ski-out.
  for (let j = 0; j < 13; j++) {
    let x = -13 - j * 0.81,
      z = -15 - j * 3
    rig.add(new T.CylinderGeometry(0.043, 0.043, 1.64, 6), 0xed6424, v(x, 0.78, z))
    for (let k = 0; k < 6; k++)
      rig.box(0xd1491b, 0.03, 0.024, 3.12, v(x - 0.405, 0.33 + k * 0.2, z - 1.5), 0.264)
  }
  scene.add(new T.Mesh(rig.build(), mat))
  let drive = new T.Group()
  scene.add(drive)
  drive.position.z = -51
  drive.rotation.y = yaw
  // Corrugated blue fascia under a translucent barrel roof, guide rails,
  // compression wheels, and concrete piers between the two loading lanes.
  box(27, 1.63, 9, -3.5, 5.66, 0, blue)
  box(27.1, 0.22, 9.07, -3.5, 4.82, 0, slate)
  for (let j = 0; j < 16; j++) {
    let a = (j - 7.5) * 0.071
    rig.add(
      new T.BoxGeometry(27, 0.19, 0.61).rotateX(a),
      j > 11 ? slate : snow,
      v(-3.5, 8.25 * Math.cos(a) - 0.44, 8.25 * Math.sin(a)),
    )
  }
  for (let i = -16; i <= 10; i += 2) {
    let points = Array.from({ length: 9 }, (_, j) =>
      v(i, 8.28 * Math.cos((j - 4) * 0.142) - 0.4, 8.28 * Math.sin((j - 4) * 0.142)),
    )
    rig.add(new T.TubeGeometry(new T.CatmullRomCurve3(points), 12, 0.051, 5), slate, v(0, 0, 0))
  }
  for (let x of [-17, 10]) {
    for (let i = -4; i <= 4; i++) {
      let h = 1.33 - i * i * 0.079
      box(0.06, h, 1, x, 6.46 + h / 2, i, slate)
      box(0.09, h, 0.045, x, 6.46 + h / 2, i - 0.48, steel)
    }
  }
  for (let x of [-13, -4, 6]) {
    rig.add(new T.CylinderGeometry(0.58, 0.71, 4.56, 14), steel, v(x, 2.17, 0))
    box(1.09, 0.53, 7.11, x, 4.49, 0, steel)
  }
  for (let s of [-1, 1]) {
    box(25, 0.21, 0.36, -4, 4.53, s * 2.86, slate)
    box(25, 0.066, 0.088, -4, 4.4, s * 2.86, steel)
    for (let j = 0; j < 31; j++) {
      let x = -16 + j * 0.8
      rig.add(
        new T.CylinderGeometry(0.205, 0.205, 0.16, 10).rotateX(Math.PI / 2),
        slate,
        v(x, 4.61, s * 3.31),
      )
      box(0.26, 0.057, 0.23, x, 4.69, s * 4.16, 0xffedbf)
    }
  }
  for (let j = 0; j < 185; j++) box(0.013, 1.58, 0.036, -16.98 + j * 0.146, 5.66, 4.5, 0x2598d7)
  let sign = panel(
    paint(1024, 192, (c) => {
      c.fillStyle = '#063f79'
      c.fillRect(0, 0, 1024, 192)
      c.strokeStyle = '#f4f9ff'
      c.lineWidth = 5
      c.strokeRect(6, 6, 1012, 180)
      c.fillStyle = 'white'
      c.font = 'bold 94px sans-serif'
      c.textAlign = 'center'
      c.fillText('Revelation Gondola', 512, 129, 946)
    }),
    6.4,
    1.2,
    0,
    5.66,
    4.53,
  )
  drive.add(sign)
  // Lift attendant booth, scanners and a clear opening for Cabin 01.
  for (let x of [-9.4, 10.9]) {
    box(2.62, 2.96, 2.25, x, 1.45, 4.4, cedar)
    for (let i = 0; i < 12; i++) box(2.64, 0.036, 2.28, x, 0.112 * i, 4.4, 0x583629)
    box(2.42, 1.12, 2.39, x, 2.02, 4.4, slate)
    box(0.09, 1.15, 2.43, x, 2.02, 4.4, steel)
    box(3.08, 0.16, 2.91, x, 3, 4.4, slate)
    box(3.14, 0.23, 2.95, x, 3.19, 4.4, snow)
  }
  for (let s of [-1, 1])
    for (let i = 0; i < 4; i++) {
      let x = s * (2.45 + i * 1.31) * Math.cos(yaw) - 4.35 * Math.sin(yaw)
      let gate = 4.35 / Math.cos(yaw) + x * Math.tan(yaw)
      box(0.21, 1.45, 0.65, x, 0.72, gate, steel)
      box(0.27, 0.08, 0.71, x, 0.04, gate, slate)
      for (let y of [0.51, 0.64, 0.77, 0.9]) box(0.224, 0.011, 0.66, x, y, gate, slate)
      box(0.24, 0.21, 0.67, x, 1.03, gate, blue)
      box(0.32, 0.54, 0.71, x, 1.41, gate, slate)
      box(0.21, 0.12, 0.025, x, 1.51, gate + 0.362, i === 0 ? 0x41ff85 : 0xee423c)
      box(0.145, 0.07, 0.03, x, 1.35, gate + 0.36, steel)
      if (i < 3)
        rig.box(0xffbb28, 1.11, 0.059, 0.065, v(x + s * 0.63, 1, gate + s * 0.63 * Math.tan(yaw)), -yaw)
    }
  // A Canadian flag flies over the village end of the drive.
  rig.add(new T.CylinderGeometry(0.037, 0.052, 4.9, 7), steel, v(8, 8.68, 2))
  let flag = paint(256, 128, (c) => {
    c.fillStyle = 'white'
    c.fillRect(0, 0, 256, 128)
    c.fillStyle = '#db192d'
    c.fillRect(0, 0, 64, 128)
    c.fillRect(192, 0, 64, 128)
    c.fill(
      new Path2D(
        'M126 113 L127 91 L96 95 L99 85 L76 66 L83 62 L79 46 L95 50 L99 43 L112 58 L107 26 L117 32 L128 12 L139 32 L149 26 L144 58 L157 43 L161 50 L177 46 L173 62 L180 66 L157 85 L160 95 L129 91 L130 113 Z',
      ),
    )
  })
  flag.colorSpace = ''
  textures.push(flag)
  let time = { value: 0 }
  let cloth = new T.Mesh(
    new T.PlaneGeometry(2.48, 1.24, 18, 3),
    new T.ShaderMaterial({
      uniforms: { flag: { value: flag }, time },
      vertexShader: `varying vec2 t; varying float sun;uniform float time;
    void main(){t=uv;vec3 p=position;float wave=uv.x*9.-time*4.;
    p.z+=uv.x*.25*sin(wave);p.y+=uv.x*(.126*sin(wave*.83)-.21);
    sun=.82+.15*cos(wave);gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
      fragmentShader:
        'uniform sampler2D flag;varying vec2 t;varying float sun;void main(){gl_FragColor=vec4(texture2D(flag,t).rgb*sun,1.);}',
    }),
  )
  cloth.position.set(9.24, 10.44, 2)
  drive.add(cloth)
  for (let { d, floor, rope: y } of towers.slice(1)) {
    let x = -17 - d
    rig.add(new T.CylinderGeometry(0.39, 0.6, y - floor, 10), steel, v(x, (y + floor) / 2, 0))
    box(1.6, 0.32, 7, x, y + 0.75, 0, steel)
    for (let s of [-1, 1]) {
      box(3.25, 0.2, 0.17, x, y + 0.41, s * 2.9, slate)
      for (let j = -3; j <= 3; j++)
        rig.add(
          new T.CylinderGeometry(0.217, 0.217, 0.23, 10).rotateX(Math.PI / 2),
          steel,
          v(x + j * 0.45, y + 0.226, s * 2.9),
        )
    }
  }
  for (let s of [-1, 1]) {
    let cable = Array.from({ length: 91 }, (_, i) => v(-17 - i * 4.9, rope(i * 4.9), s * 2.9))
    rig.add(new T.TubeGeometry(new T.CatmullRomCurve3(cable), 100, 0.041, 5), slate, v(0, 0, 0))
  }
  drive.add(new T.Mesh(rig.build(), mat))
  let glass = cabinArtwork()
  textures.push(glass)
  let cabinMat = new T.MeshPhongMaterial({ map: glass, vertexColors: true, shininess: 54 })
  // Reflect the shared dawn environment in the cabin windows. Preserve
  // the lettering and the untinted hardware in the artwork margin.
  cabinMat.onBeforeCompile = (shader) => {
    shader.uniforms.peaks = { value: art.peaks }
    shader.fragmentShader =
      'uniform sampler2D peaks;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      if(vMapUv.x>.11 && vMapUv.y>.34){
        vec3 R=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
        vec3 ridge=texture2D(peaks,vec2(.55+.43*R.x,.48+.73*R.y)).rgb;
        outgoingLight=mix(outgoingLight,ridge*ridge*vec3(.37,.48,.61),.74);
      }
      #include <opaque_fragment>
    `,
      )
  }
  let fleet = new T.InstancedMesh(carrier(0x1779be), cabinMat, 23)
  fleet.frustumCulled = false
  drive.add(fleet)
  // The gold cabin occupies the near loading lane during the heist.
  // Keep the other cabins staged under the drive while the line runs.
  let baseShade = new T.InstancedMesh(
    new T.PlaneGeometry(5.7, 4.7).rotateX(-Math.PI / 2),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader:
        'varying vec2 t;void main(){t=uv;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}',
      fragmentShader:
        'varying vec2 t;void main(){gl_FragColor=vec4(.05,.09,.18,.84*(1.-smoothstep(.2,.49,length(t-.5))));}',
    }),
    8,
  )
  drive.add(baseShade)
  let size = v(54, 54, 54)
  function park(index: number, x: number, z: number) {
    fleet.setMatrixAt(index, m.makeScale(54, 54, 54).setPosition(x, 4.48, z))
    baseShade.setMatrixAt(index, m.makeScale(0.81, 1, 0.9).setPosition(x, 0.02, z))
  }
  park(0, -13, 2.88)
  park(1, -5.5, 2.88)
  for (let i = 0; i < 5; i++) park(i + 2, -13 + i * 4.7, -2.88)
  baseShade.setMatrixAt(7, m.identity().setPosition(-3 * Math.sin(yaw), 0.02, 3 * Math.cos(yaw)))
  return (t: number) => {
    time.value = t
    for (let i = 0; i < 16; i++) {
      let s = i < 8 ? 1 : -1
      let d = ((i % 8) * 48 + 384 + s * (t * 5 + 17)) % 384
      fleet.setMatrixAt(
        i + 7,
        m
          .makeRotationY(Math.PI / 2)
          .scale(size)
          .setPosition(-17 - d, rope(d), s * 2.9),
      )
    }
    fleet.instanceMatrix.needsUpdate = true
  }
}
