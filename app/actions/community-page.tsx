import { css, type Handle } from 'remix/component'
import { routes } from '../routes.ts'
import type { Idea } from '../server/community.ts'
import { Nav } from '../ui/nav.tsx'
import { Snowflake } from '../ui/public/icons.tsx'
import { Document, type Shell } from './document.tsx'

const paths = routes.community
const layout = css({
  width: 'min(100%, 1000px)',
  margin: 'clamp(32px, 6vw, 88px) auto 0',
  '& h1, & h2': { fontFamily: 'var(--font-serif)', fontWeight: 400, lineHeight: 1.1 },
  '& h1': { fontSize: 'clamp(38px, 5vw, 52px)', letterSpacing: '-0.03em' },
  '& h2': { fontSize: '24px' },
  '& .lead': { fontSize: '17px', color: 'var(--ink-2)', marginTop: '6px', maxWidth: '62ch' },
  '& .columns': {
    display: 'grid',
    gridTemplateColumns: 'minmax(300px, 2fr) minmax(0, 3fr)',
    gap: 'clamp(24px,4vw,56px)',
    alignItems: 'start',
    marginTop: '32px',
  },
  '& .stack': { display: 'grid', gap: '16px', padding: 'clamp(16px,2vw,24px)' },
  '& .small': { fontSize: '14px', color: 'var(--ink-2)' },
  '& .label': { fontSize: '15px', fontWeight: 600, display: 'block', marginBottom: '8px' },
  '& input, & textarea': { accentColor: 'var(--route)' },
  '& input[type="email"], & input[type="search"], & textarea': {
    font: '16px/1.45 var(--font)',
    color: 'var(--ink)',
    background: 'var(--paper)',
    width: '100%',
    minWidth: 0,
    padding: '10px 12px',
    border: '1px solid var(--rule)',
    borderRadius: 'var(--radius-s)',
    display: 'block',
  },
  '& textarea': { resize: 'vertical', minHeight: '108px' },
  '& button': {
    cursor: 'pointer',
    border: '1px solid var(--rule)',
    borderRadius: 'var(--radius-s)',
    background: 'var(--panel)',
    fontWeight: 600,
    minHeight: '44px',
    padding: '8px 14px',
    color: 'var(--route)',
  },
  '& button:hover': { borderColor: 'var(--route)' },
  '& .primary': {
    background: 'var(--route)',
    color: 'var(--route-ink)',
    borderColor: 'var(--route)',
    fontSize: '16px',
  },
  '& .primary:hover': { background: 'var(--ink)' },
  '& .error': { color: 'var(--down)' },
  '& .success': { color: 'var(--up)', fontWeight: 600 },
  '& .caps': {
    font: '11px/1.5 var(--font-mono)',
    textTransform: 'uppercase',
    letterSpacing: '.06em',
    color: 'var(--ink-2)',
  },
  '& .row': { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' },
  '@media (max-width: 760px)': {
    '& .columns': { gridTemplateColumns: 'minmax(0,1fr)', marginTop: '22px' },
  },
})

const board = css({
  '& .heading': { borderBottom: '1px solid var(--rule-strong)', paddingBottom: '12px', flexWrap: 'wrap' },
  '& .sort': { display: 'flex', gap: '16px', fontWeight: 500 },
  '& .sort a': { textDecoration: 'none', padding: '6px 0', color: 'var(--ink-2)' },
  '& .sort a[aria-current]': { boxShadow: 'inset 0 -2px var(--route)', color: 'var(--route)' },
  '& .search': { margin: '14px 0' },
  '& article': {
    display: 'flex',
    alignItems: 'center',
    gap: '18px',
    padding: '18px 10px',
    borderBottom: '1px solid var(--rule)',
    fontSize: '17px',
    scrollMarginTop: '80px',
  },
  '& article:target': { background: 'var(--route-soft)' },
  '& time': { display: 'block', marginTop: '6px' },
  '& button.vote': {
    display: 'grid',
    justifyItems: 'center',
    padding: '6px',
    width: '56px',
    fontFamily: 'var(--font-cond)',
    fontSize: '19px',
  },
  '& button[aria-pressed="true"]': { background: 'var(--route)', color: 'var(--route-ink)' },
  '& .empty': {
    textAlign: 'center',
    padding: '40px 14px',
    display: 'grid',
    justifyItems: 'center',
    gap: '10px',
    borderBottom: '1px solid var(--rule)',
  },
  '& .empty svg': { color: 'var(--route)' },
  '& .pagination': { marginTop: '16px' },
})

interface FeedbackProps {
  shell: Shell
  ideas: Array<Idea & { score: number; voted: boolean }>
  q: string
  newest: boolean
  page: number
  pages: number
  total: number
  draft: string
  error?: string
  message: string
}

const ideaDate = new Intl.DateTimeFormat('en-CA', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'America/Vancouver',
})

export function FeedbackPage(handle: Handle<FeedbackProps>) {
  return () => {
    let { shell, ideas, q, newest, page, pages, total, draft, error, message } = handle.props
    let link = (recent: boolean, n = 1) => {
      let params = new URLSearchParams()
      if (q) params.set('q', q)
      if (recent) params.set('sort', 'new')
      if (n > 1) params.set('page', String(n))
      return paths.feedback.href() + (params.size ? '?' + params : '') + '#ideas'
    }
    return (
      <Document shell={shell} path={paths.feedback.href()} title="Feedback · Truflake">
        <div class="page">
          <Nav current="feedback" />
          <main mix={layout}>
            <h1>Feedback</h1>
            <p class="lead">
              What would make Truflake more useful on a ski day? Share an idea or upvote one you’d use.
            </p>
            <div class="columns">
              <form method="post" action={paths.suggest.href()} class="panel stack">
                <h2>
                  <label for="idea">Share an idea</label>
                </h2>
                <input type="text" name="website" hidden autoComplete="off" />
                <textarea
                  id="idea"
                  name="idea"
                  required
                  minLength={8}
                  maxLength={280}
                  rows={4}
                  placeholder="I’d love to see…"
                  aria-describedby="guidelines"
                  value={draft}
                />
                <p class="small" id="guidelines">
                  Public and anonymous. Keep it friendly and skip links or personal details. Up to 280
                  characters.
                </p>
                {error ? (
                  <p class="error" role="alert">
                    {error}
                  </p>
                ) : null}
                <button class="primary" type="submit">
                  Post idea
                </button>
              </form>
              <section id="ideas" mix={board}>
                <div class="heading row">
                  <h2>
                    {q ? 'Results' : 'Ideas'} <span class="caps">({total})</span>
                  </h2>
                  <div class="sort">
                    <a href={link(false)} aria-current={!newest ? 'page' : undefined}>
                      Top voted
                    </a>
                    <a href={link(true)} aria-current={newest ? 'page' : undefined}>
                      Newest
                    </a>
                  </div>
                </div>
                {total || q ? (
                  <form
                    class="row search"
                    action={paths.feedback.href() + '#ideas'}
                    method="get"
                    role="search"
                  >
                    {newest ? <input type="hidden" name="sort" value="new" /> : null}
                    <input
                      type="search"
                      name="q"
                      value={q}
                      aria-label="Search ideas"
                      placeholder="Find an existing idea"
                      maxLength={80}
                    />
                    <button>Search</button>
                    {q ? <a href={paths.feedback.href() + '#ideas'}>Clear</a> : null}
                  </form>
                ) : null}
                {!total ? (
                  <div class="empty">
                    <Snowflake size={32} />
                    <h2>{q ? 'No matching ideas' : 'First tracks?'}</h2>
                    <p class="small">
                      {q ? 'Try a shorter search or post a new idea.' : 'Be the first to suggest a change.'}
                    </p>
                  </div>
                ) : null}
                {message ? (
                  <p role="status" class="success">
                    {message}
                  </p>
                ) : null}
                {ideas.map(({ id, text, created, score, voted }) => (
                  <article key={id} id={id}>
                    <form action={paths.vote.href()} method="post">
                      <input type="hidden" name="id" value={id} />
                      <input type="hidden" name="sort" value={newest ? 'new' : 'top'} />
                      <input type="hidden" name="q" value={q} />
                      <button
                        class="vote"
                        name="vote"
                        value={voted ? 'remove' : 'add'}
                        aria-pressed={voted}
                        aria-label={`${voted ? 'Undo upvote' : 'Upvote'} · ${score} votes · ${text}`}
                        title={voted ? 'Undo upvote' : 'Upvote'}
                      >
                        <svg width="16" height="10" viewBox="0 0 16 10" aria-hidden="true">
                          <path d="M2 8L8 2L14 8" stroke="currentColor" stroke-width="2" fill="none" />
                        </svg>
                        {score}
                      </button>
                    </form>
                    <div>
                      <p>{text}</p>
                      <time class="caps" dateTime={created}>
                        {ideaDate.format(new Date(created))}
                        {voted ? ' · Upvoted' : ''}
                      </time>
                    </div>
                  </article>
                ))}
                {pages > 1 ? (
                  <div class="row pagination">
                    {page > 1 ? <a href={link(newest, page - 1)}>← Previous</a> : null}
                    <span>
                      Page {page} of {pages}
                    </span>
                    {page < pages ? <a href={link(newest, page + 1)}>Next →</a> : null}
                  </div>
                ) : null}
              </section>
            </div>
          </main>
        </div>
      </Document>
    )
  }
}

const alerts = css({
  '& fieldset': { border: 0, margin: 0, padding: 0, minWidth: 0 },
  '& .choice': {
    display: 'flex',
    gap: '6px',
    minHeight: '44px',
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
    cursor: 'pointer',
    border: '1px solid var(--rule)',
    borderRadius: 'var(--radius-s)',
    fontWeight: 600,
  },
  '& .choice:has(:checked)': {
    background: 'var(--route-soft)',
    color: 'var(--route)',
    borderColor: 'var(--route)',
  },
  '& input': { margin: 0 },
  '& .consent': { display: 'flex', gap: '10px', alignItems: 'start' },
  '& .consent input': { flexShrink: 0, width: '17px', height: '17px', marginTop: '2px' },
  '& .example[hidden]': { display: 'none' },
  '&:has(input[value="10"]:checked) .snow20, &:has(input[value="30"]:checked) .snow20': { display: 'none' },
  '&:has(input[value="10"]:checked) .example.snow10, &:has(input[value="30"]:checked) .example.snow30': {
    display: 'grid',
  },
  '& .sample': { overflow: 'hidden' },
  '& .mast': { background: 'var(--route-soft)', color: 'var(--route)', padding: '20px 24px 0' },
  '& .mast .caps': { color: 'inherit' },
  '& .ridge': { width: 'calc(100% + 48px)', maxWidth: 'none', margin: '0 -24px', height: 'auto' },
  '& .example': { display: 'grid', gap: '16px' },
  '& .amount': { fontFamily: 'var(--font-cond)', fontSize: '56px', fontWeight: 600, lineHeight: 1 },
  '& .change': { color: 'var(--up)', fontWeight: 600, fontSize: '16px' },
  '& .details': { borderTop: '1px solid var(--rule)', paddingTop: '12px', flexWrap: 'wrap' },
})

export function AlertsPage(handle: Handle<{ shell: Shell; error?: string; saved?: number }>) {
  return () => {
    let { shell, error, saved } = handle.props
    return (
      <Document shell={shell} path={paths.alerts.href()} title="Pow alerts · Truflake">
        <div class="page" mix={alerts}>
          <Nav current="alerts" />
          <main mix={layout}>
            <h1>Pow alerts</h1>
            <p class="lead">
              How much snow would get you out of bed? Pick a threshold for tomorrow’s alpine forecast at
              Revelstoke.
            </p>
            <div class="columns">
              {saved ? (
                <section class="panel stack" role="status">
                  <h2>Signup received</h2>
                  <p>
                    We’re collecting requests for Pow alerts. We’ll ask you to confirm your email before
                    alerts start.
                  </p>
                  <a href={routes.home.href() + '#forecast'}>Check the alpine forecast →</a>
                </section>
              ) : (
                <form class="panel stack" action={paths.signup.href()} method="post">
                  <h2>Join the early list</h2>
                  <p class="small">
                    Email delivery hasn’t started yet. We’ll ask you to confirm your address before sending
                    alerts.
                  </p>
                  <input type="text" name="website" hidden autoComplete="off" />
                  <fieldset>
                    <legend class="label">Alert me at</legend>
                    <div class="row">
                      {[10, 20, 30].map((n) => (
                        <label class="choice" key={n}>
                          <input type="radio" name="minimum" value={String(n)} checked={n === 20} />
                          {n}+ cm
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <label>
                    <span class="label">Email address</span>
                    <input
                      type="email"
                      name="email"
                      autoComplete="email"
                      required
                      maxLength={254}
                      placeholder="you@example.com"
                    />
                  </label>
                  <label class="consent">
                    <input type="checkbox" name="consent" value="yes" required />
                    Email me when the forecast hits my threshold, at most once a day.
                  </label>
                  {error ? (
                    <p role="alert" class="error">
                      {error}
                    </p>
                  ) : null}
                  <button class="primary">Sign up for Pow alerts</button>
                </form>
              )}
              <section class="panel sample" aria-label="Example alert">
                <div class="mast">
                  <div class="row caps">
                    <Snowflake size={26} /> Sample email · Example forecast
                  </div>
                  <svg viewBox="0 0 500 112" class="ridge" aria-hidden="true" fill="currentColor">
                    <path
                      opacity=".18"
                      d="M0 76L43 46L60 54L102 22L142 57L178 44L207 66L290 30L338 67L398 29L441 53L476 24L500 38V112H0Z"
                    />
                    <path
                      opacity=".32"
                      d="M0 50L54 80L87 51L118 67L136 55L163 76L210 41L246 57L284 22L316 49L350 27L402 78L435 67L500 86V112H0Z"
                    />
                    <path d="M0 90L28 77L101 100L148 81L176 87L222 51L238 55L282 10L298 36L306 33L341 71L360 67L398 91L458 56L500 74V112H0Z" />
                    <path
                      fill="var(--panel)"
                      d="M202 76L223 54L239 58L281 15L273 36L283 32L251 73L260 50L234 67L230 61ZM286 22L297 40L306 37L329 63L301 48L304 58Z"
                    />
                  </svg>
                </div>
                <div class="stack">
                  <h2>Tomorrow at Revelstoke</h2>
                  {[10, 20, 30].map((n) => (
                    <div key={n} hidden={n !== (saved || 20)} class={`example snow${n}`}>
                      <div class="row">
                        <span class="amount">{n + 4} cm</span>
                        <span class="change">↑ 8 cm since yesterday</span>
                      </div>
                      <p class="small">
                        Yesterday’s forecast called for {n - 4} cm. The latest update puts tomorrow above the{' '}
                        {n} cm mark.
                      </p>
                    </div>
                  ))}
                  <div class="row details">
                    <span>
                      Freezing level <b>900 m</b>
                    </span>
                    <a href={routes.home.href() + '#forecast'}>See live forecast →</a>
                  </div>
                </div>
              </section>
            </div>
          </main>
        </div>
      </Document>
    )
  }
}
