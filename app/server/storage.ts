// Key/value storage: Upstash Redis in production, a JSON file locally.
import * as fs from 'node:fs'
import * as path from 'node:path'
import { Redis } from '@upstash/redis'

export type StorageMode = 'upstash-redis' | 'local-json'

export interface KeyValueStore {
  get<T>(key: string): Promise<T | null>
  getMany<T>(keys: string[]): Promise<Record<string, T>>
  set(key: string, value: unknown, ttlSeconds?: number | null): Promise<void>
  addMember(key: string, value: object): Promise<void>
  members<T>(key: string): Promise<T[]>
  del(key: string): Promise<void>
  getWithMock<T>(key: string, currentAmount?: number, date?: string): Promise<T | null>
  useUpstash(): boolean
  storageMode(): StorageMode
}

export interface ForecastRevision {
  firstSeen: string
  amount: number
  freezingLevel: number | 'valley bottom' | null
}

interface MockRecord {
  date: string
  history: ForecastRevision[]
  _isMock: true
}

const LOCAL_STORAGE_PATH = path.join(process.cwd(), 'data', 'forecast-history.json')

export function useUpstash(): boolean {
  return Boolean(process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN)
}

export function storageMode(): StorageMode {
  return useUpstash() ? 'upstash-redis' : 'local-json'
}

let redis: Redis | null = null
export function getRedis(): Redis {
  if (!redis) redis = Redis.fromEnv()
  return redis
}

// Fake history around the current amount so sparklines have something to show locally.
function generateMockHistory(currentAmount: number): ForecastRevision[] {
  let history: ForecastRevision[] = []
  let numEntries = 3 + Math.floor(Math.random() * 5)
  let now = new Date()

  for (let i = numEntries - 1; i >= 0; i--) {
    let timestamp = new Date(now)
    timestamp.setDate(timestamp.getDate() - i)
    timestamp.setHours(8 + Math.floor(Math.random() * 4), 0, 0, 0)

    let amount = currentAmount
    if (i !== 0) {
      let variation = Math.floor(Math.random() * 11) - 5
      amount = Math.max(0, currentAmount + variation)
    }

    history.push({
      firstSeen: timestamp.toISOString(),
      amount,
      freezingLevel: 1200 + Math.floor(Math.random() * 5) * 100,
    })
  }

  return history
}

type LocalData = Record<string, unknown>

function ensureLocalStorage(): void {
  let dir = path.dirname(LOCAL_STORAGE_PATH)
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
  if (!fs.existsSync(LOCAL_STORAGE_PATH)) fs.writeFileSync(LOCAL_STORAGE_PATH, '{}')
}

function readLocal(): LocalData {
  ensureLocalStorage()
  try {
    let parsed: unknown = JSON.parse(fs.readFileSync(LOCAL_STORAGE_PATH, 'utf8'))
    return isRecord(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

function writeLocal(data: LocalData): void {
  ensureLocalStorage()
  fs.writeFileSync(LOCAL_STORAGE_PATH, JSON.stringify(data, null, 2))
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// The JSON file has no expiry of its own, so entries written with a TTL carry one.
interface LocalExpiring {
  __expiresAt: number
  value: unknown
}

function isLocalExpiring(value: unknown): value is LocalExpiring {
  return isRecord(value) && typeof value.__expiresAt === 'number' && 'value' in value
}

function unwrapLocal<T>(value: unknown): T | null {
  if (value === undefined) return null
  if (isLocalExpiring(value)) return value.__expiresAt > Date.now() ? (value.value as T) : null
  return value as T
}

function localGet<T>(key: string): T | null {
  return unwrapLocal<T>(readLocal()[key])
}

function localGetWithMock<T>(key: string, currentAmount?: number, date?: string): T | null {
  let existing = localGet<{ history?: unknown[] }>(key)
  if (existing && Array.isArray(existing.history) && existing.history.length > 1) {
    return existing as T
  }

  if (currentAmount !== undefined && date) {
    let targetDate = new Date(date)
    let today = new Date()
    today.setHours(0, 0, 0, 0)
    let daysOut = Math.floor((targetDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))

    // Dates 5+ days out have no history yet, like a freshly published forecast.
    if (daysOut >= 5) {
      let record: MockRecord = {
        date,
        history: [{ firstSeen: new Date().toISOString(), amount: currentAmount, freezingLevel: 1400 }],
        _isMock: true,
      }
      return record as T
    }

    let record: MockRecord = { date, history: generateMockHistory(currentAmount), _isMock: true }
    return record as T
  }

  return existing as T | null
}

export async function get<T>(key: string): Promise<T | null> {
  if (useUpstash()) {
    let result = await getRedis().get<T>(key)
    return result ?? null
  }
  return localGet<T>(key)
}

export async function set(key: string, value: unknown, ttlSeconds: number | null = null): Promise<void> {
  if (useUpstash()) {
    if (ttlSeconds) {
      await getRedis().set(key, value, { ex: ttlSeconds })
    } else {
      await getRedis().set(key, value)
    }
    return
  }
  let data = readLocal()
  data[key] = ttlSeconds ? ({ __expiresAt: Date.now() + ttlSeconds * 1000, value } satisfies LocalExpiring) : value
  writeLocal(data)
}

export async function del(key: string): Promise<void> {
  if (useUpstash()) {
    await getRedis().del(key)
    return
  }
  let data = readLocal()
  delete data[key]
  writeLocal(data)
}

const MGET_CHUNK = 100

// All callers know their date ranges. Fetch those keys in parallel rather
// than scanning Redis for every year before starting the data reads.
export async function getMany<T>(keys: string[]): Promise<Record<string, T>> {
  let results: Record<string, T> = {}
  if (useUpstash()) {
    let client = getRedis()
    let chunks: string[][] = []
    for (let i = 0; i < keys.length; i += MGET_CHUNK) chunks.push(keys.slice(i, i + MGET_CHUNK))
    let valueChunks = await Promise.all(chunks.map((chunk) => client.mget<Array<T | null>>(...chunk)))
    chunks.forEach((chunk, c) => {
      chunk.forEach((key, i) => {
        let value = valueChunks[c]?.[i]
        if (value !== null && value !== undefined) results[key] = value
      })
    })
    return results
  }
  let data = readLocal()
  for (let key of keys) {
    let value = unwrapLocal<T>(data[key])
    if (value !== null) results[key] = value
  }
  return results
}

// Like get(), but locally invents history so sparklines render during development.
export async function getWithMock<T>(key: string, currentAmount?: number, date?: string): Promise<T | null> {
  if (useUpstash()) return get<T>(key)
  return localGetWithMock<T>(key, currentAmount, date)
}

// A check is one immutable JSON member. Concurrent cache misses must not
// replace each other's observations, even with identical timestamps.
// Keep local checks out of the JSON rewritten on every cache update.
function memberFile(key: string) {
  return path.join(path.dirname(LOCAL_STORAGE_PATH), `${encodeURIComponent(key)}.jsonl`)
}

async function addMember(key: string, value: object) {
  if (useUpstash()) {
    await getRedis().sadd(key, value)
    return
  }
  ensureLocalStorage()
  fs.appendFileSync(memberFile(key), JSON.stringify(value) + '\n')
}

async function members<T>(key: string): Promise<T[]> {
  if (useUpstash()) return getRedis().smembers<T[]>(key)
  let file = memberFile(key)
  if (!fs.existsSync(file)) return []
  let lines = fs.readFileSync(file, 'utf8').trimEnd().split('\n')
  return [...new Set(lines)].map(line => JSON.parse(line))
}

export const storage: KeyValueStore = { get, getMany, set, addMember, members, del, getWithMock, useUpstash, storageMode }

// In-memory store for tests and one-off scripts.
export function createMemoryStore(initial: Record<string, unknown> = {}): KeyValueStore & { data: Record<string, unknown> } {
  let data: Record<string, unknown> = { ...initial }
  let clone = <T>(value: unknown): T => JSON.parse(JSON.stringify(value)) as T
  return {
    data,
    async get<T>(key: string) {
      return key in data ? clone<T>(data[key]) : null
    },
    async getMany<T>(keys: string[]) {
      let results: Record<string, T> = {}
      for (let key of keys) {
        if (key in data) results[key] = clone<T>(data[key])
      }
      return results
    },
    async set(key, value) {
      data[key] = clone(value)
    },
    async addMember(key, value) {
      let members = (data[key] ??= []) as string[]
      let encoded = JSON.stringify(value)
      if (!members.includes(encoded)) members.push(encoded)
    },
    async members<T>(key: string): Promise<T[]> {
      return ((data[key] ?? []) as string[]).map(value => JSON.parse(value))
    },
    async del(key) {
      delete data[key]
    },
    async getWithMock<T>(key: string) {
      return key in data ? clone<T>(data[key]) : null
    },
    useUpstash: () => false,
    storageMode: () => 'local-json',
  }
}
