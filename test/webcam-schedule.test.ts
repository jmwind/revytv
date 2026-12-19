import * as assert from 'remix/assert'
import { describe, it } from 'remix/test'

import { runWebcamJob, webcamJobs } from '../app/server/webcam-schedule.ts'
import { REFRESH_MS } from '../app/ui/public/webcams.tsx'

describe('Production webcam schedule', () => {
  let start = Date.UTC(2026, 11, 19, 23, 40)

  it('targets clock boundaries across midnight and deduplicates overlapping batches', () => {
    let first = webcamJobs(start + 123456)
    let next = webcamJobs(start + 35 * 60000)
    assert.deepEqual(first.map(job => job.delaySeconds), [0, 477, 1077, 1677, 2277, 2877, 3477])
    for (let [i, job] of first.entries()) {
      assert.equal(job.payload.due, start + i * REFRESH_MS)
      assert.ok(job.retentionSeconds > job.delaySeconds)
    }
    assert.deepEqual(first.slice(3).map(job => job.idempotencyKey), next.slice(0, 4).map(job => job.idempotencyKey))
  })

  it('posts only in the target interval and ignores expired deliveries', async () => {
    let calls = 0
    let request: typeof fetch = async (url, init) => {
      assert.equal(url, 'https://truflake.com/api/webcams/capture')
      assert.equal(init?.method, 'POST')
      calls++
      return Response.json({ saved: 4 })
    }
    await runWebcamJob(start, start - 1, request)
    await runWebcamJob(start, start + 1234, request)
    await runWebcamJob(start, start + REFRESH_MS, request)
    assert.equal(calls, 1)
  })
})
