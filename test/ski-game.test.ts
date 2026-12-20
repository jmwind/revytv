import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { describe, it } from 'remix/test'
import * as assert from 'remix/assert'

import { decodeHeights, latLonToXZ, RELIEF } from '../app/ui/public/terrain-data.ts'
import { SKI_RUNS, ZONE_COORDS } from '../app/ui/public/mackenzie-terrain.ts'
import { buildCourse, descent, routes, trickButton, trickName } from '../app/ui/public/ski-course.ts'
import { freeDescent, snowHeight, east, south } from '../app/ui/public/ski-free.ts'
import { challenge } from '../app/ui/public/ski-challenge.ts'
import { skiStick } from '../app/ui/public/ski-touch.ts'
import { markers } from '../app/ui/public/ski-forest.ts'
import { createRider } from '../app/ui/public/ski-rider.ts'

function terrain(lite: boolean) {
  let path = lite ? 'mackenzie-lite.bin' : 'mackenzie.bin'
  let packed = readFileSync(new URL('../public/terrain/' + path, import.meta.url))
  return decodeHeights(Uint8Array.from(gunzipSync(packed)).buffer, lite)
}

let grid = terrain(false)
let course = buildCourse(grid, routes[0]!)
let neutral = { steer: 0, jump: false, brake: false, tuck: false }

describe('Ski Revy', () => {
  it('anchors each course to its mapped start and end on both terrain grids', () => {
    for (let g of [grid, terrain(true)]) {
      for (let route of routes) {
        let c = buildCourse(g, route)
        let line = SKI_RUNS.find((r) => r.n === route.name && r.p[0]?.[0] === route.start)!
        assert.ok(c.vertical > 150 && c.vertical < 850)
        for (let end of [false, true]) {
          let [x, z] = latLonToXZ(...line.p.at(end ? -1 : 0)!)
          let pos = c.point(end ? c.length : 0)
          assert.ok(Math.hypot(pos.x - x * 1000, pos.z - z * 1000) < 0.01)
        }
        for (let gate of c.gates) {
          assert.ok(gate.s < c.length && Math.abs(gate.x) + gate.radius < route.width)
        }
      }
    }
  })

  it('can carve through every gate, including at mobile frame rates', () => {
    for (let g of [grid, terrain(true)]) {
      for (let route of routes) {
        let c = buildCourse(g, route)
        let { state, step } = descent(c)
        for (let i = 0; i < 6000 && !state.finished; i++) {
          let gate = c.gates[state.next]
          let steer = gate ? (gate.x - state.x - state.heading * state.speed * 0.29) / 7 : 0
          let controls = { ...neutral, steer, tuck: true }
          for (let j = 0; j < 4; j++) step(1 / 120, controls)
          assert.ok(Math.abs(state.x) <= route.width)
        }
        assert.equal(state.s, c.length)
        assert.equal(state.hits, c.gates.length, route.name)
        let time = state.time
        step(1 / 120, neutral)
        assert.equal(state.time, time)
      }
    }
  })

  it('counts misses once and removes passed flags without hiding the finish', () => {
    let { state, step } = descent(course)
    for (let i = 0; i < 12000 && !state.finished; i++) step(1 / 120, neutral)
    assert.equal(state.next, course.gates.length)
    assert.equal(state.hits, 1)
    let flags = markers(course)
    flags.advance(state.next)
    let { geometry, material } = flags.mesh
    assert.ok(geometry.drawRange.start > 0 && geometry.drawRange.start < geometry.index!.count)
    geometry.dispose()
    material.dispose()
  })

  it('brakes, tucks, and turns in the correct directions', () => {
    function ski(change: Partial<typeof neutral>) {
      let { step, state } = descent(course)
      for (let j = 0; j < 240; j++) step(1 / 120, { ...neutral, ...change })
      return state
    }
    assert.ok(ski({ brake: true }).speed < ski({}).speed)
    assert.ok(ski({ tuck: true }).speed > ski({}).speed)
    assert.ok(ski({ steer: -1 }).x < -2)
    assert.ok(ski({ steer: 1 }).x > 2)
  })

  it('leaves the surface, rejects a second jump in midair and absorbs the landing', () => {
    let { state, step } = descent(course)
    let rider = createRider()
    let peak = 0
    for (let i = 0; i < 240; i++) {
      step(1 / 120, { ...neutral, jump: i === 0 || i === 60 })
      peak = Math.max(peak, state.air)
      rider.pose(state)
      if (state.impact > 0) break
    }
    assert.ok(peak > 0.5 && peak < 2)
    assert.equal(state.air, 0)
    assert.ok(state.longest > 0.5 && state.longest < 1.35)
    assert.ok(state.impact > 0)
    rider.root.updateMatrixWorld()
    rider.root.traverse((obj) => assert.ok(obj.matrixWorld.elements.every(Number.isFinite)))
  })
})

describe('Free ski', () => {
  it('starts at the chosen terrain point and follows the fall line on both maps', () => {
    for (let g of [grid, terrain(true)]) {
      let height = snowHeight(g)
      for (let coord of Object.values(ZONE_COORDS)) {
        let [x, z] = latLonToXZ(coord.lat, coord.lon)
        let { state, step, start } = freeDescent(height, { x: x * 1000, z: z * 1000 })
        assert.equal(state.x, x * 1000)
        assert.equal(state.z, z * 1000)
        assert.ok(Math.abs(start - (g.height(x, z) * 1000) / RELIEF) < 14)
        for (let i = 0; i < 1200; i++) {
          step(1 / 120, neutral)
          assert.equal(state.elevation, height(state.x, state.z))
        }
        assert.ok(state.s > 40)
        assert.ok(state.elevation < start)
        assert.equal(state.next, 0)
        assert.ok(!state.finished)
      }
    }
  })

  it('keeps skiing beyond race distances across changing terrain on both grids', () => {
    let { lat, lon } = ZONE_COORDS['Lemming Line']!
    let [x, z] = latLonToXZ(lat, lon)
    for (let g of [grid, terrain(true)]) {
      let height = snowHeight(g)
      let { state, step, start } = freeDescent(height, { x: x * 1000, z: z * 1000 })
      // Simulate three minutes of linked turns and repeated jumps at the physics tick rate.
      for (let i = 0; i < 180 * 120; i++) {
        step(1 / 120, { steer: 0.27 * Math.sin(i / 145), jump: i % 1450 === 240, brake: false, tuck: true })
        if (i % 120 === 0) {
          assert.equal(state.elevation, height(state.x, state.z))
          assert.ok(state.air >= 0 && Number.isFinite(state.air))
          assert.ok(state.speed >= 0 && state.speed <= 32)
        }
      }
      assert.ok(state.s > 3000)
      assert.ok(start - state.elevation > 1000)
      assert.ok(state.longest > 0.5)
      assert.equal(state.next, 0)
      assert.ok(!state.finished)
    }
  })

  it('can traverse outside any course and turn through a full circle', () => {
    let { step, state } = freeDescent((x, z) => z * 0.32, { x: 0, z: 0 })
    for (let i = 0; i < 3900; i++) step(1 / 120, { ...neutral, steer: i < 100 ? 1 : 0 })
    assert.ok(state.x > 80)
    let start = state.heading
    for (let i = 0; i < 800; i++) step(1 / 120, { ...neutral, steer: -1 })
    assert.ok(state.heading < start - 2 * Math.PI)
    assert.ok(!state.finished)
  })

  it('brakes to a halt, restarts, jumps and lands on a traverse', () => {
    let { step, state } = freeDescent((x) => -0.2 * x, { x: 0, z: 0 })
    for (let i = 0; i < 200; i++) step(1 / 120, { ...neutral, brake: true })
    assert.equal(state.speed, 0)
    for (let i = 0; i < 460; i++) step(1 / 120, { ...neutral, jump: i === 180, steer: 0.3 })
    assert.ok(state.speed > 0)
    assert.ok(state.longest > 0.55)
    assert.equal(state.air, 0)
    assert.ok(state.x > 0 && state.z > 0)
  })

  it('ends on a trunk strike but permits a close pass', () => {
    for (let x of [0.2, 0.8]) {
      let run = challenge(
        (x, z) => 500 + z * 0.25,
        { x: 0, z: 0 },
        () => ({ x, z: -8 }),
      )
      for (let i = 0; i < 220; i++) run.step(1 / 120, neutral)
      assert.equal(run.state.finished, x < 0.53)
      assert.equal(run.result.ending, x < 0.53 ? 'tree' : undefined)
    }
  })

  it('gives time to carve, brake or jump past a bear and scores the crossing once', () => {
    for (let action of ['none', 'turn', 'brake', 'jump']) {
      let run = challenge(
        (x, z) => 1000 + z * 0.25,
        { x: 0, z: 0 },
        () => undefined,
      )
      for (let i = 0; i < 2400; i++) {
        let { age, active } = run.crossing
        run.step(1 / 120, {
          steer: action === 'turn' && active && age < 0.35 ? 1 : 0,
          brake: action === 'brake' && active,
          jump: action === 'jump' && age <= 2.4 && age + 1 / 120 > 2.4,
          tuck: false,
        })
      }
      if (action === 'none') {
        assert.equal(run.result.ending, 'bear')
        assert.ok(run.crossing.age > 2.5)
        assert.equal(run.result.dodges, 0)
      } else {
        assert.ok(!run.state.finished)
        let vault = action === 'jump'
        assert.equal(run.result.dodges, vault ? 0 : 1)
        assert.equal(run.result.vaults, vault ? 1 : 0)
        assert.equal(run.result.bonus, (vault ? 1000 : 250) + Math.round(100 * run.state.longest))
      }
    }
  })

  it('recognizes a thumb drag independently from a second finger', () => {
    let pad = skiStick()
    assert.ok(pad.press(8, 85, 139))
    assert.ok(!pad.press(9, 230, 140))
    assert.ok(!pad.release(9))
    pad.move(8, 87, 135)
    assert.equal(pad.state.steer, 0)
    pad.move(8, 46, 100)
    assert.ok(pad.state.steer < -0.9 && pad.state.tuck && !pad.state.brake)
    pad.move(8, 147, 165)
    assert.ok(Number(pad.state.steer) === 1 && !pad.state.tuck && pad.state.brake)
    pad.release(8)
    assert.ok(!pad.state.brake && !pad.state.tuck && !pad.state.steer)
  })

  it('awards vertical, air and a single base bonus with no points for starting at the bottom', () => {
    let run = challenge(
      (x, z) => 150 + z * 0.5,
      { x: 0, z: 0 },
      () => undefined,
    )
    for (let i = 0; i < 1700; i++) run.step(1 / 120, { ...neutral, jump: i === 30 })
    assert.equal(run.result.ending, 'base')
    assert.equal(run.result.jumps, 1)
    assert.equal(run.result.points, run.result.vertical * 2 + 1000 + Math.round(run.state.longest * 100))
    let flat = challenge(
      () => 72,
      { x: 0, z: 0 },
      () => undefined,
    )
    for (let i = 0; i < 240; i++) flat.step(1 / 120, neutral)
    assert.equal(flat.result.points, 0)
    assert.ok(!flat.state.finished)
  })

  it('slows the rider on deep snow and preserves the race course', () => {
    let soft = descent(course, true),
      fast = descent(course)
    let h = (x: number, z: number) => 400 + z * 0.33
    let powder = freeDescent(h, { x: 0, z: 0 }, true),
      normal = freeDescent(h, { x: 0, z: 0 })
    for (let i = 0; i < 480; i++) for (let run of [fast, soft, normal, powder]) run.step(1 / 120, neutral)
    assert.ok(powder.state.speed < normal.state.speed)
    assert.ok(soft.state.speed < fast.state.speed)
    assert.equal(soft.state.hits, fast.state.hits)
  })

  it('finishes only at the edge of the mapped area and stays inside', () => {
    for (let sign of [-1, 1]) {
      for (let axis of ['x', 'z']) {
        let { state, step } = freeDescent((x, z) => -sign * (axis === 'x' ? x : z), {
          x: axis === 'x' ? sign * (east - 2) : 0,
          z: axis === 'z' ? sign * (south - 2) : 0,
        })
        for (let i = 0; i < 120; i++) step(1 / 120, neutral)
        assert.ok(state.finished)
        assert.equal(axis === 'x' ? state.x : state.z, sign * (axis === 'x' ? east : south))
        assert.ok(state.time < 1)
      }
    }
  })
})

describe('Freestyle', () => {
  const dt = 1 / 120
  let height = (x: number, z: number) => 1200 + z * 0.4
  function play() {
    return challenge(height, { x: 0, z: 0 }, () => undefined, false, true)
  }

  it('distinguishes a hop, two presses within one frame, and a hold without bouncing on landing', () => {
    for (let kind of ['hop', 'double tap', 'hold']) {
      let game = freeDescent(height, { x: 0, z: 0 })
      let button = trickButton()
      button.press()
      if (kind === 'double tap') button.press()
      assert.ok(!button.sample(0, false, game.state))
      let launches = 0
      for (let i = 0; i < 310; i++) {
        let grounded = !game.state.air
        let jump = button.sample(dt, kind === 'hold', game.state)
        game.step(dt, { ...neutral, jump })
        if (grounded && game.state.air) launches++
      }
      assert.equal(launches, 1)
      assert.equal(game.state.trick.flips, kind === 'hop' ? 0 : 1)
      button.press()
      button.reset()
      assert.ok(!button.sample(dt, false, game.state))
    }
  })

  it('chains held tricks on a cliff and keeps the same target through rotation changes', () => {
    let game = play()
    let button = trickButton()
    let p = game.state
    for (let i = 0; i < 750 && !p.air; i++) game.step(dt, neutral)
    assert.ok(p.air > 0)
    let target = { ...p.landing }
    button.press()
    for (let i = 0; i < 500 && p.air; i++) {
      game.step(dt, { ...neutral, jump: button.sample(dt, true, p), steer: i > 60 ? 1 : 0 })
    }
    assert.equal(p.air, 0)
    assert.ok(game.result.flips && game.result.spins)
    assert.deepEqual(p.landing, target)
    assert.ok(Math.abs(p.airTime - target.time) < 0.02)
    assert.ok(Math.hypot(p.x - target.x, p.z - target.z) < 0.24)
  })

  it('predicts a landing on the approach ramp without collecting stars ahead of the rider', () => {
    let game = play()
    let p = game.state
    while (p.s < 12) game.step(dt, neutral)
    game.step(dt, { ...neutral, jump: true })
    let target = { ...p.landing }
    assert.equal(game.result.stars, 0)
    assert.ok(!game.park!.jump.used)
    for (let i = 0; i < 320 && p.air; i++) game.step(dt, neutral)
    assert.ok(p.lip > 0 && !p.air)
    assert.ok(Math.hypot(p.x - target.x, p.z - target.z) < 0.24)
  })

  it('projects touchdown across the terrain grids and curved race courses', () => {
    for (let lite of [false, true]) {
      let g = terrain(lite)
      let { lat, lon } = ZONE_COORDS['Lemming Line']!
      let [x, z] = latLonToXZ(lat, lon)
      let freeride = freeDescent(snowHeight(g), { x: x * 1000, z: z * 1000 }, true)
      for (let route of [undefined, ...routes]) {
        let trail = route && buildCourse(g, route)
        let run = trail ? descent(trail) : freeride
        let p = run.state
        p.speed = 19
        p.heading += 0.34
        run.step(dt, { ...neutral, jump: true })
        let target = { ...p.landing }
        for (let i = 0; i < 500 && p.air; i++) run.step(dt, neutral)
        let at = trail ? trail.point(p.s, p.x) : p
        assert.ok(target.time > 0 && !p.air)
        assert.ok(Math.abs(p.airTime - target.time) < 0.025)
        assert.ok(Math.hypot(at.x - target.x, at.z - target.z) < 0.36)
      }
    }
  })

  it('rotates in both directions without adding another takeoff impulse or steering the trajectory', () => {
    for (let [move, steer, tuck] of [
      ['Backflip', 0, false],
      ['Frontflip', 0, true],
      ['Left 360', -1, false],
      ['Right 360', 1, false],
    ] as const) {
      let skier = descent(course),
        plain = descent(course)
      for (let tick = 0; tick < 200; tick++) {
        skier.step(dt, {
          ...neutral,
          steer: tick === 17 ? steer : 0,
          tuck: tick === 17 && tuck,
          jump: tick === 0 || tick === 17,
        })
        plain.step(dt, { ...neutral, jump: tick === 0 })
        assert.equal(skier.state.air, plain.state.air)
        assert.equal(skier.state.x, plain.state.x)
        if (tick === 30) assert.ok(skier.state.trick.progress > 0)
        if (skier.state.impact) break
      }
      assert.equal(trickName(skier.state), move)
      assert.equal(skier.state.trick.progress, 0)
      assert.equal(skier.state.air, 0)
    }
  })

  it('rejects a late flip, then resets the trick on takeoff', () => {
    let game = freeDescent(height, { x: 0, z: 0 })
    for (let i = 0; i < 240; i++) game.step(dt, { ...neutral, jump: i === 0 || i === 151 })
    assert.equal(trickName(game.state), '')
    for (let i = 0; i < 240; i++) game.step(dt, { ...neutral, jump: i === 0 || i === 20 })
    assert.equal(trickName(game.state), 'Backflip')
    game.step(dt, { ...neutral, jump: true })
    assert.equal(trickName(game.state), '')
  })

  it('launches from a cliff, collects six unique stars and banks a double only at touchdown', () => {
    let game = play()
    let taps = 0,
      peak = 0
    for (let i = 0; i < 1100 && !game.result.jumps; i++) {
      let p = game.state
      let jump = p.air > 0 && taps < 2 && p.airTime > 0.14 + taps * 0.49
      if (jump) taps++
      game.step(dt, { ...neutral, jump })
      peak = Math.max(p.air, peak)
      if (p.air) assert.equal(game.result.flips, 0)
    }
    assert.ok(peak > 6)
    assert.equal(game.result.stars, 6)
    assert.equal(game.result.jumps, 1)
    assert.equal(game.result.cliffs, 1)
    assert.equal(game.result.flips, 2)
    assert.equal(game.result.notice, 'Cliff drop + Double backflip')
    assert.equal(game.result.bonus, 6 * 50 + 400 + 600 + Math.round(game.state.airTime * 100))
    let saved = game.result.bonus
    for (let i = 0; i < 900; i++) game.step(dt, { ...neutral, brake: true })
    assert.equal(game.result.combo, 0)
    assert.equal(game.result.bonus, saved)
  })

  it('rewards a timed pop once and gives more air than riding the same lip', () => {
    let peaks = []
    for (let pop of [false, true]) {
      let game = play()
      let peak = 0
      for (let i = 0; i < 1100 && !game.result.jumps; i++) {
        let p = game.state
        game.step(dt, { ...neutral, jump: pop && !p.air && game.park!.jump.popNow })
        peak = Math.max(peak, p.air)
      }
      let { stars, cliffs, pops, bonus } = game.result
      assert.equal(cliffs, 1)
      assert.equal(pops, Number(pop))
      assert.equal(bonus, 50 * stars + Math.round(game.state.airTime * 100) + 400 + 500 * pops)
      peaks.push(peak)
    }
    assert.ok(peaks[1]! > peaks[0]! + 0.5)
  })

  it('credits every animal once on landing and alternates groups with park jumps and boulders', () => {
    for (let powder of [false, true]) {
      let game = challenge(height, { x: 0, z: 0 }, () => undefined, powder, true)
      let { crossing, result, state } = game
      let features = new Set<string>()
      let notices: string[] = []
      for (let i = 0; i < 120 * 45 && !result.rocks; i++) {
        let j = game.park!.jump
        if (j.active) features.add(j.kind)
        let wildlife = crossing.active && crossing.jumpNow && crossing.age > 2.14
        let rock = j.active && j.kind === 'Boulder gap' && j.distance > 0 && j.distance < state.speed * 0.65
        let previous = result.sweeps
        let vaults = result.vaults
        game.step(dt, { ...neutral, jump: !state.air && (wildlife || rock) })
        if (state.air) assert.equal(result.vaults, vaults)
        if (result.sweeps > previous) {
          assert.equal(crossing.cleared, 3)
          assert.equal(result.vaults, vaults + 3)
          let raw = (crossing.moose ? 3750 : 3000) + 1000 + Math.round(state.airTime * 100)
          assert.equal(result.lastAward, raw * result.combo)
          notices.push(result.notice)
        }
      }
      assert.deepEqual(Array.from(features), ['Cliff drop', 'Kicker', 'Boulder gap'])
      let order = ['Bear sweep!', 'Moose sweep!']
      assert.deepEqual(notices, powder ? order.reverse() : order)
      assert.equal(result.rocks, 1)
      assert.equal(result.lastAward, (800 + Math.round(state.airTime * 100)) * result.combo)
      assert.equal(result.dodges, 0)
      assert.ok(!state.finished)
    }
  })

  it('lets a rider brake for a pack or crash into either species without collecting a vault', () => {
    for (let powder of [false, true]) {
      for (let brake of [false, true]) {
        let game = challenge(height, { x: 0, z: 0 }, () => undefined, powder, true)
        let { crossing, result } = game
        for (let i = 0; i < 120 * 23 && !result.ending && !result.dodges; i++) {
          game.step(dt, { ...neutral, brake: brake && crossing.active })
        }
        assert.equal(result.ending, brake ? undefined : powder ? 'moose' : 'bear')
        assert.ok(crossing.age > 2.5)
        assert.equal(result.vaults, 0)
        assert.equal(result.sweeps, 0)
        assert.equal(result.dodges, Number(brake))
      }
    }
  })

  it('requires a real jump or a wide line through the boulder section', () => {
    for (let bypass of [false, true]) {
      let game = play()
      let j = game.park!.jump
      j.kind = 'Boulder gap'
      j.rise = 0
      if (bypass) j.x += 4
      for (let i = 0; i < 600 && !game.result.ending && j.active; i++) game.step(dt, neutral)
      assert.equal(game.result.ending, bypass ? undefined : 'rock')
      assert.equal(game.result.rocks, 0)
      assert.equal(game.result.jumps, 0)
    }
  })

  it('rewards linked turns, leaves room to go around a jump and caps chains at five', () => {
    let game = play()
    for (let i = 0; i < 120 * 7; i++) {
      let steer = Math.floor(i / 78) % 2 === 0 ? 1 : -1
      game.step(dt, { ...neutral, steer, tuck: true })
    }
    assert.equal(game.result.cliffs, 0)
    assert.ok(game.result.carves >= 5)
    assert.equal(game.result.bestCombo, 5)
  })
})
