import { clamp, fitBox, type Box, type Layer } from './tv-layout.ts'

// Snap edges and centres to the screen and to visible neighbours. The tolerance
// stays five pointer pixels regardless of how much the TV has been scaled.
function snap(position: number, size: number, targets: number[], tolerance: number) {
  let offset = 0
  let guide: number | undefined
  for (let point of [position, position + size / 2, position + size]) {
    for (let target of targets) {
      if (Math.abs(target - point) >= tolerance) continue
      offset = target - point
      tolerance = Math.abs(offset)
      guide = target
    }
  }
  return { value: position + offset, guide }
}

export function dragBox(start: Layer, grip: string, dx: number, dy: number, others: Layer[], width: number, height: number) {
  if (grip) {
    let { w, h, x, y } = start
    let left = grip.includes('w')
    let top = grip.includes('n')
    let min = fitBox({ x, y, w: 0, h: 0 }, start.id)
    let nextW = clamp(w + (left ? -dx : dx), min.w, left ? x + w : 100 - x)
    let nextH = clamp(h + (top ? -dy : dy), min.h, top ? y + h : 100 - y)
    return { box: fitBox({
      x: left ? x + w - nextW : x, y: top ? y + h - nextH : y, w: nextW, h: nextH,
    }, start.id) }
  }
  let xs = [0, 50, 100]
  let ys = [0, 50, 100]
  for (let l of others) {
    if (!l.visible || l.id === start.id) continue
    xs.push(l.x, l.x + l.w / 2, l.x + l.w)
    ys.push(l.y, l.y + l.h / 2, l.y + l.h)
  }
  let x = snap(clamp(start.x + dx, 0, 100 - start.w), start.w, xs, 500 / width)
  let y = snap(clamp(start.y + dy, 0, 100 - start.h), start.h, ys, 500 / height)
  return { box: fitBox({ ...start, x: x.value, y: y.value }, start.id), vertical: x.guide, horizontal: y.guide }
}

export function fitStage(width: number, height: number, area: Pick<DOMRect, 'x' | 'y' | 'width' | 'height'>) {
  let scale = Math.min(area.width / width, area.height / height)
  return {
    x: area.x + (area.width - width * scale) / 2,
    y: area.y + (area.height - height * scale) / 2,
    w: width * scale, h: height * scale, scale,
  }
}

export function nudge(layer: Layer, key: string, step: number): Box {
  let dx = key === 'ArrowLeft' ? -step : key === 'ArrowRight' ? step : 0
  let dy = key === 'ArrowUp' ? -step : key === 'ArrowDown' ? step : 0
  return fitBox({ ...layer, x: layer.x + dx, y: layer.y + dy }, layer.id)
}
