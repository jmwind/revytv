import { css } from 'remix/component'
import type { Handle } from 'remix/component'

import { SNOW_REPORT_URL, type ZoneStatus as Zone } from '../server/snow-report.ts'
import { ChevronRight } from './public/icons.tsx'

// Where each zone sits on the ridge, as percentages of the panel: desktop (x, y) and
// phone (mx, my), where the panel is taller and the labels need more room.
interface Place {
  x: number
  y: number
  mx: number
  my: number
  flip?: boolean
}

const PLACES: Record<string, Place> = {
  Subpeak: { x: 55, y: 16, mx: 54, my: 13 },
  'Greely Bowl': { x: 65, y: 24, mx: 64, my: 27 },
  'Lemming Line': { x: 49, y: 30, mx: 50, my: 27, flip: true },
  'Kill the Banker': { x: 50, y: 46, mx: 50, my: 43 },
  'Three Bears': { x: 37, y: 41, mx: 36, my: 45, flip: true },
  'Lower North Bowl': { x: 30, y: 53, mx: 48, my: 72, flip: true },
}

// Zones the resort lists that nobody plans a day around.
const HIDDEN = new Set(['Southside'])

export function visibleZones(zones: Zone[]): Zone[] {
  return zones.filter((z) => !HIDDEN.has(z.name))
}

const style = css({
  display: 'block',
  position: 'relative',
  textDecoration: 'none',
  color: 'inherit',
  overflow: 'hidden',
  height: '296px',
  '--ridge-far': 'light-dark(#e3dfd5, #181b21)',
  '--ridge': 'light-dark(#d4cfc3, #1f232b)',
  '--ridge-fore': 'light-dark(#ece8df, #14171d)',
  '--snow': 'light-dark(#faf8f3, #313744)',
  '--contour': 'light-dark(rgb(78 74 67 / 0.24), rgb(235 231 223 / 0.13))',
  '--contour-major': 'light-dark(rgb(78 74 67 / 0.42), rgb(235 231 223 / 0.24))',
  transition: 'border-color 150ms var(--ease-out)',
  '&:hover': { borderColor: 'var(--ink-3)' },
  '& svg.ridge': { position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' },
  '& .pin': {
    position: 'absolute',
    left: 'var(--x)',
    top: 'var(--y)',
    transform: 'translate(-50%, -50%)',
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    whiteSpace: 'nowrap',
  },
  '& .pin.flip': { flexDirection: 'row-reverse', transform: 'translate(-100%, -50%)', marginLeft: '7px' },
  '& .pin:not(.flip)': { transform: 'translate(0, -50%)', marginLeft: '-7px' },
  // Survey-grade markers: filled ring for open, crossed ring for closed, half disc for "soon".
  '& .pin i': {
    position: 'relative',
    width: '13px',
    height: '13px',
    borderRadius: '50%',
    border: '1.75px solid var(--tone)',
    background: 'var(--panel)',
    boxShadow: '0 0 0 3px var(--panel)',
    flexShrink: 0,
  },
  '& .pin.open i': { background: 'var(--tone)' },
  '& .pin.open i::after': {
    content: '""',
    position: 'absolute',
    inset: '3px',
    borderRadius: '50%',
    background: 'var(--panel)',
  },
  '& .pin.closed i::before, & .pin.closed i::after': {
    content: '""',
    position: 'absolute',
    left: '2px',
    right: '2px',
    top: '50%',
    height: '1.5px',
    background: 'var(--tone)',
    transform: 'rotate(45deg)',
  },
  '& .pin.closed i::after': { transform: 'rotate(-45deg)' },
  '& .pin.scheduled i, & .pin.hold i': {
    background: 'linear-gradient(90deg, var(--tone) 50%, var(--panel) 50%)',
  },
  '& .pin.open': { '--tone': 'var(--up)' },
  '& .pin.closed': { '--tone': 'var(--down)' },
  '& .pin.scheduled, & .pin.hold, & .pin.unknown': { '--tone': 'var(--warn)' },
  '& .pin .label': { display: 'flex', flexDirection: 'column', lineHeight: 1.15 },
  '& .pin b': {
    fontFamily: 'var(--font-mono)',
    fontWeight: 600,
    fontSize: '11px',
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
    textShadow: '0 0 8px var(--panel), 0 0 3px var(--panel)',
  },
  '& .pin small': {
    fontFamily: 'var(--font-mono)',
    fontSize: '10px',
    color: 'var(--tone)',
    fontWeight: 500,
    textShadow: '0 0 6px var(--panel)',
  },
  '& .pin.closed b': { color: 'var(--ink-2)' },
  '& .pin.flip .label': { alignItems: 'flex-end' },
  '& .elev': {
    position: 'absolute',
    left: '14px',
    top: '12px',
    fontFamily: 'var(--font-mono)',
    fontSize: '10px',
    letterSpacing: '0.07em',
    textTransform: 'uppercase',
    color: 'var(--ink-3)',
    lineHeight: 1.65,
  },
  '& .elev b': { color: 'var(--ink-2)', fontWeight: 600, marginRight: '6px' },
  '& .compass': {
    position: 'absolute',
    right: '14px',
    top: '12px',
    fontFamily: 'var(--font-mono)',
    fontSize: '10px',
    letterSpacing: '0.08em',
    color: 'var(--ink-3)',
    textAlign: 'right',
    lineHeight: 1.5,
  },
  '& .legend': {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    display: 'flex',
    alignItems: 'center',
    gap: '16px',
    padding: '9px 14px',
    fontFamily: 'var(--font-mono)',
    fontSize: '11px',
    color: 'var(--ink-2)',
    borderTop: '1px solid var(--rule-2)',
    background: 'var(--panel)',
  },
  '& .legend i': {
    display: 'inline-block',
    width: '9px',
    height: '9px',
    borderRadius: '50%',
    border: '1.75px solid var(--tone)',
    verticalAlign: '-1px',
    marginRight: '6px',
    boxSizing: 'border-box',
  },
  '& .legend .open i': { background: 'var(--up)', '--tone': 'var(--up)' },
  '& .legend .closed i': { '--tone': 'var(--down)' },
  '& .legend .more': {
    marginLeft: 'auto',
    display: 'inline-flex',
    alignItems: 'center',
    gap: '2px',
    color: 'var(--route)',
    fontWeight: 500,
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
  },
  '& .extra': { position: 'absolute', right: '14px', top: '44px', display: 'flex', gap: '12px' },
  '@media (max-width: 720px)': {
    height: '350px',
    '& .pin': { left: 'var(--mx)', top: 'var(--my)' },
    '& .elev, & .compass': { display: 'none' },
    '& .legend': { gap: '10px', padding: '8px 12px' },
  },
})

export function zoneSummary(zones: Zone[]): string {
  let shown = visibleZones(zones)
  let open = shown.filter((z) => z.state === 'open').length
  return `${open} of ${shown.length} open`
}

function Pin(handle: Handle<{ zone: Zone; place: Place }>) {
  return () => {
    let { zone, place } = handle.props
    return (
      <div
        class={`pin ${zone.state}${place.flip ? ' flip' : ''}`}
        style={{ '--x': `${place.x}%`, '--y': `${place.y}%`, '--mx': `${place.mx}%`, '--my': `${place.my}%` }}
      >
        <i aria-hidden="true"></i>
        <span class="label">
          <b>{zone.name}</b>
          <small>{zone.label}</small>
        </span>
      </div>
    )
  }
}

// The resort's alpine zones pinned on a cartographic relief plate. Links to the resort's page.
export function ZoneStatus(handle: Handle<{ zones: Zone[] }>) {
  return () => {
    let zones = visibleZones(handle.props.zones)
    let placed = zones.filter((z) => PLACES[z.name])
    let extra = zones.filter((z) => !PLACES[z.name])
    return (
      <a class="panel" href={SNOW_REPORT_URL} target="_blank" rel="noopener" aria-label="Zone status on the resort's snow report" mix={style}>
        <svg class="ridge" viewBox="0 0 1000 300" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="zs-snow" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stop-color="var(--snow)" stop-opacity="0.72" />
              <stop offset="0.48" stop-color="var(--snow)" stop-opacity="0" />
            </linearGradient>
          </defs>
          {/* Subtle survey elevation datum hairlines */}
          <line x1="0" x2="1000" y1="60" y2="60" stroke="var(--rule-2)" stroke-width="1" stroke-dasharray="2 6" vector-effect="non-scaling-stroke" />
          <line x1="0" x2="1000" y1="125" y2="125" stroke="var(--rule-2)" stroke-width="1" stroke-dasharray="2 6" vector-effect="non-scaling-stroke" />
          <line x1="0" x2="1000" y1="190" y2="190" stroke="var(--rule-2)" stroke-width="1" stroke-dasharray="2 6" vector-effect="non-scaling-stroke" />
          {/* Far range */}
          <path d="M0 154 L90 120 L170 134 L260 98 L340 122 L420 90 L470 106 L560 62 L640 94 L720 76 L800 106 L880 88 L1000 120 L1000 300 L0 300 Z" fill="var(--ridge-far)" />
          {/* Main ridge: Subpeak at the top, North Bowl shoulder left, Greely right */}
          <path d="M0 236 L120 192 L210 166 L300 150 L380 118 L460 84 L550 44 L600 64 L660 98 L740 128 L820 162 L900 186 L1000 208 L1000 300 L0 300 Z" fill="var(--ridge)" />
          <path d="M0 236 L120 192 L210 166 L300 150 L380 118 L460 84 L550 44 L600 64 L660 98 L740 128 L820 162 L900 186 L1000 208 L1000 300 L0 300 Z" fill="url(#zs-snow)" />
          {/* Ridge crest line */}
          <path d="M0 236 L120 192 L210 166 L300 150 L380 118 L460 84 L550 44 L600 64 L660 98 L740 128 L820 162 L900 186 L1000 208" fill="none" stroke="var(--contour-major)" stroke-width="1.25" vector-effect="non-scaling-stroke" />
          {/* Multi-band topographic isohypses (contours) */}
          <path d="M180 186 Q340 130 520 112 T860 154" fill="none" stroke="var(--contour)" stroke-width="1" vector-effect="non-scaling-stroke" />
          <path d="M100 212 Q280 154 470 136 T840 172 T1000 222" fill="none" stroke="var(--contour)" stroke-width="1" vector-effect="non-scaling-stroke" />
          <path d="M40 236 Q230 176 430 158 T790 186 T1000 240" fill="none" stroke="var(--contour-major)" stroke-width="1" vector-effect="non-scaling-stroke" />
          <path d="M0 260 Q260 204 520 184 T1000 254" fill="none" stroke="var(--contour)" stroke-width="1" vector-effect="non-scaling-stroke" />
          <path d="M120 282 Q380 234 640 218 T1000 270" fill="none" stroke="var(--contour)" stroke-width="1" vector-effect="non-scaling-stroke" />
          {/* Ski-area boundary */}
          <path d="M30 300 L130 236 L250 200 L330 190 L420 150 L500 110 L550 52 L620 110 L700 150 L790 196 L880 230 L960 300" fill="none" stroke="var(--route)" stroke-width="1.2" stroke-dasharray="4 5" opacity="0.65" vector-effect="non-scaling-stroke" />
          {/* Foreground slope */}
          <path d="M0 300 L0 272 L160 252 L320 262 L480 244 L640 258 L800 246 L1000 266 L1000 300 Z" fill="var(--ridge-fore)" />
        </svg>
        <div class="elev">
          <div>
            <b>2340M</b>Subpeak
          </div>
          <div>
            <b>1960M</b>Ripper
          </div>
          <div>
            <b>1694M</b>Top Gon
          </div>
        </div>
        <div class="compass" aria-hidden="true">
          <div>MT. MACKENZIE</div>
          <div>W ← ASPECT → E</div>
        </div>
        {placed.map((zone) => (
          <Pin key={zone.name} zone={zone} place={PLACES[zone.name]!} />
        ))}
        {extra.length ? (
          <div class="extra">
            {extra.map((zone) => (
              <div key={zone.name} class={`pin ${zone.state}`} style={{ position: 'static', transform: 'none', margin: 0 }}>
                <i aria-hidden="true"></i>
                <span class="label">
                  <b>{zone.name}</b>
                  <small>{zone.label}</small>
                </span>
              </div>
            ))}
          </div>
        ) : null}
        <div class="legend">
          <span class="open">
            <i></i>Open
          </span>
          <span class="closed">
            <i></i>Closed
          </span>
          <span>{zoneSummary(handle.props.zones)}</span>
          <span class="more">
            Resort report <ChevronRight />
          </span>
        </div>
      </a>
    )
  }
}
