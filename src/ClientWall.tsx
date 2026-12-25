import { useEffect, useRef, type CSSProperties } from 'react'
import { CLIENT_LOGOS, pictureUrl } from './content'
import { gallery, scroll } from './journey'
import { wall } from './wall'

// The six logos around the sculpture of the clients, which is part of the 3D scene.
// The sculpture takes a form for each company, one after the other. The mouse or the
// keyboard on a logo chooses its form.

/** How long each form stays, in seconds. */
const TURN = 4.4

const ease = (t: number) => t * t * (3 - 2 * t)

export function ClientWall({ still }: { still: boolean }) {
  const room = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const stage = room.current!
    const items = [...stage.querySelectorAll<HTMLElement>('li')]
    let chosen = -1
    let since = 0
    let last = performance.now()
    let frame = 0

    const pick = (event: Event) => {
      const i = items.findIndex((item) => item.contains(event.target as Node))
      if (i >= 0) [chosen, wall.form, since] = [i, i, 0]
    }
    const drop = () => ([chosen, since] = [-1, 0])
    const move = (event: PointerEvent) => {
      if (event.pointerType === 'mouse') wall.mouse = [(event.clientX / innerWidth) * 2 - 1, 1 - (event.clientY / innerHeight) * 2]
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
      let [come, go] = gallery(scroll.u)
      if (still) [come, go] = [scroll.u >= 8 && scroll.u < 9 ? 1 : 0, 0]
      const seen = come > 0 && go < 1
      stage.style.visibility = seen ? 'visible' : 'hidden'
      if (!seen) {
        wall.form = since = 0
        return
      }
      if (!still && chosen < 0 && come >= 1 && go <= 0 && (since += dt) > TURN) [wall.form, since] = [(wall.form + 1) % items.length, 0]
      stage.style.setProperty('--shown', String(ease(Math.min(Math.max((come - 0.55) / 0.45, 0), 1)) * (1 - Math.min(go * 2.5, 1))))
      items.forEach((item, i) => item.toggleAttribute('data-on', i === wall.form))
    }
    frame = requestAnimationFrame(draw)
    return () => {
      cancelAnimationFrame(frame)
      items.forEach((item) => {
        item.removeEventListener('pointerenter', pick)
        item.removeEventListener('pointerleave', drop)
        item.removeEventListener('focusin', pick)
        item.removeEventListener('focusout', drop)
      })
      window.removeEventListener('pointermove', move)
    }
  }, [still])

  return (
    <div ref={room} className="room">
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
