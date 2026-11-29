import { css } from 'remix/component'
import type { Handle } from 'remix/component'

import type { SnowReport } from '../server/snow-report.ts'
import { WeatherScene } from './public/weather-scene.tsx'

const blockStyle = css({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1.05fr) minmax(0, 1.25fr)',
  '& .lead': {
    position: 'relative',
    overflow: 'hidden',
    borderRadius: 'var(--radius-m) 0 0 var(--radius-m)',
    padding: '16px 20px 14px',
    borderRight: '1px solid var(--rule)',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'space-between',
    gap: '12px',
  },
  // The weather scene paints behind everything in the lead cell.
  '& .lead > :not(canvas)': { position: 'relative', zIndex: 1 },
  '& .lead .kicker': {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '8px',
    fontFamily: 'var(--font-mono)',
    color: 'var(--ink-2)',
    fontSize: '11px',
    fontWeight: 500,
    letterSpacing: '0.07em',
    textTransform: 'uppercase',
  },
  '& .lead .kicker .tag': {
    color: 'var(--ink-3)',
    fontSize: '10px',
  },
  '& .lead .figure': {
    fontFamily: 'var(--font-cond)',
    fontWeight: 600,
    fontSize: '78px',
    lineHeight: 0.88,
    letterSpacing: '-0.035em',
    display: 'flex',
    alignItems: 'baseline',
    gap: '6px',
    padding: '6px 0',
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
    gap: '8px',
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
  // Hairline accumulation ledger: 2 columns with proportional micro-bars.
  '& .stats': {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    gridAutoRows: 'minmax(0, 1fr)',
    gap: '1px',
    background: 'var(--rule-2)',
    borderRadius: '0 var(--radius-m) var(--radius-m) 0',
    overflow: 'hidden',
  },
  '& .stat': {
    background: 'var(--panel)',
    padding: '12px 16px 11px',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'space-between',
    gap: '6px',
    minWidth: 0,
  },
  '& .stat .row': {
    display: 'flex',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: '8px',
  },
  '& .stat .k': {
    fontFamily: 'var(--font-mono)',
    color: 'var(--ink-2)',
    fontSize: '10.5px',
    fontWeight: 500,
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
  },
  '& .stat .v': {
    fontFamily: 'var(--font-cond)',
    fontSize: '28px',
    fontWeight: 600,
    lineHeight: 1,
    letterSpacing: '-0.02em',
    whiteSpace: 'nowrap',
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
  '& .stat .meter': {
    height: '2px',
    width: '100%',
    background: 'var(--rule-2)',
    overflow: 'hidden',
  },
  '& .stat .meter i': {
    display: 'block',
    height: '100%',
    background: 'var(--route)',
  },
  '& .stat.storm .meter i': {
    background: 'var(--up)',
  },
  '& .stat.zero .meter i': {
    background: 'transparent',
  },
  '@media (max-width: 720px)': {
    gridTemplateColumns: '1fr',
    '& .lead': {
      borderRadius: 'var(--radius-m) var(--radius-m) 0 0',
      borderRight: 0,
      borderBottom: '1px solid var(--rule)',
      padding: '14px 16px 12px',
      gap: '8px',
    },
    '& .lead .figure': { fontSize: '60px', padding: '2px 0' },
    '& .stats': { gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', borderRadius: '0 0 var(--radius-m) var(--radius-m)' },
    '& .stat': { padding: '10px 12px' },
    '& .stat .v': { fontSize: '23px' },
  },
})

function Stat(handle: Handle<{ label: string; value: number | undefined; max: number; tone?: 'storm' | 'pack' }>) {
  return () => {
    let v = handle.props.value ?? 0
    let pct = handle.props.max > 0 ? Math.min(100, Math.round((v / handle.props.max) * 100)) : 0
    let cls = ['stat', handle.props.tone ?? 'storm', v === 0 ? 'zero' : ''].filter(Boolean).join(' ')
    return (
      <div class={cls}>
        <span class="k">{handle.props.label}</span>
        <span class="v">
          {v}
          <small>cm</small>
        </span>
        <span class="meter" aria-hidden="true">
          <i style={{ width: `${pct}%` }}></i>
        </span>
      </div>
    )
  }
}

export function SnowStats(handle: Handle<{ report: SnowReport }>) {
  return () => {
    let { snow, weather } = handle.props.report
    let newSnow = snow.newSnow ?? 0
    let stormMax = Math.max(snow.sevenDay ?? 0, snow.fortyEightHour ?? 0, snow.twentyFourHour ?? 0, 20)
    let packMax = Math.max(snow.seasonTotal ?? 0, snow.baseDepth ?? 0, 100)
    return (
      <section class="panel" aria-labelledby="now-heading" mix={blockStyle}>
        <div class="lead">
          <WeatherScene
            condition={weather.condition}
            newSnow={newSnow}
            last24={snow.twentyFourHour ?? 0}
            windSpeed={weather.windSpeed}
            windDirection={weather.windDirection}
          />
          <div class="kicker">
            <span id="now-heading">New snow overnight</span>
            <span class="tag">SNOW STAKE</span>
          </div>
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
              <b>{weather.condition ?? '–'}</b>
            </div>
          </div>
        </div>
        <div class="stats">
          <Stat label="Last hour" value={snow.lastHour} max={stormMax} tone="storm" />
          <Stat label="24 hours" value={snow.twentyFourHour} max={stormMax} tone="storm" />
          <Stat label="48 hours" value={snow.fortyEightHour} max={stormMax} tone="storm" />
          <Stat label="7 days" value={snow.sevenDay} max={stormMax} tone="storm" />
          <Stat label="Base depth" value={snow.baseDepth} max={packMax} tone="pack" />
          <Stat label="Season total" value={snow.seasonTotal} max={packMax} tone="pack" />
        </div>
      </section>
    )
  }
}
