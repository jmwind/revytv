import { readFileSync, statSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import * as assert from 'remix/assert'
import { jsx } from 'remix/component/jsx-runtime'
import { renderToString } from 'remix/component/server'
import { describe, it } from 'remix/test'
import { Color, InstancedMesh, MathUtils, Matrix4, PerspectiveCamera, Vector3 } from 'three'

import {
  flight, mountainLens, overview, panView, terrainGeometry, wheelZoom, zoomView,
} from '../app/ui/public/mountain-scene.ts'
import { decodeHeights, DEPTH, latLonToXZ, TERRAIN_BBOX, useLiteTerrain, WIDTH } from '../app/ui/public/terrain-data.ts'
import { LANDMARKS, RESORT_LIFTS, SKI_RUNS } from '../app/ui/public/mackenzie-terrain.ts'
import { createLifts, liftCircuit } from '../app/ui/public/mountain-lifts.ts'
import { createSkiers, skiTracks } from '../app/ui/public/mountain-skiers.ts'
import { LAP, mountainTour, projectStop, surveyProgress, tourStops } from '../app/ui/public/run-tour.ts'
import { nearestRun, RUN_LABELS, runView } from '../app/ui/public/terrain-trails.ts'
import { ZoneMap3D, type ZoneMap3DProps } from '../app/ui/public/zone-map-3d.tsx'

const packed = readFileSync(new URL('../public/terrain/mackenzie.bin', import.meta.url))
const grid = decodeHeights(Uint8Array.from(gunzipSync(packed)).buffer)

const mobilePacked = readFileSync(new URL('../public/terrain/mackenzie-lite.bin', import.meta.url))
const mobile = decodeHeights(Uint8Array.from(gunzipSync(mobilePacked)).buffer, true)

describe('Mount Mackenzie terrain', () => {
  it('defaults to run status alone when available without rendering the run picker offscreen', async () => {
    let props: ZoneMap3DProps = {
      summary: '1 of 1 open', reportUrl: '/report',
      zones: [{ name: 'Subpeak', label: 'Open', state: 'open' }],
      grooming: { runs: [{ status: 'Open', groomed: true }], source: '/runs', groomedCount: 1, totalCount: 1 },
    }
    async function checked(overrides: Partial<ZoneMap3DProps>) {
      let html = await renderToString(jsx(ZoneMap3D, { ...props, ...overrides }))
      assert.ok(!html.includes('<option'))
      return Array.from(html.matchAll(/<input [^>]*checked[^>]*>([^<]+)/g), m => m[1])
    }
    assert.deepEqual(await checked({}), ['Run status'])
    assert.deepEqual(await checked({ grooming: null }), ['None'])
    assert.deepEqual(await checked({ zones: [] }), ['Run status'])
    assert.deepEqual(await checked({ grooming: null, zones: [] }), ['None'])
  })

  it('builds the original terrain triangles without UVs and supports on-demand slope normals', () => {
    let mesh = terrainGeometry(grid.resort, grid.resortCells, false)
    let last = grid.resort.length - 1
    let positions = mesh.getAttribute('position')
    assert.equal(positions.getY(last), grid.resort[last])
    assert.ok(Math.abs(positions.getX(last) - WIDTH / 2) < 1e-6)
    assert.ok(Math.abs(positions.getZ(last) - DEPTH / 2) < 1e-6)
    assert.equal(mesh.index!.array[mesh.index!.count - 2], last)
    assert.deepEqual(Array.from(mesh.index!.array.slice(0, 6)), [0, 513, 1, 513, 514, 1])
    assert.ok(!mesh.hasAttribute('uv') && !mesh.hasAttribute('normal'))
    mesh.computeVertexNormals()
    assert.ok(mesh.getAttribute('normal').getY(500) > 0)
    mesh.dispose()
  })

  it('selects the smaller mesh on phones without network hints and on slow connections', () => {
    assert.equal(useLiteTerrain(true), true)
    assert.equal(useLiteTerrain(true, { effectiveType: '4g' }), true)
    assert.equal(useLiteTerrain(false, { downlink: 0.5, effectiveType: '4g' }), true)
    assert.equal(useLiteTerrain(false, { saveData: true }), true)
    assert.equal(useLiteTerrain(false, { effectiveType: '3g' }), true)
    assert.equal(useLiteTerrain(false, { downlink: 8 }), false)
  })

  it('keeps mobile terrain under 150 KiB and 46,000 drawn triangles', () => {
    let bytes = mobilePacked.length
    for (let tile of ['mackenzie-lite', 'selkirks-lite', 'preview-lite']) {
      bytes += statSync(new URL(`../public/terrain/${tile}.webp`, import.meta.url)).size
    }
    assert.ok(bytes < 150 * 1024)
    let local = terrainGeometry(mobile.resort, mobile.resortCells, false)
    let region = terrainGeometry(mobile.region, mobile.regionCells, true)
    assert.equal((local.index!.count + region.drawRange.count) / 3, 45056)
    local.dispose()
    region.dispose()
    assert.throws(() => decodeHeights(new ArrayBuffer(12), true), /grid size/)
  })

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
    for (let terrain of [grid, mobile]) {
      for (let i = 0; i <= terrain.resortCells; i++) {
        let t = i / terrain.resortCells - 0.5
        for (let sign of [-0.5, 0.5]) {
          let x = t * WIDTH, z = sign * DEPTH
          assert.ok(Math.abs(terrain.height(x, z) - terrain.height(x, z, true)) < 1e-6)
          x = sign * WIDTH
          z = t * DEPTH
          assert.ok(Math.abs(terrain.height(x, z) - terrain.height(x, z, true)) < 1e-6)
        }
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

  it('routes both lanes through the mapped lift stations and keeps carriers clear of the snow', () => {
    for (let terrain of [grid, mobile]) {
      for (let lift of RESORT_LIFTS) {
        let { rope, towers, cabin, offset } = liftCircuit(lift, terrain)
        assert.equal(offset, (cabin ? 0.048 : 0.043) * 0.75)
        let stations = towers.filter(t => t.station)
        assert.deepEqual(stations.map(t => [t.point.x, t.point.z]), lift.points.map(pair => latLonToXZ(...pair)))
        assert.ok(rope.getPointAt(0).distanceTo(rope.getPointAt(1)) < 1e-6)
        for (let i = 0; i < 1000; i++) {
          let { x, y, z } = rope.getPointAt(i / 1000)
          let bottom = y - (cabin ? 0.081 : 0.071) * 0.75
          for (let k = 0; k < 8; k++) {
            let angle = k * Math.PI / 4
            let snow = terrain.height(x + 0.03 * Math.sin(angle), z + 0.03 * Math.cos(angle))
            assert.ok(bottom > snow, lift.name)
          }
        }
      }
    }
  })

  it('moves every gondola and chair along its cable with a vertical hanger', () => {
    let lifts = createLifts(grid)
    let fleets = lifts.group.children.filter(obj => obj instanceof InstancedMesh)
    let colors = fleets.map(mesh => {
      let attr = mesh.geometry.getAttribute('color')
      let tints = new Set<number>()
      for (let i = 0; i < attr.count; i++) tints.add(new Color().fromBufferAttribute(attr, i).getHex())
      return tints
    })
    assert.deepEqual(fleets.map(mesh => mesh.count), [19, 1, 27])
    for (let [index, fleet] of fleets.entries()) {
      fleet.geometry.computeBoundingBox()
      let drop = -fleet.geometry.boundingBox!.min.y
      assert.ok(Math.abs(drop - (index === 2 ? 0.0695 : 0.081) * 0.75) < 1e-6)
    }
    assert.ok(colors[0]!.has(0x4298b5))
    assert.ok(colors[1]!.has(0xffcf24))
    for (let tint of colors[2]!) {
      let { r, g, b } = new Color(tint)
      assert.ok(r === g && g === b)
    }
    let before = fleets.map(mesh => mesh.instanceMatrix.array.slice())
    lifts.update(0.5)
    for (let [index, fleet] of fleets.entries()) {
      for (let i = 0; i < fleet.count; i++) {
        let matrix = new Matrix4()
        fleet.getMatrixAt(i, matrix)
        let start = new Vector3().fromArray(before[index]!, i * 16 + 12)
        let distance = start.distanceTo(new Vector3().setFromMatrixPosition(matrix))
        assert.ok(distance > 0.025 && distance < 0.041)
        assert.equal(matrix.elements[5], 1)
      }
    }
    lifts.dispose()
  })

  it('distributes 120 moving skiers on both meshes, with short jumps and repeatable poses', () => {
    for (let terrain of [grid, mobile]) {
      let { mesh, update, dispose } = createSkiers(terrain, undefined, terrain === mobile)
      assert.equal(mesh.count, 120)
      if (terrain === mobile) assert.ok(mesh.geometry.index!.count * mesh.count / 3 < 8000)
      let initial = mesh.instanceMatrix.array.slice()
      let pose = new Matrix4(), pos = new Vector3()
      let airborne = 0
      let cells = new Set<string>()
      update(0.4)
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, pose)
        pos.setFromMatrixPosition(pose)
        assert.ok(pos.distanceTo(new Vector3().fromArray(initial, i * 16 + 12)) > 0.005)
        cells.add([Math.floor(pos.x * 4), Math.floor(pos.z * 4)].join(','))
        let clearance = pos.y - terrain.surfaceHeight(pos.x, pos.z)
        assert.ok(clearance > 0 && clearance < 0.018)
        if (clearance > 0.005) airborne++
      }
      assert.ok(airborne > 0 && airborne < 15)
      assert.ok(cells.size > 50)
      update(0)
      assert.deepEqual(mesh.instanceMatrix.array, initial)
      dispose()
    }
  })

  it('skis downhill on mapped lines and skips closed sections and polygon outlines', () => {
    let report = SKI_RUNS.map((_, i) => ({ status: i % 2 ? 'Closed' as const : 'Open' as const, groomed: false }))
    let tracks = skiTracks(grid, report)
    assert.ok(tracks.length > 20)
    for (let { index, path } of tracks) {
      assert.equal(report[index]!.status, 'Open')
      let top = path[0]!, bottom = path.at(-1)!
      assert.ok(grid.height(top.x, top.z) > grid.height(bottom.x, bottom.z))
    }
    let closed = createSkiers(grid, report.map(() => ({ status: 'Closed', groomed: false })))
    assert.equal(closed.mesh.count, 0)
    closed.dispose()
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

  it('frames every branch of each run between the map controls, including fullscreen', () => {
    let labels = new Set(RUN_LABELS.filter(Boolean))
    assert.equal(labels.size, 77)
    for (let [w, h, panel, toolbar, terrain] of [
      [1370, 575, 640, 45, grid], [286, 410, 446, 79, mobile],
      [390, 760, 844, 110, mobile], [800, 295, 375, 55, grid],
    ] as const) {
      let { fov, portrait } = mountainLens(w, h, panel)
      let home = overview(portrait)
      let camera = new PerspectiveCamera(fov, w / h, 0.03, 60)
      let bearing = home.az - 2 * Math.PI
      for (let label of labels) {
        let view = runView(label, terrain, bearing, w, h, fov, toolbar)
        assert.ok(view, label)
        let { az, el, dist, target } = view
        assert.ok(Math.abs(az - bearing) <= Math.PI && dist < home.dist, label)
        camera.position.setFromSphericalCoords(dist, Math.PI / 2 - el, az).add(target)
        camera.lookAt(target)
        camera.updateMatrixWorld()
        for (let [i, run] of SKI_RUNS.entries()) {
          if (RUN_LABELS[i] !== label) continue
          for (let pair of run.p) {
            let [x, z] = latLonToXZ(...pair)
            let point = new Vector3(x, terrain.surfaceHeight(x, z), z)
            assert.ok(!terrain.hidden(camera.position, point), label)
            point.project(camera)
            let y = h * (1 - point.y) / 2
            assert.ok(Math.abs(point.x) < 0.9 && y > toolbar && y < h - 45, label)
          }
        }
      }
    }
  })

  it('zooms only to the tapped section when a name repeats on the mountain', () => {
    let label = nearestRun(...latLonToXZ(50.9542, -118.1555))
    assert.equal(label, 'Snow Rodeo · Lower')
    let focus = (name: string) => runView(name, grid, -2, 1024, 500, 36, 50)
    assert.equal(focus(''), null)
    assert.equal(focus('Missing run'), null)
    assert.ok(focus(label)!.target.distanceTo(focus('Snow Rodeo · Stoke Chair')!.target) > 2)
  })

  it('tracks the moving uphill cabin through each lap and hands off zoom without snapping out', () => {
    for (let ground of [grid, mobile]) {
      let home = overview(ground === mobile)
      let lifts = createLifts(ground, ground === mobile)
      let skiers = createSkiers(ground)
      let tour = mountainTour(home, lifts, skiers)
      let cabins = lifts.group.children.filter(obj => obj instanceof InstancedMesh).slice(0, 2)
      let last: Vector3 | undefined
      for (let frame = 0; frame <= (LAP * 2 + 4) * 30; frame++) {
        let time = frame / 30
        let view = tour(time, time)
        let { az, el, dist, target } = view
        let eye = new Vector3().setFromSphericalCoords(dist, Math.PI / 2 - el, az).add(target)
        if (last) assert.ok(eye.distanceTo(last) < 0.12, 'camera cut at ' + time)
        last = eye
        if (time % LAP < 4 && frame % 15 === 0) {
          lifts.update(time)
          let grip = target.clone()
          grip.y += 0.046 * 0.75
          assert.ok(cabins.some(fleet => {
            for (let i = 0; i < fleet.count; i++) {
              let point = new Vector3().fromArray(fleet.instanceMatrix.array, i * 16 + 12)
              if (point.distanceTo(grip) < 1e-5) return true
            }
            return false
          }))
          assert.ok(dist < 0.25 && !ground.hidden(eye, target))
          zoomView(view, home, 1.1)
          assert.ok(Math.abs(view.dist - dist * 1.1) < 1e-6)
        }
      }
      skiers.dispose()
      lifts.dispose()
    }
  })

  it('follows a skier through the close pass and still tours when all runs are closed', () => {
    let skiers = createSkiers(grid)
    let follow = skiers.followSkier(10, 14)
    assert.ok(follow)
    for (let time of [15, 16, 17, 18]) {
      skiers.update(time)
      let target = follow(time)
      let positions = skiers.mesh.instanceMatrix.array
      let nearest = Math.min(...Array.from({ length: skiers.mesh.count }, (_, i) =>
        new Vector3().fromArray(positions, i * 16 + 12).distanceTo(target)))
      assert.ok(nearest < 0.04)
    }
    skiers.dispose()
    let closed = createSkiers(grid, SKI_RUNS.map(() => ({ status: 'Closed', groomed: false })))
    let lifts = createLifts(grid)
    let tour = mountainTour(overview(false), lifts, closed)
    assert.equal(closed.followSkier(10, 14), null)
    assert.ok(tour(16, 16).dist > 1)
    assert.equal(surveyProgress(26), surveyProgress(26 + LAP))
    assert.ok(surveyProgress(26) > 0 && surveyProgress(26) < 1)
    closed.dispose()
    lifts.dispose()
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
    for (let [w, h, panel, terrain] of [[356, 346, 460, mobile], [970, 450, 490, grid]] as const) {
      let stops = tourStops(terrain)
      assert.equal(stops.length, 8)
      assert.deepEqual(stops.filter(s => s.polygon).map(s => s.name), ['Snorkel Glades', 'Tally-Ho Glades'])
      let { fov, portrait } = mountainLens(w, h, panel)
      let home = overview(portrait)
      let tour = flight(home, home)
      let camera = new PerspectiveCamera(fov, w / h, 0.03, 60)
      assert.equal(projectStop(stops, 0, terrain, camera, w, h), null)
      for (let stop of stops) {
        assert.ok(stop.start > (stops[stop.index - 1]?.end ?? 0))
        for (let fraction of [0.15, 0.5, 0.85]) {
          let t = MathUtils.lerp(stop.start, stop.end, fraction)
          let { az, el, dist, target } = tour(t)
          camera.position.setFromSphericalCoords(dist, Math.PI / 2 - el, az).add(target)
          camera.lookAt(target)
          camera.updateMatrixWorld()
          let mark = projectStop(stops, t, terrain, camera, w, h)
          assert.equal(mark?.stop.name, stop.name)
          assert.equal(mark?.fill, stop.polygon)
          assert.ok(mark && mark.anchor.y > 50 && mark.anchor.y < h - 50)
          if (fraction === 0.15 && !stop.polygon) {
            let paused = projectStop(stops, t, terrain, camera, w, h, true)
            assert.ok(paused && paused.path.length > mark.path.length)
            assert.equal(paused?.opacity, 1)
          }
        }
      }
      assert.equal(projectStop(stops, 1, terrain, camera, w, h), null)
    }
  })
})
