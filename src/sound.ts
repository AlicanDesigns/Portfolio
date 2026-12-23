// Guitar notes, made by the computer. There are no sound files, and nothing
// plays until the visitor presses "Play the strings".

const NOTES = [82.41, 110, 146.83, 196, 246.94, 329.63]
let context: AudioContext | null = null
const samples = new Map<number, AudioBuffer>()

export const sound = { on: false }

export function setSound(on: boolean) {
  sound.on = on
  if (on) {
    context ??= new AudioContext()
    void context.resume()
  }
}

/** A plucked string: a burst of noise that keeps circling and softening. */
function sample(audio: AudioContext, index: number) {
  let buffer = samples.get(index)
  if (buffer) return buffer
  const rate = audio.sampleRate
  const period = Math.round(rate / NOTES[index])
  buffer = audio.createBuffer(1, rate * 2.6, rate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < period; i++) data[i] = (Math.random() * 2 - 1) * 0.5
  for (let i = period; i < data.length; i++) data[i] = (data[i - period] + data[Math.max(i - period - 1, 0)]) * 0.498
  samples.set(index, buffer)
  return buffer
}

export function pluckSound(index: number) {
  if (!sound.on || !context) return
  const source = context.createBufferSource()
  const volume = context.createGain()
  volume.gain.value = 0.28
  source.buffer = sample(context, index)
  source.connect(volume).connect(context.destination)
  source.start()
}
