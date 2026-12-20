import type { Rider } from './ski-course.ts'
import { glideAhead, type Height, type Drop } from './ski-free.ts'

// A jump is fixed in world space once revealed. The skier can carve past
// either side. Local coordinates are across the lip and downhill from it.
export const runIn = 12
export const halfWidth = 4.4
const features = ['Cliff drop', 'Kicker', 'Boulder gap'] as const
type Feature = (typeof features)[number]

// Shared by the rendered snow, star line, contact and landing prediction.
// The cornice rolls over gently and falls away on its flanks.
export function profile(distance: number, rise: number, across = 0) {
  let t = Math.max(0, 1 - distance / runIn)
  if (rise < 3) return rise * t * t
  let side = Math.min(1, Math.abs(across) / halfWidth)
  let ridge = 1 - side ** 3 + 0.045 * Math.sin(across * 2.1 + t * 4) * side
  return rise * t * t * (2.6 - 1.6 * t) * Math.max(0, ridge)
}

export function cornice(across: number) {
  return 0.53 * Math.sin(across * 1.45) + 0.23 * Math.sin(across * 3.7)
}

export const rocks = [
  { across: -1.9, distance: 0.62, width: 1.2, depth: 1.04, rise: 1.04 },
  { across: 0, distance: 0, width: 1.35, depth: 1.28, rise: 1.46 },
  { across: 1.85, distance: -0.46, width: 1.08, depth: 0.93, rise: 0.86 },
]

export function jumpLine(
  p: Rider,
  height: Height,
  treeAt: (x: number, z: number) => Drop | undefined,
  powder: boolean,
) {
  let jump = {
    x: 0,
    z: 0,
    dx: 0,
    dz: 0,
    rise: 0,
    active: false,
    used: false,
    scored: false,
    distance: 0,
    across: 0,
    serial: 0,
    kind: features[0] as Feature,
    perfect: false,
    popNow: false,
    overRock: false,
  }
  let stars = Array.from({ length: 6 }, () => ({ x: 0, z: 0, y: 0, visible: false }))
  let next = 0
  function locate() {
    let x = p.x - jump.x,
      z = p.z - jump.z
    jump.distance = -x * jump.dx - z * jump.dz
    jump.across = -x * jump.dz + z * jump.dx
    if (jump.kind === 'Cliff drop') jump.distance -= cornice(jump.across)
    jump.popNow = jump.distance > 0 && jump.distance <= Math.max(4, p.speed * 0.31)
  }
  function prepare(blocked: boolean) {
    if (jump.active) {
      locate()
      if (jump.kind === 'Boulder gap' && p.air) return
      if (
        jump.used
          ? p.air > 0 || (jump.distance > -9 && jump.distance < 18 && Math.abs(jump.across) < 12)
          : jump.distance > -6 && Math.abs(jump.across) < 24 && jump.distance < 75
      )
        return
      jump.active = false
      for (let s of stars) s.visible = false
      next = p.s + 16
    }
    if (blocked || p.s < next || p.air || p.speed < 4 || Math.abs(p.edge) > 0.46) return
    let range = jump.serial ? Math.max(40, p.speed * 2.5) : 32
    let { at, step } = glideAhead(height, p, powder, p.tuck > 0.5)
    for (let i = 0; i < 110 && range - at.s > 0.015; i++) {
      step(Math.min(0.06, (range - at.s) / at.speed))
      if (jump.serial && treeAt(at.x, at.z)) {
        next = p.s + 8
        return
      }
    }
    let dx = Math.sin(at.heading),
      dz = -Math.cos(at.heading)
    let x = at.x + dx * (range - at.s),
      z = at.z + dz * (range - at.s)
    // The first landing has a reserved clearing. Later jumps use open snow.
    if (jump.serial)
      for (let i = -runIn; i < Math.max(30, 2.4 * p.speed); i += 2) {
        if (treeAt(x + dx * i, z + dz * i)) {
          next = p.s + 8
          return
        }
      }
    jump.dx = dx
    jump.dz = dz
    jump.x = x
    jump.z = z
    jump.active = true
    jump.used = jump.scored = false
    jump.kind = features[jump.serial++ % features.length]!
    jump.perfect = jump.overRock = false
    jump.rise = jump.kind === 'Cliff drop' ? 3.5 : jump.kind === 'Kicker' ? 1.85 : 0
    locate()
    for (let i = 0; i < 3; i++) {
      let s = stars[i]!,
        d = jump.rise ? 17 - i * 8 : 18 - i * 6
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
    let across = z * jump.dx - x * jump.dz
    if (jump.kind === 'Cliff drop') distance -= cornice(across)
    if (Math.abs(across) > halfWidth || distance < 0 || distance > runIn) return 0
    return profile(distance, jump.rise, across)
  }
  function rockHit() {
    if (!jump.active || jump.kind !== 'Boulder gap') return false
    locate()
    for (let rock of rocks) {
      let u = (jump.across - rock.across) / (rock.width + 0.15)
      let v = (jump.distance - rock.distance) / (rock.depth + 0.15)
      let r = u * u + v * v
      if (r >= 1) continue
      if (p.air < rock.rise * Math.sqrt(1 - r)) return true
      jump.overRock = true
    }
    return false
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
  return { jump, stars, prepare, climb, surface, launch, collect, rockHit }
}
export type Park = ReturnType<typeof jumpLine>
