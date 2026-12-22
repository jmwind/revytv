import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import * as assert from 'remix/assert'
import { describe, it } from 'remix/test'
import { MathUtils, Matrix4, PerspectiveCamera } from 'three'

import { matchRun } from '../app/ui/zone-status.tsx'
import { mountainLens, overview } from '../app/ui/public/mountain-scene.ts'
import { createRunNames, follow, namedPaths, placeNames, type NameView } from '../app/ui/public/run-names.ts'
import { decodeHeights } from '../app/ui/public/terrain-data.ts'

const packed = readFileSync(new URL('../public/terrain/mackenzie.bin', import.meta.url))
const grid = decodeHeights(Uint8Array.from(gunzipSync(packed)).buffer)
const paths = namedPaths(grid)

function shoot(width: number, height: number, panel: number, orbit = 0, zoom = 1) {
  let { fov, portrait } = mountainLens(width, height, panel)
  let { az, el, dist, target } = overview(portrait, panel)
  let camera = new PerspectiveCamera(fov, width / height, 0.03, 60)
  camera.position.setFromSphericalCoords(dist * zoom, Math.PI / 2 - el, az + orbit).add(target)
  camera.lookAt(target)
  camera.updateMatrixWorld()
  return camera
}

function look(width: number, height: number, panel: number, orbit = 0, zoom = 1): NameView {
  let camera = shoot(width, height, panel, orbit, zoom)
  let { elements } = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
  return { matrix: elements, width, height, size: width < 540 ? 9.5 : 10.5, advance: () => 0.5, obstacles: [] }
}

describe('Run names', () => {
  it('sets names along their runs, upright, evenly spaced and clear of each other', () => {
    for (let [view, least] of [
      [look(1370, 601, 640), 22], [look(1370, 601, 640, 2), 15], [look(356, 410, 446), 5], [look(1370, 601, 640, 0.4, 0.4), 15],
    ] as const) {
      let names = placeNames(paths, view)
      assert.ok(names.length >= least, `${names.length} names`)
      for (let { path, glyphs, size } of names) {
        assert.equal(glyphs.map(g => g.char.trim()).join(''), path.label.replaceAll(' ', ''))
        for (let [i, glyph] of glyphs.entries()) {
          assert.ok(Math.abs(glyph.angle) <= MathUtils.degToRad(125), `${path.name} is upside down`)
          let next = glyphs[i + 1]
          if (!path.area && next) {
            let gap = Math.hypot(next.x - glyph.x, next.y - glyph.y) / (size * 0.54)
            assert.ok(gap > 0.85 && gap < 1.05, `${path.name} spacing ${gap}`)
          }
        }
      }
      for (let [i, a] of names.entries()) for (let b of names.slice(i + 1)) {
        for (let p of a.glyphs) for (let q of b.glyphs) assert.ok(Math.hypot(p.x - q.x, p.y - q.y) > a.size, `${a.path.name} meets ${b.path.name}`)
      }
    }
    assert.ok(placeNames(paths, look(1370, 601, 640)).some(n => n.path.name === 'Snow Rodeo'))
  })

  it('keeps names out from under the controls and holds their place as the map turns', () => {
    let view = look(1370, 601, 640)
    let box = { left: 300, top: 100, right: 700, bottom: 400 }
    for (let { glyphs } of placeNames(paths, { ...view, obstacles: [box] })) {
      assert.ok(glyphs.every(({ x, y }) => x < box.left || x > box.right || y < box.top || y > box.bottom))
    }
    let names = placeNames(paths, view)
    let turned = look(1370, 601, 640, 0.03)
    let still = placeNames(paths, turned, names).filter(n => names.some(o => o.path === n.path && o.at === n.at))
    assert.ok(still.length > names.length * 0.8, `${still.length} of ${names.length}`)
    assert.ok(names.filter(n => follow(n, turned)).length > names.length * 0.8)
  })

  it('glides with the mountain instead of shifting in steps', () => {
    let turn = (i: number) => look(1370, 601, 640, i * 0.002, 1 - i * 0.002)
    for (let name of placeNames(paths, turn(0))) {
      let trail = Array.from({ length: 40 }, (_, i) => follow(name, turn(i)))
      for (let i = 2; i < trail.length; i++) {
        let [a, b, c] = [trail[i - 2], trail[i - 1], trail[i]]
        if (!a || !b || !c || a.straight !== c.straight) continue
        assert.equal(c.at, name.at)
        for (let key of ['x', 'y'] as const) {
          let jerk = Math.abs(c.anchor[key] - 2 * b.anchor[key] + a.anchor[key])
          assert.ok(jerk < 0.1, `${name.path.name} jerks ${jerk}`)
        }
      }
    }
  })

  it('brings no name in while the map moves, then resets once it stops', () => {
    let count = 0
    let context = new Proxy({} as Record<string, unknown>, {
      get: (_, key) => key === 'measureText' ? () => ({ width: 50 })
        : () => {},
      set: (_, key) => { if (key === 'globalAlpha') count++; return true },
    })
    let canvas = () => ({ width: 0, height: 0, getContext: () => context }) as unknown as HTMLCanvasElement
    let before = { window: globalThis.window, document: globalThis.document }
    Object.assign(globalThis, { window: { devicePixelRatio: 1 }, document: { createElement: canvas } })
    try {
      for (let still of [false, true]) {
        let names = createRunNames(canvas(), grid)
        names.measure()
        let now = 1000
        let frame = (moved: boolean, orbit: number) => names.update(now += 16, moved, {
          camera: shoot(1370, 601, 640, orbit), width: 1370, height: 601, size: 10.5, visible: true, selected: '', still, obstacles: () => [],
        })
        frame(true, 0)
        while (frame(false, 0)) assert.ok(now < 5000, 'names settle')
        count = 0
        frame(false, 0)
        let last = count
        assert.ok(last > 20, `${last} names`)
        // Swing there and back twice, as a person looking around would.
        for (let i = 0; i < 160; i++) {
          count = 0
          frame(true, Math.sin(i / 160 * Math.PI * 4) * 0.8)
          assert.ok(count <= last, `frame ${i} added a name`)
          last = count
        }
        while (frame(false, 0)) assert.ok(now < 9000, 'names settle')
        count = 0
        frame(false, 0)
        assert.ok(count > last, 'names reset')
      }
    } finally {
      Object.assign(globalThis, before)
    }
  })

  it('matches accented names to the resort report', () => {
    let row = { name: 'Jalapeno', area: '', open: true, groomed: false, marginal: false }
    let run = { n: 'Jalapeño', area: '', d: 'black' as const, g: 1 as const, p: [] }
    assert.equal(matchRun(run, [row], []).status, 'Open')
  })
})
