import { css } from 'remix/component'
import type { Handle, RemixNode } from 'remix/component'

import { routes } from '../routes.ts'
import { Snowflake } from './public/icons.tsx'

export type NavKey = 'home' | 'tv' | 'history' | 'audit' | 'about' | 'feedback' | 'alerts'

const items: Array<{ key: NavKey; label: string; href: string }> = [
  { key: 'home', label: 'Now', href: routes.home.href() },
  { key: 'tv', label: 'TV mode', href: routes.tv.href() },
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
  '@media (max-width: 1320px)': {
    '& .datum': { display: 'none' },
  },
  '@media (max-width: 1100px)': {
    gap: '12px',
    '& .brand .sub': { display: 'none' },
  },
  // Phones: brand and freshness on the first row, the links on their own row below.
  '@media (max-width: 940px)': {
    flexWrap: 'wrap',
    gap: '4px 16px',
    padding: '10px 0 0',
    minHeight: 0,
    '& .brand .sub': { display: 'none' },
    '& .alerts': { marginLeft: 'auto' },
    '& .meta': { borderLeft: 0, paddingLeft: 0 },
    '& ul': { order: 2, width: '100%', justifyContent: 'space-between' },
    '& ul a': { padding: '10px 0', fontSize: 'clamp(10px, 3vw, 11.5px)' },
  },
  '@media (max-width: 380px)': {
    gap: '4px 8px',
    '& .brand': { gap: '5px' },
    '& .brand .wordmark': { fontSize: '20px' },
    '& .alerts': { padding: '7px', fontSize: '13px' },
    '& .alerts svg': { display: 'none' },
  },
})

export function Nav(handle: Handle<{ current?: NavKey; meta?: RemixNode }>) {
  return () => (
    <nav class="page-nav" aria-label="Site" mix={barStyle}>
      <a class="brand" href={routes.home.href()}>
        <span class="mark" aria-hidden="true">
          <Snowflake size={20} />
        </span>
        <span class="wordmark">Truflake</span>
        <span class="sub">Revy snow for nerds</span>
      </a>
      <span class="datum" aria-hidden="true">
        51.00°N 118.20°W · 2225M
      </span>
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
      <a
        class="alerts"
        href={routes.community.alerts.href()}
        aria-current={handle.props.current === 'alerts' ? 'page' : undefined}
      >
        <Snowflake size={15} /> Pow alerts
      </a>
      {handle.props.meta ? <div class="meta">{handle.props.meta}</div> : null}
    </nav>
  )
}
