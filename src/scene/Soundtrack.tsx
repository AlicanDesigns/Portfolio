import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { CaseSound } from '../caseSound'
import { phones } from '../phones'
import { awake, isMuted, output } from '../sound'
import { FRETS } from './Apollo'
import { TALK } from './Chat'
import { ride } from './ride'
import { YARD } from './ShopMap'

/** Tells the sound of the case studies what the scene is doing. It draws nothing. */
export function Soundtrack({ still }: { still: boolean }) {
  const sound = useRef<CaseSound | null>(null)
  const state = useRef({ idle: 0, gone: 0 })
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
  useFrame(({ camera }, delta) => {
    const s = state.current, { u } = ride
    s.idle += delta
    const near = u > 1.3 && u < 7.1
    s.gone = near ? 0 : s.gone + delta
    const audio = awake(), on = !isMuted()
    if (near && on && audio) sound.current ??= new CaseSound(audio, output(audio), { yard: YARD.map((spot) => spot[4]), talk: TALK, frets: FRETS })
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
      on,
    })
  })
  return null
}
