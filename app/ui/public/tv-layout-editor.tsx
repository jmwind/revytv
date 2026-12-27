import { on, ref, type Handle } from 'remix/component'

import { Snowflake } from './icons.tsx'
import { boxStyle, TICKER_FIELDS, updateLayer, type Box, type Layer, type Layout } from './tv-layout.ts'
import { editorStyle } from './tv-layout-style.ts'
import { dragBox, fitStage, layoutPresets, nudge } from './tv-layout-tools.ts'

interface Props {
  stage: HTMLDivElement
  layout: Layout
  defaults: Layout
  layers: Layer[]
  cams: { id: string; name: string }[]
  summer: boolean
  change: (next: Layout) => void
  /** The TV code this browser already saves to */
  code: string | null
  save: (layout: Layout, asNew: boolean) => Promise<string>
  close: (commit: boolean, code?: string) => void
}

const paths = {
  undo: 'M9 5 3 11l6 6M4 11h10a6 6 0 0 1 6 6v2',
  redo: 'm15 5 6 6-6 6M20 11H10a6 6 0 0 0-6 6v2',
  preview: 'M3 9V4h5m8 0h5v5m0 6v5h-5M8 20H3v-5',
  save: 'm4 12 5 5L20 6',
  visible: 'M2 12Q12 -3 22 12Q12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  hidden: 'M3 3l18 18M9 5q7-2 13 7l-3 4M5 8l-3 4q6 9 14 7',
  camera: 'M3 5h12v14H3zM15 10l6-3v10l-6-3',
  forecast: 'M6 17a4 4 0 0 1-1-8 6 6 0 0 1 12-1 4.5 4.5 0 0 1 0 9ZM7 20v1m5-1v1m5-1v1',
  ticker: 'M2 7h20v10H2zM6 12h4m4 0h4',
  summary: 'M3 20V4m0 16h18M8 15v-4m5 4V6m5 9V9',
  front: 'M8 8h12v12H8zM5 15H3V3h12v2',
  reset: 'M4 4v6h6M4 10a8 8 0 1 1 1 7',
}

function icon(name: keyof typeof paths) {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"
      stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>
  )
}

const dimensions = { x: 'Left', y: 'Top', w: 'Width', h: 'Height' }
const names: Record<string, string> = { synopsis: 'Weather synopsis', forecast: 'Daily forecast', ticker: 'Snow ticker', summary: 'Mountain summary' }

function layerIcon(id: string) {
  if (id === 'synopsis' || id === 'forecast') return 'forecast'
  if (id.startsWith('stat:') || id === 'summary') return 'summary'
  return id === 'ticker' ? 'ticker' : 'camera'
}

export function LayoutEditor(handle: Handle<Props>) {
  let { stage, cams, summer } = handle.props
  let labels = { ...names, ...Object.fromEntries(TICKER_FIELDS.map(f => ['stat:' + f, f])), ...Object.fromEntries(cams.map(c => [c.id, c.name])) }
  let selected = handle.props.layers.find(l => l.visible && l.id !== 'summary')?.id ?? 'forecast'
  let draft = handle.props.layout
  let presets = layoutPresets(handle.props.defaults)
  let browsing = true
  let saveButton: HTMLButtonElement
  let backButton: HTMLButtonElement
  let past: Layout[] = []
  let future: Layout[] = []
  let preview = false
  let error = ''
  let saving = false
  let savedCode = ''
  let copied = false
  let doneButton: HTMLButtonElement
  let area: HTMLDivElement
  let canvas: HTMLDivElement
  let size: HTMLOutputElement
  let panel: HTMLElement
  let drag: {
    pointer: number; start: Layer; grip: string; x: number; y: number; rect: DOMRect
    target: HTMLElement; live: HTMLElement; box: Box
  } | undefined

  function fit() {
    if (preview || !area.clientWidth) {
      stage.style.transform = ''
      return
    }
    let { x, y, w, h, scale } = fitStage(innerWidth, innerHeight, area.getBoundingClientRect())
    stage.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + scale + ')'
    Object.assign(canvas.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' })
    size.textContent = innerWidth + ' × ' + innerHeight + '  ·  ' + Math.round(scale * 100) + '%'
  }

  function setPreview(value: boolean) {
    preview = value
    handle.update()
    handle.queueTask(() => {
      fit()
      if (preview) backButton.focus()
      else if (browsing) focusPreset()
    })
  }

  function apply(next: Layout) {
    error = ''
    draft = next
    handle.props.change(next)
  }

  function remember(previous: Layout) {
    past.push(previous)
    if (past.length > 80) past.shift()
    future = []
  }

  function edit(next: Layout) {
    remember(draft)
    apply(next)
  }

  function travel(redo: boolean) {
    let next = (redo ? future : past).pop()
    if (!next) return
    let destination = redo ? past : future
    destination.push(draft)
    apply(next)
  }

  async function save(asNew: boolean) {
    if (saving) return
    saving = true
    error = ''
    handle.update()
    try {
      savedCode = await handle.props.save(draft, asNew)
      copied = false
    } catch (caught) {
      error = caught instanceof Error ? caught.message : 'Could not save. Try again.'
    }
    saving = false
    if (handle.signal.aborted) return
    handle.update()
    if (savedCode) handle.queueTask(() => doneButton.focus())
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(location.origin + '/tv?' + savedCode)
      copied = true
    } catch {
      copied = false
    }
    handle.update()
  }

  function showLayouts(value: boolean) {
    browsing = value
    panel.scrollTop = 0
    handle.update()
    if (value) handle.queueTask(focusPreset)
  }

  function select(id: string) {
    browsing = false
    selected = id
    panel.scrollTop = 0
    handle.update()
  }

  function down(event: PointerEvent, start: Layer, target: HTMLElement) {
    if (event.button !== 0 || drag) return
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur()
    event.preventDefault()
    select(start.id)
    target.setPointerCapture(event.pointerId)
    let grip = event.target instanceof HTMLElement ? event.target.dataset.grip ?? '' : ''
    drag = {
      pointer: event.pointerId, start, grip, x: event.clientX, y: event.clientY, rect: canvas.getBoundingClientRect(),
      target, live: stage.querySelector<HTMLElement>('[data-layer="' + start.id + '"]')!, box: start,
    }
  }

  function guide(selector: string, axis: 'top' | 'left', value?: number) {
    let node = canvas.querySelector<HTMLElement>(selector)!
    node.style.display = value == null ? 'none' : 'block'
    if (value != null) node.style[axis] = value + '%'
  }

  // Move only the two rectangles during a gesture. Commit one undo step on release.
  function move(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointer) return
    let { start, grip, rect, target, live } = drag
    let dx = (event.clientX - drag.x) * 100 / rect.width
    let dy = (event.clientY - drag.y) * 100 / rect.height
    let result = dragBox(start, grip, dx, dy, handle.props.layers, rect.width, rect.height)
    drag.box = result.box
    for (let node of [target, live]) Object.assign(node.style, boxStyle(drag.box))
    guide('.vertical', 'left', result.vertical)
    guide('.horizontal', 'top', result.horizontal)
    for (let input of panel.querySelectorAll<HTMLInputElement>('.dims input')) {
      input.value = String(drag.box[input.name as keyof Box])
    }
  }

  function finish(cancel: boolean) {
    if (!drag) return
    let { target, live, start, box } = drag
    drag = undefined
    guide('.vertical', 'left')
    guide('.horizontal', 'top')
    if (cancel) {
      for (let node of [target, live]) Object.assign(node.style, boxStyle(start))
      for (let input of panel.querySelectorAll<HTMLInputElement>('.dims input')) {
        input.value = String(start[input.name as keyof Box])
      }
    } else if (box !== start) edit(updateLayer(draft, start.id, box))
  }

  function focusPreset() {
    let button = panel.querySelector<HTMLButtonElement>('.preset[aria-pressed="true"]') ??
      panel.querySelector<HTMLButtonElement>('.preset')
    button?.focus()
  }

  // Keep remote navigation separate from arrow-key nudging in the layer editor.
  function browse(key: string, target: EventTarget | null) {
    let buttons = Array.from(panel.querySelectorAll<HTMLButtonElement>('.preset'))
    let index = buttons.findIndex(button => button === target)
    if (index < 0) {
      let header = target instanceof HTMLElement ? target.closest('header') : null
      if (header && (key === 'ArrowLeft' || key === 'ArrowRight')) {
        let actions = Array.from(header.querySelectorAll<HTMLButtonElement>('button:enabled'))
        let offset = key === 'ArrowRight' ? 1 : -1
        let index = actions.findIndex(button => button === target)
        actions[(index + offset + actions.length) % actions.length]?.focus()
      } else focusPreset()
      return
    }
    let step = key === 'ArrowDown' ? 2 : key === 'ArrowUp' ? -2 : key === 'ArrowRight' ? 1 : -1
    let next = buttons[index + step]
    if (next) next.focus()
    else saveButton.focus()
  }

  function keydown(event: KeyboardEvent) {
    if (saving) return
    if (savedCode) {
      if (event.key === 'Escape') handle.props.close(true, savedCode)
      else if (event.key.startsWith('Arrow')) {
        let buttons = Array.from(doneButton.parentElement!.querySelectorAll('button'))
        buttons[(buttons.findIndex(b => b === document.activeElement) + 1) % buttons.length]?.focus()
      }
      return
    }
    if (event.key === 'Escape') {
      if (drag) finish(true)
      else if (preview) setPreview(false)
      else handle.props.close(false)
      return
    }
    if (event.target instanceof HTMLInputElement || preview || drag) return
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault()
      travel(event.shiftKey)
    }
    if (browsing && event.key.startsWith('Arrow')) {
      event.preventDefault()
      browse(event.key, event.target)
      return
    }
    let layer = draft.layers.find(l => l.id === selected)!
    if (layer.visible && event.key.startsWith('Arrow')) {
      event.preventDefault()
      edit(updateLayer(draft, selected, nudge(layer, event.key, event.shiftKey ? 2 : 0.2)))
    }
  }

  handle.queueTask(() => {
    let observer = new ResizeObserver(fit)
    observer.observe(area)
    fit()
    focusPreset()
    window.addEventListener('keydown', keydown, { signal: handle.signal })
    handle.signal.addEventListener('abort', () => {
      observer.disconnect()
      stage.style.transform = ''
      stage.querySelector<HTMLButtonElement>('[aria-label="TV menu"]')?.focus()
    })
  })

  function check(label: string, checked: boolean, set: (value: boolean) => void, disabled = false) {
    return (
      <label class="check">
        <input type="checkbox" checked={checked} disabled={disabled} mix={on('change', event => set(event.currentTarget.checked))} />
        {label}
      </label>
    )
  }

  let field: { key: keyof Box; value: string } | undefined
  let rangeStart: Layout | undefined
  function range(label: string, value: number, min: number, max: number, unit: string, update: (v: number) => Layout) {
    return (
      <label class="range">
        {label}
        <input aria-label={label} type="range" value={value} min={min} max={max}
          mix={[
            on('input', event => {
              rangeStart ??= draft
              apply(update(event.currentTarget.valueAsNumber))
            }),
            on('change', () => {
              if (!rangeStart) return
              remember(rangeStart)
              rangeStart = undefined
              handle.update()
            }),
          ]} />
        <output>{value}{unit}</output>
      </label>
    )
  }

  function forecastOptions() {
    let f = draft.forecast
    let change = (patch: Partial<Layout['forecast']>) => edit({ ...draft, forecast: { ...f, ...patch } })
    return (
      <>
        <div class="group">
          {(['Fade', 'Panel', 'Clear'] as const).map(style => (
            <button key={style} aria-pressed={f.style === style} mix={on('click', () => change({ style }))}>{style}</button>
          ))}
        </div>
        {range('Periods', Math.min(f.periods, summer ? 6 : 10), 1, summer ? 6 : 10, '',
          periods => ({ ...draft, forecast: { ...f, periods } }))}
        {range('Rows', Math.min(f.rows, f.periods), 1, Math.min(4, f.periods), '',
          rows => ({ ...draft, forecast: { ...f, rows } }))}
        <div class="checks">
          {check('Weather icons', f.icons, icons => change({ icons }))}
          {summer ? check('Quotes', f.quote, quote => change({ quote })) : (
            <>
              {check('Snow colors', f.color, color => change({ color }))}
              {check('Trends', f.trends, trends => change({ trends }))}
              {check('Freezing level', f.freezing, freezing => change({ freezing }))}
            </>
          )}
        </div>
      </>
    )
  }

  function tickerOptions() {
    let t = draft.ticker
    return (
      <>
        {range('Scroll time', t.seconds, 10, 120, ' s', seconds => ({ ...draft, ticker: { ...t, seconds } }))}
        {range('Background', t.shade, 0, 100, '%', shade => ({ ...draft, ticker: { ...t, shade } }))}
        <div class="checks" role="group" aria-label="Snow ticker fields">
          {TICKER_FIELDS.map(field => {
            let active = t.fields.includes(field)
            return check(field, active, value => {
              let fields = value ? [...t.fields, field] : t.fields.filter(name => name !== field)
              edit({ ...draft, ticker: { ...t, fields } })
            }, active && t.fields.length === 1)
          })}
        </div>
      </>
    )
  }

  function gallery() {
    let current = JSON.stringify([draft.layers, draft.forecast])
    let active = presets.find(({ layout }) => JSON.stringify([layout.layers, layout.forecast]) === current)
    return (
      <section class="gallery">
        <h2>Choose a layout <span>{active?.name ?? 'Custom'}</span></h2>
        <div class="presets">
          {presets.map(({ name, layout }) => (
            <button class="preset" key={name} aria-pressed={name === active?.name}
              mix={on('click', () => {
                if (name === active?.name) return
                edit({ ...layout, ticker: draft.ticker })
                selected = layout.layers.find(l => l.visible && l.id !== 'summary')!.id
              })}>
              <span class="mini" aria-hidden="true">
                {layout.layers.filter(l => l.visible && handle.props.layers.some(layer => layer.id === l.id)).map(l => (
                  <span key={l.id} class={layerIcon(l.id)} style={boxStyle(l)} />
                ))}
              </span>
              <span class="preset-name">{name}{name === active?.name ? icon('save') : null}</span>
            </button>
          ))}
        </div>
        <div class="legend">
          <span><i />Webcams</span>
          <span><i class="forecast" />Forecast</span>
          {!summer ? <span><i class="ticker" />Ticker</span> : null}
          {handle.props.layers.some(l => l.id === 'summary') ? <span><i class="summary" />Summary</span> : null}
        </div>
        <p>Select a layer on the screen to fine-tune it.</p>
      </section>
    )
  }

  return () => {
    let { layers, defaults, close, code } = handle.props
    let current = draft.layers.find(l => l.id === selected)!
    let camera = cams.some(c => c.id === selected)
    let patch = (values: Partial<Layer>) => edit(updateLayer(draft, selected, values))
    return (
      <div mix={editorStyle}>
        <div hidden={preview} inert={!!savedCode || saving}>
          <header>
            <h1><Snowflake size={23} />TV layout</h1>
            <i />
            <button class="square" aria-label="Undo" title="Undo" disabled={!past.length} mix={on('click', () => travel(false))}>{icon('undo')}</button>
            <button class="square" aria-label="Redo" title="Redo" disabled={!future.length} mix={on('click', () => travel(true))}>{icon('redo')}</button>
            <button mix={on('click', () => edit(defaults))}>Reset layout</button>
            <button class="push" mix={on('click', () => setPreview(true))}>{icon('preview')} Preview</button>
            <i />
            <button mix={on('click', () => close(false))}>Cancel</button>
            {code ? <button title="Keep this code as it is and make another" mix={on('click', () => save(true))}>Save as new code</button> : null}
            <button class="primary" mix={[ref(node => { saveButton = node }), on('click', () => save(false))]}>
              {icon('save')} {saving ? 'Saving…' : code ? 'Save to ' + code : 'Save layout'}
            </button>
          </header>
          <div class="area" mix={ref(node => { area = node })} />
          <div class={browsing ? 'canvas browsing' : 'canvas'} mix={ref(node => { canvas = node })}>
            {layers.map(layer => layer.visible ? (
              <div key={layer.id} data-target={layer.id} class={'target' + (!browsing && layer.id === selected ? ' current' : '')}
                mix={[
                  on('pointerdown', event => down(event, layer, event.currentTarget)),
                  on('pointermove', event => move(event)),
                  on('pointerup', event => { if (event.pointerId === drag?.pointer) finish(false) }),
                  on('lostpointercapture', event => { if (event.pointerId === drag?.pointer) finish(true) }),
                ]} style={boxStyle(layer)}>
                {!browsing && layer.id === selected ? (
                  <>
                    <span class="tag" style={layer.x > 70 ? { right: 0, left: 'auto' } : {}}>{labels[selected]}</span>
                    {['nw', 'ne', 'sw', 'se'].map(grip => (
                      <span key={grip} class="grip" data-grip={grip} style={{
                        left: grip.includes('w') ? '0' : '100%', top: grip.includes('n') ? '0' : '100%',
                        cursor: grip + '-resize',
                      }} />
                    ))}
                  </>
                ) : null}
              </div>
            ) : null)}
            <div class="guide vertical" /><div class="guide horizontal" />
          </div>
          <div class="foot">
            {error ? <span role="alert">{error}</span> : browsing ? (
              <span>Arrows to browse · OK to apply · Up from the first row to save</span>
            ) : (
              <>
                <span>Drag to move · Pull a corner to resize</span>
                <span class="key-tip">Arrow keys to nudge</span>
              </>
            )}
            <output mix={ref(node => { size = node })} />
          </div>
          <aside aria-label="Layout properties" mix={ref(node => { panel = node })}>
            <div class="switcher" role="group" aria-label="Layout tools">
              <button aria-pressed={browsing} mix={on('click', () => showLayouts(true))}>Layouts</button>
              <button aria-pressed={!browsing} mix={on('click', () => showLayouts(false))}>Layers</button>
            </div>
            {browsing ? gallery() : (
              <>
                <section>
                  <h2>Layers <span>{layers.filter(l => l.visible).length} visible</span></h2>
                  {layers.filter(l => l.visible || !l.id.startsWith('stat:')).map(l => (
                    <div key={l.id} class={'row layer' + (selected === l.id ? ' selected' : '') + (l.visible ? '' : ' muted')}>
                      <button class="pick" aria-pressed={l.id === selected} mix={on('click', () => select(l.id))}>
                        {icon(layerIcon(l.id))}
                        <span>{labels[l.id]}</span>
                      </button>
                      <button class="square" aria-label={(l.visible ? 'Hide ' : 'Show ') + labels[l.id]}
                        mix={on('click', () => edit(updateLayer(draft, l.id, { visible: !l.visible })))}>
                        {icon(l.visible ? 'visible' : 'hidden')}
                      </button>
                    </div>
                  ))}
                </section>
                {!summer ? (
                  <section>
                    <h2>Standalone stats</h2>
                    <div class="checks" role="group" aria-label="Standalone stats">
                      {TICKER_FIELDS.map(field => {
                        let id = 'stat:' + field
                        let active = draft.layers.find(l => l.id === id)!.visible
                        return check(field, active, visible => {
                          if (visible) selected = id
                          edit(updateLayer(draft, id, { visible }))
                        })
                      })}
                    </div>
                  </section>
                ) : null}
                <section key={selected}>
                  <h3>{labels[selected]}</h3>
                  <span class="caption">Position & size <span>% of screen</span></span>
                  <div class="dims">
                    {(Object.keys(dimensions) as (keyof Box)[]).map(key => (
                      <label key={key}>
                        {key.toUpperCase()}
                        <input name={key} type="number" aria-label={dimensions[key]} step="0.1" min="0" max="100"
                          value={field?.key === key ? field.value : current[key]}
                          mix={[
                            on('input', event => {
                              field = { key, value: event.currentTarget.value }
                              handle.update()
                            }),
                            on('keydown', event => { if (event.key === 'Enter') event.currentTarget.blur() }),
                            on('blur', event => {
                              field = undefined
                              let value = event.currentTarget.valueAsNumber
                              if (Number.isFinite(value) && current[key] !== value) patch({ [key]: value })
                              else handle.update()
                            }),
                          ]} />%
                      </label>
                    ))}
                  </div>
                  <div class="group">
                    <button mix={on('click', () => patch({ x: (100 - current.w) / 2, y: (100 - current.h) / 2 }))}>Center</button>
                    <button title="Bring to front" mix={on('click', () => edit({ ...draft, layers: [...draft.layers.filter(l => l !== current), current] }))}>{icon('front')} Front</button>
                    <button title="Reset position and size" mix={on('click', () => {
                      let { x, y, w, h } = defaults.layers.find(l => l.id === selected)!
                      patch({ x, y, w, h })
                    })}>{icon('reset')} Reset</button>
                  </div>
                  {!current.visible ? <button class="show primary" mix={on('click', () => patch({ visible: true }))}>Show layer</button> : null}
                </section>
                <section>
                  <h2>Appearance</h2>
                  {range('Opacity', current.opacity, 10, 100, '%', opacity => updateLayer(draft, selected, { opacity }))}
                  {selected.startsWith('stat:') ? check('Show label', current.label, label => patch({ label })) : null}
                  {camera ? (
                    <>
                      {range('Corners', current.radius, 0, 48, ' px', radius => updateLayer(draft, selected, { radius }))}
                      <div class="show">{check('Camera name', current.label, label => patch({ label }))}</div>
                    </>
                  ) : null}
                  {selected === 'forecast' ? forecastOptions() : null}
                  {selected === 'ticker' ? tickerOptions() : null}
                </section>
              </>
            )}
          </aside>
        </div>
        {savedCode ? (
          <div class="saved">
            <div role="dialog" aria-modal="true" aria-labelledby="saved-title">
              <h2 id="saved-title">Your TV code</h2>
              <strong>{savedCode}</strong>
              <p>On the TV, open <b>{location.host}/tv?{savedCode}</b></p>
              <p>Or open {location.host}/tv there and choose <b>Enter TV code</b> in the menu.</p>
              <div class="actions">
                <button mix={on('click', copyLink)}>{copied ? 'Link copied' : 'Copy link'}</button>
                <button class="primary" mix={[ref(node => { doneButton = node }), on('click', () => close(true, savedCode))]}>Done</button>
              </div>
              <small>Save again in this browser to update the TV. Anyone with the code can open this layout and its playlist.</small>
            </div>
          </div>
        ) : null}
        {preview ? (
          <button class="back" mix={[ref(node => { backButton = node }), on('click', () => setPreview(false))]}>
            Back to editing
          </button>
        ) : null}
      </div>
    )
  }
}
