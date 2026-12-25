import { useEffect, useRef, type CSSProperties } from 'react'
import { scroll } from './journey'

// The large words of the title. "Experiences" is thin and "Interfaces" is bold, and the
// weight is alive: near the mouse the two trade it, letter by letter. Left alone, a wave of
// it runs through both words now and then, like light along the line.

const LINES = ['Experiences', '+Interfaces']
const [THIN, BOLD] = [200, 700]

export function LivingTitle({ still }: { still: boolean }) {
  const title = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    if (still) return
    const letters = [...title.current!.querySelectorAll<HTMLElement>('.thin, .bold')]
    const weights = letters.map((letter) => (letter.className === 'thin' ? THIN : BOLD))
    const homes = [...weights]
    let mouse: [number, number] | null = null
    let idle = 0
    let last = performance.now()
    let frame = 0
    const move = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return
      mouse = [event.clientX, event.clientY]
      idle = 0
    }
    const run = (now: number) => {
      frame = requestAnimationFrame(run)
      const dt = Math.min((now - last) / 1000, 0.05)
      last = now
      if (scroll.u > 0.2) return
      idle += dt
      const boxes = letters.map((letter) => letter.getBoundingClientRect())
      const reach = boxes[0].height * 0.95
      // The wave takes two seconds and comes back every seven.
      const wave = idle > 2.5 ? ((idle - 2.5) % 7) * 9 - 3 : -9
      letters.forEach((letter, i) => {
        const box = boxes[i]
        const near = mouse && idle < 2.5 ? Math.exp(-(((box.x + box.width / 2 - mouse[0]) / reach) ** 2) - ((box.y + box.height / 2 - mouse[1]) / reach) ** 2) : 0
        const place = i < 11 ? i : i - 9
        const pull = Math.max(near, Math.exp(-(((place - wave) / 1.7) ** 2)) * 0.8)
        const goal = homes[i] + (THIN + BOLD - 2 * homes[i]) * pull
        const next = weights[i] + (goal - weights[i]) * (1 - Math.exp(-9 * dt))
        if (Math.abs(next - weights[i]) < 0.2) return
        weights[i] = next
        letter.style.fontWeight = next.toFixed(0)
      })
    }
    window.addEventListener('pointermove', move)
    frame = requestAnimationFrame(run)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', move)
    }
  }, [still])

  return (
    <span ref={title} className="display">
      <span className="sr-only">Experiences + Interfaces</span>
      {LINES.map((line, l) => (
        <span key={line} className="line" aria-hidden="true">
            {[...line].map((letter, i) => (
              <span key={i} className={letter === '+' ? 'plus' : l ? 'bold' : 'thin'} style={{ '--n': i + l * 6 } as CSSProperties}>
                {letter}
              </span>
            ))}
        </span>
      ))}
    </span>
  )
}
