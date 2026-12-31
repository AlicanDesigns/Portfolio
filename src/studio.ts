// What all larger sounds of this site are made with: one dark room, a few kinds of noise, and a plucked thread.
// The hero (waveSound.ts) and the case studies (caseSound.ts) play in it.

export const smooth = (x: number, a: number, b: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1)
  return t * t * (3 - 2 * t)
}

/** The threads as a harp, from low to high: a scale in which nothing sounds wrong. */
export const HARP = [130.81, 146.83, 164.81, 196, 220, 246.94, 293.66, 329.63, 392, 440, 493.88, 587.33, 659.25, 783.99, 880, 987.77, 1174.66, 1318.51]
const HARP_BASE = 261.63

/** Noise that is softer the higher it gets, like water. It joins up with itself, so it can go round and round. */
function water(audio: BaseAudioContext, seconds: number) {
  const length = Math.round(audio.sampleRate * seconds), extra = Math.round(audio.sampleRate * 0.5)
  const buffer = audio.createBuffer(2, length, audio.sampleRate)
  for (let side = 0; side < 2; side++) {
    const long = new Float32Array(length + extra), data = buffer.getChannelData(side)
    let slow = 0
    for (let i = 0; i < long.length; i++) {
      const white = Math.random() * 2 - 1
      slow = slow * 0.97 + white * 0.03
      long[i] = slow * 3 + white * 0.12
    }
    for (let i = 0; i < length; i++) {
      const k = Math.min(i / extra, 1)
      data[i] = long[i] * Math.sqrt(k) + (k < 1 ? long[length + i] * Math.sqrt(1 - k) : 0)
    }
  }
  return buffer
}
/** A very large, dark room. */
function room(audio: BaseAudioContext) {
  const length = Math.round(audio.sampleRate * 3.6)
  const buffer = audio.createBuffer(2, length, audio.sampleRate)
  for (let side = 0; side < 2; side++) {
    const data = buffer.getChannelData(side)
    let slow = 0
    for (let i = 0; i < length; i++) {
      const t = i / length
      // The high part dies away first.
      const dull = 0.35 + 0.6 * t
      slow = slow * dull + (Math.random() * 2 - 1) * (1 - dull)
      data[i] = slow * (1 - t) ** 3.2 * Math.min(i / 400, 1)
    }
  }
  return buffer
}
/** One plucked thread: a short burst that goes round and gets softer. */
function thread(audio: BaseAudioContext) {
  const rate = audio.sampleRate, period = Math.round(rate / HARP_BASE)
  const buffer = audio.createBuffer(1, Math.round(rate * 3), rate)
  const data = buffer.getChannelData(0)
  let soft = 0, middle = 0
  for (let i = 0; i < period; i++) middle += data[i] = soft = soft * 0.55 + (Math.random() * 2 - 1) * 0.45
  for (let i = 0; i < period; i++) data[i] -= middle / period
  for (let i = period; i < data.length; i++) data[i] = (data[i - period] + data[Math.max(i - period - 1, 0)]) * 0.4985
  for (let i = 0; i < data.length; i++) data[i] *= Math.min(i / 60, 1) * Math.min((data.length - i) / 4000, 1)
  return buffer
}

/** Made once, for whoever needs them. */
const kits = new WeakMap<BaseAudioContext, { noise: AudioBuffer; harp: AudioBuffer; room: AudioBuffer }>()
function kit(audio: BaseAudioContext) {
  let all = kits.get(audio)
  if (!all) kits.set(audio, (all = { noise: water(audio, 7), harp: thread(audio), room: room(audio) }))
  return all
}

export class Studio {
  protected readonly audio: BaseAudioContext
  protected readonly all: GainNode
  protected readonly dry: DynamicsCompressorNode
  protected readonly far: GainNode
  protected running: AudioScheduledSourceNode[] = []
  private readonly noise: AudioBuffer
  private readonly harp: AudioBuffer

  constructor(audio: BaseAudioContext, target: AudioNode) {
    const { noise, harp, room } = kit(audio)
    this.audio = audio
    this.noise = noise
    this.harp = harp
    this.all = this.gain(0, target)
    this.dry = audio.createDynamicsCompressor()
    this.dry.threshold.value = -20
    this.dry.ratio.value = 4
    this.dry.connect(this.all)
    const hall = audio.createConvolver()
    hall.buffer = room
    hall.connect(this.dry)
    this.far = this.gain(0.9, hall)
  }

  protected gain(value: number, target: AudioNode) {
    const gain = this.audio.createGain()
    gain.gain.value = value
    gain.connect(target)
    return gain
  }
  protected side(pan: number, target: AudioNode) {
    const side = this.audio.createStereoPanner()
    side.pan.value = pan
    side.connect(target)
    return side
  }
  protected start<T extends AudioScheduledSourceNode>(source: T) {
    source.start()
    this.running.push(source)
    return source
  }
  protected wobble(speed: number, amount: number, target: AudioParam) {
    const slow = this.audio.createOscillator()
    slow.frequency.value = speed
    const share = this.audio.createGain()
    share.gain.value = amount
    this.start(slow).connect(share).connect(target)
  }
  protected air(type: BiquadFilterType, pitch: number, sharp: number, target: AudioNode = this.dry) {
    const source = this.audio.createBufferSource()
    source.buffer = this.noise
    source.loop = true
    const filter = this.audio.createBiquadFilter()
    filter.type = type
    filter.frequency.value = pitch
    filter.Q.value = sharp
    const gain = this.gain(0, target)
    this.start(source).connect(filter).connect(gain)
    return { gain, filter }
  }

  protected ring(pitch: number, side: number, loud: number, at: number) {
    const source = this.audio.createBufferSource()
    source.buffer = this.harp
    source.playbackRate.value = pitch / HARP_BASE
    const soft = this.audio.createBiquadFilter()
    soft.type = 'lowpass'
    soft.frequency.value = Math.min(900 + pitch * 2.2, 4200)
    const pan = this.side(side, this.dry)
    const near = this.gain(loud, pan)
    near.connect(this.gain(1.5, this.far))
    source.connect(soft).connect(near)
    source.start(at)
    source.onended = () => {
      near.disconnect()
      pan.disconnect()
    }
  }

  /** One deep hit: how loud, from which pitch down to which, and how long. */
  protected hit(loud: number, from: number, to: number, long: number, at: number) {
    const drum = this.audio.createOscillator()
    drum.frequency.setValueAtTime(from, at)
    drum.frequency.exponentialRampToValueAtTime(to, at + long * 0.45)
    const gain = this.gain(0.0001, this.dry)
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(loud, at + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + long)
    drum.connect(gain)
    drum.start(at)
    drum.stop(at + long + 0.05)
  }
  protected burst(type: BiquadFilterType, from: number, to: number, loud: number, long: number, at: number, side = 0) {
    const source = this.audio.createBufferSource()
    source.buffer = this.noise
    const filter = this.audio.createBiquadFilter()
    filter.type = type
    filter.frequency.setValueAtTime(from, at)
    filter.frequency.exponentialRampToValueAtTime(to, at + long)
    const gain = this.gain(0.0001, this.side(side, this.dry))
    gain.connect(this.gain(0.8, this.far))
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(loud, at + Math.min(0.03, long * 0.2))
    gain.gain.exponentialRampToValueAtTime(0.0001, at + long)
    source.connect(filter).connect(gain)
    source.start(at, Math.random() * 4, long + 0.1)
  }

  stop() {
    for (const source of this.running) source.stop()
    this.all.disconnect()
  }
}
