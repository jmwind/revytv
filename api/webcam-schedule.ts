import { handleCallback, sendBatch } from '@vercel/queue'
import { runWebcamJob, webcamJobs } from '../app/server/webcam-schedule.ts'

type Job = { name: string } | { due: number }

export const POST = handleCallback<Job>(async (message, metadata) => {
  if (process.env.VERCEL_ENV !== 'production') return
  if ('due' in message) return runWebcamJob(message.due, Date.now())
  if (message.name !== 'webcam-snapshots') throw new Error('Unknown webcam schedule')

  let results = await sendBatch(metadata.topicName, webcamJobs(Date.now()))
  for (let result of results) {
    if (result.status === 'failed') throw new Error(result.error)
  }
})
