import { freeDescent, type Drop, type Height } from './ski-free.ts'
import type { Controls } from './ski-course.ts'

// Same datum as the map (440 m). A contour instead of a single finish gate
// lets a skier reach the valley from either side of the mountain.
export const baseElevation = 560
export const datum = 440
type Ending = 'tree' | 'bear' | 'base' | 'edge'
export function challenge(
  height: Height,
  drop: Drop,
  treeAt: (x: number, z: number) => Drop | undefined,
  powder = false,
) {
  let physics = freeDescent(height, drop, powder)
  let { state: p, start } = physics
  let bear = { active: false, x: 0, z: 0, dx: 0, dz: 0, age: 0 }
  let nextCrossing = 135,
    direction = 1,
    lastLanding = -20
  let result = {
    ending: undefined as Ending | undefined,
    points: 0,
    vertical: 0,
    jumps: 0,
    dodges: 0,
    bonus: 0,
    notice: '',
    until: 0,
  }
  function reward(message: string, points: number) {
    result.bonus += points
    result.notice = message + ' +' + points
    result.until = p.time + 1.25
  }
  function step(dt: number, input: Controls) {
    if (p.finished || dt <= 0) return
    let inAir = p.air > 0
    let before = p.s
    physics.step(dt, input)
    let trunk = treeAt(p.x, p.z)
    if (trunk && Math.hypot(trunk.x - p.x, trunk.z - p.z) < 0.53) result.ending = 'tree'
    else if (p.finished) result.ending = 'edge'
    if (!bear.active && p.s >= nextCrossing && p.speed > 6 && Math.abs(p.edge) < 0.42) {
      // Commit to a crossing rather than chasing the skier. The warning gives
      // time to change direction, brake or time a jump over the bear.
      let ax = Math.cos(p.heading),
        az = Math.sin(p.heading)
      let lead = 2.9,
        range = ((p.s - before) / dt) * lead
      bear.active = true
      bear.age = 0
      bear.dx = ax * direction * 5.4
      bear.dz = az * direction * 5.4
      bear.x = p.x + az * range - bear.dx * lead
      bear.z = p.z - ax * range - bear.dz * lead
      direction *= -1
    }
    if (bear.active) {
      bear.age += dt
      bear.x += bear.dx * dt
      bear.z += bear.dz * dt
      let d = Math.hypot(p.x - bear.x, p.z - bear.z)
      if (d < 1.25 && p.air < 1.15 && !result.ending) result.ending = 'bear'
      if (bear.age >= 5.8 && !result.ending) {
        bear.active = false
        nextCrossing = p.s + 230
        result.dodges++
        reward('Bear dodge', 250)
      }
    }
    if (!result.ending && !p.air) {
      result.vertical = Math.max(result.vertical, Math.floor(start - p.elevation))
      if (inAir && p.airTime > 0.45 && p.s - lastLanding >= 18 && p.speed > 4) {
        lastLanding = p.s
        result.jumps++
        reward('Landed', Math.round(100 * p.airTime))
      }
      if (p.elevation + datum <= baseElevation && start - p.elevation >= 25) {
        result.ending = 'base'
        result.bonus += 1000
      }
    }
    result.points = result.vertical * 2 + result.bonus
    if (result.ending) p.finished = true
  }
  return { state: p, start, step, bear, result, target: Math.max(25, start + datum - baseElevation) }
}
