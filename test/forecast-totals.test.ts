import { readFileSync } from 'node:fs'
import * as assert from 'remix/assert'
import { describe, it } from 'remix/test'

import { shiftDate, trackForecastTotals } from '../app/server/forecast-totals.ts'
import { createSnowReportService, type ForecastDay } from '../app/server/snow-report.ts'
import { createMemoryStore } from '../app/server/storage.ts'

function period(actualDate: string, amount: number): ForecastDay {
  return { day: 'Today', actualDate, amount, freezingLevel: null, description: null, history: [] }
}

describe('rolling alpine forecast totals', () => {
  it('counts ten dates and sums all eleven alpine periods, even across the UTC date boundary', async () => {
    let html = '<div>NEW SNOW 9 CM 24 HOURS 20 CM BASE DEPTH 150 CM SEASON TOTAL 500 CM LAST HOUR 1 CM 48 HOURS 30 CM 7 DAYS 40 CM</div>' +
      readFileSync(new URL('./fixtures/forecast-duplicates.html', import.meta.url), 'utf8')
    let storage = createMemoryStore()
    let service = createSnowReportService({
      storage,
      fetch: async () => new Response(html),
      now: () => new Date('2026-02-14T03:00:00Z'), // Friday evening at the resort
    })
    let report = await service.getSnowReport()
    assert.deepEqual(report.forecastTotals, [
      { date: '2026-02-13', start: '2026-02-13', end: '2026-02-22', days: 10, amount: 66 },
    ])
    assert.deepEqual((await service.getSnowReport()).forecastTotals, report.forecastTotals)
  })

  it('updates one point per local day, keeps zero and leaves missed days empty', async () => {
    let store = createMemoryStore()
    let capture = (date: string, amount: number, time = '12:00') =>
      trackForecastTotals(store, [period(date, amount)], date + 'T' + time + ':00Z')
    await capture('2026-12-30', 7)
    await capture('2026-12-30', 9, '21:00')
    let totals = await capture('2027-01-01', 0)
    assert.deepEqual(totals.map((p) => [p.date, p.amount]), [['2026-12-30', 9], ['2027-01-01', 0]])
    let late = await trackForecastTotals(store, [period('2027-01-01', 4)], '2027-01-02T02:00:00Z')
    assert.equal(late.length, 2)
    assert.equal(late.at(-1)?.amount, 4)
    assert.deepEqual(await trackForecastTotals(store, [], '2027-01-02T14:00:00Z'), [])
    let week = await capture('2027-01-06', 5)
    assert.deepEqual(week.map((p) => p.amount), [4, 5])
  })

  it('reconstructs only complete windows from real revisions known at the time', async () => {
    let firstSeen = '2026-12-31T14:00:00.000Z'
    let record = (amount: number) => ({ history: [{ amount, firstSeen }] })
    let store = createMemoryStore({
      'forecast:2026-12-29:day': record(5),
      'forecast:2026-12-30:day': { history: [{ amount: 5, firstSeen: '2026-12-30T15:00:00.000Z' }] },
      'forecast:2026-12-30:night': { _isMock: true, history: [{ amount: 4, firstSeen: '2026-12-30T13:00:00.000Z' }] },
      'forecast:2026-12-31': { history: [{ amount: 55, firstSeen: '2026-12-30T14:00:00.000Z' }] },
      'forecast:2026-12-31:day': record(2),
      'forecast:2026-12-31:night': record(4),
      'forecast:2027-01-01': { history: [{ amount: 7, firstSeen }, { amount: 10, firstSeen: '2026-12-31T20:00:00.000Z' }] },
    })
    let totals = await trackForecastTotals(store, [period('2027-01-01', 10), period('2027-01-02', 4)], '2027-01-01T15:00:00Z')
    assert.deepEqual(totals, [
      { date: '2026-12-31', start: '2026-12-31', end: '2027-01-01', days: 2, amount: 13, estimated: true },
      { date: '2027-01-01', start: '2027-01-01', end: '2027-01-02', days: 2, amount: 14 },
    ])
  })

  it('keeps seven calendar days and records the actual length of each forecast', async () => {
    let store = createMemoryStore()
    for (let i = 0; i < 8; i++) {
      let date = shiftDate('2026-02-25', i)
      let days = Array.from({ length: 10 - (i % 2) }, (_, j) => period(shiftDate(date, j), 1))
      let totals = await trackForecastTotals(store, days, date + 'T13:00:00Z')
      assert.equal(totals.length, Math.min(i + 1, 7))
      assert.equal(totals.at(-1)?.days, days.length)
      assert.equal(totals.at(-1)?.amount, days.length)
    }
  })
})
