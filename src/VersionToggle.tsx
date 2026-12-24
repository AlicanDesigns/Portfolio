import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { play } from './sound'

// The switch between the 3D site and the flat one is a top hat.
// - Turned over it belongs to a magician, and a rabbit lives in it: Magic.
// - The right way up it is simply a classic hat. It tips itself when the mouse comes by.
// A click makes it somersault to the other side, and a curtain closes over the page.

const VERSIONS = [
  { name: 'Magic', tip: 'The full 3D experience.' },
  { name: 'Classic', tip: 'The same work, lighter on your device.' },
]
const SPARKS = ['#ff7a4d', '#ff4f8b', '#a45cff', '#f3f0e9', '#6fd6ff']

export function VersionToggle({ magic }: { magic: boolean }) {
  const current = magic ? 0 : 1
  const [on, setOn] = useState(current)
  const busy = useRef(false)
  const hat = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    setOn(current)
    // Coming back with the browser's back button shows this page as it was left.
    const back = (event: PageTransitionEvent) => {
      if (!event.persisted) return
      busy.current = false
      setOn(current)
      document.querySelectorAll('.curtain').forEach((curtain) => curtain.remove())
    }
    window.addEventListener('pageshow', back)
    return () => window.removeEventListener('pageshow', back)
  }, [current])

  const go = (event: MouseEvent, to: number) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return
    event.preventDefault()
    if (to === current || busy.current) return
    busy.current = true
    const open = () => location.assign(to ? '?simple' : location.pathname)
    setOn(to)
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return open()

    const [slide, hop, flip] = [hat.current!, hat.current!.firstElementChild!, hat.current!.querySelector('.flip')!]
    const time = { duration: 520, delay: to ? 130 : 0, fill: 'both' as const }
    // The rabbit stays inside until the hat has landed.
    const toggle = slide.closest<HTMLElement>('.toggle')!
    toggle.dataset.jump = ''
    const [a, b] = to ? ['-1rem', '1rem'] : ['1rem', '-1rem']
    slide.animate({ translate: [a, b] }, { ...time, easing: 'cubic-bezier(0.45, 0, 0.55, 1)' })
    // It crouches, leaps, and lands with a little squash.
    hop.animate(
      [
        { transform: 'none', easing: 'ease-out' },
        { transform: 'translateY(8%) scale(1.14, 0.8)', offset: 0.14, easing: 'cubic-bezier(0.2, 0.7, 0.4, 1)' },
        { transform: 'translateY(-52%) scale(0.94, 1.08)', offset: 0.5, easing: 'cubic-bezier(0.6, 0, 0.8, 0.4)' },
        { transform: 'translateY(6%) scale(1.2, 0.76)', offset: 0.86, easing: 'ease-out' },
        { transform: 'none' },
      ],
      time,
    )
    flip.animate({ rotate: to ? ['180deg', '720deg'] : ['0deg', '540deg'] }, { ...time, easing: 'cubic-bezier(0.4, 0.1, 0.5, 0.95)' })

    setTimeout(() => {
      delete toggle.dataset.jump
      play(to ? 'close' : 'open')
      const box = slide.getBoundingClientRect()
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
      for (let i = 0; i < 18; i++) {
        const spark = document.createElement('i')
        spark.className = 'spark'
        spark.style.cssText = `left:${x}px;top:${y}px;background:${SPARKS[i % SPARKS.length]}`
        document.body.append(spark)
        const angle = (i / 18) * Math.PI * 2 + Math.random() * 0.4
        const far = 34 + Math.random() * 54
        const [dx, dy] = [Math.cos(angle) * far, Math.sin(angle) * far * 0.8]
        spark.animate(
          [
            { transform: 'translate(-50%, -50%) scale(0)' },
            { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(${0.7 + Math.random() * 0.8}) rotate(90deg)`, offset: 0.45 },
            { transform: `translate(calc(-50% + ${dx * 1.15}px), calc(-50% + ${dy + 34}px)) scale(0) rotate(200deg)` },
          ],
          { duration: 620 + Math.random() * 260, easing: 'cubic-bezier(0.1, 0.8, 0.4, 1)' },
        ).onfinish = () => spark.remove()
      }
      const curtain = document.createElement('div')
      curtain.className = `curtain ${to ? 'to-classic' : 'to-magic'}`
      document.body.append(curtain)
      const all = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))
      curtain.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${all}px at ${x}px ${y}px)`] }, { duration: 460, delay: 330, fill: 'both', easing: 'cubic-bezier(0.6, 0, 0.3, 1)' }).onfinish = open
    }, time.delay + time.duration * 0.86)
  }

  const option = (i: number) => (
    <span className="option">
      <a href={i ? '?simple' : location.pathname} aria-current={i === current ? 'true' : undefined} aria-describedby={`tip-${i}`} onClick={(event) => go(event, i)}>
        {VERSIONS[i].name}
      </a>
      <span className="tip" id={`tip-${i}`} role="tooltip">
        {VERSIONS[i].tip}
      </span>
    </span>
  )

  return (
    <span className="toggle" role="group" aria-label="Version of this site" data-on={on}>
      {option(0)}
      {/* The names on both sides do the same for the keyboard and for screen readers. */}
      <span className="track" aria-hidden="true" onClick={(event) => go(event, 1 - current)}>
        <i />
        <i />
        <i />
        <span className="hat" ref={hat}>
          <span className="hop">
            <svg viewBox="0 0 64 64">
              <defs>
                <clipPath id="in-hat">
                  <path d="M-30 -60H94V21H49A17 3.6 0 0 1 15 21H-30Z" />
                </clipPath>
              </defs>
              <g className="flip" stroke="#f3f0e9" strokeOpacity=".5" strokeWidth="1.1">
                <ellipse cx="32" cy="43" rx="25" ry="5.4" fill="#1a1b28" />
                <path d="M17 15c0-3 30-3 30 0-2.4 9-3 18-2.4 27.6-3 3.4-22.2 3.4-25.2 0C20 33 19.4 24 17 15Z" fill="#10111b" />
                <path d="M19.6 34.500c4 2.7 20.8 2.7 24.8 0l.2 8.100c-3 3.4-22.2 3.4-25.2 0Z" fill="#ff5a3c" />
                <path d="M22 17c1.7 8 2.2 16 2 25" stroke="#fff" strokeOpacity=".28" strokeWidth="2" strokeLinecap="round" fill="none" />
              </g>
              <g className="opening">
                <ellipse cx="32" cy="21" rx="25" ry="5.4" fill="#262839" />
                <ellipse cx="32" cy="21" rx="17" ry="3.6" fill="#05050a" />
              </g>
              <g clipPath="url(#in-hat)">
                <g className="rabbit">
                  <g className="ear left">
                    <ellipse cx="27" cy="-3" rx="3.8" ry="11" fill="#fffaf2" />
                    <ellipse cx="27" cy="-2" rx="1.7" ry="7.5" fill="#ffa9b8" />
                  </g>
                  <g className="ear right">
                    <ellipse cx="37" cy="-3" rx="3.8" ry="11" fill="#fffaf2" />
                    <ellipse cx="37" cy="-2" rx="1.7" ry="7.5" fill="#ffa9b8" />
                  </g>
                  <ellipse cx="32" cy="34" rx="11" ry="12" fill="#efe7da" />
                  <ellipse cx="32" cy="13" rx="10.5" ry="9.2" fill="#fffaf2" />
                  <g className="eyes" fill="#10111b">
                    <circle cx="28" cy="12" r="1.6" />
                    <circle cx="36" cy="12" r="1.6" />
                  </g>
                  <ellipse cx="32" cy="15.6" rx="1.7" ry="1.2" fill="#ff7f97" />
                </g>
              </g>
            </svg>
          </span>
        </span>
      </span>
      {option(1)}
    </span>
  )
}
