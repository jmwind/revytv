import { clamp, fitBox, type Box, type Layer, type Layout } from './tv-layout.ts'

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

// [left, top, width, height] in screen percentages. Omitted cameras and
// tickers retain a usable box so the Layers panel can turn them back on.
type Frame = [number, number, number, number]

interface Composition {
  name: string
  cameras: Record<string, Frame>
  summary: Frame
  weather: Frame
  ticker?: Frame
  periods: number
  rows?: number
  compact?: boolean
  fade?: boolean
}

const bottom: Frame = [0, 93, 100, 7]
const compositions: Composition[] = [
  {
    name: 'Cinema', cameras: {},
    summary: [19, 20, 62, 44], weather: [0, 81, 100, 19],
    periods: 5, compact: true, fade: true,
  },
  {
    name: 'Twin peaks', cameras: { kpmc: [2, 4, 27, 27], ripper: [71, 4, 27, 27] },
    summary: [28, 33, 44, 31], weather: [12, 67, 76, 23], ticker: bottom,
    periods: 6,
  },
  {
    name: 'Skyline', cameras: {
      gnorm: [1, 2, 23.7, 24], kpmc: [25.7, 2, 23.7, 24],
      ripper: [50.4, 2, 23.7, 24], pvwk: [75.1, 2, 23.7, 24],
    },
    summary: [29, 29, 42, 31], weather: [0, 63, 100, 30], ticker: bottom,
    periods: 8, fade: true,
  },
  {
    name: 'Gnorm', cameras: { gnorm: [2, 4, 42, 42], kpmc: [2, 48, 20, 20], pvwk: [24, 48, 20, 20] },
    summary: [49, 15, 46, 39], weather: [2, 71, 96, 26],
    periods: 8,
  },
  {
    name: 'Side stack', cameras: { kpmc: [73, 2, 25, 25], ripper: [73, 29, 25, 25], pvwk: [73, 56, 25, 25] },
    summary: [10, 16, 53, 32], weather: [2, 56, 69, 25], ticker: [0, 85, 100, 15],
    periods: 5, compact: true,
  },
  {
    name: 'Classic Small', cameras: {
      gnorm: [5.5, 54, 21.5, 21.5], kpmc: [28, 54, 21.5, 21.5],
      ripper: [50.5, 54, 21.5, 21.5], pvwk: [73, 54, 21.5, 21.5],
    },
    summary: [30, 12, 40, 30], weather: [0, 77, 100, 17.5], ticker: [0, 94.5, 100, 5.5],
    periods: 10, compact: true, fade: true,
  },
  {
    name: 'Camera wall', cameras: {
      gnorm: [1, 2, 35, 44], kpmc: [37, 2, 35, 44],
      ripper: [1, 47, 35, 44], pvwk: [37, 47, 35, 44],
    },
    summary: [73, 3, 26, 21], weather: [73, 26, 26, 65], ticker: bottom,
    periods: 6, rows: 3, compact: true,
  },
]

export function layoutPresets(defaults: Layout) {
  let presets = compositions.map(({ name, cameras, summary, weather, ticker, periods, rows, compact, fade }) => {
    let boxes: Record<string, Frame | undefined> = { ...cameras, summary, forecast: weather, ticker }
    let layers = defaults.layers.map(layer => {
      let frame = boxes[layer.id]
      if (!frame) return { ...layer, visible: false }
      let [x, y, w, h] = frame
      return { ...layer, x, y, w, h }
    })
    let forecast: Layout['forecast'] = {
      ...defaults.forecast, periods, rows: rows ?? 1, style: fade ? 'Fade' : 'Panel',
      trends: !compact, freezing: !compact, quote: !compact,
    }
    return { name, layout: { ...defaults, layers, forecast } }
  })
  return [{ name: 'Classic', layout: defaults }, ...presets]
}
