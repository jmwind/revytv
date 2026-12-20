import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Redis, type Requester } from '@upstash/redis'
import * as assert from 'remix/assert'
import { describe, it } from 'remix/test'
import sharp from 'sharp'

import { captureWebcams, localArchive, redisArchive, webcamReplay } from '../app/server/webcam-archive.ts'
import { REFRESH_MS, WEBCAMS } from '../app/ui/public/webcams.tsx'

const start = Date.UTC(2026, 11, 19, 17)
const day = 144 * REFRESH_MS
const url = (camera: string, time?: number) =>
  new URL('https://example.com/api/webcams?camera=' + camera + (time == null ? '' : '&time=' + time))

describe('Webcam time-lapse', () => {
  it('captures once per interval, skips broken cameras and only serves known images', async () => {
    let root = await mkdtemp(join(tmpdir(), 'webcams-'))
    try {
      let store = localArchive(root)
      let calls = 0
      let jpeg = await sharp({ create: { width: 1280, height: 720, channels: 3, background: 'white' } }).jpeg().toBuffer()
      let request: typeof fetch = async src => {
        calls++
        return new Response(String(src).includes('ripper') ? '<html>' : new Uint8Array(jpeg))
      }
      let time = start + 123456
      let results = await Promise.all([time, time].map(t => captureWebcams(t, store, request)))
      assert.equal(calls, WEBCAMS.length)
      assert.ok(results.some(r => r.saved === WEBCAMS.length - 1))
      assert.ok(results.some(r => r.skipped))
      assert.deepEqual(await (await webcamReplay(url('ripper'), time, store)).json(), [])
      assert.deepEqual(await (await webcamReplay(url('gnorm'), time, store)).json(), [
        { time, label: 'Dec 19, 10:02 AM' },
      ])
      let preview = url('gnorm')
      preview.searchParams.set('preview', '')
      let thumbnail = await webcamReplay(preview, time, store)
      assert.equal(thumbnail.headers.get('Cache-Control'), 'public, max-age=476, s-maxage=476')
      assert.equal((await webcamReplay(preview, time + REFRESH_MS, store)).status, 404)
      let frame = await webcamReplay(url('gnorm', time), time, store)
      assert.deepEqual(await thumbnail.bytes(), await frame.clone().bytes())
      assert.equal(frame.headers.get('Content-Type'), 'image/webp')
      assert.equal(frame.headers.get('Cache-Control'), 'public, max-age=86276, immutable')
      let image = await sharp(await frame.bytes()).metadata()
      assert.equal(image.width, 640)
      assert.equal(image.format, 'webp')
      for (let bad of [url('unknown'), url('gnorm', time + 1), url('gnorm', NaN), url('ripper', time)]) {
        assert.equal((await webcamReplay(bad, time, store)).status, 404)
      }
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('lists a rolling day in order and deletes expired intervals even across a long gap', async () => {
    let root = await mkdtemp(join(tmpdir(), 'webcams-'))
    try {
      let store = localArchive(root)
      let now = start + day
      for (let slot of [start - day, start, start + REFRESH_MS, now - REFRESH_MS, now]) {
        await store.claim(slot)
        await store.save(slot, new Map([['gnorm', Buffer.from('frame')]]))
      }
      assert.equal((await webcamReplay(url('gnorm', start), now, store)).status, 404)
      assert.deepEqual((await store.list(now)).map(c => c.time), [start + REFRESH_MS, now - REFRESH_MS, now])
      assert.equal((await readdir(root)).length, 3)
      assert.deepEqual(await store.list(now + day), [])
      assert.deepEqual(await readdir(root), [])
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('expires the Redis index and every photo together and only lists 144 metadata keys', async () => {
    let requests: unknown[] = []
    let request: Requester['request'] = async ({ body, path }) => {
      requests.push(body)
      if (path?.includes('multi-exec')) return [{ result: 'OK' }, { result: 'OK' }] as never
      return { result: (requests.length === 1 ? 'OK' : []) as never }
    }
    let store = redisArchive('webcam:test:', new Redis({ request }))
    assert.ok(await store.claim(start))
    await store.save(start + 5, new Map([['gnorm', Buffer.from('hello')]]))
    await store.list(start)
    assert.deepEqual(requests[0], ['set', 'webcam:test:claim:' + start, 1, 'nx', 'px', REFRESH_MS])
    assert.deepEqual(requests[1], [
      ['set', 'webcam:test:gnorm:' + (start + 5), 'aGVsbG8=', 'pxat', start + day],
      ['set', 'webcam:test:' + start, JSON.stringify({ time: start + 5, cameras: ['gnorm'] }), 'pxat', start + day],
    ])
    let keys = requests[2] as string[]
    assert.equal(keys.length, 145)
    assert.equal(keys[0], 'mget')
    assert.equal(keys[1], 'webcam:test:' + (start - day + REFRESH_MS))
    assert.equal(keys.at(-1), 'webcam:test:' + start)
  })
})
