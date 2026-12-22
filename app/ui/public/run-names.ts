import { SKI_RUNS, type SkiRun } from './mackenzie-terrain.ts'
import { latLonToXZ, type decodeHeights } from './terrain-data.ts'
import * as THREE from './terrain-three.ts'

type Ground = ReturnType<typeof decodeHeights>
export type Box = { left: number; top: number; right: number; bottom: number }
export type Glyph = { char: string; x: number; y: number; angle: number }

export interface NamedPath {
  name: string
  label: string
  difficulty: SkiRun['d']
  /** A glade mapped by its outline. Its name sits in the middle. */
  area: boolean
  /** x, y, z in kilometres, about every 20 m */
  points: Float32Array
}

export interface Placement {
  path: NamedPath
  /** Position of the middle of the name, in samples along the path */
  at: number
  /** Letters run against the direction of the path, to stay upright */
  flip: boolean
  size: number
  glyphs: Glyph[]
  mark: { x: number; y: number } | null
}

export interface NameView {
  /** Column-major view-projection matrix */
  matrix: ArrayLike<number>
  width: number
  height: number
  size: number
  /** Letter width at a font size of one pixel */
  advance(char: string): number
  hidden?(x: number, y: number, z: number): boolean
  obstacles: Box[]
  selected?: string
}

export function namedPaths(grid: Ground): NamedPath[] {
  return SKI_RUNS.flatMap((run) => {
    if (!run.n) return []
    let corners = run.p.map(pair => latLonToXZ(...pair))
    let points: number[] = []
    let length = 0
    for (let i = 1; i < corners.length; i++) {
      let [ax, az] = corners[i - 1]!, [bx, bz] = corners[i]!
      let step = Math.hypot(bx - ax, bz - az)
      length += step
      let count = Math.max(1, Math.ceil(step / 0.02))
      for (let j = i === 1 ? 0 : 1; j <= count; j++) {
        let x = ax + (bx - ax) * j / count, z = az + (bz - az) * j / count
        points.push(x, grid.surfaceHeight(x, z) + 0.012, z)
      }
    }
    let [ax, az] = corners[0]!, [bx, bz] = corners.at(-1)!
    return [{
      name: run.n, label: run.n.toUpperCase(), difficulty: run.d,
      area: !!run.g && Math.hypot(bx - ax, bz - az) < length * 0.12,
      points: new Float32Array(points),
    }]
  })
}

const STEP = 4
type Line = { x: number[]; y: number[]; from: number[] }

// Follow the run across the screen in even steps, then round its corners so
// letters lean gently through them. Split it wherever it leaves the view.
function screenLines(path: NamedPath, view: NameView): Line[] {
  let { matrix: m, width, height } = view
  let lines: Line[] = []
  let line: Line | null = null
  let lastX = 0, lastY = 0, carry = 0
  for (let i = 0; i < path.points.length / 3; i++) {
    let x = path.points[i * 3]!, y = path.points[i * 3 + 1]!, z = path.points[i * 3 + 2]!
    let w = m[3]! * x + m[7]! * y + m[11]! * z + m[15]!
    let sx = ((m[0]! * x + m[4]! * y + m[8]! * z + m[12]!) / w * 0.5 + 0.5) * width
    let sy = (0.5 - (m[1]! * x + m[5]! * y + m[9]! * z + m[13]!) / w * 0.5) * height
    if (w < 0.03 || sx < -20 || sy < -20 || sx > width + 20 || sy > height + 20) {
      line = null
      continue
    }
    if (!line) {
      lines.push(line = { x: [sx], y: [sy], from: [i] })
      carry = 0
    } else {
      let gap = Math.hypot(sx - lastX, sy - lastY)
      let d = STEP - carry
      for (; d <= gap; d += STEP) {
        let t = d / gap
        line.x.push(lastX + (sx - lastX) * t)
        line.y.push(lastY + (sy - lastY) * t)
        line.from.push(i - 1 + t)
      }
      carry = gap - (d - STEP)
    }
    lastX = sx
    lastY = sy
  }
  let reach = Math.round(view.size * 1.5 / STEP)
  return lines.filter(l => l.x.length > 4)
    .map(({ x, y, from }) => evenly({ x: soften(x, reach), y: soften(y, reach), from }))
    .filter(l => l.x.length > 4)
}

// Rounding a corner shortens it, which would bunch the letters up. Space the
// points evenly again along the new curve.
function evenly({ x, y, from }: Line): Line {
  let line: Line = { x: [x[0]!], y: [y[0]!], from: [from[0]!] }
  let next = STEP, walked = 0
  for (let i = 1; i < x.length; i++) {
    let gap = Math.hypot(x[i]! - x[i - 1]!, y[i]! - y[i - 1]!)
    for (; gap && next <= walked + gap; next += STEP) {
      let t = (next - walked) / gap
      line.x.push(x[i - 1]! + (x[i]! - x[i - 1]!) * t)
      line.y.push(y[i - 1]! + (y[i]! - y[i - 1]!) * t)
      line.from.push(from[i - 1]! + (from[i]! - from[i - 1]!) * t)
    }
    walked += gap
  }
  return line
}

// Two box blurs, narrowing at the ends so they stay in place.
function soften(values: number[], reach: number) {
  for (let pass = 0; pass < 2; pass++) {
    let sums = [0]
    for (let v of values) sums.push(sums.at(-1)! + v)
    let last = values.length - 1
    values = values.map((_, i) => {
      let r = Math.min(reach, i, last - i)
      return (sums[i + r + 1]! - sums[i - r]!) / (2 * r + 1)
    })
  }
  return values
}

const turn = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a))
const GAP = 0.04
const MARK = 1.05

function textWidth(text: string, view: NameView) {
  let width = 0
  for (let char of text) width += (view.advance(char) + GAP) * view.size
  return width
}

// Set the name centred on one point of the line, or give up where the line is
// too short or bends too sharply to read.
function setAlong(path: NamedPath, line: Line, center: number, length: number, view: NameView, flipped?: boolean) {
  let { size } = view
  let start = center - length / 2
  let end = (line.x.length - 1) * STEP
  if (start < 0 || start + length > end) return null
  function point(d: number): [number, number] {
    let u = Math.max(0, Math.min(end, d)) / STEP
    let i = Math.min(line.x.length - 2, Math.floor(u))
    let t = u - i
    return [line.x[i]! + (line.x[i + 1]! - line.x[i]!) * t, line.y[i]! + (line.y[i + 1]! - line.y[i]!) * t]
  }
  let [ax, ay] = point(start), [bx, by] = point(start + length)
  // Read left to right. Steep names read down the hill, and keep their
  // direction until clearly past vertical so they don't flip back and forth.
  let steep = Math.abs(bx - ax) < length * 0.2
  let flip = steep ? flipped ?? by < ay : bx < ax

  // Names already showing may bend further, so they don't come and go.
  let ease = flipped === undefined ? 1 : 1.5
  let glyphs: Glyph[] = []
  let previous: number | null = null, bend = 0
  let along = MARK * size
  for (let char of path.label) {
    let advance = (view.advance(char) + GAP) * size
    let middle = along + advance / 2
    let d = flip ? start + length - middle : start + middle
    let reach = Math.max(advance, size * 0.8) / 2
    let [x0, y0] = point(d - reach), [x1, y1] = point(d + reach)
    let angle = flip ? Math.atan2(y0 - y1, x0 - x1) : Math.atan2(y1 - y0, x1 - x0)
    if (previous !== null) {
      let change = Math.abs(turn(previous, angle))
      if (change > 0.38 * ease) return null
      bend += change
    }
    previous = angle
    let [x, y] = point(d)
    glyphs.push({ char, x, y, angle })
    along += advance
  }
  if (bend > 1.5 * ease) return null
  let [x, y] = point(flip ? start + length - size * 0.4 : start + size * 0.4)
  return { flip, glyphs, mark: { x, y }, bend }
}

type Spot = { x: number; y: number; r: number }

function spots(glyphs: Glyph[], mark: Placement['mark'], size: number): Spot[] {
  let list = glyphs.filter((_, i) => i % 2 === 0 || i === glyphs.length - 1).map(({ x, y }) => ({ x, y, r: size * 0.78 }))
  if (mark) list.push({ ...mark, r: size * 0.78 })
  return list
}

function clear(list: Spot[], taken: Spot[], view: NameView, room = 1) {
  return list.every(({ x, y, r }) => x > r && y > r && x < view.width - r && y < view.height - r
    && view.obstacles.every(b => x < b.left - r || x > b.right + r || y < b.top - r || y > b.bottom + r)
    && taken.every(t => (t.x - x) ** 2 + (t.y - y) ** 2 > ((t.r + r) * room) ** 2))
}

function unseen(path: NamedPath, at: number, view: NameView) {
  let i = Math.max(0, Math.min(path.points.length / 3 - 1, Math.round(at))) * 3
  return view.hidden?.(path.points[i]!, path.points[i + 1]!, path.points[i + 2]!) ?? false
}

function centerLine(line: Line, at: number) {
  let best = 0
  for (let i = 1; i < line.from.length; i++) {
    if (Math.abs(line.from[i]! - at) < Math.abs(line.from[best]! - at)) best = i
  }
  return best * STEP
}

// Re-set a name already on the map, holding its place on the run.
export function follow(old: Placement, view: NameView): Placement | null {
  let { path, at } = old
  if (path.area) return setArea(path, view)
  let line = screenLines(path, view).find(l => l.from[0]! <= at && l.from.at(-1)! >= at)
  if (!line) return null
  let length = textWidth(path.label, view) + MARK * view.size
  let set = setAlong(path, line, centerLine(line, at), length, view, old.flip)
  return set && { path, at, size: view.size, flip: set.flip, glyphs: set.glyphs, mark: set.mark }
}

// Glades have no single line to follow. Stack the words in their middle.
function setArea(path: NamedPath, view: NameView): Placement | null {
  let size = view.size * 0.92
  let small = { ...view, size }
  let [line, ...rest] = screenLines(path, view)
  if (!line || rest.length) return null
  let left = Math.min(...line.x), right = Math.max(...line.x)
  let top = Math.min(...line.y), bottom = Math.max(...line.y)
  let rows = [path.label]
  if (textWidth(path.label, small) > (right - left) * 0.7 && path.label.includes(' ')) {
    // Break at the space nearest the middle.
    let middle = path.label.length / 2, cut = 0
    for (let i = 0; i < path.label.length; i++) {
      if (path.label[i] === ' ' && Math.abs(i - middle) < Math.abs(cut - middle)) cut = i
    }
    rows = [path.label.slice(0, cut), path.label.slice(cut + 1)]
  }
  let widths = rows.map(row => textWidth(row, small))
  if (Math.max(...widths) > (right - left) * 0.95 || rows.length * size * 1.2 > bottom - top) return null
  let glyphs: Glyph[] = []
  for (let [r, row] of rows.entries()) {
    let x = (left + right - widths[r]!) / 2
    let y = (top + bottom) / 2 + (r - (rows.length - 1) / 2) * size * 1.08
    for (let char of row) {
      let advance = (view.advance(char) + GAP) * size
      glyphs.push({ char, x: x + advance / 2, y, angle: 0 })
      x += advance
    }
  }
  return { path, at: path.points.length / 6, flip: false, size, glyphs, mark: null }
}

// Choose which names fit. Names already showing keep their place, then the
// longest runs on screen go first and repeats of a name only fill what is left.
export function placeNames(paths: NamedPath[], view: NameView, shown: Placement[] = []): Placement[] {
  let placed: Placement[] = []
  let taken: Spot[] = []
  let kept = new Map(shown.map(p => [p.path, p]))
  function accept(next: Placement) {
    placed.push(next)
    taken.push(...spots(next.glyphs, next.mark, next.size))
  }
  function apart(next: Placement) {
    let a = next.glyphs[next.glyphs.length >> 1]!
    return placed.every((p) => {
      let b = p.glyphs[p.glyphs.length >> 1]!
      return p.path.name !== next.path.name || Math.hypot(a.x - b.x, a.y - b.y) > 260
    })
  }
  let queue = paths.map((path) => {
    let lines = path.area ? [] : screenLines(path, view)
    return { path, lines, length: Math.max(0, ...lines.map(l => l.x.length * STEP)) }
  })
  let rank = (path: NamedPath) => path.name === view.selected ? 0 : kept.has(path) ? 1 : path.area ? 3 : 2
  queue.sort((a, b) => rank(a.path) - rank(b.path) || b.length - a.length)

  for (let { path, lines } of queue) {
    let old = kept.get(path)
    if (path.area || old) {
      let next = old ? follow(old, view) : setArea(path, view)
      if (next && (old || apart(next)) && !unseen(path, next.at, view)
        && clear(spots(next.glyphs, next.mark, next.size), taken, view, old ? 0.72 : 1)) {
        accept(next)
        continue
      }
      if (path.area) continue
    }
    let length = textWidth(path.label, view) + MARK * view.size
    let options: { next: Placement; cost: number }[] = []
    for (let line of lines) {
      let total = (line.x.length - 1) * STEP
      let room = total - length
      if (room < 0) continue
      let tries = Math.min(28, Math.ceil(room / 10) + 1)
      for (let i = 0; i < tries; i++) {
        let center = length / 2 + (tries === 1 ? room / 2 : room * i / (tries - 1))
        let set = setAlong(path, line, center, length, view)
        if (!set) continue
        let at = line.from[Math.round(center / STEP)]!
        options.push({
          next: { path, at, flip: set.flip, size: view.size, glyphs: set.glyphs, mark: set.mark },
          // Straight stretches read best, then the middle of the run.
          cost: set.bend + Math.abs(center / total - 0.5) * 0.9,
        })
      }
    }
    options.sort((a, b) => a.cost - b.cost)
    let found = options.find(({ next }) => apart(next)
      && clear(spots(next.glyphs, next.mark, next.size), taken, view) && !unseen(path, next.at, view))
    if (found) accept(found.next)
  }
  return placed
}

const INK = '#0c1a2c'
const SNOW = 'rgba(255, 255, 255, .94)'
const COLORS = { green: '#16803c', blue: '#1769c2', black: '#10151d', double: '#10151d' }
const FONT = '600 {}px "Barlow Semi Condensed", "Arial Narrow", sans-serif'

// Trail-map difficulty symbols: circle, square, diamond and double diamond.
// They stay upright, since a tilted diamond reads as a square.
function drawMark(ctx: CanvasRenderingContext2D, { x, y }: { x: number; y: number }, size: number, d: SkiRun['d']) {
  let r = size * 0.33
  ctx.save()
  ctx.translate(x, y)
  ctx.beginPath()
  if (d === 'green') ctx.arc(0, 0, r, 0, 2 * Math.PI)
  else if (d === 'blue') ctx.rect(-r * 0.9, -r * 0.9, r * 1.8, r * 1.8)
  else {
    for (let cy of d === 'double' ? [-r * 0.72, r * 0.72] : [0]) {
      let k = d === 'double' ? r * 0.86 : r * 1.25
      ctx.moveTo(0, cy - k)
      ctx.lineTo(k, cy)
      ctx.lineTo(0, cy + k)
      ctx.lineTo(-k, cy)
      ctx.closePath()
    }
  }
  ctx.strokeStyle = SNOW
  ctx.lineWidth = size * 0.26
  ctx.lineJoin = 'round'
  ctx.stroke()
  ctx.fillStyle = COLORS[d]
  ctx.fill()
  ctx.restore()
}

export function createRunNames(canvas: HTMLCanvasElement, grid: Ground) {
  let ctx = canvas.getContext('2d')!
  let paths = namedPaths(grid)
  let letters = [...new Set(paths.flatMap(p => [...p.label]))]
  let widths = new Map<string, number>()
  type Sheet = { image: HTMLCanvasElement; cell: number; scale: number }
  let sheets = new Map<string, Sheet>()

  function measure() {
    ctx.font = FONT.replace('{}', '100')
    for (let char of letters) widths.set(char, ctx.measureText(char).width / 100)
    sheets.clear()
  }
  measure()

  // Draw each letter once per size, outline above fill, and stamp copies.
  function sheet(size: number, scale: number): Sheet {
    let key = size + '@' + scale
    let found = sheets.get(key)
    if (found) return found
    let cell = Math.ceil(size * scale * 1.7)
    let image = document.createElement('canvas')
    image.width = cell * letters.length
    image.height = cell * 2
    let g = image.getContext('2d')!
    g.font = FONT.replace('{}', String(size * scale))
    g.textAlign = 'center'
    g.textBaseline = 'alphabetic'
    g.lineJoin = 'round'
    g.lineWidth = size * scale * 0.3
    g.strokeStyle = SNOW
    g.fillStyle = INK
    letters.forEach((char, i) => {
      let x = (i + 0.5) * cell, y = cell * 0.5 + size * scale * 0.35
      g.strokeText(char, x, y)
      g.fillText(char, x, y + cell)
    })
    if (sheets.size > 12) sheets.clear()
    let made = { image, cell, scale }
    sheets.set(key, made)
    return made
  }

  type Shown = { now: Placement; alpha: number; leaving: boolean }
  let marks: Shown[] = []
  let settled = 0, dirty = false, lastDraw = 0
  let point = new THREE.Vector3()

  function draw(scale: number, selected: string) {
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    for (let { now: { path, glyphs, mark, size, flip }, alpha } of marks) {
      ctx.globalAlpha = alpha * (selected && path.name !== selected ? 0.4 : 1)
      let { image, cell } = sheet(Math.round(size * 2) / 2, scale)
      for (let row of [0, 1]) {
        for (let { char, x, y, angle } of glyphs) {
          if (char === ' ') continue
          let cos = Math.cos(angle), sin = Math.sin(angle)
          ctx.setTransform(cos, sin, -sin, cos, x * scale, y * scale)
          ctx.drawImage(image, letters.indexOf(char) * cell, row * cell, cell, cell, -cell / 2, -cell / 2, cell, cell)
        }
      }
      if (mark) {
        ctx.setTransform(scale, 0, 0, scale, 0, 0)
        drawMark(ctx, mark, size, path.difficulty)
      }
    }
  }

  // Returns true while names are still fading or waiting to settle.
  function update(now: number, moved: boolean, options: {
    camera: THREE.PerspectiveCamera; width: number; height: number; size: number
    visible: boolean; selected: string; still: boolean; obstacles: () => Box[]
  }) {
    let { camera, width, height, visible, selected, still } = options
    if (moved) dirty = true
    let elapsed = lastDraw ? Math.min(60, now - lastDraw) : 16
    let scale = Math.min(window.devicePixelRatio || 1, 2)
    if (canvas.width !== Math.round(width * scale) || canvas.height !== Math.round(height * scale)) {
      canvas.width = Math.round(width * scale)
      canvas.height = Math.round(height * scale)
      dirty = true
    }
    let view: NameView = {
      matrix: new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements,
      width, height, size: options.size, selected, obstacles: [],
      advance: char => widths.get(char) ?? 0.5,
      hidden: (x, y, z) => grid.hidden(camera.position, point.set(x, y, z)),
    }
    if (!visible) {
      for (let mark of marks) mark.leaving = true
    } else if (dirty && (!moved || now - settled > 400)) {
      // Choose again now and then while moving, and once at rest.
      view.obstacles = options.obstacles()
      let next = placeNames(paths, view, marks.filter(m => !m.leaving).map(m => m.now))
      let chosen = new Map(next.map(p => [p.path, p]))
      for (let mark of marks) {
        let placement = chosen.get(mark.now.path)
        // A name that has to jump along its run fades out and back in.
        let jumped = placement && Math.abs(placement.at - mark.now.at) > 0.01
        mark.leaving = mark.leaving || !placement || !!jumped
        if (placement && !mark.leaving) {
          mark.now = placement
          chosen.delete(placement.path)
        }
      }
      for (let placement of chosen.values()) marks.push({ now: placement, alpha: still ? 1 : 0, leaving: false })
      settled = now
      dirty = moved
    } else if (moved) {
      for (let mark of marks) {
        let placement = follow(mark.now, view)
        if (placement) mark.now = placement
        else mark.leaving = true
      }
    }
    if (moved) {
      // Fading names still have to track the mountain beneath them.
      for (let mark of marks) if (mark.leaving) mark.now = follow(mark.now, view) ?? mark.now
    }
    let fading = false
    for (let mark of marks) {
      let goal = mark.leaving ? 0 : 1
      mark.alpha = still ? goal : mark.alpha + Math.sign(goal - mark.alpha) * Math.min(Math.abs(goal - mark.alpha), elapsed / (mark.leaving ? 130 : 240))
      if (mark.alpha !== goal) fading = true
    }
    marks = marks.filter(m => m.alpha > 0 || !m.leaving)
    draw(scale, selected)
    let busy = fading || dirty
    lastDraw = busy ? now : 0
    return busy
  }

  return { update, measure, font: FONT.replace('{}', '12') }
}
