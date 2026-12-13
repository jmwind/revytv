import * as assert from 'remix/assert'
import { describe, it } from 'remix/test'

import { getCalendarData } from '../app/server/calendar-data.ts'
import { createMemoryStore } from '../app/server/storage.ts'

describe('getCalendarData', () => {
  it('includes leap day, merges forecast periods chronologically and keeps only the previous autumn totals', async () => {
    let record = (amount: number, firstSeen: string) => ({ history: [{ amount, firstSeen, freezingLevel: null }] })
    let store = createMemoryStore({
      'forecast:2024-02-29': record(2, '2024-02-28T12:00:00Z'),
      'forecast:2024-02-29:night': record(5, '2024-02-29T19:00:00Z'),
      'forecast:2024-02-29:day': record(6, '2024-02-29T20:00:00Z'),
      'forecast:2025-01-01': record(8, '2024-12-31T23:00:00Z'),
      'newsnow:2023-12-31': { date: '2023-12-31', newSnow: 3 },
      'newsnow:2024-12-31': { date: '2024-12-31', newSnow: 12 },
      'snowfall:2023-09-30': { date: '2023-09-30', seasonTotal: 3 },
      'snowfall:2023-10-01': { date: '2023-10-01', seasonTotal: 6 },
      'snowfall:2024-01-01': { date: '2024-01-01', seasonTotal: 211 },
      'snowfall:2025-01-01': { date: '2025-01-01', seasonTotal: 307 },
    })
    let result = await getCalendarData(2024, store)
    assert.equal(result.count, 1)
    let leap = result.data['2024-02-29']
    assert.deepEqual(leap?.history.map((r) => r.amount), [2, 5, 6])
    assert.equal(leap?.delta, 4)
    assert.deepEqual(Object.keys(result.newSnow), ['2024-12-31'])
    assert.deepEqual(Object.keys(result.snowfall), ['2023-10-01', '2024-01-01'])
  })
})
