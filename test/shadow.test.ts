import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import * as assert from 'remix/assert'
import { describe, it } from 'remix/test'
import { arms, decode, hour, type Arm } from '../app/server/shadow.ts'
import { collect, delivery, enabled, slot, type Attempt } from '../app/server/shadow-job.ts'
import { airportWater, match, reliability, studyRows } from '../app/server/shadow-study.ts'
import type { ReportCheck } from '../app/server/snow-report.ts'
import { createMemoryStore } from '../app/server/storage.ts'

const date = '2027-11-10', first = '2027-11-09'
const due = slot(first), panel = arms(date), arm = panel[0]!, open = arm.open
const fixture = readFileSync(new URL('fixtures/shadow.json', import.meta.url), 'utf8')
function batch(a: Arm) {
  return a.sites.map(({ cell, height }, i) => {
    let p = JSON.parse(fixture)
    p.hourly.time = Array.from({ length: 36 }, (_, j) => new Date(a.open + (j - 10) * hour).toISOString().slice(0, 16))
    return { ...p, location_id: i, latitude: cell[0], longitude: cell[1], elevation: height ?? cell[2] }
  })
}
function archive() {
  let store = createMemoryStore()
  return { ...store,
    async claim(key: string, value: object) {
      if (store.data[key]) return false
      store.data[key] = value
      return true
    },
    async attempts(keys: string[]) { return keys.map(k => store.data[k] as Attempt ?? null) },
  }
}
const noop = async () => {}

describe('shadow collection', () => {
  it('stays off without a valid explicit production start date', () => {
    assert.equal(enabled('preview', first, due), false)
    assert.equal(enabled('production', undefined, due), false)
    assert.equal(enabled('production', '2027-02-30', due), false)
    assert.equal(enabled('production', date, due), false)
    assert.equal(enabled('production', first, due), true)
  })

  it('pins the requested cells, deduplicates IFS and retains only +11 through +34', () => {
    assert.equal(panel.length, 6)
    let a = panel[5]!
    assert.equal(a.request.run, first + 'T12:00')
    assert.equal(a.request.elevation, 'nan,1950,nan,nan,1950,nan,444')
    let raw = batch(a)
    raw[0].hourly_units.wind_speed_700hPa = 'undefined'
    raw[1].hourly.wind_direction_700hPa[11] = null
    let receipt = decode(a, raw, due)
    assert.equal(receipt.readings.length, 6)
    assert.deepEqual(receipt.readings[0]!.names, ['centre', 'west'])
    assert.equal(receipt.readings[0]!.wind, null)
    assert.equal(receipt.readings[1]!.wind, null)
    assert.equal(receipt.times[0], first + 'T23:00')
    assert.equal(receipt.times[23], date + 'T22:00')
    assert.equal(receipt.readings[0]!.snow.at(-1), 1.4)
  })

  it('rejects mixed runs, missing hours, wrong units, negatives and drift', () => {
    let bad = () => decode(arm, raw, due)
    let raw = batch(arm)
    assert.throws(() => decode(arm, raw, open))
    raw[0].hourly_units.precipitation = 'in'; assert.throws(bad)
    raw = batch(arm); raw[1].hourly.time[0] = 'other'; assert.throws(bad)
    raw = batch(arm); raw[0].hourly.time.splice(23, 1); assert.throws(bad)
    raw = batch(arm); raw[0].hourly.snowfall[11] = null; assert.throws(bad)
    raw = batch(arm); raw[0].hourly.precipitation[34] = -1; assert.throws(bad)
    raw = batch(arm); raw[1].longitude += 0.01; assert.throws(bad)
  })

  it('uses one delayed retry, never replaces a receipt or fetches completed arms again', async () => {
    let store = archive(), calls = 0, delay = 0
    let fetcher: typeof fetch = async url => {
      calls++
      let a = panel.find(p => String(url).endsWith(new URLSearchParams(p.request).toString()))!
      if (calls === 1) return new Response('', { status: 503 })
      return Response.json(batch(a))
    }
    await collect(due, false, store, async j => { delay = j.delaySeconds }, fetcher, () => due + 900000)
    assert.equal(delay, 2700)
    await collect(due, false, store, noop, fetcher, () => due + 900001)
    assert.equal(calls, 6)
    await collect(due, true, store, noop, fetcher, () => due + hour)
    await collect(due, true, store, noop, fetcher, () => due + hour)
    assert.equal(calls, 7)
    let result = await reliability(store, first, open)
    assert.equal(result.receipts[0]![0]!.latencySeconds, 3600)
    assert.equal(result.pass, false)
    let [row] = await studyRows(store, date, date, [], open + 40 * hour)
    assert.equal(row!.forecasts.west, 2.1)
    assert.equal(row!.panelData[2]!.sites[0]!.eastKmh, 5)
  })

  it('honours Retry-After across jobs and rejects stale slots, timeouts and late responses', async () => {
    let store = archive(), calls = 0
    let limited = async () => { calls++; return new Response('', { status: 429, headers: { 'retry-after': '4200' } }) }
    await collect(due, false, store, noop, limited, () => open)
    assert.equal(calls, 0)
    await collect(due, false, store, noop, limited, () => due)
    await collect(due, true, store, noop, limited, () => due + hour)
    assert.equal(calls, 3)
    store = archive()
    let clock = due + hour
    await collect(due, true, store, noop, async () => { clock = open; return Response.json(batch(arm)) }, () => clock)
    assert.equal((store.data[delivery(arm, true)] as Attempt).status, 'late')
    assert.ok(!store.data[arm.key])
    await collect(due, false, store, noop, async () => { throw new DOMException('timeout','TimeoutError') }, () => due)
    assert.equal((store.data[delivery(arm, false)] as Attempt).status, 'timeout')
  })

  it('counts missed jobs against all six arms using only metadata', async () => {
    let store = archive()
    for (let i = 0; i < 13; i++) {
      let t = due + i * 24 * hour
      for (let a of arms(new Date(t + 24 * hour).toISOString().slice(0, 10))) {
        await store.claim(delivery(a, false), { status: 'saved', receivedAt: new Date(t).toISOString() })
      }
    }
    let result = await reliability({ getMany: keys => {
      assert.ok(keys.every(k => k.includes(':delivery:') || k.includes(':job:')))
      return store.getMany(keys)
    } }, first, due + 14 * 24 * hour)
    assert.equal(result.pass, true)
    assert.equal(result.receipts.length, 14)
    delete store.data[delivery(arm, false)]
    assert.equal((await reliability(store, first, due + 14 * 24 * hour)).pass, false)
  })
})

function check(ms: number, newSnow: number | null, amount: number | null = 0): ReportCheck {
  return { checkedAt: new Date(ms).toISOString(), newSnow, valleyIssuedAt: null, alpineIssuedAt: null,
    alpineValidFrom: null, alpineValidTo: null, periods: [{ key: date, day: 'Wednesday', freezingLevel: null,
      ...amount === null ? { status: 'omitted', amount } : { status: 'numeric', amount } }] }
}
const peak = { date, recordedAt: date + 'T20:00Z', newSnow: 0 }
const dry = Array.from({ length: 48 }, (_, i) => check(open + i * hour / 2, 0))

describe('offline shadow observations', () => {
  it('refuses local delivery checks rather than parsing a shared outcomes file', () => {
    let result = spawnSync(process.execPath, ['app/server/shadow-cli.ts', 'delivery', '2026-12-01'], { env: {}, encoding: 'utf8' })
    assert.equal(result.status, 1)
    assert.ok(result.stderr.includes('requires read-only KV access'))
    assert.equal(result.stdout, '')
  })

  it('uses the last check strictly before each cutoff, never substitutes for omissions or ties', () => {
    let early = open - 15 * hour
    let checks = [check(open, 0, 9), check(open - 1000, 0, null), check(open - 2000, 0, 8),
      check(early, 0, 1), check(early - hour / 2, 0, 0)]
    let m = match(date, checks)
    assert.equal(m.lead1.amount, null)
    assert.equal(m.lead1.reason, 'omitted')
    assert.equal(m.lead2.amount, 0)
    assert.equal(m.lead2.age, 30)
    checks.push(check(early - hour / 2, 0, 5))
    assert.equal(match(date, checks).lead2.reason, 'tie')
    assert.equal(match(date, [check(open - hour, 0)]).lead1.reason, 'stale')
    let split = check(open - 100, 0)
    split.periods[0]!.key += ':day'
    assert.equal(match(date, [split]).lead1.reason, 'coverage')
  })

  it('accepts zero to zero but flags a carried or declining reading, gaps and a missing final check', () => {
    let before = check(open - hour / 2, 0)
    assert.deepEqual(match(date, [before, ...dry], peak).flags, [])
    assert.deepEqual(match(date, dry, peak).flags, ['opening'])
    let m = match(date, [check(open - 1000, 4), check(open, 4), dry.at(-1)!, check(open + 24 * hour - 1, null)], { ...peak, newSnow: 4 })
    assert.equal(m.actual, 0)
    assert.deepEqual(m.flags, ['later-null', 'carry', 'decrease', 'gap', 'peak'])
    assert.equal(match(date, [before, ...dry, check(open, 3)], peak).actual, null)
  })

  it('reads both earlier sets, keeps Audit carry separate, and refuses sealed or incomplete periods before any reads', async () => {
    let store = createMemoryStore({ ['forecast:' + date]: { date, history: [
      { firstSeen: new Date(open - 40 * hour).toISOString(), amount: 6 },
      { firstSeen: new Date(open).toISOString(), amount: 8 }] }, ['newsnow:' + date]: peak })
    let reads: string[] = []
    await store.addMember('report-checks:v1:' + first, check(open - 15 * hour - 1000, 0, 3))
    await store.addMember('report-checks:v1:' + first, check(open - 1000, 0, null))
    for (let c of dry) await store.addMember('report-checks:v1:' + date, c)
    let read = (d: string) => studyRows({ ...store, members: key => { reads.push(key); return store.members(key) } }, d, d, [], open + 40 * hour)
    await assert.rejects(() => read('2027-02-20'))
    await assert.rejects(() => read('2027-03-03'))
    await assert.rejects(() => read('2027-11-11'))
    assert.equal(reads.length, 0)
    let [row] = await read(date)
    assert.equal(reads.length, 3)
    assert.equal(row!.forecasts.lead1, null)
    assert.equal(row!.forecasts.lead2, 3)
    assert.equal(row!.forecasts.fallback, 6)
  })

  it('matches airport water by 24 unique, unflagged UTC hours only', () => {
    let hours = Array.from({ length: 24 }, (_, i) => ({ CLIMATE_IDENTIFIER: '1176755', UTC_DATE: new Date(open + (i + 1) * hour).toISOString().slice(0, 19),
      PRECIP_AMOUNT: 1, PRECIP_AMOUNT_FLAG: null, FLAG: null }))
    assert.equal(airportWater(date, hours), 24)
    assert.equal(airportWater(date, hours.slice(1)), null)
    assert.equal(airportWater(date, [...hours, hours[0]!]), null)
    assert.equal(airportWater(date, [{ ...hours[0]!, PRECIP_AMOUNT_FLAG: 'T' }, ...hours.slice(1)]), null)
  })
})
