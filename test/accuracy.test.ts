import * as assert from 'remix/assert'
import { describe, it } from 'remix/test'
import { jsx } from 'remix/component/jsx-runtime'
import { renderToString } from 'remix/component/server'

import { CalendarPage } from '../app/actions/calendar-page.tsx'
import { calendarPeriod, loadAccuracy, snapshots } from '../app/server/accuracy.ts'
import { createMemoryStore } from '../app/server/storage.ts'
import { difference, leadComparison, metrics, plot, score, type SnowDay } from '../app/ui/public/accuracy.ts'

function revision(firstSeen: string, amount: number) {
  return { firstSeen, amount, freezingLevel: null }
}

describe('forecast accuracy calendar', () => {
  it('ends the rolling window yesterday in Revelstoke, including across New Year', () => {
    let p = calendarPeriod(new URLSearchParams('view=difference&lead=8'), new Date('2027-01-03T03:30:00Z'))
    assert.equal(p.start, '2026-12-03')
    assert.equal(p.end, '2027-01-01')
    assert.equal(p.lead, 8)
    assert.equal(p.view, 'Difference')
    let bad = calendarPeriod(new URLSearchParams('view=bad&lead=-1&month=14&year=not-a-year'))
    assert.equal(bad.period, null)
    assert.equal(bad.lead, 1)
    assert.equal(bad.view, 'Snowfall')
  })

  it('carries only known changes forward, ignoring duplicate weekdays outside the feed and same-day data', () => {
    let history = [
      revision('2024-03-10T15:00Z', 0),
      revision('2024-02-27T16:00Z', 42),
      revision('2024-03-10T07:50Z', 8), // still March 9 at the resort
      revision('2024-03-09T22:00Z', 1),
      revision('2024-03-12T07:15Z', 65), // March 12 after spring-forward
      revision('2024-03-09T17:00Z', 7),
      revision('invalid', 9),
    ]
    let result = snapshots('2024-03-12', '2024-03-13', { history })
    assert.deepEqual(result, [0, 0, 8, null, null, null, null, null])
    assert.ok(snapshots('2024-03-12', '2024-03-13', { history, _isMock: true }).every(x => x === null))
    assert.deepEqual(snapshots('2024-03-12', '2024-03-10', { history }), [null, null, 8, null, null, null, null, null])
  })

  it('reads only the requested dates in one batch, retaining actual zero and excluding unfinished observations', async () => {
    let store = createMemoryStore({
      'forecast:2024-02-28': { history: [revision('2024-02-20T13:00Z', 12), revision('2024-02-27T13:00Z', 3)] },
      'forecast:2024-02-28:night': { history: [revision('2024-02-27T21:00Z', 39)] },
      'newsnow:2024-02-28': { date: '2024-02-28', newSnow: 0 },
      'newsnow:2024-02-29': { date: '2024-02-29', newSnow: 15 },
    })
    let p = calendarPeriod(new URLSearchParams('year=2024&month=2'), new Date('2024-02-29T16:00Z'))
    let batches: number[] = []
    let days = await loadAccuracy(p, { ...store, getMany(keys) {
      batches.push(keys.length)
      return store.getMany(keys)
    } })
    assert.deepEqual(batches, [58])
    assert.equal(days.length, 29)
    assert.equal(days[27]?.actual, 0)
    assert.equal(days[28]?.actual, null)
    assert.equal(days[27]?.forecasts[0], 3)
    assert.equal(days[27]?.forecasts[7], 12)
    assert.equal(score(days, 1).n, 1)
    let html = await renderToString(jsx(CalendarPage, {
      shell: { stylesheetHref: '/app.css' }, period: p, calendar: { value: days, error: null },
    }))
    assert.ok(html.includes('3 cm less than forecast'))
    assert.ok(html.includes('2024-02-28, actual 0 cm, 1-day forecast 3 cm'))
    assert.ok(!html.includes('NaN'))
  })

  it('separates average absolute miss and signed forecast bias, comparing identical dates across leads', () => {
    let days: SnowDay[] = [
      { date: '2026-12-08', actual: 9, forecasts: [31, 15, 10, 13, 8, 3, 2, 4] },
      { date: '2026-12-09', actual: 12, forecasts: [10] },
      { date: '2026-12-10', actual: 0, forecasts: [null] },
      { date: '2026-12-11', actual: null, forecasts: [0] },
    ]
    assert.equal(difference(days[0]!, 1), -22)
    assert.equal(difference(days[0]!, 8), 5)
    assert.deepEqual(score(days, 1), { n: 2, miss: 12, close: 50, bias: 10 })
    assert.deepEqual(leadComparison(days), { n: 1, misses: [22, 6, 1, 4, 1, 6, 7, 5] })
    assert.deepEqual(metrics(days, 1)[2], ['Forecast bias', '10.0', 'cm high'])
    assert.deepEqual(score([], 1), { n: 0, miss: null, bias: null, close: null })
    let chart = plot(days, 1)
    assert.equal(chart.path.split('M').length, 3)
    assert.equal(chart.max, plot(days, 8).max)
    assert.equal(chart.limit, plot(days, 8).limit)
  })
})
