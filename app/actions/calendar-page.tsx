import type { Handle } from 'remix/component'

import type { CalendarPeriod } from '../server/accuracy.ts'
import { shiftDate } from '../server/forecast-totals.ts'
import { dayLabel, difference, forecastDate, leadComparison, LEADS, metrics, signedSnow, type SnowDay } from '../ui/public/accuracy.ts'
import { ChevronRight } from '../ui/public/icons.tsx'
import { Nav } from '../ui/nav.tsx'
import { calendarStyle } from './calendar-style.ts'
import type { Loaded } from './controller.tsx'
import { Document, type Shell } from './document.tsx'

const monthName = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const short = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const monthTitle = (month: string) => monthName.format(new Date(month + '-01'))
const shortDate = (date: string) => short.format(new Date(date))
const earlier = (lead: number) => lead === 1 ? '1 day earlier' : lead + ' days earlier'

function href(lead: number, range: CalendarPeriod['range'], month?: string | null, date?: string) {
  let q = new URLSearchParams({ lead: String(lead) })
  if (range) {
    q.set('range', range)
    if (month) q.set('detail', month)
  } else if (month) {
    q.set('year', month.slice(0, 4))
    q.set('month', month.slice(5))
  }
  if (date) q.set('date', date)
  return '/audit?' + q
}

function rangePicker(p: CalendarPeriod) {
  let months = []
  for (let year = Number(p.latest.slice(0, 4)); year >= 2026; year--) {
    for (let m of ['12', '11', '04', '03', '02', '01']) {
      let month = year + '-' + m
      if (month >= '2026-02' && month <= p.latest) months.push(month)
    }
  }
  return <nav class="ranges" aria-label="Score range">
    <a href={href(p.lead, 'season')} aria-current={p.range === 'season' ? 'page' : undefined}>Current season</a>
    <a href={href(p.lead, 'week')} aria-current={p.range === 'week' ? 'page' : undefined}>Week</a>
    <details>
      <summary aria-current={p.period ? 'page' : undefined}>Month ⌄</summary>
      <div>{months.map(m => <a key={m} href={href(p.lead, null, m)} aria-current={p.period === m ? 'page' : undefined}>{monthTitle(m)}</a>)}</div>
    </details>
    <a href={href(p.lead, 'all')} aria-current={p.range === 'all' ? 'page' : undefined}>All time</a>
  </nav>
}

// One slot per calendar day, including blanks. Keep zeroes on the baseline
// and leave gaps where either half of the comparison is unavailable.
function trend(days: SnowDay[], lead: number) {
  let misses = days.map(day => difference(day, lead))
  if (!misses.some(n => n != null)) return null
  let peak = Math.max(1, ...misses.map(n => Math.abs(n ?? 0)))
  let paths = ['', '', '']
  for (let [i, n] of misses.entries()) {
    if (n == null) continue
    let height = Math.max(1, Math.round(32 * Math.abs(n) / peak))
    paths[Math.sign(n) + 1] += `M${i + 0.5} ` + (n === 0 ? '-1v2' : `0v${-Math.sign(n) * height}`)
  }
  let first = shortDate(days[0]!.date)
  let last = shortDate(days.at(-1)!.date)
  return <figure class="trend">
    <figcaption>
      <span data-sign="1">↑ Forecast too low</span>
      <span data-sign="-1">↓ Too high</span>
      <span>{lead}d · ±{peak} cm</span>
    </figcaption>
    <svg viewBox={`0 -34 ${days.length} 68`} preserveAspectRatio="none" role="img"
      aria-label={`Daily reported minus forecast, ${first} to ${last}. Gaps are missing comparisons. Scale plus or minus ${peak} cm.`}>
      <path d={`M0 0H${days.length}`} stroke="var(--rule)" />
      {paths.map((d, i) => <path key={i} data-sign={i - 1} d={d} stroke="currentColor" strokeWidth="0.74" />)}
    </svg>
    <div>
      <span>{first}</span>
      {days.map(({ date }, i) => date.endsWith('-01') && i / days.length > 0.16 && i / days.length < 0.84
        ? <time key={date} datetime={date} style={{ left: i / days.length * 100 + '%' }}>{shortDate(date)}</time> : null)}
      <span>{last}</span>
    </div>
  </figure>
}

function verdict(day: SnowDay, p: CalendarPeriod, full = false) {
  let delta = difference(day, p.lead)
  if (day.date >= p.today) return 'Pending'
  if (delta == null) {
    if (day.actual != null) return 'No forecast'
    return full && day.forecasts[p.lead - 1] == null ? 'No report or forecast' : 'No report'
  }
  if (!delta) return full ? 'Exactly as forecast' : 'Exact'
  let direction = delta > 0 ? 'Too low' : 'Too high'
  return full ? `Forecast ${direction.toLowerCase()} by ${Math.abs(delta)} cm (${signedSnow(delta)})` : direction
}

function inspection(days: SnowDay[], day: SnowDay, p: CalendarPeriod) {
  let { lead } = p
  let index = days.indexOf(day)
  let forecast = day.forecasts[lead - 1]
  let carried = day.changes?.map((date, i) => date !== shiftDate(day.date, -i - 1) ? date : null)
  let changed = carried?.[lead - 1]
  let step = (offset: number, label: string) => {
    let other = days[index + offset]
    return other && other.date === shiftDate(day.date, offset)
      ? <a href={href(lead, p.range, p.period, other.date)} aria-label={label}><ChevronRight /></a>
      : <span />
  }
  return <section class="inspection" aria-label="Selected date">
    <div class="steps">
      {step(-1, 'Previous day')}
      <h2>{shortDate(day.date)}, {day.date.slice(0, 4)}</h2>
      {step(1, 'Next day')}
    </div>
    <div class="pair">
      <div>Reported<strong>{day.actual ?? '—'} <small>cm</small></strong></div>
      <div>Forecast<strong>{forecast ?? '—'} <small>cm</small></strong></div>
    </div>
    <p class="result" data-sign={Math.sign(difference(day, lead) ?? 0)}>{verdict(day, p, true)}</p>
    <h3>Forecast as of: {earlier(lead)}</h3>
    <p>{forecastDate(day, lead)} {lead === 1 ? 'before 3 pm' : 'at day’s end'} · Revelstoke time</p>
    <nav class="strip" aria-label="Forecast in cm by days earlier">
      {LEADS.toReversed().map(l => {
        let amount = day.forecasts[l - 1]
        let last = carried?.[l - 1]
        return <a key={l} data-lead={l} href={href(l, p.range, p.period, day.date)} aria-current={lead === l ? 'true' : undefined}
          aria-label={`${earlier(l)}, ${amount == null ? 'unavailable' : amount + ' cm'}${last ? ', last known' : ''}`}>
          {l}d<b>{amount ?? '—'}{last && <sup>*</sup>}</b>
        </a>
      })}
    </nav>
    <p>Days earlier · cm {carried?.some(Boolean) && ' · * Last known'}</p>
    {changed && <p>Last recorded change: {shortDate(changed)}</p>}
  </section>
}

function comparison(days: SnowDay[]) {
  let { n, misses } = leadComparison(days)
  return <details class="method">
    <summary>Compare lead times &amp; see how we score</summary>
    <p>{n ? `Average miss in cm on ${n} ${n === 1 ? 'day' : 'days'} with a report and all eight forecasts in this range.`
      : 'No days with a report and all eight forecasts in this range.'}</p>
    {n > 0 && <div class="strip">{LEADS.toReversed().map(l => <span key={l}>{l}d<b>{misses[l - 1]?.toFixed(1)}</b></span>)}</div>}
    <p>Reported minus forecast: + means more snow than forecast, − means less. Average miss ignores the sign. Every matched day counts once, including zeroes.</p>
    <p>We use the last whole-day forecast saved before 3 pm the day before, or by the end of the day for earlier forecasts. Unchanged values carry forward. A published period without a readable snow amount counts as zero.</p>
    <p>Reported is the highest New Snow reading saved between <a href="https://www.revelstokemountainresort.com/internal/printable-avalanche-report/">3 pm resets</a>. Visits trigger updates, so we may miss the peak. Alpine forecasts can cover different hours.</p>
    <p>We track Nov 1–Apr 15, starting February 2026. Missing pairs, out-of-window reports and unfinished days are not scored.</p>
  </details>
}

function explorer(days: SnowDay[], p: CalendarPeriod) {
  let { lead, range, period } = p
  let paged = range === 'season' || range === 'all'
  let months = paged ? [...new Set(days.map(d => d.date.slice(0, 7)))] : []
  let explicit = days.find(d => d.date === p.selected)
  let detail = explicit?.date.slice(0, 7) ?? p.detail
  let candidates = detail && months.includes(detail) ? days.filter(d => d.date.startsWith(detail)) : days
  let selected = explicit ?? candidates.findLast(d => difference(d, lead) != null)
    ?? candidates.findLast(d => d.actual != null || d.forecasts.some(v => v != null))
  let month = selected?.date.slice(0, 7) ?? candidates.at(-1)?.date.slice(0, 7)
  let rows = paged && month ? days.filter(d => d.date.startsWith(month)) : days
  let page = month ? months.indexOf(month) : -1
  let monthStep = (m: string | undefined, label: string) => m
    ? <a href={href(lead, range, m)} aria-label={label}><ChevronRight /></a> : <span />
  let { stats, summary } = metrics(days, lead)
  let title = period ? monthTitle(period) : range === 'all' ? 'All winters' : range === 'week' ? 'Last 7 days'
    : range === 'rolling' ? 'Last 30 days' : 'Current season'
  return <main id="accuracy">
    <header><h1>Forecast audit</h1>{rangePicker(p)}</header>
    {range !== 'all' && trend(days, lead)}
    <div class="columns">
      {selected ? inspection(days, selected, p) : <section class="inspection">
        <h2>{month && paged ? monthTitle(month) : title}</h2>
        <p>{p.start >= p.today ? 'Reports pending.' : 'No daily readings here.'} Try another month or range.</p>
      </section>}
      <section class="scores">
        <h2>{title} · {earlier(lead)}</h2>
        <p>{p.start <= p.end && `${shortDate(p.start)}, ${p.start.slice(0, 4)} – ${shortDate(p.end)}, ${p.end.slice(0, 4)} · `}{summary}</p>
        <div class="stats">
          <span>Too high<b>{stats[2][1]}</b></span><span>Exact<b>{stats[3][1]}</b></span>
          <span>Too low<b>{stats[1][1]}</b></span><span>Avg. miss<b>{stats[0][1]} {stats[0][2]}</b></span>
        </div>
        {comparison(days)}
        {paged && month && <div class="steps">
          {monthStep(months[page - 1], 'Previous detail month')}
          <h2>Daily detail · {monthTitle(month)}</h2>
          {monthStep(months[page + 1], 'Next detail month')}
        </div>}
        {selected && <nav class="rows" aria-label="Daily snowfall in centimetres">
          <div><span>Date</span><span>Reported</span><span>Forecast</span><span>+/− cm</span><span>Verdict</span></div>
          {rows.toReversed().map(day => {
            let delta = difference(day, lead)
            return <a key={day.date} data-day={day.date} href={href(lead, range, period, day.date)}
              aria-label={dayLabel(day, lead) + ', ' + verdict(day, p)} aria-current={day === selected ? 'date' : undefined}>
              <time datetime={day.date}>{shortDate(day.date)}</time><span>{day.actual ?? '—'}</span><span>{day.forecasts[lead - 1] ?? '—'}</span>
              <b data-sign={Math.sign(delta ?? 0)}>{signedSnow(delta)}</b><span>{verdict(day, p)}</span>
            </a>
          })}
        </nav>}
      </section>
    </div>
  </main>
}

export function CalendarPage(handle: Handle<{ shell: Shell; period: CalendarPeriod; calendar: Loaded<SnowDay[]> }>) {
  return () => {
    let { shell, period, calendar } = handle.props
    let context = period.selected && calendar.value?.some(day => day.date === period.selected)
      ? `${period.selected} · ${earlier(period.lead)} · ` : ''
    return (
      <Document shell={shell} path="/audit" title={context + 'Forecast audit · Truflake'}
        description="Compare Revelstoke snowfall with the forecasts made one to eight days earlier.">
        <div class="page" mix={calendarStyle}>
          <Nav current="audit" />
          {calendar.value ? explorer(calendar.value, period) : <main id="accuracy"><h1>Forecast audit</h1><p>Audit data could not be loaded. Please try again.</p></main>}
        </div>
      </Document>
    )
  }
}
