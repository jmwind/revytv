const archive = '/api/webcams?camera=gnorm'
const hour = 3_600_000

export function replayTimes(frames: { time: number }[], now: number) {
  return frames.map(f => f.time).filter(time => Number.isSafeInteger(time) && time >= now - 12 * hour && time < now)
    .sort((a, b) => a - b)
}

export function frameAge(time: number, now: number) {
  let minutes = Math.floor((now - time) / 60_000)
  if (!minutes) return 'Just now'
  let h = Math.floor(minutes / 60)
  let m = minutes % 60
  return [h && h + 'h', m && m + 'm', 'ago'].filter(Boolean).join(' ')
}

// The live camera stays underneath the replay, including during archive outages.
// Reuse immutable frame URLs across loops and only decode one photo ahead.
export async function playGnorm(canvas: HTMLCanvasElement, caption: HTMLElement, signal: AbortSignal) {
  let context = canvas.getContext('2d')
  if (!context) return
  let times: number[]
  try {
    let response = await fetch(archive, { signal })
    if (!response.ok) return
    times = replayTimes(await response.json(), Date.now())
    if (signal.aborted || times.length < 2) return
  } catch {
    return
  }
  let timer: ReturnType<typeof setTimeout>
  let image = new Image()
  signal.addEventListener('abort', () => {
    clearTimeout(timer)
    image.removeAttribute('src')
    canvas.hidden = true
    caption.textContent = 'Now'
  }, { once: true })

  async function next(index: number, due = 0) {
    if (signal.aborted) return
    let time = times[index]
    if (time === undefined) {
      timer = setTimeout(() => {
        canvas.hidden = true
        caption.textContent = 'Now'
        if (times.length > 1) timer = setTimeout(() => next(0), 8000)
      }, due - performance.now())
      return
    }
    if (time < Date.now() - 12 * hour) {
      times.splice(index, 1)
      return void next(index, due)
    }
    image.src = archive + '&time=' + time
    try {
      await image.decode()
    } catch {
      if (signal.aborted) return
      times.splice(index, 1)
      return void next(index, due)
    }
    if (signal.aborted) return
    // Decode the following photo while this one is on screen. A slow download
    // holds the previous frame instead of skipping captures to catch up.
    timer = setTimeout(() => {
      context!.drawImage(image, 0, 0, canvas.width, canvas.height)
      caption.textContent = frameAge(time, Date.now())
      canvas.hidden = false
      next(index + 1, performance.now() + 200)
    }, due - performance.now())
  }
  next(0)
}
