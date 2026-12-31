import { useEffect, useRef, type RefObject } from 'react'
import { MathUtils } from 'three'
import { scroll, VOICES } from './journey'
import { ride } from './scene/ride'
import { play } from './sound'

// The quotes as something you can touch. The page lays out the real text, which
// stays there for screen readers. This draws every letter of it as a small object
// with weight: it can be swept away, tumbles, and floats back to its place.
//
// - Moving slowly: a lens. Letters near the mouse rise and light up.
// - Moving fast: a gust. Letters are carried along and tumble.
// - Holding: all letters gather into a turning globe. Letting go bursts it.
// - Another quote: the same letters scatter and become the new words.

type Letter = {
  char: string
  font: string
  color: [number, number, number]
  bright: number
  /** Where it belongs, in pixels on the screen, and from there to its baseline. */
  homeX: number
  homeY: number
  base: number
  width: number
  /** Its place in the text, from 0 to 1. */
  order: number
  seed: [number, number, number]
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  roll: number
  vRoll: number
  flip: number
  vFlip: number
  /** 1 when just thrown: hardly any pull back to its place. */
  loose: number
  lift: number
}

const DEPTH = 1100
const PLAIN: [number, number, number] = [222, 232, 248]
const STRONG: [number, number, number] = [111, 214, 255]

/** Finds out where the browser put each letter of a quote. */
function readLetters(figure: HTMLElement, g: CanvasRenderingContext2D): Letter[] {
  const letters: Letter[] = []
  const range = document.createRange()
  const walker = document.createTreeWalker(figure, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const node = walker.currentNode as Text
    const parent = node.parentElement!
    const style = getComputedStyle(parent)
    const font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
    g.font = font
    const ascent = g.measureText('x').fontBoundingBoxAscent
    const strong = Boolean(parent.closest('mark'))
    const role = Boolean(parent.closest('figcaption')) && !parent.closest('strong')
    for (let i = 0; i < node.data.length; i++) {
      if (!node.data[i].trim()) continue
      range.setStart(node, i)
      range.setEnd(node, i + 1)
      const box = range.getBoundingClientRect()
      const homeX = box.left + box.width / 2
      const homeY = box.top + box.height / 2
      letters.push({
        char: node.data[i], font, color: strong ? STRONG : PLAIN, bright: strong ? 1 : role ? 0.72 : 0.9,
        homeX, homeY, base: box.top + ascent - homeY, width: box.width,
        order: 0, seed: [Math.random(), Math.random(), Math.random()],
        x: homeX, y: homeY, z: 0, vx: 0, vy: 0, vz: 0, roll: 0, vRoll: 0, flip: 0, vFlip: 0, loose: 0, lift: 0,
      })
    }
  }
  letters.forEach((letter, i) => (letter.order = i / Math.max(letters.length - 1, 1)))
  return letters
}

/** The largest type size at which each quote fits the room it has. */
function fitQuotes(quotes: HTMLElement) {
  const room = quotes.clientHeight
  for (const figure of quotes.querySelectorAll<HTMLElement>('figure')) {
    let small = 13
    let large = innerWidth < 768 ? 27 : MathUtils.clamp(innerWidth * 0.032, 30, 54)
    for (let i = 0; i < 9; i++) {
      const size = (small + large) / 2
      figure.style.setProperty('--size', `${size}px`)
      if (figure.scrollHeight > room) large = size
      else small = size
    }
    figure.style.setProperty('--size', `${Math.floor(small * 2) / 2}px`)
  }
}

export function LivingQuote({ quotes, still }: { quotes: RefObject<HTMLDivElement | null>; still: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const box = quotes.current
    const sheet = canvas.current
    const g = sheet?.getContext('2d')
    if (!box || !sheet) return
    let letters: Letter[] = []
    let shown = -1
    let wide = innerWidth
    let high = innerHeight
    let ratio = 1
    let stopped = false
    let frame = 0
    let drawn = false

    const figure = (index: number) => box.querySelectorAll<HTMLElement>('figure')[index]
    const layOut = () => {
      if (stopped) return
      fitQuotes(box)
      if (!g || still) return
      wide = innerWidth
      high = innerHeight
      ratio = Math.min(devicePixelRatio, 2)
      sheet.width = Math.round(wide * ratio)
      sheet.height = Math.round(high * ratio)
      if (shown < 0) return
      // Same letters, new places.
      readLetters(figure(shown), g).forEach((fresh, i) => {
        const { homeX, homeY, base, width, font } = fresh
        if (letters[i]) Object.assign(letters[i], { homeX, homeY, base, width, font })
      })
    }
    layOut()
    void document.fonts.ready.then(layOut)
    window.addEventListener('resize', layOut)
    if (!g || still) {
      return () => {
        stopped = true
        window.removeEventListener('resize', layOut)
      }
    }

    // --- The mouse
    const mouse = { x: -9999, y: -9999, lastX: 0, lastY: 0, vx: 0, vy: 0, inside: false, down: false, hold: 0, lens: 0, since: 0 }
    const here = () => ride.u > VOICES + 0.08 && ride.u < VOICES + 0.8 && !location.hash.startsWith('#work/')
    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return
      if (!mouse.inside) {
        mouse.lastX = event.clientX
        mouse.lastY = event.clientY
      }
      mouse.x = event.clientX
      mouse.y = event.clientY
      mouse.inside = true
    }
    const onLeave = () => {
      mouse.inside = false
      mouse.down = false
    }
    const onDown = (event: PointerEvent) => {
      if (!here() || event.button !== 0 || (event.target as Element).closest?.('a, button, dialog')) return
      if (event.pointerType === 'mouse') {
        mouse.down = true
        mouse.since = 0
        document.body.classList.add('holding')
      }
    }
    /** Pushes letters away from a point. */
    const burst = (x: number, y: number, reach: number, power: number) => {
      for (const l of letters) {
        const dx = l.x - x
        const dy = l.y - y
        const far = Math.hypot(dx, dy) || 1
        const near = Math.exp(-((far / reach) ** 2))
        if (near < 0.02) continue
        const push = power * near * (0.5 + l.seed[0])
        l.vx += (dx / far) * push
        l.vy += (dy / far) * push
        l.vz += (l.seed[1] - 0.35) * push * 1.4
        l.vRoll += (l.seed[2] - 0.5) * 16 * near
        l.vFlip += (l.seed[1] - 0.5) * 22 * near
        l.loose = Math.max(l.loose, near * (0.8 + l.seed[2] * 0.5))
      }
      ride.letters.bursts++
      ride.letters.power = Math.min(power / 2600, 1)
      scroll.waves.push({ x: (x / wide) * 2 - 1, y: 1 - (y / high) * 2, power: Math.min(power / 900, 1.6) })
    }
    const onUp = (event: PointerEvent) => {
      document.body.classList.remove('holding')
      if (event.pointerType === 'mouse' ? !mouse.down : !here() || (event.target as Element).closest?.('a, button, dialog')) return
      mouse.down = false
      if (mouse.hold > 0.35) {
        burst(mouse.x, mouse.y, Math.max(wide, high) * 0.7, 2600)
        play('pop')
      } else burst(event.clientX, event.clientY, 170, 900)
      scroll.energy = 1
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onLeave)
    document.documentElement.addEventListener('pointerleave', onLeave)
    window.addEventListener('blur', onLeave)

    /** The letters on screen become those of another quote. */
    const change = (index: number) => {
      const old = letters
      letters = readLetters(figure(index), g)
      const reach = Math.max(wide, high)
      for (const l of letters) {
        const from = old.length ? old[Math.floor(Math.random() * old.length)] : null
        if (from) {
          l.x = from.x
          l.y = from.y
          l.z = from.z
          const turn = Math.atan2(l.y - high / 2, l.x - wide / 2) + 0.9
          const push = reach * (0.35 + l.seed[0] * 0.9)
          l.vx = Math.cos(turn) * push
          l.vy = Math.sin(turn) * push
          l.vz = (l.seed[1] - 0.4) * reach * 1.6
          l.vRoll = (l.seed[2] - 0.5) * 18
          l.vFlip = (l.seed[0] - 0.5) * 26
          l.loose = 0.95 + l.order * 0.55
        } else {
          l.x = wide / 2 + (l.seed[0] - 0.5) * reach * 1.6
          l.y = high / 2 + (l.seed[1] - 0.5) * reach
          l.z = -1200 + l.seed[2] * 1500
        }
      }
      if (old.length) {
        ride.letters.changes++
        scroll.waves.push({ x: 0, y: -0.4, power: 1.5 })
        scroll.energy = 1
      }
      shown = index
    }

    let last = performance.now()
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick)
      const dt = Math.min((now - last) / 1000, 1 / 30)
      last = now
      const present = MathUtils.smoothstep(ride.u, VOICES + 0.03, VOICES + 0.16) * (1 - MathUtils.smoothstep(ride.u, VOICES + 0.78, VOICES + 0.93))
      if (present < 0.003) {
        ride.letters.gust = ride.letters.hold = ride.letters.lens = 0
        if (drawn) {
          g.setTransform(1, 0, 0, 1, 0, 0)
          g.clearRect(0, 0, sheet.width, sheet.height)
          letters = []
        }
        drawn = false
        shown = -1
        return
      }
      if (shown !== scroll.quote) change(scroll.quote)
      drawn = true

      // --- What the mouse is doing
      const active = here() && mouse.inside
      if (dt > 0) {
        mouse.vx = MathUtils.damp(mouse.vx, (mouse.x - mouse.lastX) / dt, 22, dt)
        mouse.vy = MathUtils.damp(mouse.vy, (mouse.y - mouse.lastY) / dt, 22, dt)
      }
      mouse.lastX = mouse.x
      mouse.lastY = mouse.y
      const speed = active ? Math.hypot(mouse.vx, mouse.vy) : 0
      const gust = MathUtils.smoothstep(speed, 750, 2200)
      mouse.since += dt
      mouse.hold = MathUtils.damp(mouse.hold, mouse.down && active && mouse.since > 0.14 ? 1 : 0, mouse.down ? 5 : 12, dt)
      mouse.lens = MathUtils.damp(mouse.lens, active && !mouse.down ? 1 - gust : 0, 7, dt)
      scroll.energy = MathUtils.damp(scroll.energy, Math.max(mouse.hold * 0.9, gust * 0.8), 1.6, dt)
      const reach = MathUtils.clamp(wide * 0.085, 90, 170)
      const globe = Math.min(wide, high) * 0.23
      ride.letters.gust = mouse.down ? 0 : gust
      ride.letters.hold = mouse.hold
      let touched = 0
      const time = now / 1000

      g.setTransform(1, 0, 0, 1, 0, 0)
      g.clearRect(0, 0, sheet.width, sheet.height)
      let font = ''
      for (let i = 0; i < letters.length; i++) {
        const l = letters[i]
        // From a wide swirl into place, in the order one reads.
        const come = MathUtils.smootherstep(present * 1.7 - l.order * 0.7, 0, 1)
        const turn = l.seed[0] * 6.283 + time * 0.12 + (1 - come) * 1.6
        const out = (0.3 + l.seed[1] * 0.8) * Math.max(wide, high) * 0.75
        let toX = MathUtils.lerp(wide / 2 + Math.cos(turn) * out, l.homeX, come)
        let toY = MathUtils.lerp(high / 2 + Math.sin(turn) * out * 0.7, l.homeY, come)
        let toZ = MathUtils.lerp(-1300 + l.seed[2] * 1500, 0, come)
        let lift = 0

        const dx = l.homeX - mouse.x
        const dy = l.homeY - mouse.y
        if (mouse.lens > 0.01) {
          lift = Math.exp(-(dx * dx + dy * dy) / (reach * reach)) * mouse.lens * come
          touched = Math.max(touched, lift)
          toX += dx * lift * 0.24
          toY += dy * lift * 0.24
        }
        if (mouse.hold > 0.01) {
          // Evenly spread over a globe that turns.
          const height = 1 - (2 * (i + 0.5)) / letters.length
          const ring = Math.sqrt(1 - height * height)
          const angle = i * 2.39996 + time * 1.5
          toX = MathUtils.lerp(toX, mouse.x + Math.cos(angle) * ring * globe, mouse.hold)
          toY = MathUtils.lerp(toY, mouse.y + (height + Math.sin(angle) * ring * 0.22) * globe, mouse.hold)
          toZ = MathUtils.lerp(toZ, Math.sin(angle) * ring * globe * 1.6, mouse.hold)
        }
        if (gust > 0.01 && !mouse.down) {
          const nx = l.x - mouse.x
          const ny = l.y - mouse.y
          const near = Math.exp(-(nx * nx + ny * ny) / (reach * reach * 0.8)) * gust
          touched = Math.max(touched, near)
          if (near > 0.02) {
            const carry = Math.min(1, near * dt * 16)
            l.vx += (mouse.vx * (0.35 + l.seed[0] * 0.5) - l.vx) * carry
            l.vy += (mouse.vy * (0.35 + l.seed[1] * 0.5) - l.vy) * carry
            l.vz += (l.seed[2] - 0.35) * speed * carry
            l.vRoll += (l.seed[0] - 0.5) * 50 * carry
            l.vFlip += (l.seed[1] - 0.5) * 70 * carry
            l.loose = Math.max(l.loose, Math.min(near * 1.5, 1.1))
          }
        }

        // --- Springs
        l.loose = Math.max(0, l.loose - dt * 1.15)
        const free = MathUtils.clamp(l.loose, 0, 1)
        const pull = MathUtils.lerp(80, 3, free ** 0.6)
        const drag = MathUtils.lerp(13.5, 2.4, free)
        l.vx += ((toX - l.x) * pull - l.vx * drag) * dt
        l.vy += ((toY - l.y) * pull - l.vy * drag) * dt
        l.vz += ((toZ - l.z) * pull - l.vz * drag) * dt
        l.vRoll += (-l.roll * pull * 0.8 - l.vRoll * drag * 0.75) * dt
        l.vFlip += (-l.flip * pull * 0.8 - l.vFlip * drag * 0.75) * dt
        l.x += l.vx * dt
        l.y += l.vy * dt
        l.z += l.vz * dt
        l.roll += l.vRoll * dt
        l.flip += l.vFlip * dt
        l.lift = MathUtils.damp(l.lift, lift, 12, dt)

        // --- Drawing
        if (l.z > DEPTH * 0.8) continue
        const near = DEPTH / (DEPTH - l.z)
        const x = wide / 2 + (l.x - wide / 2) * near
        const y = high / 2 + (l.y - high / 2) * near
        if (x < -80 || x > wide + 80 || y < -80 || y > high + 80) continue
        const flight = Math.hypot(l.vx, l.vy)
        const heat = MathUtils.clamp(l.lift * 1.1 + (flight - 160) / 1100, 0, 1)
        const alpha = l.bright * MathUtils.clamp(near * near, 0.12, 1) * (0.25 + 0.75 * come) * Math.min(present * 3, 1) * (near > 2 ? Math.max(0, 1 - (near - 2) / 2) : 1)
        if (flight > 420) {
          // A spark trails behind a letter in flight.
          g.setTransform(ratio, 0, 0, ratio, 0, 0)
          g.globalAlpha = alpha * Math.min((flight - 420) / 1400, 0.4)
          g.strokeStyle = '#4aa8ff'
          g.lineWidth = Math.min(near * 1.4, 3)
          g.beginPath()
          g.moveTo(x, y)
          g.lineTo(x - l.vx * 0.045 * near, y - l.vy * 0.045 * near)
          g.stroke()
        }
        if (l.font !== font) g.font = font = l.font
        const size = near * (1 + l.lift * 0.3) * ratio
        const c = Math.cos(l.roll) * size
        const s = Math.sin(l.roll) * size
        const face = Math.cos(l.flip)
        g.setTransform(c * face, s * face, -s, c, x * ratio, y * ratio)
        g.globalAlpha = Math.min(1, alpha * (1 + heat * 0.3))
        // Plain letters light up blue, the marked ones white.
        const goal = l.color === STRONG ? [236, 249, 255] : [150, 222, 255]
        g.fillStyle = `rgb(${l.color.map((v, n) => Math.round(MathUtils.lerp(v, goal[n], heat))).join(' ')})`
        g.fillText(l.char, -l.width / 2, l.base)
      }
      ride.letters.lens = touched
    }
    box.classList.add('alive')
    frame = requestAnimationFrame(tick)
    return () => {
      stopped = true
      cancelAnimationFrame(frame)
      box.classList.remove('alive')
      document.body.classList.remove('holding')
      window.removeEventListener('resize', layOut)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onLeave)
      document.documentElement.removeEventListener('pointerleave', onLeave)
      window.removeEventListener('blur', onLeave)
    }
  }, [quotes, still])

  return <canvas ref={canvas} className="letters" aria-hidden="true" />
}
