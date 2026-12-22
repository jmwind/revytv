import { css } from 'remix/component'
import type { Handle } from 'remix/component'

import type { SnowReport } from '../server/snow-report.ts'
import { WeatherScene } from './public/weather-scene.tsx'

const blockStyle = css({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1.02fr) minmax(0, 1.2fr)',
  gap: '28px',
  padding: '4px 0',
  '& .lead': {
    position: 'relative',
    overflow: 'hidden',
    padding: '12px 16px 10px 4px',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'space-between',
    gap: '14px',
  },
  // The weather scene paints softly behind the overnight figure.
  '& .lead > :not(canvas)': { position: 'relative', zIndex: 1 },
  '& .lead .kicker': {
    fontFamily: 'var(--font-mono)',
    color: 'var(--ink-2)',
    fontSize: '11px',
    fontWeight: 500,
    letterSpacing: '0.07em',
    textTransform: 'uppercase',
  },
  '& .lead .figure': {
    fontFamily: 'var(--font-cond)',
    fontWeight: 600,
    fontSize: '84px',
    lineHeight: 0.86,
    letterSpacing: '-0.035em',
    display: 'flex',
    alignItems: 'baseline',
    gap: '6px',
    padding: '4px 0',
  },
  '& .lead .figure.snow': { color: 'var(--up)' },
  '& .lead .figure.none': { color: 'var(--ink-2)' },
  '& .lead .figure small': {
    fontFamily: 'var(--font-mono)',
    fontSize: '15px',
    fontWeight: 500,
    color: 'var(--ink-3)',
    letterSpacing: '0.02em',
  },
  '& .weather': {
    display: 'grid',
    gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
    gap: '12px',
    paddingTop: '10px',
    borderTop: '1px solid var(--rule-2)',
  },
  '& .weather .obs': {
    display: 'flex',
    flexDirection: 'column',
    gap: '2px',
    minWidth: 0,
  },
  '& .weather .obs span': {
    fontFamily: 'var(--font-mono)',
    fontSize: '10px',
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
    color: 'var(--ink-3)',
  },
  '& .weather .obs b': {
    color: 'var(--ink)',
    fontWeight: 600,
    fontSize: '13px',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  // Forecast wording runs longer than a reading, so it may take a second line.
  '& .weather .obs .sky': {
    display: '-webkit-box',
    WebkitBoxOrient: 'vertical',
    WebkitLineClamp: 2,
    whiteSpace: 'normal',
  },
  // Floating typographic ledger: structured by spacing and alignment, no boxes or borders.
  '& .stats': {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    gridAutoRows: 'minmax(0, 1fr)',
    columnGap: '28px',
    rowGap: '14px',
    padding: '12px 4px 10px',
    alignContent: 'space-between',
  },
  '& .stat': {
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'center',
    gap: '4px',
    minWidth: 0,
  },
  '& .stat .k': {
    fontFamily: 'var(--font-mono)',
    color: 'var(--ink-3)',
    fontSize: '10.5px',
    fontWeight: 500,
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
  },
  '& .stat .v': {
    fontFamily: 'var(--font-cond)',
    fontSize: '30px',
    fontWeight: 600,
    lineHeight: 1,
    letterSpacing: '-0.02em',
    whiteSpace: 'nowrap',
    color: 'var(--ink)',
  },
  '& .stat .v small': {
    fontFamily: 'var(--font-mono)',
    fontSize: '11px',
    color: 'var(--ink-3)',
    fontWeight: 400,
    marginLeft: '3px',
    letterSpacing: 0,
  },
  '& .stat.zero .v': { color: 'var(--ink-3)' },
  '@media (max-width: 720px)': {
    gridTemplateColumns: '1fr',
    gap: '16px',
    '& .lead': {
      padding: '8px 0 12px',
      gap: '8px',
    },
    '& .lead .figure': { fontSize: '64px', padding: '2px 0' },
    '& .stats': {
      gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
      columnGap: '16px',
      rowGap: '14px',
      padding: '4px 0',
    },
    '& .stat .v': { fontSize: '24px' },
  },
})

// The resort team's own words, set as prose across the full width of the page.
const synopsisStyle = css({
  margin: 0,
  padding: '12px 4px 0',
  borderTop: '1px solid var(--rule-2)',
  fontSize: '14px',
  lineHeight: 1.5,
  color: 'var(--ink-2)',
  textWrap: 'pretty',
  '& b': { color: 'var(--ink)', fontWeight: 600 },
  '@media (max-width: 720px)': { padding: '12px 0 0' },
})

export function Synopsis(handle: Handle<{ text: string }>) {
  return () => (
    <p class="synopsis" mix={synopsisStyle}>
      <b>From the resort.</b> {handle.props.text}
    </p>
  )
}

function Stat(handle: Handle<{ label: string; value: number | undefined }>) {
  return () => {
    let v = handle.props.value ?? 0
    return (
      <div class={v === 0 ? 'stat zero' : 'stat'}>
        <span class="k">{handle.props.label}</span>
        <span class="v">
          {v}
          <small>cm</small>
        </span>
      </div>
    )
  }
}

export function SnowStats(handle: Handle<{ report: SnowReport }>) {
  return () => {
    let { snow, weather } = handle.props.report
    let newSnow = snow.newSnow ?? 0
    return (
      <section aria-labelledby="now-heading" mix={blockStyle}>
        <div class="lead">
          <WeatherScene
            condition={weather.condition}
            newSnow={newSnow}
            last24={snow.twentyFourHour ?? 0}
            windSpeed={weather.windSpeed}
            windDirection={weather.windDirection}
          />
          <span id="now-heading" class="kicker">
            New snow overnight
          </span>
          <div class={`figure ${newSnow > 0 ? 'snow' : 'none'}`}>
            {newSnow}
            <small>cm</small>
          </div>
          <div class="weather">
            <div class="obs">
              <span>Alpine</span>
              <b>{weather.alpineTemp != null ? `${weather.alpineTemp}°C` : '–'}</b>
            </div>
            <div class="obs">
              <span>Ridge wind</span>
              <b>
                {weather.windSpeed != null ? `${weather.windSpeed} km/h` : '–'}
                {weather.windDirection ? ` ${weather.windDirection}` : ''}
              </b>
            </div>
            <div class="obs">
              <span>Sky</span>
              <b class="sky" title={weather.condition}>
                {weather.condition?.replace(/ with .*/i, '') ?? '–'}
              </b>
            </div>
          </div>
        </div>
        <div class="stats">
          <Stat label="Last hour" value={snow.lastHour} />
          <Stat label="24 hours" value={snow.twentyFourHour} />
          <Stat label="48 hours" value={snow.fortyEightHour} />
          <Stat label="7 days" value={snow.sevenDay} />
          <Stat label="Base depth" value={snow.baseDepth} />
          <Stat label="Season total" value={snow.seasonTotal} />
        </div>
      </section>
    )
  }
}
