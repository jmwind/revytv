import * as assert from 'remix/assert'
import { jsx } from 'remix/component/jsx-runtime'
import { renderToString } from 'remix/component/server'
import { describe, it } from 'remix/test'

import { ForecastStrip, type ForecastDayLite } from '../app/ui/public/forecast-strip.tsx'

async function profile(...levels: ForecastDayLite['freezingLevel'][]) {
  let days = levels.map((freezingLevel, i) => ({
    day: 'Day ' + i, freezingLevel, amount: 0, description: null, history: [],
  }))
  let html = await renderToString(jsx(ForecastStrip, { days }))
  return html.slice(html.indexOf('class="profile"'), html.indexOf('class="foot-bar"'))
}

describe('Desktop freezing level', () => {
  it('aligns readings with their periods and breaks the line over missing data', async () => {
    let chart = await profile('valley bottom', 700, null, 1500, 1500)
    let line = chart.match(/<path d="([^"]*)"/)?.[1]
    assert.deepEqual(line?.match(/[ML][\d.]+/g), ['M10', 'L30', 'M70', 'L90'])
    assert.ok(chart.includes('class="point missing"'))
    assert.ok(chart.includes('>Valley</span>'))
  })

  it('only marks levels above Mid Gon as warm and keeps exact values beyond the plot', async () => {
    let chart = await profile(800, 801, 3000)
    assert.deepEqual(Array.from(chart.matchAll(/class="(point[^"]*)"/g), m => m[1]),
      ['point', 'point warm', 'point warm high'])
    assert.ok(chart.includes('>3000 m</span>'))
  })

  it('does not plot a zero elevation when no freezing levels are reported', async () => {
    let chart = await profile(null, null)
    assert.equal(chart.match(/class="point missing"/g)?.length, 2)
    assert.ok(!chart.includes('class="marker"'))
  })
})

describe('Forecast amounts', () => {
  it('shows each period on its own, without a running total', async () => {
    let days = [3, 5, 7].map((amount, i) => ({
      day: 'Day ' + i, freezingLevel: null, amount, description: null, history: [],
    }))
    let html = await renderToString(jsx(ForecastStrip, { days }))
    assert.ok(!/cumulative|running/i.test(html))
    assert.ok(!/>(8|15)</.test(html))
  })
})
