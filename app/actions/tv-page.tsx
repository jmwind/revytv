import { css } from 'remix/component'
import type { Handle } from 'remix/component'

import { routes } from '../routes.ts'
import type { SnowReport } from '../server/snow-report.ts'
import type { SummerForecast } from '../server/summer-forecast.ts'
import { Nav } from '../ui/nav.tsx'
import { Snowflake } from '../ui/public/icons.tsx'
import { TvBoard, tickerItems } from '../ui/public/tv-board.tsx'
import { TvEditor } from '../ui/public/tv-editor.tsx'
import type { Video } from '../ui/public/tv-playlist.ts'
import type { TvScreen } from '../ui/public/tv-screen.ts'
import { WEBCAMS } from '../ui/public/webcams.tsx'
import type { Loaded } from './controller.tsx'
import { Document, type Shell } from './document.tsx'

export interface TvPageProps {
  shell: Shell
  tvHref: string
  code: string | null
  screen: TvScreen | null
  badCode: string | null
  conditions: boolean
  summer: boolean
  report: Loaded<SnowReport>
  summerForecast: Loaded<SummerForecast>
}

const style = css({
  position: 'fixed',
  inset: 0,
  background: '#000',
  overflow: 'hidden',
  '& .small-screen': {
    display: 'none',
    position: 'absolute',
    inset: 0,
    zIndex: 50,
    background: 'var(--paper)',
    color: 'var(--ink)',
    padding: '48px 24px',
    textAlign: 'center',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '12px',
  },
  '& .small-screen svg': { color: 'var(--route)' },
  '& .small-screen h1': { fontSize: '23px', fontWeight: 600 },
  '& .small-screen p': { color: 'var(--ink-2)', maxWidth: '36ch' },
  '& .small-screen a': {
    marginTop: '8px',
    display: 'inline-block',
    padding: '10px 18px',
    background: 'var(--route)',
    color: 'var(--route-ink)',
    borderRadius: 'var(--radius-s)',
    textDecoration: 'none',
    fontWeight: 600,
  },
  '& .small-screen .back': { color: 'var(--route)', background: 'none', marginTop: 0 },
  '@media (max-width: 820px), (max-height: 480px)': {
    '& .small-screen': { display: 'flex' },
  },
})

// This unlisted shortcut is a convenience, not authentication. Keep the
// collection server-side so other visitors never download its video IDs.
const familyVideos = [
  { id: 'BsbMhTEoQiM', title: 'Fernie · 2010' },
  { id: 'TPND631Dh-I', title: 'Spring break · 2010' },
  { id: 'IRwZN2JvtYc', title: 'Heli skiing in New Zealand · 2013' },
]

export function TvEditPage(handle: Handle<{
  shell: Shell; tvHref: string; family: boolean; code: string | null; playlist: Video[] | null
}>) {
  return () => (
    <Document shell={handle.props.shell} path="/tv" title="Edit TV playlist · Truflake" head={<meta name="robots" content="noindex" />}>
      <div class="page">
        <Nav current="tv" />
        <TvEditor tvHref={handle.props.tvHref} family={handle.props.family ? familyVideos : []}
          code={handle.props.code} playlist={handle.props.playlist} screenHref={routes.api.createTvScreen.href()} />
      </div>
    </Document>
  )
}

// TV: muted ski video, four cameras, the forecast on a scrim, and a ticker. Designed for a wall.
export function TvPage(handle: Handle<TvPageProps>) {
  return () => {
    let { shell, summer, report, summerForecast, tvHref, conditions, code, screen, badCode } = handle.props
    let query = tvHref + (tvHref.includes('?') ? '&' : '?')
    let r = report.value
    return (
      <Document shell={shell} path="/tv" title="TV · Truflake" bodyClass="tv" head={code ? <meta name="robots" content="noindex" /> : undefined}
        description="Watch Revelstoke webcams, mountain conditions and the alpine forecast on a big screen.">
        <main mix={style} aria-label="TV">
          <TvBoard
            editHref={query + 'edit'}
            switchHref={conditions ? (screen?.conditions ? query + 'video' : tvHref) : screen?.conditions ? tvHref : query + 'conditions'}
            code={code}
            screen={screen}
            badCode={badCode}
            screenHref={routes.api.createTvScreen.href()}
            conditions={conditions}
            summer={summer}
            forecast={
              r
                ? r.forecast.map((d) => ({
                    day: d.day,
                    amount: d.amount,
                    freezingLevel: d.freezingLevel,
                    description: d.description,
                    actualDate: d.actualDate,
                    history: d.history,
                  }))
                : []
            }
            summerForecast={
              summerForecast.value
                ? summerForecast.value.forecast.map((d) => ({
                    date: d.date,
                    tempMax: d.tempMax,
                    summitTempMax: d.summitTempMax,
                    condition: d.condition,
                  }))
                : []
            }
            synopsis={r?.synopsis ?? null}
            ticker={r ? tickerItems(r) : []}
            cams={WEBCAMS}
            snowReportHref={routes.api.snowReport.href()}
            summerForecastHref={routes.api.summerForecast.href()}
            error={report.error ?? summerForecast.error}
          />
          <div class="small-screen">
            <Snowflake size={40} />
            <h1>TV wants a big screen</h1>
            <p>Open TV on a large screen for Revelstoke webcams and the forecast. Have a TV code? Open this page on the TV and choose Enter TV code in the menu.</p>
            <a data-rmx-document="" href={query + 'edit'}>Edit playlist</a>
            <a data-rmx-document="" class="back" href={routes.home.href()}>Open the dashboard</a>
          </div>
        </main>
      </Document>
    )
  }
}
