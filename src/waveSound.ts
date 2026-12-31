// The sound of the hero. Like everything here it is made by the computer, from the same idea as the picture:
// - every group of threads hums one note of a wide, quiet chord, and under it the wave rolls like a slow sea
// - the mouse plays the threads like a harp: higher up they are higher
// - a click is a deep shock that sets a whole run of them ringing
// - in the tunnel it all opens up and rushes past. The notes go out one by one with their threads, until only
//   the note of the line is left. That one strikes the tower.

const smooth = (x: number, a: number, b: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1)
  return t * t * (3 - 2 * t)
}

/** The chord: pitch, loudness, place from left to right, and when it goes out (0 to 1). The lowest is the ground. */
const CHORD = [
  [65.41, 0.5, 0, 0.92], [98, 0.3, -0.25, 0.8], [130.81, 0.24, 0.3, 0.7], [196, 0.19, -0.5, 0.6],
  [293.66, 0.13, 0.55, 0.48], [329.63, 0.11, -0.7, 0.36], [493.88, 0.065, 0.75, 0.24], [587.33, 0.045, -0.35, 0.12],
]
/** The note of the line. */
const LINE = 392
/** The threads as a harp, from low to high: a scale in which nothing sounds wrong. */
const HARP = [130.81, 146.83, 164.81, 196, 220, 246.94, 293.66, 329.63, 392, 440, 493.88, 587.33, 659.25, 783.99, 880, 987.77, 1174.66, 1318.51]
const HARP_BASE = 261.63
/** From here on the first project has the stage. */
export const LEAVE = 1.75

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

export class WaveSound {
  private readonly audio: BaseAudioContext
  private readonly all: GainNode
  private readonly dry: DynamicsCompressorNode
  private readonly far: GainNode
  private readonly tone: BiquadFilterNode
  private readonly voices: GainNode[] = []
  private readonly line: GainNode
  private readonly sea: { gain: GainNode; filter: BiquadFilterNode }
  private readonly rush: { gain: GainNode; filter: BiquadFilterNode }
  private readonly running: AudioScheduledSourceNode[] = []
  private readonly noise: AudioBuffer
  private readonly harp: AudioBuffer
  private last = -1
  private lastNote = -1

  constructor(audio: BaseAudioContext, target: AudioNode) {
    this.audio = audio
    this.noise = water(audio, 7)
    this.harp = thread(audio)
    this.all = this.gain(0, target)
    this.dry = audio.createDynamicsCompressor()
    this.dry.threshold.value = -20
    this.dry.ratio.value = 4
    this.dry.connect(this.all)
    const hall = audio.createConvolver()
    hall.buffer = room(audio)
    hall.connect(this.dry)
    this.far = this.gain(0.9, hall)

    // The hum of the threads.
    this.tone = audio.createBiquadFilter()
    this.tone.type = 'lowpass'
    this.tone.frequency.value = 420
    this.tone.Q.value = 0.4
    const hum = this.gain(0.075, this.dry)
    this.tone.connect(hum)
    this.tone.connect(this.gain(0.11, this.far))
    CHORD.forEach(([pitch, loud, side], i) => {
      const voice = this.gain(1, this.side(side, this.tone))
      // Each one swells and fades at its own pace, so the chord never stands still.
      const swell = this.gain(loud * 0.62, voice)
      this.wobble(0.045 + i * 0.017, loud * 0.36, swell.gain)
      for (const off of [-4, 3.5]) {
        const string = audio.createOscillator()
        string.type = i < 2 ? 'triangle' : 'sawtooth'
        string.frequency.value = pitch
        string.detune.value = off
        this.start(string).connect(swell)
      }
      this.voices.push(voice)
    })

    // The line: one pure note, with a hint of the one above it.
    this.line = this.gain(0, this.dry)
    this.line.connect(this.gain(1.4, this.far))
    for (const [pitch, loud] of [[LINE, 1], [LINE * 2, 0.22], [LINE * 1.004, 0.4]]) {
      const pure = audio.createOscillator()
      pure.frequency.value = pitch
      this.start(pure).connect(this.gain(loud, this.line))
    }

    // The sea, and the air that rushes past.
    this.sea = this.air('lowpass', 260, 0.5)
    this.wobble(0.085, 0.045, this.sea.gain.gain)
    this.wobble(0.061, 110, this.sea.filter.frequency)
    this.rush = this.air('bandpass', 500, 0.8)
  }

  private gain(value: number, target: AudioNode) {
    const gain = this.audio.createGain()
    gain.gain.value = value
    gain.connect(target)
    return gain
  }
  private side(pan: number, target: AudioNode) {
    const side = this.audio.createStereoPanner()
    side.pan.value = pan
    side.connect(target)
    return side
  }
  private start<T extends AudioScheduledSourceNode>(source: T) {
    source.start()
    this.running.push(source)
    return source
  }
  private wobble(speed: number, amount: number, target: AudioParam) {
    const slow = this.audio.createOscillator()
    slow.frequency.value = speed
    const share = this.audio.createGain()
    share.gain.value = amount
    this.start(slow).connect(share).connect(target)
  }
  private air(type: BiquadFilterType, pitch: number, sharp: number) {
    const source = this.audio.createBufferSource()
    source.buffer = this.noise
    source.loop = true
    const filter = this.audio.createBiquadFilter()
    filter.type = type
    filter.frequency.value = pitch
    filter.Q.value = sharp
    const gain = this.gain(0, this.dry)
    this.start(source).connect(filter).connect(gain)
    return { gain, filter }
  }

  /** Called while the hero is on screen. After a while without a visitor's hand it steps back. If the calls stop, for instance in a hidden tab, it goes quiet by itself. */
  follow(u: number, speed: number, hand: number, on: boolean, idle = 0, now = this.audio.currentTime) {
    if (now - this.last < 0.05 && this.last >= 0) return
    this.last = now
    const to = (param: AudioParam, value: number, slow = 0.12) => {
      param.cancelScheduledValues(now)
      param.setTargetAtTime(value, now, slow)
    }
    const inside = smooth(u, 0.08, 0.5), gone = smooth(u, 0.7, 1.24)
    this.voices.forEach((voice, i) => to(voice.gain, 1 - smooth(gone, CHORD[i][3] - 0.12, CHORD[i][3] + 0.08)))
    to(this.tone.frequency, 420 + inside * 1500 + hand * 260)
    to(this.line.gain, 0.055 * smooth(u, 0.5, 1.05) * (1 - smooth(u, 1.5, 1.62)), 0.2)
    const quick = Math.min(speed, 1)
    to(this.sea.gain.gain, 0.068 * (1 - gone) * (1 - inside * 0.5) + 0.0001)
    to(this.rush.gain.gain, 0.62 * quick * (1 - 0.75 * gone) + 0.02 * hand)
    to(this.rush.filter.frequency, 320 + 1500 * quick * inside + 500 * hand)
    // The strike may ring out behind the first project.
    const level = on && u < LEAVE ? 1 - 0.65 * smooth(idle, 15, 40) * (1 - inside) : 0
    this.all.gain.cancelScheduledValues(now)
    this.all.gain.setTargetAtTime(level, now, !on ? 0.08 : level ? 0.6 : 1)
    if (level) this.all.gain.setTargetAtTime(0, now + 1.2, 0.4)
  }

  /** A thread is touched: where on screen, from -1 to 1, and how hard, from 0 to 1. */
  pluck(x: number, y: number, power: number, at = this.audio.currentTime) {
    let note = Math.round(Math.min(Math.max((y + 1) / 2, 0), 1) * (HARP.length - 1))
    // Never the same one twice in a row.
    if (note === this.lastNote) note += note > 0 && Math.random() < 0.5 ? -1 : note < HARP.length - 1 ? 1 : -1
    this.lastNote = note
    this.ring(HARP[note], x * 0.75, 0.05 + 0.13 * power, at)
  }
  private ring(pitch: number, side: number, loud: number, at: number) {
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
  private hit(loud: number, from: number, to: number, long: number, at: number) {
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
  private burst(type: BiquadFilterType, from: number, to: number, loud: number, long: number, at: number, side = 0) {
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

  /** A click: a shock runs through all threads. */
  shock(x: number, at = this.audio.currentTime) {
    this.hit(0.32, 105, 41, 1.7, at)
    this.burst('lowpass', 2600, 180, 0.3, 1.5, at, x * 0.4)
    const run = [2, 5, 7, 8, 10, 11, 13, 16]
    run.forEach((note, i) => this.ring(HARP[note], Math.max(Math.min(x + (i % 2 ? 0.12 : -0.12) * i, 1), -1) * 0.8, 0.11 - i * 0.006, at + 0.03 + i * 0.055))
  }

  /** The line strikes the tower. */
  strike(at = this.audio.currentTime) {
    this.hit(0.4, 130, 43, 1.9, at)
    // A crackle: a few sparks right after each other, further and further apart.
    for (let i = 0, t = 0; i < 9; i++) {
      this.burst('highpass', 3200, 1500, 0.34 * 0.78 ** i, 0.05 + Math.random() * 0.05, at + t, Math.random() - 0.5)
      t += 0.03 + Math.random() * 0.035 * (i + 1)
    }
    this.ring(LINE, -0.3, 0.16, at)
    this.ring(LINE / 2, 0.3, 0.16, at + 0.02)
    this.ring(LINE * 1.5, 0.1, 0.09, at + 0.09)
  }

  stop() {
    for (const source of this.running) source.stop()
    this.all.disconnect()
  }
}
