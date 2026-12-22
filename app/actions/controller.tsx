import { redirect } from 'remix/response/redirect'
import { createController } from 'remix/router'

import { assets } from '../assets.ts'
import { routes } from '../routes.ts'
import { getAvalancheForecast, type AvalancheForecast } from '../server/avalanche.ts'
import { calendarPeriod, loadAccuracy } from '../server/accuracy.ts'
import { getLocalDate } from '../server/forecast-dates.ts'
import { getGroomingReport, type GroomingReport } from '../server/grooming.ts'
import { getMinReports, type MinFeed } from '../server/min-reports.ts'
import { isSummerSeason } from '../server/season.ts'
import { loadSeasonContext, type SeasonContext } from '../server/season-context.ts'
import { getSnowReport, type SnowReport } from '../server/snow-report.ts'
import { getSummerForecast, type SummerForecast } from '../server/summer-forecast.ts'
import { screens } from '../server/tv-screens.ts'
import { TV_CODE, type TvScreen } from '../ui/public/tv-screen.ts'
import { allowTv } from './api-controller.ts'
import { AboutPage } from './about-page.tsx'
import { CalendarPage } from './calendar-page.tsx'
import { loadShell, type Shell } from './document.tsx'
import { HistoryPage } from './history-page.tsx'
import { HomePage } from './home-page.tsx'
import { TvEditPage, TvPage } from './tv-page.tsx'

const NO_STORE = { headers: { 'Cache-Control': 'private, no-store' } }
// All visitors see the same data. Reuse successful pages briefly at the
// edge, while keeping reloads fresh and failures immediately retryable.
const PUBLIC_PAGE = { headers: { 'Cache-Control': 'public, max-age=0, s-maxage=30, must-revalidate' } }

export interface Loaded<T> {
  value: T | null
  error: string | null
}

async function attempt<T>(what: string, load: () => Promise<T | null>): Promise<Loaded<T>> {
  try {
    return { value: await load(), error: null }
  } catch (error) {
    console.error(`Failed to load ${what}:`, error)
    return { value: null, error: error instanceof Error ? error.message : String(error) }
  }
}

// The comparison needs the report's total, but can start reading history
// immediately. The Seasons page doesn't need any of the other three feeds.
function loadSeason(now: Date) {
  let report = attempt('snow report', getSnowReport)
  let season = attempt('historical snowfall', () =>
    loadSeasonContext(
      now,
      report.then((r) => r.value?.snow.seasonTotal ?? null),
    ),
  )
  return { report, season }
}

function loadHomeData(now: Date): Promise<
  [Shell, Loaded<SnowReport>, Loaded<SeasonContext>, Loaded<AvalancheForecast>, Loaded<GroomingReport>, Loaded<MinFeed>]
> {
  let { report, season } = loadSeason(now)
  let avalanche = attempt('avalanche forecast', () => getAvalancheForecast(now))
  let grooming = attempt('grooming report', () => getGroomingReport())
  let min = attempt('MIN reports', () => getMinReports(now))
  return Promise.all([loadShell(), report, season, avalanche, grooming, min])
}

// Keep a successful public snapshot briefly across nearby edge misses.
// Never carry it across resort midnight, or reuse a failed or stale read.
type HomeData = Awaited<ReturnType<typeof loadHomeData>>
function complete([, report, season, avalanche, grooming, min]: HomeData) {
  return report.value && season.value && avalanche.value && grooming.value && min.value && !min.value.stale
}

const HOME_PAGE = { headers: { 'Cache-Control': 'public, max-age=15, s-maxage=30, stale-while-revalidate=30' } }
let snapshot: { day: number; until: number; data: Promise<HomeData> } | undefined
function sharedHomeData() {
  let now = new Date()
  let day = getLocalDate(now).getTime()
  if (snapshot?.day === day && snapshot.until > now.getTime()) return snapshot.data
  let data = loadHomeData(now)
  let entry = { day, until: Infinity, data }
  snapshot = entry
  void data.then(result => {
    entry.until = process.env.NODE_ENV === 'production' && complete(result) ? now.getTime() + 15_000 : 0
  }, () => { entry.until = 0 })
  return data
}

export default createController(routes, {
  actions: {
    async assets(context) {
      return (await assets.fetch(context.request)) ?? new Response('Not Found', { status: 404 })
    },

    async home(context) {
      // `/?tv` was the original TV-mode URL.
      if (context.url.searchParams.has('tv')) return redirect(routes.tv.href(), 301)

      let data = await sharedHomeData()
      let [shell, report, season, avalanche, grooming, min] = data
      return context.render(
        <HomePage shell={shell} report={report} season={season} avalanche={avalanche} grooming={grooming} min={min} />,
        complete(data) ? HOME_PAGE : NO_STORE,
      )
    },

    async tv(context) {
      let params = context.url.searchParams
      let season = params.has('winter') ? 'winter' : params.has('summer') ? 'summer' : ''
      // `/tv?4821` is the short form to type on a TV. `/tv?code=4821` works too.
      let code = params.get('code') ?? [...params.keys()].find(key => TV_CODE.test(key)) ?? null
      let opened: Loaded<TvScreen> = { value: null, error: null }
      if (code) {
        opened = TV_CODE.test(code) ? await attempt('TV layout', async () => {
          if (!(await allowTv(context.request, 'open'))) throw new Error('Too many tries')
          return screens.open(code!)
        }) : opened
      }
      // Keep a code that failed to load, so the TV can try it again by itself.
      let badCode = code && !opened.value && !opened.error ? code.slice(0, 12) : null
      if (badCode) code = null
      let query = [season, code].filter(Boolean).join('&')
      let tvHref = routes.tv.href() + (query ? '?' + query : '')
      let family = params.has('lem') || params.has('LEM')
      if (family || params.has('edit')) {
        return context.render(<TvEditPage shell={await loadShell()} tvHref={tvHref} family={family}
          code={code} playlist={opened.value?.playlist ?? null} />, NO_STORE)
      }
      let summer = season ? season === 'summer' : isSummerSeason()
      let [shell, report, summerForecast] = await Promise.all([
        loadShell(),
        summer ? Promise.resolve<Loaded<SnowReport>>({ value: null, error: null }) : attempt('snow report', getSnowReport),
        summer ? attempt('summer forecast', getSummerForecast) : Promise.resolve<Loaded<SummerForecast>>({ value: null, error: null }),
      ])
      return context.render(
        <TvPage shell={shell} summer={summer} report={report} summerForecast={summerForecast}
          tvHref={tvHref} code={code} screen={opened.value} badCode={badCode}
          conditions={params.has('conditions') || (!!opened.value?.conditions && !params.has('video'))} />,
        badCode ? { ...NO_STORE, status: 404 } : NO_STORE,
      )
    },

    async history(context) {
      let { season: comparison } = loadSeason(new Date())
      let [shell, season] = await Promise.all([loadShell(), comparison])
      return context.render(<HistoryPage shell={shell} season={season} />, season.value ? PUBLIC_PAGE : NO_STORE)
    },

    async audit(context) {
      let period = calendarPeriod(context.url.searchParams)
      let [shell, scriptEntry, calendar] = await Promise.all([
        loadShell({ staticPage: true }),
        assets.getScriptEntry('app/actions/public/calendar.ts'),
        attempt('calendar data', () => loadAccuracy(period)),
      ])
      return context.render(
        <CalendarPage shell={{ ...shell, scriptEntry }} period={period} calendar={calendar} />,
        calendar.value ? PUBLIC_PAGE : NO_STORE,
      )
    },

    async about(context) {
      let shell = await loadShell({ staticPage: true })
      return context.render(<AboutPage shell={shell} />, { headers: { 'Cache-Control': 'public, max-age=300' } })
    },
  },
})
