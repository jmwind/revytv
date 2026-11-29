import { css } from 'remix/component'
import type { Handle } from 'remix/component'

import type { AvalancheForecast } from '../server/avalanche.ts'
import type { SeasonContext } from '../server/season-context.ts'
import type { SnowReport } from '../server/snow-report.ts'
import { Nav } from '../ui/nav.tsx'
import { ForecastStrip } from '../ui/public/forecast-strip.tsx'
import { Freshness } from '../ui/public/freshness.tsx'
import { WEBCAMS, WebcamGrid } from '../ui/public/webcams.tsx'
import { WindyMap } from '../ui/public/windy-map.tsx'
import { SeasonPanel } from '../ui/season-panel.tsx'
import { AvalancheCard } from '../ui/avalanche-card.tsx'
import { SnowStats } from '../ui/snow-stats.tsx'
import { ZoneStatus, zoneSummary } from '../ui/zone-status.tsx'
import type { Loaded } from './controller.tsx'
import { Document, type Shell } from './document.tsx'

export interface HomePageProps {
  shell: Shell
  report: Loaded<SnowReport>
  season: Loaded<SeasonContext>
  avalanche: Loaded<AvalancheForecast>
}

const layout = css({
  '& .top': {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1.38fr) minmax(340px, 1fr)',
    gap: '16px',
    marginTop: '18px',
    alignItems: 'stretch',
  },
  '& .top > *': { minWidth: 0 },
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
    let { shell, report, season, avalanche } = handle.props
    let r = report.value
    let s = season.value
    let a = avalanche.value
    // A report cached before zones were parsed has none; the section simply stays off.
    let zones = r?.zones ?? []
    let forecastTotal = r ? r.forecast.reduce((sum, d) => sum + (d.amount || 0), 0) : 0
    let snowPeriods = r ? r.forecast.filter((d) => (d.amount || 0) > 0).length : 0
    let sec = 0
    let nextIdx = () => String(++sec).padStart(2, '0')

    return (
      <Document
        shell={shell}
        title="Revy Snow for Nerds · Truflake"
        description="Revelstoke Mountain Resort snow, forecast revisions, webcams, and how this season compares with every season since 2007."
      >
        <div class="page" mix={layout}>
          <Nav current="home" meta={r ? <Freshness changedAt={r.statsChangedAt} issuedAt={r.forecastIssuedAt} fetchedAt={r.fetchedAt} /> : undefined} />

          <div class="top">
            {r ? <SnowStats report={r} /> : <Notice what="Snow report" error={report.error} />}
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

          <div class="section-head">
            <span class="title-group">
              <span class="idx">{nextIdx()}</span>
              <h2>Alpine forecast</h2>
            </span>
            <span class="aside">
              {r ? (
                <>
                  <b>{forecastTotal} cm</b> across {snowPeriods} of {r.forecast.length} periods · click any period for revision log
                </>
              ) : (
                ''
              )}
            </span>
          </div>
          {r ? (
            <ForecastStrip
              days={r.forecast.map((d) => ({
                day: d.day,
                amount: d.amount,
                freezingLevel: d.freezingLevel,
                description: d.description,
                actualDate: d.actualDate,
                history: d.history,
              }))}
            />
          ) : null}

          {zones.length ? (
            <>
              <div class="section-head">
                <span class="title-group">
                  <span class="idx">{nextIdx()}</span>
                  <h2>Terrain &amp; alpine zones</h2>
                </span>
                <span class="aside">
                  <b>{zoneSummary(zones)}</b> · Mt. Mackenzie relief
                </span>
              </div>
              <ZoneStatus zones={zones} />
            </>
          ) : null}

          <div class="section-head">
            <span class="title-group">
              <span class="idx">{nextIdx()}</span>
              <h2>Live mountain optics</h2>
            </span>
            <span class="aside">4 stations · 10 min cadence · click to inspect</span>
          </div>
          <WebcamGrid cams={WEBCAMS} />

          <div class="section-head">
            <span class="title-group">
              <span class="idx">{nextIdx()}</span>
              <h2>Avalanche bulletin</h2>
            </span>
            <span class="aside">Avalanche Canada · Columbia Mountains</span>
          </div>
          {a ? <AvalancheCard forecast={a} /> : <Notice what="Avalanche forecast" error={avalanche.error} />}

          <div class="section-head">
            <span class="title-group">
              <span class="idx">{nextIdx()}</span>
              <h2>Synoptic snow accumulation</h2>
            </span>
            <span class="aside">Windy · animated regional snowfall</span>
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
