import type { Handle } from 'remix/component'

import type { GroomingReport } from '../server/grooming.ts'
import { SNOW_REPORT_URL, type ZoneStatus as Zone } from '../server/snow-report.ts'
import { ZoneMap3D } from './public/zone-map-3d.tsx'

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

// The resort's alpine zones and live grooming status placed on an interactive 3D Mount Mackenzie DEM replica.
export function ZoneStatus(handle: Handle<{ zones: Zone[]; grooming?: GroomingReport | null }>) {
  return () => {
    let zones = visibleZones(handle.props.zones).map((z) => ({
      name: z.name,
      state: z.state,
      label: z.label,
    }))
    let g = handle.props.grooming
    let grooming = g
      ? {
          groomedRuns: g.runs.filter((r) => r.groomed).map((r) => r.name),
          openRuns: g.runs.filter((r) => r.open).map((r) => r.name),
          groomedCount: g.groomedCount,
          totalCount: g.totalCount,
        }
      : null
    return <ZoneMap3D zones={zones} grooming={grooming} summary={zoneSummary(handle.props.zones)} reportUrl={SNOW_REPORT_URL} />
  }
}
