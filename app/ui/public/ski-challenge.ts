import { freeDescent, type Drop, type Height } from './ski-free.ts'
import { jumpLine } from './ski-park.ts'
import { trickName, type Controls } from './ski-course.ts'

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
  freestyle = false,
) {
  let physics = freeDescent(height, drop, powder)
  let { state: p, start } = physics
  let park = freestyle ? jumpLine(p, height, treeAt) : undefined
  park?.prepare(false)
  let bear = { active: false, cleared: false, x: 0, z: 0, dx: 0, dz: 0, age: 0 }
  let nextCrossing = 135,
    direction = 1,
    lastLanding = -20,
    lastEdge = 0,
    lastTurn = 0,
    turnDistance = 0
  let vault = false
  let result = {
    ending: undefined as Ending | undefined,
    points: 0,
    vertical: 0,
    jumps: 0,
    dodges: 0,
    bonus: 0,
    stars: 0,
    spins: 0,
    flips: 0,
    carves: 0,
    vaults: 0,
    cliffs: 0,
    combo: 0,
    bestCombo: 0,
    expires: 0,
    burst: 0,
    lastAward: 0,
    notice: '',
    until: 0,
  }
  function reward(message: string, points: number) {
    result.combo = Math.min(5, result.combo + 1)
    result.bestCombo = Math.max(result.bestCombo, result.combo)
    result.expires = p.time + 6
    points *= result.combo
    result.lastAward = points
    result.burst++
    result.bonus += points
    result.notice = message
    result.until = p.time + 1.25
  }
  function step(dt: number, input: Controls) {
    if (p.finished || dt <= 0) return
    let inAir = p.air > 0
    if (p.time > result.expires) result.combo = 0
    park?.prepare(bear.active || p.s >= nextCrossing - 40)
    physics.step(dt, input, park)
    let trunk = treeAt(p.x, p.z)
    if (trunk && Math.hypot(trunk.x - p.x, trunk.z - p.z) < 0.53) result.ending = 'tree'
    else if (p.finished) result.ending = 'edge'
    if (
      !bear.active &&
      !park?.jump.active &&
      !p.air &&
      p.s >= nextCrossing &&
      p.speed > 6 &&
      Math.abs(p.edge) < 0.42
    ) {
      // Commit to a crossing rather than chasing the skier. The warning gives
      // time to change direction, brake or time a jump over the bear.
      // Predict a hands-off line once, including the changing grade and
      // downhill pull. After spawning, the bear follows its own straight path.
      let lead = 2.9
      let forecast = freeDescent(height, p, powder)
      let at = forecast.state
      at.heading = p.heading
      at.speed = p.speed
      at.edge = p.edge
      at.tuck = p.tuck
      let glide = { steer: 0, brake: false, jump: false, tuck: input.tuck }
      for (let i = 0; i < 58; i++) forecast.step(lead / 58, glide)
      let ax = Math.cos(at.heading),
        az = Math.sin(at.heading)
      bear.active = true
      bear.cleared = false
      bear.age = 0
      bear.dx = ax * direction * 5.4
      bear.dz = az * direction * 5.4
      bear.x = at.x - bear.dx * lead
      bear.z = at.z - bear.dz * lead
      direction *= -1
    }
    if (bear.active) {
      bear.age += dt
      bear.x += bear.dx * dt
      bear.z += bear.dz * dt
      let d = Math.hypot(p.x - bear.x, p.z - bear.z)
      if (d < 1.25 && !result.ending) {
        if (p.air < 1.15) result.ending = 'bear'
        else if (!bear.cleared) bear.cleared = vault = true
      }
      if (bear.age >= 5.8 && !result.ending) {
        bear.active = false
        nextCrossing = p.s + 230
        if (!bear.cleared) {
          result.dodges++
          reward('Bear dodge', 250)
        }
      }
    }
    if (!result.ending && park) {
      let pickups = park.collect()
      result.stars += pickups
      result.bonus += pickups * 50
      // Link opposite edges at speed. A held turn or rapid wiggle
      // cannot farm a string of carve bonuses.
      if (!p.air && p.speed > 7 && Math.abs(p.edge) > 0.55) {
        let side = Math.sign(p.edge)
        if (side !== lastEdge) {
          if (lastEdge && p.time - lastTurn < 3 && p.s - turnDistance > 5) {
            result.carves++
            reward('S carve', 125)
          }
          lastTurn = p.time
          turnDistance = p.s
          lastEdge = side
        }
      }
    }
    if (!result.ending && !p.air) {
      result.vertical = Math.max(result.vertical, Math.floor(start - p.elevation))
      if (inAir && p.airTime > 0.45 && (vault || (p.s - lastLanding >= 6 && p.speed > 4))) {
        lastLanding = p.s
        result.jumps++
        result.flips += p.trick.flips
        result.spins += p.trick.spins
        let cliff = park?.jump.used && park.jump.rise > 3 && park.jump.active
        if (cliff) result.cliffs++
        if (vault) result.vaults++
        let move = trickName(p)
        let title = vault ? 'Bear vault' : cliff ? 'Cliff drop' : ''
        let label = [title, move].filter(Boolean).join(' + ') || 'Landed'
        reward(
          label,
          Math.round(100 * p.airTime) +
            300 * (p.trick.flips + p.trick.spins) +
            (cliff ? 400 : 0) +
            (vault ? 1000 : 0),
        )
      }
      vault = false
      if (p.elevation + datum <= baseElevation && start - p.elevation >= 25) {
        result.ending = 'base'
        result.bonus += 1000
      }
    }
    result.points = result.vertical * 2 + result.bonus
    if (result.ending) p.finished = true
  }
  return { state: p, start, step, bear, park, result, target: Math.max(25, start + datum - baseElevation) }
}
