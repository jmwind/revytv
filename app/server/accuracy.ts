import { LEADS, metrics, score, VIEWS, type SnowDay } from '../ui/public/accuracy.ts'
import { formatDate, getLocalDate, snowReportDate } from './forecast-dates.ts'
import { shiftDate } from './forecast-totals.ts'
import type { ForecastRecord, NewSnowRecord } from './snow-report.ts'
import { storage, type KeyValueStore } from './storage.ts'

// New Snow tracking began in February 2026. Season totals alone cannot
// verify a forecast. Keep the Audit season separate from the resort tracker.
const FIRST_REPORT_MONTH = '2026-02-01'

function winterYear(date: string) {
  return Number(date.slice(0, 4)) - (date.slice(5) < '11-01' ? 1 : 0)
}

export function calendarPeriod(query: URLSearchParams, now = new Date()) {
  let today = formatDate(getLocalDate(now))
  let winter = winterYear(today)
  let seasonStart = winter + '-11-01'
  let seasonEnd = (winter + 1) + '-04-15'
  let yesterday = shiftDate(today, -1)
  let through = yesterday < seasonEnd ? yesterday : seasonEnd
  let year = Number(query.get('year'))
  let month = Number(query.get('month'))
  let latest = (today < seasonEnd ? today : seasonEnd).slice(0, 7)
  // Retain old ?year= bookmarks. March is in ski season in past years.
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    month = year === Number(latest.slice(0, 4)) ? Number(latest.slice(5, 7)) : 3
  }
  let requested = query.get('range')
  // Old chart bookmarks without a month used a rolling 30-day window.
  let validYear = Number.isInteger(year) && year >= 1001 && year <= 9998
  let range: 'season' | 'all' | 'week' | 'rolling' | null =
    requested === 'season' || requested === 'all' || requested === 'week' || requested === 'rolling' ? requested
      : validYear ? null : query.has('view') ? 'rolling' : 'season'
  let rolling = range === 'week' ? shiftDate(through, -6) : range === 'rolling' ? shiftDate(through, -29) : null
  // A shared day can outlive the rolling window or current season.
  let selected = query.get('date')
  if (!query.has('year') && range !== 'all' && selected && /^\d{4}-(0[1-9]|1[012])-\d{2}$/.test(selected)
    && (selected < seasonStart || (rolling && selected < rolling))) {
    range = null
    year = Number(selected.slice(0, 4))
    month = Number(selected.slice(5, 7))
  }
  let period = !range && Number.isInteger(year) && year >= 1001 && year <= 9998
    ? year + '-' + String(month).padStart(2, '0') : null
  let start = range === 'all' ? FIRST_REPORT_MONTH : seasonStart
  let end = through
  if (period) {
    start = period + '-01'
    end = month === 4 ? period + '-15' : formatDate(new Date(Date.UTC(year, month, 0)))
  } else if (rolling && rolling > start) start = rolling
  let lead = LEADS.find(n => n === Number(query.get('lead'))) ?? 1
  let view = VIEWS.find(name => name.toLowerCase() === query.get('view')) ?? VIEWS[0]
  return { start, end, today, period, latest, lead, view, selected, range, detail: query.get('detail') }
}

export type CalendarPeriod = ReturnType<typeof calendarPeriod>

// Only whole-day weekday records describe future days. Same-day Today and
// Tonight records are partial periods and cannot be used to score a lead.
function timeline(date: string, today: string, record?: Pick<ForecastRecord, 'history'> & { _isMock?: boolean }) {
  let values = LEADS.map((): number | null => null)
  let changes = LEADS.map((): string | null => null)
  if (!record || record._isMock || !Array.isArray(record.history)) return { forecasts: values, changes }
  let times = LEADS.map(() => -Infinity)
  let target = Date.parse(date)
  for (let entry of record.history) {
    let seen = Date.parse(entry.firstSeen)
    if (!Number.isFinite(seen) || !Number.isFinite(entry.amount) || entry.amount < 0) continue
    let local = getLocalDate(new Date(seen))
    let days = (target - local.getTime()) / 86400000
    // Old records occasionally contain a repeated weekday from a week
    // outside the resort's forecast window. Never carry those forward.
    if (days < 1 || days > LEADS.length) continue
    // The final evening overlaps the next snow report. Freeze the one-day
    // forecast at the reset so it cannot benefit from snow already falling.
    if (days === 1 && snowReportDate(new Date(seen)) === date) continue
    if (seen > times[days - 1]!) {
      values[days - 1] = entry.amount
      times[days - 1] = seen
      changes[days - 1] = formatDate(local)
    }
  }
  // The archive only stores changes. Carry a known amount forward, never
  // backward from a later revision. Wait for the cutoff day to finish.
  for (let i = values.length - 1; i >= 0; i--) {
    if (shiftDate(date, -i - 1) >= today) {
      values[i] = null
      changes[i] = null
    } else if (values[i] == null) {
      values[i] = values[i + 1] ?? null
      changes[i] = changes[i + 1] ?? null
    }
  }
  return { forecasts: values, changes }
}

export function snapshots(...args: Parameters<typeof timeline>) {
  return timeline(...args).forecasts
}

export async function loadAccuracy({ start, end, today }: CalendarPeriod, store: KeyValueStore = storage): Promise<SnowDay[]> {
  let dates: string[] = []
  for (let y = winterYear(start); y <= winterYear(end); y++) {
    let first = y + '-11-01'
    let last = (y + 1) + '-04-15'
    for (let date = first < start ? start : first; date <= last && date <= end; date = shiftDate(date, 1)) {
      dates.push(date)
    }
  }
  if (!dates.length) return []
  let keys = dates.flatMap(date => ['forecast:' + date, 'newsnow:' + date])
  let records = await store.getMany<(ForecastRecord | NewSnowRecord) & { _isMock?: boolean }>(keys)
  return dates.map(date => {
    let actual = records['newsnow:' + date]
    let forecast = records['forecast:' + date]
    // Legacy peaks were keyed at UTC midnight. A reading after the resort
    // reset cannot verify this date. Never reassign it or synthesize a zero.
    let reading = date < today && actual?.date === date && !actual._isMock && 'newSnow' in actual
      && Number.isFinite(actual.newSnow) && actual.newSnow >= 0
      && Number.isFinite(Date.parse(actual.recordedAt)) && snowReportDate(new Date(actual.recordedAt)) === date
      ? actual.newSnow : null
    let history = forecast && 'history' in forecast && (!forecast.date || forecast.date === date)
      ? forecast : undefined
    return { date, actual: reading, ...timeline(date, today, history) }
  })
}

// Group verified dates by winter.
export function seasonSummary(days: SnowDay[]) {
  let paired = days.filter(day => day.actual != null && day.forecasts.some(n => n != null))
  let winters = Map.groupBy(paired, day => winterYear(day.date))
  let seasons = [...winters].reverse().map(([year, rows]) => ({
    label: year + '–' + String(year + 1).slice(-2),
    months: [...new Set(rows.map(day => day.date.slice(0, 7)))],
    rows,
  }))
  let summaries = LEADS.map(lead => {
    let bySeason = seasons.map(({ rows }) => {
      let { n, miss } = score(rows, lead)
      return miss == null ? null : n + (n === 1 ? ' day' : ' days') + ' · ' + miss.toFixed(1) + ' cm avg. error'
    })
    let count = bySeason.filter(Boolean).length
    return { ...metrics(paired, lead, count), bySeason }
  })
  return { seasons, summaries }
}
