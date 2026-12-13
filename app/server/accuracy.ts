import { LEADS, VIEWS, type SnowDay } from '../ui/public/accuracy.ts'
import { formatDate, getLocalDate, snowReportDate } from './forecast-dates.ts'
import { shiftDate } from './forecast-totals.ts'
import type { ForecastRecord, NewSnowRecord } from './snow-report.ts'
import { storage, type KeyValueStore } from './storage.ts'

export function calendarPeriod(query: URLSearchParams, now = new Date()) {
  let today = formatDate(getLocalDate(now))
  let year = Number(query.get('year'))
  let month = Number(query.get('month'))
  let latest = today.slice(0, 7)
  let selected = query.get('date')
  // Retain old ?year= bookmarks. March is in ski season in past years.
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    month = year === Number(today.slice(0, 4)) ? Number(today.slice(5, 7)) : 3
  }
  let period = Number.isInteger(year) && year >= 1001 && year <= 9998
    ? year + '-' + String(month).padStart(2, '0') : null
  let start = period ? period + '-01' : shiftDate(today, -30)
  let end = period ? formatDate(new Date(Date.UTC(year, month, 0)))
    : shiftDate(today, -1)
  let lead = LEADS.find(n => n === Number(query.get('lead'))) ?? 1
  let view = VIEWS.find(name => name.toLowerCase() === query.get('view')) ?? VIEWS[0]
  return { start, end, today, period, latest, lead, view, selected }
}

export type CalendarPeriod = ReturnType<typeof calendarPeriod>

// Only whole-day weekday records describe future days. Same-day Today and
// Tonight records are partial periods and cannot be used to score a lead.
export function snapshots(date: string, today: string, record?: Pick<ForecastRecord, 'history'> & { _isMock?: boolean }) {
  let values = LEADS.map((): number | null => null)
  if (!record || record._isMock || !Array.isArray(record.history)) return values
  let times = LEADS.map(() => -Infinity)
  let target = Date.parse(date)
  for (let entry of record.history) {
    let seen = Date.parse(entry.firstSeen)
    if (!Number.isFinite(seen) || !Number.isFinite(entry.amount) || entry.amount < 0) continue
    let days = (target - getLocalDate(new Date(seen)).getTime()) / 86400000
    // Old records occasionally contain a repeated weekday from a week
    // outside the resort's forecast window. Never carry those forward.
    if (days < 1 || days > LEADS.length) continue
    // The final evening overlaps the next snow report. Freeze the one-day
    // forecast at the reset so it cannot benefit from snow already falling.
    if (days === 1 && snowReportDate(new Date(seen)) === date) continue
    if (seen > times[days - 1]!) {
      values[days - 1] = entry.amount
      times[days - 1] = seen
    }
  }
  // The archive only stores changes. Carry a known amount forward, never
  // backward from a later revision. Wait for the cutoff day to finish.
  for (let i = values.length - 1; i >= 0; i--) {
    if (shiftDate(date, -i - 1) >= today) values[i] = null
    else values[i] ??= values[i + 1] ?? null
  }
  return values
}

export async function loadAccuracy({ start, end, today }: CalendarPeriod, store: KeyValueStore = storage): Promise<SnowDay[]> {
  let dates: string[] = []
  for (let date = start; date <= end; date = shiftDate(date, 1)) dates.push(date)
  let keys = dates.flatMap(date => ['forecast:' + date, 'newsnow:' + date])
  let records = await store.getMany<ForecastRecord | NewSnowRecord>(keys)
  return dates.map(date => {
    let actual = records['newsnow:' + date]
    let forecast = records['forecast:' + date]
    // Legacy peaks were keyed at UTC midnight. A reading after the resort
    // reset cannot verify this date. Never reassign it or synthesize a zero.
    let reading = date < today && actual?.date === date && 'newSnow' in actual
      && Number.isFinite(actual.newSnow) && actual.newSnow >= 0
      && Number.isFinite(Date.parse(actual.recordedAt)) && snowReportDate(new Date(actual.recordedAt)) === date
      ? actual.newSnow : null
    return {
      date,
      actual: reading,
      forecasts: snapshots(date, today, forecast && 'history' in forecast ? forecast : undefined),
    }
  })
}
