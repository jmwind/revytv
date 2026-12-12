import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import * as assert from 'remix/assert'
import { describe, it } from 'remix/test'
import { MathUtils, PerspectiveCamera, Vector3 } from 'three'

import {
  decodeHeights, DEPTH, flight, latLonToXZ, mountainLens, overview, panView, wheelZoom, WIDTH, zoomView,
} from '../app/ui/public/mountain-scene.ts'
import { LANDMARKS, RESORT_LIFTS, TERRAIN_BBOX } from '../app/ui/public/mackenzie-terrain.ts'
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

  it('keeps the bearing and pixel scale when an overlay adds a legend row', () => {
    let plain = mountainLens(556, 424, 460)
    let status = mountainLens(556, 385, 460)
    assert.equal(plain.portrait, status.portrait)
    let scale = (h: number, fov: number) => h / Math.tan(MathUtils.degToRad(fov / 2))
    assert.ok(Math.abs(scale(424, plain.fov) - scale(385, status.fov)) < 1e-6)
  })

  it('brings the village, summit and lift terminals back in frame after a close pan', () => {
    let points = [
      ...LANDMARKS.map(lm => latLonToXZ(lm.lat, lm.lon)),
      ...RESORT_LIFTS.flatMap(lift => lift.points.map(p => latLonToXZ(...p))),
    ]
    for (let [w, h, panel] of [[918, 429, 490], [356, 385, 460], [390, 770, 844], [810, 300, 360]] as const) {
      let { fov, portrait } = mountainLens(w, h, panel)
      let home = overview(portrait)
      let view = overview(portrait)
      zoomView(view, home, 0.3)
      panView(view, 160, -100, h, fov)
      assert.ok(view.target.distanceTo(home.target) > 0.5)
      for (let i = 0; i < 16; i++) zoomView(view, home, 1.22)
      assert.ok(view.target.distanceTo(home.target) < 1e-6)
      panView(view, 0, -60, h, fov)
      assert.ok(view.target.y < home.target.y)
      zoomView(view, home, 1.22)
      assert.ok(view.target.distanceTo(home.target) < 1e-6)
      let camera = new PerspectiveCamera(fov, w / h, 0.03, 60)
      for (let az of [home.az, 0, Math.PI / 2, Math.PI]) {
        for (let el of [home.el, 0.8, 1.45]) {
          camera.position.setFromSphericalCoords(view.dist, Math.PI / 2 - el, az).add(view.target)
          camera.lookAt(view.target)
          camera.updateMatrixWorld()
          for (let [x, z] of points) {
            let p = new Vector3(x, grid.height(x, z), z).project(camera)
            assert.ok(Math.abs(p.x) < 0.85 && Math.abs(p.y) < 0.85, `${w}×${h} at ${az}, ${el}`)
          }
        }
      }
    }
  })

  it('pans by the drag distance at the focal plane without changing the orbit', () => {
    for (let az of [-2.17, 0, 1.5]) {
      let view = { ...overview(false), az }
      let point = view.target.clone()
      panView(view, 45, -33, 440, 36)
      let camera = new PerspectiveCamera(36, 2)
      camera.position.setFromSphericalCoords(view.dist, Math.PI / 2 - view.el, view.az).add(view.target)
      camera.lookAt(view.target)
      camera.updateMatrixWorld()
      point.project(camera)
      assert.ok(Math.abs(point.x * 440 - 45) < 1e-6)
      assert.ok(Math.abs(point.y * 220 - 33) < 1e-6)
    }
  })

  it('ignores horizontal wheel motion and scales zoom with scroll distance', () => {
    assert.equal(wheelZoom(0, 0, 420, false), 1)
    assert.equal(wheelZoom(2, 1, 420, false), wheelZoom(32, 0, 420, false))
    assert.ok(Math.abs(wheelZoom(5, 0, 420, false) ** 10 - wheelZoom(50, 0, 420, false)) < 1e-6)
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
    for (let [w, h, panel] of [[356, 385, 460], [970, 450, 490]] as const) {
      let { fov, portrait } = mountainLens(w, h, panel)
      let home = overview(portrait)
      let tour = flight(home, home)
      let camera = new PerspectiveCamera(fov, w / h, 0.03, 60)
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
