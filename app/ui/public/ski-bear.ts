import * as T from './terrain-three.ts'
import { modelParts } from './mountain-lifts.ts'
import type { Crossing } from './ski-challenge.ts'
import type { Height } from './ski-free.ts'

// Face local +X. Share the body, limbs and snow shadow across the herd.
function herd(moose: boolean) {
  let root = new T.Group()
  let fur = new T.MeshPhongMaterial({ vertexColors: true, shininess: 3 })
  let { add, build } = modelParts()
  function tuft(color: number, x: number, y: number, z: number, w: number, h: number, d: number, tilt = 0) {
    add(new T.SphereGeometry(1, 12, 8).scale(w, h, d).rotateZ(tilt), color, new T.Vector3(x, y, z))
  }
  let brown = 0x54392c,
    dark = 0x271d1a
  if (moose) {
    tuft(brown, -0.18, 1.28, 0, 1.01, 0.49, 0.4, 0.09)
    tuft(0x654534, 0.37, 1.56, 0, 0.63, 0.43, 0.39, -0.19)
    tuft(dark, 0.82, 1.52, 0, 0.59, 0.35, 0.31, 0.29)
    tuft(brown, 1.28, 1.7, 0, 0.48, 0.28, 0.27, -0.52)
    tuft(0x906748, 1.58, 1.47, 0, 0.27, 0.21, 0.235, -0.42)
    tuft(dark, 1, 1.22, 0, 0.095, 0.25, 0.09, -0.3)
    for (let side of [-1, 1]) {
      tuft(0x151616, 1.29, 1.77, side * 0.246, 0.052, 0.052, 0.034)
      tuft(dark, 1.75, 1.51, side * 0.15, 0.06, 0.038, 0.05)
      tuft(brown, 0.99, 1.97, side * 0.2, 0.094, 0.21, 0.086, 0.64)
      // Broad antler palms, with a fan of tapered tines.
      let horn = 0xe3bc84
      tuft(horn, 1.08, 1.97, side * 0.39, 0.075, 0.066, 0.34)
      tuft(horn, 1, 2.07, side * 0.69, 0.31, 0.092, 0.23, -0.31)
      for (let i = -2; i <= 2; i++) {
        let tine = new T.CylinderGeometry(0.008, 0.068, 0.39 - 0.055 * i, 6)
        tine.rotateZ(-i * 0.52).rotateX(side * 0.47)
        add(tine, horn, new T.Vector3(0.98 + i * 0.19, 2.18 - 0.055 * i, side * 0.79))
      }
    }
  } else {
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
  }
  let body = new T.InstancedMesh(build(), fur, 3)
  let legs = modelParts()
  if (moose) {
    legs.add(new T.CylinderGeometry(0.083, 0.164, 0.65, 8), brown, new T.Vector3(0, -0.19, 0))
    legs.add(new T.CylinderGeometry(0.061, 0.082, 0.51, 8), 0xb79879, new T.Vector3(0, -0.73, 0))
    legs.box(dark, 0.2, 0.14, 0.14, new T.Vector3(0.04, -1, 0))
  } else {
    legs.add(new T.SphereGeometry(1, 10, 8).scale(0.18, 0.425, 0.156), brown, new T.Vector3(0, -0.22, 0))
    legs.add(new T.SphereGeometry(1, 10, 8).scale(0.2, 0.123, 0.14), dark, new T.Vector3(0.055, -0.59, 0))
  }
  let feet = new T.InstancedMesh(legs.build(), fur, 12)
  let shade = new T.InstancedMesh(
    new T.SphereGeometry(1, 12, 6).scale(moose ? 1.5 : 1.14, 0.027, 0.52),
    new T.MeshPhongMaterial({ color: 0x1c2d48, transparent: true, opacity: 0.4 }),
    3,
  )
  root.add(body, feet, shade)
  root.visible = false
  let frame = new T.Group(),
    part = new T.Matrix4()
  for (let mesh of [body, feet, shade]) {
    mesh.frustumCulled = false
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  }
  function update(crossing: Crossing, height: Height) {
    root.visible = crossing.active && moose === crossing.moose
    if (!root.visible) return
    let { dx, dz, age } = crossing
    let pace = Math.hypot(dx, dz)
    let count = 0,
      limb = 0
    for (let { x, z, scale, slot } of crossing.animals) {
      let slope = (height(x + dx * 0.1, z + dz * 0.1) - height(x - dx * 0.1, z - dz * 0.1)) / (0.2 * pace)
      frame.position.set(x, height(x, z) + 0.04, z)
      frame.rotation.set(0, Math.atan2(-dz, dx), Math.atan(slope), 'YXZ')
      frame.scale.setScalar(scale)
      frame.updateMatrix()
      let phase = age * (moose ? 10 : 13) + slot * 2
      shade.setMatrixAt(count, frame.matrix)
      part.makeRotationZ(0.064 * Math.cos(phase)).setPosition(0, 0.072 * Math.sin(phase), 0)
      body.setMatrixAt(count++, part.premultiply(frame.matrix))
      for (let end of [-1, 1])
        for (let side of [-1, 1]) {
          let t = phase + side * (moose ? end * 1.55 : 0.72) + end * (moose ? 0 : 1.55)
          part.makeRotationZ(0.62 * Math.cos(t))
          part.setPosition(
            (moose ? 0.67 : 0.53) * end,
            (moose ? 1.04 : 0.68) + 0.095 * Math.max(0, Math.sin(t)),
            side * 0.235,
          )
          feet.setMatrixAt(limb++, part.premultiply(frame.matrix))
        }
    }
    body.count = shade.count = count
    feet.count = limb
    body.instanceMatrix.needsUpdate =
      feet.instanceMatrix.needsUpdate =
      shade.instanceMatrix.needsUpdate =
        true
  }
  return { root, update }
}

export function wildlife() {
  let bears = herd(false),
    moose = herd(true)
  return {
    root: new T.Group().add(bears.root, moose.root),
    update(crossing: Crossing, height: Height) {
      bears.update(crossing, height)
      moose.update(crossing, height)
    },
  }
}
