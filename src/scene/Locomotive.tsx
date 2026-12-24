import { useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { AdditiveBlending, CanvasTexture, DodecahedronGeometry, Group, InstancedMesh, MathUtils, MeshBasicMaterial, MeshStandardMaterial, Object3D, ShaderMaterial, SRGBColorSpace } from 'three'
import { SPE, TRACK } from '../journey'
import { AXLES, locomotive, type Part, WHEEL } from './locomotiveModel'
import { ride } from './ride'
import { Chapter, Float, Glow, Screen } from './screens'

// SP&E: the line lays the rail, and a six-axle diesel rolls along it, past three
// of Alican's screens. As the tip of the line passes the locomotive it scans it:
// the engine room doors turn to glass and the engine lights up green, as in the
// "Verify Repair Location" screen.

const SCALE = 0.62
/** The number on the cab: the unit from Alican's Verify Repair Location screen. */
function numberPlate() {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 192
  const g = canvas.getContext('2d')!
  g.fillStyle = '#fff'
  g.font = '600 170px "Hanken Grotesk Variable", system-ui, sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText('9949', 256, 104)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

function Track() {
  const ties = useRef<InstancedMesh>(null)
  const stones = useRef<InstancedMesh>(null)
  const stone = useMemo(() => new DodecahedronGeometry(0.085), [])
  useLayoutEffect(() => {
    const o = new Object3D()
    let seed = 7
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let i = 0; i < TIES; i++) {
      o.position.set(-44 + i * 0.42, -0.16, (random() - 0.5) * 0.05)
      o.rotation.set(0, (random() - 0.5) * 0.03, 0)
      o.updateMatrix()
      ties.current!.setMatrixAt(i, o.matrix)
    }
    for (let i = 0; i < STONES; i++) {
      const side = random() * 2 - 1
      o.position.set(-34 + random() * 78, -0.17 - Math.max(Math.abs(side) - 0.55, 0) * 0.5, side * 1.75)
      o.rotation.set(random() * 6, random() * 6, 0)
      o.scale.setScalar(0.5 + random() * 0.8)
      o.updateMatrix()
      stones.current!.setMatrixAt(i, o.matrix)
    }
    ties.current!.instanceMatrix.needsUpdate = true
    stones.current!.instanceMatrix.needsUpdate = true
    ties.current!.computeBoundingSphere()
    stones.current!.computeBoundingSphere()
  }, [])
  return (
    <group>
      <instancedMesh ref={ties} args={[undefined, undefined, TIES]}>
        <boxGeometry args={[0.16, 0.1, 1.65]} />
        <meshStandardMaterial color="#2a211b" roughness={0.9} />
      </instancedMesh>
      <instancedMesh ref={stones} args={[stone, undefined, STONES]}>
        <meshStandardMaterial color="#3a4048" roughness={0.95} flatShading />
      </instancedMesh>
      {[-0.5, 0.5].map((z) => (
        <group key={z} position={[4, 0, z]}>
          <mesh position-y={-0.02}>
            <boxGeometry args={[110, 0.04, 0.05]} />
            <meshStandardMaterial color="#c4ccd6" roughness={0.18} metalness={1} />
          </mesh>
          <mesh position-y={-0.075}>
            <boxGeometry args={[110, 0.07, 0.022]} />
            <meshStandardMaterial color="#4a3a30" roughness={0.6} metalness={0.7} />
          </mesh>
        </group>
      ))}
      <mesh position-y={-0.28} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[220, 80]} />
        <meshStandardMaterial color="#070a0f" roughness={0.85} metalness={0.2} />
      </mesh>
    </group>
  )
}
const TIES = 210
const STONES = 2600

const FANS = [-9.0, -7.45, -5.9]

export function Locomotive({ still }: { still: boolean }) {
  const train = useRef<Group>(null)
  const axles = useRef<Group>(null)
  const fans = useRef<Group>(null)
  const narrow = useThree((state) => state.size.width < state.size.height)
  const { merged, axle, holes, blades, materials, plate, beam, scan } = useMemo(() => {
    const scan = { uScan: { value: -100 } }
    // The tip of the line sweeps a band of light over everything it passes.
    const metal = (options: ConstructorParameters<typeof MeshStandardMaterial>[0]) => {
      const material = new MeshStandardMaterial(options)
      material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, scan)
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying float vScanX;')
          .replace('#include <project_vertex>', '#include <project_vertex>\nvScanX = (modelMatrix * vec4(transformed, 1.0)).x;')
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform float uScan;\nvarying float vScanX;')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(0.12, 0.55, 1.5) * exp(-abs(vScanX - uScan) * 4.0);')
      }
      material.customProgramCacheKey = () => 'scan'
      return material
    }
    return {
      ...locomotive(),
      scan,
      plate: numberPlate(),
      materials: {
        paint: metal({ color: '#1f3150', roughness: 0.3, metalness: 0.4, envMapIntensity: 2 }),
        black: metal({ color: '#23282f', roughness: 0.55, metalness: 0.5, envMapIntensity: 1.1 }),
        steel: metal({ color: '#8b95a1', roughness: 0.32, metalness: 0.9, envMapIntensity: 1.5 }),
        grille: metal({ color: '#3d454f', roughness: 0.6, metalness: 0.5, envMapIntensity: 0.6 }),
        trim: metal({ color: '#e9eef4', roughness: 0.45, metalness: 0.1 }),
        gold: metal({ color: '#f2b705', roughness: 0.4, metalness: 0.3 }),
        glass: metal({ color: '#0a1018', roughness: 0.16, metalness: 0.35, envMapIntensity: 3, emissive: '#ffb765', emissiveIntensity: 0.07 }),
        door: metal({ color: '#1f3150', roughness: 0.3, metalness: 0.4, envMapIntensity: 2, transparent: true }),
        engine: metal({ color: '#1f8a4c', roughness: 0.38, metalness: 0.35, emissive: '#12c45c', emissiveIntensity: 0 }),
        lamp: new MeshBasicMaterial({ color: [5, 4.5, 3.6] as unknown as string }),
      } as Record<Part, MeshStandardMaterial | MeshBasicMaterial>,
      beam: new ShaderMaterial({
        uniforms: { uOn: { value: 0 } },
        vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main() { vUv = uv; vec4 v = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-v.xyz); gl_Position = projectionMatrix * v; }`,
        fragmentShader: `uniform float uOn; varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main() { float f = pow(abs(dot(normalize(vN), normalize(vV))), 3.0); gl_FragColor = vec4(vec3(1.0, 0.9, 0.7) * f * pow(max(vUv.y, 0.0), 2.5) * uOn * 0.3, 1.0); }`,
        transparent: true,
        depthWrite: false,
        side: 2,
        blending: AdditiveBlending,
      }),
    }
  }, [])

  useFrame(({ clock }) => {
    if (Math.abs(ride.u - 4.5) > 0.9 || !train.current) return
    // It rolls in, keeps pace with the camera from screen to screen, and drives off.
    const pace = MathUtils.clamp(ride.look.x, -7.6, 14.8)
    const x =
      ride.u > 4.8
        ? 14.8 + 10.6 * MathUtils.smoothstep(ride.u, 4.79, 4.99)
        : pace - (still ? 0 : (1 - MathUtils.smoothstep(ride.u, 4.02, 4.24)) * 16)
    train.current.position.x = x + MathUtils.lerp(ride.narrow ? -1.5 : 4.4, 4.4, MathUtils.smoothstep(ride.u, 4.8, 4.9))
    ride.headlight.set(train.current.position.x + 8.6 * SCALE, TRACK.y + 5.32 * SCALE, TRACK.z)
    for (const child of axles.current!.children) child.rotation.z = -x / (WHEEL * SCALE)
    if (!still) for (const child of fans.current!.children) child.rotation.y = clock.elapsedTime * 5

    scan.uScan.value = ride.u < 4.05 || ride.u > 4.84 ? -200 : ride.tip.x
    const open = MathUtils.smoothstep(ride.u, 4.33, 4.46)
    const door = materials.door as MeshStandardMaterial
    door.opacity = 1 - open * 0.86
    door.depthWrite = open < 0.5
    const pulse = still ? 0 : Math.sin(clock.elapsedTime * 2.2) * 0.12
    ;(materials.engine as MeshStandardMaterial).emissiveIntensity = open * (0.24 + pulse * 0.6)
    beam.uniforms.uOn.value = MathUtils.smoothstep(ride.u, 4.1, 4.2)
  })

  const size = narrow ? 0.8 : 1
  return (
    <Chapter index={SPE} before={0.16} after={0}>
      <Glow at={[4, -22, -378]} size={[96, 30]} color="#2a6ea8" strength={0.55} />
      <group position={[0, TRACK.y, TRACK.z]}>
        <Track />
        <group ref={train} scale={SCALE}>
          {(Object.keys(merged) as Part[]).map((part) => (
            <mesh key={part} geometry={merged[part]} material={materials[part]} renderOrder={part === 'door' ? 1 : 0} />
          ))}
          <group ref={axles}>
            {AXLES.map((x) => (
              <group key={x} position={[x, WHEEL, 0]}>
                <mesh geometry={axle} material={materials.steel} />
                <mesh geometry={holes} material={materials.black} />
              </group>
            ))}
          </group>
          <group ref={fans}>
            {FANS.map((x) => (
              <mesh key={x} geometry={blades} material={materials.steel} position={[x, 5.07, 0]} />
            ))}
          </group>
          <mesh position={[7.45, 3.12, 1.425]}>
            <planeGeometry args={[1.75, 0.66]} />
            <meshStandardMaterial map={plate} transparent roughness={0.5} emissive="#ffffff" emissiveMap={plate} emissiveIntensity={0.08} />
          </mesh>
          <mesh position={[17.2, 4.6, 0]} rotation-z={Math.PI / 2 - 0.08} material={beam}>
            <coneGeometry args={[2.6, 17, 40, 1, true]} />
          </mesh>
        </group>
      </group>
      {['spe-dashboard', 'spe-verify', 'spe-orders'].map((name, i) => (
        <Float key={name} at={[-4.6 + i * 11.5, -20.8, -357]} seed={i + 1} still={still}>
          <group scale={size}>
            <Screen names={[name]} width={10.2} height={5.63} radius={0.14} project="spe" chapter={SPE} show={[4.13, 4.4, 4.6][i]} hide={[4.33, 4.57, undefined][i]} />
          </group>
        </Float>
      ))}
    </Chapter>
  )
}
