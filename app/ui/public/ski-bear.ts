import * as T from './terrain-three.ts'
import { modelParts } from './mountain-lifts.ts'
import type { challenge } from './ski-challenge.ts'
import type { Height } from './ski-free.ts'

// A grizzly facing +X. Merge the hump, ruff, muzzle and ears, leaving just
// the four limbs articulated for the bounding gait.
export function grizzly() {
  let root = new T.Group()
  let fur = new T.MeshPhongMaterial({ vertexColors: true, shininess: 3 })
  let { add, build } = modelParts()
  function tuft(color: number, x: number, y: number, z: number, w: number, h: number, d: number) {
    add(new T.SphereGeometry(1, 12, 9).scale(w, h, d), color, new T.Vector3(x, y, z))
  }
  let brown = 0x54392c,
    dark = 0x271d1a
  tuft(brown, -0.15, 0.71, 0, 0.82, 0.49, 0.43)
  tuft(0x72503a, 0.31, 0.94, 0, 0.49, 0.4, 0.4)
  tuft(brown, 0.55, 0.83, 0, 0.42, 0.4, 0.385)
  tuft(0x624332, 0.88, 0.91, 0, 0.34, 0.3, 0.29)
  tuft(0x967353, 1.15, 0.821, 0, 0.226, 0.147, 0.17)
  tuft(0x181619, 1.32, 0.855, 0, 0.087, 0.065, 0.119)
  for (let s of [-1, 1]) {
    tuft(dark, 0.767, 1.144, s * 0.189, 0.104, 0.109, 0.073)
    tuft(0x151616, 1.125, 0.987, s * 0.177, 0.032, 0.027, 0.029)
  }
  let body = new T.Mesh(build(), fur)
  root.add(body)
  let legs = [-1, 1].flatMap((end) =>
    [-1, 1].map((side) => {
      let parts = modelParts()
      parts.add(new T.SphereGeometry(1, 10, 8).scale(0.18, 0.425, 0.156), brown, new T.Vector3(0, -0.22, 0))
      parts.add(new T.SphereGeometry(1, 10, 8).scale(0.2, 0.123, 0.14), dark, new T.Vector3(0.055, -0.59, 0))
      let leg = new T.Mesh(parts.build(), fur)
      root.add(leg)
      return { leg, end, side }
    }),
  )
  let shade = new T.Mesh(
    new T.SphereGeometry(1, 16, 6),
    new T.MeshPhongMaterial({ color: 0x1c2d48, transparent: true, opacity: 0.4 }),
  )
  shade.scale.set(1.14, 0.027, 0.52)
  root.add(shade)
  function update(bear: ReturnType<typeof challenge>['bear'], height: Height) {
    root.visible = bear.active
    if (!bear.active) return
    let { x, z, dx, dz, age } = bear
    let slope = (height(x + dx * 0.1, z + dz * 0.1) - height(x - dx * 0.1, z - dz * 0.1)) / 1.08
    root.position.set(x, height(x, z) + 0.04, z)
    root.rotation.set(0, Math.atan2(-dz, dx), Math.atan(slope), 'YXZ')
    let phase = age * 13
    body.position.y = 0.072 * Math.sin(phase)
    body.rotation.z = 0.065 * Math.cos(phase)
    for (let { leg, end, side } of legs) {
      let t = phase + side * 0.72 + end * 1.55
      leg.position.set(0.53 * end, 0.68 + 0.095 * Math.max(0, Math.sin(t)), side * 0.235)
      leg.rotation.z = 0.62 * Math.cos(t)
    }
  }
  root.visible = false
  return { root, update }
}
