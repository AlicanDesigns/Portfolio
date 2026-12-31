// All sounds are made by the computer. There are no sound files.
// Here are five small ones for the interface, and the guitar strings of Apollo that a button turns on. The hero (waveSound.ts) and the case studies (caseSound.ts) have their own.

let context: AudioContext | null = null
let muted = false
try {
  muted = localStorage.getItem('sound') === 'off'
} catch {
  // Storage can be blocked. Then the choice only lasts for this visit.
}

export const isMuted = () => muted
/** Whether anything can be heard: the switch is on, and the browser allows it. */
export const isHeard = () => !muted && context?.state === 'running'
const listeners = new Set<() => void>()
/** Tells the switch at the top when something else turns the sound on. */
export function onMuted(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export function setMuted(off: boolean) {
  muted = off
  listeners.forEach((listener) => listener())
  try {
    localStorage.setItem('sound', off ? 'off' : 'on')
  } catch {
    // See above.
  }
}

let touched = false
/**
 * The site asks for sound as soon as it opens. Some browsers allow that at once, for instance when the visitor gave the
 * site permission. Others wait for the first click, tap or key, so those ask again.
 */
export function wakeSound(event?: Event) {
  if (event) touched = true
  context ??= new AudioContext()
  context.onstatechange = () => listeners.forEach((listener) => listener())
  if (context.state === 'suspended') void context.resume()
}

/** The sound system, once the browser allows sound. */
export const awake = () => (context?.state === 'running' ? context : null)

let meter: AnalyserNode | null = null
let heard = new Float32Array(0)

/** Everything passes a meter on its way out, so the switch at the top can move along. */
export function output(audio: AudioContext) {
  if (!meter) {
    meter = audio.createAnalyser()
    meter.fftSize = 512
    heard = new Float32Array(meter.fftSize)
    meter.connect(audio.destination)
  }
  return meter
}

/** How loud the site is right now, from 0 to 1. */
export function loudness() {
  if (!meter || muted) return 0
  meter.getFloatTimeDomainData(heard as Float32Array<ArrayBuffer>)
  let top = 0
  for (const n of heard) top = Math.max(top, Math.abs(n))
  return Math.min(top * 6, 1)
}

// The pitches this site plays in are between 80 and 2500 Hz.
const EDGES = [1, 5, 11, 28]
const levels = new Float32Array(3)
let spectrum = new Uint8Array(0)

/** How loud each part of the sound is, from low to high, from 0 to 1. */
export function bands() {
  if (!meter || muted) return levels.fill(0)
  if (!spectrum.length) spectrum = new Uint8Array(meter.frequencyBinCount)
  meter.getByteFrequencyData(spectrum)
  levels.fill(0)
  for (let i = 0; i < 3; i++) for (let k = EDGES[i]; k < EDGES[i + 1]; k++) levels[i] = Math.max(levels[i], (spectrum[k] / 255 - 0.3) / 0.5)
  return levels.map((n, i) => (levels[i] = Math.min(Math.max(n, 0), 1)))
}

type Note = { from: number; to?: number; at?: number; length: number; volume: number; type?: OscillatorType }

/** One soft note that can slide from one pitch to another. */
function note(audio: AudioContext, { from, to = from, at = 0, length, volume, type = 'sine' }: Note) {
  const start = audio.currentTime + at
  const voice = audio.createOscillator()
  const gain = audio.createGain()
  voice.type = type
  voice.frequency.setValueAtTime(from, start)
  voice.frequency.exponentialRampToValueAtTime(to, start + length * 0.6)
  gain.gain.setValueAtTime(0.0001, start)
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.008)
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length)
  voice.connect(gain).connect(output(audio))
  voice.start(start)
  voice.stop(start + length + 0.02)
}

// Each quote in the carousel has its own pitch, so going through them plays a little tune.
const TUNE = [523.25, 587.33, 659.25, 783.99, 880, 1046.5]

const SOUNDS = {
  /** The mouse reaches something clickable. */
  tick: (audio: AudioContext) => note(audio, { from: 1500, to: 1850, length: 0.045, volume: 0.022 }),
  /** A click: a little bubble. */
  pop: (audio: AudioContext) => note(audio, { from: 330, to: 820, length: 0.12, volume: 0.13 }),
  /** A case study opens: three notes up. */
  open: (audio: AudioContext) => [523.25, 659.25, 1046.5].forEach((from, i) => note(audio, { from, at: i * 0.07, length: 0.32, volume: 0.075, type: 'triangle' })),
  /** It closes: two notes down. */
  close: (audio: AudioContext) => [783.99, 523.25].forEach((from, i) => note(audio, { from, at: i * 0.07, length: 0.24, volume: 0.07, type: 'triangle' })),
  /** The next person in the carousel. */
  step: (audio: AudioContext, index: number) => {
    note(audio, { from: TUNE[index], length: 0.4, volume: 0.07, type: 'triangle' })
    note(audio, { from: TUNE[index] * 2, at: 0.02, length: 0.2, volume: 0.025 })
  },
}

export function play(name: keyof typeof SOUNDS, index = 0) {
  if (!muted && context?.state === 'running') SOUNDS[name](context, index)
  // Right after the first click the browser may still be waking up.
  else if (!muted && context && touched && name !== 'tick') {
    const audio = context
    void audio.resume().then(() => SOUNDS[name](audio, index))
  }
}

// --- The guitar strings of Apollo. They ring under the mouse once the visitor presses "Play the strings" ---

const NOTES = [82.41, 110, 146.83, 196, 246.94, 329.63]
const samples = new Map<number, AudioBuffer>()
const strings = { on: false }

export function setStrings(on: boolean) {
  strings.on = on
  if (on) wakeSound()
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
  if (!strings.on || muted || context?.state !== 'running') return
  const source = context.createBufferSource()
  const volume = context.createGain()
  volume.gain.value = 0.22
  source.buffer = sample(context, index)
  source.connect(volume).connect(output(context))
  source.start()
}
