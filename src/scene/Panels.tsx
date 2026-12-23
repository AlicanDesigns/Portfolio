import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { RoundedBox } from '@react-three/drei'
import { CanvasTexture, Group, MathUtils, SRGBColorSpace } from 'three'
import { ride } from './ride'

type Kind = 'phone' | 'page' | 'card' | 'nav' | 'side' | 'feature'
type Triple = [number, number, number]

/** Draws a simple wireframe. These are abstract shapes, not real projects. */
function drawWireframe(kind: Kind, w: number, h: number) {
  const scale = 512 / Math.max(w, h)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(w * scale)
  canvas.height = Math.round(h * scale)
  const c = canvas.getContext('2d')!
  const [W, H] = [canvas.width, canvas.height]
  const m = Math.min(W, H) * 0.1
  c.strokeStyle = c.fillStyle = '#ffffff'
  c.lineWidth = 3

  const bar = (x: number, y: number, bw: number, bh: number, alpha = 0.6) => {
    c.globalAlpha = alpha
    c.beginPath()
    c.roundRect(x, y, bw, bh, Math.min(bh / 2, 10))
    c.fill()
  }
  const image = (x: number, y: number, bw: number, bh: number) => {
    c.globalAlpha = 0.7
    c.strokeRect(x, y, bw, bh)
    c.beginPath()
    c.moveTo(x, y)
    c.lineTo(x + bw, y + bh)
    c.moveTo(x + bw, y)
    c.lineTo(x, y + bh)
    c.stroke()
  }

  if (kind === 'nav') {
    bar(m * 2, H * 0.36, H * 0.28, H * 0.28, 0.95)
    for (let i = 0; i < 3; i++) bar(W * (0.62 + i * 0.12), H * 0.42, W * 0.08, H * 0.16)
  } else if (kind === 'side') {
    for (let i = 0; i < 6; i++) bar(m * 1.5, m * 2 + i * H * 0.13, W * (i % 2 ? 0.5 : 0.66), 14, i ? 0.45 : 0.95)
  } else if (kind === 'feature') {
    bar(m, H * 0.16, W * 0.4, H * 0.11, 0.95)
    bar(m, H * 0.32, W * 0.3, H * 0.11, 0.95)
    bar(m, H * 0.52, W * 0.34, H * 0.05, 0.45)
    bar(m, H * 0.7, W * 0.15, H * 0.15, 0.8)
    image(W * 0.56, m, W * 0.44 - m, H - m * 2)
  } else {
    const imageHeight = H * (kind === 'phone' ? 0.42 : 0.5)
    image(m, m, W - m * 2, imageHeight)
    bar(m, m * 2 + imageHeight, W * 0.6, 20, 0.95)
    bar(m, m * 2 + imageHeight + 40, W * 0.75, 11, 0.45)
    bar(m, m * 2 + imageHeight + 64, W * 0.5, 11, 0.45)
    if (kind === 'phone') bar(m, H - m * 2.4, W - m * 2, m * 1.3, 0.8)
  }

  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

function Panel({ kind, w, h }: { kind: Kind; w: number; h: number }) {
  const texture = useMemo(() => drawWireframe(kind, w, h), [kind, w, h])
  return (
    <>
      <RoundedBox args={[w, h, 0.14]} radius={0.06} smoothness={3}>
        <meshStandardMaterial color="#59607c" roughness={0.38} metalness={0.35} />
      </RoundedBox>
      <mesh position-z={0.075}>
        <planeGeometry args={[w, h]} />
        <meshBasicMaterial map={texture} transparent opacity={0.72} depthWrite={false} />
      </mesh>
    </>
  )
}

// Loose wireframes drifting around the line, before anything is organised.
const LOOSE: { kind: Kind; size: [number, number]; at: Triple; turn: Triple }[] = [
  { kind: 'page', size: [3.4, 2.3], at: [-5.6, 2.6, -2], turn: [0.25, 0.6, -0.2] },
  { kind: 'phone', size: [1.4, 2.8], at: [4.2, 2.3, 0.5], turn: [-0.2, -0.55, 0.28] },
  { kind: 'card', size: [2, 2.2], at: [6.9, -1.4, -2.5], turn: [0.35, -0.5, -0.3] },
  { kind: 'page', size: [4.2, 2.8], at: [2.8, 5.2, -8], turn: [0.4, -0.2, 0.15] },
  { kind: 'phone', size: [1.3, 2.6], at: [-8.6, -1, -5], turn: [0.1, 0.8, 0.35] },
  { kind: 'card', size: [1.8, 2], at: [-3.4, -1.3, -5], turn: [-0.4, 0.4, 0.5] },
  { kind: 'page', size: [3.4, 2.3], at: [3.8, -5.6, -3], turn: [-0.5, -0.4, 0.2] },
  { kind: 'phone', size: [1.4, 2.8], at: [-4.4, -10, -2], turn: [0.3, 0.5, -0.5] },
  { kind: 'card', size: [2, 2.2], at: [5, -14, -4], turn: [0.2, -0.7, 0.4] },
  { kind: 'page', size: [4, 2.7], at: [-6, -16.5, -9], turn: [0.1, 0.6, 0.3] },
  { kind: 'card', size: [1.8, 2], at: [3.6, -21, -11], turn: [-0.3, -0.5, -0.4] },
  { kind: 'phone', size: [1.4, 2.8], at: [2.6, -16.5, -19], turn: [0.2, -0.6, 0.3] },
]

function LoosePanels({ still }: { still: boolean }) {
  const group = useRef<Group>(null)
  useFrame(({ clock }) => {
    if (still) return
    const time = clock.elapsedTime
    group.current?.children.forEach((panel, i) => {
      const { at, turn } = LOOSE[i]
      panel.position.y = at[1] + Math.sin(time * 0.4 + i * 1.7) * 0.22
      panel.rotation.x = turn[0] + Math.sin(time * 0.27 + i) * 0.1
      panel.rotation.y = turn[1] + Math.cos(time * 0.23 + i * 2) * 0.13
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
  { kind: 'nav', size: [12, 0.9], at: [0, 3.2, 0], from: [3, 7, 6], spin: [1.1, 0.5, 0.4] },
  { kind: 'side', size: [2.4, 5.6], at: [-4.8, -0.2, 0], from: [-8, 3, 5], spin: [0.3, 1.5, -0.6] },
  { kind: 'feature', size: [9.4, 3], at: [1.3, 1.1, 0], from: [5, 2, 9], spin: [-0.9, -0.8, 0.5] },
  { kind: 'card', size: [3, 2.4], at: [-1.9, -1.8, 0], from: [-5, -3, 8], spin: [1.2, 0.7, 0.9] },
  { kind: 'card', size: [3, 2.4], at: [1.3, -1.8, 0], from: [2, -4, 10], spin: [-1, 0.9, -0.8] },
  { kind: 'card', size: [3, 2.4], at: [4.5, -1.8, 0], from: [9, -1, 5], spin: [0.6, -1.6, 0.7] },
]

function Interface() {
  const group = useRef<Group>(null)
  useFrame(() => {
    group.current?.children.forEach((block, i) => {
      const { at, from, spin } = BLOCKS[i]
      const start = 0.6 + i * 0.03
      const apart = 1 - MathUtils.smootherstep(ride.progress, start, start + 0.22)
      block.position.set(at[0] + from[0] * apart, at[1] + from[1] * apart, at[2] + from[2] * apart)
      block.rotation.set(spin[0] * apart, spin[1] * apart, spin[2] * apart)
    })
  })
  return (
    <group ref={group} position={[1.9, -20.5, -46]} rotation={[0, -0.24, 0]}>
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
      <Interface />
    </>
  )
}
