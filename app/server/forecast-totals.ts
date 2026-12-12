import { formatDate, getLocalDate } from './forecast-dates.ts'
import type { ForecastDay, ForecastRecord } from './snow-report.ts'
import type { KeyValueStore } from './storage.ts'

const TOTALS_KEY = 'forecast-totals:v1'
export const HISTORY_DAYS = 7

export interface ForecastTotal {
  date: string
  start: string
  end: string
  days: number
  amount: number
  estimated?: boolean
}

export function shiftDate(date: string, offset: number): string {
  let day = new Date(date + 'T00:00:00Z')
  day.setUTCDate(day.getUTCDate() + offset)
  return formatDate(day)
}

// Today and Tonight both contribute snow but only count as one calendar day.
export function forecastTotal(forecast: ForecastDay[], fetchedAt: string): ForecastTotal | null {
  let dates = new Set<string>()
  let amount = 0
  for (let period of forecast) {
    if (!period.actualDate) return null
    dates.add(period.actualDate)
    amount += period.amount
  }
  let start = forecast[0]?.actualDate
  let end = forecast.at(-1)?.actualDate
  if (!start || !end) return null
  return { date: formatDate(getLocalDate(new Date(fetchedAt))), start, end, days: dates.size, amount }
}

// On first use only, reconstruct comparable windows from real per-period
// revisions. Anchor each estimate to the first recorded daytime forecast.
// Never count a plain weekday on top of its two split periods, or fill gaps.
async function estimateHistory(store: KeyValueStore, current: ForecastTotal): Promise<ForecastTotal[]> {
  let first = shiftDate(current.date, 1 - HISTORY_DAYS)
  let last = shiftDate(current.date, current.days - 2)
  let months = new Set([first.slice(0, 7), last.slice(0, 7)])
  let records: Record<string, ForecastRecord & { _isMock?: boolean }> = {}
  for (let month of months) {
    Object.assign(records, await store.getAllByPrefix<ForecastRecord>(`forecast:${month}-`))
  }
  function revisions(key: string) {
    let record = records[`forecast:${key}`]
    return record?._isMock ? [] : record?.history ?? []
  }

  let estimates: ForecastTotal[] = []
  for (let date = first; date < current.date; date = shiftDate(date, 1)) {
    let day = revisions(`${date}:day`)[0]
    if (!day || formatDate(getLocalDate(new Date(day.firstSeen))) !== date) continue
    let keys = [`${date}:night`]
    for (let i = 1; i < current.days; i++) keys.push(shiftDate(date, i))
    let amount = day.amount
    let complete = keys.every((key) => {
      let entry = revisions(key).findLast((r) => r.firstSeen <= day.firstSeen)
      if (!entry) return false
      amount += entry.amount
      return true
    })
    if (complete) {
      estimates.push({
        date, start: date, end: shiftDate(date, current.days - 1),
        days: current.days, amount, estimated: true,
      })
    }
  }
  return estimates
}

// Keep the latest observed rolling forecast per resort-local day. This key
// deliberately lives outside forecast:* (the calendar's per-period records).
export async function trackForecastTotals(
  store: KeyValueStore,
  forecast: ForecastDay[],
  fetchedAt: string,
): Promise<ForecastTotal[]> {
  let current = forecastTotal(forecast, fetchedAt)
  if (!current) return []
  try {
    let stored = await store.get<ForecastTotal[]>(TOTALS_KEY)
    let history = stored ?? (await estimateHistory(store, current))
    let first = shiftDate(current.date, 1 - HISTORY_DAYS)
    let totals = history.filter((point) => point.date >= first && point.date < current.date)
    totals.push(current)
    if (JSON.stringify(stored) !== JSON.stringify(totals)) await store.set(TOTALS_KEY, totals)
    return totals
  } catch (error) {
    console.error('Could not track daily forecast totals', error)
    return [current]
  }
}
