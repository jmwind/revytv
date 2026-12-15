import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { describe, it } from 'remix/test'
import * as assert from 'remix/assert'

import { decodeHeights, latLonToXZ } from '../app/ui/public/terrain-data.ts'
import { SKI_RUNS } from '../app/ui/public/mackenzie-terrain.ts'
import { buildCourse, descent, routes } from '../app/ui/public/ski-course.ts'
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
        let line = SKI_RUNS.find(r => r.n === route.name && r.p[0]?.[0] === route.start)!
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
    rider.root.traverse(obj => assert.ok(obj.matrixWorld.elements.every(Number.isFinite)))
  })
})
