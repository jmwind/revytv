import { readFileSync } from 'node:fs'
import * as assert from 'remix/assert'
import { describe, it } from 'remix/test'
import { snapshots } from '../app/server/accuracy.ts'
import { createSnowReportService, type ForecastRecord, type ReportCheck } from '../app/server/snow-report.ts'
import { createMemoryStore } from '../app/server/storage.ts'

const html = readFileSync(new URL('fixtures/snow-report.html', import.meta.url), 'utf8')
const friday = 'report-checks:v1:2026-02-06'
const saturday = 'report-checks:v1:2026-02-07'
const before = '2026-02-06T22:59:59.999Z'
const reset = '2026-02-06T23:00:00.000Z'

function service(store: ReturnType<typeof createMemoryStore>, at: string, page = html) {
  return createSnowReportService({ storage: store, now: () => new Date(at), fetch: async () => new Response(page) })
}

describe('server report coverage', () => {
  it('keeps raw omissions, malformed amounts and explicit zero separate without changing public history or scoring', async () => {
    let store = createMemoryStore()
    let times = ['2026-02-06T19:00Z', '2026-02-06T20:00Z', before]
    let totals
    for (let [i, line] of ['', '<li>Snow: trace</li>', '<li>Snow: 0 cm</li>'].entries()) {
      await store.del('snow-report:cache')
      let report = await service(store, times[i]!, html.replace('<li>Snow: 14 cm</li>', line)).getSnowReport()
      assert.equal(report.forecast[2]?.amount, 0)
      assert.equal(report.forecast[2]?.history.length, 1)
      assert.ok(!('snowLines' in report))
      totals ??= report.forecastTotals
      assert.deepEqual(report.forecastTotals, totals)
    }
    let record = await store.get<ForecastRecord>('forecast:2026-02-07')
    assert.equal(snapshots('2026-02-07', '2026-02-08', record!)[0], 0)
    let checks = await store.members<ReportCheck>(friday)
    checks.sort((a, b) => a.checkedAt.localeCompare(b.checkedAt))
    assert.deepEqual(checks.map(c => [c.periods[2]?.status, c.periods[2]?.amount]), [
      ['omitted', null], ['unparseable', null], ['numeric', 0],
    ])
    let last = checks.at(-1)!
    assert.equal(last.checkedAt, before)
    assert.equal(last.valleyIssuedAt, '2026-02-06T16:00:00.000Z')
    assert.equal(last.alpineIssuedAt, null)
    assert.equal(last.alpineValidFrom, null)
    assert.equal(last.alpineValidTo, null)
    assert.deepEqual(last.periods.slice(0, 3).map(p => p.key), ['2026-02-06:day', '2026-02-06:night', '2026-02-07'])
    assert.equal(last.periods.at(-1)?.key, '2026-02-14')
  })

  it('records one check per fresh parse, not cache hit, and preserves a lower last reading independently of the peak', async () => {
    let store = createMemoryStore()
    let calls = 0
    let add = store.addMember
    store.addMember = async (key, value) => { calls++; await add(key, value) }
    let early = '2026-02-06T08:00:00.000Z'
    await service(store, early, html.replace('<span class="value">0</span>', '<span class="value">8</span>')).getSnowReport()
    assert.ok((await service(store, before).getSnowReport()).fromCache)
    assert.equal(calls, 1)
    await store.del('snow-report:cache')
    await service(store, before).getSnowReport()
    assert.deepEqual(store.data['newsnow:2026-02-06'], { date: '2026-02-06', recordedAt: early, newSnow: 8 })
    let checks = await store.members<ReportCheck>(friday)
    assert.equal(checks.find(c => c.checkedAt === before)?.newSnow, 0)
    await store.del('snow-report:cache')
    await service(store, reset, html.replace('New Snow</h2>', 'Unreadable</h2>').replace('id="alpine"', '')).getSnowReport()
    assert.equal(calls, 3)
    let after = await store.members<ReportCheck>(saturday)
    assert.equal(after.length, 1)
    assert.equal(after[0]?.newSnow, null)
    assert.deepEqual(after[0]?.periods, [])
    assert.equal(store.data['newsnow:2026-02-07'], undefined)
  })

  it('keeps unchanged checks on both sides of the permanent Pacific reset, never backfilling from cache', async () => {
    let store = createMemoryStore()
    let first = '2027-01-01T21:40:00.000Z'
    let second = '2027-01-01T21:59:59.999Z'
    let next = '2027-01-01T22:00:00.000Z'
    let key = 'report-checks:v1:2027-01-01'
    for (let time of [first, second]) {
      await store.del('snow-report:cache')
      await service(store, time).getSnowReport()
    }
    assert.deepEqual((await store.members<ReportCheck>(key)).map(c => c.checkedAt).sort(), [first, second])
    let legacy = createMemoryStore({ 'snow-report:cache': store.data['snow-report:cache'] })
    assert.ok((await service(legacy, next).getSnowReport()).fromCache)
    assert.deepEqual(Object.keys(legacy.data), ['snow-report:cache'])
    await store.del('snow-report:cache')
    await service(store, next).getSnowReport()
    assert.equal((await store.members<ReportCheck>('report-checks:v1:2027-01-02'))[0]?.checkedAt, next)
  })

  it('retains concurrent observations, including conflicts at the same instant, without duplicate members', async () => {
    let store = createMemoryStore()
    await Promise.all([14, 14, 7].map(n => service(store, before, html.replace('Snow: 14 cm', `Snow: ${n} cm`)).getSnowReport()))
    let checks = await store.members<ReportCheck>(friday)
    assert.deepEqual(checks.map(c => c.periods[2]!.amount!).sort((a, b) => a - b), [7, 14])
  })

  it('does not record failed responses or break the dashboard when coverage storage fails', async () => {
    let store = createMemoryStore()
    let failed = createSnowReportService({ storage: store, fetch: async () => new Response('', { status: 503 }) })
    await assert.rejects(() => failed.getSnowReport(), /HTTP 503/)
    assert.deepEqual(store.data, {})
    store.addMember = async () => { throw new Error('unavailable') }
    let report = await service(store, before).getSnowReport()
    assert.equal(report.forecast[2]?.amount, 14)
    assert.ok(store.data['snow-report:cache'])
    assert.deepEqual(await store.members(friday), [])
  })
})
