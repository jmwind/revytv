import { SKI_RUNS } from './mackenzie-terrain.ts'
import { MIN_ZOOM_DIST, type View } from './mountain-scene.ts'
import { DEPTH, latLonToXZ, TERRAIN_BBOX, WIDTH, type decodeHeights } from './terrain-data.ts'
import * as THREE from './terrain-three.ts'
import type { GroomingLayerData, Layers, RunStatus } from './zone-map-3d.tsx'

// Resolve light-dark() through CSS before handing the colours to Canvas.
function resolveColor(color: string) {
  let swatch = document.createElement('span')
  swatch.style.color = color
  document.body.append(swatch)
  let value = getComputedStyle(swatch).color
  swatch.remove()
  return value
}

export const RUN_LABELS = SKI_RUNS.map((run) => {
  let area = run.area
  if (area === 'Stoke Base to Revelation Lodge') area = 'Mid'
  if (area === 'Revelation Lodge to Village Base') area = 'Lower'
  return area ? `${run.n} · ${area}` : run.n ?? ''
})
const RUN_CHOICES = [...new Map(RUN_LABELS.map((label, index) => [label, index]))]
  .filter(([label]) => label)
  .sort(([a], [b]) => a.localeCompare(b))

// The options are fixed for this report. Build them once when the control
// mounts, outside the camera's per-frame label updates.
export function fillRunPicker(picker: HTMLSelectElement, grooming: GroomingLayerData) {
  picker.add(new Option('Find a run', ''))
  for (let [name, i] of RUN_CHOICES) {
    picker.add(new Option(`${grooming.runs[i]?.status ?? 'Not reported'} · ${name}`, name))
  }
}

// Match the point on the visible terrain to a centreline within ~55 metres.
export function nearestRun(x: number, z: number) {
  let best = 0.055 ** 2
  let index = -1
  for (let [i, run] of SKI_RUNS.entries()) {
    if (!run.n) continue
    for (let j = 1; j < run.p.length; j++) {
      let [ax, az] = latLonToXZ(...run.p[j - 1]!)
      let [bx, bz] = latLonToXZ(...run.p[j]!)
      let dx = bx - ax
      let dz = bz - az
      let t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
      let distance = (x - ax - dx * t) ** 2 + (z - az - dz * t) ** 2
      if (distance < best) {
        best = distance
        index = i
      }
    }
  }
  return RUN_LABELS[index] ?? ''
}

// Several report sections contain multiple lines or a glade perimeter.
// Fit the same geometry the status overlay highlights, including bends in
// the terrain between the sparse map vertices.
export function runView(
  label: string, grid: ReturnType<typeof decodeHeights>, bearing: number,
  width: number, height: number, fov: number, toolbarBottom: number,
): View | null {
  if (!label) return null
  let points: THREE.Vector3[] = []
  for (let [index, run] of SKI_RUNS.entries()) {
    if (RUN_LABELS[index] !== label) continue
    for (let i = 1; i < run.p.length; i++) {
      let [x, z] = latLonToXZ(...run.p[i - 1]!)
      let [endX, endZ] = latLonToXZ(...run.p[i]!)
      let steps = Math.max(1, Math.ceil(Math.hypot(endX - x, endZ - z) / 0.025))
      for (let j = i === 1 ? 0 : 1; j <= steps; j++) {
        let px = THREE.MathUtils.lerp(x, endX, j / steps)
        let pz = THREE.MathUtils.lerp(z, endZ, j / steps)
        points.push(new THREE.Vector3(px, grid.surfaceHeight(px, pz), pz))
      }
    }
  }
  if (!points.length) return null

  // Look uphill, swinging to the nearer flank on wider screens so the
  // descent uses the diagonal. Always rotate via the shorter arc.
  let high = points[0]!, low = high
  for (let p of points) {
    if (p.y > high.y) high = p
    if (p.y < low.y) low = p
  }
  let downhill = Math.atan2(low.x - high.x, low.z - high.z)
  let delta = Math.atan2(Math.sin(downhill - bearing), Math.cos(downhill - bearing))
  let az = bearing + delta - Math.sign(delta) * Math.min(1.15, width / height * 0.6)
  let el = 1.03
  let eye = new THREE.Vector3().setFromSphericalCoords(1, Math.PI / 2 - el, az)
  let right = new THREE.Vector3(Math.cos(az), 0, -Math.sin(az))
  let up = new THREE.Vector3().crossVectors(eye, right)
  let focal = height / (2 * Math.tan(THREE.MathUtils.degToRad(fov / 2)))
  let horizontal = Math.max(width * 0.26, width * 0.45 - 42) / focal
  let vertical = Math.max(height * 0.22, height * 0.45 - Math.max(55, toolbarBottom)) / focal

  // In camera coordinates, each point needs distance >= depth + |offset| / tan(half angle).
  // Intersect those constraints to centre the run even on steep pitches.
  let left = Infinity, bottom = Infinity, top = -Infinity, farRight = -Infinity
  let near = -Infinity, far = Infinity
  for (let p of points) {
    let x = p.dot(right), y = p.dot(up), depth = p.dot(eye)
    left = Math.min(left, x - depth * horizontal)
    farRight = Math.max(farRight, x + depth * horizontal)
    bottom = Math.min(bottom, y - depth * vertical)
    top = Math.max(top, y + depth * vertical)
    near = Math.max(near, depth)
    far = Math.min(far, depth)
  }
  let center = (near + far) / 2
  let target = eye.multiplyScalar(center)
    .addScaledVector(right, (left + farRight) / 2)
    .addScaledVector(up, (bottom + top) / 2)
  let dist = Math.max(MIN_ZOOM_DIST, (farRight - left) / (2 * horizontal) - center, (top - bottom) / (2 * vertical) - center)
  return { az, el, dist, target }
}

export function buildTrailMapTexture(
  statusColors: Record<RunStatus, string>,
  isDark: boolean,
  { runs: layer, slope }: Layers,
  grooming: GroomingLayerData | null,
  selected: string,
): THREE.CanvasTexture {
  let size = layer !== 'none' ? 1024 : 1
  let canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  let ctx = canvas.getContext('2d')!

  let toPX = (lat: number, lon: number): [number, number] => {
    let u = (lon - TERRAIN_BBOX.west) / (TERRAIN_BBOX.east - TERRAIN_BBOX.west)
    let v = (TERRAIN_BBOX.north - lat) / (TERRAIN_BBOX.north - TERRAIN_BBOX.south)
    return [u * size, v * size]
  }

  // Transparent overlay on the photographic base. The other layers leave the
  // clearings exactly as captured in the winter pass.
  let snowColor = '#ffffff'
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  // In status mode draw muted paths first, then reported runs, then the selection.
  let colors = new Map<RunStatus, string>()
  let paths = layer !== 'none' ? [...SKI_RUNS.entries()] : []
  let rank = (i: number) => {
    if (selected && selected === RUN_LABELS[i]) return 2
    return grooming?.runs[i]?.status === 'Not reported' ? 0 : 1
  }
  if (layer === 'status') {
    for (let status of Object.keys(statusColors) as RunStatus[]) colors.set(status, resolveColor(statusColors[status]))
    paths.sort(([a], [b]) => rank(a) - rank(b))
  }
  for (let [i, run] of paths) {
    ctx.beginPath()
    run.p.forEach(([lat, lon], idx) => {
      let [x, y] = toPX(lat, lon)
      if (idx === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    })
    if (layer === 'status') {
      let status = grooming?.runs[i]?.status ?? 'Not reported'
      let highlighted = rank(i) === 2
      if (highlighted) {
        ctx.setLineDash([])
        ctx.lineWidth = 9
        ctx.strokeStyle = resolveColor('var(--ink)')
        ctx.stroke()
        ctx.lineWidth = 7
        ctx.strokeStyle = snowColor
        ctx.stroke()
      }
      ctx.globalAlpha = selected && !highlighted ? 0.35 : 1
      ctx.lineWidth = highlighted ? 4 : status === 'Not reported' ? 2 : 5.5
      ctx.setLineDash(status === 'Closed' ? [10, 11] : status === 'Not reported' ? [1, 6] : [])
      // A snow-coloured edge lifts the line off slope bands and dark forest.
      if (!highlighted && status !== 'Not reported') {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)'
        ctx.lineWidth = slope ? 9 : 8
        ctx.stroke()
        ctx.lineWidth = 5.5
      }
      ctx.strokeStyle = colors.get(status)!
      ctx.stroke()
      ctx.globalAlpha = 1
    } else if (layer === 'groomed') {
      if (grooming?.runs[i]?.groomed) {
        ctx.setLineDash([])
        // Separate the gold line from the yellow and orange slope bands.
        if (slope) {
          ctx.strokeStyle = 'rgba(20, 29, 43, 0.8)'
          ctx.lineWidth = 10
          ctx.stroke()
        }
        ctx.strokeStyle = 'rgba(244, 196, 78, 0.96)'
        ctx.lineWidth = 6.5
        ctx.stroke()
      } else {
        // Muted ungroomed / closed run line so groomed runs pop unmistakably
        ctx.strokeStyle = isDark ? 'rgba(90, 104, 122, 0.5)' : 'rgba(100, 114, 132, 0.45)'
        ctx.lineWidth = 1.6
        ctx.setLineDash([3, 4])
        ctx.stroke()
      }
    }
  }
  let tex = new THREE.CanvasTexture(canvas)
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}

// Machine passes run along the centreline of each groomed section. Red and green
// hold the direction of travel, alpha the width of the groomed snow.
export function groomingTexture(grooming: GroomingLayerData | null, size: number) {
  let canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  let ctx = canvas.getContext('2d')!
  ctx.lineCap = 'round'
  ctx.lineWidth = 0.034 / WIDTH * size
  for (let [i, run] of SKI_RUNS.entries()) {
    if (!grooming?.runs[i]?.groomed) continue
    for (let j = 1; j < run.p.length; j++) {
      let [ax, az] = latLonToXZ(...run.p[j - 1]!)
      let [bx, bz] = latLonToXZ(...run.p[j]!)
      let length = Math.hypot(bx - ax, bz - az)
      if (!length) continue
      let channel = (v: number) => Math.round((v / length * 0.5 + 0.5) * 255)
      ctx.strokeStyle = `rgb(${channel(bx - ax)},${channel(bz - az)},0)`
      ctx.beginPath()
      ctx.moveTo((ax / WIDTH + 0.5) * size, (az / DEPTH + 0.5) * size)
      ctx.lineTo((bx / WIDTH + 0.5) * size, (bz / DEPTH + 0.5) * size)
      ctx.stroke()
    }
  }
  return new THREE.CanvasTexture(canvas)
}
