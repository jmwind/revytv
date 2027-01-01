import { readFileSync } from 'node:fs'
import { shiftDate } from './forecast-totals.ts'
import { reliability, studyRows, type AirportHour } from './shadow-study.ts'
import { scoreStudy } from './shadow-score.ts'
import { storage, useUpstash } from './storage.ts'

class Usage extends Error {}

async function freeze(first: string, start: string, through: string) {
  if (first >= start) throw new Usage('First slot must precede training targets')
  let training = await studyRows(storage, start, through, [])
  if (training.length < 2 || training.slice(-2).some(d => d.actual !== 0 || d.flags.length)) {
    throw new Usage('Training must end with two verified dry days')
  }
  let { medianCm, thresholdMm, excluded } = scoreStudy(training, [])
  if ((excluded.training.fraction ?? 0) < 0.8) throw new Usage('Resolve training reset coverage before calibration')
  return { training, candidate: { first, start, through, medianCm, thresholdMm } }
}

async function run() {
  // Local storage would parse all observations, even for one metadata key.
  if (!useUpstash()) throw new Usage('Shadow requires read-only KV access. Local data is never loaded.')
  let [mode, arg, start, through] = process.argv.slice(2)
  if (mode === 'delivery' && arg) return reliability(storage, arg)
  if (mode === 'freeze' && arg && start && through) {
    await reliability(storage, arg)
    return (await freeze(arg, start, through)).candidate
  }
  if (mode !== 'score' || !arg || !start) throw new Usage('Expected delivery FIRST_SLOT, freeze FIRST_SLOT START THROUGH or score CANDIDATE.json END [airport.geojson]')
  let end = start, path = through
  let saved = JSON.parse(readFileSync(arg, 'utf8'))
  let delivery = await reliability(storage, saved.first)
  let { training, candidate } = await freeze(saved.first, saved.start, saved.through)
  if (candidate.medianCm !== saved.medianCm || candidate.thresholdMm !== saved.thresholdMm) {
    throw new Usage('Training no longer matches the frozen candidate')
  }
  let airport: AirportHour[] = path ? JSON.parse(readFileSync(path, 'utf8')).features.map((f: { properties: AirportHour }) => f.properties) : []
  let holdout = await studyRows(storage, shiftDate(candidate.through, 1), end, airport)
  let skill = scoreStudy(training, holdout)
  return {
    delivery, skill, eligible: { powder: delivery.pass && skill.powderTrial, depth: delivery.pass && skill.depthTrial },
    holdout,
  }
}

run().then(result => console.log(JSON.stringify(result, null, 2))).catch(error => {
  console.error(error instanceof Usage ? error.message : 'Shadow read failed. Check access, inputs and closed post-checkpoint dates.')
  process.exitCode = 1
})
