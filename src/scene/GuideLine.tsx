import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Line } from '@react-three/drei'
import { Color, Mesh, PointLight, ShaderMaterial, TubeGeometry, Vector3 } from 'three'
import { line, tipDistance } from '../journey'
import { ride } from './ride'

const COLOR = new Color('#38c6ff')
const INTRO_SECONDS = 2.2

// Pen-tool anchors: which line points get one, and how long its handles are.
const ANCHORS = [
  [2, 2],
  [3, 2],
  [6, 2.4],
  [8, 2.4],
  [10, 2.6],
  [12, 2.6],
]

const vertexShader = /* glsl */ `
  varying float vAlong;
  void main() {
    vAlong = uv.x;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const fragmentShader = /* glsl */ `
  uniform float uTip;
  uniform float uTime;
  uniform vec3 uColor;
  varying float vAlong;
  void main() {
    float behind = uTip - vAlong;
    if (behind < 0.0) discard;
    float nearTip = exp(-behind * 45.0);
    float pulse = pow(0.5 + 0.5 * sin(vAlong * 150.0 - uTime * 2.2), 8.0);
    vec3 color = uColor * (1.5 + pulse * 0.7) + vec3(1.0) * (0.25 + nearTip * 1.6);
    gl_FragColor = vec4(color, 1.0);
  }
`

function Anchor({ index, reach }: { index: number; reach: number }) {
  const { center, a, b } = useMemo(() => {
    const t = index / (line.points.length - 1)
    const center = line.getPoint(t)
    const tangent = line.getTangent(t).multiplyScalar(reach)
    return { center, a: center.clone().add(tangent), b: center.clone().sub(tangent) }
  }, [index, reach])

  return (
    <group>
      <Line points={[a, b]} color="#d8f3ff" lineWidth={1} transparent opacity={0.55} />
      <mesh position={center}>
        <boxGeometry args={[0.24, 0.24, 0.24]} />
        <meshBasicMaterial color="#ffffff" />
      </mesh>
      {[a, b].map((end, i) => (
        <mesh key={i} position={end}>
          <sphereGeometry args={[0.08, 12, 12]} />
          <meshBasicMaterial color="#d8f3ff" />
        </mesh>
      ))}
    </group>
  )
}

export function GuideLine({ still }: { still: boolean }) {
  const geometry = useMemo(() => new TubeGeometry(line, 900, 0.055, 8, false), [])
  const uniforms = useMemo(
    () => ({ uTip: { value: 0 }, uTime: { value: 0 }, uColor: { value: COLOR } }),
    [],
  )
  const material = useRef<ShaderMaterial>(null)
  const tip = useRef<Mesh>(null)
  const light = useRef<PointLight>(null)
  const intro = useRef(still ? 1 : 0)
  const spot = useMemo(() => new Vector3(), [])

  useFrame((_, delta) => {
    if (!material.current || !tip.current || !light.current) return
    // On load the line draws itself down the screen; after that, scroll drives it.
    intro.current = Math.min(1, intro.current + Math.min(delta, 0.2) / INTRO_SECONDS)
    const drawn = 1 - (1 - intro.current) ** 3 * 0.75
    const distance = drawn * tipDistance(ride.progress, ride.narrow)
    material.current.uniforms.uTip.value = distance
    if (!still) material.current.uniforms.uTime.value += delta
    line.getPointAt(distance, spot)
    tip.current.position.copy(spot)
    light.current.position.copy(spot).z += 1.5
  })

  return (
    <>
      <mesh geometry={geometry} frustumCulled={false}>
        <shaderMaterial
          ref={material}
          uniforms={uniforms}
          vertexShader={vertexShader}
          fragmentShader={fragmentShader}
          toneMapped={false}
        />
      </mesh>
      <mesh ref={tip}>
        <sphereGeometry args={[0.13, 16, 16]} />
        <meshBasicMaterial color={[2.5, 3.2, 3.6]} toneMapped={false} />
      </mesh>
      <pointLight ref={light} color={COLOR} intensity={70} distance={22} />
      {ANCHORS.map(([index, reach]) => (
        <Anchor key={index} index={index} reach={reach} />
      ))}
    </>
  )
}
