import { clientEntry, css, on, ref } from 'remix/component'
import type { Handle } from 'remix/component'

import { Close } from './icons.tsx'

export interface Webcam {
  id: string
  name: string
  url: string
}

export const WEBCAMS: Webcam[] = [
  { id: 'gnorm', name: 'Gnorm the Powder Gnome', url: 'https://www.revelstokemountainresort.com/uploads/gnorm/gnorm.jpg' },
  { id: 'kpmc', name: 'Top of Stoke', url: 'https://relay.ozolio.com/pub.api?cmd=poster&oid=EMB_KPMC000010BF' },
  { id: 'ripper', name: 'Ripper', url: 'https://www.revelstokemountainresort.com/uploads/ripper/ripper-medium.jpg' },
  { id: 'pvwk', name: 'Village', url: 'https://relay.ozolio.com/pub.api?cmd=poster&oid=EMB_PVWK000010B0' },
]

export const REFRESH_MS = 10 * 60 * 1000

export function bustCache(url: string, stamp: number): string {
  return `${url}${url.includes('?') ? '&' : '?'}t=${Math.floor(stamp / REFRESH_MS)}`
}

const gridStyle = css({
  display: 'grid',
  gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
  gap: '1px',
  background: 'var(--rule)',
  border: '1px solid var(--rule)',
  borderRadius: 'var(--radius-m)',
  overflow: 'hidden',
  '& figure': {
    margin: 0,
    position: 'relative',
    background: 'var(--panel-2)',
    aspectRatio: '16 / 10',
    cursor: 'zoom-in',
  },
  '& img': {
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    opacity: 0,
  },
  '& figure.loaded img': { opacity: 1 },
  '& figcaption': {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    padding: '22px 10px 8px',
    color: '#faf8f3',
    fontFamily: 'var(--font-mono)',
    fontSize: '11px',
    fontWeight: 500,
    letterSpacing: '0.03em',
    textShadow: '0 1px 2px rgb(0 0 0 / 0.7)',
    background: 'linear-gradient(to top, rgb(10 11 14 / 0.72), transparent)',
    pointerEvents: 'none',
    display: 'flex',
    alignItems: 'baseline',
    gap: '7px',
  },
  '& figcaption .cam-idx': {
    color: 'var(--route-on-dark)', // The photo scrim stays dark in both themes.
    fontSize: '10px',
    fontWeight: 600,
  },
  '& figure:hover img': { filter: 'contrast(1.04)' },
  '& figure.failed figcaption::after': { content: '" · unavailable"', fontWeight: 400 },
  '& figure button': {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    appearance: 'none',
    background: 'none',
    border: 0,
    cursor: 'zoom-in',
    color: 'transparent',
  },
  '& figure button:focus-visible': { outlineOffset: '-3px' },
  '@media (max-width: 900px)': { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' },
})

const headingStyle = css({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  flexWrap: 'wrap',
  gap: '6px',
  width: '100%',
  '& button': {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
    color: 'var(--route)',
    background: 'transparent',
    border: 0,
    padding: '9px 0',
    marginBlock: '-8px',
    cursor: 'pointer',
    fontWeight: 600,
  },
  '& button:hover': { textDecoration: 'underline' },
})

const lightboxStyle = css({
  padding: 0,
  border: 0,
  borderRadius: 'var(--radius-m)',
  color: 'var(--ink)',
  background: 'var(--panel)',
  maxWidth: 'min(96vw, 1400px)',
  maxHeight: '96vh',
  '&.replay': { width: 'min(96vw, 800px, max(560px, (96dvh - 174px) * 16 / 9))' },
  '&::backdrop': { background: 'var(--scrim)', backdropFilter: 'blur(2px)' },
  '& img': { maxHeight: 'calc(96dvh - 56px)', width: 'auto', objectFit: 'contain' },
  '& .bar': {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    padding: '8px',
    fontWeight: 600,
  },
  '& .bar select': {
    minWidth: 0,
    marginRight: 'auto',
    font: 'inherit',
    color: 'inherit',
    background: 'var(--panel)',
    border: 0,
    height: '40px',
    cursor: 'pointer',
  },
  '& button': {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '6px',
    whiteSpace: 'nowrap',
    background: 'transparent',
    border: 0,
    borderRadius: 'var(--radius-s)',
    color: 'var(--route)',
    minWidth: '40px',
    height: '40px',
    cursor: 'pointer',
  },
  '& button:hover, & .mode': { background: 'var(--route-soft)' },
  '& .mode': { paddingInline: '10px' },
  '& .mode:hover': { textDecoration: 'underline' },
  '& .message': { padding: '24px', textAlign: 'center' },
  '@media (max-width: 480px)': { '& .bar select': { fontSize: '16px' } },
})

function ReplayLabel() {
  return () => (
    <>
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true">
        <path d="M12 2a10 10 0 1 1-7.1 17.1M2.6 15.4v-.1M2.1 10.3v-.1M4.4 5.6l.1-.1M8 2.8h.1" />
        <path d="M10 8.5v7l5.5-3.5z" fill="currentColor" stroke-linejoin="round" />
      </svg>
      24h time-lapse
    </>
  )
}

export const WebcamGrid = clientEntry(import.meta.url, function WebcamGrid(handle: Handle<{ cams: Webcam[] }>) {
  let grid: HTMLDivElement | undefined
  let stamp = 0
  let loaded = new Set<string>()
  let originals = new Set<string>()
  let failed = new Set<string>()
  let open: Webcam | null = null
  let dialog: HTMLDialogElement | undefined
  let replay = false
  let Replay: typeof import('./webcam-replay.tsx').WebcamReplay | undefined
  let loadError = false

  handle.queueTask(() => {
    if (handle.signal.aborted || !grid) return
    // The grid can sit just below the fold on phones. Wait until it's
    // visible before fetching four large photos or refreshing them.
    let nearby = false
    let timer: ReturnType<typeof setTimeout> | undefined
    function watch() {
      clearTimeout(timer)
      if (!nearby || document.hidden) return
      let now = Date.now()
      let start = now - now % REFRESH_MS
      if (stamp !== start) {
        stamp = start
        originals.clear()
        loaded.clear()
        failed.clear()
        handle.update()
      }
      // Let the scheduled capture finish before refreshing an open grid.
      timer = setTimeout(watch, start + REFRESH_MS + 20_000 - now)
    }
    let observer = new IntersectionObserver(([entry]) => {
      nearby = !!entry?.isIntersecting
      watch()
    })
    observer.observe(grid)
    document.addEventListener('visibilitychange', watch, { signal: handle.signal })
    handle.signal.addEventListener('abort', () => {
      observer.disconnect()
      clearTimeout(timer)
    })
  })

  async function mode(enabled: boolean) {
    replay = enabled
    loadError = false
    handle.update()
    if (enabled && !Replay) {
      try {
        Replay = (await import('./webcam-replay.tsx')).WebcamReplay
      } catch {
        loadError = true
      }
      if (!handle.signal.aborted) handle.update()
    }
  }
  let show = (cam: Webcam, history = false) => {
    open = cam
    mode(history)
    handle.queueTask(() => dialog?.showModal())
  }
  let hide = () => {
    dialog?.close()
    open = null
    handle.update()
  }

  return () => (
    <>
      <div class="section-head">
        <div mix={headingStyle}>
          <h2 id="webcams">Live mountain optics</h2>
          <button type="button" aria-haspopup="dialog" mix={on('click', () => show(handle.props.cams.find(cam => cam.id === 'gnorm') ?? handle.props.cams[0]!, true))}>
            <ReplayLabel />
          </button>
        </div>
      </div>
      <div class="webcams" mix={[gridStyle, ref((node) => (grid = node))]}>
        {handle.props.cams.map((cam, idx) => {
          let cls = ['', loaded.has(cam.id) ? 'loaded' : '', failed.has(cam.id) ? 'failed loaded' : ''].join(' ').trim()
          return (
            <figure key={cam.id} class={cls || undefined}>
              <img
                src={stamp ? bustCache(originals.has(cam.id) ? cam.url : `/api/webcams?camera=${cam.id}&preview`, stamp) : undefined}
                alt={`${cam.name} webcam`}
                loading="lazy"
                fetchpriority="low"
                mix={[
                  on('load', () => {
                    loaded.add(cam.id)
                    handle.update()
                  }),
                  on('error', () => {
                    if (originals.has(cam.id)) failed.add(cam.id)
                    else originals.add(cam.id)
                    handle.update()
                  }),
                ]}
              />
              <figcaption>
                <span class="cam-idx">0{idx + 1}</span>
                <span>{cam.name}</span>
              </figcaption>
              <button type="button" mix={on('click', () => show(cam))}>
                Enlarge {cam.name}
              </button>
            </figure>
          )
        })}
      </div>
      <dialog
        class={replay ? 'replay' : undefined}
        mix={[
          lightboxStyle,
          ref((node) => (dialog = node)),
          on('click', (event) => {
            if (event.target === event.currentTarget) hide()
          }),
          on('close', () => {
            if (open) {
              open = null
              handle.update()
            }
          }),
        ]}
        aria-label={open ? `${open.name} ${replay ? '24-hour time-lapse' : 'webcam, enlarged'}` : 'Webcam'}
      >
        {open ? (
          <>
            <div class="bar">
              <select aria-label="Webcam" mix={on('change', event => {
                open = handle.props.cams.find(cam => cam.id === event.currentTarget.value)!
                handle.update()
              })}>
                {handle.props.cams.map(cam => (
                  <option key={cam.id} value={cam.id} selected={cam === open}>
                    {cam.id === 'gnorm' ? 'Gnorm' : cam.name}
                  </option>
                ))}
              </select>
              <button class="mode" type="button" mix={on('click', () => mode(!replay))}>
                {replay ? 'Back to live' : <ReplayLabel />}
              </button>
              <button type="button" autofocus aria-label="Close" mix={on('click', hide)}>
                <Close />
              </button>
            </div>
            {replay ? Replay ? <Replay key={open.id} cam={open} /> : (
              <p class="message" role="status">{loadError ? 'Could not load time-lapse. Try again.' : 'Loading time-lapse…'}</p>
            ) : <img src={bustCache(open.url, stamp || Date.now())} alt={`${open.name} webcam, enlarged`} />}
          </>
        ) : null}
      </dialog>
    </>
  )
})
