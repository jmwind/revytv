import { formatDate } from './forecast-dates.ts'
import { arms, hour, type Arm, decode } from './shadow.ts'

export type Attempt = {
  startedAt: string
  finishedAt: string
  status: string
  http?: number
  retryAt?: number
  receivedAt?: string
  wind?: boolean
}
export type Archive = {
  claim(key: string, value: object): Promise<boolean>
  attempts(keys: string[]): Promise<(Attempt | null)[]>
}
export const ttl = 731 * 86400
export const jobKey = (due: number, retry: boolean) => `shadow:v1:production:job:${due}:${retry ? 2 : 1}`
export const delivery = (arm: Arm, retry: boolean) => `${arm.key}:delivery:${retry ? 2 : 1}`
export const slot = (date: string) => Date.parse(date + 'T20:15Z')
export const targetFor = (due: number) => formatDate(new Date(due + 24 * hour))

export function enabled(environment: string | undefined, first: string | undefined, due: number) {
  if (environment !== 'production' || !first) return false
  let start = slot(first)
  return start <= due && formatDate(new Date(start)) === first
}

export function retryJob(due: number, now: number) {
  return {
    payload: { due }, idempotencyKey: 'shadow-' + due,
    delaySeconds: Math.ceil((due + hour - now) / 1000), retentionSeconds: 6300,
  }
}

export async function collect(due: number, retry: boolean, store: Archive, enqueue: (job: ReturnType<typeof retryJob>) => Promise<void>,
  request = fetch, now = Date.now) {
  let start = now()
  let scheduled = due + (retry ? hour : 0)
  if (!Number.isFinite(due) || start < scheduled || start >= scheduled + hour * 0.75 ||
      slot(formatDate(new Date(due))) !== due) return
  let panel = arms(targetFor(due))
  // Arrange recovery before the first fetch, even if the worker later dies.
  if (!retry) await enqueue(retryJob(due, start))
  let prior = retry ? await store.attempts(panel.map(a => delivery(a, false))) : []
  let pause = Math.max(0, ...prior.map(a => a?.retryAt ?? 0))
  if (pause > start) return
  if (!await store.claim(jobKey(due, retry), { due, start })) return
  let pending = panel.filter((_, i) => !['saved', 'duplicate', 'permanent'].includes(prior[i]?.status ?? ''))
  async function worker() {
    while (pending.length && now() >= pause && now() < start + 18000) {
      let arm = pending.shift()!
      let began = now()
      let meta: Attempt = { startedAt: new Date(began).toISOString(), finishedAt: '', status: 'network' }
      let signal = AbortSignal.timeout(7000)
      try {
        let url = 'https://single-runs-api.open-meteo.com/v1/forecast?' + new URLSearchParams(arm.request)
        let response = await request(url, { signal, redirect: 'error' })
        meta.http = response.status
        if (response.status === 429 || response.status === 503 && response.headers.has('retry-after')) {
          let after = response.headers.get('retry-after')
          let until = after && /^\d+$/.test(after) ? now() + Number(after) * 1000 : Date.parse(after ?? '')
          meta.retryAt = Math.max(now() + 60000, Number.isFinite(until) ? until : 0)
          pause = Math.max(pause, meta.retryAt)
          meta.status = 'limited'
        } else if (response.status !== 200) {
          meta.status = response.status >= 500 || [404, 408, 425].includes(response.status) ? 'transient' : 'permanent'
        } else {
          meta.status = 'invalid'
          let raw = await response.json()
          let received = now()
          if (received >= arm.open) meta.status = 'late'
          else {
            let record = decode(arm, raw, received)
            meta.receivedAt = record.receivedAt
            meta.wind = record.readings.every(p => !!p.wind)
            meta.status = 'storage'
            meta.status = await store.claim(arm.key, record) ? 'saved' : 'duplicate'
          }
        }
      } catch (error) {
        if (signal.aborted || error instanceof Error && error.name === 'TimeoutError') meta.status = 'timeout'
      }
      meta.finishedAt = new Date(now()).toISOString()
      await store.claim(delivery(arm, retry), meta)
    }
  }
  await Promise.all([worker(), worker(), worker()])
}
