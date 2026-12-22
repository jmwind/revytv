import { clientEntry, css, on, ref } from 'remix/component'
import type { Handle } from 'remix/component'
import { fitSnapshot, MountainLoader, snapshotStyle, whenIdle } from './mountain-loader.tsx'
import type { ZoneMap3DProps } from './zone-map-3d.tsx'

const preview = css({
  display: 'grid', placeItems: 'center', height: 'clamp(490px, 48vw, 640px)',
  ...snapshotStyle,
  '@media (max-width: 720px)': { height: '480px' },
  '& button': { background: 'var(--panel)', color: 'var(--ink)', padding: '10px', cursor: 'pointer' },
})

// Keep the map controls, styles and renderer out of the initial report.
export const TerrainPanel = clientEntry(import.meta.url, function TerrainPanel(handle: Handle<ZoneMap3DProps>) {
  let panel: HTMLElement | undefined
  let MapView: typeof import('./zone-map-3d.tsx').ZoneMap3D | undefined
  let failed = false
  let started = false

  async function load() {
    started = true
    failed = false
    try {
      MapView = (await import('./zone-map-3d.tsx')).ZoneMap3D
    } catch {
      failed = true
    }
    if (!handle.signal.aborted) handle.update()
  }

  handle.queueTask(() => {
    if (!panel || handle.signal.aborted) return
    fitSnapshot(panel, panel.clientHeight)
    function begin() {
      if (started || handle.signal.aborted) return
      void load()
    }
    let visible = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return
      visible.disconnect()
      begin()
    })
    let near = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return
      near.disconnect()
      whenIdle(begin, handle.signal)
    }, { rootMargin: '1200px' })
    visible.observe(panel)
    near.observe(panel)
    handle.signal.addEventListener('abort', () => {
      visible.disconnect()
      near.disconnect()
    })
  })

  return () => MapView ? <MapView {...handle.props} /> : (
    <section class="panel" aria-label="Mount Mackenzie" mix={[preview, ref(node => (panel = node))]}>
      {failed ? <button type="button" mix={on('click', load)}>Retry 3D map</button> : <MountainLoader />}
    </section>
  )
})
