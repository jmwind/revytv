// Index zero is the one-day outlook. A missing forecast is different from 0 cm.
export interface SnowDay {
  date: string
  actual: number | null
  changes?: (string | null)[]
  forecasts: (number | null)[]
}

export const LEADS = [1, 2, 3, 4, 5, 6, 7, 8]
export const VIEWS = ['Calendar', 'Snowfall', 'Difference'] as const

export function difference(day: SnowDay, lead: number) {
  let forecast = day.forecasts[lead - 1]
  return day.actual == null || forecast == null ? null : day.actual - forecast
}

export function resultText(diff: number | null) {
  if (diff == null) return 'No comparison'
  if (!diff) return 'Exactly as forecast'
  return Math.abs(diff) + ' cm ' + (diff > 0 ? 'more' : 'less') + ' than forecast'
}

export function score(days: SnowDay[], lead: number) {
  let errors = days.map(day => difference(day, lead)).filter(n => n != null)
  let n = errors.length
  let absolute = errors.reduce((sum, x) => sum + Math.abs(x), 0)
  let bias = errors.reduce((sum, x) => sum - x, 0)
  return {
    n,
    miss: n ? absolute / n : null,
    bias: n ? bias / n : null,
    close: n ? Math.round(100 * errors.filter(x => Math.abs(x) <= 2).length / n) : null,
  }
}

// Compare like with like. Short forecasts cover more dates than early ones.
export function leadComparison(days: SnowDay[]) {
  let common = days.filter(day => day.actual != null && LEADS.every(l => day.forecasts[l - 1] != null))
  let misses = LEADS.map(lead => score(common, lead).miss)
  return { n: common.length, misses }
}

export function signedSnow(delta: number | null) {
  if (delta == null) return '—'
  return delta > 0 ? '+' + delta : delta < 0 ? '−' + Math.abs(delta) : '0'
}

const shortDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })

export function forecastDate(day: SnowDay, lead: number) {
  let cutoff = new Date(day.date)
  cutoff.setUTCDate(cutoff.getUTCDate() - lead)
  return shortDate.format(cutoff)
}

export function leadExample(day: SnowDay, lead: number) {
  let cutoff = lead === 1 ? 'before 3 pm on ' : 'by the end of '
  let target = shortDate.format(new Date(day.date))
  if (day.forecasts[lead - 1] == null) return 'No forecast for ' + target + ' on file ' + cutoff + forecastDate(day, lead) + '.'
  return target + ' snow vs. forecast saved ' + cutoff + forecastDate(day, lead) + '.'
}

export function metrics(days: SnowDay[], lead: number, seasons?: number) {
  let { n, miss, close, bias } = score(days, lead)
  let more = 0, less = 0
  for (let day of days) {
    let diff = difference(day, lead)
    if (diff == null) continue
    if (diff > 0) more++
    if (diff < 0) less++
  }
  let count = (value: number) => n ? value === 1 ? 'day' : 'days' : ''
  let exact = n - more - less
  let stats = [
    ['Average error', miss?.toFixed(1) ?? '—', n ? 'cm' : '', 'How far off, either way'],
    ['More snow', n ? more : '—', count(more), 'Forecast too low'],
    ['Less snow', n ? less : '—', count(less), 'Forecast too high'],
    ['Exact match', n ? exact : '—', count(exact), 'Reported as forecast'],
  ] as const
  let summary = seasons == null ? n + ' of ' + days.length + ' days compared'
    : seasons + (seasons === 1 ? ' season' : ' seasons') + ' · ' + n + (n === 1 ? ' day' : ' days') + ' compared'
  if (n) summary += ' · ' + close + '% within 2 cm'
  let tendency = bias == null ? '' : Math.abs(bias) < 0.05 ? 'Forecasts and reports averaged the same amount.'
    : 'Forecasts averaged ' + Math.abs(bias).toFixed(1) + ' cm ' + (bias > 0 ? 'above' : 'below') + ' reported snow.'
  return { stats, summary, tendency }
}

export function dayReadout(day: SnowDay, lead: number) {
  let fc = day.forecasts[lead - 1]
  let value = (n: number | null | undefined) => n == null ? '—' : n + ' cm'
  return 'Forecast ' + value(fc) + '  ·  Reported ' + value(day.actual)
}

export function dayLabel(day: SnowDay, lead: number) {
  let cm = (n: number | null | undefined) => n == null ? 'unavailable' : n + ' cm'
  return [day.date, 'reported ' + cm(day.actual), lead + '-day forecast ' + cm(day.forecasts[lead - 1]),
    resultText(difference(day, lead))].join(', ')
}

// Keep the scale stable while switching lead times. The SVG spans one unit
// per date, with the line broken anywhere a forecast is missing.
export function plot(days: SnowDay[], lead: number) {
  let peak = Math.max(0, ...days.flatMap(d => [d.actual ?? 0, ...d.forecasts.map(v => v ?? 0)]))
  let step = [1, 2, 5, 10, 15, 20, 25, 50].find(n => n * 4 >= peak) ?? Math.ceil(peak / 4)
  let max = step * 4
  let worst = Math.max(0, ...days.flatMap(day => LEADS.map(l => Math.abs(difference(day, l) ?? 0))))
  let limit = 2 * ([1, 2, 5, 10, 15, 20, 25, 50].find(n => n * 2 >= worst) ?? Math.ceil(worst / 2))
  let path = ''
  let bars = days.map((day, i) => {
    let forecast = day.forecasts[lead - 1] ?? null
    let delta = difference(day, lead)
    if (forecast != null) {
      path += (days[i - 1]?.forecasts[lead - 1] == null ? 'M' : 'L') + (i + 0.5) + ' ' + (max - forecast)
    }
    return {
      forecast, delta,
      label: dayLabel(day, lead),
      height: (day.actual ?? 0) / max * 100 + '%',
      point: (forecast ?? 0) / max * 100 + '%',
      error: Math.abs(delta ?? 0) / limit * 50 + '%',
    }
  })
  return { max, limit, path, bars }
}
