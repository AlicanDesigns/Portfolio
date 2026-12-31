import { APOLLO, CHAT, CLIENTS, POLES, SHOP, SPE, VOICES } from './journey'
import { smooth, Studio } from './studio'

// The sound of the case studies, and of the voices and the clients after them. Every sound belongs to something that moves on screen:
// - PGE: lightning at every tower, the hum of the power that comes on, the houses that light up, the phones
// - Shop Map: locomotives that roll in and couple, the tunnel, and wheels on rails all the way to SP&E
// - SP&E: the engine, wheels over the joints of the rails, the door that opens, a horn as it leaves
// - AI booking: the headlight that becomes the moon, the sea, the messages of the conversation, the voice that splits into six
// - Apollo: the air along the line that climbs up the neck, the fall into the guitar
// - Voices: a choir that hums a vowel, another one for each person, and the letters that are blown away, gathered and burst
// - Clients: the sea of beads that rises into the sculpture, a chord for each company, the rustle of 6,000 beads
// Nothing here is plucked. Strings only sound on the hero (waveSound.ts), and in Apollo for whoever presses
// "Play the strings" (sound.ts).
// It only listens to the scene (see scene/Soundtrack.tsx) and changes nothing in it.

/** What the scene is doing right now. */
export type Moment = {
  /** The ride, in chapters. */
  u: number
  /** How fast the camera goes. */
  speed: number
  /** The bright end of the line: across, and into the distance. */
  tipX: number
  tipZ: number
  /** How long the line is by now. */
  drawn: number
  /** Where the camera is, into the distance. */
  eyeZ: number
  /** Where the locomotive of SP&E is. */
  train: number
  /** The three PGE phones: dark mode is 1. And the one in the hand, or -1. */
  night: number[]
  held: number
  /** Seconds without a visitor's hand. */
  idle: number
  /** How fast the mouse goes, and where it is from left to right and from low to high. */
  hand: number
  handX: number
  handY: number
  /** Which quote, and what happens to its letters. */
  quote: number
  letters: { gust: number; hold: number; lens: number; bursts: number; power: number; changes: number }
  /** Which company, and what happens to the beads of the sculpture. */
  form: number
  beads: { pushed: number; changes: number }
  on: boolean
}

/** When things on screen begin, in chapters. */
export type Cues = { yard: number[]; talk: { when: number; mine: boolean }[] }

/** Screens and phones that switch on: when, and how far to the right. */
const SCREENS: [number, number][] = [
  [1.78, -0.2], [1.86, 0.2], [1.94, 0.6], [3.26, -0.2], [3.32, 0.6], [4.13, -0.4], [4.4, 0.3], [5.14, 0.5], [6.18, 0], [6.21, 0.3], [6.24, 0.6],
]
/** Between these two the visitor rides on rails, from the yard to the locomotive of SP&E. */
const RAILS = [3.46, 4.27]
const LAST = CLIENTS + 1
/** What the letters answer with when the mouse goes over them, from low to high. All of it fits the choir. */
const SONG = [196, 220, 261.63, 293.66, 329.63, 392, 440, 523.25, 587.33]
/** What each person hums: the three pitches that make a vowel. */
const VOWELS = [[730, 1090, 2440], [530, 1500, 2480], [570, 840, 2410], [400, 1750, 2500], [660, 1250, 2410], [440, 1020, 2240]]
/** The same deep ground as the hero, and three notes over it for each company. */
const CHORDS = [[196, 293.66, 440], [196, 246.94, 392], [220, 261.63, 392], [174.61, 261.63, 440], [164.81, 246.94, 392], [196, 329.63, 493.88]]

type Bed = { from: number; to: number; make: () => (m: Moment, d: Moving, inside: number) => void }
type Moving = { ride: number; tip: number; train: number }
type Playing = { gain: GainNode; sources: AudioScheduledSourceNode[]; move: (m: Moment, d: Moving, inside: number) => void; gone: number }

export class CaseSound extends Studio {
  private readonly cues: Cues
  private before: Moment | null = null
  private last = -1
  private now = 0
  private readonly beds: Bed[]
  private readonly playing = new Map<Bed, Playing>()
  private bus: AudioNode
  private knocked = 0

  constructor(audio: BaseAudioContext, target: AudioNode, cues: Cues) {
    super(audio, target)
    this.cues = cues
    this.bus = this.dry
    this.beds = [
      { from: 1.36, to: SHOP, make: () => this.power() },
      { from: SHOP - 0.02, to: SHOP + 0.95, make: () => this.yard() },
      { from: SHOP + 0.8, to: SPE + 0.14, make: () => this.tunnel() },
      { from: RAILS[0], to: RAILS[1] + 0.06, make: () => this.rails() },
      { from: SPE + 0.04, to: CHAT - 0.02, make: () => this.engine() },
      { from: CHAT - 0.03, to: APOLLO - 0.02, make: () => this.sea() },
      { from: APOLLO - 0.03, to: VOICES + 0.02, make: () => this.guitar() },
      { from: VOICES, to: VOICES + 0.95, make: () => this.choir() },
      { from: CLIENTS - 0.2, to: LAST, make: () => this.sculpture() },
    ]
  }

  private set(param: AudioParam, value: number, slow = 0.1) {
    param.cancelScheduledValues(this.now)
    param.setTargetAtTime(value, this.now, slow)
  }
  /** A steady tone that belongs to a bed. */
  private tone(type: OscillatorType, pitch: number, loud: number, target: AudioNode) {
    const voice = this.audio.createOscillator()
    voice.type = type
    voice.frequency.value = pitch
    const gain = this.gain(loud, target)
    this.start(voice).connect(gain)
    return gain.gain
  }
  private filter(type: BiquadFilterType, pitch: number, target: AudioNode, sharp = 0.5) {
    const filter = this.audio.createBiquadFilter()
    filter.type = type
    filter.frequency.value = pitch
    filter.Q.value = sharp
    filter.connect(target)
    return filter
  }

  // --- What goes on underneath, chapter by chapter ---

  /** Night wind, and the hum of the power line, which grows as the power comes on. */
  private power() {
    const low = this.filter('lowpass', 420, this.bus)
    const hum = [this.tone('sawtooth', 120, 0, low), this.tone('sine', 60, 0, this.bus), this.tone('sawtooth', 240.6, 0, low)]
    const wind = this.air('bandpass', 420, 0.6, this.bus)
    this.wobble(0.09, 160, wind.filter.frequency)
    const spark = this.air('highpass', 3400, 0.7, this.bus)
    return (m: Moment, d: Moving) => {
      const power = 0.25 * smooth(m.u, 1.44, 1.52) + 0.75 * smooth(m.u, 2.34, 2.76)
      ;[0.016, 0.022, 0.006].forEach((loud, i) => this.set(hum[i], loud * power))
      this.set(wind.gain.gain, 0.04)
      // The current itself can be heard while it runs.
      this.set(spark.gain.gain, m.u > 1.4 && m.u < 2.96 ? 0.07 * Math.min(d.tip / 14, 1) : 0, 0.05)
    }
  }
  /** Engines in the distance, and many wheels rolling in. */
  private yard() {
    const low = this.filter('lowpass', 150, this.bus)
    this.tone('sawtooth', 43, 0.03, low)
    this.tone('sawtooth', 57.6, 0.022, low)
    const roll = this.air('bandpass', 230, 0.7, this.bus)
    const steel = this.air('bandpass', 2100, 3, this.bus)
    return (m: Moment, d: Moving) => {
      const rolling = Math.min(d.ride * 4, 1) * smooth(m.u, 3.03, 3.1) * (1 - smooth(m.u, 3.36, 3.44))
      this.set(roll.gain.gain, 0.02 + 0.42 * rolling)
      this.set(steel.gain.gain, 0.06 * rolling)
    }
  }
  private tunnel() {
    const boom = this.air('lowpass', 190, 2.4, this.bus)
    const walls = this.air('bandpass', 620, 1.2, this.bus)
    return (m: Moment, _: Moving) => {
      const inside = smooth(-m.eyeZ, 288, 304) * (1 - smooth(-m.eyeZ, 330, 341))
      this.set(boom.gain.gain, inside * (0.16 + 0.5 * Math.min(m.speed * 1.5, 1)))
      this.set(walls.gain.gain, inside * 0.22 * Math.min(m.speed * 1.5, 1))
    }
  }
  /**
   * A locomotive on rails, heard from inside: two axles, a breath, two axles. It stays under the tunnel and the engine.
   * The beat is steady, picks up with the ride, and rolls out after it.
   */
  private rails() {
    const rumble = this.air('lowpass', 150, 0.9, this.bus)
    const steel = this.air('bandpass', 1500, 5, this.bus)
    this.wobble(3.1, 40, rumble.filter.frequency)
    let pace = 0, next = 0, before = this.now
    return (_: Moment, d: Moving, inside: number) => {
      const dt = Math.min(this.now - before, 0.2)
      before = this.now
      const goal = Math.min(d.ride * 6, 1)
      pace += (goal - pace) * (1 - Math.exp(-dt / (goal > pace ? 0.25 : 0.45)))
      const loud = pace * inside
      this.set(rumble.gain.gain, 0.3 * pace)
      this.set(steel.gain.gain, 0.045 * pace)
      if (loud < 0.1) return void (next = 0)
      if (this.now < next - 0.05) return
      const beat = Math.max(next, this.now), long = 0.86 - 0.26 * pace
      ;[0, 0.15, 0.45, 0.6].forEach((share, i) => this.axle((i % 2 ? 0.14 : -0.14), loud * (i % 2 ? 0.75 : 1), beat + share * long))
      next = beat + long
    }
  }
  /** A diesel engine: a low note that beats. It is louder and brighter with the door open. */
  private engine() {
    const low = this.filter('lowpass', 150, this.bus, 1)
    const beat = this.gain(0.7, low)
    this.wobble(9.2, 0.06, beat.gain)
    for (const [pitch, loud] of [[41.2, 0.16], [61.9, 0.1], [82.9, 0.05]]) this.tone('sawtooth', pitch, loud, beat)
    const roll = this.air('bandpass', 260, 0.7, this.bus)
    const scan = this.air('bandpass', 2600, 5, this.bus)
    return (m: Moment, d: Moving, inside: number) => {
      const door = smooth(m.u, 4.33, 4.46), leaves = smooth(m.u, 4.58, 4.7)
      this.set(low.frequency, 130 + 260 * door + 120 * leaves)
      this.set(beat.gain, inside * (0.17 + 0.09 * door + 0.22 * leaves))
      this.set(roll.gain.gain, 0.3 * Math.min(d.train / 9, 1))
      // The light that the line sweeps over the metal.
      this.set(scan.gain.gain, m.u > 4.12 && m.u < 4.84 ? 0.16 * Math.min(d.tip / 12, 1) : 0, 0.06)
      this.set(scan.filter.frequency, 2000 + 90 * (m.tipX + 20), 0.06)
    }
  }
  /** Waves, and northern lights: high, far notes that come and go. */
  private sea() {
    const waves = this.air('lowpass', 420, 0.4, this.bus)
    this.wobble(0.1, 0.028, waves.gain.gain)
    this.wobble(0.07, 170, waves.filter.frequency)
    const lights = this.gain(1, this.bus)
    ;[220, 329.63, 493.88, 659.25, 987.77].forEach((pitch, i) => this.wobble(0.05 + i * 0.023, 0.005, this.tone('sine', pitch, 0.006, this.side((i % 2 ? 1 : -1) * 0.2 * i, lights))))
    return (m: Moment, _: Moving) => {
      this.set(waves.gain.gain, 0.06 * (1 - smooth(m.u, 5.72, 5.88)))
    }
  }
  /** The body of the guitar: it sounds along very softly. */
  private guitar() {
    for (const [i, pitch] of [73.42, 110, 146.83, 220].entries()) this.wobble(0.06 + i * 0.021, 0.005, this.tone('triangle', pitch, 0.009 - i * 0.001, this.bus))
    const hole = this.air('bandpass', 190, 2.5, this.bus)
    const climb = this.air('bandpass', 900, 2, this.bus)
    return (m: Moment, d: Moving) => {
      this.set(hole.gain.gain, 0.8 * smooth(m.u, 6.64, 6.9) * Math.min(m.speed * 1.6, 1))
      this.set(climb.gain.gain, 0.07 * Math.min(d.tip / 14, 1) * (1 - smooth(m.u, 6.64, 6.8)))
    }
  }

  /** The voices: many people humming far away, in the chord of the hero. The next person hums another vowel. */
  private choir() {
    const throat = VOWELS[0].map((pitch, i) => this.filter('bandpass', pitch, this.gain([1, 0.55, 0.16][i], this.bus), 6))
    const breath = this.gain(1, throat[0])
    for (const part of throat.slice(1)) breath.connect(part)
    for (const [i, pitch] of [98, 130.81, 196, 293.66].entries())
      for (const off of [-1, 1]) {
        const loud = 0.021 - i * 0.003
        this.wobble(0.07 + i * 0.023 + off * 0.011, loud * 0.4, this.tone('sawtooth', pitch * (1 + off * 0.0021), loud, breath))
      }
    this.tone('sine', 65.41, 0.02, this.bus)
    const room = this.air('lowpass', 300, 0.5, this.bus)
    this.wobble(0.08, 0.014, room.gain.gain)
    // The letters: one voice after another answers the mouse, and all are gathered into a globe that turns.
    let sung = -1, next = 0
    const globe = this.air('bandpass', 420, 3.5, this.bus)
    const pull = this.gain(0, this.bus)
    const rising = [98, 147].map((pitch) => {
      const voice = this.audio.createOscillator()
      voice.type = 'triangle'
      voice.frequency.value = pitch
      this.start(voice).connect(pull)
      return voice
    })
    return (m: Moment, d: Moving) => {
      const { gust: blown, hold, lens } = m.letters
      throat.forEach((part, i) => this.set(part.frequency, VOWELS[m.quote % VOWELS.length][i] * (1 + 0.12 * blown), 0.35))
      // All of them open up while the camera flies, or while the letters are held.
      this.set(breath.gain, 1 + 0.5 * Math.min(d.ride * 3, 1) + 0.5 * hold, 0.3)
      this.set(room.gain.gain, 0.035 + 0.2 * Math.min(d.ride * 3, 1))
      // Further right and higher up it is higher. Only letters answer, not the empty space around them.
      const note = Math.round((m.handX + 1) * 3 + (m.handY + 1) * 1.2)
      if (lens < 0.25 || hold > 0.1) sung = -1
      else if (note !== sung && this.now > next && m.hand > 0.02) {
        this.sing(SONG[Math.min(Math.max(note, 0), SONG.length - 1)], this.pan(m.handX * 0.8), 0.6 + 0.4 * blown, this.now)
        sung = note
        next = this.now + 0.13
      }
      this.set(globe.gain.gain, 0.5 * hold * (0.75 + 0.25 * Math.sin(this.now * 3)), 0.06)
      this.set(globe.filter.frequency, 300 + 700 * hold, 0.2)
      this.set(pull.gain, 0.03 * hold, 0.1)
      rising.forEach((voice, i) => this.set(voice.frequency, [98, 147][i] * (1 + 0.5 * hold), 0.5))
    }
  }
  /** One soft voice: it comes up slowly, trembles a little and fades into the room. */
  private sing(pitch: number, side: number, loud: number, at: number) {
    const out = this.gain(0, this.side(side, this.dry))
    out.connect(this.gain(1.6, this.far))
    out.gain.setValueAtTime(0, at)
    out.gain.linearRampToValueAtTime(0.036 * loud, at + 0.11)
    out.gain.setTargetAtTime(0, at + 0.2, 0.32)
    const tremble = this.audio.createOscillator()
    tremble.frequency.value = 5.1
    const depth = this.audio.createGain()
    depth.gain.setValueAtTime(0, at)
    depth.gain.linearRampToValueAtTime(9, at + 0.5)
    tremble.connect(depth)
    const pipes = [[1, 1], [2, 0.3], [3, 0.1]].map(([times, share]) => {
      const pipe = this.audio.createOscillator()
      // It slides up to its note, as a voice does.
      pipe.frequency.setValueAtTime(pitch * times * 0.985, at)
      pipe.frequency.linearRampToValueAtTime(pitch * times, at + 0.12)
      depth.connect(pipe.detune)
      pipe.connect(this.gain(share, out))
      return pipe
    })
    for (const source of [tremble, ...pipes]) {
      source.start(at)
      source.stop(at + 2.2)
    }
    pipes[0].onended = () => out.disconnect()
  }
  /** The clients: the beads lie there as a sea, then rise. Each company has its own chord. */
  private sculpture() {
    const low = this.filter('lowpass', 520, this.bus, 0.4)
    this.tone('triangle', 65.41, 0.028, low)
    this.tone('triangle', 98, 0.017, low)
    const voices = CHORDS[0].flatMap((_, i) => [-1, 1].map((off) => {
      const voice = this.audio.createOscillator()
      voice.type = 'sawtooth'
      voice.detune.value = off * 4
      const swell = this.gain(0.013 - i * 0.0026, this.side((i - 1) * 0.5 + off * 0.1, low))
      this.wobble(0.05 + i * 0.019, 0.0046 - i * 0.0008, swell.gain)
      this.start(voice).connect(swell)
      return { voice, i }
    }))
    let form = -1
    const waves = this.air('lowpass', 380, 0.5, this.bus)
    this.wobble(0.11, 0.03, waves.gain.gain)
    const lift = this.air('bandpass', 500, 1.1, this.bus)
    const beads = this.air('bandpass', 4600, 1.4, this.bus)
    let next = 0
    return (m: Moment, d: Moving) => {
      if (m.form !== form) {
        voices.forEach(({ voice, i }) => (form < 0 ? (voice.frequency.value = CHORDS[m.form][i]) : this.set(voice.frequency, CHORDS[m.form][i], 0.22)))
        form = m.form
      }
      const come = smooth(m.u, CLIENTS - 0.02, CLIENTS + 0.42), go = smooth(m.u, CLIENTS + 0.76, CLIENTS + 0.96)
      const riding = Math.min(d.ride * 3, 1)
      this.set(low.frequency, 420 + 700 * come * (1 - go))
      this.set(waves.gain.gain, 0.1 * (1 - come) + 0.12 * go + 0.022)
      // It swells while the beads spiral up, and falls while they sink into the ring.
      this.set(lift.gain.gain, 0.34 * riding * (come * (1 - come) * 4 + go * (1 - go) * 4), 0.08)
      this.set(lift.filter.frequency, 320 + 1500 * come * (1 - go), 0.1)
      const stir = m.beads.pushed * Math.min(m.hand / 1.2, 1)
      this.set(beads.gain.gain, 0.05 * stir + 0.05 * riding * come * (1 - come) * 4, 0.05)
      // Beads against beads, where the mouse goes through.
      if (stir > 0.08 && this.now > next) {
        next = this.now + 0.035 + Math.random() * 0.07
        this.bead(this.pan(m.handX), 0.5 + 0.5 * stir, this.now)
      }
    }
  }
  /** One bead touches another. */
  private bead(side: number, loud: number, at: number) {
    const pitch = 2400 + Math.random() * 3600
    this.burst('bandpass', pitch, pitch * 0.8, 0.2 * loud, 0.022 + Math.random() * 0.02, at, side)
  }

  // --- What happens ---

  private pan(x: number) {
    return Math.min(Math.max(x, -0.9), 0.9)
  }
  /** Lightning at a tower: a crack, a crackle, and thunder that rolls away. */
  private strike(index: number, side: number, at: number) {
    const loud = index ? 0.62 : 1
    this.hit(0.4 * loud, 130, 43, 1.9, at)
    for (let i = 0, t = 0; i < 9; i++) {
      this.burst('highpass', 3200, 1500, 0.34 * loud * 0.78 ** i, 0.05 + Math.random() * 0.05, at + t, this.pan(side + Math.random() * 0.6 - 0.3))
      // The second and third stroke come where the picture has them.
      t += i === 2 ? 0.08 : 0.03 + Math.random() * 0.03 * (i + 1)
    }
    this.burst('lowpass', 420, 70, 0.3 * loud, 2.6, at + 0.12, side * 0.5)
  }
  /** A screen opens from a thin line of light, or closes into one. */
  private screen(side: number, up: boolean, at: number) {
    this.burst('bandpass', up ? 500 : 2200, up ? 3200 : 500, 0.07, 0.28, at, side)
  }
  /** Something large swings through the air. */
  private swing(up: boolean, at: number) {
    this.burst('bandpass', up ? 260 : 1100, up ? 1300 : 240, 0.2, up ? 0.7 : 0.5, at)
  }
  /** Dark mode to light mode: a small switch, brighter one way than the other. */
  private flip(light: boolean, side: number, at: number) {
    this.burst('bandpass', light ? 2600 : 1500, light ? 3400 : 900, 0.12, 0.035, at, side)
    this.burst('bandpass', light ? 700 : 1800, light ? 2600 : 500, 0.045, 0.3, at + 0.03, side)
  }
  /** Steel on steel. */
  private clank(side: number, loud: number, pitch: number, at: number) {
    this.hit(0.16 * loud, 150, 62, 0.22, at)
    this.burst('bandpass', 1900 * pitch, 900 * pitch, 0.3 * loud, 0.07, at, side)
    // The notes of a bar of steel are no neat multiples of each other.
    for (const [k, part] of [1, 2.76, 5.4].entries()) this.hit(0.028 * loud / (k + 1), 410 * pitch * part, 408 * pitch * part, 0.5 / (k + 1), at)
  }
  /** A pair of wheels over a joint in the rails. */
  private joint(side: number, loud: number, at: number) {
    if (at - this.knocked < 0.13) return
    this.knocked = at
    for (const late of [0, 0.075]) {
      this.hit(0.13 * loud, 120, 70, 0.1, at + late)
      this.burst('bandpass', 1500, 800, 0.2 * loud, 0.045, at + late, side)
    }
  }
  /** The same from inside, on the way: a dull, soft knock. */
  private axle(side: number, loud: number, at: number) {
    this.hit(0.12 * loud, 96, 56, 0.15, at)
    this.burst('bandpass', 700, 360, 0.26 * loud, 0.07, at, side)
  }
  /** The horn of a locomotive, some way off. */
  private horn(at: number) {
    const soft = this.audio.createBiquadFilter()
    soft.type = 'lowpass'
    soft.frequency.value = 1100
    const out = this.gain(0, this.dry)
    out.connect(this.gain(2.2, this.far))
    soft.connect(out)
    out.gain.setValueAtTime(0, at)
    out.gain.linearRampToValueAtTime(0.018, at + 0.12)
    out.gain.setValueAtTime(0.018, at + 1.15)
    out.gain.linearRampToValueAtTime(0, at + 1.5)
    for (const pitch of [311.13, 369.99, 415.3, 493.88, 622.25]) {
      const pipe = this.audio.createOscillator()
      pipe.type = 'sawtooth'
      pipe.frequency.setValueAtTime(pitch * 0.985, at)
      pipe.frequency.linearRampToValueAtTime(pitch, at + 0.15)
      pipe.frequency.setValueAtTime(pitch, at + 1.15)
      pipe.frequency.linearRampToValueAtTime(pitch * 0.96, at + 1.5)
      pipe.connect(soft)
      pipe.start(at)
      pipe.stop(at + 1.6)
      pipe.onended = () => pipe.disconnect()
    }
  }
  /** A message. The assistant asks: it goes up. The visitor says yes, up, or no, down. */
  private message(index: number, mine: boolean, at: number) {
    const tune = mine ? (index > 1 ? [440, 329.63] : [440, 587.33]) : index ? [587.33, 659.25, 880] : [493.88, 659.25, 783.99]
    tune.forEach((pitch, i) => {
      this.hit(mine ? 0.06 : 0.05, pitch * 0.97, pitch, mine ? 0.2 : 0.3, at + i * 0.075)
    })
  }
  /** One voice becomes six: a breath that opens from the middle outwards. */
  private split(at: number) {
    this.hit(0.09, 110, 73.4, 1.8, at)
    for (let i = 0; i < 6; i++) this.burst('bandpass', 520 + i * 90, 1100 + i * 160, 0.07, 0.9, at + i * 0.13, (i % 2 ? 1 : -1) * 0.16 * (i + 1))
  }
  /** Six lines are pulled tight: the air rises with them. */
  private tighten(at: number) {
    for (let i = 0; i < 6; i++) this.burst('bandpass', 500 + i * 120, 2400 + i * 200, 0.05, 0.8, at + i * 0.07, (i - 2.5) * 0.3)
  }

  /** The letters fly apart, from a small push to the whole globe. */
  private letters(power: number, side: number, at: number) {
    this.hit(0.08 + 0.2 * power, 120, 48, 0.5 + power, at)
    this.burst('bandpass', 700 + 900 * power, 260, 0.14 + 0.2 * power, 0.5 + 0.8 * power, at, side)
  }
  /** Another quote: the letters swirl away, and land one after another as new words. */
  private scatter(at: number) {
    this.burst('bandpass', 380, 1500, 0.3, 0.5, at, -0.3)
    this.burst('bandpass', 1500, 420, 0.25, 0.9, at + 0.35, 0.3)
    for (let i = 0; i < 14; i++) this.burst('bandpass', 1500 + Math.random() * 1200, 1000, 0.08, 0.03, at + 0.95 + i * 0.055 + Math.random() * 0.03, i / 9 - 0.75)
  }
  /** Another company: 6,000 beads run through the form from the top down, and settle. */
  private pour(at: number) {
    this.burst('bandpass', 420, 1700, 0.24, 0.7, at, -0.25)
    this.burst('bandpass', 1700, 300, 0.22, 1, at + 0.55, 0.25)
    for (let i = 0; i < 40; i++) {
      const t = i / 40
      this.bead(Math.sin(t * 9) * 0.7, 0.75 * Math.sin(Math.PI * (0.12 + t * 0.85)), at + 0.12 + t * 1.45 + Math.random() * 0.05)
    }
    this.hit(0.12, 98, 65.4, 1.4, at + 1.35)
  }

  private happen(m: Moment, b: Moment, now: number) {
    const { u } = m
    const forth = (at: number) => b.u < at && u >= at
    const back = (at: number) => b.u >= at && u < at
    const across = (at: number, from: number, to: number) => from < at !== to < at

    for (const [show, side] of SCREENS) if (forth(show + 0.01) || back(show + 0.03)) this.screen(side, u > b.u, now)

    if (u > 1.36 && u < 2.98) {
      // Lightning only strikes forwards, as in the picture.
      POLES.forEach(([x], i) => {
        if (u > b.u && b.tipX <= x && m.tipX > x) this.strike(i, this.pan((x + (i ? 0 : 22)) / 26), now)
      })
      // Every few steps the current lights up another house.
      const step = (x: number) => Math.floor(x / 2.4)
      if (u > 2.31 && u < 2.82 && m.tipX > b.tipX && step(m.tipX) !== step(b.tipX)) this.burst('highpass', 3800, 2400, 0.05, 0.04, now, this.pan(m.tipX / 24))
      m.night.forEach((night, i) => {
        if (across(0.5, b.night[i], night) && u > 1.8) this.flip(night < 0.5, i * 0.35, now)
      })
      if (m.held !== b.held) this.swing(m.held >= 0, now)
    }

    if (u > SHOP && u < SPE) {
      this.cues.yard.forEach((when, i) => {
        if (forth(when + 0.045)) this.clank(this.pan(((i * 7) % 11) / 6 - 0.8), 0.6, 0.8 + ((i * 5) % 7) * 0.08, now)
      })
      if (u > 3.06 && u < RAILS[0] && Math.floor(m.drawn / 5) !== Math.floor(b.drawn / 5)) this.joint(0, 0.35, now)
    }

    if (u > SPE + 0.02 && u < CHAT - 0.03) {
      if (u > RAILS[1] && Math.floor(m.train / 3.2) !== Math.floor(b.train / 3.2)) this.joint(this.pan(m.train / 24), 0.8, now)
      if (forth(4.34) || back(4.44)) {
        this.burst('highpass', 4200, 1400, 0.12, 0.7, now)
        this.clank(0, 0.5, 0.7, now + (u > b.u ? 0 : 0.5))
      }
      if (forth(4.59)) this.horn(now)
    }

    // The headlight closes to a disc, and that disc is the moon.
    if (forth(CHAT - 0.08) || back(CHAT + 0.05)) this.hit(0.16, 98, 65.4, 2.6, now)
    this.cues.talk.forEach(({ when, mine }, i) => {
      if (forth(when + 0.02)) this.message(i, mine, now)
    })
    if (forth(5.69)) this.split(now)
    if (forth(5.85)) this.tighten(now)

    // The guitar is there: a deep, soft arrival.
    if (forth(APOLLO + 0.035)) this.hit(0.14, 82.4, 55, 1.8, now)
    if (forth(APOLLO + 0.93)) {
      this.hit(0.3, 98, 41, 2.4, now)
      this.burst('lowpass', 700, 90, 0.2, 1.8, now)
    }
  }

  /** The page counts what happens to its letters and beads. */
  private count(m: Moment, b: Moment, now: number) {
    if (m.u > VOICES && m.u < VOICES + 0.95) {
      if (m.letters.bursts > b.letters.bursts) this.letters(m.letters.power, this.pan(m.handX), now)
      if (m.letters.changes > b.letters.changes) this.scatter(now)
    }
    if (m.u > CLIENTS - 0.1 && m.beads.changes > b.beads.changes) this.pour(now)
    // The sculpture stands.
    if (b.u < CLIENTS + 0.4 && m.u >= CLIENTS + 0.4) this.hit(0.12, 98, 65.4, 1.6, now)
  }

  /** Called while the page is on screen. If the calls stop, for instance under an open case study, it goes quiet by itself. */
  follow(m: Moment, now = this.audio.currentTime) {
    if (now - this.last < 0.03 && this.last >= 0) return
    const dt = Math.max(now - this.last, 0.001)
    const b = this.before
    this.now = now
    // Whoever jumps to another chapter has not seen what lies between.
    const jumped = !b || Math.abs(m.u - b.u) > 0.25 || dt > 0.6
    const here = m.u > 1.34 && m.u < LAST
    const d: Moving = jumped ? { ride: 0, tip: 0, train: 0 } : { ride: Math.abs(m.u - b.u) / dt, tip: Math.hypot(m.tipX - b.tipX, m.tipZ - b.tipZ) / dt, train: Math.abs(m.train - b.train) / dt }
    if (!jumped && m.on && here) {
      this.happen(m, b, now)
      this.count(m, b, now)
    }
    this.last = now
    this.before = { ...m, night: [...m.night], letters: { ...m.letters }, beads: { ...m.beads } }

    for (const bed of this.beds) {
      const inside = smooth(m.u, bed.from, bed.from + 0.06) * (1 - smooth(m.u, bed.to - 0.06, bed.to))
      let play = this.playing.get(bed)
      if (!play) {
        if (inside <= 0 || !m.on) continue
        const gain = this.gain(0, this.dry)
        gain.connect(this.gain(0.3, this.far))
        this.bus = gain
        this.running = []
        play = { gain, move: bed.make(), sources: this.running, gone: 0 }
        this.playing.set(bed, play)
      }
      play.gone = inside > 0 && m.on ? 0 : play.gone + dt
      // The beds step back when nobody is there.
      this.set(play.gain.gain, inside * (1 - 0.6 * smooth(m.idle, 12, 35)), 0.15)
      play.gain.gain.setTargetAtTime(0, now + 1.2, 0.4)
      if (play.gone > 1.5) {
        for (const source of play.sources) source.stop()
        play.gain.disconnect()
        this.playing.delete(bed)
      } else play.move(m, d, inside)
    }

    const level = m.on && here ? 1 : 0
    this.set(this.all.gain, level, !m.on ? 0.08 : level ? 0.4 : 0.9)
  }

  stop() {
    for (const { sources, gain } of this.playing.values()) {
      for (const source of sources) source.stop()
      gain.disconnect()
    }
    this.playing.clear()
    this.running = []
    super.stop()
  }
}
