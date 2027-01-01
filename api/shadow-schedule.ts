import { handleCallback, sendBatch } from '@vercel/queue'
import { formatDate } from '../app/server/forecast-dates.ts'
import { collect, enabled, slot, ttl, type Attempt } from '../app/server/shadow-job.ts'
import { getRedis, useUpstash } from '../app/server/storage.ts'

type Job = { name: string } | { due: number }

export const POST = handleCallback<Job>(async (message, metadata) => {
  if ('name' in message && message.name !== 'mountain-shadow') return
  const retry = 'due' in message
  let due = retry ? message.due : slot(formatDate(metadata.createdAt))
  if (!enabled(process.env.VERCEL_ENV, process.env.SHADOW_FIRST_SLOT, due)) return
  if (!useUpstash() || metadata.topicName !== 'mountain-shadow') throw new Error('Shadow configuration')
  let redis = getRedis()
  await collect(due, retry, {
    claim: async (key, value) => !!await redis.set(key, value, { nx: true, ex: ttl }),
    attempts: keys => redis.mget<(Attempt | null)[]>(...keys),
  }, async job => {
    let [result] = await sendBatch(metadata.topicName, [job])
    if (result?.status === 'failed') throw new Error('Shadow retry enqueue failed')
  })
})
