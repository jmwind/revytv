import { css } from 'remix/component'
import type { Handle, RemixNode } from 'remix/component'

import { routes } from '../routes.ts'
import { Snowflake } from './public/icons.tsx'

export type NavKey = 'home' | 'tv' | 'history' | 'calendar' | 'about'

const items: Array<{ key: NavKey; label: string; href: string }> = [
  { key: 'home', label: 'Now', href: routes.home.href() },
  { key: 'tv', label: 'TV', href: routes.tv.href() },
  { key: 'history', label: 'Seasons', href: routes.history.href() },
  { key: 'calendar', label: 'Calendar', href: routes.calendar.href() },
  { key: 'about', label: 'About', href: routes.about.href() },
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
    color: 'var(--signal)',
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
    boxShadow: 'inset 0 -2px 0 var(--signal)',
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
  '& .meta::before': {
    content: '""',
    width: '6px',
    height: '6px',
    borderRadius: '50%',
    background: 'var(--up)',
    flexShrink: 0,
  },
  '@media (max-width: 1080px)': {
    '& .datum': { display: 'none' },
  },
  // Phones: brand and freshness on the first row, the links on their own row below.
  '@media (max-width: 680px)': {
    flexWrap: 'wrap',
    gap: '4px 16px',
    padding: '10px 0 0',
    minHeight: 0,
    '& .brand .sub': { display: 'none' },
    '& .meta': { marginLeft: 'auto', order: 1, borderLeft: 0, paddingLeft: 0 },
    '& ul': { order: 2, marginLeft: '-10px', width: 'calc(100% + 20px)', overflowX: 'auto', padding: '0 10px' },
  },
})

export function Nav(handle: Handle<{ current: NavKey; meta?: RemixNode }>) {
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
      {handle.props.meta ? <span class="meta">{handle.props.meta}</span> : null}
    </nav>
  )
}
