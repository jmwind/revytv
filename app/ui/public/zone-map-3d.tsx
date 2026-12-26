import type * as THREE from './terrain-three.ts'
import { clientEntry, css, on, ref } from 'remix/component'
import type { Handle, RemixNode } from 'remix/component'

import { fitSnapshot, MountainLoader, snapshotStyle, whenIdle } from './mountain-loader.tsx'
import { breather, latLonToXZ, loadMountain, useLiteTerrain, type Network } from './terrain-data.ts'
import type { Drop } from './ski-free.ts'
import type { TourHighlight } from './run-tour.ts'
import { ChevronRight } from './icons.tsx'

export interface ZoneItem {
  name: string
  state: 'open' | 'closed' | 'scheduled' | 'hold' | 'unknown'
  label: string
}

const LAYERS = [
  ['none', 'None'],
  ['status', 'Run status'],
  ['groomed', 'Groomed'],
] as const
type TrailLayer = (typeof LAYERS)[number][0]
export type Layers = { runs: TrailLayer; names: boolean; zones: boolean; slope: boolean }

function usesRunReport(layer: TrailLayer) {
  return layer === 'status' || layer === 'groomed'
}

// Map symbols retain their meaning across site palettes and colour schemes.
const statusColors = {
  Open: '#008651',
  Closed: '#df3738',
  Groomed: '#2479ed',
  Marginal: '#ce7500',
  'Not reported': '#77818f',
} as const
const zoneColors = {
  open: statusColors.Open,
  closed: statusColors.Closed,
  scheduled: statusColors.Marginal,
  hold: statusColors.Marginal,
  unknown: statusColors['Not reported'],
} satisfies Record<ZoneItem['state'], string>

export type RunStatus = keyof typeof statusColors

export interface GroomingLayerData {
  runs: { status: RunStatus; groomed: boolean }[]
  source: string
  groomedCount: number
  totalCount: number
}

export interface ZoneMap3DProps {
  zones: ZoneItem[]
  grooming: GroomingLayerData | null
  summary: string
  reportUrl: string
}

const CLEAN_LANDMARKS: Array<{ name: string; lat: number; lon: number; ele: number }> = [
  { name: 'Mt. Mackenzie', lat: 50.96385, lon: -118.08939, ele: 2456 },
  { name: 'Village', lat: 50.95832, lon: -118.16318, ele: 512 },
]

const style = css({
  position: 'relative',
  overflow: 'hidden',
  height: 'clamp(490px, 48vw, 640px)',
  display: 'flex',
  flexDirection: 'column',
  userSelect: 'none',
  '& .stage': {
    position: 'relative',
    flex: '1 1 auto',
    minHeight: 0,
    background: 'var(--panel-2)',
  },
  '& .preview': {
    position: 'absolute', inset: 0, display: 'grid', placeItems: 'center',
    transition: 'opacity .45s ease-out',
    ...snapshotStyle,
  },
  // The still matches the first 3D frame, so it can dissolve into it.
  '& .preview.done': { opacity: 0, pointerEvents: 'none' },
  '& .preview.done > *': { display: 'none' },
  '& .preview button': {
    fontFamily: 'var(--font-mono)', fontSize: '11px', padding: '6px 10px',
    background: 'var(--panel)', color: 'var(--ink)',
  },
  '& canvas': {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    display: 'block',
    cursor: 'grab',
    touchAction: 'none',
  },
  '& canvas.names': { pointerEvents: 'none', zIndex: 1 },
  '& canvas:active': { cursor: 'grabbing' },
  '& canvas.pan': { cursor: 'move' },
  '& svg.leaders': {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    pointerEvents: 'none',
    zIndex: 2,
  },
  '& .pins': {
    position: 'absolute',
    inset: 0,
    pointerEvents: 'none',
    zIndex: 3,
    overflow: 'hidden',
  },
  '& .pin': {
    position: 'absolute',
    left: 0,
    top: 0,
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
    whiteSpace: 'nowrap',
    padding: '3px 7px 3px 6px',
    background: 'light-dark(rgb(250 248 243 / 0.86), rgb(15 20 28 / 0.82))',
    border: '1px solid light-dark(rgb(23 22 20 / 0.16), rgb(235 231 223 / 0.16))',
    borderRadius: 'var(--radius-s)',
    willChange: 'transform',
  },
  '& .pin.sky': {
    padding: '4px 9px 4px 7px',
    background: 'var(--panel)',
    border: '1px solid var(--rule-strong)',
    borderRadius: 'var(--radius-s)',
    boxShadow: '0 4px 16px rgb(0 0 0 / 0.28)',
  },
  '& .pin i': {
    position: 'relative',
    width: '11px',
    height: '11px',
    borderRadius: '50%',
    border: '1.75px solid var(--tone)',
    background: 'var(--panel)',
    boxShadow: '0 0 0 2px var(--panel)',
    flexShrink: 0,
  },
  '& .pin.open i': { background: 'var(--tone)' },
  '& .pin.open i::after': {
    content: '""',
    position: 'absolute',
    inset: '2.5px',
    borderRadius: '50%',
    background: 'var(--panel)',
  },
  '& .pin.closed i::before, & .pin.closed i::after': {
    content: '""',
    position: 'absolute',
    left: '1.5px',
    right: '1.5px',
    top: '50%',
    height: '1.5px',
    background: 'var(--tone)',
    transform: 'rotate(45deg)',
  },
  '& .pin.closed i::after': { transform: 'rotate(-45deg)' },
  '& .pin.scheduled i, & .pin.hold i': {
    background: 'linear-gradient(90deg, var(--tone) 50%, var(--panel) 50%)',
  },
  '& .pin .lbl': { display: 'flex', flexDirection: 'column', lineHeight: 1.15 },
  '& .pin b': {
    fontFamily: 'var(--font-mono)',
    fontWeight: 600,
    fontSize: '10.5px',
    letterSpacing: '0.05em',
    textTransform: 'uppercase',
    color: 'var(--ink)',
    textShadow: '0 0 8px var(--panel), 0 0 3px var(--panel)',
  },
  '& .pin.closed b': { color: 'var(--ink)' },
  '& .pin small': {
    fontFamily: 'var(--font-mono)',
    fontSize: '9.5px',
    color: 'var(--ink)',
    fontWeight: 500,
    textShadow: '0 0 6px var(--panel)',
  },
  '& .pin.sky b, & .pin.sky small': { textShadow: 'none' },
  '& .pin.sky .behind': {
    fontFamily: 'var(--font-mono)',
    fontSize: '8.5px',
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
    color: 'var(--ink-3)',
    marginLeft: '6px',
  },
  '@media (max-width: 540px)': {
    '& .pin.sky': { padding: '2px 5px', borderStyle: 'dashed' },
    '& .pin.sky .behind': { display: 'none' },
    '&:has(.pin, .tour-time) .compass': { display: 'none' },
  },
  '& .landmark': {
    position: 'absolute',
    left: 0,
    top: 0,
    fontFamily: 'var(--font-mono)',
    fontSize: '10.5px',
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
    color: 'white',
    fontWeight: 600,
    whiteSpace: 'nowrap',
    textShadow: '0 1px 3px #121a21, 0 0 5px #121a21, 0 0 1px #121a21',
    pointerEvents: 'none',
  },
  '& .landmark::after': {
    content: '""', display: 'block', height: '15px', width: '1px', margin: '3px auto -6px',
    background: 'white', boxShadow: '0 0 2px #121a21',
  },
  '& .compass': {
    position: 'absolute', left: '14px', top: '12px', pointerEvents: 'none',
    color: 'var(--ink)', background: 'color-mix(in srgb, var(--panel) 85%, transparent)',
    border: '1px solid var(--rule)', borderRadius: '50%',
    fontFamily: 'var(--font-mono)', fontWeight: 600,
  },
  '& .hud-controls': {
    position: 'absolute',
    touchAction: 'manipulation',
    right: '12px',
    top: '10px',
    zIndex: 6,
    display: 'inline-flex',
    alignItems: 'center',
    gap: '2px',
    background: 'color-mix(in srgb, var(--panel) 85%, transparent)',
    backdropFilter: 'blur(10px)',
    border: '1px solid var(--rule)',
    borderRadius: 'var(--radius-s)',
    padding: '2px',
  },
  '& .hud-controls > div': {
    display: 'flex', gap: '2px', alignItems: 'center',
  },
  '& .hud-controls > div + div': {
    borderLeft: '1px solid var(--rule-2)', paddingLeft: '3px', marginLeft: '1px',
  },
  '& .hud-controls label': {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '5px',
    borderRadius: 'var(--radius-s)',
    padding: '6px 7px', minHeight: '29px',
    fontFamily: 'var(--font-mono)',
    fontSize: '10px',
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
    whiteSpace: 'nowrap',
    color: 'var(--ink-2)',
    cursor: 'pointer',
  },
  '& .hud-controls input': {
    position: 'absolute', opacity: 0, width: '1px', height: '1px', margin: 0,
  },
  '& .hud-controls label:has(:focus-visible)': { outline: '2px solid var(--ink)', outlineOffset: '-2px' },
  '& .hud-controls label:hover': { color: 'var(--ink)', background: 'var(--panel-2)' },
  '& .hud-controls label:has(:checked)': {
    background: 'var(--route)',
    color: 'var(--route-ink)',
    fontWeight: 600,
  },
  '& .hud-controls label:has(:disabled)': { color: 'var(--ink-3)', cursor: 'default' },
  '& .hud-zoom': {
    position: 'absolute',
    right: '12px',
    bottom: '10px',
    zIndex: 6,
    display: 'inline-flex',
    flexDirection: 'column',
    gap: '2px',
    background: 'var(--panel)',
    border: '1px solid var(--rule)',
    borderRadius: 'var(--radius-s)',
    padding: '2px',
  },
  '& .hud-zoom button': {
    appearance: 'none',
    background: 'transparent',
    border: 0,
    borderRadius: 'var(--radius-s)',
    width: '26px',
    height: '24px',
    display: 'grid',
    placeItems: 'center',
    fontFamily: 'var(--font-mono)',
    fontSize: '14px',
    fontWeight: 600,
    lineHeight: 1,
    color: 'var(--ink-2)',
    cursor: 'pointer',
    transition: 'background-color 140ms var(--ease-out), color 140ms var(--ease-out)',
  },
  '& .hud-zoom button:hover': { color: 'var(--ink)', background: 'var(--panel-2)' },
  '& .hud-zoom .pan-btn[aria-pressed="true"]': { color: 'var(--route)', background: 'var(--panel-2)' },
  '& .hud-zoom .fs-btn': {
    borderBottom: '1px solid var(--rule-2)',
    marginBottom: '2px',
    paddingBottom: '2px',
    height: '26px',
  },
  '&.fullscreen': {
    position: 'fixed',
    inset: 0,
    zIndex: 900,
    height: '100dvh',
    overflow: 'clip',
    overscrollBehavior: 'none',
    '& .stage': { touchAction: 'none' },
    width: '100vw',
    borderRadius: 0,
    border: 0,
    // Keep the hit areas below the browser's top-edge fullscreen controls.
    '& .hud-controls': {
      top: 'max(36px, calc(env(safe-area-inset-top) + 12px))',
      right: 'max(16px, calc(env(safe-area-inset-right) + 8px))',
    },
    '& .hud-controls > div': { gap: 0 },
    '& .hud-controls label': {
      minHeight: '44px', justifyContent: 'center', padding: '8px 12px', fontSize: '11px',
    },
    '& .hud-controls label:active': { background: 'var(--route-soft)', color: 'var(--route)' },
  },
  '& .legend .groom-key': { display: 'inline-flex', alignItems: 'center', gap: '6px' },
  '& .legend .groom-key em': {
    display: 'inline-block',
    width: '14px',
    height: '4px',
    borderRadius: '2px',
    background: statusColors.Groomed,
  },
  '& .run-picker': {
    position: 'absolute',
    bottom: '10px',
    left: '114px',
    zIndex: 5,
    maxWidth: 'calc(100% - 175px)',
    height: '34px',
    padding: '6px 8px',
    fontFamily: 'var(--font-mono)',
    fontSize: '11px',
    color: 'var(--ink)',
    background: 'var(--panel)',
    border: '1px solid var(--rule)',
    borderRadius: 'var(--radius-s)',
    cursor: 'pointer',
  },
  '& .status-key': { display: 'inline-flex', alignItems: 'center', gap: '6px' },
  '& .status-key em': { width: '21px', borderTop: '3px solid' },
  '& .status-key em[data-status="Closed"]': { borderTopStyle: 'dashed' },
  '& .status-key em[data-status="Not reported"]': { borderTopStyle: 'dotted' },
  '& .fly': {
    position: 'absolute', left: '12px', bottom: '10px', zIndex: 5,
    display: 'inline-flex', gap: '6px', alignItems: 'center', padding: '8px 11px',
    fontFamily: 'var(--font-mono)', fontSize: '11px', fontWeight: 600,
    color: 'var(--ink)', background: 'var(--panel)', border: '1px solid var(--rule)',
    borderRadius: 'var(--radius-s)', cursor: 'pointer',
  },
  '& .fly svg, & .fly:hover': { color: 'var(--route)' },
  '& .activities': {
    position: 'absolute', bottom: '10px', left: '10px', zIndex: 7,
  },
  '& .activities summary': {
    position: 'static', listStyle: 'none', minHeight: '34px', padding: '8px 10px',
  },
  '& .activities summary::-webkit-details-marker': { display: 'none' },
  '& .activities[open] svg': { transform: 'rotate(180deg)' },
  '& .activities div': {
    position: 'absolute', bottom: 'calc(100% + 5px)', width: '152px',
    background: 'var(--panel)', border: '1px solid var(--rule)', padding: '4px',
    borderRadius: 'var(--radius-m)',
  },
  '& .activities button': {
    display: 'block', width: '100%', textAlign: 'left', padding: '11px',
    font: '600 14px var(--font)', color: 'var(--ink)', border: 0, background: 'transparent', cursor: 'pointer',
  },
  '& .activities button:hover': { background: 'var(--route-soft)', color: 'var(--route)' },
  '&.picking .stage > :not(canvas, .drop-info, .hud-zoom, .compass, .pins, .leaders), &.picking .legend, &.picking .fs-btn': { display: 'none' },
  '&.picking canvas': { cursor: 'crosshair' },
  '& .drop-info': {
    position: 'absolute', zIndex: 6, top: 'max(16px,env(safe-area-inset-top))',
    left: '50%', transform: 'translateX(-50%)', display: 'flex', alignItems: 'center', gap: '12px',
    width: 'max-content', maxWidth: 'calc(100% - 24px)', background: 'var(--panel)', color: 'var(--ink)',
    borderRadius: '10px', padding: '10px 12px', boxShadow: '0 3px 16px rgb(0 22 46 / .23)',
    fontSize: '15px', lineHeight: 1.3,
  },
  '& .drop-info label': {
    display: 'inline-flex', alignItems: 'center', gap: '6px', marginTop: '8px', cursor: 'pointer',
    color: 'var(--route)', fontSize: '14px', fontWeight: 600,
  },
  '& .drop-info input': { accentColor: 'var(--route)', width: '17px', height: '17px' },
  '& .drop-info small': { display: 'block', color: 'var(--ink-2)', fontSize: '12px', marginTop: '3px' },
  '& .drop-info button': {
    cursor: 'pointer', background: 'var(--panel-2)', color: 'var(--ink)',
    padding: '9px', border: '1px solid var(--rule)', borderRadius: '6px',
  },
  '@media (min-width: 760px)': {
    '& .drop-info': { top: 'auto', bottom: 'max(16px,env(safe-area-inset-bottom))' },
  },
  '&.playing .stage > :not(canvas, .ski-game), &.playing .legend': { display: 'none' },
  '&.playing canvas': { pointerEvents: 'none' },
  '& .pause-tour': { left: '144px' },
  '& .tour-label': {
    position: 'absolute', transform: 'translate(-50%, -50%)',
    background: 'rgb(14 22 30 / 0.92)', color: 'white',
    padding: '7px 10px', borderLeft: '3px solid #ffce54', borderRadius: '2px',
    whiteSpace: 'nowrap', lineHeight: 1.2,
  },
  '& .tour-label b': { display: 'block', fontWeight: 600, fontSize: '16px' },
  '& .tour-label small': {
    display: 'block', color: '#ffdd88', fontFamily: 'var(--font-mono)', fontSize: '10px',
    textTransform: 'uppercase', marginBottom: '3px', letterSpacing: '.04em',
  },
  '& .tour-label span': { fontSize: '12px', fontWeight: 600 },
  '& .tour-time': {
    position: 'absolute', bottom: 0, left: 0, height: '3px', background: '#ffce54', pointerEvents: 'none',
    width: '100%', transformOrigin: 'left', transform: 'scaleX(0)',
  },
  '& .drag-hint': {
    position: 'absolute',
    left: '119px',
    bottom: '10px',
    zIndex: 4,
    pointerEvents: 'none',
    fontFamily: 'var(--font-mono)',
    fontSize: '9.5px',
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
    color: 'white', background: 'rgb(12 19 26 / 0.66)',
    padding: '5px 8px', borderRadius: 'var(--radius-s)',
  },
  '& .legend': {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: '8px 16px',
    padding: '9px 14px',
    fontFamily: 'var(--font-mono)',
    fontSize: '11px',
    color: 'var(--ink-2)',
    borderTop: '1px solid var(--rule)',
    background: 'var(--panel)',
    zIndex: 5,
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
  '& .legend .open i': { background: statusColors.Open, '--tone': statusColors.Open },
  '& .legend .closed i': { '--tone': statusColors.Closed },
  '& .lift-motion': {
    display: 'inline-flex', alignItems: 'center', gap: '6px',
    padding: '2px 0', border: 0, font: 'inherit', color: 'var(--ink-2)',
    cursor: 'pointer', background: 'transparent',
  },
  '& .lift-motion svg, & .lift-motion:hover': { color: 'var(--route)' },
  '& .legend .sky-key': { display: 'inline-flex', alignItems: 'center', gap: '6px' },
  '& .legend .sky-key em': {
    display: 'inline-block',
    width: '14px',
    height: '0',
    borderTop: '1.5px dashed var(--ink-2)',
  },
  '& .legend .more': {
    marginLeft: 'auto',
    display: 'inline-flex',
    alignItems: 'center',
    gap: '2px',
    color: 'var(--route)',
    fontWeight: 500,
    textDecoration: 'none',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
  },
  '& .legend .more:hover': { textDecoration: 'underline' },
  '@media (max-width: 900px)': {
    '& .compass': { top: '52px', left: '10px', width: '36px', height: '36px' },
    '& .drag-hint': { display: 'none' },
    '& .run-picker': { maxWidth: 'calc(100% - 170px)' },
  },
  '@media (max-width: 720px)': {
    height: 'auto',
    '&:not(.fullscreen) .stage': { flex: '0 0 410px' },
    '& .compass': { top: '80px' },
    '& .stage:has(.pin) .compass': { display: 'none' },
    '&.fullscreen .hud-controls': {
      left: 'max(8px, calc(env(safe-area-inset-left) + 8px))',
      right: 'max(8px, calc(env(safe-area-inset-right) + 8px))',
      top: 'calc(env(safe-area-inset-top) + 12px)',
    },
    '&.fullscreen .hud-controls label': { flex: '1 1 auto', padding: '6px 4px', fontSize: '10px' },
    '&.fullscreen .compass': { top: 'calc(env(safe-area-inset-top) + 116px)' },
    '& .tour-label': { padding: '5px 7px' },
    '& .tour-label b': { fontSize: '14px' },
    '& .tour-label small': { fontSize: '9px' },
    '& .drag-hint': { display: 'none' },
    '& .hud-controls': {
      left: '6px', right: '6px', top: '6px', justifyContent: 'center', flexWrap: 'wrap', gap: 0,
    },
    '& .hud-controls > div': { flexGrow: 1, gap: 0 },
    '&:not(.fullscreen) .hud-controls .wide': { display: 'none' },
    '& .hud-controls label': {
      flexGrow: 1, justifyContent: 'center', padding: '6px 3px', minHeight: '34px',
      fontSize: 'clamp(9px, 2.55vw, 11px)', letterSpacing: 0,
    },
    '& .pin': {
      padding: '2px 5px 2px 5px',
      gap: '5px',
    },
    '& .pin b': { fontSize: '9.5px' },
    '& .pin small': { fontSize: '8.5px' },
    '& .legend': { gap: '6px 10px', padding: '8px 10px', fontSize: '10px' },
  },
  '@media (max-width: 365px)': {
    '& .compass': { display: 'none' },
  },
  '@media (max-height: 500px)': {
    // Leave room for both toolbars even with every legend entry enabled.
    '&.fullscreen .legend': { maxHeight: '22dvh', overflowY: 'auto' },
    '&.fullscreen .hud-controls': { top: 'calc(env(safe-area-inset-top) + 8px)' },
    '&.fullscreen .hud-zoom': {
      right: 'calc(env(safe-area-inset-right) + 8px)',
      bottom: '6px',
    },
  },
  '@media (max-height: 360px) and (max-width: 519px)': {
    '&.fullscreen .hud-controls': { right: 'calc(env(safe-area-inset-right) + 46px)' },
  },
})

interface ProjectedPin {
  zone: ZoneItem
  x: number
  y: number
  anchorX: number
  anchorY: number
  occluded: boolean
  visible: boolean
}

interface ProjectedLandmark {
  name: string
  ele: number
  x: number
  y: number
  visible: boolean
}

function tourOverlay(
  mark: NonNullable<TourHighlight>, { w, h, toolbarBottom }: { w: number; h: number; toolbarBottom: number },
  zones: ZoneItem[],
) {
  let { stop, opacity, path, anchor, head } = mark
  let zone = zones.find(z => z.name === stop.name)
  // Keep the label on the same side throughout each pass, clear of the trail.
  let left = stop.index === 0 || stop.index >= 6
  let labelX = Math.max(84, Math.min(w - 84, anchor.x + (left ? -1 : 1) * Math.min(145, w * 0.29)))
  let labelY = Math.max(toolbarBottom + (zone ? 40 : 30), anchor.y - 49)
  return (
    <div class="pins" style={{ opacity }}>
      <svg class="leaders" viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
        <g stroke-linecap="round" stroke-linejoin="round">
          <path d={path} stroke="#111d2e" stroke-width={stop.polygon ? 5 : 7} fill="none" stroke-opacity="0.88" />
          <path d={path} stroke="#ffce54" stroke-width={stop.polygon ? 2.5 : 4}
            fill={stop.polygon ? '#ffce54' : 'none'} fill-opacity="0.38" />
          <line x1={labelX} y1={labelY} x2={anchor.x} y2={anchor.y} stroke="#111d2e" stroke-width="3" />
          <line x1={labelX} y1={labelY} x2={anchor.x} y2={anchor.y} stroke="#ffce54" stroke-width="1.5" />
          <circle cx={anchor.x} cy={anchor.y} r="4" fill="#ffce54" stroke="#111d2e" stroke-width="2" />
          {!stop.polygon ? <circle cx={head.x} cy={head.y} r="4" fill="white" stroke="#111d2e" stroke-width="2" /> : null}
        </g>
      </svg>
      <div class="tour-label" style={{ left: labelX + 'px', top: labelY + 'px', zIndex: 3 }}>
        <small>{stop.index + 1}/{mark.total} · {stop.area}</small>
        <b>{stop.name}</b>
        {zone ? <span>Zone · {zone.label}</span> : null}
      </div>
    </div>
  )
}

// Keep the inline slot while the panel is fixed. Lock the root scrollport too:
// hiding body overflow alone can still let a phone scroll the report underneath.
export function lockMapPage(view: Window, panel: HTMLElement) {
  let { scrollX, scrollY } = view
  let root = view.document.documentElement.style
  let body = view.document.body.style
  let height = panel.getBoundingClientRect().height
  let { overflow, overscrollBehavior } = root
  let bodyOverflow = body.overflow
  root.overflow = body.overflow = 'hidden'
  root.overscrollBehavior = 'none'
  return {
    height,
    restore() {
      root.overflow = overflow
      root.overscrollBehavior = overscrollBehavior
      body.overflow = bodyOverflow
      if (view.scrollX !== scrollX || view.scrollY !== scrollY) {
        view.scrollTo({ left: scrollX, top: scrollY, behavior: 'instant' })
      }
    },
  }
}

// Safari follows #terrain again on reload, even after scrolling back to the top.
// Keep the link until the reader has actually returned to the start of the report.
export function onReportScroll(this: Window) {
  if (this.scrollY > 0) return
  this.removeEventListener('scroll', onReportScroll)
  if (this.location.hash !== '#terrain') return
  let url = new URL(this.location.href)
  url.hash = ''
  this.history.replaceState(this.history.state, '', url)
}

export const ZoneMap3D = clientEntry(import.meta.url, function ZoneMap3D(handle: Handle<ZoneMap3DProps>) {
  let sectionEl: HTMLElement | undefined
  let stageEl: HTMLDivElement | undefined
  let activities: HTMLDetailsElement | undefined
  function closeActivities() {
    if (!activities) return
    activities.open = false
    activities.querySelector('summary')?.focus({ preventScroll: true })
  }
  let controlsEl: HTMLDivElement | undefined
  let canvasEl: HTMLCanvasElement | undefined
  let namesEl: HTMLCanvasElement | undefined
  let previewEl: HTMLDivElement | undefined
  let compassEl: SVGSVGElement | undefined
  let resetView: (() => void) | null = null
  let flying = false
  let paused = false
  let motion = false
  let toggleMotion: (() => void) | null = null
  let tourBar: HTMLDivElement | undefined
  let highlight: TourHighlight = null
  let pauseTour: (() => void) | null = null
  let fly: (() => void) | null = null
  let game: (() => RemixNode) | undefined
  let launch: ((drop?: Drop) => void) | undefined
  let adventure: (() => void) | undefined
  let heistStatus = 'Pow Heist'
  let deepSnow = false
  let picking = false
  let missed = false
  let pickMode: ((active: boolean) => void) | undefined
  let preparing = false
  let gameError = false
  let loading = true
  let unavailable = false
  let dissolved = false
  let retry: (() => void) | null = null
  let slopeState: 'idle' | 'loading' | 'error' = 'idle'
  const defaults: Layers = {
    runs: handle.props.grooming ? 'status' : 'none',
    names: true,
    zones: false,
    slope: false,
  }
  let layers = defaults
  let pickerEl: HTMLSelectElement | undefined
  let mountPicker: ((node: HTMLSelectElement) => void) | undefined
  let selected = ''
  let isFullscreen = false
  let pageLock: ReturnType<typeof lockMapPage> | undefined
  let panMode = false
  let pins: ProjectedPin[] = []
  let landmarks: ProjectedLandmark[] = []
  let stageSize = { w: 960, h: 400, toolbarBottom: 0 }
  let setLayerFn: ((change: Partial<Layers>) => void) | null = null
  let selectRunFn: ((label: string) => void) | null = null
  let toggleFullscreenFn: (() => void) | null = null
  let zoomByFn: ((factor: number) => void) | null = null

  // Phones fix the stage height, so a wrapping legend extends the panel.
  function panelHeight(stage: number) {
    let fixedStage = !isFullscreen && window.matchMedia('(max-width: 720px)').matches
    return fixedStage ? stage + 36 : sectionEl?.clientHeight ?? stage
  }

  handle.queueTask(() => {
    if (handle.signal.aborted || !stageEl || !canvasEl) return

    let mobileLayout = window.matchMedia('(max-width: 720px), (pointer: coarse)')
    let network = (navigator as Navigator & { connection?: Network }).connection
    let lite = useLiteTerrain(mobileLayout.matches, network)
    function failed() {
      if (handle.signal.aborted) return
      unavailable = true
      loading = false
      handle.update()
    }

    if (previewEl) fitSnapshot(previewEl, panelHeight(stageEl.clientHeight))

    function code() {
      return Promise.all([
        import('./terrain-three.ts'),
        import('./mountain-scene.ts'), import('./mountain-lifts.ts'), import('./run-tour.ts'),
        import('./mountain-skiers.ts'), import('./mackenzie-terrain.ts'), import('./terrain-trails.ts'),
        import('./run-names.ts'),
      ])
    }
    // Fetch the terrain alongside the renderer. Keep the still on failure.
    async function prepare() {
      let [data, modules] = await Promise.all([
        loadMountain(handle.signal, lite, async (...forest) => (await import('./mountain-forest.ts')).plantStands(...forest)),
        code(),
      ])
      return [data, ...modules] as const
    }
    function load() {
      prepare().then(init).catch((error) => {
        if (!handle.signal.aborted) console.warn('Terrain unavailable', error)
        failed()
      })
    }
    retry = () => {
      unavailable = false
      loading = true
      lite = true
      handle.update()
      load()
    }
    let started = false
    let intent = new AbortController()
    function begin() {
      if (started || handle.signal.aborted) return
      started = true
      start.disconnect()
      intent.abort()
      load()
    }
    let start = new IntersectionObserver((entries) => {
      // A sliver at the fold should not fetch 3 MB.
      if (entries[entries.length - 1]!.intersectionRatio >= 0.15) begin()
    }, { threshold: 0.15 })
    start.observe(stageEl)
    // The 150 KB phone set can come early. The full set waits for the first
    // sign of scrolling, which still beats the visitor to the map.
    whenIdle(() => {
      if (lite) begin()
      else void code().catch(() => {})
    }, handle.signal)
    for (let type of ['scroll', 'wheel', 'touchmove', 'keydown']) {
      window.addEventListener(type, begin, { passive: true, signal: intent.signal })
    }
    handle.signal.addEventListener('abort', () => {
      start.disconnect()
      intent.abort()
    })

    async function init([
      data, THREE, mountain, { createLifts }, tourModule, { createSkiers }, { ZONE_COORDS },
      { buildTrailMapTexture, fillRunPicker, groomingTexture, nearestRun, runView }, { createRunNames },
    ]: Awaited<ReturnType<typeof prepare>>) {
      let { createMountain, MIN_ZOOM_DIST, mountainLens, overview, panView, wheelZoom, zoomView } = mountain
      let { projectStop, mountainTour, tourProgress, tourStops } = tourModule
      if (handle.signal.aborted || !stageEl || !canvasEl || !namesEl) return
      let { grid } = data
      let renderer: THREE.WebGLRenderer
      try {
        renderer = new THREE.WebGLRenderer({ canvas: canvasEl, antialias: true, alpha: false, powerPreference: lite ? 'low-power' : 'high-performance' })
      } catch {
        failed()
        return
      }
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, lite ? 1.5 : 2))
      // Shadow targets read alpha as coverage, so clear them to nothing.
      renderer.setClearAlpha(0)

      let scene = new THREE.Scene()
      let camera = new THREE.PerspectiveCamera(34, 2, 0.03, 60)

      let { grooming } = handle.props

      let trailTex = buildTrailMapTexture(statusColors, layers, grooming, selected)
      let slopeTex: THREE.Texture | undefined
      // Set up in short steps, checking that the page is still open.
      let pause = breather(0)
      await pause()
      let lifts = createLifts(grid, lite)
      await pause()
      let skiers = createSkiers(grid, grooming?.runs, lite)
      // Reuse the lift lighting and shadow pass.
      lifts.group.add(skiers.mesh)
      lifts.follow(skiers.mesh, [0, 0.5, 0], [0.24, 0.5])
      await pause()
      let groomTex = groomingTexture(grooming, lite ? 1024 : 2048)
      let terrain = await createMountain(data, trailTex, groomTex, lifts)
      let terrainMesh = terrain.mountain
      scene.add(terrain.sky, terrainMesh, terrain.region, terrain.fog, lifts.group)
      if (terrain.forest) scene.add(terrain.forest.group)
      // Compile shaders and upload images before the first draw, not during it.
      await renderer.compileAsync(scene, camera)
      for (let image of [terrain.uniforms.uLocal, terrain.uniforms.uValley]) {
        await pause()
        renderer.initTexture(image.value)
      }
      await pause()
      let names = createRunNames(namesEl, grid)
      await pause()
      if (handle.signal.aborted || !stageEl || !canvasEl) {
        terrain.dispose()
        lifts.dispose()
        skiers.dispose()
        trailTex.dispose()
        groomTex.dispose()
        renderer.dispose()
        return
      }
      lifts.castShadows(renderer)

      let zoneWorldPoints = new Map<string, THREE.Vector3>()
      for (let [name, coord] of Object.entries(ZONE_COORDS)) {
        let [x, z] = latLonToXZ(coord.lat, coord.lon)
        let y = grid.height(x, z) + 0.018
        zoneWorldPoints.set(name, new THREE.Vector3(x, y, z))
      }

      let landmarkWorldPoints = CLEAN_LANDMARKS.map((lm) => {
        let [x, z] = latLonToXZ(lm.lat, lm.lon)
        let y = grid.height(x, z) + 0.01
        return { ...lm, pos: new THREE.Vector3(x, y, z) }
      })

      // Camera orbit state with smooth damping
      let home = overview(false)
      let cur = { ...home, target: home.target.clone() }
      let goal = { ...home, target: home.target.clone() }
      let atHome = true
      let framingRun = false
      let transition: { from: typeof cur; start: number } | null = null
      let stops = tourStops(grid)
      document.fonts?.load(names.font).then(() => {
        names.measure()
        needsRender = true
        scheduleFrame()
      }).catch(() => {})
      // Keep names clear of the controls, zone pins and peak labels.
      function nameObstacles() {
        let stage = stageEl!.getBoundingClientRect()
        let boxes = [...stageEl!.querySelectorAll('.hud-controls, .hud-zoom, .compass, .activities summary, .run-picker, .drag-hint, .drop-info')].map((node) => {
          let box = node.getBoundingClientRect()
          return { left: box.left - stage.left, top: box.top - stage.top, right: box.right - stage.left, bottom: box.bottom - stage.top }
        })
        for (let lm of landmarks) {
          if (lm.visible) boxes.push({ left: lm.x - 74, right: lm.x + 74, top: lm.y - 42, bottom: lm.y })
        }
        for (let pin of pins) {
          if (pin.visible) boxes.push({ left: pin.x - 76, right: pin.x + 76, top: pin.y - 18, bottom: pin.y + 18 })
        }
        return boxes
      }
      let priorLayers = layers
      let elapsed = 0
      let raycaster = new THREE.Raycaster()
      let needsRender = true
      let animFrame = 0
      // The page intersection can go stale when the browser promotes the
      // section to fullscreen. Always draw layer changes in the expanded view.
      let inViewport = false
      let inFocus = false

      function refreshLayer(repaintTrails: boolean) {
        if (repaintTrails) {
          let nextTex = buildTrailMapTexture(statusColors, layers, grooming, selected)
          trailTex.dispose()
          trailTex = nextTex
        }
        terrain.uniforms.uOverlay.value = trailTex
        if (layers.slope && !lite && !terrainMesh.geometry.hasAttribute('normal')) {
          terrainMesh.geometry.computeVertexNormals()
        }
        terrain.uniforms.uSlope.value = layers.slope && !lite
        terrain.uniforms.uSlopeMap.value = layers.slope && lite ? slopeTex ?? null : null
        terrain.uniforms.uBakedSlope.value = !!terrain.uniforms.uSlopeMap.value
        needsRender = true
        scheduleFrame()
        handle.update()
      }

      // Use the original lidar resolution for slope colours even on the
      // coarse mesh. Only pay for the extra texture when the layer is used.
      async function loadSlope() {
        if (slopeTex || slopeState === 'loading') return
        slopeState = 'loading'
        let image = new Image()
        image.src = '/terrain/slope-bands.webp'
        try {
          await image.decode()
          if (handle.signal.aborted) return
          slopeTex = new THREE.Texture(image)
          slopeTex.needsUpdate = true
          slopeState = 'idle'
        } catch {
          slopeState = 'error'
        }
        if (!handle.signal.aborted && layers.slope) refreshLayer(false)
      }

      mountPicker = (node) => {
        pickerEl = node
        if (grooming && !node.options.length) fillRunPicker(node, grooming)
        node.value = selected
      }
      function frameSelection(animate: boolean) {
        let toolbarBottom = controlsEl ? controlsEl.offsetTop + controlsEl.offsetHeight : 0
        let view = runView(selected, grid, cur.az, stageSize.w, stageSize.h, camera.fov, toolbarBottom)
        if (!view) return
        atHome = false
        framingRun = true
        goal = view
        transition = animate && !reducedMotion.matches
          ? { from: { ...cur, target: cur.target.clone() }, start: performance.now() }
          : null
        if (!transition) cur = { ...goal, target: goal.target.clone() }
        needsRender = true
        scheduleFrame()
      }

      selectRunFn = (label) => {
        if (label !== selected) {
          selected = label
          if (pickerEl) pickerEl.value = label
          refreshLayer(true)
        }
        if (label) frameSelection(true)
      }

      function displayLayers(next: Layers) {
        let changedRunLayer = layers.runs !== next.runs
        let repaint = changedRunLayer || (layers.slope !== next.slope && usesRunReport(next.runs))
        if (changedRunLayer) {
          selected = ''
          if (framingRun) takeControl()
        }
        layers = next
        if (layers.slope && lite) void loadSlope()
        refreshLayer(repaint)
      }

      setLayerFn = (change) => {
        if (flying) takeControl()
        displayLayers({ ...layers, ...change })
      }

      function takeControl() {
        atHome = false
        if (framingRun) {
          framingRun = false
          transition = null
          goal = { ...cur, target: cur.target.clone() }
        }
        if (!flying) return
        flying = false
        paused = false
        highlight = null
        goal = { ...cur, target: cur.target.clone() }
        if (layers !== priorLayers) displayLayers(priorLayers)
        needsRender = true
        scheduleFrame()
        handle.update()
      }

      resetView = () => {
        takeControl()
        if (selected) selectRunFn?.('')
        atHome = true
        goal = { ...home, target: home.target.clone() }
        if (reducedMotion.matches) cur = { ...home, target: home.target.clone() }
        cur.az -= 2 * Math.PI * Math.round((cur.az - home.az) / (2 * Math.PI))
        needsRender = true
        scheduleFrame()
      }

      fly = () => {
        if (flying) return takeControl()
        if (framingRun) takeControl()
        priorLayers = layers
        if (layers !== defaults) displayLayers(defaults)
        if (selected) selectRunFn?.('')
        pins = []
        landmarks = []
        flying = true
        atHome = false
        elapsed = lastMotionFrame = 0
        needsRender = true
        scheduleFrame()
        if (!loading) handle.update()
      }

      pauseTour = () => {
        paused = !paused
        lastMotionFrame = 0
        needsRender = true
        scheduleFrame()
        handle.update()
      }

      zoomByFn = (factor: number) => {
        takeControl()
        zoomView(goal, home, factor)
        needsRender = true
        scheduleFrame()
      }

      // Fullscreen, drop selection and games can transition directly into each other.
      function lockPage() {
        window.removeEventListener('scroll', onReportScroll)
        if (sectionEl) pageLock ??= lockMapPage(window, sectionEl)
      }

      function releasePage() {
        if (isFullscreen || game || picking || !pageLock) return
        // The wrapper still occupies the original space until the inline map returns.
        pageLock.restore()
        pageLock = undefined
        if (location.hash === '#terrain') {
          window.addEventListener('scroll', onReportScroll, { passive: true, signal: handle.signal })
        }
      }

      let setFullscreenState = (next: boolean) => {
        if (isFullscreen === next) return
        isFullscreen = next
        if (next) lockPage()
        else releasePage()
        handle.update()
        handle.queueTask(() => resize())
      }

      toggleFullscreenFn = () => {
        let next = !isFullscreen
        if (next) {
          setFullscreenState(true)
          // On phones use only the fixed panel. Native fullscreen can also
          // resize and scroll the visual viewport during the same tap.
          if (!mobileLayout.matches && sectionEl?.requestFullscreen) {
            sectionEl.requestFullscreen().catch(() => {
              // Keep the fixed panel if the browser denies native fullscreen.
            })
          }
        } else {
          setFullscreenState(false)
          if (document.fullscreenElement === sectionEl && document.exitFullscreen) {
            document.exitFullscreen().catch(() => {})
          }
        }
      }

      let onFullscreenChange = () => {
        if (!document.fullscreenElement && isFullscreen) {
          setFullscreenState(false)
        }
      }
      // On a slow connection, the extra ESM discovery round trips cost more
      // than the bytes. Start independent branches together on game intent.
      function loadGame(free: boolean) {
        return Promise.all([
          import('./ski-game.tsx'),
          free ? import('./ski-wild.ts') : undefined,
          import('./ski-scene.ts'),
          import('./ski-course.ts'),
          import('./ski-snow.ts'),
          import('./ski-forest.ts'),
          free ? import('./ski-free.ts') : undefined,
        ])
      }
      pickMode = (active) => {
        // The browser shares in-flight imports with launch. Only launch
        // owns error UI and creates game objects after a drop is chosen.
        if (active) void loadGame(true).catch(() => {})
        let fromTour = flying
        takeControl()
        gameError = false
        picking = active
        missed = false
        if (active) lockPage()
        else releasePage()
        handle.update()
        handle.queueTask(() => {
          resize()
          if (active) {
            if (fromTour) {
              cur = { ...home, el: 0.68, target: home.target.clone() }
              goal = { ...cur,target: cur.target.clone() }
            }
            canvasEl?.focus({ preventScroll: true })
          } else closeActivities()
        })
      }
      adventure = async () => {
        if (preparing || game) return
        preparing = true
        heistStatus = 'Loading…'
        handle.update()
        try {
          let { PowHeist } = await import('./heist.tsx')
          if (handle.signal.aborted) return
          takeControl()
          lockPage()
          let leave = () => {
            game = undefined
            lastMotionFrame = 0
            releasePage()
            handle.update()
            handle.queueTask(() => {
              resize()
              closeActivities()
            })
          }
          game = () => <PowHeist renderer={renderer} grid={grid} valley={terrain.uniforms.uValley.value} lite={lite} leave={leave} />
          heistStatus = 'Pow Heist'
        } catch {
          heistStatus = 'Retry heist'
        } finally {
          preparing = false
          if (!handle.signal.aborted) handle.update()
        }
      }
      launch = async (drop) => {
        if (preparing || game) return
        preparing = true
        gameError = false
        handle.update()
        try {
          let [{ SkiGame }, wild] = await loadGame(!!drop)
          if (handle.signal.aborted) return
          if (drop && !picking) return
          let free = drop && wild ? wild.freeMountain(grid, data.local, drop, lite, deepSnow) : undefined
          picking = false
          takeControl()
          lockPage()
          let leave = (again = false) => {
            game = undefined
            lastMotionFrame = 0
            if (again) return pickMode?.(true)
            releasePage()
            handle.update()
            handle.queueTask(() => {
              resize()
              closeActivities()
            })
          }
          game = () => <SkiGame renderer={renderer} grid={grid} valley={terrain.uniforms.uValley.value}
            selected={selected} lite={lite} leave={leave} free={free} deepSnow={deepSnow} />
        } catch {
          gameError = true
        } finally {
          preparing = false
          if (!handle.signal.aborted) handle.update()
        }
      }
      document.addEventListener('pointerdown', event => {
        if (activities?.open && !event.composedPath().includes(activities)) activities.open = false
      }, { signal: handle.signal })
      let onKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape' && activities?.open) return closeActivities()
        if (game) return
        if (e.key === 'Escape' && picking) pickMode?.(false)
        else if (e.key === 'Escape' && flying) {
          takeControl()
        } else if (e.key === 'Escape' && isFullscreen) {
          toggleFullscreenFn?.()
        }
      }
      document.addEventListener('fullscreenchange', onFullscreenChange)
      document.addEventListener('keydown', onKeyDown)

      function updateCamera() {
        let { target } = cur
        let cosEl = Math.cos(cur.el)
        camera.position.set(
          target.x + Math.sin(cur.az) * cosEl * cur.dist,
          target.y + Math.sin(cur.el) * cur.dist,
          target.z + Math.cos(cur.az) * cosEl * cur.dist,
        )
        // Clear the ridge when orbiting close to the summit.
        let pos = camera.position
        pos.y = Math.max(pos.y, grid.height(pos.x, pos.z) + Math.min(0.28, cur.dist * 0.17))
        terrain.uniforms.uFocus.value = cur.dist
        if (terrain.forest) {
          // Slope bands describe the ground, so show it.
          terrain.forest.group.visible = !layers.slope
          terrain.forest.update(camera.position)
        }
        if (compassEl) compassEl.style.transform = 'rotate(' + cur.az + 'rad)'
        camera.lookAt(target)
        camera.updateMatrixWorld()
      }

      function projectOverlay() {
        let w = stageSize.w
        let h = stageSize.h
        if (flying) {
          // Between highlights only the WebGL scene and progress bar move.
          let previous = highlight
          highlight = projectStop(stops, tourProgress(elapsed), camera, w, h, paused)
          if (highlight || previous) handle.update()
          return
        }
        let nextPins: ProjectedPin[] = []
        let labelTop = controlsEl ? controlsEl.offsetTop + controlsEl.offsetHeight + 23 : 64

        for (let zone of layers.zones ? handle.props.zones : []) {
          let wp = zoneWorldPoints.get(zone.name)
          if (!wp) continue

          let projected = wp.clone().project(camera)
          let sx = (projected.x * 0.5 + 0.5) * w
          let sy = (-projected.y * 0.5 + 0.5) * h
          let inView = projected.z >= -1 && projected.z <= 1 && sx >= 0 && sx <= w && sy >= 0 && sy <= h

          let occluded = grid.hidden(camera.position, wp)

          nextPins.push({
            zone,
            x: Math.min(w - 90, Math.max(90, sx)),
            y: Math.min(h - 32, Math.max(28, sy)),
            anchorX: sx,
            anchorY: sy,
            occluded,
            visible: inView,
          })
        }

        // Find a nearby free label slot. Leader lines preserve the measured point
        // when several zones are projected onto the same part of a ridge.
        let occupied: ProjectedPin[] = []
        let narrow = w < 540
        let anchors = nextPins.filter(p => p.visible).sort((a, b) => a.anchorY - b.anchorY)
        for (let pin of anchors) {
          let best = Infinity
          let half = narrow ? 68 : pin.occluded ? 105 : 74
          let startY = Math.max(labelTop, Math.min(h - 65, pin.anchorY - 24))
          // Two stable columns at phone widths keep the middle of the bowl clear.
          let xs = narrow ? [half + 4, w - half - 4] : Array.from({ length: 15 }, (_, i) =>
            THREE.MathUtils.clamp(pin.anchorX + (i - 7) * 28, half, w - half))
          for (let y = labelTop; y <= h - 57; y += narrow ? 33 : 38) {
            for (let x of xs) {
              let score = (x - pin.anchorX) ** 2 + (y - startY) ** 2
              // Leave room to see the ridge and the other zone markers.
              if (!narrow && anchors.some(p => Math.abs(p.anchorX - x) < half + 24
                && Math.abs(p.anchorY - y) < 48)) score += 16000
              if (score >= best || (x > w - half - 48 && y > h - 155)) continue
              if (occupied.some(p => Math.abs(p.x - x) < half + (narrow ? 68 : p.occluded ? 105 : 74)
                && Math.abs(p.y - y) < (narrow ? 32 : 37))) continue
              pin.x = x
              pin.y = y
              best = score
            }
          }
          occupied.push(pin)
        }

        let nextLandmarks: ProjectedLandmark[] = []
        for (let lm of landmarkWorldPoints) {
          let p = lm.pos.clone().project(camera)
          let sx = (p.x * 0.5 + 0.5) * w
          let sy = (-p.y * 0.5 + 0.5) * h
          let isHidden = grid.hidden(camera.position, lm.pos)
          // Hide landmark if it would collide with any zone pin
          let collides = (sx > w - 100 && sy > h - 160)
            || nextPins.some((pin) => pin.visible && Math.abs(pin.x - sx) < 140 && Math.abs(pin.y - sy + 26) < 30)
          nextLandmarks.push({
            name: lm.name,
            ele: lm.ele,
            x: sx,
            y: sy,
            visible: !isHidden && !collides && p.z >= -1 && p.z <= 1 && sx > 60 && sx < w - 60 && sy > labelTop && sy < h - 24,
          })
        }

        pins = nextPins
        landmarks = nextLandmarks
        handle.update()
      }

      let reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
      let motionTime = 0
      let lastMotionFrame = 0
      motion = !reducedMotion.matches
      function syncMotion() {
        motion = !reducedMotion.matches
        if (!motion && flying) takeControl()
        lastMotionFrame = 0
        scheduleFrame()
        handle.update()
      }
      reducedMotion.addEventListener('change', syncMotion)
      toggleMotion = () => {
        motion = !motion
        lastMotionFrame = 0
        scheduleFrame()
        handle.update()
      }

      // Soften phones slightly, then thin the forest, on a graphics card that
      // cannot keep up while the view moves. Judge a run of consecutive frames so one hiccup changes nothing.
      let figureZoom = 1
      let naming: boolean | 'soon' = false
      let pace = 0, paceStart = 0, treeQuality = 1
      function keepPace(now: number) {
        if (!pace++) paceStart = now
        if (pace <= 24) return
        let average = (now - paceStart) / 24
        pace = 0
        if (average < 26 || average > 200) return
        if (lite && renderer.getPixelRatio() > 1.25) {
          renderer.setPixelRatio(1.25)
          return
        }
        if (treeQuality < 0.3) return
        treeQuality *= 0.7
        terrain.forest?.setQuality(treeQuality)
      }

      function renderFrame(now: number) {
        animFrame = 0
        if (game || (!inViewport && !isFullscreen)) return

        let touring = flying && !paused && (inFocus || isFullscreen)
        let animate = motion && (!flying || touring)
        let advance = animate && (touring || needsRender || now - lastMotionFrame >= (lite ? 49 : 30))
        if (advance || touring) {
          let dt = lastMotionFrame ? Math.min(100, now - lastMotionFrame) / 1000 : 0
          lastMotionFrame = now
          if (advance) motionTime += dt
          if (touring) elapsed += dt
        }
        if (flying && (touring || needsRender)) {
          cur = mountainTour(home, tourProgress(elapsed))
          goal = cur
          if (tourBar) tourBar.style.transform = 'scaleX(' + tourProgress(elapsed) + ')'
          needsRender = true
        }
        if (transition) {
          let { from, start } = transition
          let t = reducedMotion.matches ? 1 : THREE.MathUtils.smoothstep(now - start, 0, 550)
          cur.target.lerpVectors(from.target, goal.target, t)
          cur.az = THREE.MathUtils.lerp(from.az, goal.az, t)
          cur.el = THREE.MathUtils.lerp(from.el, goal.el, t)
          cur.dist = THREE.MathUtils.lerp(from.dist, goal.dist, t)
          if (t === 1) transition = null
          needsRender = true
        }
        let ease = 0.16
        let dAz = goal.az - cur.az
        let dEl = goal.el - cur.el
        let dDist = goal.dist - cur.dist

        let movingTarget = cur.target.distanceToSquared(goal.target) > 0.000001
        if (!transition && (movingTarget || Math.abs(dAz) > 0.0008 || Math.abs(dEl) > 0.0008 || Math.abs(dDist) > 0.001)) {
          cur.target.lerp(goal.target, ease)
          cur.az += dAz * ease
          cur.el += dEl * ease
          cur.dist += dDist * ease
          needsRender = true
        }

        // Limit idle animation updates to 20 fps on phones and 30 on desktop. Only recompute the camera and
        // DOM labels when the view itself changes, including during a tour.
        if (advance) {
          lifts.update(motionTime, figureZoom)
          skiers.update(motionTime, figureZoom)
          lifts.castShadows(renderer)
        }
        if (needsRender) {
          updateCamera()
          let zoom = THREE.MathUtils.clamp(cur.dist / 4.2, 0.34, 1)
          if (Math.abs(zoom - figureZoom) > 0.01) {
            figureZoom = zoom
            lifts.update(motionTime, figureZoom)
            skiers.update(motionTime, figureZoom)
            lifts.castShadows(renderer)
          }
          keepPace(now)
        } else pace = 0
        let firstDraw = loading
        if (needsRender || advance) {
          renderer.render(scene, camera)
          // Leave the winter preview in place until the first on-screen draw.
          if (loading) {
            loading = false
            handle.update()
            setTimeout(() => {
              dissolved = true
              if (!handle.signal.aborted) handle.update()
            }, 500)
          }
        }
        // Names join once the mountain itself is on screen.
        let moved = needsRender || naming === 'soon'
        if (needsRender) {
          needsRender = false
          projectOverlay()
        }
        if (firstDraw) naming = 'soon'
        else if (moved || naming) {
          let near = THREE.MathUtils.clamp(Math.log(home.dist / cur.dist) / Math.log(4), 0, 1)
          naming = names.update(now, moved, {
            camera, width: stageSize.w, height: stageSize.h, size: (lite ? 9.5 : 10.5) + 3 * near,
            visible: layers.names && !flying, selected: selected.split(' · ')[0]!, still: reducedMotion.matches,
            obstacles: nameObstacles,
          })
        }

        if (naming || animate || touring || transition || movingTarget || Math.abs(goal.az - cur.az) > 0.0008 || Math.abs(goal.el - cur.el) > 0.0008 || Math.abs(goal.dist - cur.dist) > 0.001) {
          scheduleFrame()
        }
      }

      function scheduleFrame() {
        if (!animFrame && (inViewport || isFullscreen)) {
          animFrame = requestAnimationFrame(renderFrame)
        }
      }

      function resize() {
        if (!stageEl || game) return
        let rect = stageEl.getBoundingClientRect()
        // Use the initial measurement for the first draw instead of waiting
        // another frame for the visibility observer on a warm visit.
        if (loading) inViewport = rect.bottom > 0 && rect.top < window.innerHeight
        let w = Math.max(1, Math.round(rect.width))
        let h = Math.max(1, Math.round(rect.height))
        let toolbarBottom = controlsEl ? controlsEl.offsetTop + controlsEl.offsetHeight : 0
        stageSize = { w, h, toolbarBottom }
        let panel = panelHeight(h)
        let lens = mountainLens(w, h, panel)
        home = overview(lens.portrait, panel)
        if (atHome) {
          cur = { ...home, target: home.target.clone() }
          goal = { ...home, target: home.target.clone() }
        }
        camera.fov = lens.fov
        camera.aspect = w / h
        camera.updateProjectionMatrix()
        renderer.setSize(w, h, false)
        if (framingRun) frameSelection(false)
        needsRender = true
        scheduleFrame()
      }

      // Bind navigation exclusively to the canvas so map controls stay clickable.
      let activePointers = new Map<number, { x: number; y: number }>()
      let tap: { x: number; y: number } | null = null
      let pinch: { x: number; y: number; spread: number; view: typeof goal } | null = null

      function touchPair() {
        let [a, b] = [...activePointers.values()]
        if (!a || !b) return null
        return {
          x: (a.x + b.x) / 2, y: (a.y + b.y) / 2,
          spread: Math.hypot(a.x - b.x, a.y - b.y),
        }
      }

      function drag(dx: number, dy: number, pan: boolean) {
        if (pan) {
          panView(goal, dx, dy, stageSize.h, camera.fov)
        } else {
          goal.az -= dx * 0.0065
          goal.el = THREE.MathUtils.clamp(goal.el + dy * 0.0055, Math.min(goal.el, 0.06), 1.45)
        }
        scheduleFrame()
      }

      let onContextMenu = (e: MouseEvent) => e.preventDefault()
      let onPointerDown = (e: PointerEvent) => {
        if ((e.button !== 0 && e.button !== 2) || activePointers.size >= 2) return
        let wasFlying = flying
        takeControl()
        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
        let pair = touchPair()
        if (pair) pinch = { ...pair, view: { ...goal, target: goal.target.clone() } }
        tap = !wasFlying && (picking || layers.runs === 'status') && activePointers.size === 1 && e.button === 0 && !e.shiftKey
          ? { x: e.clientX, y: e.clientY } : null
        canvasEl?.setPointerCapture(e.pointerId)
      }
      let onPointerMove = (e: PointerEvent) => {
        let prev = activePointers.get(e.pointerId)
        if (!prev) return
        if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 5) tap = null
        let dx = e.clientX - prev.x
        let dy = e.clientY - prev.y
        prev.x = e.clientX
        prev.y = e.clientY
        if (!pinch) return drag(dx, dy, panMode || e.shiftKey || (e.buttons & 2) !== 0)

        // Pointer events arrive one finger at a time. Calculate the entire
        // gesture from its start to avoid accumulating zoom drift at a limit.
        let pair = touchPair()
        if (!pair || !pair.spread || !pinch.spread) return
        goal.dist = pinch.view.dist
        goal.target.copy(pinch.view.target)
        zoomView(goal, home, pinch.spread / pair.spread)
        drag(pair.x - pinch.x, pair.y - pinch.y, true)
      }
      function pickTerrain(e: MouseEvent) {
        if (!canvasEl) return
        let rect = canvasEl.getBoundingClientRect()
        let x = (e.clientX - rect.left) / rect.width
        let y = (e.clientY - rect.top) / rect.height
        raycaster.setFromCamera(new THREE.Vector2(2 * x - 1, 1 - 2 * y), camera)
        return raycaster.intersectObject(terrainMesh, false)[0]?.point
      }
      function dropAt(point?: THREE.Vector3) {
        if (point) launch?.({ x: point.x * 1000, z: point.z * 1000 })
        else {
          missed = true
          handle.update()
        }
      }
      let onPointerUp = (e: PointerEvent) => {
        if (!activePointers.delete(e.pointerId)) return
        pinch = null
        if (tap && e.type === 'pointerup') {
          let point = pickTerrain(e)
          if (picking) dropAt(point)
          else selectRunFn?.(point ? nearestRun(point.x, point.z) : '')
        }
        tap = null
        try {
          canvasEl?.releasePointerCapture(e.pointerId)
        } catch {}
      }
      let onWheel = (e: WheelEvent) => {
        e.preventDefault()
        if (e.deltaY) zoomByFn?.(wheelZoom(e.deltaY, e.deltaMode, stageSize.h, e.ctrlKey))
      }
      let onFocus = (e: MouseEvent) => {
        if (picking || layers.runs === 'status' || e.shiftKey || e.button !== 0) return
        let point = pickTerrain(e)
        if (!point) return
        takeControl()
        goal.target = point
        goal.dist = Math.max(MIN_ZOOM_DIST, cur.dist * 0.52)
        goal.el = Math.max(0.36, cur.el)
        scheduleFrame()
      }
      let navigateKey = (event: KeyboardEvent) => {
        if (picking && event.key === 'Enter') {
          event.preventDefault()
          raycaster.setFromCamera(new THREE.Vector2(), camera)
          return dropAt(raycaster.intersectObject(terrainMesh, false)[0]?.point)
        }
        let dx = Number(event.key === 'ArrowRight') - Number(event.key === 'ArrowLeft')
        let dy = Number(event.key === 'ArrowUp') - Number(event.key === 'ArrowDown')
        if (!dx && !dy) return
        event.preventDefault()
        takeControl()
        let pan = panMode || event.shiftKey
        drag(-dx * 34, dy * (pan ? 34 : 22), pan)
      }

      canvasEl.addEventListener('keydown', navigateKey)
      canvasEl.addEventListener('contextmenu', onContextMenu)
      canvasEl.addEventListener('dblclick', onFocus)
      canvasEl.addEventListener('pointerdown', onPointerDown)
      canvasEl.addEventListener('pointermove', onPointerMove)
      canvasEl.addEventListener('pointerup', onPointerUp)
      canvasEl.addEventListener('pointercancel', onPointerUp)
      canvasEl.addEventListener('wheel', onWheel, { passive: false })

      let resizeObserver = new ResizeObserver(resize)
      resizeObserver.observe(stageEl)

      let intersection = new IntersectionObserver((entries) => {
        let entry = entries[entries.length - 1]!
        inViewport = entry.isIntersecting
        inFocus = entry.intersectionRatio >= 0.5
        lastMotionFrame = 0
        if (inViewport || isFullscreen) {
          needsRender = true
          scheduleFrame()
        }
      }, { threshold: [0, 0.5] })
      intersection.observe(stageEl)

      resize()

      handle.signal.addEventListener('abort', () => {
        if (animFrame) cancelAnimationFrame(animFrame)
        canvasEl?.removeEventListener('keydown', navigateKey)
        canvasEl?.removeEventListener('contextmenu', onContextMenu)
        canvasEl?.removeEventListener('dblclick', onFocus)
        canvasEl?.removeEventListener('pointerdown', onPointerDown)
        canvasEl?.removeEventListener('pointermove', onPointerMove)
        canvasEl?.removeEventListener('pointerup', onPointerUp)
        canvasEl?.removeEventListener('pointercancel', onPointerUp)
        canvasEl?.removeEventListener('wheel', onWheel)
        document.removeEventListener('fullscreenchange', onFullscreenChange)
        document.removeEventListener('keydown', onKeyDown)
        pageLock?.restore()
        resizeObserver.disconnect()
        intersection.disconnect()
        terrain.dispose()
        trailTex.dispose()
        groomTex.dispose()
        slopeTex?.dispose()
        skiers.dispose()
        lifts.dispose()
        reducedMotion.removeEventListener('change', syncMotion)
        renderer.dispose()
      })
    }
  })

  return () => {
    let { summary, reportUrl, grooming } = handle.props
    let { runs: layer, zones: showZones } = layers
    let statusMode = layer === 'status'
    let hasOccluded = showZones && pins.some((p) => p.visible && p.occluded)
    let panel = (
      <section
        class={game ? 'panel fullscreen playing' : picking ? 'panel fullscreen picking' : isFullscreen ? 'panel fullscreen' : 'panel'}
        aria-label="Mount Mackenzie 3D terrain, run and zone status"
        mix={[style, ref((node) => (sectionEl = node))]}
      >
        <div class="stage" mix={ref((node) => (stageEl = node))}>
          <canvas
            class={panMode ? 'pan' : ''}
            tabindex={loading || unavailable || game ? -1 : 0}
            aria-label={picking ? 'Tap the mountain to free ski or press Enter to ski from the centre. Arrow keys orbit, Shift and arrows pan.' : `Mount Mackenzie. Drag or use arrow keys to ${panMode ? 'pan' : 'orbit'}. Hold Shift or use two fingers to pan. ${statusMode ? 'Tap a run to inspect it.' : 'Double-click terrain to focus.'}`}
            mix={ref((node) => (canvasEl = node))}
          ></canvas>
          <canvas class="names" aria-hidden="true" style={{ display: game ? 'none' : undefined }} mix={ref((node) => (namesEl = node))}></canvas>
          {highlight ? tourOverlay(highlight, stageSize, handle.props.zones) : null}

          {showZones ? (
            <svg class="leaders" viewBox={`0 0 ${stageSize.w} ${stageSize.h}`} preserveAspectRatio="none" aria-hidden="true">
              {pins.map((p) => {
                if (!p.visible) return null
                let tone = zoneColors[p.zone.state]
                return (
                  <g key={`ldr-${p.zone.name}`}>
                    <line
                      x1={p.x}
                      y1={p.y}
                      x2={p.anchorX}
                      y2={p.anchorY}
                      stroke={tone}
                      stroke-width="1.25"
                      stroke-dasharray={p.occluded ? '3 3' : undefined}
                      opacity="0.9"
                    />
                    <circle cx={p.anchorX} cy={p.anchorY} r="3.5" fill="none" stroke={tone} stroke-width="1.5" opacity="0.75" />
                  </g>
                )
              })}
            </svg>
          ) : null}

          <div class="pins">
            {landmarks.map((lm) =>
              lm.visible ? (
                <div
                  key={`lm-${lm.name}`}
                  class="landmark"
                  style={{ transform: `translate(${lm.x.toFixed(1)}px, ${(lm.y - 8).toFixed(1)}px) translate(-50%, -100%)` }}
                >
                  ▲ {lm.name} {lm.ele}m
                </div>
              ) : null,
            )}
            {showZones
              ? pins.map((p) =>
                  p.visible ? (
                    <div
                      key={p.zone.name}
                      class={`pin ${p.zone.state}${p.occluded ? ' sky' : ''}`}
                      style={{ '--tone': zoneColors[p.zone.state], transform: `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -50%)` }}
                    >
                      <i aria-hidden="true"></i>
                      <span class="lbl">
                        <b>
                          {p.zone.name}
                          {p.occluded ? <span class="behind">far aspect</span> : null}
                        </b>
                        <small>{p.zone.label}</small>
                      </span>
                    </div>
                  ) : null,
                )
              : null}
          </div>

          {loading || unavailable || !dissolved ? (
            <div class={loading || unavailable ? 'preview' : 'preview done'} mix={ref((node) => (previewEl = node))}>
              {unavailable ? (
                <button type="button" mix={on('click', () => retry?.())}>Retry 3D map</button>
              ) : <MountainLoader />}
            </div>
          ) : null}
          <svg class="compass" width="44" height="44" viewBox="0 0 44 44" aria-label="North" mix={ref((node) => (compassEl = node))}>
            <text x="22" y="11" font-size="10" fill="currentColor" text-anchor="middle">N</text>
            <path d="M22 14 17 25 22 23 27 25Z" fill="var(--down)" />
            <path d="M22 36 17 25 22 23 27 25Z" fill="currentColor" opacity="0.65" />
          </svg>

          <div class="hud-controls" role="group" aria-label="Map layers" mix={ref((node) => (controlsEl = node))}>
            <div role="radiogroup" aria-label="Runs">
              {LAYERS.map(([mode, label]) => (
                <label key={mode}>
                  <input
                    type="radio"
                    name="mountain-overlay"
                    value={mode}
                    checked={layer === mode}
                    disabled={loading || unavailable || (usesRunReport(mode) && !grooming)}
                    mix={on('change', () => setLayerFn?.({ runs: mode }))}
                  />
                  {label}
                </label>
              ))}
            </div>
            <div role="group" aria-label="Map overlays">
              <label>
                <input type="checkbox" checked={layers.names} disabled={loading || unavailable}
                  mix={on('change', e => setLayerFn?.({ names: e.currentTarget.checked }))} />
                Names
              </label>
              <label>
                <input type="checkbox" checked={showZones} disabled={loading || unavailable || !handle.props.zones.length}
                  mix={on('change', e => setLayerFn?.({ zones: e.currentTarget.checked }))} />
                Zones
              </label>
              <label>
                <input type="checkbox" checked={layers.slope} disabled={loading || unavailable}
                  mix={on('change', e => setLayerFn?.({ slope: e.currentTarget.checked }))} />
                <span>Slope<span class="wide"> 30°+</span></span>
              </label>
            </div>
          </div>

          <div style={{ display: loading || unavailable ? 'none' : undefined }} class="hud-zoom" role="group" aria-label="Viewport controls">
            <button
              type="button"
              class="fs-btn"
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              aria-pressed={isFullscreen}
              mix={on('click', () => toggleFullscreenFn?.())}
            >
              {isFullscreen ? (
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                  <path d="M8 3v5H3M16 3v5h5M8 21v-5H3M16 21v-5h5" />
                </svg>
              ) : (
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                  <path d="M3 8V3h5M21 8V3h-5M3 16v5h5M21 16v5h-5" />
                </svg>
              )}
            </button>
            <button type="button" aria-label="Reset view" title="Reset view" mix={on('click', () => resetView?.())}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <path d="M3 4v6h6M3.5 10a9 9 0 1 1 1.7 8" />
              </svg>
            </button>
            <button
              type="button"
              class="pan-btn"
              aria-label="Pan map"
              aria-pressed={panMode}
              title={panMode ? 'Return to orbit' : 'Pan map (or hold Shift and drag)'}
              mix={on('click', () => {
                if (flying) fly?.()
                panMode = !panMode
                handle.update()
              })}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M12 2v20M2 12h20M8 6l4-4 4 4M8 18l4 4 4-4M6 8l-4 4 4 4M18 8l4 4-4 4" />
              </svg>
            </button>
            <button type="button" aria-label="Zoom in" mix={on('click', () => zoomByFn?.(0.82))}>
              +
            </button>
            <button type="button" aria-label="Zoom out" mix={on('click', () => zoomByFn?.(1.22))}>
              −
            </button>
          </div>

          {!loading && !unavailable && !flying && (
            <details class="activities" mix={ref(node => (activities = node))}>
              <summary class="fly">
                {preparing ? 'Loading…' : gameError || heistStatus === 'Retry heist' ? 'Retry' : 'Explore'}
                <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                  <path d="M2 8l4-4 4 4" fill="none" stroke="currentColor" stroke-width="1.5" />
                </svg>
              </summary>
              <div>
                <button type="button" disabled={preparing} mix={on('click', () => { closeActivities(); fly?.() })}>Flyover</button>
                <button type="button" disabled={preparing} mix={on('click', () => { closeActivities(); pickMode?.(true) })}>Free ski</button>
                <button type="button" disabled={preparing} mix={on('click', () => { closeActivities(); launch?.() })}>
                  {gameError ? 'Retry race' : 'Race'}
                </button>
                <button type="button" disabled={preparing} mix={on('click', () => { closeActivities(); adventure?.() })}>
                  {heistStatus}
                </button>
              </div>
            </details>
          )}
          {picking && (
            <div class="drop-info">
              <div role="status">
                <b>{preparing ? 'Loading free ski…' : gameError ? 'Load failed · Tap to retry' : missed ? 'Pick a spot on Mount Mackenzie' : 'Tap the mountain to drop in'}</b>
                <small>Reach 560 m · Dodge trees and wildlife · Simulation</small>
                <label>
                  <input type="checkbox" checked={deepSnow} disabled={preparing}
                    mix={on('change', e => { deepSnow = e.currentTarget.checked; handle.update() })} />
                  Powder day
                </label>
              </div>
              <button type="button" mix={on('click',() => pickMode?.(false))}>Cancel</button>
            </div>
          )}
          {game?.()}
          {flying && !loading ? (
            <>
              <button type="button" class="fly" mix={on('click', () => fly?.())}>Stop flyover</button>
              <button type="button" class="fly pause-tour" mix={on('click', () => pauseTour?.())}>
                {paused ? 'Resume' : 'Pause'}
              </button>
              <div class="tour-time" mix={ref(node => (tourBar = node))}></div>
            </>
          ) : null}
          {!loading && !unavailable && !flying && statusMode && mountPicker ? (
            <select
              class="run-picker"
              aria-label="Run status by section"
              mix={[ref(mountPicker), on('change', (event) => {
                let label = event.currentTarget.value
                if (label) selectRunFn?.(label)
                else resetView?.()
              })]}
            />
          ) : loading || unavailable || flying ? null : (
            <div class="drag-hint" aria-hidden="true">
              {panMode ? 'Drag to pan · Toggle pan off to orbit' : 'Drag to orbit · Shift-drag to pan'} · Double-click to focus
            </div>
          )}
        </div>

        <div class="legend">
          {statusMode ? (
            (Object.keys(statusColors) as RunStatus[]).map((status) => (
              <span key={status} class="status-key">
                <em data-status={status} style={{ color: statusColors[status] }}></em>{status}
              </span>
            ))
          ) : null}
          {showZones ? (
            <>
              <span class="open">
                <i></i>Zone open
              </span>
              <span class="closed">
                <i></i>Zone closed
              </span>
            </>
          ) : null}
          {!loading && !unavailable ? (
            <button
              type="button"
              class="lift-motion"
              aria-label={motion ? 'Pause lift and skier animation' : 'Play lift and skier animation'}
              title="Simulated lifts and skiers · Check the resort report for operating status"
              mix={on('click', () => toggleMotion?.())}
            >
              <svg width="10" height="10" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true">
                <path d={motion ? 'M2 1h3v10H2zM7 1h3v10H7z' : 'M2 1v10l9-5z'} />
              </svg>
              Simulated lifts &amp; skiers
            </button>
          ) : null}
          {flying ? <span>Approximate run locations · Check resort openings before skiing</span>
            : layer === 'none' && !showZones && !layers.slope ? <span>Mt. Mackenzie · Winter imagery · 7 Feb 2025</span> : null}
          {layers.slope ? (
            <span>{slopeState === 'loading' ? 'Loading slope bands…'
              : slopeState === 'error' ? 'Slope bands unavailable · Reselect to retry'
              : 'Approximate ground slope · 30° yellow · 35° orange · 40° red · 45°+ purple'}</span>
          ) : null}
          {!grooming ? <span>Run status unavailable</span> : null}
          {layer === 'groomed' ? (
            <span class="groom-key">
              <em></em>
              {grooming ? `${grooming.groomedCount} of ${grooming.totalCount} sections groomed` : 'Groomed'}
            </span>
          ) : null}
          {hasOccluded ? (
            <span class="sky-key">
              <em></em>Behind ridge
            </span>
          ) : null}
          {showZones ? <span>Zones · {summary}</span> : null}
          <a href="https://dataspace.copernicus.eu/" target="_blank" rel="noopener" title="Contains modified Copernicus Sentinel data 2025">Copernicus Sentinel-2</a>
          <a href="https://open.canada.ca/data/dataset/0fe65119-e96e-4a57-8bfe-9d9245fba06b" target="_blank" rel="noopener" title="Terrain and tree positions. Contains information licensed under the Open Government Licence – Canada">NRCan lidar terrain & trees</a>
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>
          <a class="more" href={usesRunReport(layer) ? grooming?.source : reportUrl} target="_blank" rel="noopener">
            Resort report <ChevronRight />
          </a>
        </div>
      </section>
    )
    return <div style={{ height: pageLock ? `${pageLock.height}px` : undefined }}>{panel}</div>
  }
})
