import { css } from 'remix/component'
import type { Handle } from 'remix/component'

import type { AvalancheForecast } from '../server/avalanche.ts'
import type { GroomingReport } from '../server/grooming.ts'
import type { MinFeed } from '../server/min-reports.ts'
import type { SeasonContext } from '../server/season-context.ts'
import type { SnowReport } from '../server/snow-report.ts'
import { ForecastTotals } from '../ui/forecast-totals.tsx'
import { MinReports } from '../ui/min-reports.tsx'
import { Nav } from '../ui/nav.tsx'
import { ForecastStrip } from '../ui/public/forecast-strip.tsx'
import { Freshness } from '../ui/public/freshness.tsx'
import { WEBCAMS, WebcamGrid } from '../ui/public/webcams.tsx'
import { WindyMap } from '../ui/public/windy-map.tsx'
import { SeasonPanel } from '../ui/season-panel.tsx'
import { AvalancheCard } from '../ui/avalanche-card.tsx'
import { SnowStats, Synopsis } from '../ui/snow-stats.tsx'
import { ZoneStatus } from '../ui/zone-status.tsx'
import type { Loaded } from './controller.tsx'
import { Document, type Shell } from './document.tsx'

export interface HomePageProps {
  shell: Shell
  report: Loaded<SnowReport>
  season: Loaded<SeasonContext>
  avalanche: Loaded<AvalancheForecast>
  grooming: Loaded<GroomingReport>
  min: Loaded<MinFeed>
}

const layout = css({
  '& .top': {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1.38fr) minmax(340px, 1fr)',
    gap: '24px',
    marginTop: '20px',
    alignItems: 'stretch',
  },
  '& .top > *': { minWidth: 0 },
  // Below both cards on desktop; straight after the conditions once they stack.
  '& .top .synopsis': { gridColumn: '1 / -1', order: 1 },
  '& .notice': {
    padding: '14px 18px',
    display: 'flex',
    gap: '12px',
    alignItems: 'baseline',
    color: 'var(--ink-2)',
  },
  '& .notice b': { color: 'var(--warn)', fontWeight: 600 },
  '& .notice code': { fontFamily: 'var(--font-mono)', fontSize: '12px' },
  '& footer': {
    marginTop: '48px',
    paddingTop: '14px',
    borderTop: '1px solid var(--rule-strong)',
    display: 'flex',
    flexWrap: 'wrap',
    gap: '6px 20px',
    color: 'var(--ink-2)',
    fontFamily: 'var(--font-mono)',
    fontSize: '11px',
    letterSpacing: '0.02em',
  },
  '& footer a': { color: 'var(--ink)' },
  '& footer .colophon': { marginLeft: 'auto' },
  '@media (max-width: 980px)': {
    '& .top': { gridTemplateColumns: '1fr' },
    '& .top .synopsis': { order: 0 },
  },
})

function Notice(handle: Handle<{ what: string; error: string | null }>) {
  return () => (
    <div class="panel notice" role="status">
      <b>{handle.props.what} unavailable.</b>
      <span>
        The resort's page could not be read just now; the rest of the dashboard still works.
        {handle.props.error ? (
          <>
            {' '}
            <code>{handle.props.error}</code>
          </>
        ) : null}
      </span>
    </div>
  )
}

export function HomePage(handle: Handle<HomePageProps>) {
  return () => {
    let { shell, report, season, avalanche, grooming, min } = handle.props
    let r = report.value
    let s = season.value
    let a = avalanche.value
    let g = grooming.value
    // The run report can still power the map when zone data is unavailable.
    let zones = r?.zones ?? []

    return (
      <Document
        shell={shell}
        title="Revy Snow for Nerds · Truflake"
        description="Revelstoke Mountain Resort snow, forecast revisions, webcams, and how this season compares with every season since 2007."
      >
        <div class="page" mix={layout}>
          <Nav current="home" meta={r ? <Freshness source={r.source} changedAt={r.statsChangedAt} issuedAt={r.forecastIssuedAt} fetchedAt={r.fetchedAt} /> : undefined} />

          <div class="top">
            {r ? <SnowStats report={r} /> : <Notice what="Snow report" error={report.error} />}
            {r?.synopsis ? <Synopsis text={r.synopsis} /> : null}
            {s ? (
              <SeasonPanel
                label={s.label}
                dates={s.data.dates}
                current={s.current}
                comparison={s.comparison}
                todayIndex={s.index}
                inSeason={s.inSeason}
              />
            ) : (
              <Notice what="Historical snowfall" error={season.error} />
            )}
          </div>

          <WebcamGrid cams={WEBCAMS} />

          <div class="section-head">
            <h2 id="forecast">Alpine forecast</h2>
          </div>
          {r?.forecast.length ? (
            <div class="panel">
              <ForecastTotals totals={r.forecastTotals} days={r.forecast} />
              <ForecastStrip days={r.forecast} />
            </div>
          ) : r ? <Notice what="Alpine forecast" error={null} /> : null}

          {zones.length || g?.runs.length ? (
            <>
              <div class="section-head">
                <h2 id="terrain">Terrain &amp; alpine zones</h2>
              </div>
              <ZoneStatus zones={zones} grooming={g} />
            </>
          ) : null}

          <div class="section-head">
            <h2>Avalanche bulletin</h2>
          </div>
          {a ? <AvalancheCard forecast={a} /> : <Notice what="Avalanche forecast" error={avalanche.error} />}

          <MinReports feed={min.value} />

          <div class="section-head">
            <h2>Synoptic snow accumulation</h2>
          </div>
          <WindyMap />

          <footer>
            <span>Sources: Revelstoke Mountain Resort, Avalanche Canada, Open-Meteo, Windy.</span>
            {r ? <span>Store: {r.storageMode === 'upstash-redis' ? 'Upstash Redis' : 'local JSON'}.</span> : null}
            <span class="colophon">
              <a href="/about">About this obsession →</a>
            </span>
          </footer>
        </div>
      </Document>
    )
  }
}
