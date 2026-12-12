import { css } from 'remix/component'
import type { Handle } from 'remix/component'

import type { AvalancheForecast, DangerRating } from '../server/avalanche.ts'
import { formatDateTime } from './public/format.ts'
import { ChevronRight } from './public/icons.tsx'

const style = css({
  display: 'grid',
  gridTemplateColumns: 'minmax(min-content, 1.9fr) minmax(0, 3fr)',
  textDecoration: 'none',
  color: 'inherit',
  overflow: 'hidden',
  transition: 'border-color 150ms var(--ease-out)',
  '&:hover': { borderColor: 'var(--ink-3)' },
  '& .ratings': {
    padding: '16px 18px 14px',
    borderRight: '1px solid var(--rule)',
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
  },
  '& table': { width: '100%', borderCollapse: 'separate', borderSpacing: '3px', margin: '0 -3px' },
  '& th': {
    fontFamily: 'var(--font-mono)',
    fontSize: '10.5px',
    fontWeight: 500,
    letterSpacing: '0.04em',
    textTransform: 'uppercase',
    color: 'var(--ink-3)',
    textAlign: 'left',
    padding: '0 4px 4px',
  },
  '& th.day': { textAlign: 'center' },
  '& td.band': {
    fontFamily: 'var(--font-mono)',
    fontSize: '11px',
    color: 'var(--ink-2)',
    whiteSpace: 'nowrap',
    padding: '0 8px 0 4px',
  },
  '& td.cell': {
    textAlign: 'center',
    padding: '7px 4px',
    borderRadius: 'var(--radius-s)',
    background: 'var(--fill)',
    color: 'var(--on-fill)',
    lineHeight: 1.05,
    minWidth: '64px',
  },
  '& td.cell b': { display: 'block', fontFamily: 'var(--font-cond)', fontSize: '23px', fontWeight: 600 },
  '& td.cell small': { fontFamily: 'var(--font-mono)', fontSize: '10px', fontWeight: 500, display: 'block' },
  '& .level-0': { '--fill': 'var(--panel-2)', '--on-fill': 'var(--ink-3)' },
  '& .level-1': { '--fill': 'var(--danger-1)', '--on-fill': '#10301a' },
  '& .level-2': { '--fill': 'var(--danger-2)', '--on-fill': '#3a3100' },
  '& .level-3': { '--fill': 'var(--danger-3)', '--on-fill': '#ffffff' },
  '& .level-4': { '--fill': 'var(--danger-4)', '--on-fill': '#ffffff' },
  '& .level-5': { '--fill': 'var(--danger-5)', '--on-fill': '#ffffff' },
  '& .confidence': {
    fontSize: '12px',
    color: 'var(--ink-2)',
    paddingTop: '10px',
    borderTop: '1px solid var(--rule-2)',
  },
  '& .confidence .conf-head': {
    fontFamily: 'var(--font-mono)',
    fontSize: '11px',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
    color: 'var(--ink-3)',
  },
  '& .confidence .conf-head b': { color: 'var(--ink)', fontWeight: 600, marginLeft: '4px' },
  '& .confidence ul': { margin: '6px 0 0', paddingLeft: '16px', fontSize: '12px', color: 'var(--ink-2)', lineHeight: 1.45 },
  '& .confidence li + li': { marginTop: '3px' },
  '& .text': { padding: '16px 22px 14px', display: 'flex', flexDirection: 'column', gap: '12px', minWidth: 0, overflowWrap: 'anywhere' },
  '& .highlight': {
    fontFamily: 'var(--font-serif)',
    fontSize: '17px',
    lineHeight: 1.48,
    margin: 0,
    color: 'var(--ink)',
  },
  '& .highlight + .highlight': { marginTop: '-4px' },
  '& .summaries': {
    margin: 0,
    display: 'grid',
    gap: '10px',
    fontSize: '13.5px',
    lineHeight: 1.5,
    paddingTop: '10px',
    borderTop: '1px solid var(--rule-2)',
  },
  '& .summaries dt': {
    fontFamily: 'var(--font-mono)',
    color: 'var(--ink-3)',
    fontSize: '10.5px',
    fontWeight: 500,
    textTransform: 'uppercase',
    letterSpacing: '0.06em',
    marginBottom: '2px',
  },
  '& .summaries dd': { margin: 0, color: 'var(--ink-2)' },
  '& .problems': { display: 'flex', flexWrap: 'wrap', gap: '6px' },
  '& .problem': {
    display: 'inline-flex',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    gap: '7px',
    padding: '4px 9px',
    borderRadius: 'var(--radius-s)',
    background: 'var(--panel-2)',
    border: '1px solid var(--rule)',
    fontFamily: 'var(--font-mono)',
    fontSize: '11px',
    fontWeight: 500,
  },
  '& .problem small': { color: 'var(--ink-3)', fontWeight: 400 },
  '& .foot': {
    marginTop: 'auto',
    paddingTop: '10px',
    borderTop: '1px solid var(--rule-2)',
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: '4px 16px',
    fontFamily: 'var(--font-mono)',
    fontSize: '11px',
    color: 'var(--ink-3)',
  },
  '& .foot .more': {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '2px',
    color: 'var(--route)',
    fontWeight: 500,
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
    marginLeft: 'auto',
  },
  '@media (max-width: 820px)': {
    gridTemplateColumns: 'minmax(0, 1fr)',
    '& .ratings': { borderRight: 0, borderBottom: '1px solid var(--rule)' },
    '& .highlight': { fontSize: '15px' },
  },
  '@media (max-width: 440px)': {
    '& th.day span': { display: 'none' },
    '& td.cell': { minWidth: 0 },
    '& td.cell b': { fontSize: '19px' },
    '& td.cell small': { display: 'none' },
  },
})

function Cell(handle: Handle<{ rating: DangerRating }>) {
  return () => {
    let { level, label } = handle.props.rating
    return (
      <td class={`cell level-${level}`} title={label}>
        <b>{level > 0 ? level : '–'}</b>
        <small>{label}</small>
      </td>
    )
  }
}

// Avalanche Canada's forecast for the point the resort sits on. The whole card is a link to it.
export function AvalancheCard(handle: Handle<{ forecast: AvalancheForecast }>) {
  return () => {
    let f = handle.props.forecast
    return (
      <a class="panel" href={f.url} target="_blank" rel="noopener" aria-label="Avalanche Canada forecast" mix={style}>
        <div class="ratings">
          <table>
            <thead>
              <tr>
                <th></th>
                {f.days.map((d) => (
                  <th key={d.date} class="day" aria-label={d.label}>
                    {d.label.slice(0, 3)}<span>{d.label.slice(3)}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td class="band">Alpine</td>
                {f.days.map((d) => (
                  <Cell key={d.date} rating={d.alp} />
                ))}
              </tr>
              <tr>
                <td class="band">Treeline</td>
                {f.days.map((d) => (
                  <Cell key={d.date} rating={d.tln} />
                ))}
              </tr>
              <tr>
                <td class="band">Below treeline</td>
                {f.days.map((d) => (
                  <Cell key={d.date} rating={d.btl} />
                ))}
              </tr>
            </tbody>
          </table>
          <div class="confidence">
            <div class="conf-head">
              Confidence <b>{f.confidence.label}</b>
            </div>
            {f.confidence.statements.length ? (
              <ul>
                {f.confidence.statements.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            ) : null}
          </div>
        </div>
        <div class="text">
          {f.highlights.map((p) => (
            <p key={p} class="highlight">
              {p}
            </p>
          ))}
          {f.summaries.filter((x) => x.key !== 'weather-summary').length ? (
            <dl class="summaries">
              {f.summaries
                .filter((x) => x.key !== 'weather-summary')
                .map((x) => (
                  <div key={x.key}>
                    <dt>{x.title}</dt>
                    <dd>{x.paragraphs[0]}</dd>
                  </div>
                ))}
            </dl>
          ) : null}
          {f.problems.length ? (
            <div class="problems">
              {f.problems.map((p) => (
                <span key={p.type} class="problem">
                  {p.type}
                  {p.elevations.length ? <small>{p.elevations.join(', ')}</small> : null}
                </span>
              ))}
            </div>
          ) : null}
          <div class="foot">
            <span>Issued {formatDateTime(f.dateIssued)}</span>
            {f.validUntil ? <span>Valid until {formatDateTime(f.validUntil)}</span> : null}
            <span class="more">
              avalanche.ca <ChevronRight />
            </span>
          </div>
        </div>
      </a>
    )
  }
}
