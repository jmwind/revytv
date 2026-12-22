import { clientEntry, css, on, ref } from 'remix/component'
import type { Handle } from 'remix/component'
import type { ZoneMap3DProps } from './zone-map-3d.tsx'

const preview = css({
  display: 'grid', placeItems: 'center', height: 'clamp(490px, 48vw, 640px)',
  background: 'var(--panel-2) url(/terrain/preview-lite.webp?v=2) center / cover',
  '@media (max-width: 720px)': { height: '480px' },
  '& button': { background: 'var(--panel)', color: 'var(--ink)', padding: '10px', cursor: 'pointer' },
})

// Keep the map controls, styles and renderer out of the initial report.
export const TerrainPanel = clientEntry(import.meta.url, function TerrainPanel(handle: Handle<ZoneMap3DProps>) {
  let panel: HTMLElement | undefined
  let MapView: typeof import('./zone-map-3d.tsx').ZoneMap3D | undefined
  let failed = false

  async function load() {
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
    let observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return
      observer.disconnect()
      void load()
    }, { rootMargin: '400px' })
    observer.observe(panel)
    handle.signal.addEventListener('abort', () => observer.disconnect())
  })

  return () => MapView ? <MapView {...handle.props} /> : (
    <section class="panel" aria-label="Mount Mackenzie" mix={[preview, ref(node => (panel = node))]}>
      {failed ? <button type="button" mix={on('click', load)}>Retry 3D map</button> : null}
    </section>
  )
})
