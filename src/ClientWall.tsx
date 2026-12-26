import { useEffect, useRef, type CSSProperties } from 'react'
import { CLIENT_LOGOS, pictureUrl } from './content'
import { gallery, scroll } from './journey'
import { FIRST, wall } from './wall'

// The six logos around the sculpture of the clients, which is part of the 3D scene.
// The sculpture starts as the one of Gap, and changes only when the visitor asks for it:
// with the mouse or the keyboard on a logo, or with a tap. A second tap opens the site.

const ease = (t: number) => t * t * (3 - 2 * t)

export function ClientWall({ still }: { still: boolean }) {
  const room = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const stage = room.current!
    const items = [...stage.querySelectorAll<HTMLElement>('li')]
    let frame = 0
    // Whether a finger came down on a logo that was not chosen yet.
    let fresh = false

    const find = (event: Event) => items.findIndex((item) => item.contains(event.target as Node))
    const pick = (event: Event) => {
      // A mouse that only happens to rest where a logo appears has not chosen it.
      if (event instanceof PointerEvent && event.pointerType === 'mouse' && !event.movementX && !event.movementY) return
      const i = find(event)
      if (event.type === 'pointerdown') fresh = i !== wall.form && (event as PointerEvent).pointerType !== 'mouse'
      if (i >= 0) wall.form = i
    }
    const press = (event: MouseEvent) => {
      if (fresh) event.preventDefault()
      fresh = false
    }
    const move = (event: PointerEvent) => {
      if (event.pointerType === 'mouse') wall.mouse = [(event.clientX / innerWidth) * 2 - 1, 1 - (event.clientY / innerHeight) * 2]
    }
    items.forEach((item) => {
      item.addEventListener('pointermove', pick)
      item.addEventListener('pointerdown', pick)
      item.addEventListener('focusin', pick)
      item.addEventListener('click', press)
    })
    window.addEventListener('pointermove', move)

    const draw = () => {
      frame = requestAnimationFrame(draw)
      let [come, go] = gallery(scroll.u)
      if (still) [come, go] = [scroll.u >= 8 && scroll.u < 9 ? 1 : 0, 0]
      const seen = come > 0 && go < 1
      stage.style.visibility = seen ? 'visible' : 'hidden'
      if (!seen) {
        wall.form = FIRST
        return
      }
      stage.style.setProperty('--shown', String(ease(Math.min(Math.max((come - 0.72) / 0.28, 0), 1)) * (1 - Math.min(go * 2.5, 1))))
      items.forEach((item, i) => item.toggleAttribute('data-on', i === wall.form))
    }
    frame = requestAnimationFrame(draw)
    return () => {
      cancelAnimationFrame(frame)
      items.forEach((item) => {
        item.removeEventListener('pointermove', pick)
        item.removeEventListener('pointerdown', pick)
        item.removeEventListener('focusin', pick)
        item.removeEventListener('click', press)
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
