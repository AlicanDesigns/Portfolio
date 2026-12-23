import { useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, InstancedMesh, MathUtils, Object3D, Shape, ShaderMaterial } from 'three'
import { PGE, POLES } from '../journey'
import { fogUniforms } from './Atmosphere'
import { Blueprint } from './Blueprint'
import { ride } from './ride'
import { Chapter, Float, Screen } from './screens'

// PGE: the line becomes the power line. As the current passes, the town below
// lights up, night falls, and the app switches to dark mode.

const GROUND = -27.5

/** The same "random" numbers every time, so the town never changes. */
function random(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
}

const HOUSES = (() => {
  const next = random(7)
  return Array.from({ length: 170 }, () => {
    const depth = next()
    return {
      x: -46 + next() * 100,
      z: -113 - depth * 36,
      w: 1 + next() * 1.4,
      h: 0.9 + next() ** 3 * 3.4,
      d: 1 + next(),
      seed: next(),
    }
  }).filter((h) => !POLES.some((pole) => Math.abs(pole[0] - h.x) < 1.6 && Math.abs(pole[2] - h.z) < 2))
})()

const lightVertex = /* glsl */ `
  attribute float aSeed;
  uniform float uTipX;
  uniform float uTime;
  uniform float uScale;
  varying float vOn;
  varying float vSeed;
  void main() {
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    float since = uTipX - position.x - aSeed * 5.0;
    float flicker = step(0.35, fract(sin(floor(since * 5.0) * 12.9 + aSeed * 78.0) * 43758.5));
    vOn = smoothstep(0.0, 0.6, since) * mix(flicker, 1.0, smoothstep(1.0, 3.5, since));
    vSeed = aSeed;
    gl_PointSize = 0.34 * uScale / -view.z;
    gl_Position = projectionMatrix * view;
  }
`
const lightFragment = /* glsl */ `
  varying float vOn;
  varying float vSeed;
  void main() {
    vec2 p = abs(gl_PointCoord - 0.5);
    float pane = (1.0 - smoothstep(0.13, 0.17, p.x)) * (1.0 - smoothstep(0.17, 0.21, p.y));
    float glow = exp(-dot(p, p) * 26.0) * 0.22;
    vec3 warm = mix(vec3(3.4, 1.7, 0.6), vec3(2.6, 2.1, 1.3), vSeed);
    gl_FragColor = vec4(warm * (pane + glow) * vOn, 1.0);
  }
`

function Town() {
  const houses = useRef<InstancedMesh>(null)
  const { positions, seeds } = useMemo(() => {
    const next = random(23)
    const positions: number[] = []
    const seeds: number[] = []
    for (const h of HOUSES) {
      const floors = Math.max(1, Math.floor(h.h / 0.8))
      for (let floor = 0; floor < floors; floor++)
        for (const side of [-0.27, 0.27]) {
          if (next() < 0.22) continue
          positions.push(h.x + side * h.w, GROUND + 0.5 + floor * 0.8, h.z + h.d / 2 + 0.04)
          seeds.push(next())
        }
    }
    return { positions: new Float32Array(positions), seeds: new Float32Array(seeds) }
  }, [])
  const material = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: { uTipX: { value: -100 }, uTime: { value: 0 }, uScale: { value: 900 } },
        vertexShader: lightVertex,
        fragmentShader: lightFragment,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    [],
  )

  useLayoutEffect(() => {
    const dummy = new Object3D()
    HOUSES.forEach((h, i) => {
      dummy.position.set(h.x, GROUND + h.h / 2, h.z)
      dummy.scale.set(h.w, h.h, h.d)
      dummy.updateMatrix()
      houses.current?.setMatrixAt(i, dummy.matrix)
    })
    if (houses.current) houses.current.instanceMatrix.needsUpdate = true
  }, [])

  useFrame(({ gl, size }) => {
    if (Math.abs(ride.u - 2.5) > 1) return
    // Before and after this chapter the line is elsewhere, so its position means nothing here.
    material.uniforms.uTipX.value = ride.u > 2.66 ? 100 : ride.u < 1.9 ? -100 : ride.tip.x
    material.uniforms.uScale.value = size.height * gl.getPixelRatio()
  })

  return (
    <>
      <instancedMesh ref={houses} args={[undefined, undefined, HOUSES.length]} frustumCulled={false}>
        <boxGeometry />
        <meshStandardMaterial color="#0c1420" roughness={0.8} />
      </instancedMesh>
      <points material={material} frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[positions, 3]} />
          <bufferAttribute attach="attributes-aSeed" args={[seeds, 1]} />
        </bufferGeometry>
      </points>
    </>
  )
}

/** Layers of hills, paler with distance, like the mountains on the app's welcome screen. */
function Ridges() {
  const layers = useMemo(
    () =>
      [
        { z: -150, height: 7, color: '#071a29', seed: 1 },
        { z: -162, height: 13, color: '#0b2a3f', seed: 4 },
        { z: -174, height: 21, color: '#113a55', seed: 9 },
      ].map((layer) => {
        const shape = new Shape()
        shape.moveTo(-110, -20)
        for (let x = -110; x <= 110; x += 1.5) {
          const s = layer.seed
          const rise = 0.5 + 0.24 * Math.sin(x * 0.06 + s) + 0.16 * Math.sin(x * 0.13 + s * 3) + 0.05 * Math.sin(x * 0.5 + s * 5) + 0.03 * Math.sin(x * 1.3 + s)
          // One tall, snow-capped peak on the far layer.
          const peak = layer.seed === 9 ? Math.max(0, 1 - Math.abs(x + 24) / 22) * 0.75 : 0
          shape.lineTo(x, (rise + peak) * layer.height)
        }
        shape.lineTo(110, -20)
        return { ...layer, shape }
      }),
    [],
  )
  return (
    <>
      {layers.map(({ z, color, shape }) => (
        <mesh key={z} position={[0, GROUND, z]}>
          <shapeGeometry args={[shape]} />
          <shaderMaterial
            uniforms={{ uColor: { value: new Float32Array(hex(color)) }, ...fogUniforms }}
            vertexShader={`varying float vY; void main() { vY = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`}
            fragmentShader={`uniform vec3 uColor; uniform vec3 uFogColor; varying float vY;
              void main() { vec3 c = mix(uFogColor * 0.7, uColor, smoothstep(0.0, 14.0, vY)); c += vec3(0.1, 0.17, 0.24) * smoothstep(20.0, 27.0, vY); gl_FragColor = vec4(c, 1.0); }`}
          />
        </mesh>
      ))}
    </>
  )
}
const hex = (color: string) => [1, 3, 5].map((i) => (parseInt(color.slice(i, i + 2), 16) / 255) ** 2.2)

function Pole({ at }: { at: [number, number, number] }) {
  const height = at[1] - GROUND
  return (
    <group position={at}>
      <mesh position-y={-height / 2 - 0.25}>
        <cylinderGeometry args={[0.14, 0.22, height, 8]} />
        <meshStandardMaterial color="#1d1712" roughness={0.9} />
      </mesh>
      {[-0.55, -1.5].map((y, i) => (
        <mesh key={y} position-y={y} rotation-y={0.35}>
          <boxGeometry args={[0.16, 0.16, 4 - i]} />
          <meshStandardMaterial color="#1d1712" roughness={0.9} />
        </mesh>
      ))}
      {[-1.7, 0, 1.7].map((z) => (
        <mesh key={z} position={[z * 0.34, z ? -0.3 : -0.2, z]}>
          <cylinderGeometry args={[0.09, 0.13, 0.36, 10]} />
          <meshStandardMaterial color="#9fb6c4" roughness={0.15} metalness={0.4} />
        </mesh>
      ))}
    </group>
  )
}

const PHONES = [
  { names: ['pge-home-light', 'pge-home-dark'], x: 1.35, y: -17.7, z: -104.5, turn: 0.2, show: 1.8 },
  { names: ['pge-outage-light', 'pge-outage-dark'], x: 5.15, y: -17.2, z: -106, turn: 0.02, show: 1.86 },
  { names: ['pge-bill-light', 'pge-bill-dark'], x: 8.9, y: -17.7, z: -104.8, turn: -0.18, show: 1.92 },
]

export function Pge({ still }: { still: boolean }) {
  return (
    <>
    <Chapter index={PGE} before={1.45} after={0.05}>
      <mesh position={[0, GROUND, -130]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[240, 90]} />
        <meshStandardMaterial color="#060c14" roughness={0.95} />
      </mesh>
      <Ridges />
      <Town />
      {POLES.map((pole) => (
        <Pole key={pole[0]} at={pole} />
      ))}
    </Chapter>
    {/* These are there from the start, as the sheets of glass in the hero. */}
    <Chapter index={PGE} before={9} after={0.05}>
      {PHONES.map(({ names, x, y, z, turn, show }, i) => (
        <Float key={x} at={[x, y, z]} turn={[0, turn, 0]} seed={i} still={still}>
          <Screen
            names={names}
            width={3.3}
            height={7.15}
            radius={0.46}
            ink={[0.4, 0]}
            phone
            grow={false}
            project="pge"
            chapter={PGE}
            show={show}
            step={() => MathUtils.smoothstep(ride.u, 2.42 + i * 0.05, 2.54 + i * 0.05)}
          />
          <Blueprint index={i} show={show} still={still} />
        </Float>
      ))}
    </Chapter>
    </>
  )
}
