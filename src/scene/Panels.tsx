import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { RoundedBox } from '@react-three/drei'
import { CanvasTexture, Group, MathUtils, SRGBColorSpace } from 'three'
import { ride } from './ride'

type Kind = 'phone' | 'page' | 'card' | 'nav' | 'side' | 'feature'
type Triple = [number, number, number]

const ACCENT = '#59b8ff'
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
  const m = kind === 'nav' ? 0.3 : 0.2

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
  const button = (x: number, y: number, bw: number, bh: number, filled: boolean) => {
    c.globalAlpha = filled ? 1 : 0.6
    c.fillStyle = c.strokeStyle = filled ? ACCENT : '#ffffff'
    box(x, y, bw, bh, bh / 2)
    if (filled) c.fill()
    else c.stroke()
  }
  const dot = (x: number, y: number, r: number, alpha: number) => {
    c.globalAlpha = alpha
    c.fillStyle = '#ffffff'
    c.beginPath()
    c.arc(x, y, r, 0, Math.PI * 2)
    c.fill()
  }

  // The bright rim of the glass.
  c.globalAlpha = 0.75
  c.strokeStyle = '#ffffff'
  box(0.02, 0.02, w - 0.04, h - 0.04, 0.09)
  c.stroke()

  if (kind === 'nav') {
    dot(m + 0.08, h / 2, 0.09, 0.95)
    text(m + 0.34, h / 2 - 0.02, 0.9, 0.04, 0.8)
    for (let i = 0; i < 4; i++) text(w - 4.4 + i * 0.75, h / 2 - 0.014, 0.42)
    button(w - m - 0.95, h / 2 - 0.15, 0.95, 0.3, false)
  } else if (kind === 'side') {
    text(m, 0.32, 0.6, 0.028, 0.3)
    for (let i = 0; i < 7; i++) {
      const y = 0.72 + i * 0.44
      if (i === 1) {
        c.globalAlpha = 0.14
        c.fillStyle = ACCENT
        box(m - 0.08, y - 0.15, w - m * 2 + 0.16, 0.32, 0.07)
        c.fill()
      }
      dot(m + 0.06, y + 0.014, 0.045, i === 1 ? 1 : 0.4)
      text(m + 0.26, y, [1.1, 0.8, 1.25, 0.7, 1, 0.9, 0.6][i], 0.028, i === 1 ? 0.95 : 0.42)
    }
    dot(m + 0.12, h - 0.38, 0.12, 0.3)
    text(m + 0.36, h - 0.4, 0.8)
  } else if (kind === 'feature') {
    text(0.4, 0.5, 0.7, 0.028, 0.45)
    text(0.4, 0.85, 3.1, 0.11, 0.95)
    text(0.4, 1.12, 2.3, 0.11, 0.95)
    text(0.4, 1.52, 2.7)
    text(0.4, 1.66, 2.4)
    button(0.4, 2.1, 1.15, 0.36, true)
    button(1.7, 2.1, 1.05, 0.36, false)
    image(w * 0.52, 0.24, w * 0.48 - 0.24, h - 0.48)
  } else {
    const imageHeight = h * (kind === 'phone' ? 0.46 : 0.54)
    image(m, m, w - m * 2, imageHeight)
    const top = m + imageHeight + 0.2
    text(m, top, (w - m * 2) * 0.62, 0.06, 0.92)
    text(m, top + 0.18, (w - m * 2) * 0.88)
    text(m, top + 0.28, (w - m * 2) * 0.7)
    if (kind === 'phone') button(m, h - m - 0.26, w - m * 2, 0.26, false)
    if (kind === 'page') button(w - m - 0.7, h - m - 0.22, 0.7, 0.22, false)
  }

  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

function Panel({ kind, w, h }: { kind: Kind; w: number; h: number }) {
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

// Loose wireframes drifting around the line, before anything is organised.
const LOOSE: { kind: Kind; size: [number, number]; at: Triple; turn: Triple }[] = [
  { kind: 'page', size: [3.6, 2.4], at: [-5, 2, -1.5], turn: [0.18, 0.62, -0.1] },
  { kind: 'phone', size: [1.5, 3], at: [3.7, 1.7, 0.2], turn: [-0.12, -0.6, 0.12] },
  { kind: 'card', size: [2, 2.3], at: [5.4, -1.7, -2.5], turn: [0.2, -0.7, -0.14] },
  { kind: 'page', size: [4.2, 2.8], at: [2.4, 4.9, -7], turn: [0.35, -0.3, 0.08] },
  { kind: 'phone', size: [1.4, 2.8], at: [-8.4, -0.6, -5], turn: [0.1, 0.8, 0.16] },
  { kind: 'card', size: [1.9, 2.1], at: [-2.9, -1.2, -4], turn: [-0.25, 0.5, 0.2] },
  // Close to the lens, so they fall out of focus.
  { kind: 'page', size: [2.6, 1.8], at: [-4.3, 2.5, 6.2], turn: [0.3, 0.7, -0.35] },
  { kind: 'card', size: [1.7, 1.9], at: [3.9, -2.3, 5.8], turn: [-0.3, -0.6, 0.4] },
  { kind: 'page', size: [3.4, 2.3], at: [4, -6.6, -3], turn: [-0.4, -0.5, 0.14] },
  { kind: 'phone', size: [1.5, 3], at: [-4.2, -10, -2], turn: [0.25, 0.6, -0.3] },
  { kind: 'card', size: [2, 2.3], at: [4.8, -14, -4], turn: [0.2, -0.8, 0.25] },
  { kind: 'page', size: [4, 2.7], at: [-6, -16.5, -9], turn: [0.1, 0.7, 0.18] },
  { kind: 'card', size: [1.9, 2.1], at: [3.6, -21, -11], turn: [-0.25, -0.6, -0.25] },
  { kind: 'phone', size: [1.5, 3], at: [2.6, -16.5, -19], turn: [0.2, -0.7, 0.2] },
]

function LoosePanels({ still }: { still: boolean }) {
  const group = useRef<Group>(null)
  const lean = useRef({ x: 0, y: 0 })
  useFrame(({ clock, pointer }, delta) => {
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

// The same kind of pieces, which fly together into one interface.
const BLOCKS: { kind: Kind; size: [number, number]; at: Triple; from: Triple; spin: Triple }[] = [
  { kind: 'nav', size: [12, 0.8], at: [0, 3.25, 0], from: [3, 7, 6], spin: [1.1, 0.5, 0.4] },
  { kind: 'side', size: [2.4, 5.7], at: [-4.8, -0.15, 0.25], from: [-8, 3, 5], spin: [0.3, 1.5, -0.6] },
  { kind: 'feature', size: [9.4, 3], at: [1.3, 1.2, 0.5], from: [5, 2, 9], spin: [-0.9, -0.8, 0.5] },
  { kind: 'card', size: [3, 2.5], at: [-1.9, -1.75, 0.8], from: [-5, -3, 8], spin: [1.2, 0.7, 0.9] },
  { kind: 'card', size: [3, 2.5], at: [1.3, -1.75, 0.8], from: [2, -4, 10], spin: [-1, 0.9, -0.8] },
  { kind: 'card', size: [3, 2.5], at: [4.5, -1.75, 0.8], from: [9, -1, 5], spin: [0.6, -1.6, 0.7] },
]

function Interface({ still }: { still: boolean }) {
  const group = useRef<Group>(null)
  useFrame(({ clock }) => {
    if (!group.current) return
    if (!still) group.current.position.y = -20.3 + Math.sin(clock.elapsedTime * 0.5) * 0.12
    group.current.children.forEach((block, i) => {
      const { at, from, spin } = BLOCKS[i]
      const start = 0.62 + i * 0.03
      const apart = 1 - MathUtils.smootherstep(ride.progress, start, start + 0.22)
      block.position.set(at[0] + from[0] * apart, at[1] + from[1] * apart, at[2] + from[2] * apart)
      block.rotation.set(spin[0] * apart, spin[1] * apart, spin[2] * apart)
    })
  })
  return (
    <group ref={group} position={[1.9, -20.3, -46]} rotation={[0, -0.3, 0]}>
      {BLOCKS.map(({ kind, size }, i) => (
        <group key={i}>
          <Panel kind={kind} w={size[0]} h={size[1]} />
        </group>
      ))}
    </group>
  )
}

export function Panels({ still }: { still: boolean }) {
  return (
    <>
      <LoosePanels still={still} />
      <Interface still={still} />
    </>
  )
}
