import * as THREE from './terrain-three.ts'

import { SKI_RUNS } from './mackenzie-terrain.ts'
import type { View } from './mountain-scene.ts'
import { latLonToXZ, type decodeHeights } from './terrain-data.ts'

export const LAP = 72

export function tourProgress(seconds: number) {
  return seconds % LAP / LAP
}

// Start at the reset view and rise over the back bowls. The radius stays
// fixed and both angles join smoothly when the orbit repeats.
export function mountainTour(home: View, progress: number): View {
  let angle = progress * 2 * Math.PI
  return {
    az: home.az - angle,
    el: home.el + 0.17 * (1 - Math.cos(angle)),
    dist: home.dist,
    target: home.target.clone(),
  }
}

// One spotlight per 30 degrees of the orbit, ordered by line of sight.
// Pick the start of the mapped line where a name has multiple branches.
const STOPS = [
  { name: 'Sally Alley', area: 'Ripper Chair' },
  { name: 'Kill The Banker', area: 'Mid mountain' },
  { name: 'Snorkel Glades', area: 'Ripper Chair' },
  { name: 'Mania', area: 'North Bowl' },
  { name: 'Powder Assault', area: 'North Bowl', startLat: 50.963 },
  { name: 'Greely Bowl', area: 'Back bowls', startLat: 50.9655 },
  { name: 'Upper South Side', area: 'South side' },
  { name: 'Tally-Ho Glades', area: 'South side' },
  { name: "Devil's Club", area: 'Stoke Chair' },
  { name: 'Pitch Black', area: 'Stoke Chair' },
  { name: 'Vertigo Ridge', area: 'Upper mountain' },
  { name: 'Snow Rodeo', area: 'Stoke Chair' },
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
    let start = (index + 0.04) / STOPS.length
    let end = (index + 0.96) / STOPS.length
    return { ...stop, start, end, index, polygon, points }
  })
}

type Stop = ReturnType<typeof tourStops>[number]

// Project into screen space for a consistent stroke width on phones and in
// fullscreen. The orbit is fixed, so we verify each trail clears intervening
// ridges in the terrain tests instead of ray marching every point every frame.
export function projectStop(
  stops: Stop[], t: number, camera: THREE.PerspectiveCamera, w: number, h: number, paused = false,
) {
  let stop = stops.find(s => s.start <= t && t < s.end)
  if (!stop) return null
  let progress = paused ? 0.75 : (t - stop.start) / (stop.end - stop.start)
  let opacity = Math.min(1, progress * 8, (1 - progress) * 7)
  let path = ''
  let anchor: { x: number; y: number } | null = null
  let head: { x: number; y: number } | null = null
  let screen = new THREE.Vector3()
  let count = stop.polygon ? stop.points.length : Math.ceil(stop.points.length * Math.min(1, progress * 1.85))
  for (let i = 0; i < count; i++) {
    screen.copy(stop.points[i]!).project(camera)
    let x = (screen.x + 1) * w / 2
    let y = (1 - screen.y) * h / 2
    path += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1)
    if (x > 0 && x < w && y > 0 && y < h) {
      if (!anchor || (stop.polygon && y < anchor.y)) anchor = { x, y }
      head = { x, y }
    }
  }
  if (!anchor || !head) return null
  return { stop, total: stops.length, anchor, head, opacity, path }
}

export type TourHighlight = ReturnType<typeof projectStop>
