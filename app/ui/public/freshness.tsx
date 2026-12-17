import { clientEntry, css, ref } from 'remix/component'
import type { Handle } from 'remix/component'

import { formatDateTime, formatTime } from './format.ts'

const style = css({
  position: 'relative',
  '& summary': {
    display: 'flex',
    alignItems: 'center',
    gap: '7px',
    cursor: 'pointer',
    listStyle: 'none',
    minHeight: '40px',
    color: 'var(--ink)',
  },
  '& summary::-webkit-details-marker': { display: 'none' },
  '& summary:hover, &[open] summary': { color: 'var(--route)' },
  '& .source': {
    position: 'absolute',
    right: 0,
    top: '100%',
    zIndex: 20,
    padding: '16px',
    width: 'min(310px, 100vw - 32px)',
    whiteSpace: 'normal',
    font: '14px/1.5 var(--font)',
    color: 'var(--ink-2)',
    letterSpacing: 0,
  },
  '& b': { display: 'block', color: 'var(--ink)', fontWeight: 600, marginBottom: '6px' },
  '& p': { marginBottom: '8px' },
})

export interface FreshnessProps {
  source: string
  changedAt: string
  issuedAt: string | null
  fetchedAt: string
}

export const Freshness = clientEntry(import.meta.url, function Freshness(handle: Handle<FreshnessProps>) {
  let details: HTMLDetailsElement | undefined
  handle.queueTask(() => {
    if (handle.signal.aborted) return
    let { signal } = handle
    document.addEventListener(
      'pointerdown',
      (event) => {
        if (details?.open && !event.composedPath().includes(details)) details.open = false
      },
      { signal },
    )
    document.addEventListener(
      'keydown',
      (event) => {
        if (event.key === 'Escape' && details?.open) {
          details.open = false
          details.querySelector('summary')?.focus()
        }
      },
      { signal },
    )
    let reload = setInterval(() => {
      if (document.visibilityState === 'visible') handle.frames.top.reload()
    }, 600_000)
    handle.signal.addEventListener('abort', () => clearInterval(reload))
  })

  return () => {
    let { changedAt, issuedAt, fetchedAt, source } = handle.props
    let time = formatTime(issuedAt ?? fetchedAt)
    return (
      <details mix={[style, ref((node) => (details = node))]}>
        <summary
          aria-label={`${issuedAt ? 'Forecast issued' : 'Report checked'} at ${time} · Show forecast details`}
        >
          {time}
        </summary>
        <div class="panel source">
          <b>Forecast · Revelstoke time</b>
          <p>
            {issuedAt
              ? `Environment Canada issued the forecast on ${formatDateTime(issuedAt)}`
              : 'The resort didn’t list a forecast issue time. The clock shows our last check.'}
          </p>
          <p>Resort figures last changed on {formatDateTime(changedAt)}</p>
          <p>Truflake checks every 10 minutes. Last check at {formatTime(fetchedAt)}</p>
          <a href={source}>Revelstoke Mountain Resort snow report ↗</a>
        </div>
      </details>
    )
  }
})
