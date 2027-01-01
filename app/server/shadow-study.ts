import { snapshots } from './accuracy.ts'
import { shiftDate } from './forecast-totals.ts'
import { snowReportDate } from './forecast-dates.ts'
import { arms, hour, type Receipt } from './shadow.ts'
import { delivery, jobKey, slot, targetFor, type Attempt } from './shadow-job.ts'
import type { KeyValueStore } from './storage.ts'
import type { ForecastRecord, NewSnowRecord, ReportCheck } from './snow-report.ts'
import type { Row } from './shadow-score.ts'

function dateMs(date: string) {
  let ms = Date.parse(date)
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== date) throw new Error('Expected YYYY-MM-DD')
  return ms
}

// This read path deliberately cannot load either predictions or observations.
export async function reliability(store: Pick<KeyValueStore, 'getMany'>, firstSlot: string, now = Date.now()) {
  dateMs(firstSlot)
  let days = Array.from({ length: 14 }, (_, i) => slot(shiftDate(firstSlot, i))).filter(t => t + 1.75 * hour <= now)
  let panels = days.map(t => arms(targetFor(t)))
  let jobs = await store.getMany<{ start: number }>(days.map(t => jobKey(t, false)))
  let missingJobs = days.filter(t => !jobs[jobKey(t, false)]).map(t => new Date(t).toISOString())
  let records = await store.getMany<Attempt>(panels.flat().flatMap(a => [delivery(a, false), delivery(a, true)]))
  let counts: Record<string, number> = {}
  let receipts = panels.map((panel, i) => panel.map(a => {
    let key = `${a.model}:${a.selector}`
    let attempts = [records[delivery(a, false)], records[delivery(a, true)]]
    let success = attempts.find(m => m?.status === 'saved' && m.receivedAt && Date.parse(m.receivedAt) >= days[i]! && Date.parse(m.receivedAt) < a.open)
    counts[key] = (counts[key] ?? 0) + Number(!!success)
    return { target: a.target, key, attempts, latencySeconds: success ? (Date.parse(success.receivedAt!) - days[i]!) / 1000 : null }
  }))
  return { days: days.length, missingJobs, counts, pass: days.length === 14 && Object.values(counts).every(n => n >= 13), receipts }
}

const valid = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0
const time = (c: ReportCheck) => Date.parse(c.checkedAt)

export function match(date: string, checks: ReportCheck[], high?: NewSnowRecord) {
  let close = dateMs(date) + 22 * hour, open = close - 24 * hour
  let ordered = checks.filter(c => Number.isFinite(time(c))).sort((a, b) => time(a) - time(b))
  function lead(cutoff: number) {
    let last = ordered.findLast(c => time(c) < cutoff)
    let age = last ? (cutoff - time(last)) / 60000 : null
    let matches = last?.periods.filter(p => p.key === date) ?? []
    let p = matches[0]
    let reason = !last ? 'missing' : age! > 30 ? 'stale'
      : ordered.some(c => time(c) === time(last) && JSON.stringify(c.periods) !== JSON.stringify(last.periods)) ? 'tie'
      : matches.length !== 1 ? 'coverage' : p!.status !== 'numeric' ? p!.status : !valid(p!.amount) ? 'invalid' : null
    return { age, reason, amount: reason ? null : p!.amount }
  }
  let before = ordered.filter(c => time(c) < open && time(c) >= open - hour / 2)
  let window = ordered.filter(c => time(c) >= open && time(c) < close)
  let readings = window.filter(c => valid(c.newSnow))
  let first = readings[0], last = readings.at(-1)
  let previous = before.findLast(c => valid(c.newSnow))
  let flags: string[] = []
  let age = last ? (close - time(last)) / 60000 : null
  let actual = last?.newSnow ?? null
  let peak = high?.date === date && valid(high.newSnow) && Number.isFinite(Date.parse(high.recordedAt)) &&
    snowReportDate(new Date(high.recordedAt)) === date ? high.newSnow : null
  let nearby = before.concat(window)
  if (nearby.some((c, i) => i && time(c) === time(nearby[i - 1]!) && c.newSnow !== nearby[i - 1]!.newSnow)) {
    flags.push('tie')
    actual = null
  }
  if (age == null || age > 30) flags.push('close')
  if (last && time(window.at(-1)!) > time(last)) flags.push('later-null')
  if (!previous || !first || time(first) > open + hour / 2) flags.push('opening')
  if (first?.newSnow && first.newSnow === previous?.newSnow) flags.push('carry')
  if (readings.some((c, i) => i && c.newSnow! < readings[i - 1]!.newSnow!)) flags.push('decrease')
  if (readings.some((c, i) => time(c) - (i ? time(readings[i - 1]!) : open) > 2 * hour)) flags.push('gap')
  if (peak == null || actual !== peak) flags.push('peak')
  return { actual, age, peak, peakAt: high?.recordedAt, flags, lead1: lead(open), lead2: lead(open - 15 * hour) }
}

export type AirportHour = { CLIMATE_IDENTIFIER: string, UTC_DATE: string, PRECIP_AMOUNT: number | null, PRECIP_AMOUNT_FLAG: string | null, FLAG: string | null }
export function airportWater(date: string, hours: AirportHour[]) {
  let total = 0
  for (let i = -1; i <= 22; i++) {
    let stamp = new Date(dateMs(date) + i * hour).toISOString().slice(0, 19)
    let rows = hours.filter(h => h.CLIMATE_IDENTIFIER === '1176755' && h.UTC_DATE.replace(/Z$/, '') === stamp)
    let p = rows[0]
    if (!p || rows.length !== 1 || p.FLAG !== null || p.PRECIP_AMOUNT_FLAG !== null || !valid(p.PRECIP_AMOUNT)) return null
    total += p.PRECIP_AMOUNT
  }
  return total
}

const sum = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) * 1000) / 1000
function diagnostics(record: Receipt) {
  return record.readings.map(site => {
    let wind = site.wind
    let vector = (fn: (n: number) => number) => wind && -sum(wind.speed.map((v, i) => v * fn(wind.direction[i]! * Math.PI / 180))) / 24
    return { sites: site.names, height: site.height, cm: sum(site.snow), mm: sum(site.water),
      eastKmh: vector(Math.sin), northKmh: vector(Math.cos) }
  })
}

export async function studyRows(store: Pick<KeyValueStore, 'getMany' | 'members'>, start: string, end: string, airport: AirportHour[], now = Date.now()) {
  // First read is D-2. Leave even the March 1 checkpoint outside this command.
  if (dateMs(start) < dateMs('2027-03-04') || dateMs(end) < dateMs(start) || dateMs(end) + 31 * hour > now) {
    throw new Error('Only closed post-checkpoint days allowed')
  }
  let result = []
  let checks: ReportCheck[] = []
  for (let date = shiftDate(start, -2); date <= end; date = shiftDate(date, 1)) {
    let set = await store.members<ReportCheck>(`report-checks:v1:${date}`)
    checks = checks.filter(c => time(c) >= dateMs(date) - 50 * hour).concat(set)
    if (date < start) continue
    let panel = arms(date)
    let records = await store.getMany<Receipt | ForecastRecord | NewSnowRecord>([...panel.map(a => a.key), 'newsnow:' + date, 'forecast:' + date])
    let obs = match(date, checks, records['newsnow:' + date] as NewSnowRecord | undefined)
    let history = records['forecast:' + date] as ForecastRecord | undefined
    let audit = snapshots(date, shiftDate(date, 1), history?.date === date ? history : undefined)[0] ?? null
    let airportMm = airportWater(date, airport)
    let panelData = panel.map(a => {
      let record = records[a.key] as Receipt | undefined
      if (!record || record.schema !== 1 || record.target !== date || record.request.run !== a.run ||
          !(Date.parse(record.receivedAt) < a.open)) return null
      let sites = diagnostics(record)
      let control = sites.find(p => p.sites.includes('airport'))!
      return { model: a.model, selector: a.selector, sites, airportErrorMm: airportMm == null ? null : control.mm - airportMm }
    })
    let land = (model: string) => panelData.find(p => p?.model === model && p.selector === 'land')?.sites[0]?.cm ?? null
    let west = land('gem_hrdps_west'), continental = land('gem_hrdps_continental'), ifs = land('ecmwf_ifs')
    let forecasts = { audit, lead1: obs.lead1.amount, lead2: obs.lead2.amount, five: 5,
      west, continental, ifs, ifs10: ifs == null ? null : ifs / 0.7, fallback: west ?? continental ?? audit }
    let row: Row = { date, ...obs, forecasts }
    result.push({ ...row, panelData, airportMm })
  }
  return result
}
