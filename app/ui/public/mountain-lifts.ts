import * as THREE from './terrain-three.ts'

import { RESORT_LIFTS, type LiftLine } from './mackenzie-terrain.ts'
import { latLonToXZ, SUN, type decodeHeights } from './terrain-data.ts'

type Ground = ReturnType<typeof decodeHeights>
const { Vector3 } = THREE
const steel = 0x455669
const silver = 0xc7d6de
const charcoal = 0x162130
const resortBlue = 0x4298b5
const gondolaYellow = 0xffcf24
const aluminum = 0xd0d0d0
const brushed = 0x999999
const cabinCount = 40
// Scale hardware around its mount, leaving geographic coordinates alone.
// Terminals come out about 60 m long, twice life size, and towers stand
// clear of the trees. The cabin model keeps its own size for Pow Heist.
const liftScale = 0.33
const modelScale = 0.75
// Real cabins are 2 m wide and would vanish from across the valley. Draw them
// 18 m wide there and shrink them as the map zooms in.
const carrierScale = 0.375

// Kilometres. Like the trail strokes, the lift hardware is enlarged for
// legibility. The route and stations come from the map, the spans are illustrative.
export function liftCircuit(lift: LiftLine, grid: Ground) {
  let cabin = lift.kind === 'gondola'
  let offset = (cabin ? 0.048 : 0.043) * liftScale
  let clearance = (cabin ? 0.13 : 0.115) * liftScale
  let depth = (cabin ? 0.081 : 0.071) * carrierScale
  let radius = 0.04 * carrierScale
  let sagDepth = 0.011 * liftScale
  function highPoint(x: number, z: number, radius: number) {
    let high = grid.height(x, z)
    for (let i = 0; i < 12; i++) {
      let angle = i * Math.PI / 6
      high = Math.max(high, grid.height(x + radius * Math.cos(angle), z + radius * Math.sin(angle)))
    }
    return high
  }

  let stops = lift.points.map(([lat, lon]) => {
    let [x, z] = latLonToXZ(lat, lon)
    return new Vector3(x, grid.height(x, z), z)
  })
  let supports: { point: THREE.Vector3; station: boolean }[] = []
  for (let s = 1; s < stops.length; s++) {
    let start = stops[s - 1]!, end = stops[s]!
    let count = Math.ceil(start.distanceTo(end) / 0.2)
    for (let i = 0; i < count; i++) {
      let point = start.clone().lerp(end, i / count)
      supports.push({ point, station: i === 0 })
    }
  }
  supports.push({ point: stops.at(-1)!, station: true })

  let towers = supports.map(({ point, station }, i) => {
    let next = supports[i + 1]?.point ?? point
    let prev = supports[i - 1]?.point ?? point
    let yaw = Math.atan2(next.x - prev.x, next.z - prev.z)
    let side = new Vector3(Math.cos(yaw), 0, -Math.sin(yaw))
    let ground = grid.height(point.x, point.z)
    point.y = ground + clearance
    if (station) point.y = Math.max(point.y, highPoint(point.x, point.z, offset + radius) + depth + 0.004)
    return { point, station, yaw, side, ground }
  })

  // Check both lanes and the outer edges of the seats against the DEM.
  // Raise both ends of a steep span together to preserve its sag.
  for (let i = 1; i < towers.length; i++) {
    let a = towers[i - 1]!, b = towers[i]!
    let extra = 0
    for (let step = 0; step <= 16; step++) {
      let t = step / 16
      let p = a.point.clone().lerp(b.point, t)
      let side = a.side.clone().lerp(b.side, t)
      let sag = sagDepth * 4 * t * (1 - t)
      for (let sign of [-1, 1]) {
        let lane = p.clone().addScaledVector(side, sign * offset)
        extra = Math.max(extra, highPoint(lane.x, lane.z, radius) + depth + 0.004 + sag - p.y)
      }
    }
    a.point.y += extra
    b.point.y += extra
  }

  // A single continuous rope goes around each end wheel. Both the visible
  // cable and the suspension grips use the very same curve.
  let points: THREE.Vector3[] = []
  for (let direction of [1, -1]) {
    let ordered = direction === 1 ? towers : towers.slice().reverse()
    for (let i = 0; i < ordered.length; i++) {
      let { point, side } = ordered[i]!
      let grip = point.clone().addScaledVector(side, direction * offset)
      if (i) {
        let sag = points.at(-1)!.clone().lerp(grip, 0.5)
        sag.y -= sagDepth
        points.push(sag)
      }
      points.push(grip)
    }
    let { point, side } = ordered.at(-1)!
    let along = new Vector3(-side.z, 0, side.x)
    for (let i = 1; i < 8; i++) {
      let a = i * Math.PI / 8
      points.push(point.clone().addScaledVector(side, direction * offset * Math.cos(a))
        .addScaledVector(along, direction * offset * Math.sin(a)))
    }
  }
  let rope = new THREE.CatmullRomCurve3(points, true)
  rope.arcLengthDivisions = points.length * 12
  let length = rope.getLength()
  let count = cabin ? cabinCount : Math.max(3, Math.round(length / 0.13))
  return { rope, towers, count, offset, speed: (cabin ? 0.04 : 0.034) / length, cabin }
}

// Combine the pieces once per model, then instance each finish separately
// so the cabin paint doesn't tint the glass, hardware or trim.
export function modelParts(textured = false) {
  let pieces: THREE.BufferGeometry[] = []
  function add(geometry: THREE.BufferGeometry, tint: number, at: THREE.Vector3, yaw = 0) {
    geometry.rotateY(yaw).translate(at.x, at.y, at.z)
    // Painted hardware samples the white margin of the cabin artwork.
    if (textured) geometry.getAttribute('uv').array.fill(0)
    let color = new THREE.Color(tint)
    let colors = new THREE.BufferAttribute(new Float32Array(geometry.attributes.position!.count * 3), 3)
    for (let i = 0; i < colors.count; i++) colors.setXYZ(i, color.r, color.g, color.b)
    geometry.setAttribute('color', colors)
    pieces.push(geometry)
  }
  function box(tint: number, w: number, h: number, d: number, at: THREE.Vector3, yaw = 0) {
    add(new THREE.BoxGeometry(w, h, d), tint, at, yaw)
  }
  function build() {
    let geometry = THREE.mergeGeometries(pieces)
    for (let part of pieces) part.dispose()
    pieces.length = 0
    return geometry
  }
  return { add, box, build }
}

// Both cabin finishes share this small glass and lettering texture.
export function cabinArtwork() {
  let canvas = document.createElement('canvas')
  canvas.width = canvas.height = 512
  let ctx = canvas.getContext('2d')!
  ctx.scale(2, 2)
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, 256, 256)
  let glass = ctx.createLinearGradient(0, 0, 0, 256)
  glass.addColorStop(0, '#30445b')
  glass.addColorStop(0.09, '#637183')
  glass.addColorStop(0.16, '#42617f')
  glass.addColorStop(0.36, '#93abc0')
  glass.addColorStop(0.38, '#374456')
  glass.addColorStop(0.4, '#182330')
  glass.addColorStop(0.67, '#101621')
  glass.addColorStop(1, '#263346')
  ctx.fillStyle = glass
  ctx.fillRect(32, 0, 224, 256)
  // A winter ridgeline reflected across the curved end windows.
  ctx.fillStyle = '#293d52'
  ctx.fill(new Path2D('M32 94L55 77 72 85 93 70 109 81 136 60 158 83 170 75 195 90 213 72 231 83 256 68V98H32Z'))
  ctx.fillStyle = '#b9cbda'
  ctx.fill(new Path2D('M77 83L93 70 102 78 93 75 87 81 88 77ZM110 81L136 60 151 76 135 67 131 76 130 70ZM195 90L213 72 220 79 213 77Z'))
  ctx.fillStyle = '#0c1829'
  for (let x of [58, 227]) ctx.fillRect(x, 0, 3, 157)
  ctx.fillStyle = '#fff'
  ctx.fill(new Path2D('M109 200L135 180L177 194L131 194L151 201L136 201L121 190L160 192L136 186Z'))
  ctx.textAlign = 'center'
  ctx.font = 'bold 19px Georgia, serif'
  ctx.fillText('R E V E L S T O K E', 144, 221, 186)
  ctx.font = 'bold 9px sans-serif'
  ctx.fillText('M O U N T A I N   R E S O R T', 144, 235, 150)
  let texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = 'srgb'
  return texture
}

// Local +Z is the travel direction. The origin is the grip on the cable.
export function carrier(paint: number | null) {
  let { box, add, build } = modelParts(paint !== null)
  if (paint !== null) {
    // The end windows bow out at the waist, then taper into a narrow sill.
    // Each row gives the drop from the rope, half-width and half-depth.
    let profile = [
      [30, 17, 16], [35, 20, 18], [45, 23, 20], [56, 24, 21],
      [65, 23, 20], [75, 20, 18], [79, 18, 16],
    ] as const
    let body = new THREE.BoxGeometry(2, 1, 2, 1, profile.length - 1, 1)
    add(body, 0xffffff, new Vector3())
    let position = body.getAttribute('position')
    let normal = body.getAttribute('normal')
    let uv = body.getAttribute('uv')
    for (let i = 0; i < position.count; i++) {
      let x = position.getX(i), z = position.getZ(i)
      let row = Math.round((0.5 - position.getY(i)) * (profile.length - 1))
      let [drop, width, depth] = profile[row]!
      position.setXYZ(i, x * width / 1000, -drop / 1000, z * depth / 1000)
      // Mirror the back UVs so both ends read correctly. Side windows
      // sample the unlettered edge of the same tinted glass.
      let u = normal.getZ(i) ? 144 + x * z * 98 : 42
      uv.setXY(i, u / 256, 1 - (drop - 30) / 49)
    }
    body.computeVertexNormals()
    function rail(color: number, radius: number, path: THREE.Vector3[]) {
      let curve = new THREE.CatmullRomCurve3(path)
      add(new THREE.TubeGeometry(curve, 6, radius, 5), color, new Vector3())
    }
    box(steel, 0.009, 0.005, 0.016, new Vector3())
    rail(aluminum, 0.00165, [
      new Vector3(), new Vector3(0.01, -0.003, 0), new Vector3(0.01, -0.021, 0),
      new Vector3(0, -0.027, 0),
    ])
    box(paint, 0.038, 0.004, 0.033, new Vector3(0, -0.029, 0))
    box(paint, 0.037, 0.002, 0.033, new Vector3(0, -0.08, 0))
    for (let sign of [-1, 1]) {
      box(paint, 0.04, 0.002, 0.003, new Vector3(0, -0.026, sign * 0.012))
      for (let end of [-1, 1]) {
        rail(paint, 0.0018, profile.slice(0, 4).map(([drop, width, depth]) =>
          new Vector3(sign * width / 1000, -drop / 1000, end * depth / 1000)))
      }
    }
  } else {
    // Bare aluminum frame, restraint and slatted bench.
    box(brushed, 0.011, 0.009, 0.024, new Vector3())
    box(aluminum, 0.006, 0.03, 0.006, new Vector3(0, -0.015, 0))
    box(aluminum, 0.07, 0.005, 0.005, new Vector3(0, -0.028, 0))
    for (let x of [-0.033, 0.033]) {
      box(aluminum, 0.004, 0.041, 0.005, new Vector3(x, -0.047, 0))
      box(brushed, 0.004, 0.004, 0.022, new Vector3(x, -0.052, 0.009))
      box(brushed, 0.004, 0.019, 0.004, new Vector3(x, -0.055, -0.012))
    }
    box(aluminum, 0.071, 0.004, 0.004, new Vector3(0, -0.052, 0.02))
    box(brushed, 0.07, 0.007, 0.028, new Vector3(0, -0.066, 0))
    for (let y of [-0.049, -0.056]) {
      box(aluminum, 0.066, 0.005, 0.004, new Vector3(0, y, -0.012))
    }
  }
  return build().scale(modelScale, modelScale, modelScale)
}

export function createLifts(grid: Ground, lite = false) {
  let group = new THREE.Group()
  let material = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 38, specular: 0x555d64 })
  let glass = material.clone()
  if (typeof document !== 'undefined') glass.map = cabinArtwork()
  let sun = new THREE.DirectionalLight(0xfff4df, 2.1)
  sun.position.set(...SUN).multiplyScalar(9.4)
  group.add(sun, new THREE.HemisphereLight(0xe4efff, 0xc4d2e5, 1.9))
  let circuits = RESORT_LIFTS.map(lift => liftCircuit(lift, grid))
  let structure = modelParts()
  for (let { towers, rope, cabin, offset } of circuits) {
    structure.add(new THREE.TubeGeometry(rope, rope.points.length * 4, 0.0035 * liftScale, 5, true), charcoal, new Vector3())
    for (let { point, yaw, station, ground, side } of towers) {
      let at = (dy: number) => new Vector3(point.x, point.y + dy * liftScale, point.z)
      function box(color: number, w: number, h: number, d: number, dy: number, lateral = 0) {
        structure.box(color, w * liftScale, h * liftScale, d * liftScale, at(dy).addScaledVector(side, lateral), yaw)
      }
      // Express the terrain-adjusted height in the model's local units.
      let height = (point.y - ground) / liftScale + 0.012
      let mast = new THREE.CylinderGeometry(0.006, 0.01, height, 7)
      structure.add(mast.scale(liftScale, liftScale, liftScale), steel, at(-height / 2))
      box(steel, 0.115, 0.009, 0.016, -0.006)
      for (let sign of [-1, 1]) {
        box(silver, 0.013, 0.008, 0.038, -0.006, sign * offset)
      }
      if (station) {
        let width = cabin ? 0.18 : 0.116
        let depth = cabin ? 0.136 : 0.094
        let floor = cabin ? -0.09 : -0.079
        box(charcoal, width, 0.024, depth, 0.009)
        box(cabin ? resortBlue : brushed, width + 0.004, 0.009, depth + 0.004, 0.02)
        box(0xd4dfeb, width + 0.008, 0.008, depth + 0.009, 0.028)
        box(silver, width * 0.245, 0.006, depth * 0.61, 0.035)
        box(silver, width, 0.009, depth, floor)
        box(steel, width * 0.83, height, depth * 0.88, floor - height / 2)
        box(charcoal, 0.016, -floor, 0.067, floor / 2)
      }
    }
  }
  let infrastructure = new THREE.Mesh(structure.build(), material)
  group.add(infrastructure)

  // Assign paint to a specific carrier, so the yellow cabin travels all
  // the way around the loop and keeps its colour through both terminals.
  let carriers = circuits.flatMap(({ rope, speed, count, cabin }) =>
    Array.from({ length: count }, (_, i) => ({
      rope, speed, phase: i / count,
      paint: cabin ? (i === 12 ? gondolaYellow : resortBlue) : null,
    })),
  )
  let fleets = [resortBlue, gondolaYellow, null].map(paint => {
    let cars = carriers.filter(car => car.paint === paint)
    let mesh = new THREE.InstancedMesh(carrier(paint), paint === null ? material : glass, cars.length)
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.frustumCulled = false
    group.add(mesh)
    return { mesh, cars }
  })

  let grip = new Vector3(), ahead = new Vector3(), matrix = new THREE.Matrix4()
  let size = new Vector3()
  function update(seconds: number, zoom = 1) {
    size.setScalar(carrierScale / modelScale * Math.pow(zoom, 0.15))
    for (let { cars, mesh } of fleets) {
      for (let i = 0; i < cars.length; i++) {
        let { rope, speed, phase } = cars[i]!
        let u = (seconds * speed + phase) % 1
        rope.getPointAt(u, grip)
        rope.getPointAt((u + 0.0005) % 1, ahead)
        // The hanger stays vertical while the cable pitches up the slope.
        matrix.makeRotationY(Math.atan2(ahead.x - grip.x, ahead.z - grip.z))
        mesh.setMatrixAt(i, matrix.scale(size).setPosition(grip))
      }
      mesh.instanceMatrix.needsUpdate = true
    }
  }
  update(0)

  // Both shadow maps look down from the sun and the snow shader blends them.
  // Towers and cables never move, so theirs is drawn once with smooth edges.
  // Frame just the lifts and runs, for the finest detail the maps can hold.
  let lightView = new THREE.OrthographicCamera(-1.45, 2.55, 2.4, -1.6, 0.1, 20)
  lightView.position.copy(sun.position)
  lightView.lookAt(0, 0, 0)
  lightView.updateMatrixWorld()
  let projection = new THREE.Matrix4().multiplyMatrices(lightView.projectionMatrix, lightView.matrixWorldInverse)
  let resolution = lite ? 1024 : 2048
  let fixedShadow = new THREE.WebGLRenderTarget(resolution, resolution, { depthBuffer: false, samples: 4 })
  let shadow = new THREE.WebGLRenderTarget(resolution, resolution, { depthBuffer: false })

  // A chair is only a few texels wide, so its bars would flash on and off as it
  // crosses the grid. Cast one soft shape per figure instead, always wider than
  // a texel, so it glides.
  let casters = new THREE.Group()
  let spot = new THREE.PlaneGeometry(2, 2)
  function follow(mesh: THREE.InstancedMesh, center: [number, number, number], half: [number, number]) {
    let soft = new THREE.ShaderMaterial({
      // Carriers turn at each end, so their shapes can face either way.
      side: THREE.DoubleSide, transparent: true, depthTest: false, depthWrite: false,
      uniforms: {
        uCenter: { value: new Vector3(...center) }, uHalf: { value: new THREE.Vector2(...half) },
        uTexel: { value: 4 / resolution },
      },
      vertexShader: `
        uniform vec3 uCenter;
        uniform vec2 uHalf;
        uniform float uTexel;
        varying vec2 vSpot;
        varying float vStrength;
        void main() {
          mat4 toSun = viewMatrix * instanceMatrix;
          vec2 across = (toSun * vec4(uHalf.x, 0., 0., 0.)).xy;
          vec2 tall = (toSun * vec4(0., uHalf.y, 0., 0.)).xy;
          float w = max(length(across), .00001), h = max(length(tall), .00001);
          vec2 grown = vec2(w, h) * 1.1 + uTexel * 1.3;
          vSpot = position.xy;
          vStrength = sqrt(min(1., w * h / (grown.x * grown.y) * 2.));
          vec4 at = toSun * vec4(uCenter, 1.);
          at.xy += position.x * across / w * grown.x + position.y * tall / h * grown.y;
          gl_Position = projectionMatrix * at;
        }
      `,
      fragmentShader: `
        varying vec2 vSpot;
        varying float vStrength;
        void main() {
          gl_FragColor = vec4(0., 0., 0., vStrength * (1. - smoothstep(.4, 1., length(vSpot))));
        }
      `,
    })
    let caster = new THREE.InstancedMesh(spot, soft, mesh.count)
    caster.instanceMatrix = mesh.instanceMatrix
    caster.frustumCulled = false
    casters.add(caster)
  }
  for (let { mesh, cars } of fleets) {
    follow(mesh, [0, -0.05 * modelScale, 0], cars[0]!.paint === null
      ? [0.036 * modelScale, 0.021 * modelScale] : [0.023 * modelScale, 0.025 * modelScale])
  }

  let fixed = false
  function castShadows(renderer: THREE.WebGLRenderer) {
    if (!fixed) {
      renderer.setRenderTarget(fixedShadow)
      renderer.render(infrastructure, lightView)
      fixed = true
    }
    renderer.setRenderTarget(shadow)
    renderer.render(casters, lightView)
    renderer.setRenderTarget(null)
  }

  function dispose() {
    shadow.dispose()
    fixedShadow.dispose()
    spot.dispose()
    for (let caster of casters.children as THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>[]) caster.material.dispose()
    glass.map?.dispose()
    glass.dispose()
    infrastructure.geometry.dispose()
    for (let { mesh } of fleets) {
      mesh.geometry.dispose()
      mesh.dispose()
    }
    material.dispose()
  }
  return {
    group, update, follow, castShadows, shadow: shadow.texture, fixedShadow: fixedShadow.texture, projection, dispose,
  }
}
