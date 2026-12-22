import type { Vector3 } from './terrain-three.ts'

export const TERRAIN_BBOX = {
  south: 50.936,
  west: -118.176,
  north: 51.006,
  east: -118.062,
} as const

// Kilometres, with north along -Z. See scripts/terrain for the georeferencing.
export const WIDTH = 7.998
export const DEPTH = 7.787
export const RELIEF = 1.12
export const EXTENT = 5
// Towards the sun: east, up, south. The bake in scripts/terrain uses the same.
export const SUN = [-0.701, 0.4406, 0.5608] as const

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t
}

export function latLonToXZ(lat: number, lon: number): [number, number] {
  let u = (lon - TERRAIN_BBOX.west) / (TERRAIN_BBOX.east - TERRAIN_BBOX.west)
  let v = (TERRAIN_BBOX.north - lat) / (TERRAIN_BBOX.north - TERRAIN_BBOX.south)
  return [(u - 0.5) * WIDTH, (v - 0.5) * DEPTH]
}

export function decodeHeights(bytes: ArrayBuffer, lite = false) {
  let regionCells = lite ? 80 : 320
  let resortCells = lite ? 128 : 512
  if (bytes.byteLength !== 2 * ((regionCells + 1) ** 2 + (resortCells + 1) ** 2)) {
    throw new Error('Unexpected mountain grid size')
  }
  let data = new DataView(bytes)
  let index = 0
  function decode(cells: number) {
    let heights = new Float32Array((cells + 1) ** 2)
    let metres = 0
    for (let i = 0; i < heights.length; i++) {
      if (i % (cells + 1) === 0) metres = 0
      metres += data.getInt16(index, true)
      index += 2
      heights[i] = (metres - 440) * RELIEF / 1000
    }
    return heights
  }
  let region = decode(regionCells)
  let resort = decode(resortCells)
  function height(x: number, z: number, outer = false, onMesh = false) {
    let local = !outer && Math.abs(x) <= WIDTH/2 && Math.abs(z) <= DEPTH/2
    let grid = local ? resort : region
    let size = local ? resortCells : regionCells
    let scale = local ? 1 : EXTENT
    let u = Math.max(0, Math.min(1, 0.5 + x / (WIDTH * scale))) * size
    let v = Math.max(0, Math.min(1, 0.5 + z / (DEPTH * scale))) * size
    let col = Math.min(size - 1, Math.floor(u))
    let row = Math.min(size - 1, Math.floor(v))
    let a = row * (size + 1) + col
    let b = a + size + 1
    // For ski contact use the actual terrain triangle. A smoothed
    // bilinear height can leave skis floating above a coarse phone mesh.
    if (onMesh) {
      let dx = u - col, dz = v - row
      let nw = grid[a]!, ne = grid[a + 1]!, sw = grid[b]!, se = grid[b + 1]!
      return dx + dz <= 1
        ? nw + dx * (ne - nw) + dz * (sw - nw)
        : se + (1 - dx) * (sw - se) + (1 - dz) * (ne - se)
    }
    return lerp(
      lerp(grid[a]!, grid[a+1]!, u - col),
      lerp(grid[b]!, grid[b+1]!, u - col),
      v - row,
    )
  }
  // Keep the shared edge exactly on the coarse mesh, even after quantization.
  for (let i = 0; i <= resortCells; i++) {
    let t = i / resortCells - 0.5
    for (let side of [0, 1]) {
      resort[side * resortCells * (resortCells+1) + i] = height(t * WIDTH, (side-0.5) * DEPTH, true)
      resort[i * (resortCells+1) + side * resortCells] = height((side-0.5) * WIDTH, t * DEPTH, true)
    }
  }
  // Fast terrain line of sight for labels. Avoid raycasting the entire mesh
  // for each label on every frame of an orbit.
  function hidden(from: Vector3, to: Vector3) {
    let steps = Math.ceil(from.distanceTo(to) / 0.012)
    for (let i = 1; i < steps; i++) {
      let t = i / steps
      let x = from.x + (to.x - from.x) * t
      let z = from.z + (to.z - from.z) * t
      if (height(x,z) > from.y + (to.y - from.y) * t + 0.012) return true
    }
    return false
  }
  let surfaceHeight = (x: number, z: number) => height(x, z, false, true)
  return { region, resort, regionCells, resortCells, height, surfaceHeight, hidden }
}

// Split long set-up work so scrolling and taps stay responsive.
export function breather(slice = 8) {
  let start = performance.now()
  return async function pause() {
    if (performance.now() - start < slice) return
    let { scheduler } = globalThis as { scheduler?: { yield?: () => Promise<void> } }
    await (scheduler?.yield ? scheduler.yield() : new Promise(resolve => setTimeout(resolve)))
    start = performance.now()
  }
}

export type Network = { saveData?: boolean; effectiveType?: string; downlink?: number }

export function useLiteTerrain(mobile: boolean, network?: Network) {
  // Signal bars aren't exposed to websites. Default phones to small assets
  // even on browsers without the Network Information API (including Safari).
  return mobile || !!network?.saveData || (network?.downlink ?? Infinity) < 2
    || ['slow-2g', '2g', '3g'].includes(network?.effectiveType ?? '')
}

async function loadHeights(signal: AbortSignal, lite: boolean) {
  let response = await fetch(lite ? '/terrain/mackenzie-lite.bin' : '/terrain/mackenzie.bin', { signal })
  if (!response.ok || !response.body) throw new Error('Missing terrain data')
  let stream = response.body.pipeThrough(new DecompressionStream('gzip'))
  return decodeHeights(await new Response(stream).arrayBuffer(), lite)
}

// Browsers keep these for a week. Raise the version whenever the images change.
async function photo(name: string, signal: AbortSignal, lite: boolean) {
  if (lite) return decoded('/terrain/' + name + '-lite.webp?v=2', signal)
  try {
    return await decoded('/terrain/' + name + '.avif?v=3', signal)
  } catch (error) {
    // Older Safari releases on older systems cannot decode AVIF.
    if (signal.aborted) throw error
    return photo(name, signal, true)
  }
}

async function decoded(src: string, signal: AbortSignal) {
  // Decode the large satellite tiles before the first WebGL upload. Some
  // browsers otherwise block the main thread decoding an <img> a second time.
  if (typeof createImageBitmap === 'function') {
    let response = await fetch(src, { signal })
    if (!response.ok) throw new Error('Missing terrain imagery')
    return createImageBitmap(await response.blob())
  }
  let image = new Image()
  image.src = src
  await image.decode()
  return image
}

// The map still works as bare snow if the forest fails to arrive.
async function loadForest(signal: AbortSignal, lite: boolean) {
  try {
    let response = await fetch(lite ? '/terrain/forest-lite.bin' : '/terrain/forest.bin', { signal })
    if (!response.ok || !response.body) return null
    let stream = response.body.pipeThrough(new DecompressionStream('gzip'))
    return new Uint8Array(await new Response(stream).arrayBuffer())
  } catch {
    return null
  }
}

type Plant = (bytes: Uint8Array, grid: ReturnType<typeof decodeHeights>, valley: CanvasImageSource, lite: boolean) => Promise<Float32Array[]>

// Plant the trees while the largest image is still on its way.
export async function loadMountain(signal: AbortSignal, lite: boolean, plant: Plant) {
  let heights = loadHeights(signal, lite)
  let backdrop = photo('selkirks', signal, lite)
  async function trees() {
    let [bytes, grid, valley] = await Promise.all([loadForest(signal, lite), heights, backdrop])
    return bytes && plant(bytes, grid, valley, lite).catch(() => null)
  }
  let [grid, local, valley, forest] = await Promise.all([heights, photo('mackenzie', signal, lite), backdrop, trees()])
  return { grid, local, valley, forest, lite }
}
