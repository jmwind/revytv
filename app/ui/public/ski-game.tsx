import { css, on, ref, type Handle } from 'remix/component'
import type { Texture, WebGLRenderer } from './terrain-three.ts'
import { buildCourse, descent, routes, type Controls, type Grid } from './ski-course.ts'
import { snowAudio } from './ski-audio.ts'
import type { FreeMountain } from './ski-wild.ts'
import { skiScene } from './ski-scene.ts'

const style = css({
  position: 'absolute',
  inset: 0,
  zIndex: 10,
  touchAction: 'none',
  outline: 'none',
  '--gap': 'clamp(12px, 3vw, 42px)',
  '--glass': 'color-mix(in srgb, var(--panel) 94%, transparent)',
  '& button': {
    background: 'var(--glass)',
    color: 'var(--ink)',
    borderRadius: '6px',
    border: '1px solid var(--rule)',
    padding: '10px 15px',
    cursor: 'pointer',
    fontWeight: 600,
    touchAction: 'none',
  },
  '& button:hover': { background: 'var(--panel-2)' },
  '& button:active, & button[aria-pressed=true], & .drop': {
    background: 'var(--route)',
    color: 'var(--route-ink)',
  },
  '& .drop:hover': { background: 'var(--ink)', color: 'var(--paper)' },
  '& .chrome, & .pads, & .card': { position: 'absolute', left: 'max(var(--gap),env(safe-area-inset-left))' },
  '& .chrome, & .pads': {
    right: 'max(var(--gap),env(safe-area-inset-right))',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '5px',
  },
  '& .chrome': { top: 'max(var(--gap),env(safe-area-inset-top))' },
  '& .chrome > div': { display: 'flex', gap: '6px' },
  '& .title, & .speed': {
    color: 'var(--ink)',
    background: 'var(--glass)',
    padding: '8px 14px',
    borderRadius: '6px',
    fontWeight: 600,
  },
  '& .title': { fontFamily: 'var(--font-cond)', fontSize: '19px' },
  '& .card': {
    width: 'min(325px,40vw)',
    top: '50%',
    transform: 'translateY(-50%)',
    background: 'var(--glass)',
    borderRadius: '10px',
    padding: '22px',
    boxShadow: '0 10px 40px rgb(10 29 51 / .17)',
  },
  '& .eyebrow, & small, & .toast': {
    font: '600 11px var(--font-mono)',
    letterSpacing: '.055em',
    textTransform: 'uppercase',
  },
  '& .eyebrow': { color: 'var(--route)' },
  '& h2': { font: '500 36px/1.08 var(--font-serif)', margin: '9px 0 12px' },
  '& .runs': { display: 'grid', gap: '4px', marginBottom: '12px' },
  '& .runs button': {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '10px',
    fontSize: '16px',
  },
  '& .runs small': { fontSize: '10px' },
  '& .card p': { color: 'var(--ink-2)', fontSize: '14px', lineHeight: 1.4, marginBlock: '9px' },
  '& .actions': { display: 'flex', gap: '5px', marginTop: '13px' },
  '& .actions button': { flex: 1, paddingInline: '8px' },
  '& .pads': { bottom: 'max(var(--gap),env(safe-area-inset-bottom))', alignItems: 'end' },
  '& .pads div': { display: 'flex', gap: '5px' },
  '& .pads button': { fontSize: '15px', height: '52px', minWidth: '54px', padding: '7px' },
  '& .pads .turn': { fontSize: '23px' },
  '& .speed': { font: '600 26px var(--font-cond)', display: 'flex', alignItems: 'baseline', gap: '6px' },
  '& .line': {
    position: 'absolute',
    top: 'max(var(--gap),env(safe-area-inset-top))',
    left: '50%',
    transform: 'translateX(-50%)',
    font: '600 13px var(--font-mono)',
    background: 'var(--glass)',
    padding: '9px 14px',
    borderRadius: '5px',
    whiteSpace: 'nowrap',
  },
  '@media (max-width: 720px)': {
    '& .line': {
      top: 'calc(max(var(--gap),env(safe-area-inset-top)) + 47px)',
      left: 'auto',
      right: 'var(--gap)',
      transform: 'none',
    },
  },
  '& button.overhead': {
    position: 'absolute',
    right: 'max(var(--gap),env(safe-area-inset-right))',
    top: 'calc(max(var(--gap),env(safe-area-inset-top)) + 51px)',
    width: 'clamp(110px, 29vw, 210px)',
    padding: 0,
    overflow: 'hidden',
    border: '2px solid var(--glass)',
    borderRadius: '12px',
    boxShadow: '0 2px 12px rgb(0 20 45 / .25)',
  },
  '& .overhead canvas': { position: 'static', width: '100%', height: 'auto' },
  '& .overhead span': {
    display: 'block',
    padding: '4px',
    font: '600 11px var(--font-cond)',
    color: 'var(--ink)',
    background: 'var(--panel)',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  '@media (max-height: 510px)': {
    '& button.overhead': { width: 'clamp(96px, 34vh, 138px)' },
  },
  '& .toast': {
    position: 'absolute',
    top: '23%',
    left: '50%',
    transform: 'translateX(-50%)',
    padding: '6px 12px',
    borderRadius: '4px',
    background: 'var(--glass)',
    color: 'var(--ink)',
  },
  '& .toast:empty': { display: 'none' },
  '& .progress': {
    position: 'absolute',
    left: 0,
    top: 0,
    width: '100%',
    height: '5px',
    transformOrigin: 'left',
    background: 'var(--route)',
  },
  '& .readings': {
    position: 'absolute',
    left: 'var(--gap)',
    top: 'calc(max(var(--gap),env(safe-area-inset-top)) + 52px)',
    display: 'grid',
    gap: '4px',
    justifyItems: 'start',
  },
  '& .readings small': { background: 'var(--glass)', padding: '5px 9px', borderRadius: '4px' },
  '@media (max-width: 760px) and (min-height: 551px)': {
    '& .card': {
      top: 'auto',
      bottom: 'max(var(--gap),env(safe-area-inset-bottom))',
      transform: 'none',
      width: 'calc(100% - 2 * var(--gap))',
      padding: '14px',
    },
    '& .runs': { display: 'flex', marginBottom: 0 },
    '& .runs button': { flex: 1, flexDirection: 'column', fontSize: '14px', padding: '7px 3px', gap: '3px' },
    '& .runs small': { fontSize: '9px' },
    '& h2': { fontSize: '25px', marginBlock: '5px' },
    '& .eyebrow': { display: 'none' },
    '& .card p': { marginBlock: '5px', fontSize: '13px' },
    '& .actions': { marginTop: '6px' },
  },
  '@media (max-width: 550px), (max-height: 550px)': {
    '& .chrome button, & .title': { fontSize: '14px', padding: '8px 9px' },
    '& .pads button': { minWidth: '43px', fontSize: '13px', padding: '5px' },
    '& .pads div': { gap: '3px' },
    '& .readings': { top: 'calc(max(var(--gap),env(safe-area-inset-top)) + 43px)' },
    '& .keys': { display: 'none' },
  },
  '@media (max-width: 370px)': {
    '& .chrome button, & .title': { fontSize: '13px', paddingInline: '6px', whiteSpace: 'nowrap' },
    '& .toast': { top: 'max(175px, 23%)' },
  },
  '@media (max-height: 550px)': {
    '& .card': {
      top: 'auto',
      bottom: '8px',
      transform: 'none',
      padding: '10px',
      maxHeight: 'calc(100% - 70px)',
      overflowY: 'auto',
      width: 'min(295px, 100% - 2 * var(--gap))',
    },
    '& .runs': { gap: '2px', marginBottom: '4px' },
    '& .runs button': { padding: '5px', fontSize: '13px' },
    '& .eyebrow': { display: 'none' },
    '& .card p': { fontSize: '12px', marginBlock: '4px' },
    '& h2': { fontSize: '21px', marginBlock: '4px' },
    '& .actions': { marginTop: '6px' },
  },
})

interface GameProps {
  grid: Grid
  renderer: WebGLRenderer
  valley: Texture
  lite: boolean
  selected: string
  free?: FreeMountain
  leave: (pick?: boolean) => void
}

const actions = new Map([
  ['ArrowLeft', 'left'],
  ['KeyA', 'left'],
  ['ArrowRight', 'right'],
  ['KeyD', 'right'],
  ['ArrowUp', 'tuck'],
  ['KeyW', 'tuck'],
  ['ArrowDown', 'brake'],
  ['KeyS', 'brake'],
  ['Space', 'jump'],
])

export function SkiGame(handle: Handle<GameProps>) {
  let { renderer, grid, lite, valley, leave, selected, free } = handle.props
  let route = routes.find((r) => selected.startsWith(r.name)) ?? routes[0]!
  let course = free ? undefined : buildCourse(grid, route)
  let run = free?.run ?? descent(course!)
  let minimap: HTMLCanvasElement
  let wide = false
  let areaLabel: HTMLElement
  function updateMap(force = false) {
    if (!free || !minimap || !areaLabel) return
    let name = free.drawMap(minimap, run.state, wide, force)
    if (areaLabel.textContent !== name) areaLabel.textContent = name
  }
  let sound: ReturnType<typeof snowAudio> | undefined
  let best = 0
  let guide: HTMLElement
  let world: ReturnType<typeof skiScene> | undefined
  let mode: 'choose' | 'playing' | 'paused' | 'finish' = free ? 'playing' : 'choose'
  let host: HTMLDivElement,
    speed: HTMLElement,
    time: HTMLElement,
    count: HTMLElement,
    toast: HTMLElement,
    progress: HTMLElement
  let keys = new Set<string>(),
    touches = new Map<number, string>()
  let input: Controls = { steer: 0, tuck: false, brake: false, jump: false }
  let frame = 0,
    previous = 0,
    messageUntil = 0
  function held(name: string) {
    if (keys.has(name)) return true
    for (let action of touches.values()) if (action === name) return true
    return false
  }
  function result() {
    return run.state.time + (course!.gates.length - run.state.hits) * 3
  }
  function record() {
    let score = result(),
      key = 'ski-revy:v1:' + route.name
    try {
      best = Math.min(Number(localStorage.getItem(key)) || Infinity, score)
      localStorage.setItem(key, String(best))
    } catch {
      best = 0
    }
  }
  function toggleSound() {
    if (sound) {
      void sound.dispose()
      sound = undefined
    } else {
      sound = snowAudio()
    }
    handle.update()
  }
  function stop() {
    cancelAnimationFrame(frame)
    previous = 0
    keys.clear()
    touches.clear()
    input = { steer: 0, tuck: false, brake: false, jump: false }
  }
  function pause() {
    if (mode !== 'playing') return
    stop()
    void sound?.pause()
    mode = 'paused'
    handle.update()
  }
  function start(restart: boolean) {
    stop()
    if (restart && course) {
      run = descent(course)
      world?.select(course)
      messageUntil = 0
    }
    mode = 'playing'
    void sound?.resume()
    host.focus({ preventScroll: true })
    handle.update()
    frame = requestAnimationFrame(tick)
  }
  function choose(next = route) {
    stop()
    mode = 'choose'
    route = next
    course = buildCourse(grid, route)
    run = descent(course)
    world?.select(course)
    world?.draw(run.state, input, 0, true)
    messageUntil = 0
    handle.update()
  }
  function tick(now: number) {
    if (mode !== 'playing') return
    let dt = previous ? Math.min(0.08, (now - previous) / 1000) : 0
    previous = now
    input.steer = Number(held('right')) - Number(held('left'))
    input.tuck = held('tuck')
    input.brake = held('brake')
    let p = run.state,
      last = p.next,
      hits = p.hits
    for (let t = dt; t > 0; t -= 1 / 120) {
      run.step(Math.min(t, 1 / 120), input)
      input.jump = false
    }
    world?.draw(p, input, dt, false)
    sound?.update(p, input, p.hits > hits)
    let kmh = Math.round(p.speed * 3.6) + ''
    if (speed.textContent !== kmh) speed.textContent = kmh
    if (free) {
      updateMap()
      let elevation = Math.round(p.elevation + 440) + ' m elev'
      let distance = Math.round(p.s) + ' m skied'
      if (time.textContent !== elevation) time.textContent = elevation
      if (count.textContent !== distance) count.textContent = distance
    } else if (course) {
      let gate = course.gates[p.next]
      let cue = gate && Math.abs(gate.x - p.x) > gate.radius * 0.75 ? (gate.x < p.x ? '←' : '→') : '↑'
      let hint = gate
        ? cue + ' ' + Math.ceil(gate.s - p.s) + ' m'
        : 'Finish · ' + Math.ceil(course.length - p.s) + ' m'
      if (guide.textContent !== hint) guide.textContent = hint
      time.textContent = p.time.toFixed(1) + ' s'
      count.textContent = p.hits + ' / ' + course.gates.length + ' gates'
      progress.style.transform = 'scaleX(' + p.s / course.length + ')'
    }
    if (p.next !== last) {
      toast.textContent = p.hits > hits ? 'Gate clear' : 'Missed gate'
      messageUntil = p.time + 0.85
    } else if (p.time > messageUntil) toast.textContent = p.air > 0 ? p.airTime.toFixed(1) + ' s air' : ''
    if (p.finished) {
      stop()
      if (!free) record()
      void sound?.pause()
      mode = 'finish'
      handle.update()
    } else frame = requestAnimationFrame(tick)
  }

  handle.queueTask(() => {
    if (handle.signal.aborted) return
    world = skiScene(renderer, grid, valley, lite)
    if (free) world.explore(free)
    else world.select(course!)
    host.focus({ preventScroll: true })
    let resize = () => {
      world?.resize()
      world?.draw(run.state, input, 0, mode === 'choose')
    }
    resize()
    if (free) frame = requestAnimationFrame(tick)
    let observer = new ResizeObserver(resize)
    observer.observe(host)
    let { signal } = handle
    window.addEventListener('blur', pause, { signal })
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) pause()
      },
      { signal },
    )
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Tab') {
          let buttons = host.querySelectorAll('button')
          if (e.shiftKey && (e.target === buttons[0] || e.target === host)) {
            e.preventDefault()
            buttons[buttons.length - 1]?.focus()
          } else if (!e.shiftKey && e.target === buttons[buttons.length - 1]) {
            e.preventDefault()
            buttons[0]?.focus()
          }
          return
        }
        if (e.key === 'Escape' || e.code === 'KeyP') {
          if (e.repeat) return
          if (mode === 'playing') pause()
          else if (e.key === 'Escape') leave()
          else if (mode === 'paused') start(false)
          return
        }
        if (e.key === 'Enter' && e.target === host && mode !== 'playing') {
          if (free && mode === 'finish') leave(true)
          else start(mode === 'finish')
          return
        }
        let action = actions.get(e.code)
        if (!action || mode !== 'playing') return
        e.preventDefault()
        if (action === 'jump' && !e.repeat) input.jump = true
        keys.add(action)
      },
      { signal },
    )
    window.addEventListener('keyup', (e) => keys.delete(actions.get(e.code) ?? ''), { signal })
    signal.addEventListener('abort', () => {
      stop()
      observer.disconnect()
      void sound?.dispose()
      world?.dispose()
    })
  })

  function pad(name: string, label: string) {
    return (
      <button
        type="button"
        class={name === 'left' || name === 'right' ? 'turn' : ''}
        aria-label={name}
        mix={[
          on('pointerdown', (e) => {
            e.preventDefault()
            e.currentTarget.setPointerCapture(e.pointerId)
            touches.set(e.pointerId, name)
            if (name === 'jump') input.jump = true
          }),
          on('lostpointercapture', (e) => {
            touches.delete(e.pointerId)
          }),
        ]}
      >
        {label}
      </button>
    )
  }

  return () => {
    let p = run.state
    let playing = mode === 'playing',
      choosing = mode === 'choose',
      finished = mode === 'finish'
    return (
      <div
        class="ski-game"
        role="dialog"
        aria-modal="true"
        aria-label="Ski Revy"
        tabindex={-1}
        mix={[style, ref((n) => (host = n))]}
      >
        <div class="chrome">
          <span class="title">{free ? 'Free ski' : choosing ? 'Ski Revy' : route.name}</span>
          <div>
            {typeof AudioContext !== 'undefined' && (
              <button
                type="button"
                aria-label="Sound"
                title="Sound"
                aria-pressed={!!sound}
                mix={on('click', toggleSound)}
              >
                <svg
                  width="17"
                  height="17"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  aria-hidden="true"
                >
                  <path d="M3 9h4l5-4v14l-5-4H3Z" />
                  <path d={sound ? 'M15 8q4 4 0 8M18 5q7 7 0 14' : 'M16 9l6 6m-6 0 6-6'} />
                </svg>
              </button>
            )}
            {playing && (
              <button type="button" mix={on('click', pause)}>
                Pause
              </button>
            )}
            <button type="button" mix={on('click', () => leave())}>
              Exit game
            </button>
          </div>
        </div>
        {playing ? (
          <>
            {!free && <div class="progress" mix={ref((n) => (progress = n))}></div>}
            <div class="readings">
              <div class="speed">
                <b mix={ref((n) => (speed = n))}></b> <small>km/h</small>
              </div>
              <small mix={ref((n) => (time = n))}></small>
              <small mix={ref((n) => (count = n))}></small>
            </div>
            {free ? (
              <button
                type="button"
                class="overhead"
                title="Toggle nearby or whole mountain"
                aria-label="Whole mountain map"
                aria-pressed={wide}
                mix={on('click', () => {
                  wide = !wide
                  updateMap(true)
                  handle.update()
                })}
              >
                <canvas
                  width="400"
                  height="400"
                  aria-label="North-up map with ski tracks and heading"
                  mix={ref((n) => {
                    minimap = n
                  })}
                />
                <span
                  mix={ref((n) => {
                    areaLabel = n
                    updateMap(true)
                  })}
                ></span>
              </button>
            ) : (
              <div class="line" mix={ref((n) => (guide = n))}></div>
            )}
            <div class="toast" mix={ref((n) => (toast = n))}></div>
            <div class="pads">
              <div>
                {pad('left', '←')}
                {pad('right', '→')}
              </div>
              <div>
                {pad('brake', 'Brake')}
                {pad('tuck', 'Tuck')}
                {pad('jump', 'Jump')}
              </div>
            </div>
          </>
        ) : (
          <div class="card">
            <div class="eyebrow">Mt. Mackenzie · BC</div>
            <h2>
              {choosing ? 'Pick your line' : finished ? (free ? 'Edge of map' : 'Run complete') : 'Paused'}
            </h2>
            {free ? (
              <>
                <p>
                  {Math.round(p.s)} m skied · {Math.round(free.run.start - p.elevation)} m descent
                </p>
                <p>
                  {Math.round(p.maxSpeed * 3.6)} km/h top speed · {p.longest.toFixed(1)} s best air
                </p>
                <p>Tap the map to zoom. Runs are white, lifts are gold and your track is blue.</p>
              </>
            ) : choosing ? (
              <>
                <div class="runs">
                  {routes.map((r) => (
                    <button
                      key={r.name}
                      type="button"
                      aria-pressed={r === route}
                      mix={on('click', () => choose(r))}
                    >
                      {r.name}
                      <small>{r.type}</small>
                    </button>
                  ))}
                </div>
                <p>
                  {course!.length.toLocaleString('en-CA')} m course · {course!.vertical} m drop ·{' '}
                  {course!.gates.length} gates
                </p>
                <p>Ski between the flags. Each miss adds 3 s. Simulated conditions.</p>
              </>
            ) : (
              <>
                {finished && (
                  <p>
                    <strong>{result().toFixed(1)} s adjusted</strong>
                    {best > 0 ? ' · Best ' + best.toFixed(1) + ' s' : ''}
                  </p>
                )}
                <p>
                  {p.hits} of {course!.gates.length} gates · {p.time.toFixed(1)} s
                </p>
                <p>
                  {Math.round(p.maxSpeed * 3.6)} km/h top speed · {p.longest.toFixed(1)} s best air
                </p>
              </>
            )}
            {!finished && <p class="keys">← → Carve · ↑ Tuck · ↓ Brake · Space Jump</p>}
            <div class="actions">
              {free ? (
                <button type="button" class={finished ? 'drop' : ''} mix={on('click', () => leave(true))}>
                  New drop
                </button>
              ) : (
                !choosing && (
                  <button type="button" mix={on('click', () => choose())}>
                    Change run
                  </button>
                )
              )}
              {!(free && finished) && (
                <button type="button" class="drop" mix={on('click', () => start(finished))}>
                  {choosing ? 'Drop in' : finished ? 'Ski again' : 'Resume'}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    )
  }
}
