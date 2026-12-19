import { css, on, ref, type Handle } from 'remix/component'
import type { Webcam } from './webcams.tsx'

const style = css({
  '& .screen': {
    display: 'grid',
    placeItems: 'center',
    background: 'var(--panel-2)',
    aspectRatio: '16 / 9',
    width: '100%',
    maxHeight: 'max(130px, 96dvh - 174px)',
  },
  '& canvas, & .message': { gridArea: '1 / 1' },
  '& canvas': { display: 'block', width: '100%', minHeight: 0, height: '100%', objectFit: 'contain' },
  '& .controls': { padding: '10px 14px 12px' },
  '& .readout, & .timeline': { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' },
  '& .readout': { fontSize: '13px', color: 'var(--ink-2)' },
  '& time': { color: 'var(--ink)', fontWeight: 600, fontSize: '16px' },
  '& .timeline': { marginTop: '6px' },
  '& .timeline button': { color: 'var(--route-ink)', background: 'var(--route)', width: '40px' },
  '& input': { accentColor: 'var(--route)', flex: 1, minWidth: 0, height: '38px', cursor: 'pointer', margin: 0 },
  '& .ends': {
    display: 'flex', justifyContent: 'space-between', marginLeft: '50px', marginTop: '4px',
    color: 'var(--ink-2)', fontFamily: 'var(--font-mono)', fontSize: '11px',
  },
})

const delay = 200

export function WebcamReplay(handle: Handle<{ cam: Webcam }>) {
  let { signal } = handle
  let url = '/api/webcams?camera=' + handle.props.cam.id
  let canvas: HTMLCanvasElement
  let frames: { time: number; label: string }[] = []
  let index = 0
  let shown = -1
  let playing = false
  let message = 'Loading snapshots…'
  let timer: ReturnType<typeof setTimeout> | undefined
  let pending = new Map<number, HTMLImageElement>()

  function image(i: number) {
    let img = pending.get(i)
    if (!img) {
      img = new Image()
      img.src = url + '&time=' + frames[i]!.time
      pending.set(i, img)
    }
    return img
  }

  // Only decode the current image and keep two requests ahead of playback.
  // A seek or a slow connection must never put an old frame under a new time.
  let generation = 0
  async function display(i: number) {
    clearTimeout(timer)
    let current = ++generation
    index = i
    let start = performance.now()
    let end = playing ? Math.min(i + 2, frames.length - 1) : i
    for (let [key, img] of pending) {
      if (key < i || key > end) {
        img.removeAttribute('src')
        pending.delete(key)
      }
    }
    for (let j = i; j <= end; j++) image(j)
    handle.update()
    try {
      await image(i).decode()
      if (signal.aborted || generation !== current) return
      canvas.getContext('2d')!.drawImage(image(i), 0, 0, canvas.width, canvas.height)
      shown = i
      message = ''
    } catch {
      if (signal.aborted || generation !== current) return
      pending.delete(i)
      if (!playing || i === frames.length - 1) {
        canvas.getContext('2d')!.clearRect(0, 0, canvas.width, canvas.height)
        shown = -1
        message = 'Snapshot unavailable. Try another time.'
      }
    }
    if (i === frames.length - 1) playing = false
    if (playing) timer = setTimeout(() => display(i + 1), Math.max(0, delay - (performance.now() - start)))
    handle.update()
  }

  function pause() {
    clearTimeout(timer)
    playing = false
    handle.update()
  }

  handle.queueTask(async () => {
    signal.addEventListener('abort', () => {
      clearTimeout(timer)
      for (let img of pending.values()) img.removeAttribute('src')
    })
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) pause()
    }, { signal })
    try {
      let response = await fetch(url, { signal })
      if (!response.ok) throw new Error()
      frames = await response.json()
      if (signal.aborted) return
      if (frames.length) {
        playing = frames.length > 1 && !document.hidden && !matchMedia('(prefers-reduced-motion: reduce)').matches
        await display(0)
        return
      }
      message = 'No snapshots in the last 24 hours. Check back after the next 10-minute capture.'
    } catch {
      message = 'Could not load snapshots. Try again later.'
    }
    if (!signal.aborted) handle.update()
  })

  return () => {
    let frame = frames[shown]
    let last = frames.length - 1
    let action = playing ? 'Pause' : index === last ? 'Replay' : 'Play'
    return (
      <div mix={style}>
        <div class="screen">
          <canvas width="640" height="360" role="img" aria-label={handle.props.cam.name + ' time-lapse'}
            mix={ref(node => (canvas = node))} />
          {message ? <p class="message" role="status">{message}</p> : null}
        </div>
        {frames.length ? (
          <div class="controls">
            <div class="readout">
              <time>{frame?.label ?? (message ? '–' : 'Loading…')}</time>
              <span>Revelstoke · {frames.length} {last ? 'frames' : 'frame'}</span>
            </div>
            {last ? (
              <>
                <div class="timeline">
                  <button type="button" aria-label={action} title={action} mix={on('click', () => {
                    if (playing) pause()
                    else {
                      playing = true
                      display(index === last ? 0 : index)
                    }
                  })}>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <path d={playing ? 'M6 4h4v16H6zM14 4h4v16h-4z' : 'M6 3l15 9-15 9z'} />
                    </svg>
                  </button>
                  <input type="range" min={0} max={last} value={index}
                    aria-label="Snapshot time" aria-valuetext={frames[index]?.label}
                    mix={on('input', event => {
                      playing = false
                      display(event.currentTarget.valueAsNumber)
                    })} />
                </div>
                <div class="ends"><span>{frames[0]?.label}</span><span>{frames[last]?.label}</span></div>
              </>
            ) : <p>Playback starts once a second snapshot is available.</p>}
          </div>
        ) : null}
      </div>
    )
  }
}
