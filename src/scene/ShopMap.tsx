import { useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, Group, InstancedBufferAttribute, InstancedMesh, MathUtils, MeshBasicMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, ShaderMaterial, Vector3,
} from 'three'
import { along, MAP, onMap, pointAlong, SHOP } from '../journey'
import { fogUniforms } from './Atmosphere'
import { AXLES, locomotive, type Part, WHEEL } from './locomotiveModel'
import { ride } from './ride'
import { Chapter, Float, picture, Screen } from './screens'

// Shop Map: the tracks of the real map grow out of the line, which is one of them. A yard
// full of locomotives rolls into place under the live map, each with the light of
// its status around it, and one of them follows the line into the tunnel.

/** The main track, where the line lies: [across, along], from the near end to the far one. */
const MAIN = [[40, 466], [576, 466], [718, 341], [935, 310.5], [1460, 310.5], [1577, 146], [1774, 146]].map(([x, y]) => [onMap(x, y)[0], onMap(x, y)[2]])
const MAIN_AT = MAIN.slice(1).map(([x, z], i) => `x = mix(x, mix(${MAIN[i][0].toFixed(3)}, ${x.toFixed(3)}, clamp((${MAIN[i][1].toFixed(3)} - z) / ${(MAIN[i][1] - z).toFixed(3)}, 0.0, 1.0)), step(z, ${MAIN[i][1].toFixed(3)}));`).join('\n    ')

const groundVertex = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorld;
  varying float vDist;
  void main() {
    vUv = uv;
    vWorld = position;
    vec4 view = viewMatrix * vec4(position, 1.0);
    vDist = -view.z;
    gl_Position = projectionMatrix * view;
  }
`

const groundFragment = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uTip;
  uniform float uReach;
  uniform float uHeat;
  uniform float uTime;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  varying vec2 vUv;
  varying vec3 vWorld;
  varying float vDist;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float mainAt(float z) {
    float x = ${MAIN[0][0].toFixed(3)};
    ${MAIN_AT}
    return x;
  }
  void main() {
    // Red marks the tracks and spots, green the buildings and labels.
    vec4 map = texture2D(uMap, vUv);
    // The current spreads from the main track to both sides, first where the camera looks.
    float far = abs(vWorld.x - mainAt(vWorld.z)) + max(abs(vWorld.z + 250.0) - 14.0, 0.0) * 0.45 + (noise(vWorld.xz * 0.35) - 0.5) * 2.0;
    float drawn = smoothstep(uReach, uReach - 5.0, far);
    float front = exp(-pow(abs(far - uReach + 2.5) / 2.6, 2.0)) * uHeat;
    float near = exp(-pow(distance(vWorld, uTip) / 7.0, 2.0));
    vec3 gold = vec3(1.0, 0.62, 0.17);
    vec3 cool = vec3(0.32, 0.62, 1.25);
    vec3 track = mix(gold * 0.66, cool, uHeat) + vec3(0.6, 1.0, 1.7) * front;
    vec3 color = track * map.r + vec3(0.42, 0.5, 0.58) * map.g * (0.42 + front);
    color += vec3(0.1, 0.42, 1.0) * near * (0.05 + (map.r + map.g) * 1.4);
    color *= drawn;
    // Faint grid, as on a drawing board.
    vec2 grid = abs(fract(vWorld.xz / 1.3) - 0.5);
    vec2 soft = max(fwidth(vWorld.xz / 1.3), 0.0001);
    float lines = max(1.0 - smoothstep(0.0, soft.x * 1.2, 0.5 - grid.x), 1.0 - smoothstep(0.0, soft.y * 1.2, 0.5 - grid.y));
    color += vec3(0.05, 0.065, 0.08) * lines * (1.0 - smoothstep(0.1, 0.5, max(soft.x, soft.y))) * 0.4 * drawn;
    vec3 base = vec3(0.006, 0.008, 0.011);
    gl_FragColor = vec4(mix(base + color, uFogColor, smoothstep(uFogNear, uFogFar, vDist)), 1.0);
  }
`

function Floor() {
  const geometry = useMemo(() => {
    // A little larger than the drawing, so the floor has no visible edge. It ends at the hill with the tunnel.
    const x0 = -900
    const x1 = 1850
    const y0 = -1500
    const y1 = MAP.height + 1500
    const corners = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(corners.flatMap(([x, y]) => onMap(x, y))), 3))
    geometry.setAttribute('uv', new BufferAttribute(new Float32Array(corners.flatMap(([x, y]) => [x / MAP.width, 1 - y / MAP.height])), 2))
    geometry.setIndex([0, 1, 2, 2, 1, 3])
    return geometry
  }, [])
  const material = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: { uMap: { value: picture('shop-tracks') }, uTip: { value: ride.tip }, uReach: { value: 0 }, uHeat: { value: 1 }, uTime: { value: 0 }, ...fogUniforms },
        vertexShader: groundVertex,
        fragmentShader: groundFragment,
        side: 2,
      }),
    [],
  )
  useFrame(({ clock }) => {
    if (Math.abs(ride.u - 3.5) > 0.7) return
    const u = material.uniforms
    u.uReach.value = 70 * MathUtils.smoothstep(ride.u, 3.02, 3.3) ** 1.3
    u.uHeat.value = 1 - MathUtils.smoothstep(ride.u, 3.06, 3.24)
    u.uTime.value = clock.elapsedTime
  })
  return <mesh geometry={geometry} material={material} frustumCulled={false} />
}

// --- The yard ---------------------------------------------------------------

/** How large the locomotives are: about four spots on the map long. */
const SCALE = 0.2
const BLACK = '#16181d'
const NAVY = '#1f3150'
const MAROON = '#6a1622'
const GREEN = '#124a30'
const BLUE = '#1a4aa0'
const ORANGE = '#c4540f'
const GREY = '#7f8a94'

// Maintenance states, by colour, as on the real cards.
const READY = '#33e07a'
const WORK = '#ffb52e'
const HOLD = '#ff4a38'
const TEST = '#4aa0ff'

/** [place on the map (across, down), livery, status, when it arrives] */
export const YARD: [number, number, string, string, number][] = [
  [1000, 327.5, BLACK, READY, 3.3], [1094, 327.5, MAROON, WORK, 3.26],
  [1012, 345, GREEN, WORK, 3.33], [1106, 345, BLACK, READY, 3.28],
  [996, 362.5, ORANGE, READY, 3.35], [1090, 362.5, BLUE, HOLD, 3.29],
  [1016, 380, BLACK, TEST, 3.34], [1110, 380, GREY, READY, 3.27],
  [1004, 397.5, BLUE, READY, 3.36], [1098, 397.5, BLACK, WORK, 3.3],
  [940, 293, GREY, WORK, 3.31], [1070, 293, ORANGE, TEST, 3.26],
  [960, 171.5, BLACK, READY, 3.28], [930, 145.5, GREEN, READY, 3.3],
  [860, 110, MAROON, HOLD, 3.24], [1000, 110, BLACK, READY, 3.26],
  [980, 423, BLACK, READY, 3.3], [1080, 423, GREEN, WORK, 3.24],
]

const lightVertex = /* glsl */ `
  attribute vec3 aStatus;
  attribute float aOn;
  varying vec2 vAt;
  varying vec3 vStatus;
  varying float vOn;
  void main() {
    vAt = position.xy;
    vStatus = aStatus;
    vOn = aOn;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`
const lightFragment = /* glsl */ `
  uniform float uTime;
  varying vec2 vAt;
  varying vec3 vStatus;
  varying float vOn;
  void main() {
    // A frame of light around the locomotive, in the colour of its status.
    vec2 p = abs(vAt) - vec2(12.6, 1.95);
    float frame = abs(length(max(p, 0.0)) + min(max(p.x, p.y), 0.0) - 0.45);
    float inside = 1.0 - smoothstep(0.0, 0.6, length(max(p, 0.0)));
    // When it arrives, a pulse runs around it.
    float pulse = 1.0 + 3.0 * vOn * (1.0 - vOn) * 4.0;
    vec3 color = vStatus * (exp(-frame * 7.0) * 1.5 + exp(-frame * 1.3) * 0.22 + inside * 0.12) * vOn * pulse;
    // The headlight on the track ahead.
    float ahead = vAt.x - 11.0;
    float beam = smoothstep(0.0, 1.0, ahead) * exp(-ahead * 0.11) * exp(-pow(vAt.y / (0.7 + ahead * 0.19), 2.0));
    color += vec3(1.0, 0.86, 0.62) * beam * 0.55;
    gl_FragColor = vec4(color, 1.0);
  }
`

/** The materials that all locomotives in the yard share. */
function useMaterials() {
  return useMemo(() => {
    const metal = (options: ConstructorParameters<typeof MeshStandardMaterial>[0]) => new MeshStandardMaterial(options)
    const paint = metal({ color: '#ffffff', roughness: 0.28, metalness: 0.35, envMapIntensity: 1.7 })
    return {
      paint,
      door: paint,
      black: metal({ color: '#23282f', roughness: 0.55, metalness: 0.5, envMapIntensity: 1.1 }),
      steel: metal({ color: '#8b95a1', roughness: 0.34, metalness: 0.9, envMapIntensity: 1.3 }),
      grille: metal({ color: '#3d454f', roughness: 0.6, metalness: 0.5, envMapIntensity: 0.6 }),
      trim: metal({ color: '#eef2f6', roughness: 0.4, metalness: 0.1, emissive: '#ffffff', emissiveIntensity: 0.05 }),
      gold: metal({ color: '#f2b705', roughness: 0.4, metalness: 0.3 }),
      glass: metal({ color: '#0a1018', roughness: 0.14, metalness: 0.4, envMapIntensity: 3, emissive: '#ffb765', emissiveIntensity: 0.35 }),
      lamp: new MeshBasicMaterial({ color: [7, 6, 4.6] as unknown as string }),
    } as Partial<Record<Part, MeshStandardMaterial | MeshBasicMaterial>>
  }, [])
}

function Yard({ still, light }: { still: boolean; light: boolean }) {
  const group = useRef<Group>(null)
  const leader = useRef<Group>(null)
  const leaderAxles = useRef<Group>(null)
  const materials = useMaterials()
  const yard = light ? YARD.slice(0, 11) : YARD
  const { parts, lights, axles, dummy, ahead, behind, on } = useMemo(() => {
    const { merged, axle } = locomotive()
    const count = yard.length
    const parts = (Object.keys(materials) as Part[]).map((part) => new InstancedMesh(merged[part], materials[part], count))
    const axles = new InstancedMesh(axle, materials.steel, count * AXLES.length)
    const plane = new PlaneGeometry(64, 14).translate(18, 0, 0)
    const on = new InstancedBufferAttribute(new Float32Array(count), 1)
    plane.setAttribute('aStatus', new InstancedBufferAttribute(new Float32Array(yard.flatMap((spot) => new Color(spot[3]).toArray())), 3))
    plane.setAttribute('aOn', on)
    const lights = new InstancedMesh(
      plane,
      new ShaderMaterial({ uniforms: { uTime: { value: 0 } }, vertexShader: lightVertex, fragmentShader: lightFragment, transparent: true, depthWrite: false, blending: AdditiveBlending }),
      count,
    )
    for (const mesh of [...parts, axles, lights]) mesh.frustumCulled = false
    return { parts, lights, axles, dummy: new Object3D(), ahead: new Vector3(), behind: new Vector3(), on }
    // The yard doesn't change while the page is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Set before the first drawing: adding colours later would rebuild the material mid-ride.
  useLayoutEffect(() => {
    const paint = parts.filter((mesh) => mesh.material === materials.paint)
    yard.forEach((spot, i) => paint.forEach((mesh) => mesh.setColorAt(i, new Color(spot[2]))))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parts])

  // On a slow computer some of them stay away.
  useLayoutEffect(() => {
    for (const mesh of [...parts, lights]) mesh.count = yard.length
    axles.count = yard.length * AXLES.length
  }, [parts, lights, axles, yard.length])

  const from = useMemo(() => along('mapStart'), [])
  const end = useMemo(() => along('mapEnd'), [])
  useFrame(() => {
    if (!group.current || !leader.current || Math.abs(ride.u - 3.5) > 0.7) return
    const wheel = new Object3D()
    yard.forEach(([x, y, , , when], i) => {
      // Rolls in from behind the camera and slows down into its spot.
      const t = still ? 1 : 1 - (1 - MathUtils.clamp((ride.u - 3.05) / (when + 0.06 - 3.05), 0, 1)) ** 2.6
      const go = (1 - t) * 300
      const [px, py, pz] = onMap(x - go, y, 0.03)
      dummy.position.set(px, py, pz)
      dummy.rotation.set(0, Math.PI / 2, 0)
      dummy.scale.setScalar(SCALE)
      dummy.updateMatrix()
      for (const mesh of parts) mesh.setMatrixAt(i, dummy.matrix)
      AXLES.forEach((ax, a) => {
        wheel.position.set(ax, WHEEL, 0)
        wheel.rotation.z = (go * MAP.scale) / (WHEEL * SCALE)
        wheel.updateMatrix()
        wheel.matrix.premultiply(dummy.matrix)
        axles.setMatrixAt(i * AXLES.length + a, wheel.matrix)
      })
      dummy.position.y += 0.03
      dummy.rotation.set(-Math.PI / 2, 0, Math.PI / 2)
      dummy.updateMatrix()
      lights.setMatrixAt(i, dummy.matrix)
      on.setX(i, MathUtils.smoothstep(ride.u, when, when + 0.07))
    })
    for (const mesh of [...parts, axles, lights]) mesh.instanceMatrix.needsUpdate = true
    on.needsUpdate = true

    // One locomotive follows the tip of the line, round the bends and into the tunnel.
    const place = Math.max(ride.drawn - 2.9, from)
    leader.current.visible = ride.u > 3.04 && place < end + 22
    pointAlong(place + 1.4, ahead)
    pointAlong(place - 1.4, behind)
    leader.current.position.copy(ahead).add(behind).multiplyScalar(0.5)
    leader.current.position.y = MAP.y + 0.03
    leader.current.rotation.y = Math.atan2(-(ahead.z - behind.z), ahead.x - behind.x)
    for (const child of leaderAxles.current!.children) child.rotation.z = -place / (WHEEL * SCALE)
  })

  const { merged, axle } = locomotive()
  const navy = useMemo(() => new MeshStandardMaterial({ color: NAVY, roughness: 0.26, metalness: 0.4, envMapIntensity: 2.2 }), [])
  return (
    <group ref={group}>
      {parts.map((mesh, i) => (
        <primitive key={i} object={mesh} />
      ))}
      <primitive object={axles} />
      <primitive object={lights} />
      <group ref={leader} scale={SCALE}>
        {(Object.keys(materials) as Part[]).map((part) => (
          <mesh key={part} geometry={merged[part]} material={part === 'paint' || part === 'door' ? navy : materials[part]} />
        ))}
        <group ref={leaderAxles}>
          {AXLES.map((x) => (
            <mesh key={x} geometry={axle} material={materials.steel} position={[x, WHEEL, 0]} />
          ))}
        </group>
      </group>
    </group>
  )
}

export function ShopMap({ still, light }: { still: boolean; light: boolean }) {
  const wide = useThree(({ size }) => size.width > size.height)
  return (
    <Chapter index={SHOP} before={0} after={0}>
      <Floor />
      <Yard still={still} light={light} />
      {/* Both screens at once: the whole shop, and one locomotive on the move. */}
      {(['shop-main', 'shop-move'] as const).map((name, i) => (
        <Float key={name} at={wide ? [1.6 + i * 20.6, -15.6, -274 + i] : [12.6, -10.4 - i * 12.2, -274]} turn={[0, wide ? 0.05 - i * 0.2 : -0.1, 0]} seed={i} still={still}>
          <Screen names={[name]} width={wide ? 19.4 : 19.6} height={wide ? 10.91 : 11.03} radius={0.25} ink={[[1.5, 0.5][i]]} project="shop-map" chapter={SHOP} show={3.26 + i * 0.06} />
        </Float>
      ))}
    </Chapter>
  )
}
