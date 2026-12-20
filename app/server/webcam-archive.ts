import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { bustCache, REFRESH_MS, WEBCAMS, type Webcam } from '../ui/public/webcams.tsx'
import { resortClock } from './forecast-dates.ts'
import { getRedis } from './storage.ts'

const DAY = 86_400_000
const slot = (time: number) => time - time % REFRESH_MS

interface Capture {
  time: number
  cameras: string[]
}

interface Archive {
  claim(start: number): Promise<boolean>
  save(time: number, frames: Map<string, Buffer>): Promise<void>
  list(start: number, count?: number): Promise<Capture[]>
  read(id: string, time: number): Promise<Buffer | null>
}

// One small index entry per interval. Listing a day never reads the photos.
export function redisArchive(prefix: string, redis = getRedis()): Archive {
  return {
    async claim(start) {
      return !!await redis.set(`${prefix}claim:${start}`, 1, { nx: true, px: REFRESH_MS })
    },
    async save(time, frames) {
      let transaction = redis.multi()
      let start = slot(time)
      let expiry = { pxat: start + DAY }
      for (let [id, frame] of frames) {
        transaction.set(`${prefix}${id}:${time}`, frame.toString('base64'), expiry)
      }
      transaction.set(prefix + start, { time, cameras: [...frames.keys()] }, expiry)
      await transaction.exec()
    },
    async list(start, count = DAY / REFRESH_MS) {
      let keys = Array.from({ length: count }, (_, i) => prefix + (start - (count - i - 1) * REFRESH_MS))
      let entries = await redis.mget<(Capture | null)[]>(...keys)
      return entries.filter(entry => entry !== null)
    },
    async read(id, time) {
      let data = await redis.get<string>(`${prefix}${id}:${time}`)
      return data ? Buffer.from(data, 'base64') : null
    },
  }
}

// Keep local photos separate from the forecast file, even with .env.local.
export function localArchive(root: string): Archive {
  async function slots(start: number) {
    await mkdir(root, { recursive: true })
    let entries = (await readdir(root)).filter(name => /^\d+$/.test(name))
    await Promise.all(entries.filter(name => +name <= start - DAY)
      .map(name => rm(join(root, name), { recursive: true, force: true })))
    return entries.filter(name => +name > start - DAY && +name <= start).sort()
  }
  return {
    async claim(start) {
      await slots(start)
      try {
        await mkdir(join(root, String(start)))
        return true
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'EEXIST') return false
        throw error
      }
    },
    async save(time, frames) {
      let dir = join(root, String(slot(time)))
      for (let [id, frame] of frames) await writeFile(join(dir, `${id}-${time}.webp`), frame)
    },
    async list(start, count = DAY / REFRESH_MS) {
      let result: Capture[] = []
      for (let name of (await slots(start)).slice(-count)) {
        let files = await readdir(join(root, name))
        let match = files[0]?.match(/-(\d+)\.webp$/)
        if (match) result.push({ time: Number(match[1]), cameras: files.map(file => file.split('-')[0]!) })
      }
      return result
    },
    async read(id, time) {
      return readFile(join(root, String(slot(time)), `${id}-${time}.webp`)).catch(() => null)
    },
  }
}

function archive() {
  return process.env.VERCEL_ENV && process.env.VERCEL_ENV !== 'development'
    ? redisArchive(`webcam:${process.env.VERCEL_ENV}:`)
    : localArchive('data/webcams')
}

async function snapshot(cam: Webcam, now: number, request: typeof fetch) {
  let response = await request(bustCache(cam.url, now), { signal: AbortSignal.timeout(10_000) })
  if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`)
  let chunks: Uint8Array[] = []
  let size = 0
  let reader = response.body.getReader()
  while (true) {
    let { done, value: chunk } = await reader.read()
    if (done || !chunk) break
    size += chunk.length
    if (size > 4_000_000) {
      await reader.cancel()
      throw new Error('Webcam image too large')
    }
    chunks.push(chunk)
  }
  let jpeg = Buffer.concat(chunks)
  if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) throw new Error('Expected a JPEG')
  let { default: sharp } = await import('sharp')
  return sharp(jpeg, { limitInputPixels: 12_000_000 }).resize({ width: 640, withoutEnlargement: true })
    .webp({ quality: 55 }).toBuffer()
}

// The public trigger accepts no input. Only the first call per slot can fetch
// the four fixed feeds, including when a scheduled run is delivered twice.
export async function captureWebcams(now = Date.now(), store = archive(), request = fetch) {
  if (!await store.claim(slot(now))) return { skipped: true }
  let frames = new Map<string, Buffer>()
  await Promise.all(WEBCAMS.map(async cam => {
    try {
      frames.set(cam.id, await snapshot(cam, now, request))
    } catch (error) {
      console.warn('Webcam capture failed', cam.id, error)
    }
  }))
  if (frames.size) await store.save(now, frames)
  return { saved: frames.size }
}

export async function webcamReplay(url: URL, now = Date.now(), store = archive()) {
  let id = url.searchParams.get('camera')
  let missing = () => new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } })
  if (!id || !WEBCAMS.some(cam => cam.id === id)) return missing()
  let start = slot(now)
  // Reuse the scheduled WebP, never a previous interval's photo. The
  // browser falls back to the live JPEG if this capture isn't ready yet.
  if (url.searchParams.has('preview')) {
    let [capture] = await store.list(start, 1)
    if (!capture || slot(capture.time) !== start || !capture.cameras.includes(id)) return missing()
    let frame = await store.read(id, capture.time)
    if (!frame) return missing()
    let ttl = Math.floor((start + REFRESH_MS - now) / 1000)
    return new Response(new Uint8Array(frame), {
      headers: { 'Content-Type': 'image/webp', 'Cache-Control': `public, max-age=${ttl}, s-maxage=${ttl}` },
    })
  }
  let stamp = url.searchParams.get('time')
  if (stamp === null) {
    let entries = await store.list(start)
    let clock = new Intl.DateTimeFormat('en-US', {
      timeZone: resortClock(new Date(now)).timeZone,
      month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
    })
    let frames = entries.filter(entry => entry.cameras.includes(id))
      .map(({ time }) => ({ time, label: clock.format(time) }))
    let ttl = Math.min(30, Math.floor((start + REFRESH_MS - now) / 1000))
    return Response.json(frames, { headers: { 'Cache-Control': `public, max-age=0, s-maxage=${ttl}` } })
  }
  let time = Number(stamp)
  if (!Number.isSafeInteger(time) || time > now || time < start - DAY + REFRESH_MS) return missing()
  let frame = await store.read(id, time)
  if (!frame) return missing()
  let ttl = Math.floor((slot(time) + DAY - now) / 1000)
  return new Response(new Uint8Array(frame), {
    headers: { 'Content-Type': 'image/webp', 'Cache-Control': `public, max-age=${ttl}, immutable` },
  })
}
