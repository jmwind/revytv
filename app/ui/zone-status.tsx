import type { Handle } from 'remix/component'

import { normalizeRunName, type GroomingReport, type RunGrooming } from '../server/grooming.ts'
import { SNOW_REPORT_URL, type ZoneStatus as Zone } from '../server/snow-report.ts'
import { SKI_RUNS, type SkiRun } from './public/mackenzie-terrain.ts'
import { TerrainPanel } from './public/terrain-panel.tsx'
import type { RunStatus } from './public/zone-map-3d.tsx'

// Zones the resort lists that nobody plans a day around.
const HIDDEN = new Set(['Southside'])

export function visibleZones(zones: Zone[]): Zone[] {
  return zones.filter((z) => !HIDDEN.has(z.name))
}

export function zoneSummary(zones: Zone[]): string {
  let shown = visibleZones(zones)
  let open = shown.filter((z) => z.state === 'open').length
  return `${open} of ${shown.length} open`
}

// Send status in geometry order so the browser can paint and inspect the same
// section without duplicating name matching or shipping the whole report.
export function matchRun(run: SkiRun, rows: RunGrooming[], zones: Zone[]) {
  let key = normalizeRunName(run.n ?? '')
  let row = rows.find((r) => r.area === run.area && normalizeRunName(r.name) === key)
  let status: RunStatus = 'Not reported'
  if (row) {
    if (row.open === true) status = 'Open'
    else if (row.open === false) status = 'Closed'
    else if (row.marginal) status = 'Marginal'
    else if (row.groomed) status = 'Groomed'
  } else if (!run.area && key) {
    // Only a directly named feature (e.g. Kill the Banker) inherits zone status.
    let zone = zones.find((z) => normalizeRunName(z.name) === key)
    if (zone?.state === 'open') status = 'Open'
    if (zone?.state === 'closed') status = 'Closed'
  }
  return { status, groomed: row?.groomed ?? false }
}

export function ZoneStatus(handle: Handle<{ zones: Zone[]; grooming?: GroomingReport | null }>) {
  return () => {
    let zones = visibleZones(handle.props.zones).map((z) => ({
      name: z.name,
      state: z.state,
      label: z.label,
    }))
    let g = handle.props.grooming
    let grooming = g?.runs.length
      ? {
          runs: SKI_RUNS.map((run) => matchRun(run, g.runs, zones)),
          source: g.source,
          groomedCount: g.groomedCount,
          totalCount: g.totalCount,
        }
      : null
    return <TerrainPanel zones={zones} grooming={grooming} summary={zoneSummary(handle.props.zones)} reportUrl={SNOW_REPORT_URL} />
  }
}
