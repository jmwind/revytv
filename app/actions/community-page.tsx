import { css, unsafeHTML, type Handle } from 'remix/component'
import { routes } from '../routes.ts'
import type { Idea } from '../server/community.ts'
import {
  defaultRule,
  exampleForecast,
  maxDays,
  maxSnow,
  powEmail,
  ruleLabel,
  type PowRule,
} from '../ui/public/pow-alert.ts'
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
  '& main': { marginTop: 'clamp(24px, 3vw, 44px)' },
  '& .columns': { marginTop: '22px', gap: 'clamp(22px, 3vw, 40px)' },
  '& .pair': { display: 'grid', gridTemplateColumns: '1fr 1.15fr', gap: '12px' },
  '& .pair label': { minWidth: 0 },
  '& .pair input, & select': {
    width: '100%',
    color: 'var(--ink)',
    background: 'var(--paper)',
    font: '600 20px var(--font)',
    height: '48px',
    padding: '0 9px',
    border: '1px solid var(--rule)',
    borderRadius: 'var(--radius-s)',
  },
  '& .units': { position: 'relative', display: 'block' },
  '& .units input': { paddingRight: '38px', appearance: 'textfield' },
  '& .units input::-webkit-inner-spin-button': { appearance: 'none' },
  '& .units b': { position: 'absolute', right: '12px', top: '12px', color: 'var(--ink-2)', fontWeight: 600 },
  '& .rule': { borderLeft: '3px solid var(--route)', padding: '10px 14px', background: 'var(--route-soft)' },
  '& .rule strong': {
    display: 'block',
    color: 'var(--route)',
    fontSize: '17px',
    fontWeight: 600,
    marginBottom: '4px',
  },
  '& .consent': { display: 'flex', gap: '10px', alignItems: 'start' },
  '& .consent input': { flexShrink: 0, width: '17px', height: '17px', margin: '2px 0 0' },
  '& .sample': {
    border: '1px dashed var(--route)',
    padding: '10px',
    borderRadius: 'var(--radius-m)',
    background: 'var(--route-soft)',
  },
  '& .notice': {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '4px 10px',
    flexWrap: 'wrap',
    padding: '10px 15px',
    margin: '-10px -10px 10px',
    background: 'var(--route)',
    color: 'var(--route-ink)',
  },
  '& .notice h2': { font: '600 19px var(--font)' },
  '& .email': { background: 'var(--panel)' },
  '& .mast': { position: 'relative', color: 'var(--route)', background: 'var(--route-soft)' },
  '& .brandline': {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    position: 'absolute',
    left: '14px',
    top: '10px',
    font: '500 18px var(--font-serif)',
  },
  '& .ridge': { width: '100%', height: '80px', paddingTop: '10px' },
  '& #pow-message': { padding: '16px clamp(12px,2vw,22px)' },
  '& .preview-link': { display: 'none' },
  '@media (scripting: none)': { '& #pow-rule': { display: 'none' } },
  '@media (max-width:760px)': {
    '& .preview-link': { display: 'block', fontWeight: 600 },
    '& .notice': { flexDirection: 'column', alignItems: 'start' },
    '& .ridge': { height: '74px', paddingTop: '24px' },
  },
})

export function AlertsPage(
  handle: Handle<{ shell: Shell; error?: string; saved?: boolean; rule?: PowRule }>,
) {
  return () => {
    let { shell, error, saved, rule = defaultRule } = handle.props
    return (
      <Document shell={shell} path={paths.alerts.href()} title="Pow alerts · Truflake">
        <div class="page" mix={alerts}>
          <Nav current="alerts" />
          <main mix={layout}>
            <h1>Pow alerts</h1>
            <p class="lead">Get an email when Revelstoke’s alpine forecast reaches your snow total.</p>
            <div class="columns">
              {saved ? (
                <section class="panel stack" role="status">
                  <h2>Signup received</h2>
                  <p class="rule">
                    Your request<strong>{ruleLabel(rule)}</strong>Starting tomorrow in Revelstoke.
                  </p>
                  <p>
                    We’ll ask you to confirm your email before alerts start. Repeat signups keep your original
                    settings.
                  </p>
                  <a href={routes.home.href() + '#forecast'}>Check the alpine forecast →</a>
                </section>
              ) : (
                <form id="pow-signup" class="panel stack" action={paths.signup.href()} method="post">
                  <h2>Your snow alert</h2>
                  <input type="text" name="website" hidden autoComplete="off" />
                  <div class="pair">
                    <label>
                      <span class="label">At least</span>
                      <span class="units">
                        <input
                          name="minimum"
                          aria-label="Minimum snowfall in centimetres"
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={maxSnow}
                          step={1}
                          value={String(rule.minimum)}
                          required
                        />
                        <b>cm</b>
                      </span>
                    </label>
                    <label>
                      <span class="label">Over the next</span>
                      <select name="days" required>
                        {Array.from({ length: maxDays }, (_, i) => i + 1).map((n) => (
                          <option key={n} value={String(n)} selected={rule.days === n}>
                            {n} {n === 1 ? 'day' : 'days'}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div class="rule">
                    <strong id="pow-rule" aria-live="polite">
                      {ruleLabel(rule)}
                    </strong>
                    <p>We add up the snow for all selected days, starting tomorrow in Revelstoke.</p>
                  </div>
                  <a class="preview-link" href="#preview">
                    See a sample email ↓
                  </a>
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
                    Email me when the forecast reaches this total, at most once a day.
                  </label>
                  {error ? (
                    <p role="alert" class="error">
                      {error}
                    </p>
                  ) : null}
                  <button class="primary">Join the early list</button>
                  <p class="small">
                    Delivery hasn’t started yet. We’ll ask you to confirm your address before sending alerts.
                  </p>
                </form>
              )}
              <section id="preview" class="sample" aria-labelledby="preview-title">
                <div class="notice">
                  <h2 id="preview-title">Email preview</h2>
                  <span>Fictional forecast · Sample data</span>
                </div>
                <div class="email">
                  <div class="mast">
                    <div class="brandline">
                      <Snowflake size={19} />
                      Truflake
                    </div>
                    <svg
                      viewBox="0 0 500 112"
                      class="ridge"
                      preserveAspectRatio="none"
                      aria-hidden="true"
                      fill="currentColor"
                    >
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
                  <div id="pow-message" innerHTML={unsafeHTML(powEmail(rule, exampleForecast(rule), true))} />
                </div>
              </section>
            </div>
          </main>
        </div>
      </Document>
    )
  }
}
