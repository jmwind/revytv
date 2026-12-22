export interface Video {
  id: string
  title: string
}

export const SKI_FILMS: Video[] = [
  { id: 'fbqHK8i-HdA', title: 'The Ultimate Run · Markus Eder' },
  { id: 'jhGo-ybOPQI', title: 'Elevated · Chris Rubens in Revelstoke' },
  { id: 'hjaqXq4txBE', title: 'Kamase · Sammy Carlson' },
  { id: 'h9MWn6euKhc', title: 'The Alaska Dream · All In' },
  { id: 'yKP7jQknGjs', title: 'One of Those Days 2 · Candide Thovex' },
  { id: '0TTUa13c3tc', title: 'Skiing Pillows on the Powder Highway · Rise & Alpine' },
  { id: 'IXw17Cjbeeo', title: 'Imagination · Tom Wallisch' },
  { id: 'BlXvQn-pB9g', title: 'Skiing in Japan · Matchstick Productions' },
  { id: 'wAHdcDIeCVQ', title: 'Nexus · Arc’teryx' },
  { id: 'dfg_cLwwiZc', title: 'Roots · Foundations of Freeskiing' },
]

const PLAYLIST_KEY = 'truflake-tv-playlist-v1'
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/

export function youtubeId(input: string): string | null {
  let value = input.trim()
  if (VIDEO_ID.test(value)) return value
  let url: URL
  try {
    url = new URL(value.includes('://') ? value : 'https://' + value)
  } catch {
    return null
  }
  if (!['https:', 'http:'].includes(url.protocol)) return null
  let host = url.hostname.replace(/^(www|m|music)\./, '')
  let [, kind, id] = url.pathname.split('/')
  let candidate: string | null | undefined
  if (host === 'youtu.be') candidate = kind
  if (host === 'youtube.com') {
    if (kind === 'watch') candidate = url.searchParams.get('v')
    if (kind === 'shorts' || kind === 'live') candidate = id
  }
  if ((host === 'youtube.com' || host === 'youtube-nocookie.com') && kind === 'embed') candidate = id
  return candidate && VIDEO_ID.test(candidate) ? candidate : null
}

export function validPlaylist(videos: unknown): videos is Video[] {
  return Array.isArray(videos) && videos.length > 0 &&
    videos.every(v => typeof v?.id === 'string' && VIDEO_ID.test(v.id) && typeof v.title === 'string' && v.title.trim()) &&
    new Set(videos.map(v => v.id)).size === videos.length
}

export function isDefaultPlaylist(videos: Video[]) {
  return JSON.stringify(videos) === JSON.stringify(SKI_FILMS)
}

export function readPlaylist(): Video[] {
  try {
    let videos: unknown = JSON.parse(localStorage.getItem(PLAYLIST_KEY) ?? 'null')
    if (validPlaylist(videos)) return videos
  } catch {
    // A blocked store or a damaged entry must not stop a wall display.
  }
  return SKI_FILMS
}

export function savePlaylist(videos: Video[]) {
  if (isDefaultPlaylist(videos)) localStorage.removeItem(PLAYLIST_KEY)
  else localStorage.setItem(PLAYLIST_KEY, JSON.stringify(videos))
}
