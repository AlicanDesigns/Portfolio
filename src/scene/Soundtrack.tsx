import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { CaseSound } from '../caseSound'
import { scroll } from '../journey'
import { phones } from '../phones'
import { awake, isMuted, output } from '../sound'
import { TALK } from './Chat'
import { ride } from './ride'
import { YARD } from './ShopMap'
import { wall } from '../wall'

/** Tells the sound of the case studies, the voices and the clients what the scene is doing. It draws nothing. */
export function Soundtrack({ still }: { still: boolean }) {
  const sound = useRef<CaseSound | null>(null)
  const state = useRef({ idle: 0, gone: 0, x: 0, y: 0, hand: 0 })
  useEffect(() => {
    const s = state.current
    const busy = () => void (s.idle = 0)
    const events = ['pointermove', 'pointerdown', 'wheel', 'keydown'] as const
    events.forEach((name) => window.addEventListener(name, busy, { passive: true }))
    return () => {
      events.forEach((name) => window.removeEventListener(name, busy))
      sound.current?.stop()
      sound.current = null
    }
  }, [])
  useFrame(({ camera, pointer }, delta) => {
    const s = state.current, { u } = ride
    s.idle += delta
    // How fast the mouse goes, in halves of the screen per second.
    const pace = Math.hypot(pointer.x - s.x, pointer.y - s.y) / Math.max(delta, 0.001)
    s.hand += (pace - s.hand) * (1 - Math.exp(-14 * delta))
    s.x = pointer.x
    s.y = pointer.y
    const near = u > 1.3 && u < 9.1
    s.gone = near ? 0 : s.gone + delta
    const audio = awake(), on = !isMuted()
    if (near && on && audio) sound.current ??= new CaseSound(audio, output(audio), { yard: YARD.map((spot) => spot[4]), talk: TALK })
    if (!sound.current) return
    if (s.gone > 5) {
      sound.current.stop()
      sound.current = null
      return
    }
    sound.current.follow({
      u,
      speed: still ? 0 : ride.speed,
      tipX: ride.tip.x,
      tipZ: ride.tip.z,
      drawn: ride.drawn,
      eyeZ: camera.position.z,
      train: ride.headlight.x,
      night: phones.night,
      held: phones.held,
      idle: s.idle,
      hand: s.hand,
      handX: pointer.x,
      handY: pointer.y,
      quote: scroll.quote,
      letters: ride.letters,
      form: wall.form,
      beads: ride.beads,
      on,
    })
  })
  return null
}
