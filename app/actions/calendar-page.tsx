import type { Handle } from 'remix/component'

import type { CalendarPeriod } from '../server/accuracy.ts'
import { shiftDate } from '../server/forecast-totals.ts'
import {
  dayReadout, difference, leadComparison, LEADS, metrics, plot, resultText, VIEWS, type SnowDay,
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

function periodPicker(p: CalendarPeriod) {
  let shown = p.period ?? p.latest
  let year = Number(shown.slice(0, 4))
  let title = MONTHS[Number(shown.slice(5)) - 1] + ' ' + year
  let previous = shiftDate(shown + '-01', -1)
  let next = p.period ? shiftDate(p.end, 1) : p.latest
  let href = (date?: string) => {
    let q = new URLSearchParams()
    if (date) {
      q.set('year', date.slice(0, 4))
      q.set('month', date.slice(5, 7))
    }
    if (p.lead !== 1) q.set('lead', String(p.lead))
    if (p.view !== VIEWS[0]) q.set('view', p.view.toLowerCase())
    return '/calendar' + (q.size ? '?' + q : '')
  }
  return (
    <nav class="period" aria-label="Date range">
      <a class="prev" href={href(previous)} aria-label="Previous month"><ChevronRight /></a>
      <details>
        <summary>{p.period ? title : 'Last 30 days'} <span aria-hidden="true">⌄</span></summary>
        <div class="picker">
          <a href={href()}>Last 30 days</a>
          <div class="year">
            <a class="prev" href={href((year - 1) + shown.slice(4))} aria-label="Previous year"><ChevronRight /></a>
            <b>{year}</b>
            <a href={href((year + 1) + shown.slice(4))} aria-label="Next year"><ChevronRight /></a>
          </div>
          {MONTHS.map((name, i) => {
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
        <div><span><i class="solid" />Actual</span><strong>{day.actual ?? '—'}</strong> cm</div>
        <div><span><i class="ring" /><span id="forecast-name">{lead}-day forecast</span></span><strong>{forecast ?? '—'}</strong> cm</div>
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
      <p class="caption">Days ahead · cm <span class="reference">Actual</span></p>
    </aside>
  )
}

function explorer(days: SnowDay[], p: CalendarPeriod) {
  let { lead, view } = p
  let selected = days.find(d => d.date === p.selected)
    ?? days.findLast(d => difference(d, lead) != null && (d.actual || d.forecasts[lead - 1]))
    ?? days.findLast(d => d.actual != null) ?? days.find(d => d.forecasts[lead - 1] != null) ?? days[0]!
  let { max, limit, path, bars } = plot(days, lead)
  let { misses, n } = leadComparison(days)
  let largest = Math.max(1, ...misses.map(v => v ?? 0))
  let first = new Date(p.start).getUTCDay()
  let startLabel = shortDate(p.start) + (p.start.slice(0, 4) === p.end.slice(0, 4) ? '' : ', ' + p.start.slice(0, 4))
  return (
    <main id="accuracy" data-view={view} data-days={JSON.stringify(days)}>
      <header class="intro">
        <div>
          <h1>Forecast accuracy</h1>
          <p>Revelstoke Mountain Resort <span>·</span> {startLabel} – {shortDate(p.end)}, {p.end.slice(0, 4)}</p>
        </div>
        {periodPicker(p)}
      </header>
      <div class="tools">
        <div class="views" role="group" aria-label="View">
          {VIEWS.map(name => <button key={name} data-mode={name} aria-pressed={name === view}>{name}</button>)}
        </div>
        <div class="leads" role="group" aria-label="Days ahead">
          <span>Days ahead</span>
          {LEADS.map(l => <button key={l} data-lead={l} aria-pressed={l === lead} aria-label={l + (l === 1 ? " day ahead" : " days ahead")}>{l}</button>)}
        </div>
      </div>
      <div class="stats">
        {metrics(days, lead).map(([label, v, unit]) => (
          <div key={label}><span>{label}</span><strong>{v}</strong> <small>{unit}</small></div>
        ))}
      </div>
      {!days.some(d => d.actual != null) ? (
        <p class="notice">No completed snowfall reports in this range. <a href="/calendar">See the last 30 days</a></p>
      ) : null}
      <section class="panel display">
        <div class="chart">
          <div class="legend">
            <span><i class="solid" />Actual</span>
            <span><i class="ring" /><span id="forecast-key">{lead}-day forecast</span></span>
            <span class="extra">Snowfall in cm</span>
          </div>
          <div class="legend errors">
            <span><i />More than forecast</span><span><i />Less than forecast</span>
            <span class="extra">Actual − forecast in cm</span>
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
            <small>Select a day for its history</small>
          </div>
        </div>
        {dayDetail(selected, lead)}
      </section>
      <section class="comparison">
        <div>
          <h2>Accuracy by lead time</h2>
          <p>{n ? 'Average miss in cm for the ' + n + (n === 1 ? ' day' : ' days') + ' with all eight forecasts.' : 'Average miss in cm by days ahead.'} Shorter bars mean smaller errors.</p>
        </div>
        {n ? <div class="ranks">
          {LEADS.map((l, i) => <button key={l} data-lead={l} aria-pressed={lead === l}>
            <span>{l}d</span><i style={{ '--ratio': (misses[i] ?? 0) / largest * 100 + '%' }} /><b>{misses[i]?.toFixed(1)}</b>
          </button>)}
        </div> : <p>No dates in this range have all eight forecasts and a snowfall report.</p>}
      </section>
      <p class="source">Actual snowfall uses the resort’s daily peak “New Snow” report. The reporting period can differ from the forecast window.</p>
      <details class="method">
        <summary>How we compare forecasts</summary>
        <p>For a three-day forecast for Friday, we take the last whole-day forecast saved by Tuesday night in Revelstoke.
          An unchanged forecast carries forward. We skip missing readings, partial day and night forecasts, and unfinished days.</p>
        <p>Actual is the highest “New Snow” reading saved for the matching UTC date. The resort’s reporting window
          can differ from the alpine forecast period, so a storm crossing midnight can affect two comparisons.</p>
        <p>Average miss counts errors in either direction. Bias shows how much the forecast averaged above or below reported snow.
          A dash or × means a missing reading. A forecast of zero counts. Each lead uses all available pairs in the summary above.</p>
        <a href="/history">Explore season totals</a>
      </details>
    </main>
  )
}

export function CalendarPage(handle: Handle<{ shell: Shell; period: CalendarPeriod; calendar: Loaded<SnowDay[]> }>) {
  return () => {
    let { shell, period, calendar } = handle.props
    return (
      <Document shell={shell} path="/calendar" title="Forecast accuracy · Truflake"
        description="Compare Revelstoke snowfall with the forecasts made one to eight days earlier.">
        <div class="page" mix={calendarStyle}>
          <Nav current="calendar" />
          {calendar.value ? explorer(calendar.value, period) : <p>Calendar data could not be loaded. Please try again.</p>}
        </div>
      </Document>
    )
  }
}
