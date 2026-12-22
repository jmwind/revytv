// Fetch and parse Revelstoke Mountain Resort's live lifts & grooming report.
import { storage as defaultStorage, type KeyValueStore } from './storage.ts'

export const GROOMING_URL = 'https://www.revelstokemountainresort.com/mountain/conditions/lifts-grooming/'
const CACHE_KEY = 'grooming:cache:v2'
const CACHE_TTL_SECONDS = 600
const USER_AGENT = 'Mozilla/5.0 (compatible; RevyTV/1.0)'

export interface RunGrooming {
  name: string
  area: string
  open: boolean | null
  marginal: boolean
  groomed: boolean
}

export interface GroomingReport {
  runs: RunGrooming[]
  groomedCount: number
  openCount: number
  totalCount: number
  fetchedAt: string
  source: string
}

function decodeEntities(value: string): string {
  return value
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#0*39;|&apos;|’/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
}

export function normalizeRunName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/^the\s+/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export function parseGroomingReport(html: string): Omit<GroomingReport, 'fetchedAt' | 'source'> {
  let byKey = new Map<string, RunGrooming>()
  // A single run can be groomed above Stoke Base and closed below it.
  let area = ''
  let rowRe = /<h2\b[^>]*>([\s\S]*?)<\/h2>|<tr\b[^>]*>([\s\S]*?)<\/tr>/gi
  let match: RegExpExecArray | null

  while ((match = rowRe.exec(html)) !== null) {
    if (match[1] !== undefined) {
      area = decodeEntities(match[1].replace(/<[^>]*>/g, ' '))
      continue
    }
    let row = match[2] ?? ''
    let nameMatch = row.match(/<td[^>]*class="[^"]*\brun-name\b[^"]*"[^>]*>([\s\S]*?)<\/td>/i)
    if (!nameMatch?.[1]) continue
    let name = decodeEntities(nameMatch[1].replace(/<[^>]*>/g, ' '))
    if (!name) continue

    let infoMatch = row.match(/<td[^>]*class="[^"]*\brun-info\b[^"]*"[^>]*>([\s\S]*?)<\/td>/i)
    let info = infoMatch?.[1] ?? ''
    // Groomed and Marginal occupy the same cell as Open/Closed, and neither
    // confirms access. Never infer a run's status from its lift.
    let closed = /run-status--closed\b|>\s*Closed\s*</i.test(info)
    let open = closed ? false : /run-status--open\b|>\s*Open\s*</i.test(info) ? true : null
    let marginal = /run-status--marginal\b|>\s*Marginal\s*</i.test(info)
    // Resort SVG uses #groomed vs #ungroomed; check explicitly for #groomed without matching #ungroomed
    let groomed = /#groomed\b/i.test(info) || /run-status--groomed\b/i.test(info) || (/\bgroomed\b/i.test(info) && !/\bungroomed\b/i.test(info))

    let key = area + '/' + normalizeRunName(name)
    let prev = byKey.get(key)
    if (prev) {
      if (open !== null) prev.open = prev.open || open
      prev.marginal ||= marginal
      prev.groomed = prev.groomed || groomed
    } else {
      byKey.set(key, { name, area, open, groomed, marginal })
    }
  }

  let runs = [...byKey.values()]
  let groomedCount = runs.filter((r) => r.groomed).length
  let openCount = runs.filter((r) => r.open).length
  return { runs, groomedCount, openCount, totalCount: runs.length }
}

export async function getGroomingReport(
  deps: { storage?: KeyValueStore; fetch?: typeof fetch } = {},
): Promise<GroomingReport> {
  let store = deps.storage ?? defaultStorage
  let doFetch = deps.fetch ?? fetch

  let cached = await store.get<GroomingReport>(CACHE_KEY)
  if (cached?.runs) return cached

  let res = await doFetch(GROOMING_URL, { headers: { 'User-Agent': USER_AGENT } })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  let html = await res.text()
  let parsed = parseGroomingReport(html)
  let report: GroomingReport = {
    ...parsed,
    fetchedAt: new Date().toISOString(),
    source: GROOMING_URL,
  }
  await store.set(CACHE_KEY, report, CACHE_TTL_SECONDS)
  return report
}
