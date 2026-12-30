import * as assert from 'remix/assert'
import { jsx } from 'remix/component/jsx-runtime'
import { renderToString } from 'remix/component/server'
import { describe, it } from 'remix/test'

import { ForecastStrip, RevisionChart, type ForecastDayLite } from '../app/ui/public/forecast-strip.tsx'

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

describe('Forecast history', () => {
  let revision = (firstSeen: string, amount: number) => ({ firstSeen, amount, freezingLevel: 900 })
  let render = (history: ReturnType<typeof revision>[]) => renderToString(jsx(RevisionChart, { history }))

  it('spaces points by time, labels the range and starts on the newest forecast', async () => {
    let html = await render([
      revision('2026-01-01T20:00:00Z', 2),
      revision('2026-01-02T20:00:00Z', 8),
      revision('2026-01-05T20:00:00Z', 5),
    ])
    assert.deepEqual(html.match(/points="([^"]*)"/)?.[1]?.split(' ').map((p) => Number(p.split(',')[0])), [0, 25, 100])
    let axis = html.slice(html.indexOf('class="axis"'), html.indexOf('class="reading"'))
    assert.deepEqual(axis.match(/Jan \d/g), ['Jan 1', 'Jan 2', 'Jan 4', 'Jan 5'])
    let reading = html.slice(html.indexOf('class="reading"')).replace(/<[^>]*>/g, '')
    assert.ok(reading.includes('Jan 5') && reading.includes('5 cm') && reading.includes('-3'))
  })

  it('shows the figures alone for one forecast, and says when there are none', async () => {
    let one = await render([revision('2026-01-01T20:00:00Z', 2)])
    assert.ok(!one.includes('role="slider"') && one.includes('2 cm'))
    assert.ok((await render([])).includes('No recorded forecasts'))
  })
})
