import { SKI_RUNS } from './mackenzie-terrain.ts'
import { latLonToXZ, TERRAIN_BBOX } from './terrain-data.ts'
import type * as THREE from './terrain-three.ts'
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

const RUN_LABELS = SKI_RUNS.map((run) => {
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

export function buildTrailMapTexture(
  statusColors: Record<RunStatus, string>,
  THREE: typeof import('./terrain-three.ts'),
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
        ctx.lineWidth = 14
        ctx.strokeStyle = resolveColor('var(--ink)')
        ctx.stroke()
        ctx.lineWidth = 11
        ctx.strokeStyle = snowColor
        ctx.stroke()
      }
      ctx.globalAlpha = selected && !highlighted ? 0.35 : 1
      ctx.lineWidth = highlighted ? 7 : status === 'Not reported' ? 2 : 5.5
      ctx.setLineDash(status === 'Closed' ? [10, 11] : status === 'Not reported' ? [1, 6] : [])
      if (slope && !highlighted && status !== 'Not reported') {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)'
        ctx.lineWidth = 9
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
