import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { ExtrudeGeometry, MathUtils, MeshStandardMaterial, Shape } from 'three'
import { CLIENTS, CONTACT, LOGO, QUOTE_GAP, VOICES } from '../journey'
import { ride } from './ride'
import { Chapter, Glow } from './screens'
import { SoundField } from './SoundField'

/** The room around the quotes. The quotes themselves are on the page: see LivingQuote. */
export function Voices({ still, light }: { still: boolean; light: boolean }) {
  return (
    <Chapter index={VOICES} before={0.04} after={0.08}>
      <Glow at={[0.6, -20, -612]} size={[70, 40]} follow={() => ride.quote * QUOTE_GAP} color="#1f5fc4" strength={0.32} show={[6.95, 7.08]} />
      <SoundField still={still} light={light} />
    </Chapter>
  )
}

/** The logos themselves are links on the page. Here is only the light behind them. */
export function Clients() {
  return (
    <Chapter index={CLIENTS} before={0.04} after={0.06}>
      <Glow at={[0, -2, -684]} size={[84, 40]} color="#2450c8" strength={0.42} show={[8, 8.3]} />
    </Chapter>
  )
}

/** The line draws Alican's logo, and then the logo fills with light. */
export function Contact() {
  const { geometry, material } = useMemo(() => {
    const shape = new Shape()
    LOGO.slice(0, -1).forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)))
    shape.closePath()
    return {
      geometry: new ExtrudeGeometry(shape, { depth: 0.7, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }).translate(0, 0, -720.8),
      material: new MeshStandardMaterial({ color: '#dfe8ff', emissive: '#86a8ff', emissiveIntensity: 0, roughness: 0.18, metalness: 0.85, envMapIntensity: 2.2, transparent: true, opacity: 0 }),
    }
  }, [])
  useFrame(() => {
    const fill = MathUtils.smoothstep(ride.u, CONTACT + 0.66, CONTACT + 0.86)
    material.opacity = MathUtils.smoothstep(ride.u, CONTACT + 0.1, CONTACT + 0.25) * 0.12 + fill * 0.88
    material.emissiveIntensity = fill * 0.6 + 1.6 * fill * (1 - fill)
  })
  return (
    <Chapter index={CONTACT} before={0.05} after={1}>
      <Glow at={[5.4, 17.6, -730]} size={[46, 34]} color="#3f6bff" strength={0.7} />
      <mesh geometry={geometry} material={material} />
    </Chapter>
  )
}
