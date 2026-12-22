import * as assert from 'remix/assert'
import { describe, it } from 'remix/test'

import { router } from '../app/router.ts'
import { parseScreen, tvScreens, type ScreenStore } from '../app/server/tv-screens.ts'
import { defaultLayout, updateLayer } from '../app/ui/public/tv-layout.ts'
import { SKI_FILMS } from '../app/ui/public/tv-playlist.ts'
import { ownCode, saveScreen } from '../app/ui/public/tv-screen.ts'
import { WEBCAMS } from '../app/ui/public/webcams.tsx'

const layout = updateLayer(defaultLayout(WEBCAMS, false), 'gnorm', { x: 40, visible: false })
const screen = { layout, playlist: [{ id: 'Ab_-0123456', title: 'Our trip' }], conditions: false }

function memory() {
  let data = new Map<string, string>()
  let db: ScreenStore = {
    async read(code) { return JSON.parse(data.get(code) ?? 'null') },
    async create(code, value) {
      if (data.has(code)) return false
      data.set(code, JSON.stringify(value))
      return true
    },
    async write(code, value) { data.set(code, JSON.stringify(value)) },
  }
  return { data, db }
}

function send(path: string, method: string, body: unknown, headers: Record<string, string> = {}) {
  return router.fetch(new Request('http://localhost' + path, {
    method, body: typeof body === 'string' ? body : JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', Origin: 'http://localhost', ...headers },
  }))
}

describe('TV codes', () => {
  it('gives each layout its own four digits and only lets its maker change it', async () => {
    let { data, db } = memory()
    let picks = ['0042', '0042', '0042', '7310']
    let screens = tvScreens(db, () => picks.shift()!)
    let first = (await screens.create(screen))!
    let second = (await screens.create({ ...screen, conditions: true }))!
    assert.deepEqual([first.code, second.code], ['0042', '7310'])
    assert.notEqual(first.key, second.key)
    assert.ok(![...data.values()].some(v => v.includes(first.key)))
    assert.deepEqual(await screens.open('0042'), screen)
    assert.equal(await screens.open('9999'), null)

    assert.equal(await screens.update('0042', second.key, { conditions: true }), 'denied')
    assert.equal(await screens.update('0042', '', { conditions: true }), 'denied')
    assert.equal(await screens.update('9999', first.key, { conditions: true }), 'missing')
    assert.deepEqual(await screens.open('0042'), screen)
    assert.equal(await screens.update('0042', first.key, { playlist: null }), 'saved')
    assert.deepEqual(await screens.open('0042'), { ...screen, playlist: null })

    let full = tvScreens(db, () => '0042')
    assert.equal(await full.create(screen), null)
  })

  it('picks codes of exactly four digits', async () => {
    let { data, db } = memory()
    let screens = tvScreens(db)
    for (let i = 0; i < 50; i++) await screens.create(screen)
    assert.equal(data.size, 50)
    assert.ok([...data.keys()].every(code => /^\d{4}$/.test(code)))
  })

  it('stores only checked fields', () => {
    let extra = { ...screen, admin: true, layout: { ...layout, note: 'x', layers: layout.layers.map(l => ({ ...l, html: '<b>' })) } }
    assert.deepEqual(parseScreen(extra), screen)
    assert.deepEqual(parseScreen({ playlist: SKI_FILMS }), { playlist: null })
    for (let bad of [null, 'x', { layout: {} }, { playlist: [] }, { playlist: [{ id: '?', title: 'x' }] }, { conditions: 1 }]) {
      assert.equal(parseScreen(bad), null)
    }
  })

  it('refuses saves from other sites, oversized bodies and unknown codes', async () => {
    assert.equal((await send('/api/tv', 'POST', screen, { Origin: 'https://example.com' })).status, 403)
    assert.equal((await send('/api/tv', 'POST', 'x'.repeat(40_001))).status, 413)
    assert.equal((await send('/api/tv', 'POST', '{')).status, 400)
    assert.equal((await send('/api/tv', 'POST', { conditions: true })).status, 400)
    assert.equal((await send('/api/tv/nope', 'PUT', { key: 'x' })).status, 404)
    let missing = await router.fetch(new Request('http://localhost/api/tv/12345'))
    assert.equal(missing.status, 404)
    assert.ok(missing.headers.get('cache-control')?.includes('no-store'))
  })

  it('accepts every request type through the deployed entry point', async () => {
    // Vercel answers 405 for any method this file does not export.
    let path = '../api/index.js'
    let entry = await import(path) as Record<string, ((request: Request) => Promise<Response>) | undefined>
    for (let [method, code, status] of [['GET', '/12345', 404], ['POST', '', 400], ['PUT', '/nope', 404]] as const) {
      let response = await entry[method]?.(new Request('http://localhost/api/tv' + code, {
        method, body: method === 'GET' ? undefined : '{"key":"x"}',
        headers: { 'Content-Type': 'application/json', Origin: 'http://localhost' },
      }))
      assert.equal(response?.status, status, method)
    }
  })

  it('remembers codes in the browser that made them, and copies a layout made elsewhere', async () => {
    let globals = { localStorage: globalThis.localStorage, fetch: globalThis.fetch }
    let saved = new Map<string, string>()
    let calls: string[] = [], status = 200, next = 1000
    Object.assign(globalThis, {
      localStorage: { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => saved.set(k, v) },
      fetch: async (url: string, init: RequestInit) => {
        calls.push(init.method + ' ' + url)
        if (init.method === 'PUT') return Response.json({}, { status })
        return Response.json({ code: String(++next), key: 'k' + next }, { status: 201 })
      },
    })
    try {
      assert.equal(ownCode(null), null)
      assert.equal(await saveScreen('/api/tv', screen, ownCode(null), null), '1001')
      assert.equal(await saveScreen('/api/tv', screen, ownCode(null), null), '1001')
      // A code from elsewhere is copied, without replacing this browser's own.
      assert.equal(ownCode('5555'), null)
      assert.equal(await saveScreen('/api/tv', screen, ownCode('5555'), '5555'), '1002')
      assert.deepEqual([ownCode(null), ownCode('1002')], ['1001', '1002'])
      // An expired code is replaced. Other failures keep it.
      status = 503
      await assert.rejects(() => saveScreen('/api/tv', screen, '1001', null))
      assert.equal(ownCode(null), '1001')
      status = 404
      assert.equal(await saveScreen('/api/tv', screen, '1001', null), '1003')
      assert.equal(ownCode(null), '1003')
      assert.deepEqual(calls, ['POST /api/tv', 'PUT /api/tv/1001', 'POST /api/tv', 'PUT /api/tv/1001', 'PUT /api/tv/1001', 'POST /api/tv'])
    } finally {
      Object.assign(globalThis, globals)
    }
  })
})
