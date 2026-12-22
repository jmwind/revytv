import * as THREE from './terrain-three.ts'
import { SKI_RUNS } from './mackenzie-terrain.ts'
import { modelParts } from './mountain-lifts.ts'
import { latLonToXZ, type decodeHeights } from './terrain-data.ts'
import type { GroomingLayerData } from './zone-map-3d.tsx'

type Ground = ReturnType<typeof decodeHeights>
const { Vector3 } = THREE
const jackets = [0xf64622, 0x00849b, 0xffb416, 0x2851ab, 0xbf1950, 0x1b3249, 0x00a683]
const count = 120

// Forward is +Z. The white jacket takes the individual instance colour.
function skierModel(lite: boolean) {
  let { add, build } = modelParts()
  let dark = 0x242c3b
  let jacket = 0xffffff
  for (let side of [-1, 1]) {
    // Split each leg at the knee even in the phone mesh. Stagger the
    // boots and bring the hands forward as the hips settle behind the feet.
    let x = side * 0.105, z = side * 0.044
    let sides = lite ? 3 : 7
    let tube = (r: number, end: number, length: number) =>
      new THREE.CylinderGeometry(r, end, length, sides, 1, true)
    add(new THREE.PlaneGeometry(.083, 1.34).rotateX(-Math.PI / 2), dark, new Vector3(x, .008, z))
    add(tube(.069,.048,.34).rotateX(.41),dark,new Vector3(x,.16,z+.06))
    add(tube(.081,.071,.34).rotateX(-.78),dark,new Vector3(side*.082,.43,z*.5+.014))
    add(tube(.063,.053,.28).rotateZ(side*.43).rotateX(.42),
      jacket,new Vector3(side*.21,.704,.034))
    if (!lite) {
      add(tube(.052,.041,.22).rotateX(-1.05),jacket,new Vector3(side*.27,.537,.084))
      add(new THREE.SphereGeometry(.049,6,4),dark,new Vector3(side*.274,.495,.18))
      add(tube(.008,.006,.92).rotateZ(side*.16).rotateX(.99),dark,new Vector3(side*.333,.28,-.15))
      add(new THREE.PlaneGeometry(.084,.127).rotateX(-1.94),dark,new Vector3(x,.03,z+.715))
    }
  }
  add(new THREE.CylinderGeometry(.18,.143,.405,lite?4:9,1,lite).scale(1,1,.74).rotateX(.55),
    jacket,new Vector3(0,.717,.006))
  add(new THREE.SphereGeometry(.11,lite?3:8,lite?3:6).scale(1,1.12,1.14),dark,new Vector3(0,.984,.176))
  if (!lite) {
    add(new THREE.SphereGeometry(.11,8,4).scale(1,.39,.64),0xeeb343,new Vector3(0,.981,.242))
    add(new THREE.SphereGeometry(.117,7,6).scale(1,1.42,.72).rotateX(.53),dark,new Vector3(0,.811,-.105))
    add(new THREE.SphereGeometry(.157,8,4).scale(1,.54,.86),dark,new Vector3(0,.53,-.095))
  }
  return build()
}

// Sample once at evenly spaced distances. Skip polygon outlines, short links
// and reported closures. A descent always starts at the higher end.
export function skiTracks(grid: Ground, report?: GroomingLayerData['runs']) {
  return SKI_RUNS.flatMap((run, index) => {
    if (!run.n || report?.[index]?.status === 'Closed') return []
    let line = run.p.map(pair => {
      let [x, z] = latLonToXZ(...pair)
      return new Vector3(x, 0, z)
    })
    let first = line[0]!, last = line.at(-1)!
    let drop = grid.height(first.x, first.z) - grid.height(last.x, last.z)
    if (Math.abs(drop) < 0.045) return []
    if (drop < 0) line.reverse()
    let curve = new THREE.CatmullRomCurve3(line)
    let length = curve.getLength()
    if (length < 0.24) return []
    let path = curve.getSpacedPoints(Math.ceil(length / 0.012))
    let easy = run.d === 'green'
    return [{ index, path, length, easy }]
  })
}

export function createSkiers(grid: Ground, report?: GroomingLayerData['runs'], lite = false) {
  let tracks = skiTracks(grid, report)
  let total = tracks.reduce((sum, track) => sum + track.length, 0)
  let material = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 8 })
  let mesh = new THREE.InstancedMesh(skierModel(lite), material, tracks.length ? count : 0)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.frustumCulled = false

  // Distribute by trail length so short pitches don't get crowded. Use a
  // repeatable sequence so the scene stays put across reloads and tests.
  let seed = 734
  let random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  let trackIndex = 0, start = 0
  let riders = Array.from({ length: mesh.count }, (_, i) => {
    let distance = (i + 0.25 + random() * 0.5) / count * total
    while (distance >= start + tracks[trackIndex]!.length) start += tracks[trackIndex++]!.length
    let track = tracks[trackIndex]!
    mesh.setColorAt(i, new THREE.Color(jackets[Math.floor(random() * jackets.length)]!))
    return {
      track, offset: distance - start, speed: (track.easy ? 0.032 : 0.045) + random() * 0.022,
      phase: random() * 2 * Math.PI, frequency: 30 + random() * 18,
      width: 0.008 + random() * 0.008, size: 0.0135 + random() * 0.003,
      jump: !track.easy && random() < 0.45 ? track.length * (0.25 + 0.5 * random()) : -1,
    }
  })

  let right = new Vector3(), up = new Vector3(), forward = new Vector3(), pos = new Vector3()
  let pose = new THREE.Matrix4(), lean = new THREE.Matrix4(), scale = new Vector3()
  // Skiers are drawn large enough to follow from across the valley. The map
  // shrinks them towards life size as the camera comes down to the snow.
  function update(seconds: number, zoom = 1) {
    for (let i = 0; i < riders.length; i++) {
      let { track: { path, length }, offset, speed, phase, frequency, width, size, jump } = riders[i]!
      let d = (offset + seconds * speed) % length
      let u = d / length * (path.length - 1)
      let k = Math.floor(u)
      pos.lerpVectors(path[k]!, path[k + 1]!, u - k)
      forward.subVectors(path[Math.min(k + 2, path.length - 1)]!, path[Math.max(k - 1, 0)]!).normalize()
      right.set(forward.z, 0, -forward.x)
      let turn = d * frequency + phase
      pos.addScaledVector(right, width * Math.sin(turn))
      forward.addScaledVector(right, width * frequency * Math.cos(turn)).normalize()
      // Pitch the skis into the snow and bank into each carved turn.
      let dx = forward.x * 0.009, dz = forward.z * 0.009
      forward.y = (grid.height(pos.x + dx, pos.z + dz) - grid.height(pos.x - dx, pos.z - dz)) / 0.018
      right.set(forward.z, 0, -forward.x)
      up.crossVectors(forward.normalize(), right)
      pose.makeBasis(right, up, forward)
      pose.multiply(lean.makeRotationZ(Math.sin(turn) * 0.31))

      // A short ballistic arc with a tuck, then ease out at the trail end
      // before restarting at the top, never traversing the hill uphill.
      let air = Math.max(0, 1 - ((d - jump) / 0.04) ** 2)
      pos.y = grid.surfaceHeight(pos.x, pos.z) + 0.002 + air * 0.015
      let s = size * zoom * Math.min(1, Math.min(d, length - d) / 0.022)
      pose.scale(scale.set(s, s * (1 - air * 0.22), s))
      mesh.setMatrixAt(i, pose.setPosition(pos))
    }
    mesh.instanceMatrix.needsUpdate = true
  }
  update(0)
  function dispose() {
    mesh.geometry.dispose()
    material.dispose()
    mesh.dispose()
  }
  return { mesh, update, dispose }
}
