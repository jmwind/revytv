import * as T from './terrain-three.ts'
import type { Grid, Rider } from './ski-course.ts'
import { treeMesh } from './ski-forest.ts'
import { snowHeight, type Drop } from './ski-free.ts'
import { challenge } from './ski-challenge.ts'
import { grizzly } from './ski-bear.ts'
import { RESORT_LIFTS } from './mackenzie-terrain.ts'
import { latLonToXZ } from './terrain-data.ts'
import { overhead } from './ski-compass.ts'
import { snowSurface } from './ski-snow.ts'

export function freeMountain(
  grid: Grid,
  photo: CanvasImageSource,
  drop: Drop,
  lite: boolean,
  powder = false,
) {
  let height = snowHeight(grid)
  let map = overhead(photo)
  let step = 9
  let trunks = new Map<number, Drop>()
  let key = (x: number, z: number) => x * 16384 + z
  function treeAt(x: number, z: number) {
    let a = Math.round(x / step) * step,
      b = Math.round(z / step) * step
    for (let i = -step; i <= step; i += step)
      for (let j = -step; j <= step; j += step) {
        let trunk = trunks.get(key(a + i, b + j))
        if (trunk && (x - trunk.x) ** 2 + (z - trunk.z) ** 2 < 1.35 ** 2) return trunk
      }
  }
  let run = challenge(height, drop, treeAt, powder)
  function restart() {
    if (run.result.ending === 'base') {
      let stoke = RESORT_LIFTS.find((l) => l.name === 'The Stoke')!
      let [x, z] = latLonToXZ(...stoke.points.at(-1)!)
      drop = { x: x * 1000, z: z * 1000 }
    }
    map.reset()
    run = challenge(height, drop, treeAt, powder)
    return run
  }
  function mount(atlas: T.CanvasTexture, shadow: T.Texture, lightView: T.Matrix4) {
    // A moving patch, finely sampled underfoot and progressively coarser
    // toward the horizon. Keep the same buffers for the entire descent.
    let axis = [0]
    for (let d = 0; d < 720; ) {
      d += d < 16 ? 1 : d < 48 ? 2 : d < 144 ? 6 : lite ? 32 : 18
      axis.push(d)
      axis.unshift(-d)
    }
    let side = axis.length
    let geometry = new T.PlaneGeometry(1, 1, side - 1, side - 1)
    let pos = geometry.getAttribute('position'),
      uv = geometry.getAttribute('uv')
    let mask = document.createElement('canvas')
    mask.width = mask.height = lite ? 384 : 768
    let ctx = mask.getContext('2d')!
    let shade = new T.CanvasTexture(mask)
    shade.flipY = false
    let { field, noise, patch, track, cuts } = snowSurface(geometry, shade, shadow, lightView)
    field.frustumCulled = false
    let radius = lite ? 23 : 33,
      span = radius * 2 * step
    let trees = treeMesh(atlas, (radius * 2 + 1) ** 2)
    trees.instanceMatrix.setUsage(T.DynamicDrawUsage)
    let tree = new T.Matrix4()
    let bear = grizzly()
    function woods(cx: number, cz: number) {
      trunks.clear()
      let n = 0
      patch.set(cx, cz, span)
      ctx.setTransform(mask.width / span, 0, 0, mask.height / span, mask.width / 2, mask.height / 2)
      ctx.clearRect(-span / 2, -span / 2, span, span)
      ctx.globalAlpha = 0.59
      for (let i = -radius; i <= radius; i++)
        for (let j = -radius; j <= radius; j++) {
          // Hash the fixed cell, so doubling back reveals the same glade.
          let a = cx + i * step,
            b = cz + j * step
          let seed = Math.imul(a, 73856093) ^ Math.imul(b, 19349663)
          function rnd() {
            seed = (Math.imul(seed, 1664525) + 1013904223) | 0
            return (seed >>> 0) / 4294967296
          }
          let x = a + (rnd() - 0.5) * step * 0.88,
            z = b + (rnd() - 0.5) * step * 0.88
          if (rnd() > map.cover(x, z) || (x - drop.x) ** 2 + (z - drop.z) ** 2 < 25) continue
          let y = height(x, z)
          let h = (6 + 16 * rnd()) * (1 - T.MathUtils.smoothstep(y, 1350, 1700))
          if (h < 1.8) continue
          trunks.set(key(a, b), { x, z })
          let w = h * (0.31 + rnd() * 0.11),
            species = Math.floor(rnd() * 4)
          tree.makeScale(w, h, species)
          tree.elements[1] = 0.72 + rnd() * 0.36
          tree.setPosition(x, y - h * 0.05, z)
          trees.setMatrixAt(n++, tree)
          ctx.save()
          ctx.translate(x - cx, z - cz)
          ctx.transform(0.42, 0.91, 1, -0.46, 0, 0)
          ctx.drawImage(atlas.image, 256 * species, 0, 256, 640, -w * 0.5, -h * 1.32, w, h * 1.32)
          ctx.restore()
        }
      trees.count = n
      trees.instanceMatrix.needsUpdate = true
      shade.needsUpdate = true
    }
    let lastX = Infinity,
      lastZ = Infinity
    let trailX = new Float32Array(17),
      trailZ = new Float32Array(17)
    let prev = -1
    function update(p: Rider) {
      trees.material.uniforms.skier!.value.set(p.x, p.z)
      bear.update(run.bear, height)
      if (Math.abs(p.x - lastX) > 11 || Math.abs(p.z - lastZ) > 11) {
        lastX = Math.round(p.x / 8) * 8
        lastZ = Math.round(p.z / 8) * 8
        let k = 0
        for (let v of axis)
          for (let u of axis) {
            let x = u + lastX,
              z = v + lastZ
            pos.setXYZ(k, x, height(x, z), z)
            uv.setXY(k++, x, z)
          }
        pos.needsUpdate = uv.needsUpdate = true
        geometry.computeVertexNormals()
      }
      if (!patch.z || Math.abs(p.x - patch.x) > 36 || Math.abs(p.z - patch.y) > 36)
        woods(Math.round(p.x / step) * step, Math.round(p.z / step) * step)
      // Express the last few metres of world-space tracks in the current
      // heading's frame. Reproject samples as the skier turns.
      let delta = Math.floor(p.s * 2) - prev
      if (delta > 0) {
        trailX.copyWithin(delta, 0)
        trailZ.copyWithin(delta, 0)
        trailX.fill(p.air ? NaN : p.x, 0, delta)
        trailZ.fill(p.z, 0, delta)
        prev += delta
      }
      track.set(p.x, p.z, p.heading)
      cuts.fill(100)
      let ax = Math.cos(p.heading),
        az = Math.sin(p.heading)
      for (let i = 0; i <= Math.min(16, prev); i++) {
        let x = trailX[i]! - p.x,
          z = trailZ[i]! - p.z
        let k = Math.round(2 * (z * ax - x * az))
        if (k >= 0 && k <= 16) cuts[k] = x * ax + z * az
      }
    }
    return { field, trees, shade, noise, update, wildlife: bear.root }
  }
  return {
    height,
    get run() {
      return run
    },
    restart,
    mount,
    get drawMap() {
      return map.draw
    },
  }
}
export type FreeMountain = ReturnType<typeof freeMountain>
