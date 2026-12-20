import { css, on, ref, type Handle } from 'remix/component'
import type { Texture, WebGLRenderer } from './terrain-three.ts'
import { buildCourse, descent, routes, trickButton, trickName, type Controls, type Grid } from './ski-course.ts'
import { snowAudio } from './ski-audio.ts'
import type { FreeMountain } from './ski-wild.ts'
import { skiStick } from './ski-touch.ts'
import { skiScene } from './ski-scene.ts'

const style = css({
  position: 'absolute',
  inset: 0,
  zIndex: 10,
  '&.skiing': { touchAction: 'none' },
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
    maxHeight: 'calc(100% - 146px)',
    overflowY: 'auto',
    width: 'min(325px,40vw)',
    top: '50%',
    transform: 'translateY(-50%)',
    background: 'var(--glass)',
    borderRadius: '10px',
    padding: '22px',
    boxShadow: '0 10px 40px rgb(10 29 51 / .17)',
  },
  '& .eyebrow, & small': {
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
  '& .card .gesture': { display: 'none' },
  '& .score': {
    background: 'var(--route)',
    color: 'var(--route-ink)',
    padding: '6px 10px',
    font: '600 14px var(--font-mono)',
    borderRadius: '5px',
  },
  '& .freestyle': {
    background: 'linear-gradient(115deg,#0a1e39f7,#112f50e6)',
    color: '#fafdff',
    borderRadius: '12px',
    padding: '10px 14px',
    width: 'clamp(158px,20vw,224px)',
    boxShadow: '0 5px 22px #04132630',
    border: '1px solid #ffffff4a',
    fontFamily: 'var(--font-cond)',
    gap: '5px',
  },
  '& .freestyle .speed, & .readings.freestyle small, & .freestyle .score': {
    background: 'transparent',
    color: 'inherit',
    padding: 0,
  },
  '& .freestyle .score': {
    font: '800 clamp(25px,3vw,38px)/1 var(--font-cond)',
    fontVariantNumeric: 'tabular-nums',
    letterSpacing: '-.02em',
  },
  '& .freestyle .speed': { fontSize: '17px', color: '#a6dfff' },
  '& .readings.freestyle small': { fontSize: '10px', color: '#d5e9ff' },
  '& .totals': {
    width: '100%',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTop: '1px solid #ffffff33',
    paddingTop: '6px',
    color: '#ffdb52',
    font: '700 16px var(--font-cond)',
  },
  '& .totals i': { fontStyle: 'normal', color: '#bcf7ff', fontSize: '14px' },
  '& .multiplier': { background: '#ffdb52', color: '#10253c', padding: '1px 6px', borderRadius: '4px' },
  '& .multiplier:empty': { display: 'none' },
  '& .stunt': {
    position: 'absolute',
    left: '50%',
    top: '16%',
    transform: 'translateX(-50%) skew(-6deg)',
    pointerEvents: 'none',
    textAlign: 'center',
    width: 'max-content',
    maxWidth: '48%',
    lineHeight: 1.1,
    textTransform: 'uppercase',
    filter: 'drop-shadow(0 4px 5px #00142f42)',
  },
  '& .stunt b': {
    display: 'block',
    background: '#0e2849f5',
    color: '#fff',
    font: '800 clamp(18px,2.5vw,34px)/1 var(--font-cond)',
    letterSpacing: '.012em',
    padding: '8px 16px',
    borderRadius: '6px',
  },
  '& .stunt em': {
    display: 'inline-block',
    padding: '4px 13px',
    background: '#ffdc50',
    color: '#102442',
    borderRadius: '0 0 5px 5px',
    font: '800 clamp(13px,1.45vw,20px)/1.1 var(--font-cond)',
  },
  '& .stunt b:empty, & .stunt em:empty': { display: 'none' },
  '& .stunt.alert b': { background: '#ab3020' },
  '& .sparks': { position: 'absolute', left: '50%', top: '52%', pointerEvents: 'none' },
  '& .sparks i': {
    position: 'absolute',
    fontStyle: 'normal',
    fontSize: 'clamp(21px,3.1vw,43px)',
    color: '#ffe760',
    textShadow: '0 2px #c76403,0 0 8px #ffb20d',
    opacity: 0,
  },
  '@media (max-width: 860px)': {
    '& .stunt': { top: 'max(232px,28%)', maxWidth: '88%' },
    '& .freestyle': { padding: '8px 10px', gap: '3px' },
  },
  '& .conditions': {
    display: 'flex',
    alignItems: 'center',
    gap: '7px',
    color: 'var(--route)',
    fontWeight: 600,
    cursor: 'pointer',
    marginBlock: '7px',
  },
  '& .conditions input': { width: '17px', height: '17px', accentColor: 'var(--route)' },
  '& .stick, & .touch-help': { pointerEvents: 'none', position: 'absolute' },
  '& .stick': {
    width: '96px',
    height: '96px',
    transform: 'translate(-50%,-50%)',
    borderRadius: '50%',
    background: 'color-mix(in srgb, var(--panel) 48%, transparent)',
    border: '2px solid var(--panel)',
    boxShadow: '0 3px 15px rgb(0 10 34 / .22)',
  },
  '& .stick i': {
    position: 'absolute',
    inset: '29px',
    background: 'var(--route)',
    borderRadius: '50%',
    border: '2px solid var(--panel)',
  },
  '& .touch-help': {
    display: 'none',
    bottom: 'max(25px,env(safe-area-inset-bottom))',
    left: 'var(--gap)',
    right: 'var(--gap)',
    alignItems: 'end',
    justifyContent: 'space-between',
    transition: 'opacity 200ms',
  },
  '& .touch-help span': {
    background: 'var(--glass)',
    font: '600 14px/1.45 var(--font-cond)',
    textAlign: 'center',
    borderRadius: '9px',
    padding: '8px 12px',
  },
  '& .pads': { bottom: 'max(var(--gap),env(safe-area-inset-bottom))', alignItems: 'end' },
  '& .pads div': {
    display: 'flex',
    alignItems: 'center',
    gap: '5px',
    padding: '6px',
    borderRadius: '10px',
    background: '#0d2240e0',
    color: '#fff',
    font: '600 15px/1.2 var(--font-cond)',
  },
  '& .pads span': { paddingInline: '6px' },
  '& .pads button': { fontSize: '20px', height: '38px', minWidth: '38px', padding: '4px' },
  '& .pads .space': { fontSize: '15px', paddingInline: '20px' },
  '@media (max-width: 650px)': {
    '& .pads span': { display: 'none' },
    '& .pads .space': { paddingInline: '10px' },
  },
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
  '& .progress': {
    position: 'absolute',
    left: 0,
    top: 0,
    width: '100%',
    height: '5px',
    transformOrigin: 'left',
    transform: 'scaleX(0)',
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
    '& .pads button': { minWidth: '32px', padding: '3px' },
    '& .pads div': { gap: '3px' },
    '& .readings': { top: 'calc(max(var(--gap),env(safe-area-inset-top)) + 43px)' },
    '& .keys': { display: 'none' },
  },
  '@media (max-width: 370px)': {
    '& .chrome button, & .title': { fontSize: '13px', paddingInline: '6px', whiteSpace: 'nowrap' },
  },
  '@media (max-height: 550px)': {
    '& .stunt': { top: '15%', maxWidth: '40%' },
    '& .stunt b': { padding: '5px 8px', fontSize: '16px' },
    '& .freestyle > small': { display: 'none' },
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
  '@media (pointer: coarse), (hover: none)': {
    '& .touch-help': { display: 'flex' },
    '& .card .gesture': { display: 'block' },
    '& .card': { touchAction: 'pan-y', overflowY: 'auto', maxHeight: 'calc(100% - 84px)' },
    '& .pads, & .keys': { display: 'none' },
  },
})

interface GameProps {
  grid: Grid
  renderer: WebGLRenderer
  valley: Texture
  lite: boolean
  selected: string
  deepSnow: boolean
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
  let { renderer, grid, lite, valley, leave, selected, free, deepSnow } = handle.props
  let route = routes.find((r) => selected.startsWith(r.name)) ?? routes[0]!
  let course = free ? undefined : buildCourse(grid, route)
  let run = free?.run ?? descent(course!, deepSnow)
  let minimap: HTMLCanvasElement
  let wide = false
  let score: HTMLElement, ring: HTMLElement, thumb: HTMLElement, help: HTMLElement
  let stick = skiStick()
  let reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  let touch = matchMedia('(pointer: coarse), (hover: none)').matches
  let stars: HTMLElement, jumps: HTMLElement, combo: HTMLElement, sparks: HTMLElement, caption: HTMLElement
  let prevBurst = 0,
    prevStars = 0
  function celebrate(big: boolean) {
    if (reducedMotion.matches) return
    let radius = Math.min(host.clientWidth * 0.32, host.clientHeight * 0.28)
    let total = big ? 14 : 5
    for (let i = 0; i < total; i++) {
      let star = sparks.children[i]!
      let angle = (i * Math.PI * 2) / total
      let x = Math.sin(angle) * radius,
        y = Math.cos(angle) * radius
      star.animate(
        [
          { transform: 'translate(-50%,-50%) scale(.2)', opacity: 0 },
          {
            transform:
              'translate(' +
              x * 0.6 +
              'px,' +
              (y * 0.47 - 38) +
              'px) scale(' +
              (i % 2 ? 0.65 : 1) +
              ') rotate(64deg)',
            opacity: 1,
            offset: 0.38,
          },
          { transform: 'translate(' + x + 'px,' + (y + 34) + 'px) scale(.18) rotate(167deg)', opacity: 0 },
        ],
        { duration: big ? 760 : 420, easing: 'ease-out' },
      )
    }
  }
  let ending = {
    tree: 'Tree hugger',
    bear: 'Bear lunch',
    moose: 'Moose collision',
    rock: 'Rock bottom',
    base: 'Made it to base!',
    edge: 'Edge of map',
  }
  function releaseStick(id?: number) {
    if (stick.release(id) && ring) ring.hidden = true
  }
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
  let jump = trickButton()
  let keys = new Set<string>(),
    touches = new Map<number, string>()
  let input: Controls = { steer: 0, tuck: false, brake: false, jump: false }
  let frame = 0,
    previous = 0,
    messageUntil = 0
  function held(name: string) {
    for (let code of keys) if (actions.get(code) === name) return true
    for (let action of touches.values()) if (action === name) return true
    return false
  }
  function result() {
    return run.state.time + (course!.gates.length - run.state.hits) * 3
  }
  function record() {
    let score = free ? free.run.result.points : result(),
      key = (free ? 'ski-revy:points:v1' : 'ski-revy:v1:' + route.name) + (deepSnow ? ':powder' : '')
    try {
      let saved = Number(localStorage.getItem(key))
      best = free ? Math.max(saved || 0, score) : Math.min(saved || Infinity, score)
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
    jump.reset()
    keys.clear()
    touches.clear()
    releaseStick()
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
    if (restart && free) {
      prevBurst = prevStars = 0
      wide = false
      run = free.restart()
      world?.explore(free)
      messageUntil = 0
    }
    if (restart && course) {
      run = descent(course, deepSnow)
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
    run = descent(course, deepSnow)
    world?.select(course)
    world?.draw(run.state, input, 0, true)
    messageUntil = 0
    handle.update()
  }
  function tick(now: number) {
    if (mode !== 'playing') return
    let dt = previous ? Math.min(0.08, (now - previous) / 1000) : 0
    previous = now
    let pack = free?.run.crossing
    if (pack?.active && run.state.air && !reducedMotion.matches) {
      // Slow the actual simulation through a vault, including the herd
      // and trick clock, so controls and the landing marker stay in sync.
      let beat = Math.max(0, 1 - Math.abs(pack.age - 2.9) / 0.52)
      dt *= 1 - 0.62 * beat * beat * (3 - 2 * beat)
    }
    input.steer = Number(held('right')) - Number(held('left')) || stick.state.steer
    input.tuck = held('tuck') || stick.state.tuck
    input.brake = held('brake') || stick.state.brake
    let p = run.state,
      last = p.next,
      hits = p.hits
    let holding = held('jump')
    for (let t = dt; t > 0; t -= 1 / 120) {
      let step = Math.min(t, 1 / 120)
      input.jump = jump.sample(step, holding, p)
      run.step(step, input)
    }
    world?.draw(p, input, dt, false)
    sound?.update(
      p,
      input,
      p.hits > hits ||
        (!!free && (prevStars !== free.run.result.stars || prevBurst !== free.run.result.burst)),
    )
    let kmh = Math.round(p.speed * 3.6) + ''
    if (speed.textContent !== kmh) speed.textContent = kmh
    if (free) {
      progress.style.transform = 'scaleX(' + Math.min(1, free.run.result.vertical / free.run.target) + ')'
      updateMap()
      let points = free.run.result.points + ' pts'
      if (score.textContent !== points) score.textContent = points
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
    if (p.time > 6 && help.style.opacity !== '0') help.style.opacity = '0'
    let trick = trickName(p)
    let name = '',
      detail = '',
      warning = false
    if (free) {
      let { crossing, result, park } = free.run
      let tally = '★ ' + result.stars
      if (stars.textContent !== tally) stars.textContent = tally
      let landed = result.jumps + ' jump' + (result.jumps === 1 ? '' : 's')
      if (jumps.textContent !== landed) jumps.textContent = landed
      let mult = result.combo > 1 ? '×' + result.combo : ''
      if (combo.textContent !== mult) combo.textContent = mult
      if (result.burst !== prevBurst || result.stars !== prevStars) {
        celebrate(result.burst !== prevBurst)
        prevBurst = result.burst
        prevStars = result.stars
      }
      let j = park?.jump
      let species = crossing.moose ? 'Moose' : 'Bear'
      let size = crossing.animals.length
      warning = crossing.active && crossing.cleared < size && crossing.age < 3.18
      if (warning && !p.air) {
        let herd = crossing.moose ? 'Moose stampede' : 'Bear pack'
        name =
          crossing.dx * Math.cos(p.heading) + crossing.dz * Math.sin(p.heading) > 0
            ? herd + ' →'
            : '← ' + herd
        detail = crossing.jumpNow ? 'Jump now!' : 'Dodge or clear all ' + size
      } else if (p.air && crossing.active && crossing.age < 4.2) {
        name = species + ' vault · ' + crossing.cleared + '/' + size
        detail = trick || (crossing.cleared === size ? 'Stick the landing!' : 'Clear the pack')
      } else if (p.air) {
        name = trick || (j?.overRock ? 'Boulder gap' : j?.used && j.active ? 'Big air' : 'Air time')
        detail =
          p.airTime.toFixed(1) +
          ' s  ·  ' +
          (trick
            ? p.trick.move
              ? touch
                ? 'Hold to chain'
                : 'Hold Space to chain'
              : '+' + 300 * (p.trick.flips + p.trick.spins) + ' trick pts'
            : touch
              ? 'Tap or hold to flip'
              : 'Tap or hold Space')
      } else if (p.time < result.until) {
        name = result.notice
        detail =
          '+' + result.lastAward + ' pts' + (result.combo > 1 ? '  ·  ×' + result.combo + ' combo' : '')
      } else if (j?.active && !j.used && j.distance > 0 && Math.abs(j.across) < 12) {
        name = j.kind + ' · ' + Math.ceil(j.distance) + ' m'
        if (j.kind === 'Boulder gap') {
          warning = Math.abs(j.across) < 3.25
          detail = !warning ? 'Stay wide' : j.distance < p.speed * 0.85 ? 'Jump now!' : 'Jump or carve around'
        } else {
          detail =
            Math.abs(j.across) > 4
              ? j.across > 0
                ? '← Carve left'
                : 'Carve right →'
              : j.popNow
                ? 'Pop now! +500'
                : 'Jump at the lip · +500'
        }
      }
    } else {
      if (p.next !== last) {
        name = p.hits > hits ? 'Gate clear' : 'Missed gate'
        messageUntil = p.time + 0.85
      } else if (p.air) {
        name = trick || 'Air time'
        detail = p.airTime.toFixed(1) + ' s'
      } else if (trick && p.impact && p.time > messageUntil) {
        name = trick + ' landed!'
        messageUntil = p.time + 0.95
        celebrate(true)
      } else if (p.time < messageUntil) name = toast.textContent || ''
    }
    if (toast.textContent !== name) toast.textContent = name
    if (caption.textContent !== detail) caption.textContent = detail
    toast.parentElement!.classList.toggle('alert', warning)
    if (p.finished) {
      stop()
      record()
      void sound?.pause()
      mode = 'finish'
      handle.update()
    } else frame = requestAnimationFrame(tick)
  }

  handle.queueTask(() => {
    if (handle.signal.aborted) return
    world = skiScene(renderer, grid, valley, lite)
    world.weather(deepSnow)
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
    // Keep native map, audio and pause buttons independent of both thumbs.
    host.addEventListener(
      'pointerdown',
      (e) => {
        if (mode !== 'playing' || e.button !== 0 || (e.target as Element).closest('button')) return
        e.preventDefault()
        let bounds = host.getBoundingClientRect()
        let x = e.clientX - bounds.left,
          y = e.clientY - bounds.top
        if (x >= bounds.width / 2) {
          host.setPointerCapture(e.pointerId)
          touches.set(e.pointerId, 'jump')
          jump.press()
          return
        }
        if (!stick.press(e.pointerId, e.clientX, e.clientY)) return
        host.setPointerCapture(e.pointerId)
        ring.style.left = x + 'px'
        ring.style.top = y + 'px'
        thumb.style.transform = 'none'
        ring.hidden = false
        help.style.opacity = '0'
      },
      { signal },
    )
    host.addEventListener(
      'pointermove',
      (e) => {
        if (mode !== 'playing' || !stick.move(e.pointerId, e.clientX, e.clientY)) return
        thumb.style.transform = 'translate(' + stick.state.x + 'px,' + stick.state.y + 'px)'
      },
      { signal },
    )
    for (let event of ['pointercancel', 'lostpointercapture', 'pointerup'] as const) {
      host.addEventListener(
        event,
        (e) => {
          touches.delete(e.pointerId)
          releaseStick(e.pointerId)
        },
        { signal },
      )
    }
    window.addEventListener('resize', () => releaseStick(), { signal })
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
          start(mode === 'finish')
          return
        }
        let action = actions.get(e.code)
        if (!action || mode !== 'playing') return
        e.preventDefault()
        if (e.repeat) return
        if (action === 'jump') jump.press()
        keys.add(e.code)
      },
      { signal },
    )
    window.addEventListener('keyup', (e) => keys.delete(e.code), { signal })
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
        class={name === 'jump' ? 'space' : ''}
        aria-label={name === 'jump' ? 'Space to jump or trick' : name}
        mix={[
          on('pointerdown', (e) => {
            e.preventDefault()
            e.currentTarget.setPointerCapture(e.pointerId)
            touches.set(e.pointerId, name)
            if (name === 'jump') jump.press()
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

  function total(n: number, unit: string) {
    return n + ' ' + unit + (n === 1 ? '' : 's')
  }
  return () => {
    let p = run.state
    let playing = mode === 'playing',
      choosing = mode === 'choose',
      finished = mode === 'finish'
    return (
      <div
        class={playing ? 'ski-game skiing' : 'ski-game'}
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
            <div class="progress" mix={ref((n) => (progress = n))}></div>
            <div class={free ? 'readings freestyle' : 'readings'}>
              <div class="speed">
                <b mix={ref((n) => (speed = n))}></b> <small>km/h</small>
              </div>
              {free && <strong class="score" mix={ref((n) => (score = n))}></strong>}
              {free && (
                <div class="totals">
                  <span mix={ref((n) => (stars = n))}></span>
                  <i mix={ref((n) => (jumps = n))}></i>
                  <b class="multiplier" mix={ref((n) => (combo = n))}></b>
                </div>
              )}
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
            <div class="stunt">
              <b mix={ref((n) => (toast = n))}></b>
              <em mix={ref((n) => (caption = n))}></em>
            </div>
            <div class="sparks" aria-hidden="true" mix={ref((n) => (sparks = n))}>
              {Array.from({ length: 14 }, (_, i) => (
                <i key={i}>★</i>
              ))}
            </div>
            <div
              class="touch-help"
              aria-hidden="true"
              mix={ref((n) => {
                help = n
              })}
            >
              <span>
                ↑ Tuck
                <br />← Drag to turn →<br />↓ Brake
              </span>
              <span>
                Tap to jump
                <br />
                Hold to flip
                <br />
                Turn + tap to spin
              </span>
            </div>
            <div
              hidden
              class="stick"
              aria-hidden="true"
              mix={ref((n) => {
                ring = n
              })}
            >
              <i
                mix={ref((n) => {
                  thumb = n
                })}
              />
            </div>
            <div class="pads">
              <div>
                {pad('left', '←')}
                {pad('tuck', '↑')}
                {pad('brake', '↓')}
                {pad('right', '→')}
                <span>or WASD</span>
              </div>
              <div>
                {pad('jump', 'Space')}
                <span>Tap to jump · Hold for tricks</span>
              </div>
            </div>
          </>
        ) : (
          <div class="card">
            <div class="eyebrow">Mt. Mackenzie · BC</div>
            <h2>
              {choosing
                ? 'Pick your line'
                : finished
                  ? free
                    ? ending[free.run.result.ending!]
                    : 'Run complete'
                  : 'Paused'}
            </h2>
            {free ? (
              <>
                <p>
                  <strong>
                    {free.run.result.points} pts{finished && best > 0 ? ' · Best ' + best : ''}
                  </strong>
                </p>
                <p>
                  {Math.round(p.s)} m skied · {free.run.result.vertical} m vertical
                </p>
                <p>
                  {Math.round(p.maxSpeed * 3.6)} km/h top speed · {p.longest.toFixed(1)} s best air
                </p>
                <p>
                  ★ {total(free.run.result.stars, 'star')} · {total(free.run.result.jumps, 'jump')}{' '}
                  {free.run.result.bestCombo > 1 ? '· Best combo ×' + free.run.result.bestCombo : ''}
                </p>
                <p>
                  {total(free.run.result.flips, 'flip')} · {total(free.run.result.spins, 'spin')} ·{' '}
                  {total(free.run.result.carves, 'S turn')}
                </p>
                <p>
                  {total(free.run.result.cliffs, 'cliff')} · {total(free.run.result.vaults, 'vault')} ·{' '}
                  {total(free.run.result.dodges, 'dodge')}
                </p>
                <p>
                  {total(free.run.result.pops, 'perfect pop')} · {total(free.run.result.rocks, 'rock jump')} ·{' '}
                  {total(free.run.result.sweeps, 'herd sweep')}
                </p>
                {finished ? (
                  <p>
                    {free.run.result.ending === 'base'
                      ? 'Base bonus +1,000 pts. Ride up to the Stoke for another lap.'
                      : free.run.result.ending === 'tree'
                        ? 'The tree won this round.'
                        : free.run.result.ending === 'edge'
                          ? 'Pick a new line inside the map.'
                          : 'Jump at the cue or carve wide to dodge.'}
                  </p>
                ) : (
                  <p>
                    Jump at the lip for 500 extra points. Clear all three animals in one jump for a
                    1,000-point bonus. Link moves within 6 seconds for up to 5× points.
                  </p>
                )}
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
                <label class="conditions">
                  <input
                    type="checkbox"
                    checked={deepSnow}
                    mix={on('change', (e) => {
                      deepSnow = e.currentTarget.checked
                      world?.weather(deepSnow)
                      choose()
                    })}
                  />{' '}
                  Powder day
                </label>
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
            {!finished && (
              <p class="gesture">
                Drag on the left to steer, up to tuck and down to brake. Tap right to jump. Tap again
                or hold to flip. Tuck for a frontflip or steer for a 360.
              </p>
            )}
            {!finished && (
              <p class="keys">
                Arrows or WASD · ↑ Tuck · ↓ Brake
                <br />
                Space to jump. Tap again or hold to flip. Tuck for a frontflip or steer for a 360.
              </p>
            )}
            <div class="actions">
              {free ? (
                <button type="button" class="new-drop" mix={on('click', () => leave(true))}>
                  New drop
                </button>
              ) : (
                !choosing && (
                  <button type="button" mix={on('click', () => choose())}>
                    Change run
                  </button>
                )
              )}
              <button type="button" class="drop" mix={on('click', () => start(finished))}>
                {choosing
                  ? 'Drop in'
                  : finished
                    ? free
                      ? free.run.result.ending === 'base'
                        ? 'Ride up'
                        : 'Retry'
                      : 'Ski again'
                    : 'Resume'}
              </button>
            </div>
          </div>
        )}
      </div>
    )
  }
}
