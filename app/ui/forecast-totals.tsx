import { css, type Handle } from 'remix/component'

import { HISTORY_DAYS, shiftDate, type ForecastTotal } from '../server/forecast-totals.ts'
import type { ForecastDay } from '../server/snow-report.ts'
import { formatShortDate, signed } from './public/format.ts'
import { ChevronRight } from './public/icons.tsx'

const style = css({
  borderBottom: '1px solid var(--rule)',
  '& summary': {
    display: 'flex',
    alignItems: 'center',
    gap: 'clamp(18px, 3vw, 52px)',
    padding: '14px 18px',
    listStyle: 'none',
    cursor: 'pointer',
  },
  '& summary::-webkit-details-marker': { display: 'none' },
  '& summary:hover': { background: 'var(--panel-2)' },
  '& .outlook, & .trend': { display: 'flex', alignItems: 'center', gap: '14px' },
  '& .figure': {
    fontFamily: 'var(--font-cond)',
    fontSize: '44px',
    lineHeight: 1,
    letterSpacing: '-0.025em',
    fontWeight: 600,
    whiteSpace: 'nowrap',
  },
  '& .figure small': {
    fontFamily: 'var(--font-mono)',
    fontSize: '13px',
    marginLeft: '4px',
    color: 'var(--ink-2)',
    letterSpacing: 0,
    fontWeight: 400,
  },
  '& .caption': { display: 'grid', gap: '3px', fontSize: '14px' },
  '& .caption small, & .history, & .chart': {
    fontFamily: 'var(--font-mono)',
    fontSize: '11px',
    color: 'var(--ink-2)',
  },
  '& .caption b': { fontWeight: 600 },
  '& .peak': { paddingLeft: '24px', borderLeft: '1px solid var(--rule)' },
  '& .trend': { marginLeft: 'auto', textAlign: 'right' },
  '& .trend svg': { color: 'var(--route)', transition: 'transform 150ms var(--ease-out)' },
  '&[open] .trend svg': { transform: 'rotate(90deg)' },
  '& .chart': {
    display: 'flex',
    alignItems: 'end',
    gap: '4px',
    height: '36px',
    borderBottom: '1px solid var(--rule)',
  },
  '& .chart i': { width: '13px', background: 'var(--route)', opacity: 0.5 },
  '& .chart i:last-child': { opacity: 1 },
  '& .chart i.estimate': {
    background: 'repeating-linear-gradient(135deg, var(--route) 0 1px, var(--route-soft) 1px 3px)',
    borderTop: '1px solid var(--route)',
    opacity: 0.85,
  },
  '& .history': {
    borderTop: '1px solid var(--rule-2)',
    padding: '12px 18px 16px',
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 2fr) minmax(180px, 1fr)',
    gap: '12px 32px',
    alignItems: 'start',
  },
  '& table': { width: '100%', textAlign: 'left', fontSize: '12px', color: 'var(--ink)' },
  '& th, & td': { padding: '5px 0', borderBottom: '1px solid var(--rule-2)' },
  '& th': { fontWeight: 500, fontSize: '11px', color: 'var(--ink-2)' },
  '& .number': { textAlign: 'right' },
  '& .history p': { fontFamily: 'var(--font)', fontSize: '14px', margin: '4px 0 10px', lineHeight: 1.45 },
  '@media (max-width: 800px)': {
    '& .peak': { display: 'none' },
    '& .history': { gridTemplateColumns: '1fr' },
  },
  '@media (max-width: 620px)': {
    '& summary': { flexWrap: 'wrap', gap: '12px', padding: '12px 14px' },
    '& .outlook, & .trend': { gap: '9px' },
    '& .trend': { flex: '1 1 120px', justifyContent: 'flex-end' },
    '& .trend svg': { flexShrink: 0 },
    '& .figure': { fontSize: '36px' },
    '& .figure small': { fontSize: '11px', marginLeft: '2px' },
    '& .caption': { fontSize: '13px' },
    '& .caption small': { fontSize: '10px' },
    '& .chart': { display: 'none' },
    '& .history': { padding: '8px 12px' },
    '& table, & th': { fontSize: '10px' },
    '& th, & td': { padding: '5px 2px' },
  },
})

function range(point: ForecastTotal) {
  let from = formatShortDate(point.start)
  return point.start === point.end ? from : `${from} – ${formatShortDate(point.end)}`
}

function change(now: ForecastTotal, previous?: ForecastTotal) {
  if (!previous || previous.date !== shiftDate(now.date, -1)) return null
  let delta = now.amount - previous.amount
  return {
    text: `${now.estimated || previous.estimated ? '≈' : ''}${signed(delta)} cm`,
    comparison: now.days === previous.days ? 'yesterday' : `yesterday’s ${previous.days}-day forecast`,
    tone: delta > 0 ? 'delta-up' : delta < 0 ? 'delta-down' : '',
  }
}

export function ForecastTotals(handle: Handle<{ totals: ForecastTotal[]; days: ForecastDay[] }>) {
  return () => {
    let { totals, days } = handle.props
    let current = totals.at(-1)
    if (!current) return null

    let snow = new Map<string, number>()
    for (let day of days) {
      if (day.actualDate) snow.set(day.actualDate, (snow.get(day.actualDate) ?? 0) + day.amount)
    }
    let peak = [...snow].sort((a, b) => b[1] - a[1])[0]
    let delta = change(current, totals.at(-2))
    let max = Math.max(1, ...totals.map((p) => p.amount))
    let week = Array.from({ length: HISTORY_DAYS }, (_, i) => {
      let date = shiftDate(current.date, i + 1 - HISTORY_DAYS)
      return totals.find((p) => p.date === date)
    })

    return (
      <details mix={style}>
        <summary>
          <span class="outlook">
            <span class="figure">{current.amount}<small>cm</small></span>
            <span class="caption">
              <b>{current.days === 1 ? '1-day forecast' : `Next ${current.days} days`}</b>
              <small>{range(current)}</small>
            </span>
          </span>
          {peak && peak[1] > 0 ? (
            <span class="caption peak">
              <b>{peak[1]} cm on {formatShortDate(peak[0])}</b>
              <small>Snowiest day</small>
            </span>
          ) : null}
          <span class="trend">
            {totals.length > 1 ? (
              <span class="chart" aria-hidden="true">
                {week.map((p, i) => (
                  <i key={i} class={p?.estimated ? 'estimate' : ''}
                    title={p ? `${formatShortDate(p.date)} · ${p.estimated ? '≈' : ''}${p.amount} cm` : undefined}
                    style={{ height: p ? `${Math.max(2, Math.round(35 * p.amount / max))}px` : '0' }} />
                ))}
              </span>
            ) : null}
            <span class="caption">
              {delta ? (
                <>
                  <b class={delta.tone}>{delta.text} vs {delta.comparison}</b>
                  <small>Daily totals</small>
                </>
              ) : (
                <>
                  <b>Daily totals</b>
                  <small>{totals.length === 1 ? 'Tracking started' : 'No data yesterday'}</small>
                </>
              )}
            </span>
            <ChevronRight />
          </span>
        </summary>
        <div class="history">
          <table aria-label="Rolling alpine snowfall forecasts">
            <thead>
              <tr><th>Recorded</th><th>Forecast dates</th><th class="number">Snow</th><th class="number">Change</th></tr>
            </thead>
            <tbody>
              {totals.map((point, i) => {
                let diff = change(point, totals[i - 1])
                return (
                  <tr key={point.date}>
                    <td>{i === totals.length - 1 ? 'Today' : formatShortDate(point.date)}</td>
                    <td>{range(point)}</td>
                    <td class="number">{point.estimated ? '≈' : ''}{point.amount} cm</td>
                    <td class={`number ${diff?.tone ?? ''}`}>{diff?.text ?? '–'}</td>
                  </tr>
                )
              }).reverse()}
            </tbody>
          </table>
          <div>
            <p>We save the latest forecast we see each day at Revelstoke. Totals change with revisions and as dates enter or leave the forecast.</p>
            {totals.some((p) => p.estimated) ? (
              <p>≈ marks totals reconstructed from the first daytime forecast recorded each day and any changes based on those estimates.</p>
            ) : null}
          </div>
        </div>
      </details>
    )
  }
}
