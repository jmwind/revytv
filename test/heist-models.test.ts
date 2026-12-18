import { describe, it } from 'remix/test'
import * as assert from 'remix/assert'
import { Mesh, Texture, Vector3 } from '../app/ui/public/terrain-three.ts'
import { firstCabin } from '../app/ui/public/heist-cabin.ts'
import { guest } from '../app/ui/public/heist-crowd.ts'
import { dress } from '../app/ui/public/heist-light.ts'
import { createRider } from '../app/ui/public/ski-rider.ts'
import { riderState } from '../app/ui/public/ski-course.ts'

describe('Pow Heist models', () => {
  it('keeps the near side of the curved glass facing the player and the cabin inside the platform', () => {
    let peaks = new Texture()
    let cabin = firstCabin(peaks)
    let front = 0
    cabin.traverse((mesh) => {
      if (!(mesh instanceof Mesh)) return
      let g = mesh.geometry
      g.computeBoundingBox()
      assert.ok(g.boundingBox!.max.x < 1.85 && g.boundingBox!.min.x > -1.85)
      if (mesh.material.uniforms?.peaks) {
        let point = new Vector3()
        for (let i = 0; i < g.attributes.position!.count; i++) {
          point.fromBufferAttribute(g.attributes.position!, i)
          if (point.z > 1.3 && Math.abs(point.x) < 0.7) {
            front++
            assert.ok(g.attributes.normal!.getZ(i) > 0.75)
          }
        }
      }
      mesh.geometry.dispose()
      mesh.material.dispose()
    })
    assert.ok(front > 0)
    peaks.dispose()
  })

  it('produces indexed, tintable outfits with grounded boots or skis in every variant', () => {
    for (let i = 0; i < 5; i++) {
      let geometry = guest(i)
      geometry.computeBoundingBox()
      let bounds = geometry.boundingBox!
      assert.ok(bounds.min.y >= 0 && bounds.min.y < 0.04)
      assert.ok(bounds.max.y > 1.55 && bounds.max.y < 1.95)
      let size = bounds.getSize(new Vector3())
      if (i === 4) assert.ok(size.z > 1.6)
      else assert.ok(size.z < 1)
      assert.ok(geometry.index)
      assert.equal(geometry.getAttribute('position').count, geometry.getAttribute('color').count)
      assert.ok(geometry.getAttribute('normal').array.every(Number.isFinite))
      geometry.dispose()
    }
  })

  it('keeps the geared-up rider rig finite through a stride, shove, tuck and landing', () => {
    let rider = createRider()
    dress(rider)
    for (let f = 0; f < 32; f++) {
      let t = (f * Math.PI) / 16
      rider.pose(
        {
          ...riderState(),
          s: f,
          edge: Math.sin(t),
          air: Math.max(0, Math.sin(t)),
          tuck: f / 32,
          impact: f === 16 ? 1 : 0,
        },
        0.14 * Math.cos(t),
        Math.max(0, Math.sin(t)),
      )
      rider.root.updateMatrixWorld()
      rider.root.traverse((obj) => assert.ok(obj.matrixWorld.elements.every(Number.isFinite)))
    }
  })
})
