import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as assert from 'remix/assert'
import { describe, it } from 'remix/test'
import { checkIdea, cleanIdea, localCommunity, makeIdea, validEmail } from '../app/server/community.ts'
import { WEBCAMS } from '../app/ui/public/webcams.tsx'
import { router } from '../app/router.ts'

describe('Community pages', () => {
  it('uses Top of Stoke for the existing Outpost feed', () => {
    let cam = WEBCAMS.find((cam) => cam.id === 'kpmc')
    assert.equal(cam?.name, 'Top of Stoke')
    assert.ok(cam?.url.includes('KPMC'))
  })

  it('keeps useful ski feedback and rejects contact details, spam, markup and disguised profanity', () => {
    for (let text of [
      'I wish it showed Rogers Pass.',
      'Glades & groomers, please!',
      'Show the last 24 hours at 2,225 m.',
    ])
      assert.equal(checkIdea(cleanIdea(text)), null, text)
    for (let text of [
      'Hey',
      'Another long ' + 'a'.repeat(281),
      'I hate this sh1t',
      'This is f.u.c.k.ing awful',
      'This is sh\u200bit',
      'This is F**KED',
      'This is s h i t',
      'This is $h!t',
      'Please add example.com',
      'Email me at test@example.org',
      'Phone 250-555-1234',
      'Click click click',
      '<script>alert(1)</script>',
    ])
      assert.ok(checkIdea(cleanIdea(text)), text)
  })

  it('deduplicates posts and votes, supports undo and never returns signup data or voter IDs', async () => {
    let dir = mkdtempSync(join(tmpdir(), 'truflake-'))
    try {
      let path = join(dir, 'community.json')
      let db = localCommunity(path)
      let post = makeIdea(cleanIdea('Show   more webcams!'))
      assert.equal(await db.post(post), true)
      assert.equal(await db.post(makeIdea('SHOW more webcams.')), false)
      assert.equal(await db.vote('missing', 'visitor1', true), false)
      for (let visitor of ['visitor1', 'visitor1', 'visitor2']) await db.vote(post.id, visitor, true)
      assert.equal((await db.board('visitor2')).counts[post.id], 2)
      await db.vote(post.id, 'visitor2', false)
      await db.vote(post.id, 'visitor2', false)
      let signup = {
        email: 'pow+early@example.org',
        minimum: 20,
        days: 3,
        requestedAt: new Date().toISOString(),
        status: 'pending' as const,
      }
      await db.signup(signup)
      await db.signup({ ...signup, minimum: 10 })
      assert.deepEqual(Object.values(JSON.parse(readFileSync(path, 'utf8')).signups), [signup])
      assert.deepEqual(await localCommunity(path).board('visitor2'), {
        ideas: { [post.id]: post },
        counts: { [post.id]: 1 },
        voted: [],
      })
      assert.deepEqual((await db.board('visitor1')).voted, [post.id])
      assert.equal(await db.allow('signup', 1), true)
      assert.equal(await db.allow('signup', 1), false)
      assert.equal(await db.allow('vote', 1), true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('accepts plus aliases and rejects malformed emails', () => {
    assert.equal(validEmail('revy+snow@example.ca'), true)
    for (let email of [
      'invalid',
      'a@b',
      '..@test.ca',
      'a@@b.ca',
      'a@-host.com',
      'a@b..ca',
      'a@example.org\ncc:b@example.com',
    ])
      assert.equal(validEmail(email), false)
  })

  it('rejects cross-origin, oversized and non-form posts before storage', async () => {
    for (let path of ['/feedback', '/feedback/vote', '/pow-alerts', '/x/rate']) {
      let post = (origin: string, body: string | URLSearchParams) =>
        router.fetch(
          new Request('https://truflake.com' + path, { method: 'POST', headers: { origin }, body }),
        )
      assert.equal((await post('https://example.org', new URLSearchParams())).status, 403)
      assert.equal((await post('https://truflake.com', '{}')).status, 415)
      assert.equal(
        (await post('https://truflake.com', new URLSearchParams({ idea: 'x'.repeat(4100) }))).status,
        413,
      )
    }
  })
})
