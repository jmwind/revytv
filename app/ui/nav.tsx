import { css } from 'remix/component'
import type { Handle, RemixNode } from 'remix/component'

import { routes } from '../routes.ts'
import { Snowflake } from './public/icons.tsx'

export type NavKey = 'home' | 'tv' | 'history' | 'audit' | 'about' | 'feedback' | 'alerts'

const items: Array<{ key: NavKey; label: string; href: string }> = [
  { key: 'home', label: 'Now', href: routes.home.href() },
  { key: 'tv', label: 'TV', href: routes.tv.href() },
  { key: 'history', label: 'Seasons', href: routes.history.href() },
  { key: 'audit', label: 'Audit', href: routes.audit.href() },
  { key: 'about', label: 'About', href: routes.about.href() },
  { key: 'feedback', label: 'Feedback', href: routes.community.feedback.href() },
]

const barStyle = css({
  display: 'flex',
  alignItems: 'center',
  gap: '20px',
  minHeight: '60px',
  borderBottom: '1px solid var(--rule-strong)',
  '& .brand': {
    display: 'inline-flex',
    alignItems: 'baseline',
    gap: '10px',
    color: 'var(--ink)',
    textDecoration: 'none',
  },
  '& .brand .mark': {
    display: 'inline-flex',
    alignItems: 'center',
    alignSelf: 'center',
    color: 'var(--route)',
  },
  '& .brand .wordmark': {
    fontFamily: 'var(--font-serif)',
    fontWeight: 500,
    fontSize: '23px',
    letterSpacing: '-0.02em',
    lineHeight: 1,
  },
  '& .brand .sub': {
    fontFamily: 'var(--font-serif)',
    fontStyle: 'italic',
    color: 'var(--ink-2)',
    fontWeight: 400,
    fontSize: '14px',
  },
  '& .datum': {
    fontFamily: 'var(--font-mono)',
    fontSize: '10.5px',
    letterSpacing: '0.06em',
    color: 'var(--ink-3)',
    paddingLeft: '14px',
    borderLeft: '1px solid var(--rule)',
    whiteSpace: 'nowrap',
  },
  '& ul': {
    display: 'flex',
    gap: '2px',
    listStyle: 'none',
    margin: '0 0 0 auto',
    padding: 0,
  },
  '& ul a': {
    display: 'inline-block',
    padding: '8px 10px',
    color: 'var(--ink-2)',
    textDecoration: 'none',
    fontFamily: 'var(--font-mono)',
    fontSize: '11.5px',
    fontWeight: 500,
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
    borderRadius: 'var(--radius-s)',
    transition: 'color 150ms var(--ease-out), background-color 150ms var(--ease-out)',
  },
  '& ul a:hover': { color: 'var(--ink)', background: 'var(--panel-2)' },
  '& ul a[aria-current="page"]': {
    color: 'var(--ink)',
    boxShadow: 'inset 0 -2px 0 var(--route)',
    borderRadius: 0,
  },
  '& .meta': {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '7px',
    fontFamily: 'var(--font-mono)',
    color: 'var(--ink-2)',
    fontSize: '11px',
    letterSpacing: '0.02em',
    whiteSpace: 'nowrap',
    paddingLeft: '14px',
    borderLeft: '1px solid var(--rule)',
  },
  '& .meta summary::before': {
    content: '""',
    width: '6px',
    height: '6px',
    borderRadius: '50%',
    background: 'var(--up)',
    flexShrink: 0,
  },
  '& .alerts': {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
    whiteSpace: 'nowrap',
    padding: '7px 10px',
    borderRadius: 'var(--radius-s)',
    fontSize: '14px',
    fontWeight: 600,
    textDecoration: 'none',
    background: 'var(--route-soft)',
  },
  '& .alerts:hover, & .alerts[aria-current]': { background: 'var(--route)', color: 'var(--route-ink)' },
  '& #pick-theme': {
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
    cursor: 'pointer', background: 'transparent', border: 0, borderRadius: 'var(--radius-s)',
    height: '40px', paddingInline: '4px', color: 'var(--ink)', fontWeight: 600,
  },
  '& #pick-theme:hover': { background: 'var(--route-soft)' },
  '& #pick-theme[aria-busy]': { opacity: 0.55, cursor: 'progress' },
  '@media (max-width: 1390px)': {
    '& .datum': { display: 'none' },
  },
  '@media (max-width: 1170px)': {
    gap: '12px',
    '& .brand .sub': { display: 'none' },
  },
  '& .mobile-nav': { display: 'none' },
  '@media (max-width: 1040px)': {
    '& #pick-theme span': { display: 'none' },
    '& #pick-theme': { flex: '0 0 36px', padding: 0 },
  },
  '@media (max-width: 980px)': {
    minHeight: '54px',
    gap: '10px',
    '& > ul, & .brand .sub': { display: 'none' },
    '& .alerts': { marginLeft: 'auto' },
    '& .meta': { borderLeft: 0, paddingLeft: 0 },
    '& .meta .source': { right: '-48px' },
    '& .mobile-nav': { display: 'block' },
    '& .mobile-nav summary': {
      display: 'grid', placeItems: 'center', listStyle: 'none', cursor: 'pointer',
      width: '44px', height: '44px', marginRight: '-10px',
    },
    '& .mobile-nav summary::-webkit-details-marker': { display: 'none' },
    '& .mobile-nav[open] summary': { color: 'var(--route)' },
    '& .mobile-nav ul': {
      position: 'absolute', right: 0, top: '100%', zIndex: 30, flexDirection: 'column',
      width: 'min(240px, 100%)', background: 'var(--panel)', padding: '6px',
      border: '1px solid var(--rule)', boxShadow: '0 8px 24px var(--route-soft)',
    },
    '& .mobile-nav a': { display: 'block', padding: '14px', minHeight: '44px' },
    '& .mobile-nav a[aria-current]': { boxShadow: 'inset 3px 0 var(--route)', background: 'var(--route-soft)' },
    position: 'relative',
  },
  '@media (max-width: 380px)': {
    '& .brand .mark': { display: 'none' },
    '& .meta': { fontSize: '10px' },
  },
  '@media (max-width: 420px)': {
    gap: '5px',
    '& .brand': { gap: '5px' },
    '& .brand .wordmark': { fontSize: '20px' },
    '& .alerts': { padding: '7px', fontSize: '13px' },
    '& .alerts svg': { display: 'none' },
  },
  '@media (max-width: 365px)': {
    '& .brand .mark': { display: 'inline-flex' },
    '& .brand .wordmark': { display: 'none' },
    '& .brand': { minWidth: '32px', minHeight: '40px' },
  },
})

function Links(handle: Handle<{ current?: NavKey }>) {
  return () => (
    <ul>
      {items.map((item) => (
        <li key={item.key}>
          <a
            href={item.href}
            aria-current={item.key === handle.props.current ? 'page' : undefined}
            data-rmx-prefetch="intent"
          >
            {item.label}
          </a>
        </li>
      ))}
    </ul>
  )
}

export function Nav(handle: Handle<{ current?: NavKey; meta?: RemixNode }>) {
  return () => (
    <nav class="page-nav" aria-label="Site" mix={barStyle}>
      <a class="brand" aria-label="Truflake" href={routes.home.href()}>
        <span class="mark" aria-hidden="true">
          <Snowflake size={20} />
        </span>
        <span class="wordmark">Truflake</span>
        <span class="sub">Revy snow for nerds</span>
      </a>
      <span class="datum" aria-hidden="true">
        51.00°N 118.20°W · 2225M
      </span>
      <Links current={handle.props.current} />
      <a
        class="alerts"
        href={routes.community.alerts.href()}
        aria-current={handle.props.current === 'alerts' ? 'page' : undefined}
      >
        <Snowflake size={15} /> Pow alerts
      </a>
      {handle.props.meta ? <div class="meta">{handle.props.meta}</div> : null}
      <button type="button" id="pick-theme" aria-label="Themes" aria-haspopup="dialog" title="Themes">
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7">
          <path d="M5 20h15a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2h-4M8 19l11-11a2 2 0 0 0 0-3l-2-2a2 2 0 0 0-3 0l-5 5"/>
          <path d="M2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v12.5a3.5 3.5 0 0 1-7 0Z" fill="var(--route)" stroke="var(--route)"/>
          <circle cx="5.5" cy="16" r="1.3" fill="var(--route-ink)" stroke="none"/>
        </svg>
        <span>Themes</span>
      </button>
      <details class="mobile-nav">
        <summary aria-label="Site menu">
          <svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M2 5h20M2 12h20M2 19h20" stroke="currentColor" stroke-width="2" />
          </svg>
        </summary>
        <Links current={handle.props.current} />
      </details>
    </nav>
  )
}
