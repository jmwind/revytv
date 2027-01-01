export type Row = {
  date: string
  actual: number | null
  peak: number | null
  flags: string[]
  forecasts: Record<string, number | null>
}

type Day = Row & { actual: number }
const resort = ['audit', 'lead1', 'lead2']
const raw = ['west', 'continental', 'ifs', 'ifs10']
const arms = [...resort, ...raw, 'five', 'fallback']
const valid = (x: number | null | undefined): x is number => x != null && Number.isFinite(x) && x >= 0
const observed = (row: Row): row is Day => valid(row.actual)
const ratio = (x: number, n: number) => n ? x / n : null

function metrics(days: Day[], key: string, thresholdMm?: number) {
  let n = 0, actual = 0, forecast = 0, error = 0
  let hits = 0, misses = 0, falseAlarms = 0, dry = 0, dryAlarms = 0
  for (let day of days) {
    let cm = day.forecasts[key]
    if (!valid(cm)) continue
    n++
    actual += day.actual
    forecast += cm
    error += Math.abs(cm - day.actual)
    let alarm = thresholdMm == null ? cm >= 10 : cm / 0.7 >= thresholdMm
    if (day.actual >= 10) alarm ? hits++ : misses++
    else if (alarm) falseAlarms++
    if (!day.actual) {
      dry++
      if (alarm) dryAlarms++
    }
  }
  return {
    n, unavailable: days.length - n, actual, forecast, bias: ratio(forecast - actual, n), mae: ratio(error, n),
    hits, misses, falseAlarms, dry, dryAlarms, dryFalseRate: ratio(dryAlarms, dry),
    precision: ratio(hits, hits + falseAlarms), recall: ratio(hits, hits + misses),
    csi: ratio(hits, hits + misses + falseAlarms),
  }
}

function exclusions(rows: Row[]) {
  let missing = rows.filter(r => !observed(r)).length
  let flagged = rows.filter(r => observed(r) && r.flags.length).length
  let usable = rows.length - missing - flagged
  let flags = new Map<string, number>()
  for (let row of rows) for (let flag of new Set(row.flags)) flags.set(flag, (flags.get(flag) ?? 0) + 1)
  return { days: rows.length, missing, flagged, flags: Object.fromEntries(flags), usable, fraction: ratio(usable, rows.length) }
}

function fit(days: Day[]) {
  let values = days.map(d => d.actual).sort((a, b) => a - b)
  let mid = Math.floor(values.length / 2)
  let medianCm = !values.length ? null : values.length % 2 ? values[mid]! : (values[mid - 1]! + values[mid]!) / 2
  // Descending observed cutoffs: ties keep the higher (more conservative) threshold.
  let cuts = new Set(days.map(d => d.forecasts.ifs).filter(valid).sort((a, b) => b - a))
  let thresholdMm = null, best = 0
  for (let cm of cuts) {
    let csi = metrics(days, 'ifs', cm / 0.7).csi ?? 0
    if (csi > best) {
      best = csi
      thresholdMm = cm / 0.7
    }
  }
  return { medianCm, thresholdMm }
}

function leadCuts(days: Day[]) {
  let paired = days.filter(d => valid(d.forecasts.lead1) && valid(d.forecasts.lead2))
  return ['0', '1–9', '10+'].map((band, i) => {
    let group = paired.filter(({ forecasts: f }) => (f.lead2 === 0 ? 0 : f.lead2! < 10 ? 1 : 2) === i)
    let compare = (rows: Day[]) => ({ lead1: metrics(rows, 'lead1'), lead2: metrics(rows, 'lead2') })
    return { band, cut: compare(group.filter(({ forecasts: f }) => f.lead1! < f.lead2!)),
      notCut: compare(group.filter(({ forecasts: f }) => f.lead1! >= f.lead2!)) }
  })
}

// Split before dropping incomplete pairs. A gap interrupts a dry run but never ends a storm.
function blocks(rows: Row[], common: Set<Day>) {
  let groups: Day[][] = [], pending: Day[] = [], dry: Day[] = []
  function flush(days: Day[]) {
    let paired = days.filter(d => common.has(d))
    if (paired.length) groups.push(paired)
  }
  for (let row of rows) {
    if (observed(row) && row.actual === 0) {
      dry.push(row)
      continue
    }
    if (dry.length >= 2) {
      flush(pending)
      flush(dry)
      pending = []
    } else pending.push(...dry)
    dry = []
    if (observed(row)) pending.push(row)
  }
  if (dry.length < 2) pending.push(...dry)
  else flush(dry)
  flush(pending)
  return groups
}

function compare(days: Day[], threshold: number | null) {
  let scores = Object.fromEntries([...arms, 'median'].map(key => [key, metrics(days, key)]))
  let corrected = threshold == null ? null : metrics(days, 'ifs', threshold)
  let bestCsi = (keys: string[]) => Math.max(...keys.map(key => scores[key]!.csi ?? 0))
  let bestMae = Math.min(...Object.entries(scores).filter(([key]) => key !== 'ifs10').map(([, s]) => s.mae ?? Infinity))
  let maeGain = days.length ? bestMae - scores.ifs10!.mae! : null
  let csiGain = corrected?.csi == null ? null : corrected.csi - bestCsi(resort)
  return { scores, corrected, csiGain, bestRaw: bestCsi(raw), maeGain, reduction: ratio(maeGain ?? 0, days.length ? bestMae : 0) }
}

// Paired percentile intervals: reselect the strongest baseline in every draw.
function lowerBounds(groups: Day[][], threshold: number | null) {
  let seed = 47, powder = [], depth = []
  for (let i = 0; i < 2000; i++) {
    let sample = groups.flatMap(() => {
      seed = seed * 16807 % 2147483647
      return groups[Math.floor(seed / 2147483647 * groups.length)]!
    })
    let result = compare(sample, threshold)
    powder.push(result.csiGain ?? 0)
    depth.push(result.maeGain ?? 0)
  }
  let lower = (values: number[]) => values.sort((a, b) => a - b)[49]!
  return { powder: lower(powder), depth: lower(depth) }
}

export function scoreStudy(training: Row[], holdout: Row[]) {
  let train = training.filter(observed).filter(d => !d.flags.length)
  let { medianCm, thresholdMm } = fit(train)
  let summarize = (days: Day[]) => Object.fromEntries([...arms, 'median'].map(key => [key, metrics(days, key)]))
  function evaluate(rows: Row[]) {
    let days = rows.filter(observed)
    let common = days.filter(d => arms.every(key => valid(d.forecasts[key])))
    let groups = blocks(rows, new Set(common))
    let storms = groups.filter(group => group.some(d => d.actual > 0)).length
    let powder = common.filter(d => d.actual >= 10).length
    let dry = common.filter(d => d.actual === 0).length
    let availability = ratio(common.length, days.length)
    let ready = common.length >= 60 && storms >= 10 && powder >= 15 && dry >= 15 && (availability ?? 0) >= 0.9
    let result = compare(common, thresholdMm)
    let lower = ready ? lowerBounds(groups, thresholdMm) : null
    let c = result.corrected
    let powderPass = !!c && (c.precision ?? 0) >= 2 / 3 && (c.recall ?? 0) >= 0.5 && (c.dryFalseRate ?? 1) <= 0.1
      && (result.csiGain ?? 0) >= 0.1 && (c.csi ?? 0) > result.bestRaw && (lower?.powder ?? 0) > 0
    let depthPass = (result.reduction ?? 0) >= 0.1 && (lower?.depth ?? 0) > 0
    return { independent: summarize(days), common: common.length, availability, storms, powder, dry,
      ready, ...result, lower, powderPass, depthPass }
  }
  let withMedian = <T extends Row>(d: T) => ({ ...d, forecasts: { ...d.forecasts, median: medianCm } })
  let rows: Row[] = holdout.map(withMedian)
  let maskFlags = (d: Row) => d.flags.length ? { ...d, actual: null } : d
  let cleanRows = rows.map(maskFlags)
  let clean = evaluate(cleanRows)
  let includingFlags = rows.some(d => d.flags.length) ? evaluate(rows) : clean
  let changed = rows.some(d => d.actual !== d.peak)
  let peaks = rows.map(d => ({ ...d, actual: d.peak }))
  let peak = changed ? evaluate(peaks) : includingFlags
  let cleanPeak = !changed ? clean : clean === includingFlags ? peak : evaluate(peaks.map(maskFlags))
  let excluded = { training: exclusions(training), holdout: exclusions(holdout) }
  let usable = Object.values(excluded).every(s => (s.fraction ?? 0) >= 0.8)
  let variants = [clean, includingFlags, cleanPeak, peak]
  return {
    excluded, usable, medianCm, thresholdMm, training: summarize(train.map(withMedian)),
    ambiguous: summarize(rows.filter(observed).filter(d => d.flags.length)),
    leadCuts: leadCuts(cleanRows.filter(observed)), clean, includingFlags, cleanPeak, peak,
    powderTrial: usable && variants.every(v => v.powderPass),
    depthTrial: usable && variants.every(v => v.depthPass),
  }
}
