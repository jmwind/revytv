import * as assert from 'remix/assert'
import { jsx } from 'remix/component/jsx-runtime'
import { renderToString } from 'remix/component/server'
import { describe, it } from 'remix/test'

import { getMinReports, parseMinReports } from '../app/server/min-reports.ts'
import { createMemoryStore } from '../app/server/storage.ts'
import { MinReports } from '../app/ui/min-reports.tsx'

const asulkan = {
  submissionID: 'asulkan', date: '2026-12-11', submissionDatetime: '2026-12-12T02:00:00Z',
  location: { latitude: 51.22065, longitude: -117.4703 }, region: 'Selkirks',
}
const frisby = {
  submissionID: 'frisby', date: '2026-12-06',
  location: { latitude: 51.11384, longitude: -118.284 }, region: 'Monashees',
}

function read(...items: unknown[]) {
  return parseMinReports({ items }, '2026-12-06', '2026-12-12')
}

describe('parseMinReports', () => {
  it('groups by coordinates, excluding Quartz Creek, distant sites and marked in-bounds reports', () => {
    let reports = read(
      frisby, asulkan, asulkan,
      { ...asulkan, submissionID: 'balu', location: { latitude: 51.28466, longitude: -117.58107 } },
      { ...asulkan, submissionID: 'quartz', location: { latitude: 51.36715, longitude: -117.33194 } },
      { ...frisby, submissionID: 'far', location: { latitude: 50.67, longitude: -118.2 } },
      { ...frisby, submissionID: 'rmr', title: 'RMR in bounds North Bowl', location: { latitude: 50.96122, longitude: -118.10311 } },
    )
    assert.deepEqual(reports.map((r) => [r.id, r.area, r.date]), [
      ['asulkan', 'glacier', '2026-12-11'], ['balu', 'glacier', '2026-12-11'], ['frisby', 'revelstoke', '2026-12-06'],
    ])
  })

  it('keeps an intact sentence, signs and slide detail without retaining personal identifiers', () => {
    let reports = read({
      ...asulkan, userID: 'private', username: 'private', title: 'Trees',
      comments: 'We took the usual approach. We did not see shooting cracks. A very long day.',
      instability: ['newSnow', 'newSnow', 'shootingCracks', 'unknown'], caught: 'yes',
      avalanches: [{ startedBy: ['remote'], size: '2.5', elevation: 'treeline', problem: 'persistentSlab' }],
      images: [{ url: 'https://res.cloudinary.com/avcan-min/image/upload/v123/min/prod/photo-id.jpg' }],
    })
    assert.deepEqual(reports, [{
      id: 'asulkan', date: '2026-12-11', area: 'glacier', region: 'Selkirks', title: 'Trees',
      submittedAt: '2026-12-12T02:00:00.000Z', postedDate: '2026-12-11',
      excerpt: 'We did not see shooting cracks.', signs: ['new snow', 'shooting cracks'],
      avalanche: true, caught: true, remote: true, detail: 'Size 2.5 persistent slab at treeline',
      photos: 1, thumbnail: 'https://res.cloudinary.com/avcan-min/image/upload/w_400/v123/min/prod/photo-id.jpg',
    }])
  })

  it('orders by submission time in each local day, including late trip reports', () => {
    let reports = read(asulkan,
      { ...asulkan, submissionID: 'morning', date: '2026-12-12', submissionDatetime: '2026-12-12T17:00:00Z' },
      { ...asulkan, submissionID: 'late', date: '2026-12-10', submissionDatetime: '2026-12-12T20:00:00Z' },
      { ...frisby, submissionDatetime: 'invalid' })
    assert.deepEqual(reports.map(r => [r.id, r.postedDate]), [
      ['late', '2026-12-12'], ['morning', '2026-12-12'], ['asulkan', '2026-12-11'], ['frisby', '2026-12-06'],
    ])
    assert.equal(reports[3]?.submittedAt, null)
  })

  it('counts a report once even when it contains multiple avalanches', () => {
    let reports = read({ ...asulkan, avalanches: [
      { size: '1', problem: 'windSlab', startedBy: ['remote'] }, { size: 3, startedBy: ['natural'] },
    ] })
    assert.equal(reports.length, 1)
    assert.equal(reports[0]?.remote, true)
    assert.equal(reports[0]?.detail, 'Avalanches up to size 3')
  })

  it('ignores malformed, future or old records and blocks third-party photo URLs', () => {
    let reports = read(null, {}, { ...asulkan, date: '2026-12-05' }, { ...frisby, date: '2026-12-13' },
      { ...asulkan, submissionID: '../other' }, { ...frisby, location: null },
      { ...frisby, images: [{ url: 'https://res.cloudinary.com.example.org/photo.jpg' }], avalanches: [null, {}] })
    assert.equal(reports.length, 1)
    assert.equal(reports[0]?.thumbnail, null)
    assert.equal(reports[0]?.avalanche, false)
    assert.equal(reports[0]?.excerpt, '')
    assert.deepEqual(read(), [])
    assert.throws(() => parseMinReports({}, '2026-12-06', '2026-12-12'), /Missing MIN/)
  })
})

describe('MIN dates', () => {
  it('labels new posts in resort time, preserves the observation date and clears badges at midnight', async () => {
    let reports = read(asulkan,
      { ...asulkan, submissionID: 'late', submissionDatetime: '2026-12-12T20:00:00Z' },
      { ...frisby, date: '2026-12-12' })
    let render = (to: string) => renderToString(jsx(MinReports, {
      feed: { reports, to, from: '2026-12-06', fetchedAt: '2026-12-12T21:00:00Z', stale: false },
    }))
    let html = await render('2026-12-12')
    assert.equal(html.match(/class="today"/g)?.length, 2)
    assert.ok(html.includes('>Today</span>'))
    assert.ok(html.includes('>Posted today</span>'))
    assert.ok(html.includes('Observed <time datetime="2026-12-11"'))
    assert.ok(!(await render('2026-12-13')).includes('class="today"'))
  })
})

describe('getMinReports', () => {
  it('requests seven resort dates, reuses a fresh result and refreshes at 20 minutes', async () => {
    let requests: string[] = []
    let deps = {
      storage: createMemoryStore(),
      fetch: (async (url) => {
        requests.push(String(url))
        return Response.json({ items: [frisby, asulkan] })
      }) as typeof fetch,
    }
    let result = await getMinReports(new Date('2026-12-12T04:00Z'), deps)
    assert.match(requests[0]!, /fromdate=2026-12-05&todate=2026-12-11&bbox=/)
    assert.equal(result.stale, false)
    assert.deepEqual(await getMinReports(new Date('2026-12-12T04:19Z'), deps), result)
    assert.equal(requests.length, 1)
    await getMinReports(new Date('2026-12-12T04:20Z'), deps)
    assert.equal(requests.length, 2)
  })

  it('refreshes across local midnight, flags stale data, drops old reports and expires after six hours', async () => {
    let storage = createMemoryStore()
    let items = [{ ...asulkan, date: '2025-12-11' }, { ...frisby, date: '2025-12-05' }]
    let fresh = await getMinReports(new Date('2025-12-12T07:55Z'), {
      storage, fetch: (async () => Response.json({ items })) as typeof fetch,
    })
    assert.equal(fresh.reports.length, 2)
    let offline = { storage, fetch: (async () => new Response(null, { status: 503 })) as typeof fetch }
    let stale = await getMinReports(new Date('2025-12-12T08:05Z'), offline)
    assert.equal(stale.stale, true)
    assert.equal(stale.to, '2025-12-12')
    assert.deepEqual(stale.reports.map((r) => r.id), ['asulkan'])
    await assert.rejects(() => getMinReports(new Date('2025-12-12T13:55Z'), offline), /503/)
  })
})
