import { css, on, ref } from 'remix/component'
import type { Handle } from 'remix/component'

import { readPlaylist, SKI_FILMS, type Video } from './tv-playlist.ts'

interface PlayerProps {
  editHref: string
  switchHref: string
  conditions: boolean
  summer: boolean
  editing: boolean
  showTicker: boolean
  code: string | null
  canEdit: boolean
  /** The playlist saved with a TV code, instead of this browser's own */
  playlist: Video[] | null
  enterCode: () => void
  toggleTicker: () => void
  editLayout: () => void
}

interface YTPlayer {
  mute(): void
  destroy(): void
  playVideo(): void
  loadVideoById(id: string): void
  unloadModule(name: string): void
}

interface YTNamespace {
  Player: new (
    el: string | HTMLElement,
    options: {
      host?: string
      width?: string
      height?: string
      videoId?: string
      playerVars?: Record<string, string | number>
      events?: Record<string, (event: { target: YTPlayer; data?: number }) => void>
    },
  ) => YTPlayer
}

declare global {
  interface Window {
    YT?: YTNamespace
    onYouTubeIframeAPIReady?: () => void
  }
}

const style = css({
  position: 'absolute',
  inset: 0,
  '& .frame': { position: 'absolute', inset: 0, overflow: 'hidden', background: '#000' },
  '& .video-status': {
    position: 'absolute', inset: '0 0 120px', display: 'grid', placeItems: 'center',
    pointerEvents: 'none', zIndex: 1,
  },
  '& .video-status span': { background: 'var(--panel)', color: 'var(--ink)', padding: '8px 12px' },
  '& .frame iframe, & .frame > div': {
    position: 'absolute',
    top: '50%',
    left: '50%',
    // Oversized ~12% so YouTube's title bar and bottom chrome sit outside the viewport.
    width: '112vw',
    height: '63vw',
    minHeight: '112vh',
    minWidth: '199vh',
    transform: 'translate(-50%, -50%)',
    pointerEvents: 'none',
  },
  '& .menu': { position: 'absolute', top: '16px', right: '16px', zIndex: 20 },
  '@media (max-width: 820px), (max-height: 480px)': { display: 'none' },
  '& .menu > button': {
    appearance: 'none',
    width: '36px',
    height: '36px',
    border: '1px solid rgb(255 255 255 / 0.25)',
    borderRadius: 'var(--radius-s)',
    background: 'rgb(0 0 0 / 0.45)',
    color: '#fff',
    display: 'grid',
    placeItems: 'center',
    cursor: 'pointer',
    opacity: 0.55,
    transition: 'opacity 150ms var(--ease-out)',
  },
  '& .menu > button:hover, & .menu > button:focus-visible, & .menu[data-open] > button': { opacity: 1 },
  '& .list': {
    position: 'absolute',
    top: '44px',
    right: 0,
    width: '350px',
    maxHeight: 'calc(100dvh - 76px)',
    overflowY: 'auto',
    overflowWrap: 'anywhere',
    background: 'var(--panel)',
    border: '1px solid var(--rule)',
    borderRadius: 'var(--radius-m)',
    padding: '6px',
    color: 'var(--ink)',
    fontSize: '14px',
    display: 'none',
  },
  '& .menu[data-open] .list': { display: 'block' },
  '& .list button, & .list a': {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    width: '100%',
    padding: '8px 10px',
    appearance: 'none',
    background: 'none',
    border: 0,
    borderRadius: 'var(--radius-s)',
    color: 'inherit',
    textAlign: 'left',
    textDecoration: 'none',
    cursor: 'pointer',
  },
  '& .list button:hover, & .list a:hover': { background: 'var(--route-soft)' },
  '& .list button[aria-current="true"]': { color: 'var(--route)' },
  '& .list button[aria-current="true"] .n': { background: 'var(--route)', color: 'var(--route-ink)' },
  '& .list .n': {
    flexShrink: 0,
    width: '20px',
    height: '20px',
    borderRadius: 'var(--radius-s)',
    background: 'var(--panel-2)',
    display: 'grid',
    placeItems: 'center',
    fontSize: '11px',
    fontWeight: 600,
  },
  '& .list hr': { border: 0, borderTop: '1px solid var(--rule)', margin: '6px 0' },
  '& .list .group': { padding: '6px 10px 2px', fontSize: '11px', color: 'var(--ink-2)', textTransform: 'uppercase', letterSpacing: '0.06em' },
})

export function TvPlayer(handle: Handle<PlayerProps>) {
  let player: YTPlayer | null = null
  let { conditions, editHref, switchHref } = handle.props
  let playlist = handle.props.playlist ?? SKI_FILMS
  let current = 0
  let failures = 0
  let ready = false
  let menuOpen = false
  let frame: HTMLDivElement | undefined
  let startup: 'loading' | 'playing' | 'failed' = 'loading'
  let timer: ReturnType<typeof setTimeout> | undefined

  function finishStartup(state: 'playing' | 'failed') {
    if (handle.signal.aborted || startup === state) return
    clearTimeout(timer)
    startup = state
    handle.update()
  }

  function play(index: number) {
    current = index
    startup = 'loading'
    clearTimeout(timer)
    timer = setTimeout(skipUnavailable, 45_000)
    if (ready) player?.loadVideoById(playlist[index]!.id)
    handle.update()
  }

  // Advance explicitly so single-video queues loop and unavailable clips
  // can't strand a display. Stop after one full pass of failures.
  function skipUnavailable() {
    if (handle.signal.aborted || startup === 'failed') return
    if (++failures >= playlist.length) finishStartup('failed')
    else play((current + 1) % playlist.length)
  }

  // The captions module loads after playback starts, so this runs on every state change.
  let hideCaptions = () => {
    try {
      player?.unloadModule('captions')
      player?.unloadModule('cc')
    } catch {}
  }

  let createPlayer = () => {
    if (handle.signal.aborted || !window.YT || !frame) return
    let host = document.createElement('div')
    frame.replaceChildren(host)
    player = new window.YT.Player(host, {
      host: 'https://www.youtube-nocookie.com',
      width: '100%',
      height: '100%',
      videoId: playlist[current]!.id,
      playerVars: {
        autoplay: 1,
        mute: 1,
        controls: 0,
        cc_load_policy: 0,
        iv_load_policy: 3,
        rel: 0,
        playsinline: 1,
      },
      events: {
        onReady: (e) => {
          e.target.mute()
          ready = true
          if (current) e.target.loadVideoById(playlist[current]!.id)
          hideCaptions()
          e.target.playVideo()
        },
        onApiChange: hideCaptions,
        onStateChange: (event) => {
          hideCaptions()
          // Wait for playback. The player can be ready while still buffering.
          if (event.data === 1) {
            failures = 0
            finishStartup('playing')
          }
          if (event.data === 0) play((current + 1) % playlist.length)
        },
        onError: skipUnavailable,
      },
    })
  }

  function startPlayer() {
    timer = setTimeout(() => ready ? skipUnavailable() : finishStartup('failed'), 45_000)

    if (window.YT?.Player) {
      createPlayer()
    } else {
      window.onYouTubeIframeAPIReady = createPlayer
      if (!document.getElementById('youtube-iframe-api')) {
        let tag = document.createElement('script')
        tag.id = 'youtube-iframe-api'
        tag.src = 'https://www.youtube.com/iframe_api'
        tag.addEventListener('error', () => finishStartup('failed'), { signal: handle.signal })
        document.head.appendChild(tag)
      }
    }
  }

  handle.queueTask(() => {
    if (handle.signal.aborted) return
    if (!conditions) {
      playlist = handle.props.playlist ?? readPlaylist()
      let small = matchMedia('(max-width: 820px), (max-height: 480px)')
      if (small.matches) small.addEventListener('change', startPlayer, { once: true, signal: handle.signal })
      else startPlayer()
      handle.signal.addEventListener('abort', () => {
        clearTimeout(timer)
        player?.destroy()
      })
    }
    handle.update()

    // Remotes commonly send Enter and arrow keys without a pointer or Tab.
    document.addEventListener('keydown', event => {
      if (handle.props.editing || !menuEl || !menuEl.offsetWidth) return
      if (event.target === document.body && event.key === 'Enter') {
        event.preventDefault()
        menuEl.querySelector('button')?.click()
      } else if (menuOpen && event.key === 'Escape') {
        menuOpen = false
        handle.update()
        menuEl.querySelector('button')?.focus()
      } else if (menuOpen && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
        event.preventDefault()
        let items = Array.from(menuEl.querySelectorAll<HTMLElement>('.list button, .list a'))
        let index = items.findIndex(item => item === document.activeElement)
        let step = event.key === 'ArrowDown' ? 1 : -1
        items[(index + step + items.length) % items.length]?.focus()
      }
    }, { signal: handle.signal })

    document.addEventListener(
      'click',
      (event) => {
        if (menuOpen && !(event.target instanceof Node && event.currentTarget instanceof Node && menuEl?.contains(event.target))) {
          menuOpen = false
          handle.update()
        }
      },
      { signal: handle.signal },
    )
  })

  let menuEl: HTMLDivElement | undefined

  return () => (
    <div mix={style}>
      <div class="frame" aria-hidden="true" mix={ref((node) => (frame = node))}></div>
      {!conditions && startup === 'failed' ? (
        <div class="video-status"><span role="status">Video unavailable</span></div>
      ) : null}
      <div class="menu" hidden={handle.props.editing} data-open={menuOpen ? '' : undefined} mix={ref((node) => (menuEl = node))}>
        <button
          type="button"
          aria-label="TV menu"
          aria-expanded={menuOpen}
          mix={on('click', (event) => {
            event.stopPropagation()
            menuOpen = !menuOpen
            handle.update()
            if (menuOpen && !event.detail) handle.queueTask(() => menuEl?.querySelector<HTMLButtonElement>('.list button')?.focus())
          })}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
        </button>
        <div class="list" role="menu">
          <button type="button" role="menuitem" mix={on('click', () => {
            menuOpen = false
            handle.update()
            handle.props.editLayout()
          })}>
            <svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.75" fill="none" aria-hidden="true">
              <rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 15h18M14 4v11" />
            </svg>
            Edit TV layout
          </button>
          <button type="button" role="menuitem" mix={on('click', () => {
            menuOpen = false
            handle.update()
            handle.props.enterCode()
          })}>
            <svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" fill="none" aria-hidden="true">
              <path d="M5 5h.01M12 5h.01M19 5h.01M5 12h.01M12 12h.01M19 12h.01M5 19h.01M12 19h.01M19 19h.01" />
            </svg>
            {handle.props.code ? 'Change TV code · ' + handle.props.code : 'Enter TV code'}
          </button>
          <a href={switchHref} role="menuitem">{conditions ? 'Play YouTube videos' : 'Conditions only · no YouTube'}</a>
          {!conditions && handle.props.canEdit ? <a data-rmx-document="" href={editHref} role="menuitem">Edit playlist</a> : null}
          {!conditions ? <div class="group">Play video</div> : null}
          {!conditions && playlist.map((video, i) => (
            <button key={video.id} type="button" role="menuitem" aria-current={i === current ? 'true' : undefined} mix={on('click', () => {
              menuOpen = false
              failures = 0
              play(i)
            })}>
              <span class="n">{i + 1}</span>
              {video.title}
            </button>
          ))}
          <hr />
          {!handle.props.summer ? (
            <button type="button" role="menuitemcheckbox" aria-checked={handle.props.showTicker}
              mix={on('click', () => handle.props.toggleTicker())}>
              <span class="n">{handle.props.showTicker ? '✓' : ''}</span>
              Show ticker
            </button>
          ) : null}
          <a data-rmx-document="" href="/" role="menuitem">
            <span class="n">↩</span>
            Back to the dashboard
          </a>
        </div>
      </div>
    </div>
  )
}
