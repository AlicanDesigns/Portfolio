import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Billboard } from '@react-three/drei'
import { CanvasTexture, ExtrudeGeometry, Group, MathUtils, MeshBasicMaterial, MeshStandardMaterial, Shape, SRGBColorSpace } from 'three'
import { QUOTES } from '../content'
import { CONTACT, LOGO, PEOPLE, PEOPLE_GAP, scroll, VOICES } from '../journey'
import { ride } from './ride'
import { Chapter, Glow } from './screens'

function initials(name: string) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const g = canvas.getContext('2d')!
  const parts = name.split(' ')
  g.fillStyle = '#fff'
  g.font = '300 104px "Hanken Grotesk Variable", system-ui, sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(parts[0][0] + parts[parts.length - 1][0], 128, 136)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

/** One person on the line: a glass disc with initials that lights up for their quote. */
function Person({ index, still }: { index: number; still: boolean }) {
  const texture = useMemo(() => initials(QUOTES[index].name), [index])
  const group = useRef<Group>(null)
  const rings = useRef<Group>(null)
  const letters = useRef<MeshBasicMaterial>(null)
  const ring = useRef<MeshBasicMaterial>(null)
  const active = useRef(0)
  useFrame(({ clock }, delta) => {
    if (!group.current || !rings.current || !letters.current || !ring.current) return
    const on = scroll.quote === index && ride.u > VOICES + 0.03 && ride.u < VOICES + 0.9
    active.current = MathUtils.damp(active.current, on ? 1 : 0, 5, Math.min(delta, 0.05))
    const a = active.current
    group.current.scale.setScalar(0.75 + a * 0.45)
    letters.current.color.setScalar(0.28 + a * 0.72)
    ring.current.color.setRGB(0.12 + a * 0.5, 0.24 + a * 1.6, 0.42 + a * 3.4)
    rings.current.children.forEach((child, i) => {
      if (!still) child.rotation.set(Math.sin(clock.elapsedTime * 0.3 + i) * 0.7, clock.elapsedTime * (0.25 + i * 0.13), i)
      child.scale.setScalar(0.6 + a * 0.4)
    })
  })
  return (
    <group
      ref={group}
      position={PEOPLE[index]}
      onClick={(event) => {
        if (Math.floor(ride.u) !== VOICES || (event.nativeEvent.target as HTMLElement).closest('a, button, dialog')) return
        event.stopPropagation()
        window.dispatchEvent(new CustomEvent('quote', { detail: index }))
      }}
      onPointerOver={() => (document.body.style.cursor = Math.floor(ride.u) === VOICES ? 'pointer' : '')}
      onPointerOut={() => (document.body.style.cursor = '')}
    >
      <Billboard>
        <mesh position-z={0.3}>
          <circleGeometry args={[1.5, 64]} />
          <meshStandardMaterial color="#070c18" roughness={0.2} metalness={0.7} transparent opacity={0.88} />
        </mesh>
        <mesh position-z={0.32}>
          <ringGeometry args={[1.47, 1.52, 96]} />
          <meshBasicMaterial ref={ring} />
        </mesh>
        <mesh position-z={0.34}>
          <planeGeometry args={[2.6, 2.6]} />
          <meshBasicMaterial ref={letters} map={texture} transparent depthWrite={false} />
        </mesh>
      </Billboard>
      <group ref={rings}>
        {[2.1, 2.6].map((r) => (
          <mesh key={r}>
            <torusGeometry args={[r, 0.008, 6, 120]} />
            <meshBasicMaterial color="#4c82c4" />
          </mesh>
        ))}
      </group>
    </group>
  )
}

export function Voices({ still }: { still: boolean }) {
  return (
    <Chapter index={VOICES} before={0.04} after={0.08}>
      <Glow at={[4, -19, -612]} size={[64, 40]} follow={() => ride.quote * PEOPLE_GAP} color="#1f5fc4" strength={0.5} show={[6.95, 7.08]} />
      {QUOTES.map((quote, i) => (
        <Person key={quote.name} index={i} still={still} />
      ))}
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
      geometry: new ExtrudeGeometry(shape, { depth: 0.7, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }).translate(0, 0, -640.8),
      material: new MeshStandardMaterial({ color: '#dfe8ff', emissive: '#86a8ff', emissiveIntensity: 0, roughness: 0.18, metalness: 0.85, envMapIntensity: 2.2, transparent: true, opacity: 0 }),
    }
  }, [])
  useFrame(() => {
    const fill = MathUtils.smoothstep(ride.u, 8.66, 8.86)
    material.opacity = MathUtils.smoothstep(ride.u, 8.1, 8.25) * 0.12 + fill * 0.88
    material.emissiveIntensity = fill * 0.6 + 1.6 * fill * (1 - fill)
  })
  return (
    <Chapter index={CONTACT} before={0.05} after={1}>
      <Glow at={[5.4, 17.6, -650]} size={[46, 34]} color="#3f6bff" strength={0.7} />
      <mesh geometry={geometry} material={material} />
    </Chapter>
  )
}
