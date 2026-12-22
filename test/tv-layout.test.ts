import * as assert from 'remix/assert'
import { jsx } from 'remix/component/jsx-runtime'
import { renderToString } from 'remix/component/server'
import { describe, it } from 'remix/test'

import { TvBoard } from '../app/ui/public/tv-board.tsx'
import {
  defaultLayout, fitBox, LAYOUT_KEY, readLayout, saveLayout, updateLayer,
} from '../app/ui/public/tv-layout.ts'
import { dragBox, fitStage, layoutPresets, nudge } from '../app/ui/public/tv-layout-tools.ts'
import { WEBCAMS } from '../app/ui/public/webcams.tsx'

const defaults = defaultLayout(WEBCAMS, false)
const cam = { ...defaults.layers[1]!, x: 10, y: 20, w: 25, h: 25 }

describe('TV layout', () => {
  it('offers eight distinct arrangements and keeps hidden layers available for editing', () => {
    for (let summer of [false, true]) {
      let original = defaultLayout(WEBCAMS, summer)
      let presets = layoutPresets(original)
      assert.equal(presets.length, 8)
      assert.equal(new Set(presets.map(p => p.name)).size, 8)
      assert.equal(presets[0]?.layout, original)
      let arrangements = new Set<string>()
      for (let { layout } of presets) {
        assert.deepEqual(layout.layers.map(l => l.id), original.layers.map(l => l.id))
        let visible = layout.layers.filter(l => l.visible && l.id !== 'summary' && (!summer || l.id !== 'ticker'))
        arrangements.add(JSON.stringify(visible))
        assert.ok(visible.some(l => l.id === 'forecast'))
        for (let { id, x, y, w, h } of layout.layers) {
          let box = { x, y, w, h }
          assert.deepEqual(fitBox(box, id), box)
        }
      }
      assert.equal(arrangements.size, 8)
    }
  })

  it('places all four Classic Small webcams in a low row above a slimmer forecast and the Classic ticker', () => {
    let small = layoutPresets(defaults).find(p => p.name === 'Classic Small')!.layout
    let cameras = small.layers.filter(l => WEBCAMS.some(cam => cam.id === l.id))
    let forecast = small.layers.find(l => l.id === 'forecast')!
    let ticker = small.layers.find(l => l.id === 'ticker')!
    assert.equal(cameras.length, 4)
    assert.ok(cameras.every(l => l.visible && l.y === cameras[0]!.y && l.y >= 50 && l.y + l.h <= forecast.y))
    assert.ok(forecast.h < defaults.layers.find(l => l.id === 'forecast')!.h)
    assert.equal(forecast.y + forecast.h, ticker.y)
    assert.deepEqual(ticker, defaults.layers.find(l => l.id === 'ticker'))
  })

  it('keeps the new presets clear of overlaps even with the mountain summary', () => {
    for (let { layout } of layoutPresets(defaults).slice(1)) {
      let visible = layout.layers.filter(l => l.visible)
      for (let [i, a] of visible.entries()) {
        for (let b of visible.slice(i + 1)) {
          assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y)
        }
      }
    }
  })

  it('offers editing on both screens and defers camera requests until local preferences are known', async () => {
    for (let conditions of [false, true]) {
      let html = await renderToString(jsx(TvBoard, {
        cams: WEBCAMS, conditions, summer: false, forecast: [], summerForecast: [], ticker: [], error: null,
        editHref: '/tv?edit', switchHref: '/tv', code: null, screen: null, badCode: null, screenHref: '/api/tv', snowReportHref: '/snow', summerForecastHref: '/summer',
      }))
      assert.ok(html.includes('Edit TV layout'))
      assert.equal(html.includes('data-layer="summary"'), conditions)
      assert.ok(!/<img[^>]+\bsrc=/.test(html))
      assert.equal(html.match(/<figure/g)?.length, WEBCAMS.length)
    }
  })

  it('keeps the live preview at the exact screen aspect ratio', () => {
    let area = { x: 30, y: 80, width: 960, height: 600 }
    assert.deepEqual(fitStage(3840, 2160, area), { x: 30, y: 110, w: 960, h: 540, scale: 0.25 })
    assert.deepEqual(fitStage(1200, 1000, area), { x: 150, y: 80, w: 720, h: 600, scale: 0.6 })
  })

  it('limits each corner without moving the opposite one, even beyond the screen', () => {
    let resize = (grip: string, dx: number, dy: number) => dragBox(cam, grip, dx, dy, [], 1000, 500).box
    assert.deepEqual(resize('nw', -50, -50), { x: 0, y: 0, w: 35, h: 45 })
    assert.deepEqual(resize('ne', 90, 10), { x: 10, y: 30, w: 90, h: 15 })
    assert.deepEqual(resize('se', -100, -100), { x: 10, y: 20, w: 8, h: 7 })
    assert.deepEqual(resize('sw', 10, 10), { x: 20, y: 20, w: 15, h: 35 })
  })

  it('snaps to screen centres and visible neighbours in preview pixels', () => {
    let neighbour = { ...cam, id: 'other', x: 70 }
    let snap = dragBox(cam, '', 34.7, 17, [neighbour], 1000, 500)
    assert.equal(snap.vertical, 70)
    assert.equal(snap.horizontal, 50)
    assert.deepEqual(snap.box, { x: 45, y: 37.5, w: 25, h: 25 })
    assert.equal(dragBox(cam, '', 34.7, 17, [neighbour], 2000, 500).vertical, undefined)
    assert.equal(dragBox(cam, '', 34.7, 17, [{ ...neighbour, visible: false }], 1000, 500).vertical, undefined)
  })

  it('can nudge through guides, and clamps keyboard and manual changes', () => {
    assert.equal(nudge(cam, 'ArrowLeft', 0.2).x, 9.8)
    assert.equal(nudge(cam, 'ArrowDown', 200).y, 75)
    assert.deepEqual(fitBox({ x: -30, y: 99, w: 110, h: 0 }, 'ticker'), { x: 0, y: 97, w: 100, h: 3 })
  })

  it('isolates unsaved changes and round-trips order, style, visibility and ticker fields', () => {
    let original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
    let data = new Map<string, string>([['truflake-tv-ticker', 'hidden']])
    let store = {
      getItem: (key: string) => data.get(key),
      setItem: (key: string, value: string) => data.set(key, value),
    }
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: store })
    try {
      let layout = readLayout(defaults)
      assert.equal(layout.layers.at(-1)?.visible, false)
      let draft = updateLayer(layout, 'gnorm', { x: 34, label: false, opacity: 60 })
      draft.layers.reverse()
      draft.forecast = { ...draft.forecast, periods: 4, style: 'Panel', freezing: false }
      draft.ticker = { fields: ['Wind', 'Base'], shade: 20, seconds: 40 }
      assert.deepEqual(readLayout(defaults), layout)
      saveLayout(draft)
      assert.deepEqual(readLayout(defaults), draft)
      assert.equal(defaults.layers[1]?.label, true)
      assert.equal(defaults.layers.at(-1)?.visible, true)

      for (let invalid of ['{', '{}', JSON.stringify({ ...draft, layers: [cam] }),
        JSON.stringify({ ...draft, layers: draft.layers.map(() => cam) }),
        JSON.stringify({ ...draft, ticker: { ...draft.ticker, fields: ['unknown'] } }),
        JSON.stringify({ ...draft, forecast: { ...draft.forecast, style: 'invalid' } })]) {
        data.set(LAYOUT_KEY, invalid)
        assert.equal(readLayout(defaults), defaults)
      }
      store.getItem = () => { throw Error('Storage unavailable') }
      assert.equal(readLayout(defaults), defaults)
    } finally {
      if (original) Object.defineProperty(globalThis, 'localStorage', original)
      else Reflect.deleteProperty(globalThis, 'localStorage')
    }
  })
})
