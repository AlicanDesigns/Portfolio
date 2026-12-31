import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { BackSide, CylinderGeometry, Mesh, Path, Plane, Shape, ShaderMaterial, Vector2, Vector3 } from 'three'
import { APOLLO, LINE_STRING, SOUND_HOLE, STRING_Y, STRINGS } from '../journey'
import { pluckSound } from '../sound'
import { fogUniforms } from './Atmosphere'
import { ride } from './ride'
import { Chapter, Float, Glow, Screen } from './screens'

// Apollo: we fly down the neck of a giant guitar. The line is one of its six
// strings, and all of them ring when the mouse brushes over them.

const NEAR = -467
const LENGTH = 73
// Frets get closer together towards the body, as on a real guitar.
export const FRETS = Array.from({ length: 17 }, (_, i) => NEAR + 4 - 88 * (1 - 2 ** (-i / 12)))
const DOTS = [3, 5, 7, 9, 12, 15].filter((n) => n < FRETS.length)

const stringVertex = /* glsl */ `
  uniform float uPluck;
  uniform float uTime;
  uniform float uSpeed;
  varying vec3 vNormalView;
  varying float vDist;
  void main() {
    vec3 p = position;
    p.y += uPluck * sin(3.14159 * clamp((${NEAR.toFixed(1)} - p.z) / ${LENGTH.toFixed(1)}, 0.0, 1.0)) * sin(uTime * uSpeed);
    vec4 view = viewMatrix * vec4(p, 1.0);
    vDist = -view.z;
    vNormalView = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * view;
  }
`
const stringFragment = /* glsl */ `
  uniform float uPluck;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  varying vec3 vNormalView;
  varying float vDist;
  void main() {
    float shine = pow(max(dot(normalize(vNormalView), normalize(vec3(0.2, 0.9, 0.4))), 0.0), 6.0);
    vec3 color = vec3(0.16, 0.13, 0.12) + vec3(1.1, 0.86, 0.72) * shine + vec3(2.6, 0.7, 0.4) * min(abs(uPluck) * 3.0, 1.0);
    gl_FragColor = vec4(mix(color, uFogColor, smoothstep(uFogNear, uFogFar, vDist)), 1.0);
  }
`

function Strings({ still }: { still: boolean }) {
  const amounts = useRef(STRINGS.map(() => 0))
  const previous = useRef<number | null>(null)
  const plane = useMemo(() => new Plane(new Vector3(0, 1, 0), -STRING_Y), [])
  const hit = useMemo(() => new Vector3(), [])
  const strings = useMemo(
    () =>
      STRINGS.map((x, i) => {
        const radius = 0.075 - i * 0.009
        const geometry = new CylinderGeometry(radius, radius, 136, 8, 260).rotateX(Math.PI / 2).translate(x, STRING_Y, NEAR - 58)
        const material = new ShaderMaterial({
          uniforms: { uPluck: { value: 0 }, uTime: { value: 0 }, uSpeed: { value: 34 + i * 6 }, ...fogUniforms },
          vertexShader: stringVertex,
          fragmentShader: stringFragment,
        })
        const mesh = new Mesh(geometry, material)
        mesh.frustumCulled = false
        return { mesh, material }
      }),
    [],
  )
  const mouse = useRef(false)
  useEffect(() => {
    const seen = (event: PointerEvent) => (mouse.current = event.pointerType === 'mouse' || event.buttons > 0)
    window.addEventListener('pointermove', seen)
    return () => window.removeEventListener('pointermove', seen)
  }, [])

  useFrame(({ raycaster, pointer, camera }, delta) => {
    const here = ride.u > 6.02 && ride.u < 6.9
    if (!here || still) {
      previous.current = null
      ride.pluck = 0
      return
    }
    if (mouse.current) {
      raycaster.setFromCamera(pointer, camera)
      const x = raycaster.ray.intersectPlane(plane, hit) && hit.z > NEAR - LENGTH ? hit.x : null
      if (x !== null && previous.current !== null && ride.speed < 0.02)
        STRINGS.forEach((sx, i) => {
          if ((previous.current! - sx) * (x - sx) < 0) {
            amounts.current[i] = 0.2
            pluckSound(i)
          }
        })
      previous.current = x
    }
    strings.forEach(({ material }, i) => {
      amounts.current[i] *= Math.exp(-delta * 2.1)
      material.uniforms.uPluck.value = amounts.current[i]
      material.uniforms.uTime.value += Math.min(delta, 0.1)
    })
    ride.pluck = amounts.current[LINE_STRING]
  })

  return (
    <>
      {strings.map(({ mesh }, i) => (i === LINE_STRING ? null : <primitive key={i} object={mesh} />))}
    </>
  )
}

const woodFragment = /* glsl */ `
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform vec3 uTip;
  varying vec3 vWorld;
  void main() {
    float dist = length(cameraPosition - vWorld);
    float grain = sin(vWorld.x * 23.0 + sin(vWorld.z * 0.5 + vWorld.x * 2.0) * 1.6) * 0.5 + 0.5;
    grain *= 0.6 + 0.4 * sin(vWorld.x * 71.0 + vWorld.z * 0.8);
    vec3 color = mix(vec3(0.02, 0.007, 0.006), vec3(0.075, 0.024, 0.017), grain);
    float shine = pow(max(0.0, 1.0 - abs(vWorld.x + 0.6) / 4.5), 3.0);
    color += vec3(0.2, 0.05, 0.035) * shine * 0.4;
    // Blue light under the glowing string.
    color += vec3(0.1, 0.42, 1.0) * exp(-abs(vWorld.x + 0.65) * 2.4) * 0.3 * step(uTip.z - 0.5, vWorld.z);
    gl_FragColor = vec4(mix(color, uFogColor, smoothstep(uFogNear, uFogFar, dist)), 1.0);
  }
`

const bodyFragment = /* glsl */ `
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  varying vec3 vWorld;
  void main() {
    vec2 p = vWorld.xz - vec2(0.0, ${SOUND_HOLE.z.toFixed(1)});
    float r = length(p) - ${SOUND_HOLE.radius.toFixed(1)};
    float angle = atan(p.y, p.x);
    // The top of the guitar: fine, straight grain, lighter towards the middle.
    float grain = 0.75 + 0.25 * sin(vWorld.x * 9.0 + sin(vWorld.z * 0.09 + vWorld.x) * 1.5) * sin(vWorld.x * 31.0);
    vec3 wood = mix(vec3(0.02, 0.004, 0.003), vec3(0.2, 0.05, 0.018), exp(-r * 0.1)) * grain;
    // The rosette: rings of inlay around the hole.
    float ring = smoothstep(0.0, 0.03, r - 0.35) * smoothstep(0.0, 0.03, 2.05 - r);
    float tiles = step(0.5, fract(angle * 19.1)) * step(0.7, r) * step(r, 1.15) + step(0.5, fract(angle * 28.65 + 0.25)) * step(1.25, r) * step(r, 1.7);
    vec3 pearl = mix(vec3(0.95, 0.75, 0.55), vec3(0.4, 0.8, 0.95), 0.5 + 0.5 * sin(angle * 9.0 + r * 5.0));
    vec3 color = mix(wood, vec3(0.02, 0.006, 0.004), ring);
    color = mix(color, pearl * 0.75, tiles * ring);
    float edge = smoothstep(0.05, 0.02, abs(r - 0.4)) + smoothstep(0.05, 0.02, abs(r - 1.95)) + smoothstep(0.05, 0.02, abs(r - 0.05));
    color += vec3(1.1, 0.75, 0.42) * edge * 0.7;
    // Something glows inside.
    color += vec3(0.12, 0.45, 1.1) * exp(-r * 1.1) * 0.5;
    float dist = length(cameraPosition - vWorld);
    gl_FragColor = vec4(mix(color, uFogColor * 0.35, smoothstep(uFogNear * 1.4, uFogFar * 1.5, dist)), 1.0);
  }
`
const wellFragment = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    float deep = ${SOUND_HOLE.y.toFixed(1)} - vWorld.y;
    float ribs = 0.6 + 0.4 * sin(atan(vWorld.x, vWorld.z + ${(-SOUND_HOLE.z).toFixed(1)}) * 24.0);
    vec3 color = vec3(0.45, 0.17, 0.07) * exp(-deep * 2.2) + vec3(0.05, 0.2, 0.55) * ribs * exp(-deep * 0.3) * 0.6;
    gl_FragColor = vec4(color, 1.0);
  }
`

/** The body of the guitar, with the sound hole that leads to the quotes. */
function Body() {
  const { shape, top, well } = useMemo(() => {
    const vertexShader = `varying vec3 vWorld; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`
    // Drawn from above, with the hole in the middle: the waist and curves of a guitar.
    const shape = new Shape()
    const half: [number, number][] = [[6, 15], [17, 13], [24, 4], [22, -6], [19, -14], [23, -24], [32, -36], [30, -52], [14, -62], [0, -64]]
    shape.moveTo(0, 15)
    shape.splineThru(half.map(([x, y]) => new Vector2(x, y)))
    shape.splineThru([...half].reverse().slice(1).map(([x, y]) => new Vector2(-x, y)))
    shape.closePath()
    shape.holes.push(new Path().absarc(0, 0, SOUND_HOLE.radius, 0, Math.PI * 2))
    return {
      shape,
      top: new ShaderMaterial({ uniforms: { ...fogUniforms }, vertexShader, fragmentShader: bodyFragment }),
      well: new ShaderMaterial({ vertexShader, fragmentShader: wellFragment, side: BackSide }),
    }
  }, [])
  return (
    <group position={[0, SOUND_HOLE.y, SOUND_HOLE.z]}>
      <mesh rotation-x={-Math.PI / 2} material={top}>
        <shapeGeometry args={[shape, 48]} />
      </mesh>
      <mesh position-y={-9} material={well}>
        <cylinderGeometry args={[SOUND_HOLE.radius, SOUND_HOLE.radius, 18, 64, 1, true]} />
      </mesh>
      <mesh position-y={-18} rotation-x={-Math.PI / 2}>
        <circleGeometry args={[SOUND_HOLE.radius, 48]} />
        <meshBasicMaterial color="#000103" />
      </mesh>
    </group>
  )
}

const PHONES = [
  { name: 'apollo-list', x: 1.5, y: -20.1, z: -491, turn: 0.2, show: 6.18 },
  { name: 'apollo-guitar', x: 5.4, y: -19.6, z: -493, turn: 0, show: 6.21 },
  { name: 'apollo-menu', x: 9.2, y: -20.1, z: -491.5, turn: -0.2, show: 6.24 },
]

export function Apollo({ still }: { still: boolean }) {
  const wood = useMemo(
    () => ({
      uniforms: { uTip: { value: ride.tip }, ...fogUniforms },
      vertexShader: `varying vec3 vWorld; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: woodFragment,
    }),
    [],
  )
  return (
    <Chapter index={APOLLO} before={0} after={0.03}>
      <Body />
      <Glow at={[2, -16, -548]} size={[110, 60]} color="#ff2418" strength={0.75} show={[5.99, 6.05]} hide={[6.7, 6.88]} />
      <mesh position={[0, STRING_Y - 0.55, NEAR - LENGTH / 2 + 4]}>
        <boxGeometry args={[9, 0.5, LENGTH + 24]} />
        <shaderMaterial args={[wood]} />
      </mesh>
      {FRETS.map((z) => (
        <mesh key={z} position={[0, STRING_Y - 0.28, z]} rotation-z={Math.PI / 2}>
          <cylinderGeometry args={[0.07, 0.07, 8.9, 10]} />
          <meshStandardMaterial color="#d8c8bc" roughness={0.2} metalness={1} envMapIntensity={2} />
        </mesh>
      ))}
      {DOTS.map((n) =>
        (n === 12 ? [-1.95, 1.95] : [0]).map((x) => (
          <mesh key={`${n}${x}`} position={[x, STRING_Y - 0.29, (FRETS[n] + FRETS[n - 1]) / 2]} rotation-x={-Math.PI / 2}>
            <circleGeometry args={[0.34, 32]} />
            <meshStandardMaterial color="#f3e6da" roughness={0.25} emissive="#5a3d35" />
          </mesh>
        )),
      )}
      <Strings still={still} />
      {PHONES.map(({ name, x, y, z, turn, show }, i) => (
        <Float key={name} at={[x, y, z]} turn={[0, turn, 0]} seed={i} still={still}>
          <Screen names={[name]} width={3.2} height={6.93} radius={0.45} phone project="apollo" chapter={APOLLO} show={show} />
        </Float>
      ))}
    </Chapter>
  )
}
