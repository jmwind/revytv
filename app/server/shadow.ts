import { formatDate, snowReportDate } from './forecast-dates.ts'
import { shiftDate } from './forecast-totals.ts'

export const hour = 3600000
export const models = ['gem_hrdps_west', 'gem_hrdps_continental', 'ecmwf_ifs'] as const
type Model = typeof models[number]
type Cell = [latitude: number, longitude: number, grid: number]
// Dec 15 2026 12Z Single Runs probe. Never follow a silently moved grid.
const cells: Record<Model, Cell[]> = {
  gem_hrdps_west: [[50.968357,-118.10693,1876], [50.970543,-118.13864,1300], [50.97459,-118.0802,1626], [50.961166,-118.17877,505]],
  gem_hrdps_continental: [[50.9621,-118.111176,1495], [50.983482,-118.14856,919], [50.96318,-118.07553,1749], [50.959908,-118.182434,599]],
  ecmwf_ifs: [[50.931458,-118.125,1223], [50.931458,-118.125,1223], [51.001755,-118.01431,1431], [51.001755,-118.17532,1140]],
}
const points = [
  ['centre', 50.97325, -118.10296, 1950], ['west', 50.97325, -118.13296, 1950],
  ['east', 50.97325, -118.07296, 1950], ['airport', 50.95822, -118.17628, 444],
] as const
const units = { snowfall: 'cm', precipitation: 'mm', temperature_2m: '°C', wind_speed_700hPa: 'km/h', wind_direction_700hPa: '°' }
type Field = keyof typeof units
export type Arm = ReturnType<typeof arms>[number]

export function arms(target: string) {
  let run = shiftDate(target, -1) + 'T12:00'
  let open = Date.parse(run + 'Z') + 10 * hour
  if (snowReportDate(new Date(open - 1)) !== formatDate(new Date(open)) || snowReportDate(new Date(open)) !== target) {
    throw new Error('Unexpected reset')
  }
  return models.flatMap(model => (['land', 'nearest'] as const).map(selector => {
    let land = selector === 'land'
    let sites = points.flatMap(([name, lat, lon, height], i) => {
      if (land && i !== 0 && i !== 3) return []
      let cell = cells[model][land && !i && model !== models[0] ? 2 : i]!
      // IFS west aliases centre. Do not count it as another independent site.
      let names = !land && model === models[2] && !i ? ['centre', 'west'] : [name]
      let alias = !land && model === models[2] && i === 1
      let site = { alias, names, lat, lon, height: land ? height : null, cell }
      return land || alias ? [site] : [site, { ...site, lat: cell[0], lon: cell[1], height }]
    })
    let request = {
      latitude: sites.map(s => s.lat).join(), longitude: sites.map(s => s.lon).join(),
      elevation: sites.map(s => s.height ?? 'nan').join(), cell_selection: selector,
      run, hourly: Object.keys(units).join(), forecast_days: '2', models: model, timezone: 'GMT',
    }
    let key = `shadow:v1:production:${target}:${run}:${model}:${selector}`
    return { target, run, open, model, selector, sites, request, key }
  }))
}

export function decode(arm: Arm, response: unknown, received: number) {
  let { run, target, request, sites, open } = arm
  if (received < open - 1.75 * hour || received >= open || !Array.isArray(response) || response.length !== sites.length) throw new Error('Invalid batch')
  let times = Array.from({ length: 24 }, (_, i) => new Date(open + (i + 1) * hour).toISOString().slice(0, 16))
  let readings = sites.map((site, i) => {
    let p = response[i]
    let [lat, lon, grid] = site.cell
    if ((p.location_id ?? 0) !== i || p.utc_offset_seconds !== 0 || p.timezone !== 'GMT' ||
        p.latitude !== lat || p.longitude !== lon || p.elevation !== (site.height ?? grid) ||
        p.hourly_units.time !== 'iso8601' || p.hourly.time[0] !== run ||
        times.some((t, j) => p.hourly.time[j + 11] !== t)) throw new Error('Invalid coordinates or hours')
    function series(field: Field, min = 0, max = Infinity): number[] | null {
      let values = p.hourly[field]
      if (p.hourly_units[field] !== units[field] || !Array.isArray(values)) return null
      let slice = values.slice(11, 35)
      return slice.length === 24 && slice.every(n => Number.isFinite(n) && n >= min && n <= max) ? slice : null
    }
    let snow = series('snowfall'), water = series('precipitation'), temp = series('temperature_2m', -Infinity)
    if (!snow || !water || !temp) throw new Error('Invalid core fields')
    let speed = series('wind_speed_700hPa'), direction = series('wind_direction_700hPa', 0, 360)
    return { ...site, snow, water, temp, wind: speed && direction ? { speed, direction } : null }
  })
  return { schema: 1, target, request, receivedAt: new Date(received).toISOString(), units, times, readings: readings.filter(p => !p.alias) }
}
export type Receipt = ReturnType<typeof decode>
