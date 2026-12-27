// Percentages refer to the whole screen, including when the editor scales it down.
export interface Box {
  x: number
  y: number
  w: number
  h: number
}

export interface Layer extends Box {
  id: string
  visible: boolean
  label: boolean
  opacity: number
  radius: number
}

export const TICKER_FIELDS = ['Alpine', 'Sky', 'Wind', 'New snow', 'Last hour', '24 h', '48 h', '7 days', 'Base', 'Season']

export interface Layout {
  layers: Layer[]
  forecast: {
    style: 'Fade' | 'Panel' | 'Clear'
    periods: number
    rows: number
    icons: boolean
    trends: boolean
    freezing: boolean
    color: boolean
    quote: boolean
  }
  ticker: { fields: string[]; seconds: number; shade: number }
}

export const LAYOUT_KEY = 'truflake-tv-layout-v1'

export function defaultLayout(cams: { id: string }[], summer: boolean, aspect = 16 / 9): Layout {
  let layer = (id: string, x: number, y: number, w: number, h: number): Layer =>
    ({ id, x, y, w, h, visible: true, label: true, opacity: 100, radius: 0 })
  let w = summer ? 28 : 22
  let h = Math.min(32, Math.round(w * aspect * 9 / 16 * 10) / 10)
  // Six slots below the summary, two above each camera column. Leave room for the TV menu.
  let stats = TICKER_FIELDS.map((field, i) => {
    let id = 'stat:' + field
    let x = i < 6 ? 25 + i * 8.4 : i < 8 ? 1.3 + (i - 6) * 11.2 : 76 + (i - 8) * 8.5
    let box = i < 6 ? layer(id, x, 56, 8, 12) : layer(id, x, 1, i < 8 ? 10.8 : 8, Math.min(12, 39 - h))
    return { ...box, visible: false }
  })
  return {
    layers: [
      layer('summary', 30, 25, 40, 30),
      ...cams.map(({ id }, i) => layer(id, i < 2 ? 1.3 : 98.7 - w, i % 2 ? 43 : 41 - h, w, h)),
      layer('forecast', 0, 70, 100, summer ? 29 : 24.5),
      { ...layer('synopsis', 25, 2, 50, 21), visible: !summer },
      ...stats,
      layer('ticker', 0, 94.5, 100, 5.5),
    ],
    forecast: { style: 'Fade', periods: 10, rows: 1, icons: true, trends: true, freezing: true, color: true, quote: true },
    ticker: { fields: TICKER_FIELDS, seconds: 60, shade: 90 },
  }
}

export function clamp(value: number, min: number, max: number) {
  return Math.round(Math.max(min, Math.min(value, max)) * 10) / 10
}

export function fitBox(box: Box, id: string): Box {
  let w = clamp(box.w, id === 'forecast' ? 22 : 8, 100)
  let h = clamp(box.h, id === 'ticker' ? 3 : 7, 100)
  return { x: clamp(box.x, 0, 100 - w), y: clamp(box.y, 0, 100 - h), w, h }
}

export function boxStyle(box: Box) {
  return { left: box.x + '%', top: box.y + '%', width: box.w + '%', height: box.h + '%' }
}

export function updateLayer(layout: Layout, id: string, patch: Partial<Layer>): Layout {
  return { ...layout, layers: layout.layers.map(layer => {
    if (layer.id !== id) return layer
    let next = { ...layer, ...patch }
    return { ...next, ...fitBox(next, id) }
  }) }
}

export function readLayout(defaults: Layout): Layout {
  try {
    let saved = localStorage.getItem(LAYOUT_KEY)
    if (!saved) return localStorage.getItem('truflake-tv-ticker') === 'hidden'
      ? updateLayer(defaults, 'ticker', { visible: false }) : defaults

    return parseLayout(JSON.parse(saved), defaults) ?? defaults
  } catch {
    return defaults
  }
}

// Check a layout from storage or another browser, keeping only known fields.
export function parseLayout(value: unknown, defaults: Layout): Layout | null {
  try {
    let { layers, forecast, ticker } = value as Layout
    if (!Array.isArray(layers)) return null
    // Older local layouts and TV codes predate the synopsis and standalone stats.
    // Preserve their stacking order and leave the new overlays switched off.
    let missing = defaults.layers.filter(d => !layers.some(l => l.id === d.id))
    if (missing.some(l => l.id !== 'synopsis' && !l.id.startsWith('stat:')) ||
      layers.length + missing.length !== defaults.layers.length) return null
    layers = [...layers, ...missing.map(l => ({ ...l, visible: false }))]
    let clean = layers.map((layer) => {
      if (![layer.x, layer.y, layer.w, layer.h, layer.opacity, layer.radius].every(Number.isFinite) ||
        typeof layer.visible !== 'boolean' || typeof layer.label !== 'boolean') throw Error('Invalid layer')
      let { id, visible, label } = layer
      return {
        id, visible, label, ...fitBox(layer, id),
        opacity: clamp(layer.opacity, 10, 100), radius: clamp(layer.radius, 0, 48),
      }
    })
    let { style, icons, trends, freezing, color, quote } = forecast
    if (!['Fade', 'Panel', 'Clear'].includes(style) || !Number.isInteger(forecast.periods) ||
      !Number.isInteger(forecast.rows) ||
      ![icons, trends, freezing, color, quote].every(v => typeof v === 'boolean') ||
      !Array.isArray(ticker.fields) || !Number.isFinite(ticker.shade) || !Number.isFinite(ticker.seconds)) return null
    let fields = TICKER_FIELDS.filter(field => ticker.fields.includes(field))
    if (!fields.length) return null
    return {
      layers: clean,
      forecast: {
        style, icons, trends, freezing, color, quote,
        periods: clamp(forecast.periods, 1, 10), rows: clamp(forecast.rows, 1, 4),
      },
      ticker: { fields, seconds: clamp(ticker.seconds, 10, 120), shade: clamp(ticker.shade, 0, 100) },
    }
  } catch {
    return null
  }
}

export function saveLayout(layout: Layout) {
  localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout))
}
