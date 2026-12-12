import { readFileSync } from 'node:fs'
import * as assert from 'remix/assert'
import { describe, it } from 'remix/test'

import { normalizeRunName, parseGroomingReport } from '../app/server/grooming.ts'
import { SKI_RUNS } from '../app/ui/public/mackenzie-terrain.ts'
import { matchRun } from '../app/ui/zone-status.tsx'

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
  it('parses open and groomed status and deduplicates rows within a section', () => {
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

describe('3D run status', () => {
  let html = readFileSync(new URL('./fixtures/grooming.html', import.meta.url), 'utf8')
  let { runs, openCount } = parseGroomingReport(html)

  it('keeps different conditions on the upper, middle and lower sections of one run', () => {
    assert.equal(openCount, 0)
    assert.equal(runs.filter((r) => r.name === 'The Last Spike').length, 3)
    for (let name of ['The Last Spike', 'Snow Rodeo']) {
      let paths = SKI_RUNS.filter((path) => path.n === name)
      assert.equal(new Set(paths.map((p) => p.area)).size, 3)
      for (let path of paths) {
        let upper = path.area === 'Stoke Chair'
        let expected = name === 'Snow Rodeo' ? 'Marginal' : 'Groomed'
        let result = matchRun(path, runs, [])
        assert.equal(result.status, upper ? expected : 'Closed')
        assert.equal(result.groomed, upper && name === 'The Last Spike')
      }
    }
  })

  it('matches the resort spelling and leading articles on real map paths', () => {
    for (let name of ['Blow Down', 'The Ripper Connector', 'Bacon & Eggs']) {
      let path = SKI_RUNS.find((p) => p.n === name)
      assert.ok(path)
      assert.equal(matchRun(path, runs, []).status, 'Groomed')
    }
  })

  it('requires an explicit report for the matching section', () => {
    let path = SKI_RUNS.find((p) => p.n === 'Snow Rodeo' && p.area === 'Stoke Chair')
    assert.ok(path)
    let report = parseGroomingReport('<h2>Stoke Chair</h2>' + SAMPLE_HTML)
    assert.equal(matchRun(path, report.runs, []).status, 'Open')
    assert.equal(matchRun(path, runs.filter((r) => r.area !== path.area), []).status, 'Not reported')
    let unknown = parseGroomingReport('<h2>Stoke Chair</h2><tr><td class="run-name">Snow Rodeo</td><td class="run-info">Pending</td></tr>')
    assert.equal(matchRun(path, unknown.runs, []).status, 'Not reported')
    assert.equal(matchRun({ ...path, n: undefined }, runs, []).status, 'Not reported')
  })

  it('uses exact zone names without spreading a closure to nearby runs', () => {
    let path = SKI_RUNS.find((p) => p.n === 'Kill The Banker')
    assert.ok(path)
    let zone = { name: 'Kill the Banker', state: 'closed' as const, label: 'Closed' }
    assert.equal(matchRun(path, runs, [zone]).status, 'Closed')
    assert.equal(matchRun({ ...path, n: 'SWF' }, runs, [zone]).status, 'Not reported')
  })
})
