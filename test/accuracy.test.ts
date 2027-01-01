import * as assert from 'remix/assert'
import { describe, it } from 'remix/test'
import { jsx } from 'remix/component/jsx-runtime'
import { renderToString } from 'remix/component/server'

import { CalendarPage } from '../app/actions/calendar-page.tsx'
import { calendarPeriod, loadAccuracy, seasonSummary, snapshots } from '../app/server/accuracy.ts'
import { createSnowReportService } from '../app/server/snow-report.ts'
import { snowReportDate } from '../app/server/forecast-dates.ts'
import { createMemoryStore } from '../app/server/storage.ts'
import { difference, leadComparison, leadExample, metrics, plot, score, signedSnow, type SnowDay } from '../app/ui/public/accuracy.ts'

function revision(firstSeen: string, amount: number) {
  return { firstSeen, amount, freezingLevel: null }
}

describe('forecast accuracy calendar', () => {
  it('defaults to the current winter and limits Week to completed days in that winter', () => {
    let now = new Date('2027-01-03T03:30:00Z')
    let current = calendarPeriod(new URLSearchParams(), now)
    assert.equal(current.range, 'season')
    assert.equal(current.start, '2026-11-01')
    assert.equal(current.end, '2027-01-01')
    let week = new URLSearchParams('range=week')
    assert.equal(calendarPeriod(week, now).start, '2026-12-26')
    assert.equal(calendarPeriod(week, new Date('2027-11-04T18:00Z')).start, '2027-11-01')
  })

  it('plots signed misses on the chosen lead, leaving a gap rather than inventing zero', async () => {
    let period = calendarPeriod(new URLSearchParams('lead=2'), new Date('2026-11-05T18:00Z'))
    let value = [6, null, 3, 4].map((actual, i) => ({ date: '2026-11-0' + (i + 1), actual, forecasts: [0, 4] }))
    let html = await renderToString(jsx(CalendarPage, {
      shell: { stylesheetHref: '/app.css' }, period, calendar: { value, error: null },
    }))
    assert.ok(html.includes('M0.5 0v-32'))
    assert.ok(!html.includes('M1.5 '))
    assert.ok(html.includes('M2.5 0v16'))
    assert.ok(html.includes('M3.5 -1v2'))
  })

  it('ends the rolling window yesterday in Revelstoke, including across New Year', () => {
    let p = calendarPeriod(new URLSearchParams('view=difference&lead=8'), new Date('2027-01-03T03:30:00Z'))
    assert.equal(p.start, '2026-12-03')
    assert.equal(p.end, '2027-01-01')
    assert.equal(p.lead, 8)
    assert.equal(p.view, 'Difference')
    let bad = calendarPeriod(new URLSearchParams('view=bad&lead=-1&month=14&year=not-a-year'))
    assert.equal(bad.period, null)
    assert.equal(bad.lead, 1)
    assert.equal(bad.view, 'Calendar')
  })

  it('keeps the latest winter over summer and starts the new one on November 1 in Revelstoke', async () => {
    let period = (now: string, range = 'season') => calendarPeriod(new URLSearchParams({ range }), new Date(now))
    let summer = period('2027-10-31T23:00Z')
    assert.equal(summer.start, '2026-11-01')
    assert.equal(summer.end, '2027-04-15')
    assert.equal(period('2027-11-01T04:00Z').end, '2027-04-15')
    let first = period('2027-11-01T18:00Z')
    assert.equal(first.start, '2027-11-01')
    assert.deepEqual(await loadAccuracy(first, createMemoryStore()), [])
    let early = period('2027-11-03T18:00Z', '')
    assert.equal(early.start, '2027-11-01')
    assert.equal(early.end, '2027-11-02')
    let july = calendarPeriod(new URLSearchParams('year=2026&month=7'))
    assert.deepEqual(await loadAccuracy(july, createMemoryStore()), [])
  })

  it('reads only winter dates across seasons, counting valid pairs per lead, including a dry day', async () => {
    let store = createMemoryStore()
    for (let [date, firstSeen, newSnow] of [
      ['2026-04-15', '2026-04-07', 0],
      ['2026-04-16', '2026-04-08', 80],
      ['2026-10-31', '2026-10-23', 90],
      ['2026-11-01', '2026-10-31', 10],
      ['2026-11-02', '2026-10-25', null],
    ] as const) {
      store.data['forecast:' + date] = { history: [revision(firstSeen + 'T17:00Z', 0)] }
      store.data['newsnow:' + date] = { date, newSnow, recordedAt: date + 'T18:00Z' }
    }
    let now = new Date('2027-12-13T18:00Z')
    let p = calendarPeriod(new URLSearchParams('range=all&lead=8&detail=2026-04'), now)
    let days = await loadAccuracy(p, { ...store, getMany(keys) {
      assert.ok(keys.every(k => k.slice(-5) <= '04-15' || k.slice(-5) >= '11-01'))
      return store.getMany(keys)
    } })
    let { seasons, summaries } = seasonSummary(days)
    assert.deepEqual(seasons.map(s => s.label), ['2026–27', '2025–26'])
    assert.equal(summaries[0]?.summary, '2 seasons · 2 days compared · 50% within 2 cm')
    assert.equal(summaries[0]?.stats[0][1], '5.0')
    assert.equal(summaries[7]?.summary, '1 season · 1 day compared · 100% within 2 cm')
    assert.equal(leadComparison(days).n, 1)
    let html = await renderToString(jsx(CalendarPage, {
      shell: { stylesheetHref: '/app.css' }, period: p, calendar: { value: days, error: null },
    }))
    assert.ok(html.includes('Daily detail · April 2026'))
    assert.equal(html.match(/data-day="/g)?.length, 15)
    assert.ok(html.includes('1 of ' + days.length + ' days compared'))
    assert.ok(!html.includes('2026-10-31'))
  })

  it('opens an aged rolling or season link in the selected month', () => {
    for (let range of ['week', 'rolling', 'season']) {
      let query = new URLSearchParams({ date: '2026-03-19', lead: '5', range })
      let p = calendarPeriod(query, new Date('2027-01-01T19:00Z'))
      assert.equal(p.period, '2026-03')
      assert.equal(p.selected, '2026-03-19')
      assert.equal(p.lead, 5)
    }
  })

  it('opens on the latest matched day even if dry, and pins it in every forecast link', async () => {
    let period = calendarPeriod(new URLSearchParams('year=2026&month=12'))
    let value = [7, 0, null].map((actual, i) => ({ date: '2026-12-0' + (i + 1), actual, forecasts: [0] }))
    let html = await renderToString(jsx(CalendarPage, {
      shell: { stylesheetHref: '/app.css' }, period, calendar: { value, error: null },
    }))
    assert.ok(html.includes('Exactly as forecast'))
    assert.equal(html.match(/date=2026-12-02/g)?.length, 9)
    assert.ok(html.includes('No report'))
  })

  it('scores stored revisions across midnight and reset, carrying changes but never missing reports', async () => {
    let storage = createMemoryStore()
    async function ingest(time: string, snow: string, amount: string) {
      await storage.del('snow-report:cache')
      let html = `<div>NEW SNOW ${snow} CM LAST HOUR 0 CM 24 HOURS 4 CM 48 HOURS 6 CM 7 DAYS 12 CM BASE DEPTH 150 CM SEASON TOTAL 500 CM</div>
        <h3>Friday</h3>Snow: ${amount} cm<h3>Saturday</h3>Snow: unreadable cm`
      await createSnowReportService({ storage, now: () => new Date(time), fetch: async () => new Response(html) }).getSnowReport()
    }
    // Friday Dec 11. Vancouver is UTC−7; a change at local midnight belongs to the new day.
    await ingest('2026-12-08T06:59Z', '1', '9')
    await ingest('2026-12-08T07:00Z', '1', '7')
    await ingest('2026-12-09T19:00Z', '1', '7')
    await ingest('2026-12-10T21:59Z', '1', '4')
    await ingest('2026-12-10T22:00Z', '0', '15')
    await ingest('2026-12-11T22:00Z', 'unavailable', '15')
    let period = calendarPeriod(new URLSearchParams('year=2026&month=12'), new Date('2026-12-14T12:00Z'))
    let days = await loadAccuracy(period, storage)
    let friday = days[10]!
    assert.deepEqual(friday.forecasts.slice(0, 4), [4, 7, 7, 9])
    assert.equal(friday.changes?.[1], '2026-12-08')
    assert.equal(friday.actual, 0)
    assert.equal(difference(friday, 1), -4)
    assert.equal(days[11]?.actual, null)
    // The existing forecast parser treats unreadable amounts as zero, unlike a missing report.
    assert.equal(days[11]?.forecasts[0], 0)
    assert.equal(difference(days[11]!, 1), null)
  })

  it('does not present an unavailable audit as an empty or zero-snow month', async () => {
    let html = await renderToString(jsx(CalendarPage, {
      shell: { stylesheetHref: '/app.css' }, period: calendarPeriod(new URLSearchParams()),
      calendar: { value: null, error: 'unavailable' },
    }))
    assert.ok(html.includes('Audit data could not be loaded'))
    assert.ok(!html.includes('days compared'))
  })

  it('scores each reported day once, even when one season has more data', () => {
    let days = ['2026-03-01', '2026-03-02', '2026-11-01'].map((date, i) =>
      ({ date, actual: i === 2 ? 12 : 0, forecasts: [0] }))
    let { summaries } = seasonSummary(days)
    assert.equal(summaries[0]?.stats[0][1], '4.0')
    assert.equal(summaries[7]?.summary, '0 seasons · 0 days compared')
    assert.equal(summaries[7]?.stats[0][1], '—')
  })

  it('uses the correct midnight and 3 pm cutoffs on both sides of the B.C. clock change', () => {
    let history = [revision('2026-11-16T07:14:33Z', 3)]
    let amounts = snapshots('2026-11-23', '2026-11-24', { history })
    assert.equal(amounts[7], null)
    assert.equal(amounts[6], 3)
    assert.equal(snowReportDate(new Date('2026-02-02T22:30Z')), '2026-02-02')
    assert.equal(snowReportDate(new Date('2026-12-02T21:59Z')), '2026-12-02')
    assert.equal(snowReportDate(new Date('2026-12-02T22:00Z')), '2026-12-03')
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
      'newsnow:2024-02-28': { date: '2024-02-28', newSnow: 0, recordedAt: '2024-02-28T21:00Z' },
      'newsnow:2024-02-29': { date: '2024-02-29', newSnow: 15, recordedAt: '2024-02-29T16:00Z' },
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
    assert.ok(html.includes('2024-02-28, reported 0 cm, 1-day forecast 3 cm'))
    assert.ok(!html.includes('NaN'))
  })

  it('excludes legacy peaks outside the reporting window and freezes the one-day forecast before the reset', async () => {
    let p = calendarPeriod(new URLSearchParams('year=2024&month=4'), new Date('2024-08-01T18:00Z'))
    let store = createMemoryStore({
      'newsnow:2024-04-01': { date: '2024-04-01', newSnow: 8, recordedAt: '2024-04-01T22:01Z' },
      'newsnow:2024-04-02': { date: '2024-04-02', newSnow: 6, recordedAt: '2024-04-01T22:30Z' },
      'forecast:2024-04-02': { history: [
        revision('2024-03-31T23:00Z', 8), revision('2024-04-01T21:59Z', 4), revision('2024-04-01T22:00Z', 12),
      ] },
    })
    let days = await loadAccuracy(p, store)
    assert.equal(days[0]?.actual, null)
    assert.equal(days[1]?.actual, 6)
    assert.deepEqual(days[1]?.forecasts.slice(0, 2), [4, 8])
    assert.ok(leadExample(days[1]!, 1).includes('before 3 pm on Apr 1'))
    assert.ok(leadExample(days[1]!, 4).includes('by the end of Mar 29'))
  })

  it('omits mock reports and forecasts stored under the wrong date', async () => {
    let store = createMemoryStore({
      'forecast:2026-12-01': { date: '2026-12-02', history: [revision('2026-11-30T15:00Z', 11)] },
      'newsnow:2026-12-01': { date: '2026-12-01', newSnow: 7, recordedAt: '2026-12-01T16:00Z', _isMock: true },
    })
    let period = calendarPeriod(new URLSearchParams('range=season'), new Date('2026-12-02T19:00Z'))
    let days = await loadAccuracy(period, store)
    assert.equal(days.at(-1)?.actual, null)
    assert.equal(days.at(-1)?.forecasts[0], null)
    assert.equal(seasonSummary(days).seasons.length, 0)
  })

  it('shows signed snowfall, distinguishing zero, missing, too high and too low', () => {
    let days = [10, 14, 12, null].map(actual => ({ date: '2026-12-09', actual, forecasts: [12] }))
    assert.deepEqual(days.map(day => signedSnow(difference(day, 1))), ['−2', '+2', '0', '—'])
    let { stats, summary } = metrics(days, 1)
    assert.deepEqual(stats.map(row => row[1]), ['1.3', 1, 1, 1])
    assert.equal(summary, '3 of 4 days compared · 100% within 2 cm')
    assert.equal(metrics(days.slice(0, 2), 1).stats[0][1], '2.0')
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
    assert.equal(metrics(days, 1).tendency, 'Forecasts averaged 10.0 cm above reported snow.')
    assert.deepEqual(score([], 1), { n: 0, miss: null, bias: null, close: null })
    let chart = plot(days, 1)
    assert.equal(chart.path.split('M').length, 3)
    assert.equal(chart.max, plot(days, 8).max)
    assert.equal(chart.limit, plot(days, 8).limit)
  })
})
