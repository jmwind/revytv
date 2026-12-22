import { createController } from 'remix/router'

import { routes } from '../routes.ts'
import { community, digest } from '../server/community.ts'
import { getCalendarData } from '../server/calendar-data.ts'
import { getHistoricalSnowData } from '../server/historical.ts'
import { loadSeasonContext } from '../server/season-context.ts'
import { getSnowReport } from '../server/snow-report.ts'
import { getSummerForecast } from '../server/summer-forecast.ts'
import { parseScreen, screens } from '../server/tv-screens.ts'
import { captureWebcams, webcamReplay } from '../server/webcam-archive.ts'
import { TV_CODE } from '../ui/public/tv-screen.ts'

function json(data: unknown, cacheControl: string) {
  return Response.json(data, {
    headers: { 'Cache-Control': cacheControl, 'Access-Control-Allow-Origin': '*' },
  })
}

function failure(error: unknown, what: string) {
  console.error(`Error fetching ${what}:`, error)
  return Response.json(
    { error: `Failed to fetch ${what}`, message: error instanceof Error ? error.message : String(error) },
    { status: 500 },
  )
}

function reply(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

// Four digits are easy to guess, so slow down anyone working through them.
export function allowTv(request: Request, kind: 'open' | 'save') {
  let client = process.env.VERCEL_ENV ? request.headers.get('x-real-ip') : 'local'
  return community.allow('tv-' + kind + ':' + digest(String(client)), kind === 'open' ? 30 : 12)
}

async function readScreen(request: Request) {
  if (request.headers.get('origin') !== new URL(request.url).origin) return reply({ error: 'Save the layout from Truflake.' }, 403)
  if (!request.headers.get('content-type')?.startsWith('application/json')) return reply({ error: 'Invalid layout.' }, 415)
  if (Number(request.headers.get('content-length')) > 40_000) return reply({ error: 'That playlist is too long to save.' }, 413)
  let body = await request.text()
  if (body.length > 40_000) return reply({ error: 'That playlist is too long to save.' }, 413)
  if (!(await allowTv(request, 'save'))) return reply({ error: 'Too many saves. Wait a minute and try again.' }, 429)
  let value: unknown
  try {
    value = JSON.parse(body)
  } catch {
    return reply({ error: 'Invalid layout.' }, 400)
  }
  let screen = parseScreen(value)
  if (!screen) return reply({ error: 'Invalid layout.' }, 400)
  return { screen, key: String((value as { key?: unknown }).key ?? '') }
}

function unavailable(error: unknown) {
  console.error('TV layout storage failed:', error)
  return reply({ error: 'Could not reach the saved layouts. Try again in a moment.' }, 503)
}

// JSON endpoints, kept for the nerds and for TV mode's periodic refresh.
export default createController(routes.api, {
  actions: {
    async captureWebcams() {
      let result = await captureWebcams()
      return Response.json(result, { status: result.saved === 0 ? 502 : 200, headers: { 'Cache-Control': 'no-store' } })
    },
    async webcams(context) {
      return webcamReplay(context.url)
    },
    async tvScreen({ params, request }) {
      try {
        if (!(await allowTv(request, 'open'))) return reply({ error: 'Too many tries.' }, 429)
        let screen = TV_CODE.test(params.code) ? await screens.open(params.code) : null
        return screen ? reply(screen) : reply({ error: 'No layout uses this code.' }, 404)
      } catch (error) {
        return unavailable(error)
      }
    },
    async createTvScreen({ request }) {
      try {
        let sent = await readScreen(request)
        if (sent instanceof Response) return sent
        let { layout, playlist = null, conditions = false } = sent.screen
        if (!layout) return reply({ error: 'Invalid layout.' }, 400)
        let made = await screens.create({ layout, playlist, conditions })
        return made ? reply(made, 201) : reply({ error: 'No codes are free right now. Try again in a moment.' }, 503)
      } catch (error) {
        return unavailable(error)
      }
    },
    async updateTvScreen({ params, request }) {
      try {
        let sent = await readScreen(request)
        if (sent instanceof Response) return sent
        let result = TV_CODE.test(params.code) ? await screens.update(params.code, sent.key, sent.screen) : 'missing'
        if (result === 'missing') return reply({ error: 'No layout uses this code.' }, 404)
        if (result === 'denied') return reply({ error: 'Only the browser that made this code can change it.' }, 403)
        return reply({ code: params.code })
      } catch (error) {
        return unavailable(error)
      }
    },
    async snowReport() {
      try {
        return json(await getSnowReport(), 's-maxage=60, stale-while-revalidate=30')
      } catch (error) {
        return failure(error, 'snow report')
      }
    },
    async summerForecast() {
      try {
        return json(await getSummerForecast(), 's-maxage=1800, stale-while-revalidate=600')
      } catch (error) {
        return failure(error, 'summer forecast')
      }
    },
    async calendarData(context) {
      try {
        let year = Number.parseInt(context.url.searchParams.get('year') ?? '', 10)
        if (!Number.isFinite(year)) year = new Date().getFullYear()
        return json(await getCalendarData(year), 's-maxage=300, stale-while-revalidate=60')
      } catch (error) {
        return failure(error, 'calendar data')
      }
    },
    async historical(context) {
      try {
        let now = new Date()
        if (context.url.searchParams.get('raw') != null) {
          return json(await getHistoricalSnowData(now), 's-maxage=3600, stale-while-revalidate=600')
        }
        let total = Number.parseInt(context.url.searchParams.get('total') ?? '', 10)
        let season = await loadSeasonContext(now, Number.isFinite(total) ? total : null)
        return json(
          {
            season: season.label,
            index: season.index,
            inSeason: season.inSeason,
            dates: season.data.dates,
            current: season.current,
            comparison: season.comparison,
            fetchedAt: season.data.fetchedAt,
            source: season.data.source,
          },
          's-maxage=600, stale-while-revalidate=300',
        )
      } catch (error) {
        return failure(error, 'historical snowfall')
      }
    },
  },
})
