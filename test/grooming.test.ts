import * as assert from 'remix/assert'
import { describe, it } from 'remix/test'

import { normalizeRunName, parseGroomingReport } from '../app/server/grooming.ts'

const SAMPLE_HTML = `
<table>
  <tr>
    <td class="run-difficulty green"></td>
    <td class="run-name">The Last Spike</td>
    <td class="run-info">
      <span class="run-status run-status--open"><span class="status-text">Open</span></span>
      <svg><use xlink:href="#groomed"></use></svg>
    </td>
  </tr>
  <tr>
    <td class="run-difficulty blue"></td>
    <td class="run-name">Snow Rodeo</td>
    <td class="run-info">
      <span class="run-status run-status--open"><span class="status-text">Open</span></span>
      <svg><use xlink:href="#ungroomed"></use></svg>
    </td>
  </tr>
  <tr>
    <td class="run-difficulty black"></td>
    <td class="run-name">Kill The Banker</td>
    <td class="run-info">
      <span class="run-status run-status--closed"><span class="status-text">Closed</span></span>
    </td>
  </tr>
  <tr>
    <td class="run-difficulty green"></td>
    <td class="run-name">The Last Spike</td>
    <td class="run-info">
      <span class="run-status run-status--closed"><span class="status-text">Closed</span></span>
    </td>
  </tr>
</table>
`

describe('parseGroomingReport', () => {
  it('parses open and groomed status and deduplicates multi-zone runs', () => {
    let parsed = parseGroomingReport(SAMPLE_HTML)
    assert.equal(parsed.totalCount, 3)
    assert.equal(parsed.openCount, 2)
    assert.equal(parsed.groomedCount, 1)

    let lastSpike = parsed.runs.find((r) => normalizeRunName(r.name) === 'last spike')
    assert.ok(lastSpike)
    assert.equal(lastSpike.open, true)
    assert.equal(lastSpike.groomed, true)

    let snowRodeo = parsed.runs.find((r) => normalizeRunName(r.name) === 'snow rodeo')
    assert.ok(snowRodeo)
    assert.equal(snowRodeo.open, true)
    assert.equal(snowRodeo.groomed, false)

    let banker = parsed.runs.find((r) => normalizeRunName(r.name) === 'kill the banker')
    assert.ok(banker)
    assert.equal(banker.open, false)
    assert.equal(banker.groomed, false)
  })
})
