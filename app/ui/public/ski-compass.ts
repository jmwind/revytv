import { SKI_RUNS, RESORT_LIFTS, LANDMARKS, ZONE_COORDS } from './mackenzie-terrain.ts'
import { nearestRun } from './terrain-trails.ts'
import { latLonToXZ } from './terrain-data.ts'
import { east, south } from './ski-free.ts'
import type { Rider } from './ski-course.ts'

export function overhead(photo: CanvasImageSource) {
  let tile = document.createElement('canvas')
  let size = (tile.width = tile.height = 1024)
  let ctx = tile.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(photo, 0, 0, size, size)
  function point(lat: number, lon: number) {
    let [x, z] = latLonToXZ(lat, lon)
    return { x: (0.5 + (x * 500) / east) * size, y: (0.5 + (z * 500) / south) * size }
  }
  function line(pts: [number, number][], color: string, width: number) {
    ctx.beginPath()
    for (let pair of pts) {
      let p = point(...pair)
      ctx.lineTo(p.x, p.y)
    }
    ctx.lineWidth = width
    ctx.strokeStyle = color
    ctx.stroke()
  }
  ctx.lineCap = ctx.lineJoin = 'round'
  // Lightness of the original winter photo separates snow from trees.
  // Clear mapped pistes before sampling so glades retain their cover.
  for (let r of SKI_RUNS) if (!r.g) line(r.p, 'white', 4)
  let mask = ctx.getImageData(0, 0, size, size).data
  function cover(x: number, z: number) {
    let col = Math.floor(((x / east + 1) * size) / 2),
      row = Math.floor(((z / south + 1) * size) / 2)
    if (col < 0 || col >= size || row < 0 || row >= size) return 0
    let green = mask[4 * (row * size + col) + 1] ?? 255
    return Math.max(0, Math.min(1, (162 - green) / 80))
  }
  ctx.fillStyle = 'rgba(13,34,54,.28)'
  ctx.fillRect(0, 0, size, size)
  for (let r of SKI_RUNS) line(r.p, 'rgba(225,250,255,.83)', 1.6)
  for (let lift of RESORT_LIFTS) {
    line(lift.points, '#172939', 5)
    line(lift.points, '#ffcf5a', 2.8)
    for (let pt of lift.points) {
      let pos = point(...pt)
      ctx.fillStyle = '#ffcf5a'
      ctx.fillRect(pos.x - 4, pos.y - 4, 8, 8)
    }
  }
  let labels = [
    ...LANDMARKS,
    ...Object.entries(ZONE_COORDS).map(([name, coord]) => ({ name, ...coord })),
  ].map((l) => ({
    ...point(l.lat, l.lon),
    name: l.name.replace('Mt. Mackenzie', 'Summit').replace(' Top', ''),
  }))
  let area = ''
  let prev = -1,
    lastX = NaN,
    lastZ = NaN
  let trail = new Path2D()
  function draw(canvas: HTMLCanvasElement, p: Rider, wide: boolean, force = false) {
    if (!force && p.time - prev < 0.1) return area
    prev = p.time
    let g = canvas.getContext('2d')!
    let span = wide ? size : 160,
      scale = (canvas.width - 48) / span
    let x = ((p.x / east + 1) * size) / 2,
      y = ((p.z / south + 1) * size) / 2
    let left = Math.max(0, Math.min(size - span, x - span / 2))
    let top = Math.max(0, Math.min(size - span, y - span / 2))
    if (Number.isNaN(lastX) || Math.hypot(x - lastX, y - lastZ) > 0.6) {
      trail.lineTo(x, y)
      lastX = x
      lastZ = y
    }
    left -= 24 / scale
    top -= 24 / scale
    g.fillStyle = '#142a3b'
    g.fillRect(0, 0, canvas.width, canvas.height)
    g.drawImage(
      tile,
      left,
      top,
      canvas.width / scale,
      canvas.height / scale,
      0,
      0,
      canvas.width,
      canvas.height,
    )
    g.save()
    g.scale(scale, scale)
    g.translate(-left, -top)
    g.lineCap = g.lineJoin = 'round'
    g.strokeStyle = '#172939'
    g.lineWidth = 9 / scale
    g.stroke(trail)
    g.strokeStyle = '#53edff'
    g.lineWidth = 6 / scale
    g.stroke(trail)
    g.restore()
    let px = (x - left) * scale,
      py = (y - top) * scale
    g.font = 'bold 28px system-ui'
    g.textAlign = 'center'
    g.lineJoin = 'round'
    g.fillStyle = 'white'
    g.strokeStyle = '#122637'
    g.lineWidth = 6
    let used: [number, number, number][] = []
    function label(name: string, u: number, v: number) {
      let w = g.measureText(name).width / 2
      if (
        u - w < 5 ||
        u + w > canvas.width - 5 ||
        v < 24 ||
        v > canvas.height - 10 ||
        used.some(([a, b, r]) => Math.abs(a - u) < r + w + 8 && Math.abs(b - v) < 30)
      )
        return
      used.push([u, v, w])
      g.strokeText(name, u, v)
      g.fillText(name, u, v)
    }
    label('N', canvas.width / 2, 33)
    used.push([px, py, 27], [px, py + 20, 27])
    let nearest = Infinity,
      zone = ''
    for (let l of labels) {
      label(l.name, (l.x - left) * scale, (l.y - top) * scale)
      let d = Math.hypot(x - l.x, y - l.y)
      if (d < nearest) {
        nearest = d
        zone = l.name
      }
    }
    area = wide
      ? 'Mt. Mackenzie'
      : nearestRun(p.x / 1000, p.z / 1000).split(' · ')[0] || (nearest < 128 ? zone : 'Nearby')
    g.save()
    g.translate(px, py)
    g.rotate(p.heading)
    g.beginPath()
    g.moveTo(0, -22)
    g.lineTo(16, 17)
    g.lineTo(0, 10)
    g.lineTo(-16, 17)
    g.closePath()
    g.strokeStyle = 'white'
    g.lineWidth = 7
    g.stroke()
    g.fillStyle = '#ed381d'
    g.fill()
    g.restore()
    return area
  }
  function reset() {
    trail = new Path2D()
    lastX = lastZ = NaN
    prev = -1
    area = ''
  }
  return { cover, draw, reset }
}
