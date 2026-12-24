import { useEffect, useRef, useState, useSyncExternalStore, type MouseEvent } from 'react'
import { isMuted, loudness, onMuted, play, setMuted, wakeSound } from './sound'

// The two controls at the top are made of the same living points of light.
// - The version toggle holds one swarm of points. For Magic it forms a turning 3D
//   sphere, for Classic the same points settle into a flat grid.
// - The sound switch is two strands that swing around each other, and jump with every
//   sound the site really makes. Muted, they fall flat.

const VERSIONS = [
  { name: 'Magic', tip: 'The full 3D experience.' },
  { name: 'Classic', tip: 'The same work, lighter on your device.' },
]

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const ease = (t: number) => t * t * (3 - 2 * t)
const clamp = (n: number) => Math.min(Math.max(n, 0), 1)
const mix = (a: number, b: number, t: number) => a + (b - a) * t

/** From the hot light of the hero to its blue. */
const HUES = [[255, 146, 84], [255, 84, 128], [168, 104, 255], [96, 160, 255]]
function hue(t: number, pale = 0) {
  const k = clamp(t) * 2.999
  const i = Math.floor(k)
  return HUES[i].map((c, j) => Math.round(mix(mix(c, HUES[i + 1][j], k - i), [243, 240, 233][j], pale))).join(' ')
}

/** Runs a drawing on a sharp little canvas. With reduced motion it only draws when something changes. */
function usePoints(draw: (ink: CanvasRenderingContext2D, time: number, dt: number) => void, width: number, height: number, change: unknown) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const latest = useRef(draw)
  latest.current = draw
  useEffect(() => {
    const surface = canvas.current!
    const ink = surface.getContext('2d')!
    let frame = 0
    let last = performance.now()
    const still = calm()
    const run = (now: number) => {
      const sharp = Math.min(devicePixelRatio, 3) * (surface.clientWidth / width || 1)
      const [w, h] = [Math.round(width * sharp), Math.round(height * sharp)]
      if (surface.width !== w || surface.height !== h) [surface.width, surface.height] = [w, h]
      ink.setTransform(sharp, 0, 0, sharp, 0, 0)
      ink.clearRect(0, 0, width, height)
      latest.current(ink, still ? 1 : now / 1000, still ? 10 : Math.min((now - last) / 1000, 0.05))
      last = now
      if (!still) frame = requestAnimationFrame(run)
    }
    frame = requestAnimationFrame(run)
    return () => cancelAnimationFrame(frame)
  }, [width, height, change])
  return canvas
}

const dot = (ink: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha: number) => {
  ink.fillStyle = `rgb(${color} / ${alpha})`
  ink.beginPath()
  ink.arc(x, y, r, 0, 7)
  ink.fill()
}

// --- Magic or Classic -----------------------------------------------------

const W = 76
const H = 34
const SIDE = 9
const POINTS = Array.from({ length: SIDE * SIDE }, (_, i) => {
  // Evenly spread over a sphere.
  const y = 1 - (2 * (i + 0.5)) / (SIDE * SIDE)
  const turn = i * 2.39996
  const r = Math.sqrt(1 - y * y)
  return { x: Math.cos(turn) * r, y, z: Math.sin(turn) * r, gx: (i % SIDE) - (SIDE - 1) / 2, gy: Math.floor(i / SIDE) - (SIDE - 1) / 2, late: Math.random(), swing: Math.random() * 2 - 1 }
})

/** The page turns into blocks, starting at the toggle, and then the other version opens. */
function dissolve(x: number, y: number, classic: boolean, done: () => void) {
  const canvas = document.createElement('canvas')
  canvas.className = 'dissolve'
  canvas.width = innerWidth
  canvas.height = innerHeight
  document.body.append(canvas)
  const ink = canvas.getContext('2d')!
  const size = Math.max(26, Math.round(innerWidth / 44))
  const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))
  const cells: [number, number, number, number][] = []
  for (let cy = size / 2; cy < innerHeight + size; cy += size)
    for (let cx = size / 2; cx < innerWidth + size; cx += size) cells.push([cx, cy, (Math.hypot(cx - x, cy - y) / far) * 0.62 + Math.random() * 0.14, Math.random()])
  const start = performance.now()
  let left = false
  const run = (now: number) => {
    const t = (now - start) / 760
    ink.clearRect(0, 0, canvas.width, canvas.height)
    for (const [cx, cy, late, luck] of cells) {
      const k = clamp((t - late) / 0.24)
      if (!k) continue
      const s = (size + 1) * ease(k)
      // The front glows, and cools down to the colour of the page that comes next.
      const heat = 1 - clamp((t - late - 0.05) / 0.26)
      ink.fillStyle = classic ? `rgb(${8 + luck * 5} ${11 + luck * 6} ${30 + luck * 14})` : `rgb(${2 + luck * 6} ${8 + luck * 14} ${60 + luck * 70})`
      ink.fillRect(cx - s / 2, cy - s / 2, s, s)
      if (heat > 0) {
        ink.fillStyle = `rgb(${hue(1 - heat * 0.9)} / ${heat * (0.35 + luck * 0.5)})`
        ink.fillRect(cx - s / 2, cy - s / 2, s, s)
      }
    }
    if (t > 1.02 && !left) {
      left = true
      done()
    }
    // It keeps the page covered until the next one is there.
    if (t < 1.4) requestAnimationFrame(run)
  }
  requestAnimationFrame(run)
}

export function VersionToggle({ magic }: { magic: boolean }) {
  const current = magic ? 0 : 1
  const [on, setOn] = useState(current)
  const [lure, setLure] = useState(-1)
  const busy = useRef(false)
  const swarm = useRef({ m: POINTS.map((): number => current), since: 9, spin: 0, lure: 0 })

  useEffect(() => {
    setOn(current)
    // Coming back with the browser's back button shows this page as it was left.
    const back = (event: PageTransitionEvent) => {
      if (!event.persisted) return
      busy.current = false
      setOn(current)
      document.querySelectorAll('.dissolve').forEach((canvas) => canvas.remove())
    }
    window.addEventListener('pageshow', back)
    return () => window.removeEventListener('pageshow', back)
  }, [current])

  const canvas = usePoints(
    (ink, time, dt) => {
      const s = swarm.current
      s.since += dt
      s.lure += ((lure >= 0 && lure !== on ? 1 : 0) - s.lure) * Math.min(dt * 7, 1)
      s.spin += dt * (0.7 + 2.2 * s.lure + 7 * Math.exp(-s.since * 3))
      const [ax, bx, cy] = [18, W - 18, H / 2]
      const [c, d] = [Math.cos(s.spin), Math.sin(s.spin)]
      const glow = ink.createRadialGradient(ax, cy, 0, ax, cy, 19)
      const flat = s.m.reduce<number>((sum, n) => sum + n, 0) / s.m.length
      glow.addColorStop(0, `rgb(150 90 255 / ${0.5 * (1 - flat)})`)
      glow.addColorStop(1, 'rgb(150 90 255 / 0)')
      ink.fillStyle = glow
      ink.fillRect(0, 0, W, H)
      POINTS.forEach((p, i) => {
        // Every point sets off in its own time. Some lean over when the mouse is on the other name.
        const go = clamp(s.since * 1.75 - p.late * 0.75)
        const leak = p.late > 0.72 ? s.lure * (0.2 + 0.2 * Math.sin(time * 5 + i)) * p.late : 0
        const target = on ? 1 - leak : leak
        s.m[i] += (target - s.m[i]) * (go > 0 ? Math.min(dt * 9, 1) : 0)
        const m = s.m[i]
        const x = p.x * c - p.z * d
        const z = p.x * d + p.z * c
        const y = p.y * 0.94 - z * 0.34
        const deep = p.z * c * 0.94 + p.x * d * 0.94 + p.y * 0.34
        const breath = 12.2 + Math.sin(time * 1.7 + p.y * 4) * 0.5
        const arc = Math.sin(Math.PI * m) * p.swing * 11
        const px = mix(ax + x * breath, bx + p.gx * 2.55, m)
        const py = mix(cy + y * breath, cy + p.gy * 2.55, m) + arc
        const near = mix(0.5 + deep * 0.5, 0.75, m)
        // A scan runs over the grid now and then, so the flat version is alive too.
        const scan = Math.exp(-(((((time * 0.55) % 2.2) - 0.6) * 9 - p.gx - p.gy) ** 2) / 3) * m
        dot(ink, px, py, mix(0.35 + near * 0.85, 0.85 + scan * 0.35, m), hue(0.5 + x * 0.42 + p.y * 0.25, clamp(m * 1.2) * (1 - scan * 0.7)), mix(0.2 + near * 0.8, 0.9, m))
        // What the other side would look like.
        if (i % 2) return
        if (on) dot(ink, ax + x * 12.2, cy + y * 12.2, 0.5, '243 240 233', 0.12 + 0.16 * near)
        else dot(ink, bx + p.gx * 2.55, cy + p.gy * 2.55, 0.5, '243 240 233', 0.26)
      })
    },
    W,
    H,
    on,
  )

  const go = (event: MouseEvent, to: number) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return
    event.preventDefault()
    if (to === current || busy.current) return
    busy.current = true
    const open = () => location.assign(to ? '?simple' : location.pathname)
    setOn(to)
    if (calm()) return open()
    swarm.current.since = 0
    const box = canvas.current!.getBoundingClientRect()
    setTimeout(() => play(to ? 'close' : 'open'), 380)
    setTimeout(() => dissolve(box.x + box.width * (to ? 0.76 : 0.24), box.y + box.height / 2, to === 1, open), 620)
  }

  const option = (i: number) => (
    <span className="option" onPointerEnter={() => setLure(i)} onPointerLeave={() => setLure(-1)}>
      <a href={i ? '?simple' : location.pathname} aria-current={i === current ? 'true' : undefined} aria-describedby={`tip-${i}`} onClick={(event) => go(event, i)}>
        {VERSIONS[i].name}
      </a>
      <span className="tip" id={`tip-${i}`} role="tooltip">
        {VERSIONS[i].tip}
      </span>
    </span>
  )

  return (
    <span className="control toggle" role="group" aria-label="Version of this site" data-on={on}>
      {option(0)}
      {/* The names on both sides do the same for the keyboard and for screen readers. */}
      <canvas ref={canvas} className="swarm" aria-hidden="true" onClick={(event) => go(event, 1 - current)} onPointerEnter={() => setLure(1 - current)} onPointerLeave={() => setLure(-1)} />
      {option(1)}
    </span>
  )
}

// --- Sound ----------------------------------------------------------------

const SIGNS = '01<>/\\|=+*#'

export function SoundSwitch() {
  const quiet = useSyncExternalStore(onMuted, isMuted)
  const [word, setWord] = useState(quiet ? 'Off' : 'On')
  const wave = useRef({ level: 0, open: quiet ? 0 : 1 })

  // The word is decoded, sign by sign.
  useEffect(() => {
    const goal = quiet ? 'Off' : 'On'
    if (calm()) return setWord(goal)
    let step = 0
    const timer = setInterval(() => {
      step++
      setWord([...goal].map((letter, i) => (step > 4 + i * 3 ? letter : SIGNS[Math.floor(Math.random() * SIGNS.length)])).join(''))
      if (step > 12) clearInterval(timer)
    }, 38)
    return () => clearInterval(timer)
  }, [quiet])

  const canvas = usePoints(
    (ink, time, dt) => {
      const s = wave.current
      s.open += ((quiet ? 0 : 1) - s.open) * Math.min(dt * 8, 1)
      const loud = loudness()
      s.level = loud > s.level ? loud : s.level + (loud - s.level) * Math.min(dt * 5, 1)
      const count = 19
      for (let i = 0; i < count; i++) {
        const k = i / (count - 1)
        const hold = Math.sin(Math.PI * k) ** 0.8
        const swing = (3.4 + Math.sin(time * 1.3 + k * 3) * 1.1 + s.level * 9) * hold * s.open
        const phase = k * 8.5 - time * (2.2 + s.level * 5)
        for (const strand of [0, Math.PI]) {
          const y = Math.sin(phase + strand) * swing + Math.sin(k * 31 + time * 17) * s.level * 3 * hold
          const near = 0.5 + 0.5 * Math.cos(phase + strand)
          dot(ink, 3 + k * 42, 17 + y, mix(0.7, 0.55 + near * 0.85, s.open), hue(k, 1 - s.open), mix(0.42, 0.3 + near * 0.7, s.open))
        }
      }
    },
    48,
    34,
    quiet,
  )

  return (
    <button
      type="button"
      className="control sound"
      aria-label="Sound"
      aria-pressed={!quiet}
      onClick={() => {
        setMuted(!quiet)
        if (quiet) {
          wakeSound()
          play('open')
        }
      }}
    >
      <canvas ref={canvas} aria-hidden="true" />
      <span className="word-state" aria-hidden="true">
        {word}
      </span>
      <span className="tip" aria-hidden="true">
        {quiet ? 'Sound is off. Turn it on.' : 'Sound is on. Mute it.'}
      </span>
    </button>
  )
}
