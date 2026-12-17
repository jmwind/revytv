import * as assert from 'remix/assert'
import { describe, it } from 'remix/test'
import { preparePowAlert } from '../app/server/pow-alert.ts'
import type { ForecastDay } from '../app/server/snow-report.ts'
import { exampleForecast, maxDays, powEmail, readRule, ruleLabel } from '../app/ui/public/pow-alert.ts'

// The UTC date has rolled over. In Revelstoke it is still Dec 30.
const fetchedAt = '2026-12-31T02:00:00Z'

function day(actualDate: string, amount: number, yesterday?: number): ForecastDay {
  return {
    day: 'Thursday',
    actualDate,
    amount,
    freezingLevel: 900,
    description: null,
    history: [
      ...(yesterday == null
        ? []
        : [{ amount: yesterday, firstSeen: '2026-12-29T20:00:00Z', freezingLevel: 900 }]),
      { amount, firstSeen: fetchedAt, freezingLevel: 900 },
    ],
  }
}

const report = {
  fetchedAt,
  forecast: [
    { ...day('2026-12-30', 40), day: 'Tonight' },
    day('2026-12-31', 9, 5),
    day('2027-01-01', 12, 9),
    day('2027-01-02', 0),
  ],
}

describe('Pow alert windows', () => {
  it('accepts custom whole centimetres and full days only', () => {
    assert.deepEqual(readRule('17', '5'), { minimum: 17, days: 5 })
    for (let bad of [null, '', '0', '-1', '1.5', '2e1', 'foo', '301']) assert.equal(readRule(bad, '2'), null)
    for (let bad of [null, '', '0', '-1', '1.5', '8']) assert.equal(readRule('25', bad), null)
  })

  it('sums only the selected resort dates and compares forecasts for those exact dates', () => {
    let result = preparePowAlert({ minimum: 21, days: 2 }, report)
    assert.deepEqual(result?.forecast, { start: '2026-12-31', daily: [9, 12], previous: 14 })
    assert.ok(result?.subject.includes('21 cm forecast over the next 2 days'))
    assert.ok(result?.html.includes('↑ 7 cm'))
    assert.ok(result?.html.includes('Running total'))
    assert.ok(!result?.html.includes('var(--'))
    assert.equal(preparePowAlert({ minimum: 22, days: 2 }, report), null)
    assert.equal(preparePowAlert({ minimum: 21, days: 1 }, report), null)
  })

  it('honours tomorrow-only legacy requests and never adds tonight', () => {
    let result = preparePowAlert({ minimum: 9 }, report)
    assert.deepEqual(result?.forecast.daily, [9])
    assert.ok(result?.subject.includes('tomorrow'))
    assert.equal(preparePowAlert({ minimum: 10 }, report), null)
    assert.equal(ruleLabel({ minimum: 9, days: 1 }), '9 cm or more tomorrow')
  })

  it('accepts real zeros, omits unknown comparisons and skips incomplete or duplicated dates', () => {
    let rule = { minimum: 9, days: 3 }
    let result = preparePowAlert(rule, report)
    assert.deepEqual(result?.forecast.daily, [9, 12, 0])
    assert.equal(result?.forecast.previous, null)
    assert.ok(!result?.html.includes('Yesterday'))
    assert.equal(preparePowAlert({ ...rule, days: 4 }, report), null)
    assert.equal(
      preparePowAlert(rule, { fetchedAt, forecast: [...report.forecast, day('2027-01-01', 1)] }),
      null,
    )
  })

  it('keeps the preview chart and totals consistent for all windows', () => {
    for (let days = 1; days <= maxDays; days++)
      for (let minimum of [1, 17, 20, 77, 300]) {
        let rule = { minimum, days }
        let data = exampleForecast(rule)
        let total = data.daily.reduce((n, x) => n + x, 0)
        let html = powEmail(rule, data, true)
        assert.equal(data.daily.length, days)
        assert.equal(total, minimum + 4)
        assert.ok(html.includes(total + ' cm'))
        assert.ok(html.includes(ruleLabel(rule)))
        assert.equal(html.match(/scope="col"/g)?.length, days)
        assert.ok(!html.includes('NaN'))
      }
  })
})
