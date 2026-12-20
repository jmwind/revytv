import * as T from './terrain-three.ts'
import type { Rider } from './ski-course.ts'

const { Vector3 } = T
const ruby = 0xb92e21,
  shell = 0xf04c22,
  zip = 0x83262a,
  navy = 0x152034,
  slate = 0x202e43
const graphite = 0x101723,
  bone = 0xeae6d6,
  gold = 0xffb32e

// Cross sections of the shell, helmet and outerwear. The fourth dimension
// moves the centre of each ring along the skier's fore/aft axis.
function loft(rings: number[][], cloth = false) {
  let pos = [],
    indices = [],
    sides = cloth ? 24 : 16
  for (let [k, ring] of rings.entries()) {
    for (let i = 0; i < sides; i++) {
      let theta = (i * Math.PI * 2) / sides
      // Bias the seam and break up specular highlights at fabric folds.
      let crease = cloth ? 0.043 * Math.sin(5 * theta + k * 0.8) + 0.026 * Math.sin(theta * 9 - k * 1.7) : 0
      let ripple = cloth ? 0.012 * Math.sin(theta * 2 + k * 1.67) : 0
      pos.push(
        Math.sin(theta) * ring[1]! * (1 + crease),
        ring[0]! + ripple,
        (ring[3] ?? 0) + Math.cos(theta) * ring[2]! * (1 + crease),
      )
      let a = k * sides + i,
        b = k * sides + ((i + 1) % sides)
      if (k) indices.push(a - sides, b - sides, a, b - sides, b, a)
    }
  }
  let geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

export function createRider() {
  let root = new T.Group(),
    torso = new T.Group(),
    head = new T.Group()
  root.add(torso)
  torso.add(head)
  let materials = new Map<number, T.MeshPhongMaterial>()
  let ball = new T.SphereGeometry(1, 16, 12)
  let cube = new T.BoxGeometry()
  function part(parent: T.Group, geometry: T.BufferGeometry, color: number, x = 0, y = 0, z = 0) {
    let mat = materials.get(color)
    if (!mat) {
      mat = new T.MeshPhongMaterial({
        color,
        shininess: color === gold ? 85 : 12,
        specular: color === gold ? 0xffd497 : 0x15191c,
      })
      materials.set(color, mat)
    }
    let mesh = new T.Mesh(geometry, mat)
    mesh.position.set(x, y, z)
    parent.add(mesh)
    return mesh
  }
  function shape(
    parent: T.Group,
    color: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    round = true,
  ) {
    let mesh = part(parent, round ? ball : cube, color, x, y, z)
    mesh.scale.set(w, h, d)
    return mesh
  }

  part(
    torso,
    loft(
      [
        [-0.09, 0, 0],
        [-0.08, 0.209, 0.157],
        [-0.045, 0.206, 0.15],
        [-0.026, 0.217, 0.16],
        [0, 0.215, 0.161],
        [0.055, 0.202, 0.157],
        [0.08, 0.208, 0.169],
        [0.117, 0.191, 0.143],
        [0.14, 0.198, 0.157],
        [0.18, 0.183, 0.14],
        [0.24, 0.197, 0.149],
        [0.33, 0.225, 0.157],
        [0.43, 0.232, 0.14],
        [0.49, 0.21, 0.12],
        [0.53, 0.108, 0.11],
        [0.54, 0, 0],
      ],
      true,
    ),
    shell,
  )
  shape(torso, ruby, 0, 0.445, 0.094, 0.221, 0.123, 0.129)
  shape(torso, zip, 0, 0.499, 0.089, 0.176, 0.069, 0.124)
  shape(torso, navy, 0, 0.533, 0, 0.115, 0.111, 0.114)
  // Pack, compression straps, rescue whistle and contrasting pull tabs.
  part(
    torso,
    loft([
      [0.018, 0, 0],
      [0.035, 0.107, 0.065],
      [0.079, 0.15, 0.091],
      [0.27, 0.151, 0.105],
      [0.41, 0.126, 0.083],
      [0.453, 0, 0],
    ]),
    navy,
    0,
    0,
    0.19,
  )
  shape(torso, slate, 0, 0.22, 0.257, 0.128, 0.186, 0.053)
  for (let side of [-1, 1]) {
    shape(torso, graphite, side * 0.127, 0.35, 0.125, 0.023, 0.156, 0.072).rotation.z = -side * 0.15
    shape(torso, graphite, side * 0.085, 0.214, 0.294, 0.019, 0.232, 0.015, false).rotation.z = -side * 0.16
    shape(torso, gold, side * 0.088, 0.226, 0.3, 0.027, 0.04, 0.018, false)
    shape(torso, bone, side * 0.018, 0.34, 0.298, 0.011, 0.061, 0.01, false).rotation.z = side * 0.61
    shape(torso, navy, side * 0.155, 0.1, 0.077, 0.038, 0.033, 0.089)
  }
  // Continuous seat above the articulated thighs, including in a deep crouch.
  let seat = shape(root, navy, 0, 0, 0, 0.208, 0.138, 0.168)
  // Shoulder yoke, waist webbing and the hanging hem.
  part(
    torso,
    loft(
      [
        [-0.094, 0.204, 0.155],
        [-0.071, 0.213, 0.158],
        [-0.05, 0.213, 0.157],
      ],
      true,
    ),
    zip,
  )
  for (let side of [-1, 1]) {
    shape(torso, graphite, side * 0.166, 0.435, 0.045, 0.031, 0.089, 0.104).rotation.z = -side * 0.37
    shape(torso, slate, side * 0.15, 0.053, 0.13, 0.049, 0.051, 0.115).rotation.x = -0.28
    shape(torso, bone, side * 0.094, 0.144, 0.294, 0.018, 0.012, 0.014, false)
  }
  shape(torso, graphite, 0, 0.118, 0.294, 0.192, 0.022, 0.023, false)
  head.scale.set(0.865, 0.91, 0.87)
  head.position.set(0, 0.679, -0.039)
  shape(head, navy, 0, -0.028, 0, 0.128, 0.142, 0.134)
  part(
    head,
    loft([
      [-0.028, 0.126, 0.149],
      [0.033, 0.144, 0.168],
      [0.089, 0.125, 0.143],
      [0.128, 0.077, 0.099],
      [0.142, 0, 0],
    ]),
    bone,
  )
  shape(head, graphite, 0, 0.004, 0, 0.146, 0.037, 0.172)
  shape(head, gold, 0, -0.006, -0.115, 0.145, 0.059, 0.079)
  for (let side of [-1, 1]) {
    shape(head, graphite, side * 0.053, 0.116, 0.026, 0.014, 0.014, 0.061)
    shape(head, navy, side * 0.115, -0.048, 0.007, 0.026, 0.06, 0.06)
    shape(head, gold, side * 0.08, 0.007, 0.142, 0.033, 0.014, 0.012)
  }

  let up = new Vector3(0, 1, 0),
    axis = new Vector3()
  function limb(parent: T.Group, color: number, r1: number, r2: number) {
    let mesh = part(
      parent,
      loft(
        [
          [-0.16, 0, 0],
          [-0.06, r1 * 0.9, r1 * 0.9],
          [0, r1, r1],
          [0.09, r1 * 1.04, r1],
          [0.22, r1, r1 * 0.95],
          [0.38, r1 * 0.94, r1 * 0.94],
          [0.52, r2 * 1.04, r2],
          [0.63, r2 * 0.95, r2 * 0.96],
          [0.69, r2 * 1.07, r2 * 1.04],
          [0.735, r2 * 0.94, r2],
          [0.81, r2 * 1.05, r2 * 1.07],
          [0.86, r2 * 0.98, r2],
          [0.92, r2 * 1.06, r2 * 1.09],
          [1.01, r2, r2],
          [1.12, 0, 0],
        ],
        true,
      ),
      color,
    )
    return (a: T.Vector3, b: T.Vector3) => {
      axis.subVectors(b, a)
      mesh.position.copy(a)
      mesh.scale.y = axis.length()
      mesh.quaternion.setFromUnitVectors(up, axis.normalize())
    }
  }
  let limbs = [-1, 1].map((side) => {
    let ski = new T.Group()
    root.add(ski)
    let blade = loft([
      [-0.85, 0, 0, 0.04],
      [-0.81, 0.065, 0.011, 0.031],
      [-0.68, 0.066, 0.011],
      [-0.1, 0.054, 0.012],
      [0.55, 0.059, 0.011],
      [0.76, 0.072, 0.011],
      [0.89, 0.068, 0.011, 0.043],
      [0.95, 0.042, 0.011, 0.097],
      [0.96, 0, 0, 0.103],
    ])
    blade.rotateX(-Math.PI / 2)
    part(ski, blade, navy)
    for (let end of [-1, 1]) {
      shape(ski, gold, 0, 0.012, end * 0.568, 0.111, 0.005, 0.26, false)
      shape(ski, ruby, 0, 0.013, end * 0.672, 0.121, 0.006, 0.064, false)
      shape(ski, graphite, 0, 0.065, end * 0.164, 0.105, 0.094, 0.091, false)
    }
    shape(ski, graphite, 0, 0.088, 0, 0.08, 0.075, 0.19)
    shape(ski, ruby, 0, 0.185, 0, 0.075, 0.127, 0.101).rotation.x = -0.33
    shape(ski, gold, 0, 0.157, 0.084, 0.11, 0.027, 0.024, false)
    let thigh = limb(root, navy, 0.115, 0.093),
      shin = limb(root, slate, 0.094, 0.093)
    let sleeve = limb(torso, ruby, 0.087, 0.073),
      forearm = limb(torso, shell, 0.075, 0.061)
    let knee = shape(root, navy, 0, 0, 0, 0.094, 0.096, 0.102)
    let shoulder = new Vector3(0.218 * side, 0.403, 0)
    shape(torso, shell, shoulder.x, shoulder.y, 0, 0.088, 0.096, 0.097)
    let elbow = shape(torso, ruby, 0, 0, 0, 0.075, 0.079, 0.077)
    let glove = shape(torso, graphite, 0, 0, 0, 0.068, 0.079, 0.084)
    let shaft = part(root, new T.CylinderGeometry(0.009, 0.007, 1.24, 8), slate)
    let basket = shape(root, graphite, 0, 0, 0, 0.038, 0.007, 0.038)
    let hip = new Vector3(),
      ankle = new Vector3(),
      pole = new Vector3(),
      grip = new Vector3()
    let cuff = shape(torso, graphite, 0, 0, 0, 0.065, 0.074, 0.058)
    return (
      turn: number,
      tuck: number,
      air: number,
      swing: number,
      stride: number,
      shove: number,
      cross: number,
    ) => {
      let inner = turn * side
      ski.position.set(
        side * (0.183 + 0.04 * air),
        0.028 + 0.095 * air + cross * (0.1 + 0.056 * side),
        -0.09 * inner + stride * side,
      )
      ski.rotation.set(0.09 * air + cross * 0.12, side * (cross * 0.45 - 0.045 * air), -turn * 0.28)
      hip.copy(seat.position).x += side * 0.091
      ankle.copy(ski.position).add(axis.set(0, 0.211, -0.048))
      knee.position.set(
        side * 0.155 + turn * 0.205,
        0.523 - 0.066 * inner - 0.035 * tuck,
        -0.214 - 0.092 * tuck - 0.09 * inner + stride * side * 0.72,
      )
      thigh(hip, knee.position)
      shin(knee.position, ankle)
      elbow.position.set(
        side * (0.345 + 0.096 * air + 0.092 * inner),
        0.155 + 0.09 * tuck + 0.124 * inner,
        0.024 + 0.072 * tuck - stride * side * 0.6 - shove * 0.23,
      )
      glove.position.set(
        side * (0.448 - 0.169 * tuck + 0.169 * air + 0.11 * inner),
        0.047 + 0.252 * tuck + 0.134 * inner + shove * 0.19,
        -0.261 - 0.05 * tuck + swing * side + 0.097 * inner - stride * side - shove * 0.25,
      )
      sleeve(shoulder, elbow.position)
      forearm(elbow.position, glove.position)
      cuff.position.lerpVectors(glove.position, elbow.position, 0.21)
      // Pole shafts live in ski space. The hands move with the jacket,
      // while the downhill basket skims the snow on each weight transfer.
      grip.copy(glove.position).applyQuaternion(torso.quaternion).add(torso.position)
      let reach = Math.min(0.96, grip.y / 1.22) * (0.95 - 0.32 * tuck - 0.36 * air - 0.1 * inner)
      pole.set(side * (0.19 + 0.12 * air), -reach, Math.sqrt(1 - reach * reach)).normalize()
      shaft.position.copy(grip).addScaledVector(pole, 0.55)
      shaft.quaternion.setFromUnitVectors(up, pole)
      basket.position.copy(grip).addScaledVector(pole, 1.105)
      basket.quaternion.copy(shaft.quaternion)
    }
  })
  function pose(p: Rider, stride = 0, shove = 0) {
    let air = Math.min(1, p.air * 1.8)
    let cross = Math.sin(Math.PI * p.trick.progress) ** 2
    let tuck = Math.min(
      1,
      cross * 0.45 + p.tuck * 0.86 + air * 0.62 + p.impact * 0.9 + 0.18 * Math.abs(p.edge),
    )
    // Counterbalance and shift weight over the downhill boot. Ease back to
    // a relaxed alternating stance on straight glides.
    let turn = p.edge + 0.066 * Math.sin(p.s * 0.19) * (1 - Math.abs(p.edge)) * (1 - air)
    torso.position.set(
      turn * 0.35,
      0.89 - 0.157 * tuck - 0.114 * Math.abs(turn) + 0.021 * Math.sin(p.s * 0.42),
      0.139 + 0.146 * tuck,
    )
    seat.position.copy(torso.position)
    seat.position.y -= 0.047
    seat.rotation.z = -turn * 0.19
    torso.rotation.set(-0.402 - 0.38 * tuck + 0.082 * air, turn * 0.32, -0.19 * turn, 'ZXY')
    head.rotation.set(0.23 + 0.36 * tuck, -turn * 0.3, 0.14 * turn)
    for (let update of limbs) update(turn, tuck, air, Math.sin(p.s * 0.21) * 0.081, stride, shove, cross)
  }
  return { root, torso, head, pose }
}
