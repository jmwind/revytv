// TV layouts saved under a four-digit code, so a TV can open one without editing.
import { randomBytes, randomInt } from 'node:crypto'

import { defaultLayout, parseLayout } from '../ui/public/tv-layout.ts'
import { isDefaultPlaylist, validPlaylist } from '../ui/public/tv-playlist.ts'
import type { TvScreen } from '../ui/public/tv-screen.ts'
import { WEBCAMS } from '../ui/public/webcams.tsx'
import { digest } from './community.ts'
import { get, getRedis, set, useUpstash } from './storage.ts'

interface SavedScreen extends TvScreen {
  /** Hash of the key held by the browser that made this code */
  owner: string
}

export interface ScreenStore {
  /** Reading also keeps the code alive for another year. */
  read(code: string): Promise<SavedScreen | null>
  /** False when the code is already taken. */
  create(code: string, screen: SavedScreen): Promise<boolean>
  write(code: string, screen: SavedScreen): Promise<void>
}

// Codes are scarce, so release any that no TV has opened for a year.
const YEAR = 365 * 24 * 60 * 60
const keyOf = (code: string) => 'tv:' + (process.env.VERCEL_ENV ?? 'local') + ':' + code

const store: ScreenStore = {
  async read(code) {
    if (useUpstash()) return await getRedis().getex<SavedScreen>(keyOf(code), { ex: YEAR })
    return get<SavedScreen>(keyOf(code))
  },
  async create(code, screen) {
    if (useUpstash()) return (await getRedis().set(keyOf(code), screen, { nx: true, ex: YEAR })) === 'OK'
    if (await get(keyOf(code))) return false
    await set(keyOf(code), screen, YEAR)
    return true
  },
  write: (code, screen) => set(keyOf(code), screen, YEAR),
}

const defaults = defaultLayout(WEBCAMS, false)

/** Check the parts of a screen that were sent. Null when any is invalid. */
export function parseScreen(value: unknown): Partial<TvScreen> | null {
  if (typeof value !== 'object' || value === null) return null
  let { layout, playlist, conditions } = value as Record<string, unknown>
  let screen: Partial<TvScreen> = {}
  if (layout !== undefined) {
    let parsed = parseLayout(layout, defaults)
    if (!parsed) return null
    screen.layout = parsed
  }
  if (playlist === null) screen.playlist = null
  else if (playlist !== undefined) {
    if (!validPlaylist(playlist) || playlist.length > 200) return null
    screen.playlist = isDefaultPlaylist(playlist) ? null
      : playlist.map(({ id, title }) => ({ id, title: title.trim().slice(0, 100) }))
  }
  if (conditions !== undefined) {
    if (typeof conditions !== 'boolean') return null
    screen.conditions = conditions
  }
  return screen
}

export function tvScreens(db: ScreenStore, pick = () => String(randomInt(10_000)).padStart(4, '0')) {
  return {
    async open(code: string): Promise<TvScreen | null> {
      let saved = await db.read(code)
      if (!saved) return null
      let { layout, playlist, conditions } = saved
      return { layout, playlist, conditions }
    },
    async create(screen: TvScreen): Promise<{ code: string; key: string } | null> {
      let key = randomBytes(16).toString('hex')
      for (let i = 0; i < 25; i++) {
        let code = pick()
        if (await db.create(code, { ...screen, owner: digest(key) })) return { code, key }
      }
      return null
    },
    async update(code: string, key: string, changes: Partial<TvScreen>): Promise<'saved' | 'missing' | 'denied'> {
      let saved = await db.read(code)
      if (!saved) return 'missing'
      if (saved.owner !== digest(key)) return 'denied'
      await db.write(code, { ...saved, ...changes })
      return 'saved'
    },
  }
}

export const screens = tvScreens(store)
