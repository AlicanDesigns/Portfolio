import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, EdgesGeometry, ExtrudeGeometry, MathUtils, MeshStandardMaterial, ShaderMaterial, Shape } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { SPE } from '../journey'
import { ride } from './ride'
import { Chapter, Float, Glow, Screen } from './screens'

// SP&E: the line runs through a locomotive like a scan. Whatever it has passed
// is drawn in light, and the engine room turns green, as in Alican's
// "Verify Repair Location" screen.

const RAIL = -27.6
const Z = -360

function box(w: number, h: number, d: number, x: number, y: number, z = 0) {
  return new BoxGeometry(w, h, d).translate(x, y, z)
}
function wheel(x: number, z: number) {
  return new CylinderGeometry(0.55, 0.55, 0.16, 24).rotateX(Math.PI / 2).translate(x, 0.6, z)
}
function fan(x: number) {
  return new CylinderGeometry(0.62, 0.62, 0.16, 24).translate(x, 5.1, 0)
}
/** The cab and nose, seen from the side. The front is at +x. */
function cab() {
  const s = new Shape()
  s.moveTo(6.2, 1.75)
  s.lineTo(6.2, 5.35)
  s.lineTo(8.35, 5.35)
  s.lineTo(8.9, 4.05)
  s.lineTo(10.3, 3.75)
  s.lineTo(10.75, 1.75)
  s.closePath()
  return new ExtrudeGeometry(s, { depth: 2.7, bevelEnabled: false }).translate(0, 0, -1.35)
}

const TRUCKS = [-7.2, 7.2]

function build() {
  const engineRoom = box(6.4, 2.75, 1.9, -0.2, 3.25)
  const solid = [
    box(21.8, 0.35, 2.8, 0, 1.6), // frame
    box(5, 2.75, 1.9, -6.0, 3.25), // radiator section
    box(1.6, 2.75, 1.9, -9.4, 3.2),
    box(2.9, 2.75, 2.1, 4.65, 3.25), // electrical cabinet
    cab(),
    box(5.6, 1.05, 2.3, 0, 0.85), // fuel tank
    box(3.2, 0.5, 2.75, -7.2, 4.75), // radiator wings
    box(0.9, 0.42, 0.7, 1.2, 4.85), // exhaust
    ...TRUCKS.map((x) => box(5.2, 0.42, 2.5, x, 0.95)),
    box(0.35, 0.95, 2.7, 11, 0.95), // pilot
    box(0.35, 0.95, 2.7, -11, 0.95),
  ]
  const round = [...TRUCKS.flatMap((x) => [-1.75, 0, 1.75].flatMap((dx) => [wheel(x + dx, 1.15), wheel(x + dx, -1.15)])), fan(-6.2), fan(-7.6), fan(-4.9)]

  // Windows, doors, louvres and handrails: drawn, not solid.
  const drawn: number[] = []
  const segment = (...p: number[]) => drawn.push(...p)
  const rect = (x0: number, y0: number, x1: number, y1: number, z: number) => {
    segment(x0, y0, z, x1, y0, z, x1, y0, z, x1, y1, z, x1, y1, z, x0, y1, z, x0, y1, z, x0, y0, z)
  }
  for (const side of [1, -1]) {
    rect(6.55, 3.7, 7.35, 4.75, 1.36 * side)
    rect(7.5, 3.7, 8.25, 4.75, 1.36 * side)
    for (let i = 0; i < 8; i++) rect(-3.2 + i * 0.78, 2.1, -2.6 + i * 0.78, 4.1, 0.96 * side)
    for (let i = 0; i < 9; i++) segment(-8.3, 2.3 + i * 0.22, 0.96 * side, -3.8, 2.3 + i * 0.22, 0.96 * side)
    segment(-10.8, 2.85, 1.38 * side, 6.1, 2.85, 1.38 * side)
    for (let x = -10.8; x < 6.2; x += 1.69) segment(x, 1.75, 1.38 * side, x, 2.85, 1.38 * side)
  }
  // Windscreen
  segment(8.42, 5.2, -1.1, 8.42, 5.2, 1.1, 8.88, 4.12, -1.1, 8.88, 4.12, 1.1, 8.42, 5.2, 1.1, 8.88, 4.12, 1.1, 8.42, 5.2, -1.1, 8.88, 4.12, -1.1, 8.42, 5.2, 0, 8.88, 4.12, 0)

  const edges: BufferGeometry[] = [...[...solid, engineRoom].map((g) => new EdgesGeometry(g, 20)), ...round.map((g) => new EdgesGeometry(g, 40))]
  const all = edges.flatMap((g) => Array.from(g.getAttribute('position').array)).concat(drawn)
  const lines = new BufferGeometry()
  lines.setAttribute('position', new BufferAttribute(new Float32Array(all), 3))
  const body = mergeGeometries([...solid, ...round].map((g) => (g.index ? g.toNonIndexed() : g)))!
  return { lines, body, engineRoom }
}

export function Locomotive({ still }: { still: boolean }) {
  const { lines, body, engineRoom, lineMaterial, engineMaterial, beam } = useMemo(() => {
    const uTipX = { value: -100 }
    return {
      ...build(),
      lineMaterial: new ShaderMaterial({
        uniforms: { uTipX },
        vertexShader: `varying float vX; void main() { vX = position.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `
          uniform float uTipX;
          varying float vX;
          void main() {
            float behind = uTipX - vX;
            float lit = smoothstep(-0.1, 0.4, behind);
            float fresh = exp(-max(behind, 0.0) * 0.35) * lit;
            vec3 color = mix(vec3(0.1, 0.16, 0.22), vec3(0.62, 0.86, 1.05), lit) + vec3(0.5, 1.6, 3.4) * fresh;
            gl_FragColor = vec4(color, mix(0.35, 0.95, lit));
          }
        `,
        transparent: true,
        depthWrite: false,
      }),
      engineMaterial: new MeshStandardMaterial({ color: '#06140c', emissive: '#2dff86', emissiveIntensity: 0, transparent: true, opacity: 0.5, depthWrite: false }),
      beam: new ShaderMaterial({
        uniforms: { uOn: { value: 0 } },
        vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main() { vUv = uv; vec4 v = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-v.xyz); gl_Position = projectionMatrix * v; }`,
        fragmentShader: `uniform float uOn; varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main() { float f = pow(abs(dot(normalize(vN), normalize(vV))), 3.0); gl_FragColor = vec4(vec3(1.0, 0.9, 0.7) * f * pow(max(vUv.y, 0.0), 2.5) * uOn * 0.4, 1.0); }`,
        transparent: true,
        depthWrite: false,
        side: 2,
        blending: AdditiveBlending,
      }),
    }
  }, [])

  useFrame(({ clock }) => {
    if (Math.abs(ride.u - 4.5) > 0.9) return
    lineMaterial.uniforms.uTipX.value = ride.u < 4.05 ? -100 : ride.u > 4.62 ? 100 : ride.tip.x
    const pulse = still ? 0 : Math.sin(clock.elapsedTime * 2.2) * 0.12
    engineMaterial.emissiveIntensity = MathUtils.smoothstep(ride.u, 4.36, 4.5) * (0.62 + pulse)
    beam.uniforms.uOn.value = MathUtils.smoothstep(ride.u, 4.56, 4.66) + (ride.u < 4.3 ? MathUtils.smoothstep(ride.u, 3.95, 4.05) * (1 - MathUtils.smoothstep(ride.u, 4.2, 4.3)) : 0)
  })

  return (
    <Chapter index={SPE} before={0.12} after={0.06}>
      <Glow at={[2, -23, -376]} size={[70, 26]} color="#2a6ea8" strength={0.5} />
      <group position={[0, RAIL, Z]}>
        <mesh geometry={body}>
          <meshStandardMaterial color="#0a0f16" roughness={0.38} metalness={0.75} envMapIntensity={0.9} transparent opacity={0.9} polygonOffset polygonOffsetFactor={1} polygonOffsetUnits={1} />
        </mesh>
        <mesh geometry={engineRoom} material={engineMaterial} renderOrder={1} />
        <lineSegments geometry={lines} material={lineMaterial} renderOrder={2} />
        <mesh position={[8.7, 5.15, 0]}>
          <sphereGeometry args={[0.13, 12, 12]} />
          <meshBasicMaterial color={[6, 5.2, 4]} />
        </mesh>
        <mesh position={[17.2, 4.4, 0]} rotation-z={Math.PI / 2 - 0.08} material={beam}>
          <coneGeometry args={[2.6, 17, 40, 1, true]} />
        </mesh>
        {[-0.95, 0.95].map((z) => (
          <mesh key={z} position={[0, -0.03, z]}>
            <boxGeometry args={[90, 0.14, 0.12]} />
            <meshStandardMaterial color="#8d99a6" roughness={0.25} metalness={0.95} />
          </mesh>
        ))}
        <mesh position-y={-0.2} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[200, 80]} />
          <meshStandardMaterial color="#05080c" roughness={0.8} metalness={0.2} />
        </mesh>
      </group>
      <Float at={[-6.2, -18.9, -363]} turn={[0, 0.16, 0]} seed={1} still={still}>
        <Screen names={['spe-dashboard']} width={7.6} height={4.19} project="spe" chapter={SPE} show={4.42} />
      </Float>
      <Float at={[2.2, -18.5, -364]} seed={2} still={still}>
        <Screen names={['spe-verify']} width={7.6} height={4.19} project="spe" chapter={SPE} show={4.5} />
      </Float>
      <Float at={[10.6, -18.9, -363]} turn={[0, -0.16, 0]} seed={3} still={still}>
        <Screen names={['spe-orders']} width={7.6} height={4.19} project="spe" chapter={SPE} show={4.58} />
      </Float>
    </Chapter>
  )
}
