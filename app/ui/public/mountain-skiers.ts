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
  let { add, box, build } = modelParts()
  let dark = 0x242c3b
  let jacket = 0xffffff
  for (let side of [-1, 1]) {
    let x = side * 0.14
    box(dark, 0.095, 0.055, 1.18, new Vector3(x, 0, 0.05))
    if (lite) continue
    add(new THREE.BoxGeometry(0.095, 0.05, 0.16).rotateX(-0.48), dark, new Vector3(x, 0.04, 0.7))
    add(new THREE.BoxGeometry(0.15, 0.31, 0.17).rotateX(0.42), dark, new Vector3(x, 0.16, 0.04))
    add(new THREE.BoxGeometry(0.18, 0.35, 0.18).rotateX(-0.85), dark, new Vector3(x, 0.4, -0.025))
    add(new THREE.BoxGeometry(0.14, 0.36, 0.15).rotateZ(side * 0.6).rotateX(-0.5),
      jacket, new Vector3(side * 0.28, 0.62, 0.06))
    add(new THREE.BoxGeometry(0.025, 0.025, 0.87).rotateX(-0.57), dark, new Vector3(side * 0.38, 0.27, -0.2))
  }
  if (lite) box(dark, 0.36, 0.52, 0.22, new Vector3(0, 0.26, 0))
  add(new THREE.BoxGeometry(lite ? 0.59 : 0.46, 0.47, 0.32).rotateX(0.38), jacket, new Vector3(0, 0.67, -0.025))
  add(new THREE.SphereGeometry(0.157, lite ? 4 : 6, lite ? 3 : 4), dark, new Vector3(0, 0.97, 0.11))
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
      width: 0.008 + random() * 0.008, size: 0.022 + random() * 0.005,
      jump: !track.easy && random() < 0.45 ? track.length * (0.25 + 0.5 * random()) : -1,
    }
  })

  let right = new Vector3(), up = new Vector3(), forward = new Vector3(), pos = new Vector3()
  let pose = new THREE.Matrix4(), lean = new THREE.Matrix4(), scale = new Vector3()
  function update(seconds: number) {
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
      let s = size * Math.min(1, Math.min(d, length - d) / 0.022)
      pose.scale(scale.set(s, s * (1 - air * 0.22), s))
      mesh.setMatrixAt(i, pose.setPosition(pos))
    }
    mesh.instanceMatrix.needsUpdate = true
  }
  update(0)
  // Pick a long uninterrupted descent near the Stoke. Track the centreline
  // with the rider's actual speed, leaving room for their turns and jumps.
  function followSkier(seconds: number, duration: number) {
    let best = Infinity
    let chosen: typeof riders[number] | undefined
    for (let rider of riders) {
      let { offset, speed, track: { length, path } } = rider
      let d = (offset + seconds * speed) % length
      if (d + speed * duration >= length) continue
      let mid = path[Math.round((d + speed * duration / 2) / length * (path.length - 1))]!
      let score = Math.hypot(mid.x - 0.35, mid.z - 0.95)
      if (score < best) {
        best = score
        chosen = rider
      }
    }
    if (!chosen) return null
    let { offset, speed, track: { length, path } } = chosen
    return (time: number) => {
      let u = (offset + time * speed) % length / length * (path.length - 1)
      let k = Math.floor(u)
      let point = new Vector3().lerpVectors(path[k]!, path[k + 1]!, u - k)
      point.y = grid.height(point.x, point.z) + 0.016
      return point
    }
  }
  function dispose() {
    mesh.geometry.dispose()
    material.dispose()
    mesh.dispose()
  }
  return { mesh, update, followSkier, dispose }
}
