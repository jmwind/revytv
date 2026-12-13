import { formatDate, getLocalDate } from './forecast-dates.ts'
import { inGlacierPark } from './glacier-boundary.ts'
import { storage as defaultStorage, type KeyValueStore } from './storage.ts'

export const MIN_URL = 'https://avalanche.ca/mountain-information-network/submissions'
export const REVELSTOKE_RADIUS_KM = 35
const ENDPOINT = 'https://avcan-services-api.prod.avalanche.ca/min/submissions'
const CACHE_KEY = 'min:revelstoke:v3'
const REFRESH_MS = 20 * 60_000
const MAX_STALE_MS = 6 * 60 * 60_000

export interface MinObservation {
  id: string
  area: 'glacier' | 'revelstoke'
  region: string
  date: string
  submittedAt: string | null
  postedDate: string
  title: string
  excerpt: string
  signs: string[]
  avalanche: boolean
  remote: boolean
  caught: boolean
  detail: string
  photos: number
  thumbnail: string | null
}

export interface MinFeed {
  reports: MinObservation[]
  from: string
  to: string
  fetchedAt: string
  stale: boolean
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''
}

function areaFor(location: unknown): MinObservation['area'] | null {
  if (!record(location)) return null
  let { latitude: lat, longitude: lon } = location
  if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon)) return null
  if (inGlacierPark(lon, lat)) return 'glacier'
  // Local equirectangular distance from downtown Revelstoke.
  let km = Math.hypot(lat - 51.0, (lon + 118.195) * Math.cos(51 * Math.PI / 180)) * 111.2
  return km <= REVELSTOKE_RADIUS_KM ? 'revelstoke' : null
}

const signals = new Map([
  ['newSnow', 'new snow'], ['windLoading', 'wind loading'], ['whumpfing', 'whumpfing'],
  ['shootingCracks', 'shooting cracks'], ['warming', 'warming'], ['rain', 'rain'],
])
const problems = new Map([
  ['persistentSlab', 'persistent slab'], ['deepPersistentSlab', 'deep persistent slab'],
  ['stormSlab', 'storm slab'], ['windSlab', 'wind slab'], ['wetSlab', 'wet slab'],
  ['looseDry', 'loose dry avalanche'], ['looseWet', 'loose wet avalanche'],
])
const elevations = new Map([['alpine', 'in the alpine'], ['treeline', 'at treeline'], ['belowTreeline', 'below treeline']])

function slideDetail(slides: Record<string, unknown>[]) {
  let slide = slides[0]
  if (!slide) return ''
  let magnitude = slides.reduce((max, { size }) => {
    let n = typeof size === 'number' ? size : Number(text(size))
    return n >= 1 && n <= 5 ? Math.max(max, n) : max
  }, 0)
  // Avoid attributing a different slide's problem or elevation to the largest.
  if (slides.length > 1) {
    return magnitude ? `Avalanches up to size ${magnitude}` : 'Multiple avalanche entries'
  }
  let parts = [
    magnitude ? `size ${magnitude}` : '',
    problems.get(text(slide.problem)) ?? 'avalanche',
    elevations.get(text(slide.elevation)),
  ]
  let description = parts.filter(Boolean).join(' ')
  return description[0]!.toUpperCase() + description.slice(1)
}

// Show a short, intact observation in the author's words. Keep any negation
// and qualifications in the sentence. The report link provides the full text.
function excerpt(comments: unknown): string {
  let sentences = text(comments).split(/(?<=[.!?])\s+/).filter((s) =>
    s.length >= 16 && s.length <= 200 && s.split(' ').length <= 24 && !/https?:|@/.test(s),
  )
  return sentences.find((s) => /\b(coverage|crusty?|snowfall|snow ?pack|storm snow|new snow|low.density|shooting cracks|whumpfs?|whumpfing)\b/i.test(s))
    ?? sentences.find((s) => /\b(powder|surface hoar|wind loading|remote(?:ly)? triggered)\b/i.test(s))
    ?? sentences[0] ?? ''
}

function thumbnail(images: unknown[]): string | null {
  // Only link to the MIN photo host. Never proxy or cache the photo itself.
  for (let image of images) {
    let url = record(image) ? text(image.url) : ''
    if (/^https:\/\/res\.cloudinary\.com\/avcan-min\/image\/upload\/v\d+\/min\/prod\/[\w-]+\.(jpe?g|png|webp)$/i.test(url)) {
      return url.replace('/upload/', '/upload/w_400/')
    }
  }
  return null
}

export function parseMinReports(data: unknown, from: string, to: string): MinObservation[] {
  if (!record(data) || !Array.isArray(data.items)) throw new Error('Missing MIN report list')
  let reports = new Map<string, MinObservation>()
  for (let item of data.items) {
    if (!record(item)) continue
    let id = text(item.submissionID)
    let date = text(item.date)
    let title = text(item.title)
    let area = areaFor(item.location)
    if (!area || !/^[\w-]+$/.test(id) || reports.has(id)) continue
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < from || date > to) continue
    if (/\bin[ -]?bounds\b/i.test(title)) continue
    let slides = list(item.avalanches).filter(record).filter((slide) => Object.keys(slide).length)
    let images = list(item.images).filter(record)
    let signs = [...signals].filter(([code]) => list(item.instability).includes(code)).map(([, label]) => label)
    // The trip and the post can be days apart. Never interpret an unzoned
    // timestamp in the server's time zone.
    let stamp = text(item.submissionDatetime)
    let posted = new Date(stamp)
    let hasTime = /T.*(?:Z|[+-]\d{2}:\d{2})$/.test(stamp) && Number.isFinite(posted.getTime())
    reports.set(id, {
      id, area, date, region: text(item.region), title: title || 'Field observation', excerpt: excerpt(item.comments), signs,
      submittedAt: hasTime ? posted.toISOString() : null,
      postedDate: hasTime ? formatDate(getLocalDate(posted)) : date,
      avalanche: item.sawAvalanche === 'yes' || item.caught === 'yes' || slides.length > 0,
      remote: slides.some((slide) => list(slide.startedBy).includes('remote')),
      caught: item.caught === 'yes',
      detail: slideDetail(slides),
      photos: images.length,
      thumbnail: thumbnail(images),
    })
  }
  return [...reports.values()].sort((a, b) =>
    b.postedDate.localeCompare(a.postedDate) || (b.submittedAt ?? '').localeCompare(a.submittedAt ?? ''),
  )
}

export async function getMinReports(
  now: Date,
  deps: { storage?: KeyValueStore; fetch?: typeof fetch } = {},
): Promise<MinFeed> {
  let storage = deps.storage ?? defaultStorage
  let fetchFn = deps.fetch ?? fetch
  let day = getLocalDate(now)
  let to = formatDate(day)
  day.setUTCDate(day.getUTCDate() - 6)
  let from = formatDate(day)
  let cached = await storage.get<MinFeed>(CACHE_KEY)
  let age = cached ? now.getTime() - Date.parse(cached.fetchedAt) : Infinity
  if (cached && cached.to === to && age < REFRESH_MS) return cached

  try {
    // A bounding box limits the response. The park polygon and town radius
    // below exclude neighbouring drainages around Golden and Quartz Creek.
    let url = `${ENDPOINT}?fromdate=${from}&todate=${to}&bbox=-118.75,50.65,-117.19,51.50`
    let response = await fetchFn(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(4500) })
    if (!response.ok) throw new Error(`MIN returned HTTP ${response.status}`)
    let reports = parseMinReports(await response.json(), from, to)
    let feed = { from, to, reports, fetchedAt: now.toISOString(), stale: false }
    await storage.set(CACHE_KEY, feed, MAX_STALE_MS / 1000)
    return feed
  } catch (error) {
    if (!cached || age >= MAX_STALE_MS) throw error
    return { ...cached, from, to, stale: true, reports: cached.reports.filter((r) => r.date >= from && r.date <= to) }
  }
}
