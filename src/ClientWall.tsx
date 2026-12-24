import { useEffect, useRef, type CSSProperties } from 'react'
import { CLIENT_LOGOS, pictureUrl } from './content'
import { gallery, scroll } from './journey'
import type { Mood } from './clientSculpture'

// The clients: a bright, empty room with one sculpture in it, and the six logos around it.
// - The sculpture takes a form from the field of each company, one after the other.
//   The mouse or the keyboard on a logo chooses its form.
// - On the way in, the light goes on: a bright circle grows and the beads fly together.
//   On the way out they gather in a point, and the circle closes on it.

/** How long each form stays, in seconds. */
const TURN = 4.4
/** The colour of the room, for each company. */
const ROOMS = [[232, 230, 248], [226, 233, 245], [246, 238, 214], [233, 233, 231], [248, 228, 225], [226, 232, 247]]

const ease = (t: number) => t * t * (3 - 2 * t)

export function ClientWall({ still, light, onCovered }: { still: boolean; light: boolean; onCovered: (covered: boolean) => void }) {
  const room = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const stage = room.current!
    const items = [...stage.querySelectorAll<HTMLElement>('li')]
    const page = stage.closest<HTMLElement>('.page')!
    let sculpture: { render: (mood: Mood) => void; dispose: () => void } | null = null
    let gone = false
    let asked = false
    const load = () => {
      if (asked) return
      asked = true
      import('./clientSculpture')
        .then((m) => m.createSculpture(canvas.current!, light))
        .then((made) => {
          if (gone) return made.dispose()
          sculpture = made
          // A first picture out of sight, so nothing has to start up when the page arrives.
          made.render({ time: 0, dt: 0, form: 0, come: 1, go: 0, width: innerWidth, height: innerHeight, mouse: null, still })
        })
        .catch(console.error)
    }

    let chosen = -1
    let form = 0
    let since = 0
    let mouse: Mood['mouse'] = null
    let covered = false
    let time = 0
    let last = performance.now()
    let frame = 0
    const tint = [...ROOMS[0]]

    const pick = (event: Event) => {
      const i = items.findIndex((item) => item.contains(event.target as Node))
      if (i >= 0) [chosen, form, since] = [i, i, 0]
    }
    const drop = () => ([chosen, since] = [-1, 0])
    const move = (event: PointerEvent) => {
      if (event.pointerType === 'mouse') mouse = [(event.clientX / innerWidth) * 2 - 1, 1 - (event.clientY / innerHeight) * 2]
    }
    items.forEach((item) => {
      item.addEventListener('pointerenter', pick)
      item.addEventListener('pointerleave', drop)
      item.addEventListener('focusin', pick)
      item.addEventListener('focusout', drop)
    })
    window.addEventListener('pointermove', move)

    const draw = (now: number) => {
      frame = requestAnimationFrame(draw)
      const dt = Math.min((now - last) / 1000, 0.05)
      last = now
      // Ready well before the page is reached, but not while the site starts.
      if (scroll.u > 2) load()
      let [come, go] = gallery(scroll.u)
      if (still) [come, go] = [scroll.u >= 8 && scroll.u < 9 ? 1 : 0, 0]
      const seen = come > 0 && go < 1
      stage.style.visibility = seen ? 'visible' : 'hidden'
      const full = come >= 1 && go <= 0
      if (full !== covered) onCovered((covered = full))
      page.toggleAttribute('data-bright', come > 0.8 && go < 0.25)
      page.toggleAttribute('data-lit', come > 0.35 && go < 0.65)
      if (!seen) {
        form = since = 0
        return
      }
      if (!still) {
        time += dt
        if (chosen < 0 && full && (since += dt) > TURN) [form, since] = [(form + 1) % items.length, 0]
      }
      const open = ease(come) * (1 - ease(go))
      stage.style.clipPath = full ? 'none' : `circle(${open * Math.hypot(innerWidth, innerHeight) * 0.51}px at 50% 50%)`
      const soft = still ? 1 : 1 - Math.exp(-2.5 * dt)
      tint.forEach((n, i) => (tint[i] = n + (ROOMS[form][i] - n) * soft))
      stage.style.setProperty('--room', tint.map((n) => n.toFixed(1)).join(' '))
      stage.style.setProperty('--shown', String(ease(Math.min(Math.max((come - 0.55) / 0.45, 0), 1)) * (1 - Math.min(go * 2.5, 1))))
      items.forEach((item, i) => item.toggleAttribute('data-on', i === form))
      sculpture?.render({ time, dt, form, come, go, width: innerWidth, height: innerHeight, mouse, still })
    }
    frame = requestAnimationFrame(draw)
    return () => {
      gone = true
      cancelAnimationFrame(frame)
      items.forEach((item) => {
        item.removeEventListener('pointerenter', pick)
        item.removeEventListener('pointerleave', drop)
        item.removeEventListener('focusin', pick)
        item.removeEventListener('focusout', drop)
      })
      window.removeEventListener('pointermove', move)
      page.removeAttribute('data-bright')
      page.removeAttribute('data-lit')
      sculpture?.dispose()
      onCovered(false)
    }
  }, [still, light, onCovered])

  return (
    <div ref={room} className="room">
      <canvas ref={canvas} aria-hidden="true" />
      <ul>
        {CLIENT_LOGOS.map((client) => (
          <li key={client.name} style={{ '--ratio': client.ratio } as CSSProperties}>
            <a href={client.url} target="_blank" rel="noreferrer" aria-label={`${client.name} (opens in a new tab)`}>
              <img src={pictureUrl('clients', client.logo)} alt="" />
              <span className="visit" aria-hidden="true">
                {new URL(client.url).hostname.replace('www.', '')}
                <svg viewBox="0 0 24 24">
                  <path d="M7 17 17 7M9 7h8v8" />
                </svg>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  )
}
