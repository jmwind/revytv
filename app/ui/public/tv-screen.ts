import type { Layout } from './tv-layout.ts'
import type { Video } from './tv-playlist.ts'

// What a TV code opens. A null playlist follows the standard ski films.
export interface TvScreen {
  layout: Layout
  playlist: Video[] | null
  conditions: boolean
}

export const TV_CODE = /^\d{4}$/
const CODES_KEY = 'truflake-tv-codes-v1'

interface Codes {
  /** The code this browser's own layout is saved to */
  mine: string | null
  /** Edit keys for every code made in this browser */
  keys: Record<string, string>
}

function readCodes(): Codes {
  try {
    let { mine, keys } = JSON.parse(localStorage.getItem(CODES_KEY) ?? '') as Codes
    if (keys && typeof keys === 'object') return { mine: mine && keys[mine] ? mine : null, keys }
  } catch {
    // Nothing saved yet, or storage is blocked.
  }
  return { mine: null, keys: {} }
}

function writeCodes(codes: Codes) {
  localStorage.setItem(CODES_KEY, JSON.stringify(codes))
}

// The code this browser can change. A TV showing someone else's code can't.
export function ownCode(open: string | null): string | null {
  let { mine, keys } = readCodes()
  return open ? (keys[open] ? open : null) : mine
}

export class ScreenError extends Error {}

async function send(url: string, method: string, body: unknown) {
  let response = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    .catch(() => { throw new ScreenError('Could not reach Truflake. Check the connection and try again.') })
  let data = await response.json().catch(() => ({})) as { code?: string; key?: string; error?: string }
  return { status: response.status, ok: response.ok, ...data }
}

const failed = 'Could not save the TV code. Try again in a moment.'

// Save to a code made here, or get a new one. Returns the code.
export async function saveScreen(href: string, screen: TvScreen, code: string | null, open: string | null): Promise<string> {
  let codes = readCodes()
  if (code && codes.keys[code]) {
    let result = await send(href + '/' + code, 'PUT', { ...screen, key: codes.keys[code] })
    if (result.ok) return code
    // A code left unused for a year is released. Start again with a new one.
    if (result.status !== 404) throw new ScreenError(result.error ?? failed)
    delete codes.keys[code]
  }
  let result = await send(href, 'POST', screen)
  if (!result.ok || !result.code || !result.key) throw new ScreenError(result.error ?? failed)
  codes.keys[result.code] = result.key
  if (!open) codes.mine = result.code
  try {
    writeCodes(codes)
  } catch {
    // The code still works. This browser just can't change it later.
  }
  return result.code
}

export async function savePlaylistTo(href: string, code: string, playlist: Video[] | null) {
  let codes = readCodes()
  let result = await send(href + '/' + code, 'PUT', { playlist, key: codes.keys[code] })
  if (result.status === 404) {
    // The code was released after a year unused. Nothing is left to update.
    delete codes.keys[code]
    writeCodes(codes)
  } else if (!result.ok) throw new ScreenError(result.error ?? failed)
}

export async function loadScreen(href: string, code: string, signal?: AbortSignal): Promise<TvScreen> {
  let response = await fetch(href + '/' + code, { signal })
  if (response.ok) return await response.json() as TvScreen
  throw new ScreenError(response.status === 404 ? `No TV layout uses ${code}. Check the code and try again.`
    : response.status === 429 ? 'Too many tries. Wait a minute and try again.' : 'Could not open that code. Try again in a moment.')
}
