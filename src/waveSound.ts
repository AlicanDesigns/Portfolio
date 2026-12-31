// The sound of the hero. Like everything here it is made by the computer, from the same idea as the picture:
// - every group of threads hums one note of a wide, quiet chord, and under it the wave rolls like a slow sea
// - the mouse plays the threads like a harp: higher up they are higher
// - a click is a deep shock that sets a whole run of them ringing
// - in the tunnel it all opens up and rushes past. The notes go out one by one with their threads, until only
//   the note of the line is left. What it does to the tower is in caseSound.ts.

import { HARP, smooth, Studio } from './studio'

/** The chord: pitch, loudness, place from left to right, and when it goes out (0 to 1). The lowest is the ground. */
const CHORD = [
  [65.41, 0.5, 0, 0.92], [98, 0.3, -0.25, 0.8], [130.81, 0.24, 0.3, 0.7], [196, 0.19, -0.5, 0.6],
  [293.66, 0.13, 0.55, 0.48], [329.63, 0.11, -0.7, 0.36], [493.88, 0.065, 0.75, 0.24], [587.33, 0.045, -0.35, 0.12],
]
/** The note of the line. */
const LINE = 392
/** From here on the first project has the stage. */
export const LEAVE = 1.75

export class WaveSound extends Studio {
  private readonly tone: BiquadFilterNode
  private readonly voices: GainNode[] = []
  private readonly line: GainNode
  private readonly sea: { gain: GainNode; filter: BiquadFilterNode }
  private readonly rush: { gain: GainNode; filter: BiquadFilterNode }
  private last = -1
  private lastNote = -1

  constructor(audio: BaseAudioContext, target: AudioNode) {
    super(audio, target)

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
  /** A click: a shock runs through all threads. */
  shock(x: number, at = this.audio.currentTime) {
    this.hit(0.32, 105, 41, 1.7, at)
    this.burst('lowpass', 2600, 180, 0.3, 1.5, at, x * 0.4)
    const run = [2, 5, 7, 8, 10, 11, 13, 16]
    run.forEach((note, i) => this.ring(HARP[note], Math.max(Math.min(x + (i % 2 ? 0.12 : -0.12) * i, 1), -1) * 0.8, 0.11 - i * 0.006, at + 0.03 + i * 0.055))
  }
}
