import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { PowRule } from '../ui/public/pow-alert.ts'
import type { Draft, FeedState, FeedStore, Rating } from './x-feed.ts'
import { getRedis } from './storage.ts'

export function digest(value: string) {
  return createHash('sha256').update(value).digest('hex')
}

export function normalize(text: string) {
  return text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

export function cleanIdea(raw: string) {
  return raw
    .normalize('NFKC')
    .replace(/\p{Cf}/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export function checkIdea(text: string): string | null {
  if (text.length < 8 || text.length > 280 || !/\p{L}{2,}.*\s+.*\p{L}{2,}/u.test(text))
    return 'Describe one idea in a few words, using 8 to 280 characters.'
  if (/[<>@]|https?:|www\.|\b[\w-]+\.[a-z]{2,}\b|(?:\d[ ().+-]*){7}/i.test(text))
    return 'Leave out links, contact details and markup. Everyone can read this board.'

  // Fold common substitutions and separators without matching words like “pass” or “class”.
  let plain = normalize(
    text.replace(/[$5]/g, 's').replace(/[1!]/g, 'i').replace(/0/g, 'o').replace(/3/g, 'e').replace(/4/g, 'a'),
  )
  let folded = plain.replace(/(.)\1+/g, '$1')
  let joined = folded.replaceAll(' ', '')
  if (
    /fu?ck|shit|bitch|cunt|ashole|douchebag|motherf|niger|fagot|retard|porn/.test(folded) ||
    /\bf\s*\*+\s*c?k|\bs[\W_]*h[\W_]*[i1!*][\W_]*t/i.test(text) ||
    /fu?ck|bitch|cunt|ashole|kill(?:yourself|urself)|screw(you|off)|buycrypto|onlinecasino/.test(joined) ||
    /\b(ass|dick|piss|crap|bastard|slut|whore|idiot|moron|kys|wtf|stfu)\b/.test(plain) ||
    /(.)\1{5,}|\b(\w+)\b(?:\s+\2\b){2,}/i.test(text)
  )
    return 'Keep it constructive. Please remove profanity, insults or spam and try again.'
  return null
}

export function validEmail(email: string) {
  let [name = '', domain = ''] = email.split('@')
  return (
    email.length <= 254 &&
    name.length <= 64 &&
    !name.startsWith('.') &&
    !name.endsWith('.') &&
    !email.includes('..') &&
    /^[a-z0-9._%+'-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email) &&
    domain.split('.').every((label) => label.length <= 63 && !label.startsWith('-') && !label.endsWith('-'))
  )
}

export interface Idea {
  id: string
  text: string
  created: string
}

export interface Signup extends PowRule {
  email: string
  requestedAt: string
  status: 'pending'
}

export function makeIdea(text: string): Idea {
  return {
    id: 'i' + digest(normalize(text).replaceAll(' ', '')).slice(0, 24),
    text,
    created: new Date().toISOString(),
  }
}

interface Board {
  ideas: Record<string, Idea>
  counts: Record<string, number>
  voted: string[]
}

interface CommunityStore extends FeedStore {
  board(visitor: string): Promise<Board>
  post(idea: Idea): Promise<boolean>
  vote(id: string, visitor: string, add: boolean): Promise<boolean>
  signup(entry: Signup): Promise<void>
  allow(bucket: string, limit: number): Promise<boolean>
}

interface LocalData {
  ideas: Board['ideas']
  votes: Record<string, string[]>
  signups: Record<string, Signup>
  drafts?: Record<string, Draft>
  ratings?: Record<string, Record<string, Rating>>
  scores?: FeedState['scores']
}

// Local writes are synchronous in the single dev server, even with production
// forecast credentials. Never include signups or visitor identifiers in board().
export function localCommunity(path: string): CommunityStore {
  let rates = new Map<string, number>()
  let reset = 0
  function read(): LocalData {
    return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : { ideas: {}, votes: {}, signups: {} }
  }
  function save(data: LocalData) {
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path + '.tmp', JSON.stringify(data), { mode: 0o600 })
    renameSync(path + '.tmp', path)
  }
  return {
    async feed(visitor, dates) {
      let data = read()
      let drafts: FeedState['drafts'] = {}
      for (let date of dates) {
        let draft = data.drafts?.[date]
        if (draft) drafts[date] = draft
      }
      return { drafts, ratings: data.ratings?.[visitor] ?? {}, scores: data.scores ?? {} }
    },
    async saveDrafts(drafts) {
      let data = read()
      data.drafts ??= {}
      for (let draft of drafts) data.drafts[draft.date] ??= draft
      save(data)
    },
    async rate(date, visitor, rating) {
      let data = read()
      let draft = data.drafts?.[date]
      if (!draft) return false
      data.ratings ??= {}
      let ratings = data.ratings[visitor] ??= {}
      let scores = data.scores ??= {}
      let change = rating - (ratings[date] ?? 0)
      scores[draft.voice] = (scores[draft.voice] ?? 0) + change
      ratings[date] = rating
      save(data)
      return true
    },
    async board(visitor) {
      let { ideas, votes } = read()
      let counts: Board['counts'] = {}
      for (let ids of Object.values(votes)) for (let id of ids) counts[id] = (counts[id] ?? 0) + 1
      return { ideas, counts, voted: votes[visitor] ?? [] }
    },
    async post(idea) {
      let data = read()
      if (data.ideas[idea.id]) return false
      data.ideas[idea.id] = idea
      save(data)
      return true
    },
    async vote(id, visitor, add) {
      let data = read()
      if (!data.ideas[id]) return false
      let votes = new Set(data.votes[visitor])
      if (add) votes.add(id)
      else votes.delete(id)
      data.votes[visitor] = [...votes]
      save(data)
      return true
    },
    async signup(entry) {
      let data = read()
      data.signups[digest(entry.email)] ??= entry
      save(data)
    },
    async allow(bucket, limit) {
      if (Date.now() >= reset) {
        rates.clear()
        reset = Date.now() + 60_000
      }
      let count = (rates.get(bucket) ?? 0) + 1
      rates.set(bucket, count)
      return count <= limit
    },
  }
}

function deployedCommunity(scope: string): CommunityStore {
  let prefix = 'community:' + scope
  let drafts = prefix + ':x:drafts'
  let scores = prefix + ':x:scores'
  let ratings = (visitor: string) => prefix + ':x:ratings:' + visitor
  let ideas = prefix + ':ideas'
  let counts = prefix + ':counts'
  let votes = (visitor: string) => prefix + ':votes:' + visitor
  return {
    async feed(visitor, dates) {
      let [posts, votes, totals] = await getRedis().pipeline()
        .hmget<FeedState['drafts']>(drafts, ...dates)
        .hmget<FeedState['ratings']>(ratings(visitor), ...dates)
        .hgetall<FeedState['scores']>(scores)
        .exec()
      return { drafts: posts ?? {}, ratings: votes ?? {}, scores: totals ?? {} }
    },
    async saveDrafts(posts) {
      let batch = getRedis().pipeline()
      for (let draft of posts) batch.hsetnx(drafts, draft.date, draft)
      await batch.exec()
    },
    async rate(date, visitor, rating) {
      // Look up the voice server-side. A switch counts twice, a retry zero.
      let result = await getRedis().eval(`
        local draft = redis.call('hget', KEYS[1], ARGV[1])
        if not draft then return 0 end
        local old = redis.call('hget', KEYS[2], ARGV[1]) or 0
        local change = tonumber(ARGV[2]) - tonumber(old)
        redis.call('hincrby', KEYS[3], cjson.decode(draft).voice, change)
        redis.call('hset', KEYS[2], ARGV[1], ARGV[2])
        return 1
      `, [drafts, ratings(visitor), scores], [date, rating])
      return result === 1
    },
    async board(visitor) {
      let [posts, totals, voted] = await getRedis()
        .pipeline()
        .hgetall<Board['ideas']>(ideas)
        .hgetall<Board['counts']>(counts)
        .smembers<string[]>(votes(visitor))
        .exec()
      return { ideas: posts ?? {}, counts: totals ?? {}, voted }
    },
    async post(idea) {
      return Boolean(await getRedis().hsetnx(ideas, idea.id, idea))
    },
    async vote(id, visitor, add) {
      // Check membership and update the score atomically, including retries.
      let result = await getRedis().eval(
        `
        if redis.call('hexists', KEYS[1], ARGV[1]) == 0 then return 0 end
        local change = redis.call(ARGV[2], KEYS[2], ARGV[1])
        if change == 1 then redis.call('hincrby', KEYS[3], ARGV[1], ARGV[3]) end
        return 1
      `,
        [ideas, votes(visitor), counts],
        [id, add ? 'sadd' : 'srem', add ? 1 : -1],
      )
      return result === 1
    },
    async signup(entry) {
      await getRedis().hsetnx(prefix + ':pow', digest(entry.email), entry)
    },
    async allow(bucket, limit) {
      let key = prefix + ':limit:' + bucket
      let [n] = await getRedis().multi().incr(key).expire(key, 60, 'NX').exec()
      return n <= limit
    },
  }
}

export const community =
  process.env.VERCEL_ENV && process.env.VERCEL_ENV !== 'development'
    ? deployedCommunity(process.env.VERCEL_ENV)
    : localCommunity('data/community.json')
