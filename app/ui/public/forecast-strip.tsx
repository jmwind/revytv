import { clientEntry, css, on, ref } from 'remix/component'
import type { Handle } from 'remix/component'

import { Arrow, ChevronRight, Close, WeatherIcon, weatherKind } from './icons.tsx'
import {
  formatDateTime,
  formatShortDate,
  freezingShort,
  signed,
  trendOf,
  type Revision,
} from './format.ts'
import { Sparkline } from './sparkline.tsx'

export interface ForecastDayLite {
  day: string
  amount: number
  freezingLevel: number | 'valley bottom' | null
  description: string | null
  actualDate?: string
  history: Revision[]
}

// Where the lifts top out, in metres, from the resort's own figures. The forecast's
// freezing level is read against them. Subpeak is the hike above the Stoke.
const MID_GON = 800
const ELEVATIONS = [
  { label: 'Subpeak', m: 2340 },
  { label: 'Stoke', m: 2225 },
  { label: 'Ripper', m: 1960 },
  { label: 'Top Gon', m: 1694 },
  { label: 'Mid Gon', m: MID_GON },
  { label: 'Village', m: 512 },
]
const PLOT_H = 106
const VALLEY = 400
const PLOT_MAX = 2550
const INSET = 8

function elevationY(m: number): number {
  let clamped = Math.min(PLOT_MAX, Math.max(VALLEY, m))
  return INSET + ((PLOT_MAX - clamped) / (PLOT_MAX - VALLEY)) * (PLOT_H - 2 * INSET)
}

const stripStyle = css({
  '--cols': 10,
  '--gutter': '94px',
  '& .days': {
    display: 'grid',
    gridTemplateColumns: 'var(--gutter) repeat(var(--cols), minmax(0, 1fr))',
    borderBottom: '1px solid var(--rule)',
  },
  '& .days .gutter': {
    position: 'sticky',
    left: 0,
    zIndex: 1,
    background: 'var(--panel)',
    borderRight: '1px solid var(--rule)',
    padding: '12px 10px',
    fontFamily: 'var(--font-mono)',
    color: 'var(--ink-3)',
    fontSize: '10px',
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    textAlign: 'right',
  },
  '& .day': {
    appearance: 'none',
    background: 'var(--panel)',
    border: 0,
    borderRight: '1px solid var(--rule-2)',
    padding: '12px 8px 10px',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '4px',
    textAlign: 'center',
    cursor: 'pointer',
    minWidth: 0,
    position: 'relative',
    transition: 'background-color 150ms var(--ease-out)',
  },
  '& .day:last-child': { borderRight: 0 },
  // Quiet paper for calm days; luminous snow wash + top rule only when snow is forecast.
  '& .day.snow': {
    '--tone': 'var(--up)',
    background: 'var(--up-soft)',
    boxShadow: 'inset 0 2px 0 var(--up)',
  },
  '& .day.calm': {
    '--tone': 'var(--ink-3)',
    background: 'var(--panel)',
  },
  '& .day:hover': { background: 'var(--panel-2)' },
  '& .day.snow:hover': { background: 'var(--route-soft)' },
  '& .day .name': {
    fontWeight: 600,
    fontSize: '13px',
    lineHeight: 1.2,
    color: 'var(--ink)',
  },
  '& .day .date': {
    fontFamily: 'var(--font-mono)',
    color: 'var(--ink-3)',
    fontSize: '10.5px',
    letterSpacing: '0.02em',
  },
  '& .day .icon': { color: 'var(--ink-2)', margin: '5px 0 2px' },
  '& .day.snow .icon': { color: 'var(--up)' },
  '& .day .amount': {
    fontFamily: 'var(--font-cond)',
    fontWeight: 600,
    fontSize: '34px',
    lineHeight: 0.96,
    letterSpacing: '-0.025em',
    color: 'var(--tone)',
  },
  '& .day.calm .amount': { color: 'var(--ink-3)', fontWeight: 500 },
  '& .day .amount small': {
    fontFamily: 'var(--font-mono)',
    fontSize: '10.5px',
    color: 'var(--ink-3)',
    marginLeft: '2px',
    letterSpacing: 0,
    fontWeight: 400,
  },
  '& .day .bar': {
    width: '100%',
    maxWidth: '56px',
    height: '3px',
    background: 'var(--rule-2)',
    marginTop: '2px',
    overflow: 'hidden',
  },
  '& .day .bar i': {
    display: 'block',
    height: '100%',
    background: 'var(--up)',
  },
  '& .delta': {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '3px',
    fontFamily: 'var(--font-mono)',
    fontSize: '11px',
    fontWeight: 600,
    minHeight: '16px',
    marginTop: '2px',
  },
  '& .delta svg': { flexShrink: 0 },
  '& .delta.up': { color: 'var(--up)' },
  '& .delta.down': { color: 'var(--down)' },
  '& .delta.flat': { color: 'var(--ink-3)', fontWeight: 400 },
  '& .spark': { height: '18px', marginTop: '2px', display: 'flex', alignItems: 'center' },
  '& .fl': {
    fontFamily: 'var(--font-mono)',
    color: 'var(--ink-2)',
    fontSize: '10.5px',
    marginTop: '3px',
    letterSpacing: '0.01em',
  },
  // The profile carries the visible desktop values. Keep each button's spoken value.
  '@media (width > 720px)': {
    '& .fl': {
      position: 'absolute', width: '1px', height: '1px', overflow: 'hidden',
      whiteSpace: 'nowrap', clipPath: 'inset(50%)',
    },
  },
  '& .profile-heading': {
    display: 'flex', alignItems: 'center', gap: '18px', padding: '7px 12px 3px',
    fontFamily: 'var(--font-mono)', fontSize: '10.5px', color: 'var(--ink-2)',
  },
  '& .profile-heading b': {
    color: 'var(--ink)', textTransform: 'uppercase', letterSpacing: '0.06em', marginRight: 'auto',
  },
  '& .profile-heading span': { display: 'inline-flex', alignItems: 'center', gap: '7px' },
  '& .profile': {
    display: 'grid',
    gridTemplateColumns: 'var(--gutter) minmax(0, 1fr)',
    fontFamily: 'var(--font-mono)',
    height: `${PLOT_H}px`,
  },
  '& .profile .labels': {
    position: 'relative', borderRight: '1px solid var(--rule)', fontSize: '10px', color: 'var(--ink-2)',
  },
  '& .profile .labels span': {
    position: 'absolute', right: '8px', transform: 'translateY(-50%)', whiteSpace: 'nowrap', lineHeight: 1,
  },
  // Subpeak and Stoke are only five pixels apart on this scale.
  '& .profile .labels span:first-child::after': {
    content: '""', position: 'absolute', top: '50%', left: '100%', width: '12px',
    borderTop: '1px solid var(--rule)', transform: 'rotate(45deg)', transformOrigin: 'left',
  },
  '& .profile .labels b': { color: 'var(--ink)', fontWeight: 600, marginRight: '4px' },
  '& .plot': { position: 'relative' },
  '& .plot svg': { width: '100%', height: '100%', position: 'absolute', inset: 0 },
  '& .point': {
    position: 'absolute', transform: 'translate(-50%, -50%)', display: 'grid', placeItems: 'center',
    color: 'var(--route)', fontSize: '12px', fontWeight: 600, lineHeight: 1.2, whiteSpace: 'nowrap',
  },
  '& .marker': {
    display: 'inline-block', width: '8px', height: '8px', borderRadius: '50%',
    background: 'var(--route)', boxShadow: '0 0 0 2px var(--panel)',
  },
  '& .warm .marker': { background: 'var(--thaw)', borderRadius: 0, transform: 'rotate(45deg)' },
  '& .point.warm': { color: 'var(--thaw)' },
  '& .point .value': {
    position: 'absolute', left: '50%', transform: 'translateX(-50%)', bottom: '12px',
    background: 'var(--panel)', padding: '0 3px',
  },
  '& .point.high .value': { bottom: 'auto', top: '12px' },
  '& .point.missing': { color: 'var(--ink-3)', background: 'var(--panel)' },
  '& .foot-bar': {
    display: 'none', padding: '9px 14px 10px',
    fontFamily: 'var(--font-mono)', color: 'var(--ink-2)', fontSize: '11px',
  },
  '& .elevations': {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    gap: '4px 14px',
  },
  '& .elevations .key': {
    color: 'var(--ink-3)',
    textTransform: 'uppercase',
    letterSpacing: '0.07em',
    fontSize: '10px',
  },
  '& .elevations b': { color: 'var(--ink)', fontWeight: 600 },
  '& .elevations small': { fontSize: '10px', color: 'var(--ink-3)', marginLeft: '1px' },
  // Phones show one row per period with the elevation key below.
  '@media (max-width: 720px)': {
    '& .days': { display: 'block' },
    '& .days .gutter, & .profile, & .profile-heading': { display: 'none' },
    '& .foot-bar': { display: 'block' },
    '& .day': {
      width: '100%',
      display: 'grid',
      gridTemplateColumns: '64px 28px 64px minmax(0, 1fr) auto',
      gridTemplateAreas: '"name icon amount delta fl" "date icon amount spark fl"',
      alignItems: 'center',
      columnGap: '10px',
      rowGap: '0',
      textAlign: 'left',
      padding: '9px 14px 9px 16px',
      borderRight: 0,
      borderBottom: '1px solid var(--rule-2)',
    },
    '& .day.snow': { boxShadow: 'inset 3px 0 0 var(--up)' },
    '& .day.calm': { boxShadow: 'none' },
    '& .day .bar': { display: 'none' },
    '& .day:last-child': { borderBottom: 0 },
    '& .day .name': { gridArea: 'name', alignSelf: 'end' },
    '& .day .date': { gridArea: 'date', alignSelf: 'start' },
    '& .day .icon': { gridArea: 'icon', margin: 0 },
    '& .day .amount': { gridArea: 'amount', fontSize: '28px' },
    '& .delta': { gridArea: 'delta', alignSelf: 'end', minHeight: 0, marginTop: 0 },
    '& .spark': { gridArea: 'spark', alignSelf: 'start', marginTop: 0, height: '16px' },
    '& .fl': { gridArea: 'fl', marginTop: 0, textAlign: 'right', lineHeight: 1.25 },
    '& .fl small': { display: 'block', color: 'var(--ink-3)', fontSize: '10px' },
  },
})

// The day detail opens as a modal so the page never has to scroll to it.
const dialogStyle = css({
  padding: 0,
  border: '1px solid var(--rule-strong)',
  borderRadius: 'var(--radius-m)',
  background: 'var(--panel)',
  color: 'var(--ink)',
  width: 'min(94vw, 480px)',
  maxHeight: '90vh',
  overflow: 'auto',
  boxShadow: '0 24px 64px rgb(0 0 0 / 0.42)',
  '&::backdrop': { background: 'var(--scrim)', backdropFilter: 'blur(2px)' },
  '@media (max-width: 720px)': {
    // A sheet from the bottom edge on phones.
    width: '100%',
    maxWidth: '100%',
    margin: 'auto 0 0',
    maxHeight: '88vh',
    borderRadius: 'var(--radius-m) var(--radius-m) 0 0',
    borderBottom: 0,
  },
})

const CHART_H = 72

const detailStyle = css({
  padding: '14px 18px 16px',
  '& header': { display: 'flex', alignItems: 'baseline', gap: '10px' },
  '& header h3': { fontFamily: 'var(--font-serif)', fontSize: '22px', fontWeight: 400 },
  '& header .date': { fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--ink-2)' },
  '& button': {
    appearance: 'none',
    background: 'none',
    border: '1px solid var(--rule)',
    borderRadius: 'var(--radius-s)',
    width: '32px',
    height: '32px',
    display: 'grid',
    placeItems: 'center',
    cursor: 'pointer',
    color: 'var(--ink-2)',
  },
  '& button:hover:not(:disabled)': { color: 'var(--ink)', borderColor: 'var(--ink-3)' },
  '& button:disabled': { opacity: 0.35, cursor: 'default' },
  '& header button': { marginLeft: 'auto', alignSelf: 'center' },
  '& .desc': { fontFamily: 'var(--font-serif)', fontSize: '15px', color: 'var(--ink-2)', lineHeight: 1.4, textWrap: 'pretty' },
  // The side margins leave room for the first and last time labels, centred on their points.
  '& .revisions': {
    position: 'relative',
    height: `${CHART_H}px`,
    margin: '18px 32px 0',
    cursor: 'pointer',
    touchAction: 'pan-y',
  },
  '& .revisions::before': { content: '""', position: 'absolute', inset: '-10px -32px' },
  '& .revisions svg': { position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible' },
  '& .revisions i': {
    position: 'absolute',
    width: '5px',
    height: '5px',
    borderRadius: '50%',
    background: 'currentColor',
    transform: 'translate(-50%, -50%)',
    pointerEvents: 'none',
  },
  '& .revisions i.on': {
    width: '13px',
    height: '13px',
    background: 'var(--route)',
    border: '2px solid var(--panel)',
    boxShadow: '0 0 0 1.5px var(--route)',
  },
  '& .axis': {
    position: 'relative',
    height: '32px',
    margin: '14px 32px 0',
    fontFamily: 'var(--font-mono)',
    fontSize: '10.5px',
    lineHeight: 1.35,
    color: 'var(--ink-2)',
  },
  '& .axis span': { position: 'absolute', transform: 'translateX(-50%)', textAlign: 'center', whiteSpace: 'nowrap' },
  '& .axis small': { display: 'block', fontSize: 'inherit', color: 'var(--ink-3)' },
  '& .reading': {
    display: 'grid',
    gridTemplateColumns: '40px minmax(0, 1fr) 40px',
    alignItems: 'center',
    gap: '2px 6px',
    minHeight: '53px',
    textAlign: 'center',
    marginTop: '12px',
    paddingTop: '12px',
    borderTop: '1px solid var(--rule)',
  },
  '& .reading .when': { gridColumn: 2, fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--ink-2)' },
  '& .reading .values': {
    gridColumn: 2, display: 'flex', alignItems: 'baseline', justifyContent: 'center', flexWrap: 'wrap', gap: '0 12px',
  },
  '& .reading .values b': { fontSize: '22px', fontWeight: 600 },
  '& .reading button': { gridArea: '1 / 3 / 3', width: '40px', height: '40px' },
  '& .reading .back': { gridColumn: 1 },
  '& .reading .back svg': { transform: 'rotate(180deg)' },
})

// Every recorded forecast for one period on a true time axis. Tapping, dragging or the
// arrow keys pick a point; its figures show below. The newest is picked at first.
export function RevisionChart(handle: Handle<{ history: Revision[] }>) {
  let picked: number | null = null

  let pick = (i: number) => {
    let next = Math.max(0, Math.min(handle.props.history.length - 1, i))
    if (next === picked) return
    picked = next
    handle.update()
  }

  return () => {
    let { history } = handle.props
    let last = history.length - 1
    let at = picked ?? last
    let reading = history[at]
    if (!reading) return <p class="desc">No recorded forecasts for this day yet.</p>

    let times = history.map((h) => Date.parse(h.firstSeen))
    let start = times[0]!
    let span = times[last]! - start || 1
    let xs = times.map((t) => ((t - start) / span) * 100)
    let amounts = history.map((h) => h.amount)
    let min = Math.min(...amounts)
    let range = Math.max(...amounts) - min
    let ys = amounts.map((v) => (range ? (1 - (v - min) / range) * CHART_H : CHART_H / 2))
    let { direction } = trendOf(history)
    let change = at > 0 ? reading.amount - history[at - 1]!.amount : null

    let pickNearest = (event: PointerEvent, plot: HTMLElement) => {
      let box = plot.getBoundingClientRect()
      let x = ((event.clientX - box.left) / box.width) * 100
      let nearest = last
      for (let i = last; i >= 0; i--) {
        if (Math.abs(xs[i]! - x) < Math.abs(xs[nearest]! - x)) nearest = i
      }
      pick(nearest)
    }

    return (
      <>
        {last > 0 ? (
          <>
            <div
              class="revisions"
              role="slider"
              tabIndex={0}
              aria-label="Recorded forecast"
              aria-valuemin={1}
              aria-valuemax={history.length}
              aria-valuenow={at + 1}
              aria-valuetext={`${formatDateTime(reading.firstSeen)}, ${reading.amount} cm`}
              style={{ color: `var(--${direction})` }}
              mix={[
                on('pointerdown', (event) => {
                  event.currentTarget.setPointerCapture(event.pointerId)
                  pickNearest(event, event.currentTarget)
                }),
                on('pointermove', (event) => {
                  if (event.buttons) pickNearest(event, event.currentTarget)
                }),
                on('keydown', (event) => {
                  let to = {
                    ArrowLeft: at - 1, ArrowDown: at - 1, ArrowRight: at + 1, ArrowUp: at + 1, Home: 0, End: last,
                  }[event.key]
                  if (to == null) return
                  event.preventDefault()
                  pick(to)
                }),
              ]}
            >
              <svg viewBox={`0 0 100 ${CHART_H}`} preserveAspectRatio="none" aria-hidden="true">
                <line x1={xs[at]} x2={xs[at]} y1="-8" y2={CHART_H + 10} stroke="var(--route)"
                  stroke-opacity="0.5" vector-effect="non-scaling-stroke" />
                <polyline points={xs.map((x, i) => `${x},${ys[i]}`).join(' ')} fill="none" stroke="currentColor"
                  stroke-width="1.5" stroke-linejoin="round" vector-effect="non-scaling-stroke" />
              </svg>
              {xs.map((x, i) => (
                <i key={i} style={{ left: `${x}%`, top: `${ys[i]}px` }}></i>
              ))}
              <i class="on" style={{ left: `${xs[at]}%`, top: `${ys[at]}px` }}></i>
            </div>
            <div class="axis" aria-hidden="true">
              {/* Four even ticks fit the narrowest phone without touching. */}
              {[0, 1, 2, 3].map((i) => {
                let [day, time] = formatDateTime(new Date(start + (span * i) / 3).toISOString()).split(', ')
                return (
                  <span key={i} style={{ left: `${(i / 3) * 100}%` }}>
                    {day}
                    <small>{time}</small>
                  </span>
                )
              })}
            </div>
          </>
        ) : null}
        <div class="reading">
          <span class="when">
            {formatDateTime(reading.firstSeen)} · {at + 1}/{history.length}
          </span>
          <div class="values">
            <b>{reading.amount} cm</b>
            {change != null ? (
              <span class={change > 0 ? 'delta-up' : change < 0 ? 'delta-down' : 'delta-flat'}>
                {change ? signed(change) : '±0'}
              </span>
            ) : null}
            <span>Freezing {freezingShort(reading.freezingLevel)}</span>
          </div>
          {last > 0 ? (
            <>
              <button type="button" class="back" aria-label="Earlier forecast" disabled={at === 0}
                mix={on('click', () => pick(at - 1))}>
                <ChevronRight size={14} />
              </button>
              <button type="button" aria-label="Later forecast" disabled={at === last}
                mix={on('click', () => pick(at + 1))}>
                <ChevronRight size={14} />
              </button>
            </>
          ) : null}
        </div>
      </>
    )
  }
}

export const ForecastStrip = clientEntry(
  import.meta.url,
  function ForecastStrip(handle: Handle<{ days: ForecastDayLite[] }>) {
    let selected: number | null = null
    let dialog: HTMLDialogElement | undefined

    let show = (i: number) => {
      selected = i
      handle.update()
      handle.queueTask(() => {
        if (dialog && !dialog.open) dialog.showModal()
      })
    }
    let hide = () => {
      dialog?.close()
      if (selected != null) {
        selected = null
        handle.update()
      }
    }

    return () => {
      let { days } = handle.props
      let n = Math.max(days.length, 1)
      let maxSnow = Math.max(...days.map((d) => d.amount || 0), 10)
      let open = selected != null ? days[selected] : undefined
      let lineId = `${handle.id}-freezing`
      let points = days.map(({ freezingLevel: level }, i) => {
        let metres = level === 'valley bottom' ? VALLEY : level
        return {
          x: ((i + 0.5) / n) * 100,
          y: metres == null ? null : elevationY(metres),
          warm: metres != null && metres > MID_GON,
          label: freezingShort(level),
        }
      })
      // Start a new segment after each gap. Missing readings have no implied elevation.
      let path = points.map(({ x, y }, i) =>
        y == null ? '' : `${points[i - 1]?.y == null ? 'M' : 'L'}${x} ${y}`,
      ).join(' ')

      return (
        <section aria-labelledby="forecast-heading" mix={stripStyle} style={{ '--cols': n }}>
          <h2 id="forecast-heading" class="visually-hidden">
            Alpine forecast
          </h2>
          <div class="scroller">
            <div class="days">
              <div class="gutter" aria-hidden="true">
                <span>Period</span>
                <span>Snowfall</span>
                <span>Revisions</span>
              </div>
              {days.map((d, i) => {
                let trend = trendOf(d.history)
                let kind = weatherKind(d.description, d.amount)
                let cls = ['day', d.amount > 0 ? 'snow' : 'calm'].join(' ')
                let barPct = d.amount > 0 ? Math.max(12, Math.round((d.amount / maxSnow) * 100)) : 0
                return (
                  <button
                    key={`${d.actualDate ?? ''}:${d.day}:${i}`}
                    type="button"
                    class={cls}
                    aria-haspopup="dialog"
                    mix={on('click', () => show(i))}
                  >
                    <span class="name">{d.day}</span>
                    <span class="date">{d.actualDate ? formatShortDate(d.actualDate) : ''}</span>
                    <span class="icon">
                      <WeatherIcon kind={kind} size={20} />
                    </span>
                    <span class="amount">
                      {d.amount}
                      <small>cm</small>
                    </span>
                    <span class="bar" aria-hidden="true">
                      <i style={{ width: `${barPct}%` }}></i>
                    </span>
                    <span
                      class={`delta ${trend.direction}`}
                      title={trend.direction === 'flat' ? 'Unchanged since first forecast' : `Changed ${signed(trend.change)} cm since first forecast`}
                    >
                      {trend.direction === 'flat' ? (
                        d.history.length > 1 ? '±0' : ''
                      ) : (
                        <>
                          <Arrow dir={trend.direction} />
                          {Math.abs(trend.change)}
                        </>
                      )}
                    </span>
                    <span class="spark">
                      <Sparkline history={d.history} width={72} height={18} />
                    </span>
                    <span class="fl">
                      {freezingShort(d.freezingLevel)}
                      <small>freezing level</small>
                    </span>
                  </button>
                )
              })}
            </div>
            <div class="profile-heading">
              <b>Freezing level</b>
              <span><i class="marker"></i>Mid Gon or lower (≤{MID_GON} m)</span>
              <span class="warm"><i class="marker"></i>Above Mid Gon</span>
            </div>
            <div class="profile">
              <div class="labels">
                {ELEVATIONS.map((e) => (
                  <span key={e.label} style={{ top: `${e.label === 'Subpeak' ? INSET : elevationY(e.m)}px` }}>
                    <b>{e.m}<small class="visually-hidden"> metres </small></b>
                    {e.label}
                  </span>
                ))}
              </div>
              <div class="plot" aria-hidden="true">
                <svg viewBox={`0 0 100 ${PLOT_H}`} preserveAspectRatio="none">
                  <defs>
                    <linearGradient id={lineId} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2={PLOT_H}>
                      <stop offset={elevationY(MID_GON) / PLOT_H} stop-color="var(--thaw)" />
                      <stop offset={elevationY(MID_GON) / PLOT_H} stop-color="var(--route)" />
                    </linearGradient>
                  </defs>
                  {ELEVATIONS.map((e) => (
                    <line
                      key={e.label}
                      x1="0" x2="100" y1={elevationY(e.m)} y2={elevationY(e.m)}
                      stroke={e.m === MID_GON ? 'var(--ink-3)' : 'var(--rule)'}
                      stroke-dasharray={e.m === MID_GON ? '4 4' : '2 4'}
                      stroke-opacity={e.m === MID_GON ? 0.75 : 0.65}
                      vector-effect="non-scaling-stroke"
                    />
                  ))}
                  <path d={path} fill="none" stroke={`url(#${lineId})`} stroke-width="2.5"
                    stroke-linejoin="round" vector-effect="non-scaling-stroke" />
                </svg>
                {points.map(({ x, y, warm, label }, i) => (
                  <span
                    key={i}
                    class={`point${warm ? ' warm' : ''}${y == null ? ' missing' : y < 32 ? ' high' : ''}`}
                    style={{ left: `${x}%`, top: `${y ?? PLOT_H / 2}px` }}
                  >
                    {y == null ? '–' : (
                      <>
                        <i class="marker"></i>
                        <span class="value">{label}</span>
                      </>
                    )}
                  </span>
                ))}
              </div>
            </div>
          </div>
          <div class="foot-bar">
            <div class="elevations">
              <span class="key">Datum</span>
              {ELEVATIONS.filter((e) => e.label !== 'Village').map((e) => (
                <span key={e.label}>
                  <b>{e.m}</b>
                  <small>m</small> {e.label}
                </span>
              ))}
            </div>
          </div>
          <dialog
            mix={[
              dialogStyle,
              ref((node) => (dialog = node)),
              on('click', (event) => {
                if (event.target === event.currentTarget) hide()
              }),
              on('close', () => {
                if (selected != null) {
                  selected = null
                  handle.update()
                }
              }),
            ]}
            aria-labelledby={`${handle.id}-detail-title`}
          >
            {open ? (
              <div mix={detailStyle}>
                <header>
                  <h3 id={`${handle.id}-detail-title`}>{open.day}</h3>
                  <span class="date">{open.actualDate ? formatShortDate(open.actualDate) : ''}</span>
                  <button type="button" aria-label="Close details" mix={on('click', hide)}>
                    <Close size={14} />
                  </button>
                </header>
                {open.description ? <p class="desc">{open.description}</p> : null}
                <RevisionChart history={open.history} />
              </div>
            ) : null}
          </dialog>
        </section>
      )
    }
  },
)
