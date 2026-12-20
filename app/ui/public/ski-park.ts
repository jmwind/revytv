import type { Rider } from './ski-course.ts'
import type { Height, Drop } from './ski-free.ts'

// A jump is fixed in world space once revealed. The skier can carve past
// either side. Local coordinates are across the lip and downhill from it.
export const runIn = 12
export const halfWidth = 4.4
export function jumpLine(p: Rider, height: Height, treeAt: (x: number, z: number) => Drop | undefined) {
  let jump = {
    x: 0,
    z: 0,
    dx: 0,
    dz: 0,
    rise: 0,
    active: false,
    used: false,
    distance: 0,
    across: 0,
    serial: 0,
  }
  let stars = Array.from({ length: 6 }, () => ({ x: 0, z: 0, y: 0, visible: false }))
  let next = 0
  function locate() {
    let x = p.x - jump.x,
      z = p.z - jump.z
    jump.distance = -x * jump.dx - z * jump.dz
    jump.across = -x * jump.dz + z * jump.dx
  }
  function prepare(blocked: boolean) {
    if (jump.active) {
      locate()
      if (
        jump.used
          ? p.air > 0 || jump.distance > -9
          : jump.distance > -6 && Math.abs(jump.across) < 24 && jump.distance < 75
      )
        return
      jump.active = false
      for (let s of stars) s.visible = false
      next = p.s + 16
    }
    if (blocked || p.s < next || p.air || p.speed < 4 || Math.abs(p.edge) > 0.46) return
    let range = jump.serial ? Math.max(40, p.speed * 2.5) : 32
    let dx = Math.sin(p.heading),
      dz = -Math.cos(p.heading)
    // The first landing has a reserved clearing. Later jumps use open snow.
    if (jump.serial)
      for (let i = range - runIn; i < range + Math.max(30, 2.4 * p.speed); i += 2) {
        if (treeAt(p.x + dx * i, p.z + dz * i)) {
          next = p.s + 8
          return
        }
      }
    jump.dx = dx
    jump.dz = dz
    jump.x = p.x + dx * range
    jump.z = p.z + dz * range
    jump.active = true
    jump.used = false
    jump.serial++
    jump.rise = jump.serial % 2 ? 3.5 : 1.85
    locate()
    for (let i = 0; i < 3; i++) {
      let s = stars[i]!,
        d = 17 - i * 8
      s.x = jump.x - d * dx
      s.z = jump.z - d * dz
      s.y = height(s.x, s.z) + 1.38 + profile(d, jump.rise)
      s.visible = true
    }
  }
  function climb() {
    if (!jump.active || jump.used) return 0
    locate()
    return surface(p.x, p.z)
  }
  function surface(x: number, z: number) {
    if (!jump.active || jump.used) return 0
    x -= jump.x
    z -= jump.z
    let distance = -x * jump.dx - z * jump.dz
    if (Math.abs(z * jump.dx - x * jump.dz) > halfWidth || distance < 0 || distance > runIn) return 0
    return profile(distance, jump.rise)
  }
  function launch(speed: number) {
    jump.used = true
    // Place the airborne stars along the same ballistic arc as the skier.
    for (let i = 3; i < 6; i++) {
      let star = stars[i]!,
        t = 0.34 + (i - 3) * 0.49
      star.x = p.x + jump.dx * speed * t
      star.z = p.z + jump.dz * speed * t
      star.y = p.elevation + p.air + 1 + p.verticalSpeed * t - 4.905 * t * t
      star.visible = true
    }
  }
  function collect() {
    let count = 0
    for (let s of stars) {
      if (!s.visible) continue
      if ((s.x - p.x) * jump.dx + (s.z - p.z) * jump.dz < -1.85) {
        s.visible = false
        continue
      }
      if ((s.x - p.x) ** 2 + (s.z - p.z) ** 2 + (s.y - p.elevation - p.air - p.lip - 1) ** 2 < 1.85 ** 2) {
        s.visible = false
        count++
      }
    }
    return count
  }
  return { jump, stars, prepare, climb, surface, launch, collect }
}
export function profile(distance: number, rise: number) {
  return rise * Math.max(0, 1 - distance / runIn) ** 2
}
export type Park = ReturnType<typeof jumpLine>
