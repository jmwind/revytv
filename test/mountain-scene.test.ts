import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import * as assert from 'remix/assert'
import { describe, it } from 'remix/test'
import { MathUtils, PerspectiveCamera, Vector3 } from 'three'

import { decodeHeights, DEPTH, flight, latLonToXZ, overview, WIDTH } from '../app/ui/public/mountain-scene.ts'
import { LANDMARKS, TERRAIN_BBOX } from '../app/ui/public/mackenzie-terrain.ts'
import { projectStop, tourStops } from '../app/ui/public/run-tour.ts'

const packed = readFileSync(new URL('../public/terrain/mackenzie.bin', import.meta.url))
const grid = decodeHeights(Uint8Array.from(gunzipSync(packed)).buffer)

describe('Mount Mackenzie terrain', () => {
  it('aligns the winter pass with the resort. North is negative Z', () => {
    let { north, west, south, east } = TERRAIN_BBOX
    assert.deepEqual(latLonToXZ(north, west), [-WIDTH / 2, -DEPTH / 2])
    assert.deepEqual(latLonToXZ(south, east), [WIDTH / 2, DEPTH / 2])
    for (let lm of LANDMARKS) {
      let y = grid.height(...latLonToXZ(lm.lat, lm.lon))
      assert.ok(Math.abs(y / 0.00112 + 440 - lm.ele) < 25, lm.name)
    }
  })

  it('joins the four edges of the resort mesh to the surrounding valley', () => {
    for (let i = 0; i <= 512; i++) {
      let t = i / 512 - 0.5
      for (let sign of [-0.5, 0.5]) {
        let x = t * WIDTH, z = sign * DEPTH
        assert.ok(Math.abs(grid.height(x, z) - grid.height(x, z, true)) < 1e-6)
        x = sign * WIDTH
        z = t * DEPTH
        assert.ok(Math.abs(grid.height(x, z) - grid.height(x, z, true)) < 1e-6)
      }
    }
  })

  it('keeps the flight above the terrain and returns to the initial view in both layouts', () => {
    for (let portrait of [true, false]) {
      let home = overview(portrait)
      let tour = flight(home, home)
      for (let frame = 0; frame <= 340; frame++) {
        let { az, el, dist, target } = tour(frame / 340)
        let pos = new Vector3().setFromSphericalCoords(dist, Math.PI / 2 - el, az).add(target)
        assert.ok(pos.y > grid.height(pos.x, pos.z) + 0.28)
      }
      let landing = tour(1)
      assert.ok(landing.target.distanceTo(home.target) < 1e-6)
      assert.ok(Math.abs(landing.az + 2 * Math.PI - home.az) < 1e-6)
      assert.ok(Math.abs(landing.dist - home.dist) < 1e-6)
    }
  })

  it('frames all eight highlights on phones and desktop, including both glade polygons', () => {
    let stops = tourStops(grid)
    assert.equal(stops.length, 8)
    assert.deepEqual(stops.filter(s => s.polygon).map(s => s.name), ['Snorkel Glades', 'Tally-Ho Glades'])
    for (let [w, h] of [[356, 385], [970, 450]] as const) {
      let home = overview(w / h < 1.28)
      let tour = flight(home, home)
      let camera = new PerspectiveCamera(MathUtils.clamp(52 - 8 * w / h, 34, 43), w / h, 0.03, 60)
      assert.equal(projectStop(stops, 0, grid, camera, w, h), null)
      for (let stop of stops) {
        assert.ok(stop.start > (stops[stop.index - 1]?.end ?? 0))
        for (let fraction of [0.15, 0.5, 0.85]) {
          let t = MathUtils.lerp(stop.start, stop.end, fraction)
          let { az, el, dist, target } = tour(t)
          camera.position.setFromSphericalCoords(dist, Math.PI / 2 - el, az).add(target)
          camera.lookAt(target)
          camera.updateMatrixWorld()
          let mark = projectStop(stops, t, grid, camera, w, h)
          assert.equal(mark?.stop.name, stop.name)
          assert.equal(mark?.fill, stop.polygon)
          assert.ok(mark && mark.anchor.y > 50 && mark.anchor.y < h - 50)
          if (fraction === 0.15 && !stop.polygon) {
            let paused = projectStop(stops, t, grid, camera, w, h, true)
            assert.ok(paused && paused.path.length > mark.path.length)
            assert.equal(paused?.opacity, 1)
          }
        }
      }
      assert.equal(projectStop(stops, 1, grid, camera, w, h), null)
    }
  })
})
