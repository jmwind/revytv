import { MathUtils } from './terrain-three.ts'
import { WIDTH, DEPTH, RELIEF } from './terrain-data.ts'
import { riderState, flight, predictLanding, type Controls, type Grid, type Rider } from './ski-course.ts'
import type { Park } from './ski-park.ts'

const { clamp } = MathUtils
export const east = WIDTH * 500
export const south = DEPTH * 500
export type Drop = { x: number; z: number }

// A cubic surface interpolates the height samples without the abrupt changes
// in camera pitch that crossing a DEM cell edge would otherwise introduce.
export function snowHeight(grid: Grid) {
  let n = grid.resortCells,
    stride = n + 1,
    h = grid.resort
  function cubic(a: number, b: number, c: number, d: number, t: number) {
    return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
  }
  function row(i: number, t: number) {
    return cubic(h[i - 1]!, h[i]!, h[i + 1]!, h[i + 2]!, t)
  }
  return (x: number, z: number) => {
    let u = (x / (2 * east) + 0.5) * n,
      v = (z / (2 * south) + 0.5) * n
    let i = Math.floor(u),
      j = Math.floor(v)
    if (i < 1 || j < 1 || i >= n - 1 || j >= n - 1) return (grid.height(x / 1000, z / 1000) * 1000) / RELIEF
    let k = j * stride + i,
      t = u - i
    return (
      (cubic(row(k - stride, t), row(k, t), row(k + stride, t), row(k + 2 * stride, t), v - j) * 1000) /
      RELIEF
    )
  }
}

export type Height = ReturnType<typeof snowHeight>

// Map coordinates in metres. Heading is clockwise from north. No run line
// or waypoint participates in movement, including on the flat valley floor.
export function freeDescent(height: Height, drop: Drop, powder = false) {
  let p = riderState()
  p.x = drop.x
  p.z = drop.z
  let start = height(p.x, p.z)
  let dx = height(p.x - 14, p.z) - height(p.x + 14, p.z)
  let dz = height(p.x, p.z - 14) - height(p.x, p.z + 14)
  p.heading = Math.atan2(dx, -dz)
  p.elevation = start
  function step(dt: number, input: Controls, park?: Park, extraPop = 0) {
    if (p.finished || dt <= 0) return
    let grounded = !p.air
    advance(p, dt, input, park, extraPop)
    if (grounded && p.air) {
      let at = predictLanding(p, (at, dt, input) => advance(at, dt, input, park))
      p.landing.x = at.x
      p.landing.z = at.z
    }
  }
  function advance(p: Rider, dt: number, input: Controls, park?: Park, extraPop = 0) {
    let ground = p.air <= 0
    p.time += dt
    p.impact = Math.max(0, p.impact - 3 * dt)
    p.tuck += (Number(input.tuck) - p.tuck) * (1 - Math.exp(-9 * dt))
    let gx = (height(p.x - 3, p.z) - height(p.x + 3, p.z)) / 6
    let gz = (height(p.x, p.z - 3) - height(p.x, p.z + 3)) / 6
    if (ground) {
      p.edge += (clamp(input.steer, -1, 1) - p.edge) * (1 - Math.exp(-9 * dt))
      let cross = gx * Math.cos(p.heading) + gz * Math.sin(p.heading)
      // A small downhill pull when unweighted. Hold an edge to traverse,
      // or keep turning all the way through an uphill hairpin.
      p.heading +=
        dt *
        (p.edge * (1.74 - p.speed * 0.026) * (powder ? 0.9 : 1) +
          clamp(cross, -1, 1) * 0.48 * (1 - Math.abs(p.edge)))
    }
    let vx = Math.sin(p.heading),
      vz = -Math.cos(p.heading)
    let slope = gx * vx + gz * vz,
      scale = Math.hypot(1, slope)
    let before = p.elevation
    let launched = false
    if (ground) {
      let drag = (0.0078 - 0.0033 * p.tuck) * p.speed ** 2 * (powder ? 1.32 : 1)
      let accel = (9.81 * slope) / scale - drag - 0.24 - Math.abs(p.edge) * 1.25
      // Pole along slowly at walking speed to get out of a hollow.
      p.speed = clamp(
        p.speed + dt * (accel - (input.brake ? 12 : 0)),
        input.brake ? 0 : Math.min(2, p.speed + dt * 1.6),
        32,
      )
      let lip = park?.climb() ?? 0
      let offLip = !!park && p.lip > 0 && !lip
      let boost = park && p.speed >= 4 && ((offLip && park.jump.distance <= 0) || (lip > 0 && input.jump))
      if (offLip || (input.jump && !p.impact)) {
        let pop = boost ? 8.7 + p.speed * 0.045 : input.jump ? 6.2 + p.speed * 0.056 : 0
        if (park && boost && !offLip && park.jump.popNow) {
          park.jump.perfect = true
          pop += 1.65
        } else if (!boost && input.jump) pop += extraPop
        p.air = Math.max(lip, p.lip)
        p.lip = 0
        p.verticalSpeed = pop - (slope * p.speed) / scale
        p.airTime = 0
        launched = true
        if (boost) park?.launch(p.speed / scale)
      } else p.lip = lip
    }
    let travel = (dt * p.speed) / scale
    p.x = clamp(p.x + vx * travel, -east, east)
    p.z = clamp(p.z + vz * travel, -south, south)
    p.s += travel
    p.elevation = height(p.x, p.z)
    if (!ground || launched) flight(p, dt, before - p.elevation, input, park?.surface(p.x, p.z))
    p.maxSpeed = Math.max(p.maxSpeed, p.speed)
    p.finished = Math.abs(p.x) >= east || Math.abs(p.z) >= south
  }
  return { state: p, step, start }
}

// Project a hands-off glide only when placing a new feature. A straight
// ray misses by several metres on a changing fall line near the summit.
export function glideAhead(height: Height, p: Rider, powder: boolean, tuck: boolean) {
  let forecast = freeDescent(height, p, powder)
  let at = forecast.state
  at.heading = p.heading
  at.speed = p.speed
  at.edge = p.edge
  at.tuck = p.tuck
  let coast = { steer: 0, brake: false, jump: false, tuck }
  return { at, step: (dt: number) => forecast.step(dt, coast) }
}
