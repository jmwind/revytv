import { css, type Handle } from 'remix/component'

import { MIN_URL, REVELSTOKE_RADIUS_KM, type MinFeed, type MinObservation } from '../server/min-reports.ts'
import { formatDateTime, formatShortDate, formatTime } from './public/format.ts'
import { ChevronRight } from './public/icons.tsx'

const style = css({
  '& .regions': { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' },
  '& article + article': { borderLeft: '1px solid var(--rule)' },
  '& article header': { padding: '16px 18px', display: 'grid', gap: '7px' },
  '& h3': { fontFamily: 'var(--font-serif)', fontSize: '19px', fontWeight: 400 },
  '& .area': { display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', gap: '4px 12px' },
  '& .area span, & .meta, & summary, & .source': {
    fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--ink-2)',
  },
  '& .area span': { marginLeft: 'auto' },
  '& .report': {
    display: 'flex', alignItems: 'flex-start', gap: '14px', padding: '14px 18px',
    borderTop: '1px solid var(--rule-2)', color: 'inherit', textDecoration: 'none',
  },
  '& .report:hover, & summary:hover': { background: 'var(--panel-2)' },
  '& .report:hover h4': { color: 'var(--route)' },
  '& .report img': {
    width: '26%', height: 'auto', aspectRatio: '5 / 4', flexShrink: 0,
    objectFit: 'cover', background: 'var(--panel-2)', borderRadius: 'var(--radius-s)',
  },
  '& .report div': { minWidth: 0, flex: 1, overflowWrap: 'anywhere' },
  '& .meta': { display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' },
  '& .meta svg': { marginLeft: 'auto', color: 'var(--route)', flexShrink: 0 },
  '& .meta time': { whiteSpace: 'nowrap' },
  '& .today': {
    display: 'inline-block', padding: '1px 7px', borderRadius: '999px',
    color: 'var(--route)', background: 'var(--route-soft)', fontWeight: 600,
  },
  '& h4': { fontWeight: 600, fontSize: '15px', lineHeight: 1.25, marginBottom: '4px' },
  '& .excerpt': { color: 'var(--ink-2)', marginTop: '4px', lineHeight: 1.35 },
  '& .facts': { fontSize: '13px', fontWeight: 500 },
  '& summary': { padding: '11px 18px', color: 'var(--route)', borderTop: '1px solid var(--rule)', cursor: 'pointer' },
  '& .source': {
    borderTop: '1px solid var(--rule)', display: 'flex', justifyContent: 'space-between',
    gap: '8px 20px', flexWrap: 'wrap', padding: '11px 18px',
  },
  '& .source a': { display: 'inline-flex', alignItems: 'center', gap: '3px', textDecoration: 'none' },
  '& .source a:hover': { textDecoration: 'underline' },
  '& .unavailable': { padding: '14px 18px', color: 'var(--warn)' },
  '@media (max-width: 760px)': {
    '& .regions': { gridTemplateColumns: '1fr' },
    '& article + article': { borderLeft: 0, borderTop: '1px solid var(--rule-strong)' },
    '& article header, & .report, & summary, & .source': { padding: '12px 14px' },
    '& .report': { gap: '10px' },
    '& .report img': { aspectRatio: '4 / 5' },
  },
})

function summary(reports: MinObservation[]) {
  if (!reports.length) return 'No matching observations in the past seven days.'
  let count = (test: (report: MinObservation) => boolean) => reports.filter(test).length
  let slides = count((r) => r.avalanche)
  let remote = count((r) => r.remote)
  let caught = count((r) => r.caught)
  let sentences: string[] = []
  if (slides) {
    let subject = reports.length === 1 ? 'One report' : `${slides} of ${reports.length} reports`
    let triggers = remote === slides ? ' with remote triggering' : remote ? `, including ${remote} with remote triggers` : ''
    sentences.push(`${subject} described avalanche activity${triggers}.`)
  }
  if (caught) sentences.push(`${caught === 1 ? 'One report' : `${caught} reports`} mentioned someone being caught.`)
  let signs = [...new Set(reports.flatMap((r) => r.signs))]
    .map((sign) => ({ sign, n: count((r) => r.signs.includes(sign)) }))
    .sort((a, b) => b.n - a.n)
  if (signs.length) {
    let observations = signs.map(({ sign, n }) => `${sign} (${n})`)
    sentences.push(`People reported ${new Intl.ListFormat('en-CA').format(observations)}.`)
  }
  return sentences.join(' ') || 'See the individual trip reports for conditions.'
}

function reportLink(report: MinObservation, today: string) {
  let isToday = report.postedDate === today
  let delayed = report.date !== report.postedDate
  let facts = [
    report.caught ? 'Someone caught' : '',
    report.detail || (report.avalanche ? 'Avalanche observed' : ''),
    report.remote ? 'Remote trigger reported' : '',
    ...report.signs.filter((sign) => sign !== 'new snow').map((sign) => sign[0]!.toUpperCase() + sign.slice(1)),
  ].filter(Boolean)
  return (
    <a key={report.id} class="report" href={`${MIN_URL}/${report.id}`} target="_blank" rel="noopener noreferrer">
      {report.thumbnail ? <img src={report.thumbnail} alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" /> : null}
      <div>
        <span class="meta">
          <span>
            <time datetime={report.submittedAt ?? report.date}>
              {isToday ? (
                <>
                  <span class="today">{delayed ? 'Posted today' : 'Today'}</span>
                  {report.submittedAt ? ` ${formatTime(report.submittedAt)}` : ''}
                </>
              ) : (
                <>{delayed ? 'Posted ' : ''}{formatShortDate(report.postedDate)}</>
              )}
            </time>
            {delayed ? <><br />Observed <time datetime={report.date}>{formatShortDate(report.date)}</time></> : null}
            {report.region ? ` · ${report.region}` : ''}
            {report.photos ? ` · ${report.photos}\u00a0${report.photos === 1 ? 'photo' : 'photos'}` : ''}
          </span>
          <ChevronRight />
        </span>
        <h4>{report.title}</h4>
        {facts.length ? <p class="facts">{facts.join(' · ')}</p> : null}
        {report.excerpt ? <p class="excerpt">“{report.excerpt}”</p> : null}
      </div>
    </a>
  )
}

function region(label: string, reports: MinObservation[], today: string) {
  let remaining = reports.length - 2
  return (
    <article>
      <header>
        <div class="area">
          <h3>{label}</h3>
          <span>{reports.length} {reports.length === 1 ? 'report' : 'reports'}</span>
        </div>
        <p>{summary(reports)}</p>
      </header>
      {reports.slice(0, 2).map((report) => reportLink(report, today))}
      {remaining > 0 ? (
        <details>
          <summary>{remaining} more {remaining === 1 ? 'report' : 'reports'}</summary>
          {reports.slice(2).map((report) => reportLink(report, today))}
        </details>
      ) : null}
    </article>
  )
}

export function MinReports(handle: Handle<{ feed: MinFeed | null }>) {
  return () => {
    let { feed } = handle.props
    return (
      <section aria-labelledby="min" mix={style}>
        <div class="section-head">
          <h2 id="min">Backcountry field reports</h2>
          {feed ? <span class="aside">MIN · {formatShortDate(feed.from)} – {formatShortDate(feed.to)}</span> : null}
        </div>
        <div class="panel">
          {feed?.stale ? <p class="unavailable">Refresh failed. Showing reports saved {formatDateTime(feed.fetchedAt)}.</p> : null}
          {feed ? (
            <div class="regions">
              {region('Glacier National Park', feed.reports.filter((r) => r.area === 'glacier'), feed.to)}
              {region(`Within ${REVELSTOKE_RADIUS_KM} km of Revelstoke`, feed.reports.filter((r) => r.area === 'revelstoke'), feed.to)}
            </div>
          ) : <p class="unavailable">MIN reports are temporarily unavailable. Check Avalanche Canada directly.</p>}
          <div class="source">
            <span>Unverified community observations. Counts refer to reports. Check the <a href="https://avalanche.ca/map" target="_blank" rel="noopener">local forecast</a> before travelling.</span>
            <a href={MIN_URL} target="_blank" rel="noopener">Avalanche Canada · All MIN reports <ChevronRight /></a>
          </div>
        </div>
      </section>
    )
  }
}
