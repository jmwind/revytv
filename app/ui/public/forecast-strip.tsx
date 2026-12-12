import { clientEntry, css, on, ref } from 'remix/component'
import type { Handle } from 'remix/component'

import { Arrow, Close, WeatherIcon, weatherKind } from './icons.tsx'
import {
  formatDateTime,
  formatShortDate,
  freezingLabel,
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
  '& .cumulative': {
    display: 'grid',
    gridTemplateColumns: 'var(--gutter) repeat(var(--cols), minmax(0, 1fr))',
    fontFamily: 'var(--font-mono)',
    fontSize: '11px',
    textAlign: 'center',
    color: 'var(--route)',
    background: 'var(--route-soft)',
    borderBottom: '1px solid var(--rule)',
  },
  '& .cumulative span': { padding: '6px 0' },
  '& .cumulative span:first-child': {
    fontSize: '10px', textTransform: 'uppercase', letterSpacing: '0.05em',
    textAlign: 'right', paddingRight: '10px', borderRight: '1px solid var(--rule)',
  },
  '& .cumulative span:last-child': { fontWeight: 600 },
  '& .day .running': { display: 'none' },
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
  '& .warm .marker': { background: 'var(--signal)', borderRadius: 0, transform: 'rotate(45deg)' },
  '& .point.warm': { color: 'var(--signal)' },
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
    '& .cumulative': { display: 'none' },
    '& .day .running': {
      display: 'block', fontFamily: 'var(--font-mono)', fontSize: '10px',
      letterSpacing: 0, fontWeight: 400, color: 'var(--route)', marginTop: '4px',
    },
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
  width: 'min(94vw, 860px)',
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

const detailStyle = css({
  padding: '18px 22px 22px',
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.4fr)',
  gap: '18px 32px',
  '& header': {
    gridColumn: '1 / -1',
    display: 'flex',
    alignItems: 'baseline',
    gap: '12px',
    paddingBottom: '12px',
    borderBottom: '1px solid var(--rule)',
  },
  '& header h3': { fontFamily: 'var(--font-serif)', fontSize: '24px', fontWeight: 400 },
  '& header .date': { fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--ink-2)' },
  '& header button': {
    marginLeft: 'auto',
    appearance: 'none',
    background: 'none',
    border: '1px solid var(--rule)',
    borderRadius: 'var(--radius-s)',
    width: '28px',
    height: '28px',
    display: 'grid',
    placeItems: 'center',
    cursor: 'pointer',
    color: 'var(--ink-2)',
  },
  '& header button:hover': { color: 'var(--ink)', borderColor: 'var(--ink-3)' },
  '& dl': {
    margin: 0,
    display: 'grid',
    gridTemplateColumns: 'auto 1fr',
    gap: '8px 16px',
    alignContent: 'start',
  },
  '& dt': {
    fontFamily: 'var(--font-mono)',
    fontSize: '11px',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
    color: 'var(--ink-3)',
    paddingTop: '2px',
  },
  '& dd': { margin: 0, fontWeight: 600 },
  '& dd.desc': { fontFamily: 'var(--font-serif)', fontSize: '15px', fontWeight: 400, color: 'var(--ink)', lineHeight: 1.5, textWrap: 'pretty' },
  '& table': { width: '100%', fontFamily: 'var(--font-mono)', fontSize: '12px' },
  '& th': {
    textAlign: 'left',
    fontWeight: 500,
    fontSize: '10.5px',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
    color: 'var(--ink-3)',
    padding: '4px 8px 6px 0',
    borderBottom: '1px solid var(--rule-strong)',
  },
  '& td': { padding: '6px 8px 6px 0', borderBottom: '1px solid var(--rule-2)' },
  '& td.n, & th.n': { textAlign: 'right', paddingRight: 0 },
  '& .big-spark': { margin: '4px 0 12px', color: 'var(--ink)' },
  '& .empty': { color: 'var(--ink-2)' },
  '@media (max-width: 720px)': { gridTemplateColumns: '1fr' },
})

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
      let running = 0
      let cumulative = days.map((day) => (running += day.amount))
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
                      <span class="running">{cumulative[i]} total</span>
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
            <div class="cumulative" aria-label="Cumulative forecast snowfall">
              <span>Total (cm)</span>
              {cumulative.map((amount, i) => <span key={i}>{amount}</span>)}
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
                      <stop offset={elevationY(MID_GON) / PLOT_H} stop-color="var(--signal)" />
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
                  <span class="date">{open.actualDate ?? ''}</span>
                  <button type="button" aria-label="Close details" mix={on('click', hide)}>
                    <Close size={14} />
                  </button>
                </header>
                <dl>
                  <dt>Forecast</dt>
                  <dd>{open.amount} cm</dd>
                  <dt>Revisions</dt>
                  <dd>
                    {open.history.length > 1
                      ? `${signed(trendOf(open.history).change)} cm over ${open.history.length} updates`
                      : 'No revisions yet'}
                  </dd>
                  <dt>Freezing</dt>
                  <dd>{freezingLabel(open.freezingLevel)?.replace('Freezing ', '') ?? '–'}</dd>
                  {open.description ? (
                    <>
                      <dt>Outlook</dt>
                      <dd class="desc">{open.description}</dd>
                    </>
                  ) : null}
                </dl>
                <div>
                  {open.history.length > 1 ? (
                    <div class="big-spark">
                      <Sparkline history={open.history} width={420} height={56} />
                    </div>
                  ) : null}
                  {open.history.length > 0 ? (
                    <table>
                      <thead>
                        <tr>
                          <th>Recorded</th>
                          <th class="n">Snow</th>
                          <th class="n">Change</th>
                          <th class="n">Freezing</th>
                        </tr>
                      </thead>
                      <tbody>
                        {open.history.map((h, i) => {
                          let prev = i > 0 ? open!.history[i - 1]!.amount : h.amount
                          let change = h.amount - prev
                          return (
                            <tr key={h.firstSeen}>
                              <td>{formatDateTime(h.firstSeen)}</td>
                              <td class="n">{h.amount} cm</td>
                              <td class={`n ${change > 0 ? 'delta-up' : change < 0 ? 'delta-down' : 'delta-flat'}`}>
                                {i === 0 ? '–' : signed(change)}
                              </td>
                              <td class="n">{freezingShort(h.freezingLevel)}</td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  ) : (
                    <p class="empty">No recorded revisions for this day yet.</p>
                  )}
                </div>
              </div>
            ) : null}
          </dialog>
        </section>
      )
    }
  },
)
