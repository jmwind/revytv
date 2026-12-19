const interval = 600_000

// Vercel may start the planner up to 15 minutes late. Overlap the next
// hour of work, using one stable queue key per UTC ten-minute interval.
export function webcamJobs(now: number) {
  let start = now - now % interval
  return Array.from({ length: 7 }, (_, i) => {
    let due = start + i * interval
    return {
      payload: { due },
      idempotencyKey: 'webcam-' + due,
      delaySeconds: Math.max(0, Math.ceil((due - now) / 1000)),
      retentionSeconds: 4200,
    }
  })
}

export async function runWebcamJob(due: number, now: number, request = fetch) {
  // Never fill a missed slot with a later photo or race the next boundary.
  if (now < due || now >= due + interval - 30_000) return
  let response = await request('https://truflake.com/api/webcams/capture', {
    method: 'POST',
    signal: AbortSignal.timeout(25_000),
  })
  if (!response.ok) throw new Error('Webcam capture failed: HTTP ' + response.status)
  let result = await response.json()
  if (!result.skipped && !result.saved) throw new Error('No webcam snapshots saved')
  console.log('Webcam capture', new Date(due).toISOString(), result)
}
