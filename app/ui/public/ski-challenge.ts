import { freeDescent, glideAhead, type Drop, type Height } from './ski-free.ts'
import { jumpLine } from './ski-park.ts'
import { trickName, type Controls, type Rider } from './ski-course.ts'

// Same datum as the map (440 m). A contour instead of a single finish gate
// lets a skier reach the valley from either side of the mountain.
export const baseElevation = 560
export const datum = 440
type Ending = 'tree' | 'bear' | 'moose' | 'rock' | 'base' | 'edge'
const lead = 2.9
const jumpCue = lead - 1.02

// Predict the skier's hands-off line once. Animals then cross in formation,
// even if the skier brakes or turns away. The two smaller animals flank
// the adult, crossing the same line a fraction of a second apart.
function stampede(
  group: boolean,
  powder: boolean,
  height: Height,
  treeAt: (x: number, z: number) => Drop | undefined,
) {
  let animals = (group ? [-1, 0, 1] : [0]).map((slot) => ({
    slot,
    x: 0,
    z: 0,
    cleared: false,
    scale: slot ? 0.82 : 1,
  }))
  let state = {
    animals,
    active: false,
    moose: false,
    jumpNow: false,
    age: 0,
    dx: 0,
    dz: 0,
    cleared: 0,
    next: group ? 86 : 135,
  }
  let direction = 1
  function start(p: Rider, tuck: boolean) {
    let { at, step } = glideAhead(height, p, powder, tuck)
    for (let i = 0; i < 58; i++) step(lead / 58)
    let ax = Math.cos(at.heading),
      az = Math.sin(at.heading)
    for (let offset = -4; offset <= 12; offset += 2) {
      if (treeAt(at.x + az * offset, at.z - ax * offset)) {
        state.next = p.s + 7
        return
      }
    }
    state.active = true
    state.moose = group && (powder ? direction > 0 : direction < 0)
    state.age = state.cleared = 0
    let pace = state.moose ? 6.8 : 5.4
    state.dx = ax * direction * pace
    state.dz = az * direction * pace
    let spacing = Math.min(3.1, Math.max(1.9, at.speed * 0.18))
    for (let a of animals) {
      let time = lead + a.slot * Math.min(0.27, spacing / Math.max(1, at.speed))
      a.x = at.x + az * a.slot * spacing - state.dx * time
      a.z = at.z - ax * a.slot * spacing - state.dz * time
      a.cleared = false
    }
    direction *= -1
  }
  return { state, start }
}

export type Crossing = ReturnType<typeof stampede>['state']

export function challenge(
  height: Height,
  drop: Drop,
  treeAt: (x: number, z: number) => Drop | undefined,
  powder = false,
  freestyle = false,
) {
  let physics = freeDescent(height, drop, powder)
  let { state: p, start } = physics
  let park = freestyle ? jumpLine(p, height, treeAt, powder) : undefined
  park?.prepare(false)
  let { state: crossing, start: approach } = stampede(freestyle, powder, height, treeAt)
  let lastLanding = -20,
    lastEdge = 0,
    lastTurn = 0,
    turnDistance = 0
  let vaulted = 0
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
    sweeps: 0,
    rocks: 0,
    pops: 0,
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
    park?.prepare(crossing.active || p.s >= crossing.next - 40)
    let boost = crossing.active && freestyle && crossing.age >= jumpCue && crossing.age < lead
    physics.step(dt, input, park, boost ? 1.45 : 0)
    let trunk = treeAt(p.x, p.z)
    if (trunk && Math.hypot(trunk.x - p.x, trunk.z - p.z) < 0.53) result.ending = 'tree'
    else if (p.finished) result.ending = 'edge'
    else if (park?.rockHit()) result.ending = 'rock'
    if (
      !crossing.active &&
      !park?.jump.active &&
      !p.air &&
      p.s >= crossing.next &&
      p.speed > 6 &&
      Math.abs(p.edge) < 0.42
    )
      approach(p, input.tuck)
    if (crossing.active && !result.ending) {
      crossing.age += dt
      crossing.jumpNow = crossing.age >= jumpCue && crossing.age < lead - 0.35
      for (let a of crossing.animals) {
        a.x += crossing.dx * dt
        a.z += crossing.dz * dt
        if (Math.hypot(p.x - a.x, p.z - a.z) > (crossing.moose ? 1.48 : 1.25) * a.scale) continue
        if (p.air < (crossing.moose ? 2.18 : 1.15) * a.scale) {
          result.ending = crossing.moose ? 'moose' : 'bear'
          break
        }
        if (!a.cleared) {
          a.cleared = true
          crossing.cleared++
          vaulted++
        }
      }
      if (crossing.age >= 5.8 && !result.ending) {
        crossing.active = false
        crossing.next = p.s + (freestyle ? 110 : 230)
        if (!crossing.cleared) {
          result.dodges++
          reward(crossing.moose ? 'Moose dodge' : 'Bear dodge', 250)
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
      let j = park?.jump
      let rocks = j?.active && j.overRock
      if (inAir && p.airTime > 0.45 && (vaulted || rocks || (p.s - lastLanding >= 6 && p.speed > 4))) {
        lastLanding = p.s
        result.jumps++
        result.flips += p.trick.flips
        result.spins += p.trick.spins
        const launched = j && j.active && j.used && !j.scored
        let cliff = launched && j.kind === 'Cliff drop'
        let perfect = launched && j.perfect
        if (launched) j.scored = true
        let sweep = vaulted > 1 && vaulted === crossing.animals.length
        if (cliff) result.cliffs++
        if (perfect) result.pops++
        if (rocks) result.rocks++
        if (sweep) result.sweeps++
        result.vaults += vaulted
        let title = perfect ? 'Perfect pop' : rocks ? 'Boulder gap' : cliff ? 'Cliff drop' : ''
        if (vaulted) {
          let species = crossing.moose ? 'Moose' : 'Bear'
          title = species + (sweep ? ' sweep!' : vaulted > 1 ? ' double' : ' vault')
        }
        let label = [title, trickName(p)].filter(Boolean).join(' + ') || 'Landed'
        reward(
          label,
          Math.round(100 * p.airTime) +
            300 * (p.trick.flips + p.trick.spins) +
            (cliff ? 400 : 0) +
            (perfect ? 500 : 0) +
            (rocks ? 800 : 0) +
            vaulted * (crossing.moose ? 1250 : 1000) +
            (sweep ? 1000 : 0),
        )
      }
      vaulted = 0
      if (j) j.overRock = false
      if (p.elevation + datum <= baseElevation && start - p.elevation >= 25) {
        result.ending = 'base'
        result.bonus += 1000
      }
    }
    result.points = result.vertical * 2 + result.bonus
    if (result.ending) p.finished = true
  }
  return {
    state: p,
    start,
    step,
    crossing,
    park,
    result,
    target: Math.max(25, start + datum - baseElevation),
  }
}
