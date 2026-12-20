import { CatmullRomCurve3, MathUtils, Vector3 } from './terrain-three.ts'
import { SKI_RUNS } from './mackenzie-terrain.ts'
import { latLonToXZ, RELIEF, type decodeHeights } from './terrain-data.ts'

const { clamp, lerp, smoothstep } = MathUtils

export const routes = [
  { name: 'Hollywood', start: 50.9628, type: 'Cruiser', width: 20, spacing: 68, swing: 7.6, trees: 1 },
  {
    name: 'Greely Bowl',
    start: 50.9655,
    type: 'Open powder',
    width: 32,
    spacing: 63,
    swing: 10,
    trees: 0.32,
  },
  { name: 'Snow Rodeo', start: 50.9625, type: 'Long descent', width: 23, spacing: 56, swing: 9, trees: 0.82 },
]
export type Route = (typeof routes)[number]
export type Course = ReturnType<typeof buildCourse>
export type Grid = ReturnType<typeof decodeHeights>

// Metres in the map coordinate system. The simulation uses true vertical
// relief. Round the lidar profile over a skiable width and add small rollers.
export function buildCourse(grid: Grid, route: Route) {
  let run = SKI_RUNS.find((r) => r.n === route.name && r.p[0]?.[0] === route.start)!
  let curve = new CatmullRomCurve3(
    run.p.map((pair) => {
      let [x, z] = latLonToXZ(...pair)
      return new Vector3(x * 1000, 0, z * 1000)
    }),
  )
  let length = Math.floor(curve.getLength())
  let path = curve.getSpacedPoints(length)
  let raw = path.map((v) => (grid.height(v.x / 1000, v.z / 1000) * 1000) / RELIEF)
  let rows = path.map((v, i) => {
    let h = 0,
      x = 0,
      z = 0,
      weight = 0
    for (let j = -24; j <= 24; j += 2) {
      let k = clamp(i + j, 0, length),
        w = 25 - Math.abs(j)
      h += raw[k]! * w
      x += path[k]!.x * w
      z += path[k]!.z * w
      weight += w
    }
    let a = path[Math.max(0, i - 25)]!,
      b = path[Math.min(length, i + 25)]!
    let d = a.distanceTo(b)
    return {
      x: i < 24 || i > length - 24 ? v.x : x / weight,
      z: i < 24 || i > length - 24 ? v.z : z / weight,
      h: h / weight,
      rx: (a.z - b.z) / d,
      rz: (b.x - a.x) / d,
    }
  })

  let startSlope = (rows[15]!.h - rows[0]!.h) / 15
  let endSlope = (rows[length]!.h - rows[length - 15]!.h) / 15
  function height(s: number, offset: number) {
    let i = clamp(Math.floor(s), 0, length - 1)
    let h =
      lerp(rows[i]!.h, rows[i + 1]!.h, clamp(s - i, 0, 1)) +
      (s - clamp(s, 0, length)) * (s < 0 ? startSlope : endSlope)
    let edge = Math.max(0, Math.abs(offset) - route.width)
    let swell = Math.sin(s * 0.081 + offset * 0.17) * 0.14 + Math.sin(s * 0.19 - offset * 0.12) * 0.085
    let roll = Math.max(0, Math.cos((s - 90) * 0.047)) ** 12
    return (
      h +
      swell +
      offset * 0.038 * Math.sin(s * 0.031) +
      roll * 1.1 +
      edge * smoothstep(edge, 0, 10) * (0.27 + 0.15 * Math.sin(s * 0.058 + offset * 0.2))
    )
  }

  // Lateral displacement is measured perpendicular to the local fall line.
  function point(s: number, offset = 0, out = new Vector3()) {
    let i = clamp(Math.floor(s), 0, length - 1)
    let t = clamp(s - i, 0, 1),
      a = rows[i]!,
      b = rows[i + 1]!
    let rx = lerp(a.rx, b.rx, t),
      rz = lerp(a.rz, b.rz, t)
    let extra = s - clamp(s, 0, length)
    return out.set(
      lerp(a.x, b.x, t) + rx * offset + rz * extra,
      height(s, offset),
      lerp(a.z, b.z, t) + rz * offset - rx * extra,
    )
  }
  let gates: { s: number; x: number; radius: number }[] = []
  for (let s = 42; s < length - 25; s += route.spacing) {
    let n = gates.length
    gates.push({
      s,
      x: n ? (n % 2 ? -1 : 1) * route.swing * (0.87 + 0.13 * Math.sin(n * 4)) : 0,
      radius: route.type === 'Cruiser' ? 5.5 : 4.5,
    })
  }
  return { route, length, point, height, gates, vertical: Math.round(height(0, 0) - height(length, 0)) }
}

export interface Controls {
  steer: number
  brake: boolean
  tuck: boolean
  jump: boolean
}

// Keep quick taps between animation frames. A hold only requests rotations
// in the current flight, so landing with Space down cannot launch again.
export function trickButton() {
  let taps = 0,
    duration = 0
  return {
    press() {
      taps = Math.min(3, taps + 1)
      duration = 0
    },
    reset() {
      taps = duration = 0
    },
    sample(dt: number, held: boolean, p: Rider) {
      if (!dt) return false
      duration = held ? duration + dt : 0
      if (taps) {
        taps--
        return true
      }
      return duration >= 0.22 && p.air > 0 && !p.trick.move && !p.trick.queued
    },
  }
}

export function riderState() {
  return {
    z: 0,
    elevation: 0,
    s: 0,
    x: 0,
    speed: 7,
    tuck: 0,
    heading: 0,
    edge: 0,
    time: 0,
    next: 0,
    hits: 0,
    air: 0,
    lip: 0,
    landing: { x: 0, z: 0, time: 0 },
    trick: { move: '', queued: '', progress: 0, direction: 1, flips: 0, spins: 0, name: '' },
    verticalSpeed: 0,
    impact: 0,
    airTime: 0,
    longest: 0,
    maxSpeed: 0,
    finished: false,
  }
}

export function descent(course: Course, powder = false) {
  let state = riderState()
  function step(dt: number, input: Controls) {
    if (state.finished || dt <= 0) return
    let grounded = !state.air
    advance(state, dt, input)
    if (grounded && state.air) {
      let at = predictLanding(state, advance)
      let point = course.point(at.s, at.x)
      state.landing.x = point.x
      state.landing.z = point.z
    }
  }
  function advance(p: Rider, dt: number, input: Controls) {
    let before = course.height(p.s, p.x)
    let grade = clamp((course.height(p.s - 3, p.x) - course.height(p.s + 3, p.x)) / 6, 0.08, 0.8)
    let grounded = p.air <= 0
    let turn = clamp(input.steer, -1, 1)
    p.tuck += (Number(input.tuck) - p.tuck) * (1 - Math.exp(-dt * 9))
    p.time += dt
    p.impact = Math.max(0, p.impact - dt * 3)
    if (grounded) {
      p.edge += (turn - p.edge) * (1 - Math.exp(-dt * 8))
      p.heading += (p.edge * 0.83 - p.heading) * (1 - Math.exp(-dt * 5))
      let drag = lerp(0.0078, 0.0045, p.tuck) * (powder ? 1.32 : 1)
      let acceleration = (9.81 * grade) / Math.hypot(1, grade) - 0.25 - drag * p.speed ** 2
      p.speed = clamp(
        p.speed + dt * (acceleration - 1.7 * Math.abs(p.edge) - (input.brake ? 11 : 0)),
        2.5,
        32,
      )
      if (input.jump && p.impact === 0) {
        p.verticalSpeed = 4.1 + p.speed * 0.05 - grade * p.speed * Math.cos(p.heading)
        p.airTime = 0
      }
    }
    let travel = (p.speed * dt) / Math.hypot(1, grade)
    p.x += travel * Math.sin(p.heading)
    p.s = Math.min(course.length, p.s + travel * Math.cos(p.heading))
    // Soft powder at either shoulder sheds speed and redirects the skis.
    if (Math.abs(p.x) > course.route.width - 1) {
      let side = Math.sign(p.x)
      p.x = side * (course.route.width - 1)
      p.heading = -side * 0.32
      p.edge = 0
      p.speed = Math.max(2.5, p.speed * 0.72)
    }
    if (!grounded || (input.jump && p.impact === 0)) flight(p, dt, before - course.height(p.s, p.x), input)
    p.maxSpeed = Math.max(p.speed, p.maxSpeed)
    let gate = course.gates[p.next]
    if (gate && p.s >= gate.s) {
      if (Math.abs(p.x - gate.x) <= gate.radius) p.hits++
      p.next++
    }
    p.finished = p.s >= course.length
  }
  return { state, step }
}
export type Rider = ReturnType<typeof riderState>

// Heading and speed are locked in the air except at race boundaries.
// Replay just the movement step once at takeoff, with no game events,
// so the target accounts for the actual terrain, banks and ramp profile.
export function predictLanding(p: Rider, advance: (at: Rider, dt: number, input: Controls) => void) {
  let at = { ...p, trick: { ...p.trick } }
  let coast = { steer: 0, brake: false, tuck: false, jump: false }
  for (let i = 0; at.air && !at.finished && i < 360; i++) advance(at, 1 / 60, coast)
  p.landing.time = at.air ? 0 : at.airTime
  return at
}

// A second jump press is a trick request, never another vertical impulse.
// Use closing speed relative to the slope so a steeper landing gives the
// rider more time. Only bank rotations that actually finish before contact.
export function flight(p: Rider, dt: number, drop: number, input: Controls, landing = 0) {
  let t = p.trick
  if (!p.airTime) {
    t.move = t.queued = t.name = ''
    t.progress = t.flips = t.spins = 0
  } else if (input.jump) {
    t.queued =
      Math.abs(input.steer) > 0.28
        ? input.steer < 0
          ? 'Left 360'
          : 'Right 360'
        : input.tuck
          ? 'Frontflip'
          : 'Backflip'
  }
  let speed = p.verticalSpeed + drop / dt
  let remaining = (speed + Math.sqrt(speed * speed + 19.62 * p.air)) / 9.81
  if (!t.move && t.queued) {
    if (remaining > 0.39) {
      t.move = t.queued
      t.direction = t.move === 'Frontflip' || t.move === 'Right 360' ? -1 : 1
      t.progress = 0
    }
    t.queued = ''
  }
  if (t.move) {
    t.progress += dt * Math.max(1 / 0.78, (1 - t.progress) / Math.max(0.045, remaining - 0.08))
    if (t.progress >= 1) {
      if (t.move.endsWith('360')) t.spins++
      else t.flips++
      t.name = t.name && t.name !== t.move ? 'Mixed air' : t.move
      t.move = ''
      t.progress = 0
    }
  }
  p.airTime += dt
  p.air += drop + p.verticalSpeed * dt - 4.905 * dt * dt
  p.verticalSpeed -= 9.81 * dt
  if (p.air <= landing) {
    p.lip = landing
    p.longest = Math.max(p.longest, p.airTime)
    t.move = t.queued = ''
    t.progress = 0
    p.air = p.verticalSpeed = 0
    p.impact = 1
  }
}

export function trickName(p: Rider) {
  let t = p.trick
  let n = t.flips + t.spins + Number(!!t.move)
  let label = t.move && t.name && t.move !== t.name ? 'Mixed air' : t.move || t.name
  if (n < 2) return label
  if (label.endsWith('360')) return n * 360 + '° spin'
  return (n === 2 ? 'Double ' : n === 3 ? 'Triple ' : n + '× ') + label.toLowerCase()
}
