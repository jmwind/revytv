import { css, ref } from 'remix/component'

import { panelLens, SNAPSHOTS, snapshotSize } from './mountain-view.ts'

// The usual panel sizes, so the still is right before any script runs.
const wide = SNAPSHOTS.wide.width * panelLens(1370, 640).focal / SNAPSHOTS.wide.focal
const tall = SNAPSHOTS.tall.width * panelLens(356, 446).focal / SNAPSHOTS.tall.focal

// A sharp still of the opening view over a 5 KB placeholder.
export const snapshotStyle = {
  backgroundColor: '#25364a',
  backgroundImage: `url(${SNAPSHOTS.wide.src}), url(/terrain/preview-lite.webp?v=3)`,
  backgroundPosition: 'center',
  backgroundRepeat: 'no-repeat',
  backgroundSize: `max(100%, ${wide.toFixed(0)}px) auto, cover`,
  '@media (max-width: 560px)': {
    backgroundImage: `url(${SNAPSHOTS.tall.src}), url(/terrain/preview-lite.webp?v=3)`,
    backgroundSize: `max(100%, ${tall.toFixed(0)}px) auto, cover`,
  },
} as const

export function fitSnapshot(node: HTMLElement, panelHeight: number) {
  let { clientWidth, clientHeight } = node
  if (!clientWidth || !clientHeight) return
  let { src, width, height } = snapshotSize(clientWidth, clientHeight, panelHeight)
  node.style.backgroundImage = `url(${src}), url(/terrain/preview-lite.webp?v=3)`
  node.style.backgroundSize = `${width.toFixed(1)}px ${height.toFixed(1)}px, cover`
}

// Let the page finish loading first, unless the map is already on screen.
export function whenIdle(run: () => void, signal: AbortSignal) {
  function wait() {
    if (signal.aborted) return
    if ('requestIdleCallback' in window) requestIdleCallback(run, { timeout: 1500 })
    else setTimeout(run, 200)
  }
  if (document.readyState === 'complete') wait()
  else window.addEventListener('load', wait, { once: true, signal })
}

// A cable around two wheels, climbing from the village to the summit.
const loop = 'M27 73.6 143 15.6A9 9 0 0 1 151 31.7L35 89.7A9 9 0 0 1 27 73.6Z'
const style = css({
  display: 'grid', justifyItems: 'center', gap: '4px', padding: '14px 20px 12px',
  background: 'linear-gradient(#0f2744, #2f6690 58%, #ff9e6d)', color: '#fff', borderRadius: '18px',
  boxShadow: '0 12px 40px rgb(8 20 38 / .45), inset 0 0 0 1px rgb(255 255 255 / .22)',
  fontFamily: 'var(--font-mono)', fontSize: '12px', textShadow: '0 1px 3px #0f2744', opacity: 0,
  // Fast loads finish before this appears, so it never flashes.
  '&[data-waiting]': { animation: 'loader-in .35s .6s cubic-bezier(.2,1.6,.5,1) both' },
  '& .lift': { position: 'relative', width: '180px', height: '124px' },
  '& svg': { position: 'absolute', inset: 0, overflow: 'visible' },
  '& .wheel': { transformBox: 'fill-box', transformOrigin: 'center', animation: 'loader-wheel .9s linear infinite' },
  '& .flake': { animation: 'loader-snow 1.9s linear infinite' },
  '& .car': {
    position: 'absolute', left: 0, top: 0, width: '24px', height: '32px',
    offsetPath: `path('${loop}')`, offsetRotate: '0deg', offsetAnchor: '50% 0',
    animation: 'loader-ride 3.2s linear infinite',
  },
  '& .car i': {
    position: 'absolute', inset: 0, transformOrigin: '50% 0',
    animation: 'loader-sway .7s ease-in-out infinite alternate',
  },
  '& .car i::before': { content: '""', position: 'absolute', left: '11px', top: 0, width: '2px', height: '11px', background: '#fff' },
  '& .car i::after': {
    content: '""', position: 'absolute', left: 0, top: '10px', width: '24px', height: '21px', borderRadius: '7px 7px 9px 9px',
    background: 'linear-gradient(transparent 5px, #14253a 5px 13px, transparent 13px), var(--cabin)',
    boxShadow: '0 2px 5px rgb(8 20 38 / .5)',
  },
  '@keyframes loader-in': { from: { opacity: 0, transform: 'translateY(10px) scale(.9)' }, to: { opacity: 1, transform: 'none' } },
  '@keyframes loader-wheel': { to: { transform: 'rotate(360deg)' } },
  '@keyframes loader-snow': { from: { transform: 'translate(8px, -30px)', opacity: 0 }, '25%': { opacity: 1 }, to: { transform: 'translate(-10px, 46px)', opacity: 0 } },
  '@keyframes loader-ride': { from: { offsetDistance: '0%' }, to: { offsetDistance: '100%' } },
  '@keyframes loader-sway': { from: { transform: 'rotate(-11deg)' }, to: { transform: 'rotate(11deg)' } },
  '@media (prefers-reduced-motion: reduce)': {
    '& .wheel, & .car, & .car i, & .flake': { animation: 'none' },
  },
})

// Wait for the map to be on screen before counting towards a visible loader.
function watch(node: HTMLElement, signal: AbortSignal) {
  let observer = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return
    observer.disconnect()
    node.dataset.waiting = ''
  })
  observer.observe(node)
  signal.addEventListener('abort', () => observer.disconnect())
}

export function MountainLoader() {
  return () => (
    <div role="status" mix={[style, ref(watch)]}>
      <div class="lift" aria-hidden="true">
        <svg width="180" height="124" viewBox="0 0 180 124" fill="none">
          <path d="M-6 124 30 92 58 104 104 58 146 40 186 124Z" fill="#dcebf7" />
          <path d="M146 40 186 124H112L132 92 124 78Z" fill="#8fb1cd" />
          <path d={loop} stroke="#fff" stroke-width="1.8" />
          {[[31, 81.6], [147, 23.6]].map(([x, y]) => (
            <g key={x} class="wheel">
              <circle cx={x} cy={y} r="8.5" fill="#0f2744" stroke="#ffcf24" stroke-width="2.4" />
              <path d={`M${x} ${y! - 8}v16M${x! - 8} ${y}h16`} stroke="#ffcf24" stroke-width="1.6" />
            </g>
          ))}
          {[16, 48, 76, 100, 128, 166].map((x, i) => (
            <circle key={x} class="flake" cx={x} cy={24 + i * 23 % 40} r={1.4 + i % 3 * 0.5} fill="#fff"
              style={{ animationDelay: `${-0.47 * i}s` }} />
          ))}
        </svg>
        {['#4298b5', '#ffcf24', '#f64622', '#4298b5'].map((cabin, i) => (
          <span key={i} class="car" style={{ '--cabin': cabin, offsetDistance: `${7 + 25 * i}%`, animationDelay: `${-0.8 * i}s` }}>
            <i style={{ animationDelay: `${-0.3 * i}s` }}></i>
          </span>
        ))}
      </div>
      Loading 3D mountain…
    </div>
  )
}
