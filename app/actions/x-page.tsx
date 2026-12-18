import { css, type Handle } from 'remix/component'
import { routes } from '../routes.ts'
import type { Draft, Rating, loadFeed } from '../server/x-feed.ts'
import { Nav } from '../ui/nav.tsx'
import { Document, type Shell } from './document.tsx'

const style = css({
  display: 'grid',
  gridTemplateColumns: 'minmax(270px, 1fr) minmax(0, 2fr)',
  gap: 'clamp(36px, 6vw, 92px)',
  width: 'min(100%, 1070px)',
  margin: 'clamp(40px, 5vw, 72px) auto 0',
  alignItems: 'start',
  '& header': { position: 'sticky', top: '32px' },
  '& .eyebrow, & h2, & time, & small': {
    font: '500 11px/1.5 var(--font-mono)', letterSpacing: '0.06em', textTransform: 'uppercase',
  },
  '& .eyebrow': { color: 'var(--route)' },
  '& h1': { font: '400 clamp(46px, 5vw, 64px)/0.96 var(--font-serif)', letterSpacing: '-0.03em', margin: '22px 0 14px' },
  '& h1 em': { color: 'var(--route)', display: 'block' },
  '& header p': { fontSize: '17px', maxWidth: '34ch', color: 'var(--ink-2)' },
  '& .miss': { display: 'inline-block', marginTop: '18px', fontWeight: 600, color: 'var(--down)' },
  '& article:target': { boxShadow: 'inset 3px 0 var(--route)', background: 'var(--route-soft)' },
  '& header svg': { color: 'var(--route)', width: '100%', margin: '22px 0 14px' },
  '& header small': { color: 'var(--ink-2)', fontSize: '10px' },
  '& section': { borderTop: '2px solid var(--route)', background: 'var(--panel)' },
  '& article, & .empty': { padding: '24px 28px 18px', borderBottom: '1px solid var(--rule)', scrollMargin: '12px' },
  '& .byline, & form': { display: 'flex', alignItems: 'center', gap: '8px' },
  '& h2': { color: 'var(--route)' },
  '& time, & form a': { marginLeft: 'auto', color: 'var(--ink-2)' },
  '& article p': { margin: '12px 0 16px', font: '400 20px/1.42 var(--font)' },
  '& form a': { fontSize: '14px', textUnderlineOffset: '4px', textDecorationColor: 'var(--rule)' },
  '& form a:hover': { color: 'var(--route)', textDecorationColor: 'currentColor' },
  '& form span': { fontSize: '13px', color: 'var(--ink-2)', marginLeft: '4px' },
  '& button': {
    cursor: 'pointer', display: 'grid', placeItems: 'center', width: '46px', height: '44px',
    background: 'transparent', border: '1px solid var(--rule)', borderRadius: 'var(--radius-m)',
    color: 'var(--ink-2)', transition: 'background 150ms var(--ease-out), color 150ms var(--ease-out)',
  },
  '& button:hover': { background: 'var(--panel-2)', color: 'var(--ink)' },
  '& button[aria-pressed=true]': { background: 'var(--route)', borderColor: 'var(--route)', color: 'var(--route-ink)' },
  '& button[data-vote="-1"] svg': { transform: 'rotate(180deg)' },
  '& form[aria-busy] button': { cursor: 'wait' },
  '@media (max-width: 800px)': {
    display: 'block', maxWidth: '620px', marginTop: '28px',
    '& header': { position: 'relative', top: 0, marginBottom: '22px' },
    '& .miss': { marginTop: '10px' },
    '& header svg, & header small': { display: 'none' },
    '& h1': { fontSize: 'clamp(32px, 9.8vw, 48px)', margin: '14px 0 8px' },
    '& h1 em': { display: 'inline' },
    '& header p': { fontSize: '15px', maxWidth: '54ch' },
    '& article': { padding: '18px 16px 14px' },
    '& article p': { fontSize: '17px', margin: '10px 0 12px' },
    '& time, & h2': { fontSize: '10px' },
    '& form span': { fontSize: '12px' },
    '& form a': { fontSize: '13px', whiteSpace: 'nowrap' },
  },
})

function Chairlift() {
  return () => (
    <svg viewBox="0 0 320 164" fill="none" stroke="currentColor" aria-hidden="true" stroke-linejoin="round">
      <path fill="var(--route-soft)" stroke="none" d="M0 129l38-22 9 3 24-21 21 12 11-3 40 30 27-14 17 6 44-30 18 9 21-17 50 42v36H0Z"/>
      <path d="M0 129l38-22 9 3 24-21 21 12 11-3 40 30 27-14 17 6 44-30 18 9 21-17 50 42M0 159h320"/>
      <path opacity=".55" d="M71 89l-9 18 5-1-29 32m65-40-8 12 5 1-12 17m55 0 22 17m22-25-18 11m62-41-5 13 3 3-23 22m64-46-8 21-5 2-20 27M0 140l23-6 25 6 19-5 11 5 20-5 64 24m44 0 55-23 14 2 45-17"/>
      <g stroke-width="1.75">
        <path d="M0 84Q164 56 320 2"/>
        <g id="chair">
          <path stroke-width="4" d="M179 40l15-5"/>
          <path d="M187 38v11l-7 9v8l-20 7v21q0 7 7 7h39q6 0 6-7V73l-25-7h-7"/>
          <path fill="currentColor" d="M165 95h42v4h-42zM165 81h8v10h-8zM176 81h8v10h-8zM187 81h8v10h-8zM198 81h8v10h-8z"/>
          <path d="M160 85h52m-43 16 4 10h6m11-10 4 10h6"/>
        </g>
        <use href="#chair" transform="translate(-61 45) scale(.68)"/>
      </g>
    </svg>
  )
}

const stamp = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

function draftRow(draft: Draft, rating: Rating) {
  let { date, topic, text, voice } = draft
  let label = stamp.format(new Date(date))
  let audit = routes.audit.href() + `?year=${date.slice(0, 4)}&month=${date.slice(5, 7)}&date=${date}`
  return (
    <article key={date} id={'draft-' + date}>
      <div class="byline">
        <h2>{topic}</h2>
        <time dateTime={date}>{label}</time>
      </div>
      <p>{text}</p>
      <form action={routes.community.rateDraft.href()} method="post" data-rating={date} aria-label={'Rate the ' + label + ' draft'}>
        <input type="hidden" name="date" value={date} />
        {[1, -1].map(vote => {
          let title = vote === 1 ? 'Thumbs up' : 'Thumbs down'
          return (
            <button key={vote} type="submit" name="vote" value={String(rating === vote ? 0 : vote)}
              data-vote={vote} title={title} aria-label={title + ' for ' + label} aria-pressed={rating === vote}>
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                stroke-width="1.75" stroke-linejoin="round" aria-hidden="true">
                <path d="M3 10h4v11H3zM7 11c4-3 5-6 5-9 3 0 4 2 3 7h5a2 2 0 0 1 2 2.4l-1.7 7.5Q20 21 18 21H7"/>
              </svg>
            </button>
          )
        })}
        <span role="status">{voice}</span>
        <a href={audit} aria-label={'Check the snow figures for ' + label}>View audit ↗</a>
      </form>
    </article>
  )
}

export function XPage(handle: Handle<{ shell: Shell; feed: Awaited<ReturnType<typeof loadFeed>> | null }>) {
  return () => {
    let { shell, feed } = handle.props
    let shortfall = (d: Draft) => (d.forecast ?? 0) - d.actual
    let miss = feed?.drafts.filter(d => shortfall(d) >= 5).sort((a, b) => shortfall(b) - shortfall(a))[0]
    return (
      <Document shell={shell} path="/x" title="Chairlift shit talk · Truflake" head={<meta name="robots" content="noindex,nofollow" />}>
        <div class="page">
          <Nav />
          <main mix={style}>
            <header>
              <div class="eyebrow">X drafts · Unlisted preview</div>
              <h1>Chairlift <em>shit talk</em></h1>
              <p>One ski bum with a spreadsheet. Vote on the daily drafts to shape his next rant. Nothing goes live on X.</p>
              {miss ? (
                <a class="miss" href={'#draft-' + miss.date}>
                  Biggest whiff · {shortfall(miss)} cm short ↓
                </a>
              ) : null}
              <Chairlift />
              <small>Revelstoke, BC · 14-day window</small>
            </header>
            <section aria-label="Daily drafts by snow report date">
              {!feed ? <p class="empty">Couldn’t load the drafts. <a href="/x">Try again</a>.</p>
                : feed.drafts.length ? feed.drafts.map(draft => draftRow(draft, feed.ratings[draft.date] ?? 0))
                : <p class="empty">Waiting for a complete snow report. Missing days are skipped.</p>}
            </section>
          </main>
        </div>
      </Document>
    )
  }
}
