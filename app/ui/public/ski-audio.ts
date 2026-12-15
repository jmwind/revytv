import type { Controls, Rider } from './ski-course.ts'

// Synthesized wind and edge chatter. No audio files or audio context until
// the player explicitly enables sound.
export function snowAudio() {
  let context = new AudioContext()
  let buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate)
  let samples = buffer.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  let noise = context.createBufferSource()
  noise.buffer = buffer
  noise.loop = true
  function band(frequency: number) {
    let filter = context.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = frequency
    let gain = context.createGain()
    gain.gain.value = 0
    noise.connect(filter).connect(gain).connect(context.destination)
    return gain.gain
  }
  let wind = band(230),
    edges = band(1700)
  noise.start()
  function update(p: Rider, input: Controls, hit: boolean) {
    let t = context.currentTime
    wind.setTargetAtTime(p.speed * 0.008, t, 0.12)
    let force = Math.abs(p.edge) * 0.18 + (input.brake ? 0.19 : 0) + p.impact * 0.33
    edges.setTargetAtTime(p.air ? 0 : 0.024 + force, t, 0.04)
    if (hit) {
      let bell = context.createOscillator(),
        envelope = context.createGain()
      bell.frequency.value = 740
      envelope.gain.setValueAtTime(0.047, t)
      envelope.gain.exponentialRampToValueAtTime(0.0001, t + 0.28)
      bell.connect(envelope).connect(context.destination)
      bell.start(t)
      bell.stop(t + 0.3)
    }
  }
  return { update, pause: () => context.suspend(), resume: () => context.resume(), dispose: () => context.close() }
}
