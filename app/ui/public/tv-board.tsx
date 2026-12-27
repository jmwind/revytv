import { clientEntry, css, on, ref } from 'remix/component'
import type { Handle } from 'remix/component'

import { Arrow, Snowflake, WeatherIcon, summerKind, weatherKind } from './icons.tsx'
import type { ForecastDayLite } from './forecast-strip.tsx'
import { freezingShort, trendOf } from './format.ts'
import { Sparkline } from './sparkline.tsx'
import { boxStyle, defaultLayout, parseLayout, readLayout, saveLayout, updateLayer, type Layer, type Layout } from './tv-layout.ts'
import { isDefaultPlaylist, readPlaylist, SKI_FILMS } from './tv-playlist.ts'
import { loadScreen, ownCode, saveScreen, ScreenError, type TvScreen } from './tv-screen.ts'
import { TvCodeEntry } from './tv-code-entry.tsx'
import { TvPlayer } from './tv-player.tsx'
import { bustCache } from './webcams.tsx'

export interface SummerDayLite {
  date: string
  tempMax: number | null
  summitTempMax: number | null
  condition: string
}

export interface TickerItem {
  label: string
  value: string
}

export interface TvBoardProps {
  editHref: string
  switchHref: string
  /** The TV code in the address, and what it opened */
  code: string | null
  screen: TvScreen | null
  /** A code that isn't in use */
  badCode: string | null
  screenHref: string
  conditions: boolean
  summer: boolean
  forecast: ForecastDayLite[]
  summerForecast: SummerDayLite[]
  synopsis?: string | null
  ticker: TickerItem[]
  cams: Array<{ id: string; name: string; url: string }>
  snowReportHref: string
  summerForecastHref: string
  error: string | null
}

const REFRESH_MS = 10 * 60 * 1000

const SUMMER_QUOTES = [
  'Sitting is for chairlifts. Go rip something.',
  'The couch will still be here after your run. Probably.',
  'Loam today, laundry tomorrow.',
  'Send it now, explain it to your knees later.',
  'Gravity is free. Use all of it.',
  "You miss 100% of the sends you don't send.",
  'Brake less, grin more.',
  'The trail called. It said stop scrolling.',
  'Berms before emails. Always.',
  'Dropper post down, standards up.',
  'Fresh loam smells better than any candle.',
  'Your bike is judging you from the garage.',
  'Skip leg day. Do a lap instead.',
  'If in doubt, gas it out.',
  'Mud is just trail glitter.',
  'Elevation gain is the only gain that counts.',
  'Sunscreen, snacks, send. In that order.',
  'The alpine does not care about your inbox.',
  'Ride like the chairlift closes in five minutes.',
  'Type 2 fun is still fun. Eventually.',
  'Go touch grass. At 40 km/h.',
  'The best time to ride was yesterday. Second best is now.',
  'Climb it so you can bomb it.',
  'Your excuses don’t have suspension.',
  'Do it for the after-ride burrito.',
  'Rocks are just nature’s features.',
  'Less doom scrolling, more Doomsday laps.',
  'Ride now. Adult later.',
]

const style = css({
  position: 'absolute', inset: 0,
  '@media (max-width: 820px), (max-height: 480px)': { display: 'none' },
  '&[data-editing]': {
    background: 'radial-gradient(rgb(255 255 255 / 0.11) 1px, transparent 1px), color-mix(in srgb, var(--route-on-dark) 12%, black)',
    backgroundSize: '18px 18px',
  },
  '& .tv-stage': {
    position: 'absolute', inset: 0, overflow: 'hidden', transformOrigin: 'top left',
    background: 'var(--paper)', color: '#fff',
  },
  '& .tv-stage[data-conditions]::after': {
    content: '""', position: 'absolute', inset: 0, pointerEvents: 'none',
    background: 'radial-gradient(ellipse at center, color-mix(in srgb, var(--route-on-dark) 20%, transparent), transparent 70%)',
  },
  '& [data-layer]': {
    position: 'absolute', pointerEvents: 'none', containerType: 'size', margin: 0,
    textShadow: '0 1px 3px rgb(0 0 0 / 0.7)',
  },
  '& .conditions': {
    display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', gap: '10%',
  },
  '& .conditions h1': {
    display: 'flex', alignItems: 'center', gap: '0.2em',
    font: '500 min(10cqw, 22cqh) var(--font-serif)',
  },
  '& .conditions svg': { color: 'var(--route-on-dark)', width: '0.85em', height: '0.85em' },
  '& .conditions p, & .conditions dt': {
    font: '500 min(3cqw, 7cqh) var(--font-mono)', color: 'var(--route-on-dark)',
    textTransform: 'uppercase', letterSpacing: '0.09em',
  },
  '& .conditions dl': { display: 'flex', gap: '5cqw', margin: 0, textAlign: 'center' },
  '& .conditions dd': { margin: 0, font: '600 min(8cqw, 18cqh) var(--font-cond)' },
  '& figure': { background: 'rgb(0 0 0 / 0.35)', overflow: 'hidden' },
  '& figure img': { width: '100%', height: '100%', objectFit: 'cover', opacity: 0, transition: 'opacity 400ms var(--ease-out)' },
  '& figure.loaded img': { opacity: 1 },
  '& figcaption': {
    position: 'absolute', inset: 'auto 0 0', padding: '7% 3% 2%',
    background: 'linear-gradient(transparent, rgb(0 0 0 / 0.66))',
    fontSize: 'min(4.7cqw, 12cqh)', fontWeight: 600, letterSpacing: '0.01em',
  },
  '& .replay': { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' },
  '& .replay[hidden]': { display: 'none' },
  '& .age': {
    position: 'absolute', top: '5%', right: '3%', padding: '0.3em 0.55em',
    background: 'rgb(5 8 12 / 0.8)', borderRadius: 'var(--radius-s)', font: '600 min(5cqw, 10cqh) var(--font-mono)',
  },
  '& .overlay': {
    background: 'rgb(5 8 12 / 0.78)', borderRadius: 'var(--radius-m)', overflow: 'hidden',
    display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center',
  },
  '& .overlay .heading': {
    color: 'var(--route-on-dark)', font: '500 min(10cqw, 16cqh) var(--font-mono)',
    textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: '0.3em',
  },
  '& .overlay strong': { fontFamily: 'var(--font-cond)', lineHeight: 1, textAlign: 'center', maxWidth: '94%', textWrap: 'balance' },
  '& .overlay small': { fontSize: '0.52em', fontWeight: 500 },
  '& .overlay .wind': { display: 'block', whiteSpace: 'nowrap' },
  '& .synopsis .heading': { fontSize: 'min(2cqw, 9cqh)' },
  '& .synopsis p': { width: '94%', textAlign: 'center', lineHeight: 1.26, textWrap: 'pretty' },
  '& .board': { display: 'flex', alignItems: 'center', flexDirection: 'column', justifyContent: 'center' },
  '& .board.Fade::before': {
    content: '""', position: 'absolute', inset: '-55% 0 0', zIndex: -1,
    background: 'linear-gradient(to top, rgb(5 8 12 / 0.94), rgb(5 8 12 / 0.75) 45%, transparent)',
  },
  '& .board.Panel': { background: 'rgb(5 8 12 / 0.78)', borderRadius: 'var(--radius-m)' },
  '& .quote': {
    fontSize: 'min(2cqw, 10cqh)', fontWeight: 500, fontStyle: 'italic',
    transition: 'opacity 500ms var(--ease-out)', marginBottom: '4cqh',
  },
  '& .days': { display: 'grid', lineHeight: 1.1, gap: '0.6em 1.2em', alignItems: 'start' },
  '& .day': { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.32em', width: '6em' },
  '& .day .spark': { height: '1em' },
  '& .day .spark svg': { width: '3.6em', height: '100%' },
  '& .day .name': { fontWeight: 600 },
  '& .day .icon': { color: 'rgb(255 255 255 / 0.8)', display: 'flex' },
  '& .day .icon svg': { width: '1.85em', height: '1.85em' },
  '& .day.snow .icon, & .day.snow .amount, & .day .up': { color: '#7ee2ac' },
  '& .day.calm .icon, & .day.calm .amount, & .day .down': { color: '#ff9a8c' },
  '& .day .amount': {
    fontFamily: 'var(--font-cond)', fontWeight: 600, fontSize: '2.5em', lineHeight: 1,
    letterSpacing: '-0.02em', display: 'flex', alignItems: 'baseline', gap: '0.06em',
  },
  '& .day .amount small': { fontSize: '0.4em', fontWeight: 500, color: 'rgb(255 255 255 / 0.8)' },
  '& .day .delta': { display: 'inline-flex', alignItems: 'center', gap: '0.2em', fontWeight: 600, minHeight: '1.1em' },
  '& .day .delta.flat, & .day .fl, & .day .temps': { color: 'rgb(255 255 255 / 0.78)' },
  '& .day .temps': { display: 'flex', gap: '0.6em', textAlign: 'center' },
  '& .day .temps b': { display: 'block', fontFamily: 'var(--font-cond)', fontWeight: 600, fontSize: '2em', color: '#fff' },
  '& .notice': {
    position: 'absolute', left: '50%', top: '12px', transform: 'translateX(-50%)', zIndex: 20,
    color: 'var(--down)', background: 'var(--panel)', padding: '6px 12px',
  },
  '& .ticker': { overflow: 'hidden', display: 'flex', alignItems: 'center', whiteSpace: 'nowrap' },
  '& .track': { display: 'flex', flexShrink: 0, animation: 'ticker 60s linear infinite', fontSize: '40cqh' },
  '& .cycle': { display: 'flex', justifyContent: 'space-around', minWidth: '100cqw' },
  '& .item': { display: 'inline-flex', gap: '0.5em', padding: '0 1.5em', borderRight: '1px solid rgb(255 255 255 / 0.14)' },
  '& .label': { color: 'rgb(255 255 255 / 0.7)' },
  '& .value': { fontWeight: 600 },
  '@keyframes ticker': { from: { transform: 'translateX(0)' }, to: { transform: 'translateX(-50%)' } },
})

function summerDayLabel(date: string, index: number): string {
  if (index === 0) return 'Today'
  return new Date(`${date}T12:00:00`).toLocaleDateString('en-CA', { weekday: 'short' })
}

function GnormReplay(handle: Handle) {
  let canvas: HTMLCanvasElement
  let age: HTMLElement
  handle.queueTask(() => {
    let reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
    let playback: AbortController | undefined
    let timer: ReturnType<typeof setTimeout>
    function stop() {
      clearTimeout(timer)
      playback?.abort()
    }
    function sync() {
      stop()
      if (document.hidden || reducedMotion.matches || handle.signal.aborted) return
      // Show the live view first and keep archive traffic off the initial load.
      timer = setTimeout(() => {
        playback = new AbortController()
        let signal = playback.signal
        import('./tv-gnorm.ts').then(({ playGnorm }) => {
          if (!signal.aborted) return playGnorm(canvas, age, signal)
        }).catch(() => {}) // Keep the live image when replay is unavailable.
      }, 3000)
    }
    reducedMotion.addEventListener('change', sync, { signal: handle.signal })
    document.addEventListener('visibilitychange', sync, { signal: handle.signal })
    handle.signal.addEventListener('abort', stop)
    sync()
  })
  return () => (
    <>
      <canvas class="replay" width={640} height={360} hidden mix={ref(node => { canvas = node })} />
      <span class="age" mix={ref(node => { age = node })}>Now</span>
    </>
  )
}

export const TvBoard = clientEntry(import.meta.url, function TvBoard(handle: Handle<TvBoardProps>) {
  let forecast = handle.props.forecast
  let summerForecast = handle.props.summerForecast
  let ticker = handle.props.ticker
  let synopsis = handle.props.synopsis
  let error = handle.props.error
  let stamp = Date.now()
  let loaded = new Set<string>()
  // Wait for the viewport and local visibility preferences before fetching any camera.
  let showCameras = false
  let quote = ''
  let quoteVisible = true

  // Pick up changes made to this TV code from the browser that owns it.
  let refreshScreen = async (signal: AbortSignal) => {
    let { code, screenHref } = handle.props
    if (!code || Editor || entering) return
    let next = await loadScreen(screenHref, code, signal).catch(() => null)
    if (!next || signal.aborted || Editor || JSON.stringify(next) === JSON.stringify(screen)) return
    if (!screen || next.conditions !== screen.conditions || JSON.stringify(next.playlist) !== JSON.stringify(screen.playlist)) {
      location.reload()
      return
    }
    screen = next
    saved = layout = parseLayout(next.layout, defaults) ?? layout
  }

  let refresh = async (signal: AbortSignal) => {
    await refreshScreen(signal)
    try {
      if (handle.props.summer) {
        let res = await fetch(handle.props.summerForecastHref, { signal })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        let data = (await res.json()) as { forecast: SummerDayLite[] }
        summerForecast = data.forecast
      } else {
        let res = await fetch(handle.props.snowReportHref, { signal })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        let data = (await res.json()) as TickerSource & { forecast: ForecastDayLite[] }
        forecast = data.forecast
        ticker = tickerItems(data)
        synopsis = data.synopsis
      }
      error = null
    } catch (caught) {
      if (signal.aborted) return
      error = caught instanceof Error ? caught.message : 'Refresh failed'
    }
    stamp = Date.now()
    loaded.clear()
    handle.update()
  }

  handle.queueTask(() => {
    if (handle.signal.aborted) return
    defaults = defaultLayout(handle.props.cams, handle.props.summer, innerWidth / innerHeight)
    saved = layout = screen ? parseLayout(screen.layout, defaults) ?? defaults : readLayout(defaults)
    owned = ownCode(handle.props.code)
    let small = matchMedia('(max-width: 820px), (max-height: 480px)')
    function syncScreen() {
      showCameras = !small.matches
      handle.update()
    }
    syncScreen()
    small.addEventListener('change', syncScreen, { signal: handle.signal })
    let timer = setInterval(() => {
      if (!small.matches) refresh(handle.signal)
    }, REFRESH_MS)
    handle.signal.addEventListener('abort', () => clearInterval(timer))

    if (handle.props.summer) {
      let last = -1
      let next = () => {
        if (small.matches || !layout.forecast.quote) return
        let i = Math.floor(Math.random() * SUMMER_QUOTES.length)
        if (i === last) i = (i + 1) % SUMMER_QUOTES.length
        last = i
        quoteVisible = false
        handle.update()
        setTimeout(() => {
          quote = SUMMER_QUOTES[i]!
          quoteVisible = true
          handle.update()
        }, 500)
      }
      next()
      let q = setInterval(next, 12_000)
      handle.signal.addEventListener('abort', () => clearInterval(q))
    }
  })

  let stage: HTMLDivElement
  let defaults = defaultLayout(handle.props.cams, handle.props.summer)
  let { screen, badCode } = handle.props
  let saved = screen?.layout ?? defaults
  let entering = !!badCode
  let entryError = badCode ? `No TV layout uses ${badCode}. Check the code and try again.` : ''
  /** The code this browser saves to */
  let owned: string | null = null
  let layout = saved
  let Editor: typeof import('./tv-layout-editor.tsx').LayoutEditor | undefined
  let notice = handle.props.code && !screen ? `Could not open TV code ${handle.props.code}. Trying again soon.` : ''
  let opening = false

  async function editLayout() {
    if (opening) return
    opening = true
    try {
      let mod = await import('./tv-layout-editor.tsx')
      if (handle.signal.aborted) return
      Editor = mod.LayoutEditor
      notice = ''
    } catch {
      notice = 'Could not load the layout editor. Try again.'
    } finally {
      opening = false
      if (!handle.signal.aborted) handle.update()
    }
  }

  // Keep the layout here, and on the server under a code any TV can open.
  async function saveTv(next: Layout, asNew: boolean) {
    let { code, conditions, screenHref } = handle.props
    let kept = false
    if (!code) {
      try {
        saveLayout(next)
        saved = next
        kept = true
      } catch {
        // The code still carries the layout to the TV.
      }
    }
    let playlist = code ? screen?.playlist ?? null : readPlaylist()
    if (playlist && isDefaultPlaylist(playlist)) playlist = null
    let full = { layout: next, playlist, conditions }
    try {
      let result = await saveScreen(screenHref, full, asNew ? null : owned, code)
      if (result === code) screen = full
      if (!code) owned = result
      return result
    } catch (caught) {
      let reason = caught instanceof ScreenError ? caught.message : 'Could not save the TV code. Try again in a moment.'
      throw new ScreenError((kept ? 'Saved in this browser only. ' : '') + reason)
    }
  }

  function enterCode(open: boolean) {
    entering = open
    entryError = ''
    handle.update()
    if (!open) handle.queueTask(() => stage.querySelector<HTMLButtonElement>('[aria-label="TV menu"]')?.focus())
  }

  function toggleTicker() {
    let tickerLayer = layout.layers.find(l => l.id === 'ticker')!
    layout = saved = updateLayer(layout, 'ticker', { visible: !tickerLayer.visible })
    // A TV showing a code keeps the shared layout. This only changes the visit.
    if (!handle.props.code) try {
      saveLayout(layout)
      notice = ''
    } catch {
      notice = 'Ticker changed for this visit only. Browser storage is unavailable.'
    }
    handle.update()
  }

  return () => {
    let { summer, cams, conditions, editHref, switchHref } = handle.props
    let settings = layout.forecast
    let stats = ticker.filter(t => ['New snow', '24 h', 'Base'].includes(t.label))
    let items = ticker.filter(t => layout.ticker.fields.includes(t.label))
    let layers = layout.layers.filter(({ id }) => {
      if (id === 'summary') return conditions
      return !summer || (id !== 'ticker' && id !== 'synopsis' && !id.startsWith('stat:'))
    })
    let periods = (summer ? summerForecast : forecast).slice(0, settings.periods)
    // Bound the type by both dimensions, including the space each optional row takes.
    let rows = Math.min(settings.rows, Math.max(1, periods.length))
    let columns = Math.max(1, Math.ceil(periods.length / rows))
    let lines = summer ? 5 :
      4.5 + (settings.trends ? 3 : 0) + (settings.freezing ? 1.5 : 0)
    let height = summer && settings.quote ? 72 : 89
    let fontSize = 'min(' + 94 / (columns * 7.2) + 'cqw, ' +
      height / (rows * (lines + (settings.icons ? 2.3 : 0)) + (rows - 1) * 0.6) + 'cqh)'

    function renderLayer(layer: Layer, index: number) {
      let { id, visible, opacity, radius } = layer
      if (!visible) return null
      let position = { ...boxStyle(layer), opacity: opacity / 100, zIndex: index + 2 }

      if (id === 'summary') return (
        <div key={id} data-layer={id} style={position} class="conditions">
          <p>Revelstoke Mountain Resort</p>
          <h1><Snowflake /> Truflake</h1>
          {stats.length ? (
            <dl>{stats.map(t => <div key={t.label}><dt>{t.label}</dt><dd>{t.value}</dd></div>)}</dl>
          ) : null}
        </div>
      )
      if (id === 'synopsis') {
        let text = synopsis || 'Weather synopsis unavailable'
        let lines = Math.max(1, Math.ceil(Math.sqrt(text.length / 15)))
        return (
          <div key={id} data-layer={id} class="overlay synopsis" style={position}>
            <span class="heading">Weather synopsis</span>
            <p style={{ fontSize: 'min(' + 160 * lines / Math.max(60, text.length) + 'cqw, ' + 59 / lines + 'cqh)' }}>{text}</p>
          </div>
        )
      }
      if (id.startsWith('stat:')) {
        let field = id.slice(5)
        let value = ticker.find(t => t.label === field)?.value ?? '–'
        let parts = /^(-?[0-9.]+)(.*)$/.exec(value)
        let number = parts?.[1] ?? value
        let unit = parts?.[2] ?? ''
        let wind = field === 'Wind'
        let width = 160 / Math.max(4, number.length + (wind ? 0 : unit.length / 2))
        let height = wind ? 46 : 60
        if (field === 'Sky') {
          // A description like "Cloudy with sunny periods" needs several lines.
          let longest = Math.max(...value.split(/\s+/).map(word => word.length))
          let columns = Math.max(5, longest, Math.ceil(Math.sqrt(value.length * 3)))
          width = 155 / columns
          height = 62 / Math.max(1, Math.ceil(value.length / columns))
        }
        let windSize = 'min(' + Math.min(13, 165 / unit.trim().length) + 'cqw, 18cqh)'
        return (
          <div key={id} data-layer={id} class="overlay" style={position}>
            {layer.label ? <span class="heading">{field}</span> : null}
            <strong style={{ fontSize: 'min(' + width + 'cqw, ' + height + 'cqh)' }}>
              {number}{unit ? <small class={wind ? 'wind' : undefined} style={wind ? { fontSize: windSize } : undefined}>{unit}</small> : null}
            </strong>
          </div>
        )
      }
      if (id === 'ticker') return (
        <div key={id} data-layer={id} class="ticker" aria-hidden="true"
          style={{ ...position, background: 'rgb(5 8 12 / ' + layout.ticker.shade + '%)' }}>
          <div class="track" style={{ animationDuration: layout.ticker.seconds + 's' }}>
            {[0, 1].map(rep => (
              <div class="cycle" key={rep}>
                {items.map(t => (
                  <span key={t.label} class="item">
                    <span class="label">{t.label}</span>
                    <span class="value">{t.value}</span>
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>
      )
      if (id === 'forecast') return (
        <div key={id} data-layer={id} class={'board ' + settings.style} style={position}>
          {summer && settings.quote ? <div class="quote" style={{ opacity: quoteVisible ? 1 : 0 }}>{quote}</div> : null}
          {!periods.length ? <span>Forecast unavailable</span> : null}
          <div class="days" style={{ fontSize, gridTemplateColumns: 'repeat(' + columns + ', 6em)' }}>
            {periods.map((d, i) => {
              if ('date' in d) return (
                <div key={d.date} class="day">
                  <span class="name">{summerDayLabel(d.date, i)}</span>
                  {settings.icons ? <span class="icon"><WeatherIcon kind={summerKind(d.condition)} /></span> : null}
                  <span class="temps">
                    <span><b>{d.tempMax != null ? d.tempMax + '°' : '–'}</b>Base</span>
                    <span><b>{d.summitTempMax != null ? d.summitTempMax + '°' : '–'}</b>Peak</span>
                  </span>
                </div>
              )
              let trend = trendOf(d.history)
              let tone = settings.color ? (d.amount > 0 ? 'snow' : 'calm') : ''
              return (
                <div key={(d.actualDate ?? '') + ':' + i} class={'day ' + tone}>
                  <span class="name">{d.day}</span>
                  {settings.icons ? <span class="icon"><WeatherIcon kind={weatherKind(d.description, d.amount)} /></span> : null}
                  <span class="amount">{d.amount}<small>cm</small></span>
                  {settings.trends ? (
                    <>
                      <span class={'delta ' + trend.direction}>
                        {trend.direction === 'flat' ? (d.history.length > 1 ? '±0' : '') :
                          <><Arrow dir={trend.direction} />{Math.abs(trend.change)}</>}
                      </span>
                      <span class="spark"><Sparkline history={d.history} width={48} height={14} /></span>
                    </>
                  ) : null}
                  {settings.freezing ? <span class="fl">{freezingShort(d.freezingLevel)}</span> : null}
                </div>
              )
            })}
          </div>
        </div>
      )
      let cam = cams.find(c => c.id === id)!
      return (
        <figure key={id} data-layer={id} style={{ ...position, borderRadius: radius + 'px' }} class={loaded.has(id) ? 'loaded' : undefined}>
          <img loading="lazy" src={showCameras ? bustCache(cam.url, stamp) : undefined} alt={cam.name + ' webcam'}
            mix={on('load', () => {
              loaded.add(id)
              handle.update()
            })} />
          {id === 'gnorm' && showCameras && loaded.has(id) ? <GnormReplay /> : null}
          {layer.label ? <figcaption>{cam.name}</figcaption> : null}
        </figure>
      )
    }

    return (
      <div mix={style} data-editing={Editor ? '' : undefined}>
        <div class="tv-stage" data-conditions={conditions ? '' : undefined} mix={ref(node => { stage = node })}>
          <TvPlayer conditions={conditions} editHref={editHref} switchHref={switchHref} summer={summer}
            editing={!!Editor || entering} code={handle.props.code} canEdit={!handle.props.code || !!owned}
            playlist={screen ? screen.playlist ?? SKI_FILMS : null} enterCode={() => enterCode(true)} editLayout={editLayout} toggleTicker={toggleTicker}
            showTicker={layers.some(l => l.id === 'ticker' && l.visible)} />
          {layers.map(renderLayer)}
          {notice || error ? <div role="status" class="notice">{notice || 'Could not refresh: ' + error}</div> : null}
        </div>
        {Editor ? (
          <Editor stage={stage} layout={layout} defaults={defaults} layers={layers} cams={cams} summer={summer}
            code={owned} save={saveTv}
            change={next => { layout = next; handle.update() }}
            close={(commit, code) => {
              if (code && handle.props.code && code !== handle.props.code) {
                location.assign('/tv?' + code)
                return
              }
              if (commit) saved = layout
              else layout = saved
              Editor = undefined
              handle.update()
            }} />
        ) : null}
        {entering ? <TvCodeEntry screenHref={handle.props.screenHref} error={entryError} close={() => enterCode(false)} /> : null}
      </div>
    )
  }
})

export interface TickerSource {
  synopsis?: string | null
  weather: { alpineTemp?: number; condition?: string; windSpeed?: number; windDirection?: string }
  snow: {
    newSnow?: number
    lastHour?: number
    twentyFourHour?: number
    fortyEightHour?: number
    sevenDay?: number
    baseDepth?: number
    seasonTotal?: number
  }
}

export function tickerItems(data: TickerSource): TickerItem[] {
  let w = data.weather
  let s = data.snow
  return [
    { label: 'Alpine', value: w.alpineTemp != null ? `${w.alpineTemp}°C` : '–' },
    { label: 'Sky', value: w.condition ?? '–' },
    { label: 'Wind', value: w.windSpeed != null ? `${w.windSpeed} km/h ${w.windDirection ?? ''}`.trim() : '–' },
    { label: 'New snow', value: `${s.newSnow ?? 0} cm` },
    { label: 'Last hour', value: `${s.lastHour ?? 0} cm` },
    { label: '24 h', value: `${s.twentyFourHour ?? 0} cm` },
    { label: '48 h', value: `${s.fortyEightHour ?? 0} cm` },
    { label: '7 days', value: `${s.sevenDay ?? 0} cm` },
    { label: 'Base', value: `${s.baseDepth ?? 0} cm` },
    { label: 'Season', value: `${s.seasonTotal ?? 0} cm` },
  ]
}
