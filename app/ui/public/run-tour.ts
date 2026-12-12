import * as THREE from './terrain-three.ts'

import { SKI_RUNS } from './mackenzie-terrain.ts'
import { latLonToXZ, type decodeHeights } from './terrain-data.ts'

export const TOUR_MS = 48_000

// Fractions of the camera spline. Use the section or start of a mapped line
// to distinguish runs with multiple branches. Leave the summit pass clear.
export const STOPS = [
  { name: 'Snow Rodeo', area: 'Stoke Chair', start: 0.035, end: 0.145 },
  { name: 'Snorkel Glades', area: 'Ripper Chair', start: 0.15, end: 0.244 },
  { name: 'Vertigo Ridge', area: 'Upper mountain', start: 0.25, end: 0.331 },
  { name: 'Mania', area: 'North Bowl', start: 0.337, end: 0.425 },
  { name: 'Powder Assault', area: 'North Bowl', startLat: 50.963, start: 0.43, end: 0.539 },
  { name: 'Greely Bowl', area: 'Back bowls', startLat: 50.9655, start: 0.558, end: 0.635 },
  { name: 'Tally-Ho Glades', area: 'South side', start: 0.66, end: 0.777 },
  { name: 'Pitch Black', area: 'Stoke Chair', start: 0.792, end: 0.94 },
]

type Ground = ReturnType<typeof decodeHeights>

export function tourStops(grid: Ground) {
  return STOPS.map((stop, index) => {
    let run = SKI_RUNS.find(r => r.n === stop.name && (!r.area || r.area === stop.area)
      && (stop.startLat === undefined || r.p[0]?.[0] === stop.startLat))
    if (!run) throw new Error('Missing tour geometry for ' + stop.name)
    let line = run.p.map(pair => latLonToXZ(...pair))
    let first = line[0]!
    let last = line.at(-1)!
    let polygon = first[0] === last[0] && first[1] === last[1]
    // Drape between the original OSM vertices, following the terrain at
    // intervals smaller than the local mesh spacing.
    let points: THREE.Vector3[] = []
    for (let i = 1; i < line.length; i++) {
      let [ax, az] = line[i - 1]!
      let [bx, bz] = line[i]!
      let steps = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.012)
      for (let j = i === 1 ? 0 : 1; j <= steps; j++) {
        let x = THREE.MathUtils.lerp(ax, bx, j / steps)
        let z = THREE.MathUtils.lerp(az, bz, j / steps)
        points.push(new THREE.Vector3(x, grid.height(x, z) + 0.005, z))
      }
    }
    return { ...stop, index, polygon, points }
  })
}

type Stop = ReturnType<typeof tourStops>[number]

// Project into screen space for a consistent stroke width on phones and in
// fullscreen. Break lines at intervening ridges instead of drawing through them.
export function projectStop(
  stops: Stop[], t: number, grid: Ground, camera: THREE.PerspectiveCamera, w: number, h: number, paused = false,
) {
  let stop = stops.find(s => s.start <= t && t < s.end)
  if (!stop) return null
  let progress = paused ? 0.75 : (t - stop.start) / (stop.end - stop.start)
  let opacity = Math.min(1, progress * 8, (1 - progress) * 7)
  let path = ''
  let visible = false
  let complete = true
  let anchor: { x: number; y: number } | null = null
  let head: { x: number; y: number } | null = null
  let screen = new THREE.Vector3()
  let count = stop.polygon ? stop.points.length : Math.ceil(stop.points.length * Math.min(1, progress * 1.85))
  for (let i = 0; i < count; i++) {
    let point = stop.points[i]!
    screen.copy(point).project(camera)
    if (Math.abs(screen.z) > 1 || grid.hidden(camera.position, point)) {
      complete = false
      visible = false
      continue
    }
    let x = (screen.x + 1) * w / 2
    let y = (1 - screen.y) * h / 2
    path += (visible ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1)
    visible = true
    if (x > 0 && x < w && y > 0 && y < h) {
      if (!anchor || (stop.polygon && y < anchor.y)) anchor = { x, y }
      head = { x, y }
    }
  }
  if (!anchor || !head) return null
  return { stop, total: stops.length, anchor, head, opacity, path, fill: stop.polygon && complete }
}

export type TourHighlight = ReturnType<typeof projectStop>
