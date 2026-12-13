// Everything recorded for a calendar year: forecast revisions per date,
// daily season totals for the ski season, and daily new-snow actuals.
import { forecastKeys, formatDate } from './forecast-dates.ts'
import type { ForecastRecord, NewSnowRecord, SeasonTotalRecord } from './snow-report.ts'
import { storage as defaultStorage, type ForecastRevision, type KeyValueStore, type StorageMode } from './storage.ts'

export interface CalendarDay {
  date: string
  history: ForecastRevision[]
  firstAmount: number
  lastAmount: number
  delta: number
  historyCount: number
}

export interface CalendarData {
  year: number
  data: Record<string, CalendarDay>
  snowfall: Record<string, SeasonTotalRecord>
  newSnow: Record<string, NewSnowRecord>
  count: number
  snowfallCount: number
  newSnowCount: number
  fetchedAt: string
  storageMode: StorageMode
}

function calendarDates(year: number, month = 1): string[] {
  if (year < 1000 || year > 9999) return []
  let dates: string[] = []
  let day = new Date(Date.UTC(year, month - 1, 1))
  while (day.getUTCFullYear() === year) {
    dates.push(formatDate(day))
    day.setUTCDate(day.getUTCDate() + 1)
  }
  return dates
}

export async function getCalendarData(year: number, storage: KeyValueStore = defaultStorage): Promise<CalendarData> {
  let dates = calendarDates(year)
  // The season chart includes the preceding October–December.
  let season = [...calendarDates(year - 1, 10), ...dates]
  let [forecasts, totals, actuals] = await Promise.all([
    storage.getMany<ForecastRecord>(dates.flatMap(forecastKeys)),
    storage.getMany<SeasonTotalRecord>(season.map((date) => `snowfall:${date}`)),
    storage.getMany<NewSnowRecord>(dates.map((date) => `newsnow:${date}`)),
  ])

  let data: Record<string, CalendarDay> = {}
  for (let dateStr of dates) {
    let history = forecastKeys(dateStr).flatMap((key) => forecasts[key]?.history ?? [])
    history.sort((a, b) => Date.parse(a.firstSeen) - Date.parse(b.firstSeen))
    let first = history[0]
    let last = history[history.length - 1]
    if (!first || !last) continue
    data[dateStr] = {
      date: dateStr,
      history,
      firstAmount: first.amount,
      lastAmount: last.amount,
      delta: last.amount - first.amount,
      historyCount: history.length,
    }
  }

  let snowfall: Record<string, SeasonTotalRecord> = {}
  for (let date of season) {
    let record = totals[`snowfall:${date}`]
    if (record?.date === date) snowfall[date] = { date, seasonTotal: record.seasonTotal, recordedAt: record.recordedAt }
  }

  let newSnow: Record<string, NewSnowRecord> = {}
  for (let date of dates) {
    let record = actuals[`newsnow:${date}`]
    if (record?.date === date) newSnow[date] = { date, newSnow: record.newSnow, recordedAt: record.recordedAt }
  }

  return {
    year,
    data,
    snowfall,
    newSnow,
    count: Object.keys(data).length,
    snowfallCount: Object.keys(snowfall).length,
    newSnowCount: Object.keys(newSnow).length,
    fetchedAt: new Date().toISOString(),
    storageMode: storage.storageMode(),
  }
}
