import { randomUUID } from 'node:crypto'
import { createController } from 'remix/router'
import { assets } from '../assets.ts'
import { maxDays, maxSnow, readRule } from '../ui/public/pow-alert.ts'
import { routes } from '../routes.ts'
import type { AppContext } from '../router.ts'
import {
  checkIdea,
  cleanIdea,
  community,
  digest,
  makeIdea,
  normalize,
  validEmail,
} from '../server/community.ts'
import { loadFeed } from '../server/x-feed.ts'
import { XPage } from './x-page.tsx'
import { loadShell } from './document.tsx'
import { AlertsPage, FeedbackPage } from './community-page.tsx'

const paths = routes.community
const noStore = { 'Cache-Control': 'private, no-store' }
const pageSize = 25
const shell = () => loadShell({ staticPage: true })

async function alertShell() {
  let [layout, scriptEntry] = await Promise.all([
    shell(),
    assets.getScriptEntry('app/actions/public/pow-alerts.ts'),
  ])
  return { ...layout, scriptEntry }
}

function identity(request: Request, path = '/feedback') {
  let cookie = request.headers.get('cookie')?.match(/(?:^|;\s*)tf_vote=([a-f0-9-]{36})(?:;|$)/)?.[1]
  let id = cookie ?? randomUUID()
  let headers = new Headers(noStore)
  let secure = request.url.startsWith('https:') ? '; Secure' : ''
  if (!cookie)
    headers.set(
      'Set-Cookie',
      `tf_vote=${id}; Path=${path}; HttpOnly; SameSite=Lax; Max-Age=31536000${secure}`,
    )
  return { visitor: digest(id), headers }
}

function back(location: string, headers = new Headers(noStore)) {
  headers.set('Location', location)
  return new Response(null, { status: 303, headers })
}

function failure(status: number, message: string) {
  return new Response(message, { status, headers: noStore })
}

async function readForm(request: Request, kind: 'idea' | 'vote' | 'signup') {
  let h = request.headers
  if (
    h.get('origin') !== new URL(request.url).origin ||
    (h.has('sec-fetch-site') && h.get('sec-fetch-site') !== 'same-origin')
  )
    return failure(403, 'Please submit the form from Truflake.')
  if (h.get('content-type')?.split(';')[0] !== 'application/x-www-form-urlencoded')
    return failure(415, 'Invalid form.')
  if (Number(h.get('content-length')) > 4096) return failure(413, 'Form too large.')
  let body = await request.text()
  if (body.length > 4096) return failure(413, 'Form too large.')
  let form = new URLSearchParams(body)
  if (form.get('website')) return failure(400, 'Invalid form.')
  let client = process.env.VERCEL_ENV ? h.get('x-real-ip') : 'local'
  let allowed = await community.allow(kind + ':' + digest(String(client)), kind === 'vote' ? 50 : 6)
  return allowed ? form : failure(429, 'Too many submissions. Please wait a minute and try again.')
}

async function feedback(context: AppContext, error?: string, draft = '') {
  let { visitor, headers } = identity(context.request)
  let params = context.url.searchParams
  let newest = params.get('sort') === 'new'
  let q = params.get('q')?.trim().slice(0, 80) ?? ''
  let search = normalize(q)
  let [layout, board] = await Promise.all([shell(), community.board(visitor)])
  let votes = new Set(board.voted)
  let ideas = Object.values(board.ideas)
    .filter((idea) => !search || normalize(idea.text).includes(search))
    .map((idea) => ({ ...idea, score: board.counts[idea.id] ?? 0, voted: votes.has(idea.id) }))
    .sort((a, b) => (newest ? 0 : b.score - a.score) || b.created.localeCompare(a.created))
  let pages = Math.max(1, Math.ceil(ideas.length / pageSize))
  let index = ideas.findIndex((i) => i.id === params.get('focus'))
  let page =
    index >= 0
      ? Math.floor(index / pageSize) + 1
      : Math.min(pages, Math.max(1, Math.floor(Number(params.get('page'))) || 1))
  let message = params.has('duplicate')
    ? 'That idea is already here. Give it an upvote below.'
    : params.has('posted')
      ? 'Thanks for sharing your idea.'
      : ''
  return context.render(
    <FeedbackPage
      shell={layout}
      error={error}
      draft={draft}
      message={message}
      ideas={ideas.slice((page - 1) * pageSize, page * pageSize)}
      total={ideas.length}
      page={page}
      pages={pages}
      newest={newest}
      q={q}
    />,
    { headers, status: error ? 422 : 200 },
  )
}

function submit(kind: 'idea' | 'vote' | 'signup') {
  return async (context: AppContext) => {
    try {
      let form = await readForm(context.request, kind)
      if (form instanceof Response) return form
      if (kind === 'signup') {
        let email = (form.get('email') ?? '').trim().toLowerCase()
        let rule = readRule(form.get('minimum'), form.get('days'))
        if (!validEmail(email) || !rule || form.get('consent') !== 'yes')
          return context.render(
            <AlertsPage
              shell={await alertShell()}
              rule={rule ?? undefined}
              error={
                rule
                  ? 'Check your email address and confirm you want alerts.'
                  : `Choose 1–${maxSnow} cm over 1–${maxDays} days.`
              }
            />,
            { status: 422, headers: noStore },
          )
        await community.signup({ email, ...rule, requestedAt: new Date().toISOString(), status: 'pending' })
        return back(paths.alerts.href() + `?saved=${rule.minimum}&days=${rule.days}`)
      }
      let { visitor, headers } = identity(context.request)
      if (kind === 'idea') {
        let text = cleanIdea(form.get('idea') ?? '')
        let error = checkIdea(text)
        if (error) return feedback(context, error, text.slice(0, 280))
        let idea = makeIdea(text)
        let posted = await community.post(idea)
        return back(
          paths.feedback.href() + `?${posted ? 'posted' : 'duplicate'}&focus=${idea.id}#${idea.id}`,
          headers,
        )
      }
      let id = form.get('id') ?? ''
      let action = form.get('vote')
      if (!/^i[a-f0-9]{24}$/.test(id) || (action !== 'add' && action !== 'remove'))
        return failure(400, 'Invalid vote.')
      if (!(await community.vote(id, visitor, action === 'add')))
        return failure(404, 'This idea is no longer available.')
      let params = new URLSearchParams({ focus: id })
      if (form.get('sort') === 'new') params.set('sort', 'new')
      if (form.get('q')) params.set('q', form.get('q')!.slice(0, 80))
      return back(paths.feedback.href() + '?' + params + '#' + id, headers)
    } catch {
      return failure(503, 'We couldn’t save that just now. Go back and try again in a moment.')
    }
  }
}

export default createController(paths, {
  actions: {
    async x(context) {
      let { visitor, headers } = identity(context.request, '/x')
      headers.set('X-Robots-Tag', 'noindex, nofollow')
      let [layout, scriptEntry, feed] = await Promise.all([
        shell(),
        assets.getScriptEntry('app/actions/public/x-ratings.ts'),
        loadFeed(community, visitor).catch(error => {
          console.error('Draft feed unavailable', error)
          return null
        }),
      ])
      return context.render(<XPage shell={{ ...layout, scriptEntry }} feed={feed} />,
        { headers, status: feed ? 200 : 503 })
    },
    async rateDraft({ request }) {
      try {
        let form = await readForm(request, 'vote')
        if (form instanceof Response) return form
        let date = form.get('date') ?? ''
        let vote = form.get('vote')
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || (vote !== '1' && vote !== '-1' && vote !== '0'))
          return failure(400, 'Invalid rating.')
        let { visitor, headers } = identity(request, '/x')
        if (!(await community.rate(date, visitor, vote === '1' ? 1 : vote === '-1' ? -1 : 0)))
          return failure(404, 'Draft not found.')
        if (request.headers.get('accept') === 'application/json')
          return new Response(null, { status: 204, headers })
        return back(paths.x.href() + '#draft-' + date, headers)
      } catch {
        return failure(503, 'Couldn’t save your rating. Please try again.')
      }
    },
    feedback: (context) => feedback(context),
    suggest: submit('idea'),
    vote: submit('vote'),
    signup: submit('signup'),
    async alerts(context) {
      let params = context.url.searchParams
      let rule = readRule(params.get('saved'), params.get('days') ?? '1')
      return context.render(
        <AlertsPage
          shell={rule ? await shell() : await alertShell()}
          rule={rule ?? undefined}
          saved={!!rule}
        />,
        { headers: noStore },
      )
    },
  },
})
