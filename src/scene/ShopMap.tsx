import { useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { BufferAttribute, BufferGeometry, Color, InstancedMesh, MathUtils, Object3D, ShaderMaterial } from 'three'
import { MAP, onMap, SHOP } from '../journey'
import { fogUniforms } from './Atmosphere'
import { ride } from './ride'
import { Chapter, Float, picture, Screen } from './screens'

// Shop Map: the hand-drawn whiteboard dissolves and the real map lies behind it.
// The line runs along the tracks and locomotives slide into their spots.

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
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  varying vec2 vUv;
  varying vec3 vWorld;
  varying float vDist;
  void main() {
    // Red marks the tracks and spots, green the buildings and labels.
    vec4 map = texture2D(uMap, vUv);
    // The drawing appears just ahead of the line.
    float drawn = smoothstep(uReach - 9.0, uReach + 3.0, vWorld.z);
    float front = exp(-pow(abs(vWorld.z - uReach + 3.0) / 2.5, 2.0));
    float near = exp(-pow(distance(vWorld, uTip) / 7.0, 2.0));
    vec3 gold = vec3(1.0, 0.62, 0.17);
    vec3 color = gold * map.r * (0.62 + front * 2.2) + vec3(0.42, 0.5, 0.58) * map.g * (0.42 + front);
    color += vec3(0.1, 0.42, 1.0) * near * (0.05 + (map.r + map.g) * 1.4);
    color *= drawn;
    // Faint grid, as on a drawing board.
    vec2 grid = abs(fract(vWorld.xz / 1.3) - 0.5);
    vec2 soft = max(fwidth(vWorld.xz / 1.3), 0.0001);
    float lines = max(1.0 - smoothstep(0.0, soft.x * 1.2, 0.5 - grid.x), 1.0 - smoothstep(0.0, soft.y * 1.2, 0.5 - grid.y));
    color += vec3(0.05, 0.065, 0.08) * lines * (1.0 - smoothstep(0.1, 0.5, max(soft.x, soft.y))) * 0.5;
    vec3 base = vec3(0.006, 0.008, 0.011);
    gl_FragColor = vec4(mix(base + color, uFogColor, smoothstep(uFogNear, uFogFar, vDist)), 1.0);
  }
`

function Floor() {
  const geometry = useMemo(() => {
    // A little larger than the drawing, so the floor has no visible edge.
    const x0 = -900
    const x1 = MAP.width + 1400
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
        uniforms: { uMap: { value: picture('shop-tracks') }, uTip: { value: ride.tip }, uReach: { value: -170 }, ...fogUniforms },
        vertexShader: groundVertex,
        fragmentShader: groundFragment,
        side: 2,
      }),
    [],
  )
  useFrame(() => {
    material.uniforms.uReach.value = MathUtils.mapLinear(MathUtils.clamp(ride.u, 3.08, 3.66), 3.08, 3.66, -185, -330)
  })
  return <mesh geometry={geometry} material={material} frustumCulled={false} />
}

// Maintenance states, by colour, as on the real cards.
const STATUS = ['#33c46b', '#33c46b', '#f2c230', '#e5533d', '#4a90ff', '#c9d3dc'].map((c) => new Color(c))
const SPOTS: [number, number][] = [
  ...[310, 327.5, 345, 362.5, 380, 397.5].flatMap((y, row) => [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((i) => (i * 5 + row * 3) % 7 < 4).map((i): [number, number] => [959 + i * 21.7, y])),
  ...[...Array(32).keys()].filter((i) => (i * 5) % 9 < 4).map((i): [number, number] => [440 + i * 21.7, 110]),
  ...[...Array(15).keys()].filter((i) => (i * 3) % 7 < 4).map((i): [number, number] => [787 + i * 21.7, 85]),
].filter(([, y]) => y !== 310) // the line itself runs here

function Locomotives() {
  const mesh = useRef<InstancedMesh>(null)
  const dummy = useMemo(() => new Object3D(), [])
  // Set before the first drawing: adding colours later would rebuild the material mid-ride.
  useLayoutEffect(() => {
    SPOTS.forEach((_, i) => mesh.current?.setColorAt(i, STATUS[(i * 7) % STATUS.length]))
  }, [])
  useFrame(() => {
    if (!mesh.current || Math.abs(ride.u - 3.5) > 0.8) return
    SPOTS.forEach(([x, y], i) => {
      const start = 3.3 + ((x - 440) / 700) * 0.2 + (i % 5) * 0.012
      const t = MathUtils.smootherstep(ride.u, start, start + 0.13)
      const [px, py, pz] = onMap(x - (1 - t) * 260, y, 0.22)
      dummy.position.set(px, py, pz)
      dummy.scale.setScalar(MathUtils.smoothstep(t, 0, 0.25) || 0.0001)
      dummy.updateMatrix()
      mesh.current!.setMatrixAt(i, dummy.matrix)
    })
    mesh.current.instanceMatrix.needsUpdate = true
  })
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, SPOTS.length]} frustumCulled={false}>
      <boxGeometry args={[0.72, 0.4, 1.12]} />
      <meshStandardMaterial roughness={0.35} metalness={0.2} />
    </instancedMesh>
  )
}

const boardFragment = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uGone;
  uniform float uReady;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  void main() {
    vec3 color = texture2D(uMap, vUv).rgb * 0.72;
    float n = noise(vUv * vec2(18.0, 8.0)) * 0.6 + noise(vUv * vec2(60.0, 27.0)) * 0.4;
    // The drawn lines are dark. They hold on a little longer than the white board.
    float ink = 1.0 - smoothstep(0.16, 0.42, dot(color, vec3(0.333)));
    float left = n + ink * 0.25 - uGone * 1.35;
    if (left < 0.0) discard;
    color += vec3(0.5, 1.5, 3.5) * (1.0 - smoothstep(0.0, 0.07, left)) * step(0.001, uGone);
    gl_FragColor = vec4(color, uReady);
  }
`

function Whiteboard() {
  const material = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: { uMap: { value: picture('shop-whiteboard') }, uGone: { value: 0 }, uReady: { value: 0 } },
        vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: boardFragment,
        transparent: true,
      }),
    [],
  )
  const mesh = useRef<import('three').Mesh>(null)
  useFrame(() => {
    if (!mesh.current) return
    material.uniforms.uGone.value = MathUtils.smoothstep(ride.u, 3.21, 3.34)
    material.uniforms.uReady.value = picture('shop-whiteboard').userData.ready ? 1 : 0
    mesh.current.visible = ride.u < 3.35
  })
  return (
    <mesh ref={mesh} position={[7.9, -19.4, -202]} rotation-y={-0.08} material={material} renderOrder={2}>
      <planeGeometry args={[15.1, 6.78]} />
    </mesh>
  )
}

export function ShopMap({ still }: { still: boolean }) {
  return (
    <Chapter index={SHOP} before={0.12} after={0.06}>
      <Floor />
      <Locomotives />
      <Whiteboard />
      <Float at={[8.6, -18.5, -281]} turn={[0, -0.2, 0]} still={still}>
        <Screen
          names={['shop-main', 'shop-move']}
          width={18.4}
          height={10.35}
          radius={0.2}
          ink={[1.5, 0.5]}
          project="shop-map"
          chapter={SHOP}
          show={3.54}
          step={() => MathUtils.smoothstep(ride.u, 3.77, 3.83)}
        />
      </Float>
    </Chapter>
  )
}
