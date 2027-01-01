// Fetch and parse the resort snow report, and record how forecasts change.
import { type DateKey, assignForecastDates, resortClock, snowReportDate } from './forecast-dates.ts'
import { trackForecastTotals, type ForecastTotal } from './forecast-totals.ts'
import { storage as defaultStorage, type ForecastRevision, type KeyValueStore, type StorageMode } from './storage.ts'

export type { ForecastRevision }

export const SNOW_REPORT_URL = 'https://www.revelstokemountainresort.com/mountain/conditions/snow-report/'
const CACHE_KEY = 'snow-report:cache'
const STATS_KEY = 'snow-report:stats'
const CACHE_TTL_SECONDS = 600
const USER_AGENT = 'Mozilla/5.0 (compatible; RevyTV/1.0)'

export type FreezingLevel = number | 'valley bottom' | null

export interface Weather {
  alpineTemp?: number
  subpeakTemp?: number
  ripperTemp?: number
  /** The current forecast period's wording, e.g. "Cloudy with sunny periods". */
  condition?: string
  windSpeed?: number
  windDirection?: string
}

export interface SnowStats {
  newSnow: number
  lastHour: number
  twentyFourHour: number
  fortyEightHour: number
  sevenDay: number
  baseDepth: number
  seasonTotal: number
}

export interface ParsedForecastDay {
  day: string
  amount: number
  freezingLevel: FreezingLevel
  description: string | null
}

export interface ForecastDay extends ParsedForecastDay {
  actualDate?: string
  history: ForecastRevision[]
}

export type ZoneState = 'open' | 'closed' | 'scheduled' | 'hold' | 'unknown'

export interface ZoneStatus {
  name: string
  state: ZoneState
  /** The resort's own wording, e.g. "Closed" or "Opening Soon". */
  label: string
}

type SnowLine = { status: 'numeric'; amount: number } | { status: 'omitted' | 'unparseable'; amount: null }

export interface ReportCheck {
  checkedAt: string
  newSnow: number | null
  valleyIssuedAt: string | null
  alpineIssuedAt: string | null
  alpineValidFrom: string | null
  alpineValidTo: string | null
  periods: Array<SnowLine & { key: string; day: string; freezingLevel: FreezingLevel }>
}

export interface ParsedSnowReport {
  snowLines: SnowLine[]
  weather: Weather
  snow: SnowStats
  /** The resort team's own read on the day, or null when they have not written one. */
  synopsis: string | null
  zones: ZoneStatus[]
  forecast: ParsedForecastDay[]
  /** When Environment Canada issued the text forecast on the page, or null if not stated. */
  forecastIssuedAt: string | null
  /** Snow fields whose pattern did not match; a missing field reads as 0 cm. */
  missingFields: string[]
}

// Fields the page always carries. When two or more fail to parse the markup has
// changed, and a page of zeros must not be mistaken for a calm day.
const CORE_FIELDS = ['newSnow', 'twentyFourHour', 'baseDepth', 'seasonTotal'] as const

export class SnowReportLayoutError extends Error {
  constructor(public missingFields: string[]) {
    super(`Snow report page layout changed: could not read ${missingFields.join(', ')}`)
    this.name = 'SnowReportLayoutError'
  }
}

export interface SnowReport {
  weather: Weather
  snow: SnowStats
  /** Absent on reports cached before the field existed. */
  synopsis?: string | null
  zones: ZoneStatus[]
  forecast: ForecastDay[]
  forecastTotals: ForecastTotal[]
  forecastIssuedAt: string | null
  /** When the resort's snow and weather figures last differed from the previous fetch. */
  statsChangedAt: string
  fetchedAt: string
  source: string
  storageMode: StorageMode
  fromCache?: boolean
}

export interface ForecastRecord {
  date: string
  key: string
  dayName: string
  history: ForecastRevision[]
}

export interface SeasonTotalRecord {
  date: string
  seasonTotal: number
  recordedAt: string
}

export interface NewSnowRecord {
  date: string
  newSnow: number
  recordedAt: string
}

interface StatsRecord {
  snow: SnowStats
  weather: Weather
  changedAt: string
}

export interface SnowReportDeps {
  storage?: KeyValueStore
  fetch?: typeof fetch
  now?: () => Date
}

export function parseSnowReport(html: string): ParsedSnowReport {
  let text = html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')
  let weather: Weather = {}

  let alpineTempMatch = text.match(/Alpine\s+temperature:\s+Low\s+(-?\d+)\s*°C/i)
  let windMatch = text.match(/Ridge\s+wind\s+(\w+):\s+(\d+)\s+km\/h/i)

  if (alpineTempMatch?.[1] !== undefined) {
    weather.alpineTemp = parseInt(alpineTempMatch[1], 10)
    weather.subpeakTemp = weather.alpineTemp + 1
    weather.ripperTemp = weather.alpineTemp + 1
  }
  if (windMatch?.[1] !== undefined && windMatch[2] !== undefined) {
    weather.windSpeed = parseInt(windMatch[2], 10)
    weather.windDirection = windMatch[1].charAt(0).toUpperCase() + windMatch[1].slice(1).toLowerCase()
  }

  let missingFields: string[] = []
  let cm = (field: keyof SnowStats, pattern: RegExp): number => {
    let match = text.match(pattern)
    if (match?.[1] === undefined) {
      missingFields.push(field)
      return 0
    }
    return parseInt(match[1], 10)
  }

  let snow: SnowStats = {
    newSnow: cm('newSnow', /NEW\s+SNOW\s+(\d+)\s*CM/i),
    lastHour: cm('lastHour', /LAST\s+HOUR[\s\S]{0,100}?(\d+)\s*CM/i),
    twentyFourHour: cm('twentyFourHour', /24\s+HOURS[\s\S]{0,100}?(\d+)\s*CM/i),
    fortyEightHour: cm('fortyEightHour', /48\s+HOURS[\s\S]{0,100}?(\d+)\s*CM/i),
    sevenDay: cm('sevenDay', /7\s+DAYS[\s\S]{0,100}?(\d+)\s*CM/i),
    baseDepth: cm('baseDepth', /BASE\s+DEPTH[\s\S]{0,100}?(\d+)\s*CM/i),
    seasonTotal: cm('seasonTotal', /SEASON\s+TOTAL[\s\S]{0,100}?(\d+)\s*CM/i),
  }

  let { forecast, snowLines } = parsePeriods(html)
  if (forecast.length === 0) missingFields.push('forecast')

  // The first period is the current one, and the source of the temperature and wind above.
  let sky = forecast[0]?.description?.replace(/\.$/, '').replace(/\s+/g, ' ')
  if (sky) weather.condition = sky

  let coreMissing = missingFields.filter((f) => (CORE_FIELDS as readonly string[]).includes(f))
  if (coreMissing.length >= 2) throw new SnowReportLayoutError(missingFields)
  if (missingFields.length > 0) console.error(`Snow report: could not read ${missingFields.join(', ')}`)

  return {
    weather,
    snow,
    synopsis: extractSynopsis(html),
    zones: extractZones(html),
    forecast,
    snowLines,
    forecastIssuedAt: parseIssuedAt(text),
    missingFields,
  }
}

function decodeEntities(value: string): string {
  return value
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&rsquo;/g, '’')
    .replace(/&lsquo;/g, '‘')
    .replace(/&ndash;/g, '–')
    .replace(/&mdash;/g, '—')
    .replace(/&deg;/g, '°')
    .replace(/&#(\d{1,6});/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/\s+/g, ' ')
    .trim()
}

// The comment above the current conditions. The team's general note comes first;
// anything under a heading, such as "Backcountry Conditions", is a separate topic.
export function extractSynopsis(html: string): string | null {
  let block = html.match(/class="condition__comment[^>]*>([\s\S]*?)<\/div>/i)
  let lead = block?.[1]?.split(/<h[1-6]/i)[0] ?? ''
  return decodeEntities(lead.replace(/<[^>]*>/g, ' ')) || null
}

function zoneState(cssState: string, label: string): ZoneState {
  let probe = `${cssState} ${label}`.toLowerCase()
  if (/open/.test(probe) && !/soon|schedul/.test(probe)) return 'open'
  if (/closed/.test(probe)) return 'closed'
  if (/schedul|soon|expected/.test(probe)) return 'scheduled'
  if (/hold|delay|standby/.test(probe)) return 'hold'
  return 'unknown'
}

// The "Zone Status" block on the snow report page: one condition__run per zone,
// with the state in the lift-status modifier class and the resort's wording below it.
export function extractZones(html: string): ZoneStatus[] {
  let block = html.match(/Zone\s+Status[\s\S]*?condition__runs-wrapper[^>]*>([\s\S]*?)<\/section>/i)
  if (!block?.[1]) return []
  let zones: ZoneStatus[] = []
  let pattern = /<h3[^>]*>([\s\S]*?)<\/h3>[\s\S]*?lift-status--([a-z-]+)[\s\S]*?status-text">([\s\S]*?)<\/span>/gi
  for (let match of block[1].matchAll(pattern)) {
    let name = decodeEntities(match[1] ?? '')
    let label = decodeEntities(match[3] ?? '')
    if (!name) continue
    zones.push({ name, state: zoneState(match[2] ?? '', label), label: label || (match[2] ?? 'unknown') })
  }
  return zones
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']

// "Issued by Environment Canada on Friday November 27, 2026 at 01:00 PCT." The zone
// abbreviation on the page is unreliable, so the time is read as resort local time.
export function parseIssuedAt(text: string): string | null {
  let match = text.match(/Issued by\s+Environment Canada\s+on\s+\w+,?\s+([A-Za-z]+)\s+(\d{1,2}),\s+(\d{4})\s+at\s+(\d{1,2}):(\d{2})/i)
  if (!match) return null
  let month = MONTHS.indexOf((match[1] ?? '').toLowerCase())
  if (month < 0) return null
  let [day, year, hour, minute] = [match[2], match[3], match[4], match[5]].map((v) => parseInt(v ?? '', 10))
  if ([day, year, hour, minute].some((v) => !Number.isFinite(v))) return null
  return resortLocalToIso(year!, month + 1, day!, hour!, minute!)
}

function zoneOffsetMs(date: Date): number {
  let parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: resortClock(date).timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)
  let pick = (type: string): number => Number(parts.find((p) => p.type === type)?.value ?? '0')
  let asUtc = Date.UTC(pick('year'), pick('month') - 1, pick('day'), pick('hour'), pick('minute'), pick('second'))
  return asUtc - date.getTime()
}

function resortLocalToIso(year: number, month: number, day: number, hour: number, minute: number): string {
  let guess = Date.UTC(year, month - 1, day, hour, minute)
  let utc = guess - zoneOffsetMs(new Date(guess))
  let settled = guess - zoneOffsetMs(new Date(utc))
  return new Date(settled).toISOString()
}

// Alpine forecast only, in document order; day names may repeat in 10-day forecasts.
export function extractForecast(html: string): ParsedForecastDay[] {
  return parsePeriods(html).forecast
}

// The public feed historically defaults missing amounts to 0. Keep that
// convention separate from what we can actually verify on the source page.
function parseSnowLine(section: string): SnowLine {
  let lines = [...section.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)]
    .map(match => match[1]!.replace(/<[^>]*>|&nbsp;/gi, ' ').trim())
    .filter(line => /^Snow\b/i.test(line))
  if (!lines.length && !/\bSnow\s*:/i.test(section)) return { status: 'omitted', amount: null }
  let match = lines.length === 1 && lines[0]!.match(/^Snow:\s*(\d+)\s*cm\.?$/i)
  if (match && Number.isSafeInteger(Number(match[1]))) return { status: 'numeric', amount: Number(match[1]) }
  return { status: 'unparseable', amount: null }
}

function parsePeriods(html: string) {
  let forecast: ParsedForecastDay[] = []
  let snowLines: SnowLine[] = []
  let validDays = 'Today|Tonight|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday'

  let alpineMatch = html.match(/id="alpine"[\s\S]*?>([\s\S]*?)(?=<[^>]*id="valley"|$)/i)
  let alpineHtml = alpineMatch?.[1] ?? html
  let sectionEnd = alpineHtml.search(/<\/section>/i)

  let sectionPattern = new RegExp(`<h[1-6][^>]*>\\s*(${validDays})\\s*</h[1-6]>([\\s\\S]*?)(?=<h[1-6]|$)`, 'gi')

  for (let match of alpineHtml.matchAll(sectionPattern)) {
    let rawDay = match[1] ?? ''
    let day = rawDay.charAt(0).toUpperCase() + rawDay.slice(1).toLowerCase()
    // Never treat the legacy whole-page fallback as verified alpine data.
    if (alpineMatch && (sectionEnd < 0 || match.index < sectionEnd)) {
      snowLines.push(parseSnowLine(match[2] ?? ''))
    }
    let sectionText = (match[2] ?? '').replace(/<[^>]*>/g, ' ')

    let snowMatch = sectionText.match(/Snow:\s*(\d+)\s*cm/i)
    let amount = snowMatch?.[1] !== undefined ? parseInt(snowMatch[1], 10) : 0

    let freezingLevel: FreezingLevel = null
    let freezingMatch = sectionText.match(/Freezing\s+level:\s*(\d+)\s*metres?/i)
    if (freezingMatch?.[1] !== undefined) freezingLevel = parseInt(freezingMatch[1], 10)
    else if (/Freezing\s+level\s+at\s+valley\s+bottom/i.test(sectionText)) freezingLevel = 'valley bottom'

    let descMatch = sectionText.match(/^\s*([A-Z][^.]*\.)/)
    let description = descMatch?.[1]?.trim() ?? null

    forecast.push({ day, amount, freezingLevel, description })
  }

  return { forecast, snowLines }
}

export function createSnowReportService(deps: SnowReportDeps = {}) {
  let storage = deps.storage ?? defaultStorage
  let fetchFn = deps.fetch ?? fetch
  let now = deps.now ?? (() => new Date())

  async function getSnowReport(): Promise<SnowReport> {
    let cached = await storage.get<SnowReport>(CACHE_KEY)
    if (cached) {
      // Reports cached by an older build expire within ten minutes.
      let forecastTotals = cached.forecastTotals ?? (await trackForecastTotals(storage, cached.forecast, cached.fetchedAt))
      return { ...cached, forecastTotals, fromCache: true }
    }

    let response = await fetchFn(SNOW_REPORT_URL, { headers: { 'User-Agent': USER_AGENT } })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)

    let html = await response.text()
    let parsed = parseSnowReport(html)
    let fetchedAtDate = now()
    let fetchedAt = fetchedAtDate.toISOString()

    let dateKeys = assignForecastDates(parsed.forecast.map(f => f.day), fetchedAtDate)
    let periods = trackForecastHistory(parsed.forecast, dateKeys, fetchedAt)
    let [forecast, statsChangedAt, forecastTotals] = await Promise.all([
      periods,
      trackStatsChange(parsed.snow, parsed.weather, fetchedAt),
      periods.then((days) => trackForecastTotals(storage, days, fetchedAt)),
      recordCheck(parsed, dateKeys, fetchedAtDate),
      parsed.snow.seasonTotal ? storeSeasonTotal(parsed.snow.seasonTotal, fetchedAt) : Promise.resolve(),
      parsed.missingFields.includes('newSnow') ? undefined : storeNewSnow(parsed.snow.newSnow, fetchedAt),
    ])

    let report: SnowReport = {
      weather: parsed.weather,
      snow: parsed.snow,
      synopsis: parsed.synopsis,
      zones: parsed.zones,
      forecast,
      forecastTotals,
      forecastIssuedAt: parsed.forecastIssuedAt,
      statsChangedAt,
      fetchedAt,
      source: SNOW_REPORT_URL,
      storageMode: storage.storageMode(),
    }

    await storage.set(CACHE_KEY, report, CACHE_TTL_SECONDS)
    return report
  }

  // The resort's figures move a few times a day at most; remember when they last did.
  async function trackStatsChange(snow: SnowStats, weather: Weather, fetchedAt: string): Promise<string> {
    let previous = await storage.get<StatsRecord>(STATS_KEY)
    if (
      previous &&
      JSON.stringify(previous.snow) === JSON.stringify(snow) &&
      JSON.stringify(previous.weather) === JSON.stringify(weather)
    ) {
      return previous.changedAt
    }
    await storage.set(STATS_KEY, { snow, weather, changedAt: fetchedAt } satisfies StatsRecord)
    return fetchedAt
  }

  // One season-total record per day, first write wins.
  async function storeSeasonTotal(seasonTotal: number, fetchedAt: string): Promise<void> {
    let today = fetchedAt.slice(0, 10)
    let key = `snowfall:${today}`
    if (await storage.get<SeasonTotalRecord>(key)) return
    await storage.set(key, { date: today, seasonTotal, recordedAt: fetchedAt } satisfies SeasonTotalRecord)
  }

  // Keep the peak for the resort collection window, including the previous evening.
  async function storeNewSnow(newSnow: number, fetchedAt: string): Promise<void> {
    let date = snowReportDate(new Date(fetchedAt))
    let key = `newsnow:${date}`
    let existing = await storage.get<NewSnowRecord>(key)
    if (existing && existing.newSnow >= newSnow) return
    await storage.set(key, { date, newSnow, recordedAt: fetchedAt } satisfies NewSnowRecord)
  }

  async function recordCheck(parsed: ParsedSnowReport, keys: Array<DateKey | null>, at: Date) {
    let check: ReportCheck = {
      checkedAt: at.toISOString(),
      newSnow: parsed.missingFields.includes('newSnow') ? null : parsed.snow.newSnow,
      valleyIssuedAt: parsed.forecastIssuedAt,
      // RWDI gives period labels but no issue time or explicit validity bounds.
      alpineIssuedAt: null,
      alpineValidFrom: null,
      alpineValidTo: null,
      periods: parsed.snowLines.flatMap((line, i) => {
        let key = keys[i]?.key
        let { day, freezingLevel } = parsed.forecast[i]!
        return key ? [{ key, day, freezingLevel, ...line }] : []
      }),
    }
    try {
      await storage.addMember(`report-checks:v1:${snowReportDate(at)}`, check)
    } catch {
      console.error('Could not record snow report coverage')
    }
  }

  async function trackForecastHistory(
    forecasts: ParsedForecastDay[],
    dateKeys: Array<DateKey | null>,
    fetchedAt: string,
  ): Promise<ForecastDay[]> {
    let plainByDate = new Map<string, Promise<ForecastRecord | null>>()
    return Promise.all(forecasts.map((forecast, i) => trackOne(forecast, dateKeys[i] ?? null)))

    // Today and Tonight each inherit the same earlier, unsplit weekday
    // revisions. Start that read alongside the period reads.
    function earlierWeekday(date: string) {
      let plain = plainByDate.get(date)
      if (!plain) {
        plain = storage.get<ForecastRecord>(`forecast:${date}`)
        plainByDate.set(date, plain)
      }
      return plain
    }

    async function trackOne(forecast: ParsedForecastDay, dateInfo: (typeof dateKeys)[number] | null): Promise<ForecastDay> {
      if (!dateInfo) return { ...forecast, history: [] }

      let storageKey = `forecast:${dateInfo.key}`
      let [record, earlier] = await Promise.all([
        storage.getWithMock<ForecastRecord>(storageKey, forecast.amount, dateInfo.key),
        dateInfo.key === dateInfo.date ? null : earlierWeekday(dateInfo.date),
      ])
      if (!record) {
        record = { date: dateInfo.date, key: dateInfo.key, dayName: forecast.day, history: [] }
      }

      let lastEntry = record.history[record.history.length - 1]
      let hasChanged =
        !lastEntry || lastEntry.amount !== forecast.amount || lastEntry.freezingLevel !== forecast.freezingLevel

      if (hasChanged) {
        record.history.push({ firstSeen: fetchedAt, amount: forecast.amount, freezingLevel: forecast.freezingLevel })
        // Dropping early revisions would erase the longest leads on busy days.
        await storage.set(storageKey, record)
      }

      let history = [...(earlier?.history ?? []), ...record.history]
      history.sort((a, b) => Date.parse(a.firstSeen) - Date.parse(b.firstSeen))
      return { ...forecast, actualDate: dateInfo.date, history }
    }
  }

  return { getSnowReport }
}

const defaultService = createSnowReportService()

export function getSnowReport(): Promise<SnowReport> {
  return defaultService.getSnowReport()
}
