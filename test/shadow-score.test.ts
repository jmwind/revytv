import * as assert from 'remix/assert'
import { describe, it } from 'remix/test'
import { scoreStudy, type Row } from '../app/server/shadow-score.ts'

function season(n = 60, start = 0): Row[] {
  return Array.from({ length: n }, (_, i) => {
    let actual = i % 4 === 0 ? 10 : 0
    return {
      date: new Date(Date.UTC(2027, 0, i + start + 1)).toISOString().slice(0, 10), actual, peak: actual, flags: [],
      forecasts: { audit: 0, lead1: 0, lead2: 0, west: 0, continental: 0, ifs: actual ? 6.3 : 0,
        ifs10: actual ? 9 : 0, five: 5, fallback: 0 },
    }
  })
}
const training = season(20, -20)

describe('shadow study', () => {
  it('freezes the training cutoff and median and resamples whole paired blocks including dry days', () => {
    let result = scoreStudy(training, season())
    assert.equal(result.thresholdMm, 9)
    assert.equal(result.medianCm, 0)
    assert.equal(result.clean.storms, 15)
    assert.equal(result.clean.corrected?.hits, 15)
    assert.equal(result.clean.scores.ifs10!.bias, -0.25)
    assert.equal(result.clean.scores.median!.mae, 2.5)
    assert.equal(result.clean.lower!.powder, 1)
    assert.ok(result.clean.lower!.depth > 0 && result.clean.lower!.depth < result.clean.maeGain!)
    assert.equal(result.powderTrial, true)
    assert.equal(result.depthTrial, true)
    let changed = season()
    for (let d of changed) if (d.actual) d.forecasts.ifs = 6
    let miss = scoreStudy(training, changed)
    assert.equal(miss.thresholdMm, 9)
    assert.equal(miss.clean.corrected?.misses, 15)
    assert.equal(miss.powderTrial, false)
  })

  it('retains independent coverage and cut diagnostics without inventing data or splitting at gaps', () => {
    let days = season(9)
    days[2]!.actual = null
    days[3]!.forecasts.west = NaN
    days[4]!.forecasts.lead2 = 12
    days[6]!.flags.push('reset')
    let result = scoreStudy(training, days)
    assert.equal(result.excluded.holdout.missing, 1)
    assert.equal(result.excluded.holdout.flags.reset, 1)
    assert.equal(result.ambiguous.west!.n, 1)
    assert.equal(result.clean.independent.lead2!.n, 7)
    assert.equal(result.clean.common, 6)
    assert.equal(result.clean.storms, 1)
    assert.equal(result.clean.ready, false)
    assert.equal(result.leadCuts[2]!.cut.lead2.mae, 2)
    assert.equal(result.leadCuts[2]!.cut.lead1.mae, 10)
  })

  it('vetoes a clean win when peak or flagged observations reverse it, without mutating observations', () => {
    let days = season(80)
    for (let d of days) if (!d.actual) d.peak = 10
    let result = scoreStudy(training, days)
    assert.equal(result.clean.powderPass, true)
    assert.equal(result.peak.ready, false)
    assert.equal(result.powderTrial, false)
    assert.equal(days[1]!.actual, 0)
    for (let d of days.slice(-16)) {
      d.flags.push('suspect')
      d.forecasts.ifs = 8
    }
    let flagged = scoreStudy(training, days)
    assert.equal(flagged.usable, true)
    assert.equal(flagged.clean.powderPass, true)
    assert.equal(flagged.includingFlags.corrected?.falseAlarms, 12)
    assert.equal(flagged.includingFlags.powderPass, false)
    days[0]!.flags.push('suspect')
    assert.equal(scoreStudy(training, days).usable, false)
  })

  it('does not pass a gain concentrated in two storms', () => {
    let days = season()
    for (let d of days.slice(8)) d.forecasts.lead2 = d.actual
    let result = scoreStudy(training, days)
    assert.ok(result.clean.csiGain! > 0.1)
    assert.equal(result.clean.lower!.powder, 0)
    assert.equal(result.powderTrial, false)
  })

  it('requires common availability and improvements against the strongest comparators', () => {
    let days = season(80)
    for (let d of days.slice(-9)) d.forecasts.audit = null
    assert.equal(scoreStudy(training, days).clean.ready, false)
    for (let d of days) d.forecasts.audit = d.actual
    let tied = scoreStudy(training, days)
    assert.equal(tied.clean.csiGain, 0)
    assert.equal(tied.powderTrial, false)
    assert.equal(tied.depthTrial, false)
    for (let d of days) {
      d.forecasts.audit = 0
      d.forecasts.west = d.actual
    }
    let raw = scoreStudy(training, days)
    assert.equal(raw.clean.csiGain, 1)
    assert.equal(raw.powderTrial, false)
    assert.equal(scoreStudy([], []).thresholdMm, null)
  })
})
