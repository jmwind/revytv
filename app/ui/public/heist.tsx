import { css, on, ref, type Handle } from 'remix/component'
import type { Texture, WebGLRenderer } from './terrain-three.ts'
import { trickButton, type Controls, type Grid } from './ski-course.ts'
import { skiScene } from './ski-scene.ts'
import { snowAudio } from './ski-audio.ts'
import { morning, horizon, dress } from './heist-light.ts'
import { plaza } from './heist-plaza.ts'
import { chaseTime, clamp, getaway, limit, lineup, platform, type Deal } from './heist-story.ts'

const style = css({
  position: 'absolute',
  inset: 0,
  zIndex: 12,
  outline: 'none',
  '--night': '#091627',
  '--ice': '#fff6e6',
  '--gold': '#ffca54',
  '--hot': '#ff6547',
  '--pad': 'clamp(14px,3.6vw,60px)',
  color: 'var(--ice)',
  fontFamily: 'var(--font)',
  userSelect: 'none',
  '& button': {
    color: 'var(--ice)',
    background: 'rgb(9 22 39 / 92%)',
    border: '1px solid rgb(255 246 230 / .4)',
    borderRadius: '4px',
    padding: '10px 14px',
    minHeight: '42px',
    fontWeight: 600,
    cursor: 'pointer',
    touchAction: 'manipulation',
  },
  '& button:hover, & button:focus-visible': { outline: '2px solid var(--gold)', outlineOffset: '2px' },
  '& .gold': { background: 'var(--gold)', color: 'var(--night)', borderColor: 'transparent' },
  '& .bar': {
    position: 'absolute',
    zIndex: 2,
    top: 'max(14px, env(safe-area-inset-top))',
    right: 'max(14px,env(safe-area-inset-right))',
    display: 'flex',
    gap: '7px',
  },
  '& .poster.cabin': {
    '--art': 'image-set(url("/heist/mae.avif") type("image/avif"), url("/heist/mae.jpg") type("image/jpeg"))',
  },
  '& .poster': {
    '--art':
      'image-set(url("/heist/dawn.avif") type("image/avif"), url("/heist/dawn.jpg") type("image/jpeg"))',
    height: '100%',
    overflowY: 'auto',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'safe center',
    padding: '72px var(--pad) max(30px,env(safe-area-inset-bottom))',
    background:
      'linear-gradient(90deg,#071425fa 0%,#091628db 26%,#0b172c55 57%,transparent 76%),var(--art) 72% center/cover,var(--night)',
  },
  '& .copy': { width: 'min(455px,49vw)', marginLeft: '3vw' },
  '& .kicker, & .micro, & .status, & .tips': {
    font: '600 12px/1.45 var(--font-mono)',
    textTransform: 'uppercase',
    letterSpacing: '.065em',
  },
  '& .kicker': { color: 'var(--gold)', marginBottom: '10px' },
  '& h2': {
    font: 'italic 1000 clamp(52px,7vw,98px)/.89 Impact, "Arial Black", var(--font-cond)',
    textTransform: 'uppercase',
    color: 'var(--ice)',
    letterSpacing: '-.04em',
    marginBottom: '20px',
    textShadow: '0 5px 0 #121127',
  },
  '& .masthead': {
    fontSize: 'min(15vw,20vh)',
    lineHeight: '.88',
    letterSpacing: '-.02em',
    transform: 'skew(-4deg) rotate(-4deg)',
    transformOrigin: 'left bottom',
    margin: '4vh 0 24px',
    fontStyle: 'normal',
    WebkitTextStroke: '0.016em',
    textShadow: '0 .045em 0 #10223b,0 .071em 0 #f85640',
  },
  '& h2 span': { color: 'var(--gold)', display: 'block' },
  '& .copy p': {
    fontSize: 'clamp(16px,1.48vw,21px)',
    lineHeight: 1.38,
    margin: '10px 0',
    textShadow: '0 1px 4px #08162e',
  },
  '& .copy .instruction': { fontSize: '15px', color: '#d4e4fd' },
  '& .choices': { display: 'grid', gap: '10px', margin: '19px 0 8px' },
  '& .choices button': { textAlign: 'left', display: 'block', fontSize: '18px', padding: '13px 17px' },
  '& .choices small': { display: 'block', fontSize: '14px', fontWeight: 500, marginTop: '3px' },
  '& .micro': { fontSize: '10px', letterSpacing: '.035em', color: '#d4e4fd' },
  '&.active': {
    touchAction: 'none',
    background:
      'radial-gradient(ellipse at center,transparent 48%,#07112870 116%),linear-gradient(180deg,#07112842,transparent 18%,transparent 74%,#050f2299)',
  },
  '& .status': {
    position: 'absolute',
    top: 'max(14px,env(safe-area-inset-top))',
    left: 'max(14px,env(safe-area-inset-left))',
    padding: '14px 17px',
    background: 'linear-gradient(103deg, #061323f5,#0a1526ce 72%,#0a152685)',
    borderLeft: '3px solid var(--gold)',
    borderRadius: '2px 10px 10px 2px',
    boxShadow: '0 5px 22px #08152426',
    textShadow: '0 1px 4px #031023',
    width: 'min(324px,52vw)',
  },
  '& .read': {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '5px',
    color: 'var(--gold)',
    marginBottom: '4px',
  },
  '& .read b': { font: '600 24px/1 var(--font-cond)', letterSpacing: 0 },
  '& .meter': { height: '5px', background: '#405066', margin: '7px 0' },
  '& .meter i': { height: '100%', display: 'block', background: 'var(--hot)', transformOrigin: 'left' },
  '& .status small': { fontSize: '11px', letterSpacing: 0, color: '#c9def9' },
  '& .tips, & .radio': {
    position: 'absolute',
    left: '50%',
    transform: 'translateX(-50%)',
    textAlign: 'center',
    whiteSpace: 'pre-line',
    background: 'rgb(9 22 39 / .82)',
    borderRadius: '5px',
    padding: '9px 13px',
    pointerEvents: 'none',
  },
  '& .tips': {
    bottom: 'max(18px,env(safe-area-inset-bottom))',
    width: 'max-content',
    maxWidth: '95%',
    fontSize: '11px',
    background: 'transparent',
    textShadow: '0 1px 4px #031023,0 1px 2px #031023',
  },
  '@media (min-width: 940px) and (pointer:fine)': {
    '&.active .radio': {
      left: '26px',
      transform: 'none',
      bottom: '36px',
      textAlign: 'left',
      maxWidth: '33vw',
      background: 'linear-gradient(95deg,#031323ef,#0b152ace)',
      borderLeft: '2px solid var(--gold)',
    },
    '&.active .tips': {
      right: '26px',
      left: 'auto',
      transform: 'none',
      bottom: '36px',
      maxWidth: '33vw',
      textAlign: 'right',
    },
  },
  '& .radio': {
    bottom: '10%',
    maxWidth: '90%',
    width: 'max-content',
    fontSize: '16px',
    fontWeight: 600,
    color: 'var(--gold)',
  },
  '& .radio:empty': { display: 'none' },
  '& .touch, & .pad': { display: 'none' },
  '& .pad, & .shove': {
    position: 'absolute',
    bottom: 'max(24px,env(safe-area-inset-bottom))',
    height: '84px',
    width: '84px',
    borderRadius: '50%',
    border: '2px solid #fff9',
    background: 'rgb(9 22 39 / .65)',
    pointerEvents: 'none',
  },
  '& .pad': { left: '7%' },
  '& .pad b': {
    display: 'block',
    width: '34px',
    height: '34px',
    borderRadius: '50%',
    background: 'var(--ice)',
    margin: '23px',
  },
  '& .shove': {
    right: '7%',
    display: 'grid',
    placeItems: 'center',
    fontWeight: 600,
    color: 'var(--gold)',
    textTransform: 'uppercase',
  },
  '@media (pointer:coarse), (max-width:700px)': {
    '& .keys': { display: 'none' },
    '& .touch, & .pad': { display: 'block' },
    '& .radio': {
      bottom: 'auto',
      top: 'max(166px, calc(env(safe-area-inset-top) + 156px))',
      fontSize: '13px',
      padding: '6px 10px',
      textShadow: '0 2px 2px #071425',
      background: 'rgb(9 22 39 / .68)',
    },
    '& .tips': {
      fontSize: '10px',
      bottom: 'max(9px,env(safe-area-inset-bottom))',
      maxWidth: 'min(42%, calc(86% - 170px))',
      padding: '6px',
      background: 'rgb(9 22 39 / .76)',
    },
    '& .bar': { top: 'max(10px,env(safe-area-inset-top))', right: '10px' },
    '& .bar button': { fontSize: '12px', padding: '7px 10px' },
    '&.active .bar': { flexDirection: 'column' },
    '& .status': {
      top: 'max(10px,env(safe-area-inset-top))',
      left: '10px',
      width: 'min(62vw,270px)',
      fontSize: '10px',
      padding: '9px',
    },
    '& .status small': { fontSize: '10px' },
  },
  '@media (max-aspect-ratio: 4/5)': {
    '& .poster': {
      background:
        'linear-gradient(0deg,#071425 4%,#071425ee 40%,#07142590 63%,transparent 85%), var(--art) 90% top/auto 69% no-repeat,var(--night)',
      justifyContent: 'safe flex-end',
    },
    '& .copy': { width: '100%', margin: 0, paddingTop: '19vh' },
    '& .masthead': { fontSize: 'min(22vw,12vh)', marginTop: '18px' },
    '& .kicker': { fontSize: '10px' },
  },
  '@media (max-height:520px)': {
    '& .poster': { paddingTop: '15px', paddingBottom: '15px' },
    '& .copy': { width: 'min(68vw,480px)', margin: 0 },
    '& .masthead': { fontSize: '14vh', margin: '8px 0 10px' },
    '& h2 span': { display: 'inline', marginLeft: '.15em' },
    '& h2': { fontSize: '38px', marginBottom: '10px' },
    '& .copy p, & .copy .instruction': { fontSize: '14px', margin: '6px 0' },
    '& .choices': { marginTop: '10px', gap: '6px' },
    '& .choices button': { fontSize: '15px', padding: '7px 10px' },
    '& .choices small': { fontSize: '12px' },
    '& .radio': { top: 'auto', bottom: '16%', maxWidth: '44%', fontSize: '12px' },
  },
})

type Props = { renderer: WebGLRenderer; grid: Grid; valley: Texture; lite: boolean; leave: () => void }
type Phase = 'cover' | 'line' | 'deal' | 'ski' | 'fail' | 'end' | 'error'
export function PowHeist(handle: Handle<Props>) {
  let { renderer, grid, valley, lite, leave } = handle.props
  let art = morning()
  let host: HTMLDivElement,
    label: HTMLElement,
    clock: HTMLElement,
    meter: HTMLElement,
    stats: HTMLElement,
    radio: HTMLElement,
    thumb: HTMLElement
  let stage: Phase = 'cover',
    paused = false,
    frame = 0,
    last = 0
  let line = lineup(),
    base: ReturnType<typeof plaza> | undefined
  let hill: ReturnType<typeof skiScene> | undefined, chase: ReturnType<typeof getaway> | undefined
  let deal: Deal = 'broadcast',
    failure = '',
    best = 0
  let sound: ReturnType<typeof snowAudio> | undefined
  let keys = new Set<string>()
  let jump = trickButton()
  let jumpPointer = -1
  let queued = false,
    pointer = -1,
    originX = 0,
    originY = 0,
    side = 0,
    forward = 0
  let input: Controls = { steer: 0, tuck: false, brake: false, jump: false }
  let active = () => stage === 'line' || stage === 'ski'
  let { signal } = handle
  function reset() {
    cancelAnimationFrame(frame)
    last = 0
    keys.clear()
    jump.reset()
    jumpPointer = -1
    pointer = -1
    side = forward = 0
    queued = false
    if (thumb) thumb.style.transform = ''
    void sound?.pause()
  }
  function dispose() {
    reset()
    base?.dispose()
    hill?.dispose()
    hill = base = undefined
  }
  function screen(next: Phase) {
    stage = next
    if (active()) reset()
    else dispose()
    paused = false
    handle.update()
    handle.queueTask(() => {
      if (signal.aborted) return
      host.focus({ preventScroll: true })
      if (active()) {
        if (stage === 'ski') void sound?.resume()
        resize()
        frame = requestAnimationFrame(tick)
      }
    })
  }
  function resize() {
    if (!active() || paused) return
    base?.resize()
    hill?.resize()
    if (hill && chase) hill.draw(chase.p, input, 0, false)
    base?.draw()
  }
  function pause() {
    if (!active()) return
    if (paused) return screen(stage)
    reset()
    paused = true
    handle.update()
  }
  function start() {
    art.fetchTextures()
    if (stage !== 'cover') dispose()
    chase = undefined
    try {
      if (!base) {
        line = lineup()
        base = plaza(renderer, line, lite, art, grid)
      }
      screen('line')
    } catch (err) {
      console.error(err)
      screen('error')
    }
  }
  function drop(choice: Deal) {
    dispose()
    deal = choice
    try {
      chase = getaway(grid, deal, line.player)
      hill = skiScene(renderer, grid, valley, lite, { sky: horizon(art, false), ice: art.ice, dress })
      hill.weather(true)
      hill.select(chase.course)
      screen('ski')
    } catch (err) {
      console.error(err)
      screen('error')
    }
  }
  function fail(reason: string) {
    failure = reason
    screen('fail')
  }
  function finish() {
    let key = 'rebel-stoke:v1:' + deal
    best = chase!.score
    try {
      best = Math.max(Number(localStorage.getItem(key)) || 0, best)
      localStorage.setItem(key, String(best))
    } catch {}
    screen('end')
  }
  function soundToggle() {
    host.focus({ preventScroll: true })
    if (sound) {
      void sound.dispose()
      sound = undefined
    } else {
      sound = snowAudio()
      if (!active() || paused) void sound.pause()
    }
    handle.update()
  }
  function tick(now: number) {
    if (signal.aborted || !active() || paused) return
    let dt = last ? Math.min(0.1, (now - last) / 1000) : 0
    last = now
    let axis = (a: string, b: string) => Number(keys.has(a) || keys.has(b))
    let x = clamp(side + axis('ArrowRight', 'd') - axis('ArrowLeft', 'a'), 1)
    let y = clamp(forward + axis('ArrowUp', 'w') - axis('ArrowDown', 's'), 1)
    input.steer = x
    input.tuck = y > 0.4
    input.brake = y < -0.4
    let action = dt > 0 && queued
    if (action) queued = false
    let player = line.player
    let count = Math.max(1, Math.ceil(dt * 90))
    let ping = false
    for (let i = 0; i < count; i++) {
      if (stage === 'line') {
        let result = line.move(dt / count, x, y, action && i === 0)
        if (result === 'aboard') return screen('deal')
        if (result === 'caught')
          return fail('Patrol cut your pass in half. Mae kept the half with your good photo.')
        if (result === 'late') return fail('Cabin 01 left without you. Vale just put a paywall on Tuesday.')
      } else if (chase) {
        let progress = chase.progress
        input.jump = jump.sample(dt / count, keys.has(' ') || jumpPointer !== -1, chase.p)
        let result = chase.step(dt / count, input)
        if (chase.progress > progress) ping = true
        if (result === 'won') return finish()
        if (result === 'short')
          return fail(
            deal === 'broadcast'
              ? 'The feed cut out. All Revy saw was a twelve-second close-up of your chin. Hit three gates.'
              : 'Vale won’t pay for a reel of you on the ground. Land two jumps before the finish.',
          )
        if (result === 'late') return fail('The morning show went to commercials. Tuck to outrun the clock.')
      }
    }
    let seconds = limit - player.time,
      ratio = player.heat / 100
    let detail = 'Passes ' + player.cards + '/3 · Heat ' + Math.round(player.heat) + '%'
    let lineText = line.message
    if (base) {
      base.draw()
      if (!lineText && player.time < 5)
        lineText =
          player.time < 2.6 ? 'Mae · Gold passes cool you down.' : 'Mae · Stay out of the red circles.'
      else if (!lineText && player.y > 22 && player.y < 28)
        lineText = 'Mae · The guy in gold skis in jeans. Hurry.'
    } else if (hill && chase) {
      let { p, course } = chase
      hill.draw(p, input, dt, false)
      seconds = chase.deadline - p.time
      ratio = p.s / course.length
      detail = Math.round(p.speed * 3.6) + ' km/h · ' + Math.ceil(course.length - p.s) + ' m left'
      lineText =
        chase.message ||
        (p.time < 5
          ? deal === 'broadcast'
            ? 'Mae · Three gates put us on Patrol TV.'
            : 'Mae · Two jumps. Give Vale his stunt reel.'
          : p.s / course.length > 0.74 && p.s / course.length < 0.86
            ? chase.progress >= chase.target
              ? deal === 'broadcast'
                ? 'Mae · We’re live. Smile for your ex-boss.'
                : 'Mae · He wired it. Check your pockets.'
              : 'Mae · Running out of mountain, Kit!'
            : '')
    }
    let time = Math.ceil(seconds) + 's'
    if (clock.textContent !== time) clock.textContent = time
    meter.style.transform = 'scaleX(' + ratio + ')'
    if (stats.textContent !== detail) stats.textContent = detail
    if (radio.textContent !== lineText) radio.textContent = lineText
    let goal = chase
      ? chase.progress >= chase.target
        ? 'Get to the finish'
        : (deal === 'broadcast' ? 'Gates ' : 'Jumps ') + chase.progress + '/' + chase.target
      : 'Cabin 01 · ' + Math.max(0, Math.ceil(Math.hypot(platform - player.y, player.x))) + ' m'
    if (label.textContent !== goal) label.textContent = goal
    if (chase) sound?.update(chase.p, input, ping)
    frame = requestAnimationFrame(tick)
  }

  handle.queueTask(() => {
    if (signal.aborted) return
    host.focus({ preventScroll: true })
    // Prioritize the visible illustration over background textures on 4G.
    // Start also releases the requests if someone skips the introduction.
    let cover = new Image()
    cover.fetchPriority = 'high'
    cover.onload = cover.onerror = art.fetchTextures
    cover.src = '/heist/dawn.avif'
    signal.addEventListener('abort', () => {
      cover.onload = cover.onerror = null
    })
    // After explicit game launch, use idle time on the title to prepare
    // the first scene. No render loop or game clock until the player starts.
    if ('requestIdleCallback' in window) {
      let idle = window.requestIdleCallback(() => {
        if (signal.aborted || stage !== 'cover' || document.hidden || base) return
        try {
          base = plaza(renderer, line, lite, art, grid)
          base.compile()
        } catch {
          // Retry through the visible error/retry path on Start.
          dispose()
        }
      })
      signal.addEventListener('abort', () => window.cancelIdleCallback(idle))
    }
    let observer = new ResizeObserver(resize)
    observer.observe(host)
    host.addEventListener(
      'pointerdown',
      (e) => {
        if (!active() || paused || e.button !== 0 || (e.target as Element).closest('button')) return
        e.preventDefault()
        if (e.clientX > host.getBoundingClientRect().left + host.clientWidth * 0.5) {
          if (stage === 'ski') {
            host.setPointerCapture(e.pointerId)
            jumpPointer = e.pointerId
            jump.press()
          } else queued = true
          return
        }
        if (pointer !== -1) return
        pointer = e.pointerId
        originX = e.clientX
        originY = e.clientY
        host.setPointerCapture(pointer)
      },
      { signal },
    )
    host.addEventListener(
      'pointermove',
      (e) => {
        if (pointer !== e.pointerId) return
        side = clamp((e.clientX - originX) / 38, 1)
        forward = clamp((originY - e.clientY) / 38, 1)
        thumb.style.transform = 'translate(' + side * 22 + 'px,' + -forward * 22 + 'px)'
      },
      { signal },
    )
    for (let evt of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
      host.addEventListener(
        evt,
        (e) => {
          if (e.pointerId === jumpPointer) jumpPointer = -1
          if (e.pointerId === pointer) {
            pointer = -1
            side = forward = 0
            thumb.style.transform = ''
          }
        },
        { signal },
      )
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          if (active()) pause()
          else leave()
          return
        }
        if (e.key === 'Tab') {
          let buttons = host.querySelectorAll('button')
          if (e.shiftKey && (e.target === buttons[0] || e.target === host)) {
            e.preventDefault()
            buttons[buttons.length - 1]?.focus()
          }
          if (!e.shiftKey && e.target === buttons[buttons.length - 1]) {
            e.preventDefault()
            buttons[0]?.focus()
          }
        }
        if (!active() || paused) return
        let key = e.key.length === 1 ? e.key.toLowerCase() : e.key
        if (!['w', 'a', 's', 'd', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(key))
          return
        if (key === ' ' && e.target instanceof HTMLButtonElement) return
        e.preventDefault()
        keys.add(key)
        if (key === ' ' && !e.repeat) {
          if (stage === 'ski') jump.press()
          else queued = true
        }
      },
      { signal },
    )
    window.addEventListener('keyup', (e) => keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key), {
      signal,
    })
    let blur = () => {
      if (active() && !paused) pause()
    }
    window.addEventListener('blur', blur, { signal })
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) blur()
      },
      { signal },
    )
    signal.addEventListener('abort', () => {
      dispose()
      art.dispose()
      observer.disconnect()
      void sound?.dispose()
    })
  })
  return () => {
    let playing = active() && !paused
    let player = line.player
    let loud = player.shoves > 0
    let leak = deal === 'broadcast'
    return (
      <div
        class={playing ? 'ski-game active' : 'ski-game'}
        tabindex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Pow Heist"
        mix={[style, ref((node) => (host = node))]}
      >
        <div class="bar">
          {stage === 'ski' && (
            <button type="button" aria-pressed={!!sound} mix={on('click', soundToggle)}>
              Sound {sound ? 'on' : 'off'}
            </button>
          )}
          {playing && (
            <button type="button" mix={on('click', pause)}>
              Pause
            </button>
          )}
          <button type="button" mix={on('click', leave)}>
            Exit
          </button>
        </div>
        {playing ? (
          <div>
            <div class="status">
              <div class="read">
                <span class="objective" mix={ref((n) => (label = n))}>
                  {chase ? 'Escape' : 'Cabin 01'}
                </span>
                <b mix={ref((n) => (clock = n))}></b>
              </div>
              {chase
                ? leak
                  ? 'Hollywood · Go through 3 gates'
                  : 'Greely · Land 2 jumps'
                : 'Reach the gold gondola'}
              <div class="meter">
                <i mix={ref((n) => (meter = n))}></i>
              </div>
              <small mix={ref((n) => (stats = n))}></small>
            </div>
            <div class="radio" role="status" mix={ref((n) => (radio = n))}></div>
            <div class="tips keys">
              {chase
                ? 'Arrows / WASD · Space to jump · Hold to trick'
                : 'WASD / Arrows Move · Space Shove · Stay out of red circles'}
            </div>
            <div class="touch">
              <div class="pad">
                <b mix={ref((n) => (thumb = n))}></b>
              </div>
              <div class="tips">{chase ? 'Drag to steer\n↑ Tuck ↓ Brake' : 'Drag left side to move'}</div>
              <div class="shove">{chase ? 'Jump' : 'Shove'}</div>
            </div>
          </div>
        ) : (
          <div class={stage === 'deal' ? 'poster cabin' : 'poster'}>
            <div class="copy">
              {paused ? (
                <>
                  <div class="kicker">Rebel Stoke · On hold</div>
                  <h2>Time out</h2>
                  <div class="choices">
                    <button class="gold" mix={on('click', pause)}>
                      Resume
                    </button>
                    <button mix={on('click', () => (chase ? drop(deal) : start()))}>Restart chapter</button>
                    <button mix={on('click', () => screen('cover'))}>Back to title</button>
                  </div>
                </>
              ) : stage === 'cover' ? (
                <>
                  <div class="kicker">Rebel Stoke • 08:29 • 38 cm overnight</div>
                  <h2 class="masthead">
                    Pow<span>Heist</span>
                  </h2>
                  <p>
                    You’re Kit, a liftie with a pink slip. Billionaire Vic Vale just bought the first two
                    hours of every powder day. His contract goes up in the gold gondola in sixty seconds.
                  </p>
                  <p class="instruction">
                    Cut around the line or shove through it. Dodge patrol. Get into Cabin 01 before the public
                    loads.
                  </p>
                  <div class="choices">
                    <button class="gold" mix={on('click', start)}>
                      Crash the line →
                    </button>
                  </div>
                  <div class="micro">01 / 02 · A fictional mountain caper</div>
                </>
              ) : stage === 'deal' ? (
                <>
                  <div class="kicker">
                    Cabin 01 ·{' '}
                    {loud ? player.shoves + (player.shoves === 1 ? ' shove' : ' shoves') : 'Ghost ride'} ·{' '}
                    {player.cards} crew {player.cards === 1 ? 'pass' : 'passes'}
                  </div>
                  <h2>
                    Inside<span>job</span>
                  </h2>
                  <p>
                    The gold case pops open. Vale’s contract. Your signature. Someone forged it on the back of
                    your layoff notice.
                  </p>
                  <p>
                    Mae, your sister on patrol, keys her mic. “I can give you thirty seconds on Patrol TV. Or
                    Vale will buy our silence. Your call, hotshot.”
                  </p>
                  <p class="instruction">
                    {Math.ceil(player.heat)}% heat · {chaseTime(player)} seconds to get down. Each crew pass
                    bought you three seconds.
                  </p>
                  <div class="choices">
                    <button class="gold" mix={on('click', () => drop('broadcast'))}>
                      Hijack Patrol TV<small>Hollywood · Hit 3 relay gates. Air the contract.</small>
                    </button>
                    <button mix={on('click', () => drop('ransom'))}>
                      Take the payoff<small>Greely Bowl · Land 2 jumps for Vale’s stunt reel.</small>
                    </button>
                  </div>
                </>
              ) : stage === 'fail' ? (
                <>
                  <div class="kicker">Rebel Stoke · Job blown</div>
                  <h2>
                    Cold<span>busted</span>
                  </h2>
                  <p>{failure}</p>
                  <div class="choices">
                    <button class="gold" mix={on('click', () => (chase ? drop(deal) : start()))}>
                      Retry chapter
                    </button>
                    {chase && <button mix={on('click', () => screen('deal'))}>Change the deal</button>}
                  </div>
                </>
              ) : stage === 'end' ? (
                <>
                  <div class="kicker">
                    Job complete · {chase!.score} pts · Best {best}
                  </div>
                  <h2>
                    {leak ? 'Public' : 'Dirty'}
                    <span>{leak ? 'domain' : 'money'}</span>
                  </h2>
                  <p>
                    {leak
                      ? 'The contract fills every screen in town. Vale claims it’s satire. Eight hundred people in ski boots turn up at his breakfast to discuss the joke.'
                      : 'Vale pays up. You buy the only tow truck on the pass. His first private powder morning starts behind a jackknifed kombucha van.'}
                  </p>
                  <p>
                    {leak
                      ? loud
                        ? 'Mae gets your job back. You’re on lift-line apology duty until April.'
                        : 'Mae gets your job back. For the first time in years, the singles line applauds.'
                      : 'Mae sends you a photo of your cut. It’s a season pass with the words “blackout dates” circled.'}
                  </p>
                  <div class="choices">
                    <button class="gold" mix={on('click', () => screen('deal'))}>
                      Try the other ending
                    </button>
                    <button mix={on('click', start)}>New heist</button>
                  </div>
                </>
              ) : (
                <>
                  <h2>Lift hold</h2>
                  <p>The scene couldn’t start. Try again or return to the map.</p>
                  <div class="choices">
                    <button mix={on('click', start)}>Retry</button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    )
  }
}
