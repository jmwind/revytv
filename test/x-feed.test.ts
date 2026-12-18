import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as assert from 'remix/assert'
import { jsx } from 'remix/component/jsx-runtime'
import { renderToString } from 'remix/component/server'
import { describe, it } from 'remix/test'
import { XPage } from '../app/actions/x-page.tsx'
import { localCommunity } from '../app/server/community.ts'
import { shiftDate } from '../app/server/forecast-totals.ts'
import { createMemoryStore } from '../app/server/storage.ts'
import { draftDay, loadFeed, type Draft } from '../app/server/x-feed.ts'
import type { SnowDay } from '../app/ui/public/accuracy.ts'

function day(date: string, actual: number | null, ...forecasts: (number | null)[]): SnowDay {
  return { date, actual, forecasts }
}

describe('X drafts', () => {
  it('scores completed Revelstoke dates, skips gaps and freezes each draft across visits and votes', async () => {
    let dir = mkdtempSync(join(tmpdir(), 'truflake-x-'))
    try {
      let path = join(dir, 'community.json')
      let db = localCommunity(path)
      let now = new Date('2026-12-10T01:00Z') // Dec 9 in Revy
      let store = createMemoryStore()
      for (let date of ['2026-11-23', '2026-12-06', '2026-12-08', '2026-12-09']) {
        store.data['newsnow:' + date] = { date, recordedAt: date + 'T18:00Z', newSnow: date === '2026-12-06' ? 0 : 9 }
      }
      store.data['forecast:2026-12-06'] = { _isMock: true, history: [{ firstSeen: '2026-12-05T16:00Z', amount: 99 }] }
      store.data['forecast:2026-12-08'] = { history: [
        { firstSeen: '2026-12-07T16:00Z', amount: 27 },
        { firstSeen: '2026-12-07T23:00Z', amount: 4 }, // after reset
      ] }
      let { drafts } = await loadFeed(db, 'a', now, store)
      assert.deepEqual(drafts.map(d => d.date), ['2026-12-08', '2026-12-06'])
      let [miss, dry] = drafts as [Draft, Draft]
      assert.equal(dry.forecast, null)
      assert.equal(dry.actual, 0)
      assert.equal(miss.topic, 'Powder deficit')
      assert.ok(miss.text.includes('27 cm') && miss.text.includes('9 cm'))
      let { date, voice } = miss
      await db.saveDrafts([{ ...miss, text: 'changed' }])
      assert.equal(await db.rate('2026-12-07', 'a', 1), false)
      for (let visitor of ['a', 'a', 'b']) await db.rate(date, visitor, 1)
      assert.equal((await db.feed('a', [date])).scores[voice], 2)
      await db.rate(date, 'a', -1)
      assert.equal((await db.feed('a', [date])).scores[voice], 0)
      assert.equal((await db.feed('b', [date])).ratings[date], 1)
      let reloaded = await loadFeed(localCommunity(path), 'a', now, createMemoryStore())
      assert.deepEqual(reloaded.drafts, drafts)
      assert.equal(reloaded.ratings[date], -1)
      await db.rate(date, 'a', 0)
      assert.equal((await db.feed('a', [date])).scores[voice], 1)
      let html = await renderToString(jsx(XPage, { shell: { stylesheetHref: '/app.css' }, feed: reloaded }))
      assert.ok(html.includes('noindex,nofollow'))
      assert.ok(html.includes('Biggest whiff · 18 cm short'))
      assert.ok(html.includes('href="#draft-2026-12-08"'))
      assert.equal(html.match(/aria-pressed="true"/g)?.length, 1)
      assert.equal(html.match(/name="vote"/g)?.length, 4)
      assert.ok(!html.includes('href="/x"'))
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('only adds consecutive, complete observations and distinguishes revised forecasts from misses', () => {
    let week = Array.from({ length: 7 }, (_, i) => day(shiftDate('2026-12-09', i), 10, 10))
    let draft = (days: SnowDay[]) => draftDay(days, [], {})
    assert.ok(draft(week)?.text.includes('70 cm'))
    week[3]!.actual = null
    assert.equal(draft(week)?.topic, 'Called it')
    assert.equal(draft([day('2026-12-08', null, 27)]), null)
    let pair = [day('2026-12-15', 15, 1), day('2026-12-16', 14, 1)]
    assert.ok(draft(pair)?.text.includes('29 cm'))
    pair[0]!.date = '2026-12-14'
    assert.equal(draft(pair)?.topic, 'Bonus snow')
    assert.equal(draft([day('2026-12-14', 9, 4, 6, 9, 25)])?.topic, 'Vanishing act')
    assert.equal(draft([day('2026-12-14', 9, 13)])?.topic, 'Fresh snow')
    assert.equal(draft([day('2026-12-14', 9, 14)])?.topic, 'Powder deficit')
  })

  it('changes voice frequency with feedback, avoids repeat jokes and keeps drafts short', () => {
    let count = (score: number) => {
      let n = 0
      for (let i = 0; i < 120; i++) {
        let d = day(shiftDate('2026-12-01', i), 0, 32)
        let draft = draftDay([d], [], { Baked: score })!
        if (draft.voice === 'Baked') n++
        assert.ok(draft.text.length <= 280)
        assert.ok(draft.text.includes('32 cm'))
        assert.ok(draftDay([d], [draft], { Baked: score })!.text !== draft.text)
      }
      return n
    }
    assert.ok(count(-1) < count(0) && count(0) < count(1))
  })
})
