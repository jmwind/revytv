import type { Handle } from 'remix/component'

import { seasonSummary, type CalendarPeriod } from '../server/accuracy.ts'
import { shiftDate } from '../server/forecast-totals.ts'
import {
  dayReadout, difference, forecastDate, leadComparison, leadExample, LEADS, metrics, plot, resultText, signedSnow, VIEWS, type SnowDay,
} from '../ui/public/accuracy.ts'
import { ChevronRight } from '../ui/public/icons.tsx'
import { Nav } from '../ui/nav.tsx'
import { calendarStyle } from './calendar-style.ts'
import type { Loaded } from './controller.tsx'
import { Document, type Shell } from './document.tsx'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const week = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function shortDate(date: string) {
  return MONTHS[Number(date.slice(5, 7)) - 1]!.slice(0, 3) + ' ' + Number(date.slice(8))
}

function auditHref(p: CalendarPeriod, range: CalendarPeriod['range'], month?: string) {
  let q = new URLSearchParams()
  if (range) {
    q.set('range', range)
    if (month) q.set('detail', month)
  } else if (month) {
    q.set('year', month.slice(0, 4))
    q.set('month', month.slice(5, 7))
  }
  if (p.lead !== 1) q.set('lead', String(p.lead))
  if (p.view !== VIEWS[0]) q.set('view', p.view.toLowerCase())
  return '/audit' + (q.size ? '?' + q : '') + (range && month ? '#daily' : '')
}

function periodPicker(p: CalendarPeriod) {
  let shown = p.period ?? p.latest
  let year = Number(shown.slice(0, 4))
  let title = MONTHS[Number(shown.slice(5)) - 1] + ' ' + year
  let m = Number(shown.slice(5))
  let previous = m >= 5 && m <= 11 ? year + '-04' : shiftDate(shown + '-01', -1)
  let next = !p.period ? p.latest : m >= 4 && m <= 10 ? year + '-11' : shiftDate(p.end, 1)
  let href = (date?: string) => auditHref(p, null, date)
  return (
    <nav class="period" aria-label="Date range">
      <a class="prev" href={href(previous)} aria-label="Previous month"><ChevronRight /></a>
      <details>
        <summary>{p.period ? title : p.range ? 'By month' : 'Last 30 days'} <span aria-hidden="true">⌄</span></summary>
        <div class="picker">
          <a href={href()}>Last 30 days</a>
          <div class="year">
            <a class="prev" href={href((year - 1) + shown.slice(4))} aria-label="Previous year"><ChevronRight /></a>
            <b>{year}</b>
            <a href={href((year + 1) + shown.slice(4))} aria-label="Next year"><ChevronRight /></a>
          </div>
          {MONTHS.map((name, i) => {
            if (i >= 4 && i < 10) return null
            let value = year + '-' + String(i + 1).padStart(2, '0')
            return <a key={name} href={href(value)} aria-current={p.period === value ? 'date' : undefined}>{name.slice(0, 3)}</a>
          })}
        </div>
      </details>
      <a href={href(next)} aria-label={p.period ? 'Next month' : 'Current month'}><ChevronRight /></a>
    </nav>
  )
}

function dayDetail(day: SnowDay, lead: number) {
  let forecast = day.forecasts[lead - 1]
  let delta = difference(day, lead)
  let peak = Math.max(1, day.actual ?? 0, ...day.forecasts.map(x => x ?? 0))
  return (
    <aside class="inspection" aria-label="Selected date">
      <div class="day-nav">
        <button class="prev" aria-label="Previous day"><ChevronRight /></button>
        <h2>{shortDate(day.date)}</h2>
        <button aria-label="Next day"><ChevronRight /></button>
      </div>
      <div class="pair">
        <div><span><i class="solid" />Reported</span><strong>{day.actual ?? '—'}</strong> cm</div>
        <div><span><i class="ring" /><span id="forecast-name">{forecastDate(day, lead)} forecast</span></span><strong>{forecast ?? '—'}</strong> cm</div>
      </div>
      <p class="result" data-sign={Math.sign(delta ?? 0)} aria-live="polite">{resultText(delta)}</p>
      <h3>How the forecast changed</h3>
      <div class="revisions" style={{ '--reading': (day.actual ?? 0) / peak * 100 + '%' }} data-actual={String(day.actual != null)}>
        {[...LEADS].reverse().map(l => {
          let n = day.forecasts[l - 1]
          return <button key={l} data-lead={l} aria-pressed={l === lead} aria-label={l + (l === 1 ? ' day out, ' : ' days out, ') + (n == null ? 'unavailable' : n + ' cm')}>
            <span data-missing={String(n == null)} style={{ height: (n ?? 0) / peak * 100 + '%' }}><b>{n ?? '–'}</b></span>
            <small>{l}d</small>
          </button>
        })}
      </div>
      <p class="caption">Days earlier · cm <span class="reference">Reported</span></p>
    </aside>
  )
}

function auditHeader(p: CalendarPeriod) {
  let startLabel = shortDate(p.start) + (p.start.slice(0, 4) === p.end.slice(0, 4) ? '' : ', ' + p.start.slice(0, 4))
  let dates = p.range === 'all' ? 'Nov 1 – Apr 15 each season'
    : p.start > p.end ? 'Season starts Nov 1' : startLabel + ' – ' + shortDate(p.end) + ', ' + p.end.slice(0, 4)
  return (
    <header class="intro">
      <div>
        <h1>Forecast audit</h1>
        <p>Revelstoke Mountain Resort <span>·</span> {dates}</p>
      </div>
      <div class="ranges">
        <nav class="scopes" aria-label="Season range">
          <a href={auditHref(p, 'season')} aria-current={p.range === 'season' ? 'page' : undefined}>Current season</a>
          <a href={auditHref(p, 'all')} aria-current={p.range === 'all' ? 'page' : undefined}>All time</a>
        </nav>
        {periodPicker(p)}
      </div>
    </header>
  )
}

function explorer(records: SnowDay[], p: CalendarPeriod) {
  let { lead, view } = p
  if (!records.length) return (
    <main id="accuracy">
      {auditHeader(p)}
      <p class="notice">Audit covers November 1 through April 15. No completed days in this range. <a href={auditHref(p, 'all')}>See all seasons</a></p>
    </main>
  )
  let archive = p.range ? seasonSummary(records) : null
  let month = archive?.seasons.flatMap(s => s.months).find(m => m === p.detail)
    ?? archive?.seasons[0]?.months.at(-1) ?? (archive ? records.at(-1)!.date.slice(0, 7) : null)
  let days = month ? records.filter(d => d.date.startsWith(month)) : records
  let selected = days.find(d => d.date === p.selected)
    ?? days.findLast(d => difference(d, lead) != null && (d.actual || d.forecasts[lead - 1]))
    ?? days.findLast(d => d.actual != null) ?? days.find(d => d.forecasts[lead - 1] != null) ?? days[0]!
  let { max, limit, path, bars } = plot(days, lead)
  let totals = archive?.summaries[lead - 1]
  let { stats, summary, tendency } = totals ?? metrics(days, lead)
  let { misses, n } = leadComparison(records)
  let largest = Math.max(1, ...misses.map(v => v ?? 0))
  let first = new Date(days[0]!.date).getUTCDay()
  let views = (
    <div class="views" role="group" aria-label="View">
      {VIEWS.map(name => <button key={name} data-mode={name} aria-pressed={name === view}>{name}</button>)}
    </div>
  )
  let example = <p class="example">{leadExample(selected, lead)}</p>
  let comparison = (
    <section class="comparison">
      <div>
        <h2>Average error by forecast day</h2>
        <p>{n ? 'Average error in cm for the ' + n + (n === 1 ? ' day' : ' days') + ' with all eight forecasts.' : 'Average error in cm by days ahead.'} Shorter bars mean smaller errors.</p>
      </div>
      {n ? <div class="ranks">
        {LEADS.map((l, i) => <button key={l} data-lead={l} aria-pressed={lead === l}>
          <span>{l}d</span><i style={{ '--ratio': (misses[i] ?? 0) / largest * 100 + '%' }} /><b>{misses[i]?.toFixed(1)}</b>
        </button>)}
      </div> : <p>No dates in this range have all eight forecasts and a snowfall report.</p>}
    </section>
  )
  return (
    <main id="accuracy" data-view={view} data-days={JSON.stringify(days)} data-summaries={JSON.stringify(archive?.summaries)}>
      {auditHeader(p)}
      <div class="tools">
        {archive ? <span class="coverage">{summary}</span> : views}
        <div class="leads" role="group" aria-label="Days earlier">
          <span>Days earlier</span>
          {LEADS.map(l => <button key={l} data-lead={l} aria-pressed={l === lead} aria-label={l + (l === 1 ? " day ahead" : " days ahead")}>{l}</button>)}
        </div>
      </div>
      {!archive && <div class="context">
        {example}
        <span class="coverage">{summary}</span>
      </div>}
      <div class="stats">
        {stats.map(([label, v, unit, meaning]) => (
          <div key={label}><span>{label}</span><strong>{v}</strong> <small>{unit}</small><p>{meaning}</p></div>
        ))}
      </div>
      {archive && month && (
        <section class="archive">
          <p class="tendency">{tendency}</p>
          {comparison}
          <div id="daily">
            <h2>Daily detail · {MONTHS[Number(month.slice(5)) - 1]} {month.slice(0, 4)}</h2>
            {archive.seasons.map(({ label, months }, i) => (
              <div class="winter" key={label}>
                <b>{label}</b>
                <span>{totals?.bySeason[i] ?? 'No comparisons'}</span>
                <nav aria-label={label + ' months'}>
                  {months.map(m => <a key={m} href={auditHref(p, p.range, m)} aria-current={m === month ? 'date' : undefined}>
                    {MONTHS[Number(m.slice(5)) - 1]!.slice(0, 3)}
                  </a>)}
                </nav>
              </div>
            ))}
            <div class="tools">{views}{example}</div>
          </div>
        </section>
      )}
      {!days.some(d => d.actual != null) ? (
        <p class="notice">No completed snowfall reports in this range. <a href="/audit">See the last 30 days</a></p>
      ) : null}
      <section class="panel display">
        <div class="chart">
          <div class="legend amounts">
            <span><i class="solid" />Reported</span>
            <span><i class="ring" /><span id="forecast-key">{lead}-day forecast</span></span>
            <span class="extra">Snowfall in cm</span>
          </div>
          <div class="legend errors">
            <span>+ More snow</span><span>− Less snow</span><span>0 Exact</span>
            <span class="extra">Difference in cm</span><span class="unit">cm</span>
          </div>
          <div class="plot">
            <div class="axis" aria-hidden="true">
              {[0, 1, 2, 3, 4].map(i => <div key={i}>
                <span>{max * (4 - i) / 4}</span><span>{i < 2 ? '+' : ''}{limit * (2 - i) / 2}</span>
              </div>)}
            </div>
            <div class="week" aria-hidden="true">{week.map(d => <span key={d}>{d}</span>)}</div>
            <div class="days" style={{ '--offset': String(first + 1) }}>
              {days.map((day, i) => {
                let bar = bars[i]!
                return (
                  <button key={day.date} data-day={i} data-date={shortDate(day.date)} aria-label={bar.label}
                    aria-pressed={day === selected} tabIndex={day === selected ? 0 : -1} data-sign={Math.sign(bar.delta ?? 0)}
                    style={{ '--actual': bar.height, '--forecast': bar.point, '--error': bar.error }}>
                    <span class="tick">{shortDate(day.date)}</span>
                    <span class="date">{day.date.endsWith('-01') ? shortDate(day.date) : Number(day.date.slice(8))}</span>
                    <span class="gap">{signedSnow(bar.delta)}</span>
                    <span class="actual" data-missing={String(day.actual == null)}>{day.actual ?? '–'}</span>
                    <span class="prediction" data-missing={String(bar.forecast == null)}>{bar.forecast ?? '–'}</span>
                    <span class="delta" data-missing={String(bar.delta == null)} />
                  </button>
                )
              })}
              <svg viewBox={'0 0 ' + days.length + ' ' + max} preserveAspectRatio="none" aria-hidden="true">
                <path class="halo" d={path} vector-effect="non-scaling-stroke" />
                <path d={path} vector-effect="non-scaling-stroke" />
              </svg>
            </div>
          </div>
          <div class="readout">
            <b>{shortDate(selected.date)}</b>
            <span>{dayReadout(selected, lead)}</span>
            <em data-sign={Math.sign(difference(selected, lead) ?? 0)}>{resultText(difference(selected, lead))}</em>
          </div>
        </div>
        {dayDetail(selected, lead)}
      </section>
      <p class="guide">Select a date to see how its forecast changed. A dash or × means no comparison. {!archive && <span class="tendency">{tendency}</span>}</p>
      {!archive && comparison}
      <p class="source">Reported snow is the highest “New Snow” reading we saved for the
        resort’s <a href="https://www.revelstokemountainresort.com/internal/printable-avalanche-report/">3 pm reset</a>.
        The alpine forecast can cover different hours.</p>
      <details class="method">
        <summary>How to read this audit</summary>
        <p>Audit covers November 1 through April 15. The current season stays available until the next one begins.
          Each day with both a forecast and a completed report counts once, including recorded zeroes.
          All time counts seasons with a comparison at the selected lead. Coverage starts in February 2026.
          Selecting a month under Daily detail leaves the overall scores unchanged.</p>
        <p>Pick how many days earlier to look. Choose 4 for Friday and you’ll see the forecast on file at the end
          of Monday in Revelstoke. For 1 day earlier we stop before 3 pm on Thursday, when Friday’s snow starts counting.</p>
        <p>Subtract the forecast from the report. For 12 cm forecast and 10 cm reported, the result is
          −2 cm in red. For 14 cm reported, it’s +2 cm in green. Both forecasts were off by 2 cm, so their
          average error is 2 cm. An exact forecast contributes zero.</p>
        <p>We carry the last known forecast forward when no change was recorded. A published period without a snow amount counts as 0 cm. We exclude missing pairs and
          unfinished days. Older reports used UTC dates. We omit peaks outside the resort’s reporting window.
          Visits trigger updates, so the highest reading we saved may be lower than the final total.</p>
        <a href="/history">Explore season totals</a>
      </details>
    </main>
  )
}

export function CalendarPage(handle: Handle<{ shell: Shell; period: CalendarPeriod; calendar: Loaded<SnowDay[]> }>) {
  return () => {
    let { shell, period, calendar } = handle.props
    return (
      <Document shell={shell} path="/audit" title="Forecast audit · Truflake"
        description="Compare Revelstoke snowfall with the forecasts made one to eight days earlier.">
        <div class="page" mix={calendarStyle}>
          <Nav current="audit" />
          {calendar.value ? explorer(calendar.value, period) : <p>Audit data could not be loaded. Please try again.</p>}
        </div>
      </Document>
    )
  }
}
