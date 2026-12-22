import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import * as assert from 'remix/assert'
import { describe, it } from 'remix/test'
import { MathUtils, Matrix4, PerspectiveCamera } from 'three'

import { matchRun } from '../app/ui/zone-status.tsx'
import { mountainLens, overview } from '../app/ui/public/mountain-scene.ts'
import { follow, namedPaths, placeNames, type NameView } from '../app/ui/public/run-names.ts'
import { decodeHeights } from '../app/ui/public/terrain-data.ts'

const packed = readFileSync(new URL('../public/terrain/mackenzie.bin', import.meta.url))
const grid = decodeHeights(Uint8Array.from(gunzipSync(packed)).buffer)
const paths = namedPaths(grid)

function look(width: number, height: number, panel: number, orbit = 0, zoom = 1): NameView {
  let { fov, portrait } = mountainLens(width, height, panel)
  let { az, el, dist, target } = overview(portrait, panel)
  let camera = new PerspectiveCamera(fov, width / height, 0.03, 60)
  camera.position.setFromSphericalCoords(dist * zoom, Math.PI / 2 - el, az + orbit).add(target)
  camera.lookAt(target)
  camera.updateMatrixWorld()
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

  it('matches accented names to the resort report', () => {
    let row = { name: 'Jalapeno', area: '', open: true, groomed: false, marginal: false }
    let run = { n: 'Jalapeño', area: '', d: 'black' as const, g: 1 as const, p: [] }
    assert.equal(matchRun(run, [row], []).status, 'Open')
  })
})
