import * as THREE from './terrain-three.ts'

import { SKI_RUNS } from './mackenzie-terrain.ts'
import type { createLifts } from './mountain-lifts.ts'
import type { createSkiers } from './mountain-skiers.ts'
import { flight, type View } from './mountain-scene.ts'
import { latLonToXZ, type decodeHeights } from './terrain-data.ts'

const ASCENT = 24
const SURVEY = 48
const RETURN = 8
export const LAP = ASCENT + SURVEY + RETURN

// Ease in orbit space so a press anywhere along the route can immediately
// take over. Interpolate magnification geometrically across the long pullbacks.
function blend(a: View, b: View, amount: number): View {
  let { lerp } = THREE.MathUtils
  let dist = a.dist * (b.dist / a.dist) ** amount
  // Move the focus in proportion to the visible area. At cabin scale even
  // a small fraction of the trip across the valley fills the whole frame.
  let travel = a.dist === b.dist ? amount : (dist - a.dist) / (b.dist - a.dist)
  return {
    az: a.az + Math.atan2(Math.sin(b.az - a.az), Math.cos(b.az - a.az)) * amount,
    el: lerp(a.el, b.el, amount),
    dist,
    target: a.target.lerp(b.target, travel),
  }
}

export function mountainTour(
  home: View, lifts: Pick<ReturnType<typeof createLifts>, 'followCabin'>,
  skiers: Pick<ReturnType<typeof createSkiers>, 'followSkier'>,
) {
  let survey = flight(home, home)
  let cabin: ReturnType<typeof lifts.followCabin> | undefined
  let skier: ReturnType<typeof skiers.followSkier> | undefined
  let { smoothstep } = THREE.MathUtils
  return (elapsed: number, motion: number) => {
    let seconds = elapsed % LAP
    // The approach and the next ascent share one moving target across zero.
    let t = seconds >= ASCENT + SURVEY ? seconds - LAP : seconds
    if (t < 10) {
      cabin ??= lifts.followCabin(motion - t)
      let sweep = smoothstep(t, 0, 7)
      let view = {
        az: -1.22 - 0.83 * sweep, el: -0.19 + 0.37 * sweep,
        dist: 0.154 + 0.15 * sweep, target: cabin(motion),
      }
      if (t < 0) return blend(survey(1), view, smoothstep(t, -RETURN, 0))
      if (t < 4) return view
      return blend(view, approach(), smoothstep(t, 4, 10))
    }
    cabin = undefined
    if (t < ASCENT) {
      if (skier === undefined) skier = skiers.followSkier(motion, ASCENT - 10)
      let pass = skier ? {
        target: skier(motion), az: -0.42 - smoothstep(t, 13, 21),
        el: 0.39, dist: 0.34,
      } : approach()
      if (t < 15) return blend(approach(), pass, smoothstep(t, 10, 15))
      if (t < 18) return pass
      return blend(pass, survey(0), smoothstep(t, 18, ASCENT))
    }
    skier = undefined
    return survey(surveyProgress(seconds))
  }
}

function approach(): View {
  return { az: -1.58, el: 0.36, dist: 1.84, target: new THREE.Vector3(-0.53, 1.37, 0.76) }
}

export function surveyProgress(seconds: number) {
  return (seconds % LAP - ASCENT) / SURVEY
}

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
