import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { RoundedBox } from '@react-three/drei'
import { ride } from './ride'
import { CanvasTexture, Group, MathUtils, SRGBColorSpace } from 'three'

type Kind = 'phone' | 'page' | 'card'
type Triple = [number, number, number]

const PIXELS_PER_UNIT = 240

/** Draws a fine-lined wireframe. These are abstract shapes, not real projects. */
function drawWireframe(kind: Kind, w: number, h: number) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(w * PIXELS_PER_UNIT)
  canvas.height = Math.round(h * PIXELS_PER_UNIT)
  const c = canvas.getContext('2d')!
  // From here on, one drawing unit is one 3D unit, so lines match on every panel.
  c.scale(PIXELS_PER_UNIT, PIXELS_PER_UNIT)
  c.lineWidth = 0.012
  const m = 0.2

  const box = (x: number, y: number, bw: number, bh: number, r: number) => {
    c.beginPath()
    c.roundRect(x, y, bw, bh, r)
  }
  const text = (x: number, y: number, length: number, thick = 0.028, alpha = 0.45) => {
    c.globalAlpha = alpha
    c.fillStyle = '#ffffff'
    box(x, y, length, thick, thick / 2)
    c.fill()
  }
  const image = (x: number, y: number, bw: number, bh: number) => {
    const fade = c.createLinearGradient(x, y, x + bw, y + bh)
    fade.addColorStop(0, 'rgb(255 255 255 / 0.13)')
    fade.addColorStop(1, 'rgb(255 255 255 / 0.01)')
    c.globalAlpha = 1
    c.fillStyle = fade
    box(x, y, bw, bh, 0.06)
    c.fill()
    c.save()
    c.clip()
    c.strokeStyle = '#ffffff'
    c.globalAlpha = 0.22
    c.beginPath()
    c.moveTo(x, y)
    c.lineTo(x + bw, y + bh)
    c.moveTo(x + bw, y)
    c.lineTo(x, y + bh)
    c.stroke()
    c.restore()
    c.globalAlpha = 0.5
    box(x, y, bw, bh, 0.06)
    c.stroke()
  }
  const button = (x: number, y: number, bw: number, bh: number) => {
    c.globalAlpha = 0.6
    c.strokeStyle = '#ffffff'
    box(x, y, bw, bh, bh / 2)
    c.stroke()
  }

  // The bright rim of the glass.
  c.globalAlpha = 0.75
  c.strokeStyle = '#ffffff'
  box(0.02, 0.02, w - 0.04, h - 0.04, 0.09)
  c.stroke()

  const imageHeight = h * (kind === 'phone' ? 0.46 : 0.54)
  image(m, m, w - m * 2, imageHeight)
  const top = m + imageHeight + 0.2
  text(m, top, (w - m * 2) * 0.62, 0.06, 0.92)
  text(m, top + 0.18, (w - m * 2) * 0.88)
  text(m, top + 0.28, (w - m * 2) * 0.7)
  if (kind === 'phone') button(m, h - m - 0.26, w - m * 2, 0.26)
  if (kind === 'page') button(w - m - 0.7, h - m - 0.22, 0.7, 0.22)

  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

export function Panel({ kind, w, h }: { kind: Kind; w: number; h: number }) {
  const texture = useMemo(() => drawWireframe(kind, w, h), [kind, w, h])
  return (
    <>
      <RoundedBox args={[w, h, 0.07]} radius={0.034} smoothness={4}>
        <meshStandardMaterial
          color="#10141f"
          roughness={0.5}
          metalness={0.45}
          envMapIntensity={0.9}
          transparent
          opacity={0.86}
        />
      </RoundedBox>
      <mesh position-z={0.037}>
        <planeGeometry args={[w, h]} />
        <meshBasicMaterial map={texture} transparent depthWrite={false} />
      </mesh>
    </>
  )
}

// Loose wireframes behind the canvas, passing by during the dive.
const LOOSE: { kind: Kind; size: [number, number]; at: Triple; turn: Triple }[] = [
  { kind: 'card', size: [2, 2.3], at: [6, -5, -22], turn: [0.2, -0.8, 0.25] },
  { kind: 'page', size: [4, 2.7], at: [-6.5, -4, -29], turn: [0.1, 0.7, 0.18] },
  { kind: 'card', size: [1.9, 2.1], at: [5.5, -13, -41], turn: [-0.25, -0.6, -0.25] },
  { kind: 'phone', size: [1.5, 3], at: [-7.5, -9, -48], turn: [0.2, 0.7, 0.2] },
]

function LoosePanels({ still }: { still: boolean }) {
  const group = useRef<Group>(null)
  const lean = useRef({ x: 0, y: 0 })
  useFrame(({ clock, pointer }, delta) => {
    if (group.current) group.current.visible = ride.u > 0.15
    if (still) return
    const time = clock.elapsedTime
    const dt = Math.min(delta, 0.05)
    // The glass turns slightly towards the mouse, which slides the reflections.
    lean.current.x = MathUtils.damp(lean.current.x, -pointer.y * 0.16, 2, dt)
    lean.current.y = MathUtils.damp(lean.current.y, pointer.x * 0.22, 2, dt)
    group.current?.children.forEach((panel, i) => {
      const { at, turn } = LOOSE[i]
      panel.position.y = at[1] + Math.sin(time * 0.3 + i * 1.7) * 0.16
      panel.rotation.x = turn[0] + lean.current.x + Math.sin(time * 0.2 + i) * 0.07
      panel.rotation.y = turn[1] + lean.current.y + Math.cos(time * 0.17 + i * 2) * 0.09
    })
  })
  return (
    <group ref={group}>
      {LOOSE.map(({ kind, size, at, turn }, i) => (
        <group key={i} position={at} rotation={turn}>
          <Panel kind={kind} w={size[0]} h={size[1]} />
        </group>
      ))}
    </group>
  )
}

export function Panels({ still }: { still: boolean }) {
  return <LoosePanels still={still} />
}
