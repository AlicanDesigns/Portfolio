import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Billboard, Line } from '@react-three/drei'
import { AdditiveBlending, Color, Group, PointLight, ShaderMaterial, TubeGeometry } from 'three'
import { line, tipDistance } from '../journey'
import { ride } from './ride'

const COLOR = new Color('#2f9dff')
const INTRO_SECONDS = 2.2

// Pen-tool anchors: which line points get one, and how long its handles are.
const ANCHORS = [
  [2, 1.7],
  [3, 1.7],
  [6, 2],
  [8, 2],
  [10, 2.2],
  [12, 2.2],
]

// Fixed lights along the line, so nearby objects look lit by it.
const LIT_POINTS = [2, 3.2, 11.3].map((index) => line.getPoint(index / (line.points.length - 1)))

const vertexShader = /* glsl */ `
  varying float vAlong;
  varying vec3 vNormalView;
  varying vec3 vView;
  void main() {
    vAlong = uv.x;
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vView = normalize(-view.xyz);
    gl_Position = projectionMatrix * view;
  }
`

const coreShader = /* glsl */ `
  uniform float uTip;
  uniform float uTime;
  uniform vec3 uColor;
  varying float vAlong;
  void main() {
    float behind = uTip - vAlong;
    if (behind < 0.0) discard;
    float nearTip = exp(-behind * 40.0);
    float pulse = pow(0.5 + 0.5 * sin(vAlong * 120.0 - uTime * 1.6), 12.0);
    vec3 color = uColor * (5.0 + pulse * 5.0) + vec3(1.6 + nearTip * 5.0);
    gl_FragColor = vec4(color, 1.0);
  }
`

// A wide, faint tube around the core, so the line lights the air around it.
const haloShader = /* glsl */ `
  uniform float uTip;
  uniform vec3 uColor;
  varying float vAlong;
  varying vec3 vNormalView;
  varying vec3 vView;
  void main() {
    float behind = uTip - vAlong;
    if (behind < 0.0) discard;
    float facing = max(dot(normalize(vNormalView), normalize(vView)), 0.0);
    float glow = pow(facing, 5.0) * smoothstep(0.0, 0.01, behind);
    gl_FragColor = vec4(uColor * glow * 0.3, 1.0);
  }
`

const flareVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv * 2.0 - 1.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const flareShader = /* glsl */ `
  uniform vec3 uColor;
  varying vec2 vUv;
  void main() {
    float streak = exp(-abs(vUv.y) * 26.0) * pow(1.0 - abs(vUv.x), 3.0);
    gl_FragColor = vec4(uColor * streak * 0.9, 1.0);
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
      <Line points={[a, b]} color="#bfe4ff" lineWidth={1} transparent opacity={0.4} />
      <Billboard position={center}>
        <mesh position-z={0.03}>
          <planeGeometry args={[0.17, 0.17]} />
          <meshBasicMaterial color={[1.6, 2.2, 2.8]} />
        </mesh>
        <mesh position-z={0.04}>
          <planeGeometry args={[0.12, 0.12]} />
          <meshBasicMaterial color="#030611" />
        </mesh>
      </Billboard>
      {[a, b].map((end, i) => (
        <mesh key={i} position={end}>
          <sphereGeometry args={[0.04, 12, 12]} />
          <meshBasicMaterial color="#bfe4ff" />
        </mesh>
      ))}
    </group>
  )
}

export function GuideLine({ still }: { still: boolean }) {
  const { core, halo, flare, uTip, uTime, coreTube, haloTube } = useMemo(() => {
    // The core and the halo share these values, so they always move together.
    const uTip = { value: 0 }
    const uTime = { value: 0 }
    const uColor = { value: COLOR }
    const additive = { transparent: true, depthWrite: false, blending: AdditiveBlending }
    return {
      uTip,
      uTime,
      coreTube: new TubeGeometry(line, 900, 0.024, 8, false),
      haloTube: new TubeGeometry(line, 500, 0.5, 20, false),
      core: new ShaderMaterial({ uniforms: { uTip, uTime, uColor }, vertexShader, fragmentShader: coreShader }),
      halo: new ShaderMaterial({ uniforms: { uTip, uColor }, vertexShader, fragmentShader: haloShader, ...additive }),
      flare: new ShaderMaterial({ uniforms: { uColor }, vertexShader: flareVertex, fragmentShader: flareShader, ...additive }),
    }
  }, [])
  const tip = useRef<Group>(null)
  const light = useRef<PointLight>(null)
  const intro = useRef(still ? 1 : 0)

  useFrame((_, delta) => {
    if (!tip.current || !light.current) return
    // On load the line draws itself down the screen; after that, scroll drives it.
    intro.current = Math.min(1, intro.current + Math.min(delta, 0.2) / INTRO_SECONDS)
    const drawn = 1 - (1 - intro.current) ** 3 * 0.75
    const distance = drawn * tipDistance(ride.progress, ride.narrow)
    uTip.value = distance
    if (!still) uTime.value += delta
    line.getPointAt(distance, ride.tip)
    tip.current.position.copy(ride.tip)
    light.current.position.copy(ride.tip).z += 1.2
  })

  return (
    <>
      <mesh geometry={coreTube} material={core} frustumCulled={false} />
      <mesh geometry={haloTube} material={halo} frustumCulled={false} />
      <group ref={tip}>
        <mesh>
          <sphereGeometry args={[0.06, 16, 16]} />
          <meshBasicMaterial color={[9, 12, 15]} />
        </mesh>
        <Billboard>
          <mesh material={flare}>
            <planeGeometry args={[16, 1.6]} />
          </mesh>
        </Billboard>
      </group>
      <pointLight ref={light} color={COLOR} intensity={60} distance={20} />
      {LIT_POINTS.map((p, i) => (
        <pointLight key={i} position={[p.x, p.y, p.z + 0.4]} color={COLOR} intensity={55} distance={16} />
      ))}
      {ANCHORS.map(([index, reach]) => (
        <Anchor key={index} index={index} reach={reach} />
      ))}
    </>
  )
}
