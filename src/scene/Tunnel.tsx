import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { BackSide, CylinderGeometry, Group, MathUtils, Path, Shape, ShaderMaterial } from 'three'
import { MAP, TUNNEL } from '../journey'
import { fogUniforms } from './Atmosphere'
import { ride } from './ride'

// The railway tunnel between the Shop Map and SP&E. The small locomotive of the
// map goes in, and on the other side the same one passes in full size.

const LENGTH = TUNNEL.from - TUNNEL.to
const MIDDLE = (TUNNEL.from + TUNNEL.to) / 2

const vertexShader = /* glsl */ `
  varying vec3 vWorld;
  varying float vDist;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    vec4 view = viewMatrix * w;
    vDist = -view.z;
    gl_Position = projectionMatrix * view;
  }
`
const wallFragment = /* glsl */ `
  uniform vec3 uTip;
  uniform float uOn;
  varying vec3 vWorld;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  void main() {
    vec2 p = vWorld.xy - vec2(${TUNNEL.x.toFixed(1)}, ${TUNNEL.y.toFixed(1)});
    float angle = atan(p.x, p.y);
    float z = vWorld.z - ${TUNNEL.from.toFixed(1)};
    // Concrete rings, with a dark joint between them.
    float ring = fract(z / 1.5);
    float joint = smoothstep(0.0, 0.05, ring) * smoothstep(1.0, 0.95, ring);
    float seam = smoothstep(0.0, 0.012, abs(fract(angle * 1.2732) - 0.5));
    float rough = 0.6 + 0.4 * noise(vec2(angle * 6.0, z * 1.8)) + 0.25 * noise(vec2(angle * 22.0, z * 7.0));
    vec3 wall = vec3(0.1, 0.095, 0.09) * rough * (0.35 + 0.65 * joint) * (0.6 + 0.4 * seam);
    // Lamps on both sides, one after another.
    float lampZ = (fract(z / 5.0 + 0.5) - 0.5) * 5.0;
    float side = abs(abs(angle) - 0.95) * ${TUNNEL.radius.toFixed(1)};
    float pool = exp(-(lampZ * lampZ * 0.5 + side * side * 0.35));
    vec3 color = wall * (0.12 + pool * 5.5 * vec3(1.0, 0.72, 0.4));
    float lamp = smoothstep(0.42, 0.36, abs(lampZ)) * smoothstep(0.1, 0.06, side);
    color += vec3(9.0, 5.6, 2.6) * lamp;
    // The line lights up the walls beside it.
    color += wall * vec3(0.5, 1.6, 4.0) * exp(-distance(vWorld, uTip) * 0.28) * 3.0;
    color += wall * vec3(0.25, 0.8, 2.0) * smoothstep(0.2, -1.0, p.y / ${TUNNEL.radius.toFixed(1)}) * step(uTip.z, vWorld.z);
    // Daylight at the end.
    color += wall * vec3(0.8, 1.3, 2.0) * exp(-(vWorld.z - ${TUNNEL.to.toFixed(1)}) * 0.35) * 2.0;
    gl_FragColor = vec4(color * uOn, 1.0);
  }
`
const floorFragment = /* glsl */ `
  uniform vec3 uTip;
  varying vec3 vWorld;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  void main() {
    float x = vWorld.x - ${TUNNEL.x.toFixed(1)};
    float tie = step(abs(x), 0.62) * smoothstep(0.3, 0.24, abs(fract(vWorld.z / 0.42) - 0.5));
    vec3 color = vec3(0.022, 0.021, 0.02) * (0.5 + hash(floor(vWorld.xz * 9.0))) + vec3(0.02, 0.014, 0.01) * tie;
    float lampZ = (fract((vWorld.z - ${TUNNEL.from.toFixed(1)}) / 5.0 + 0.5) - 0.5) * 5.0;
    color *= 0.4 + 2.6 * exp(-lampZ * lampZ * 0.4) * vec3(1.0, 0.75, 0.45);
    float railEdge = smoothstep(0.035, 0.02, abs(abs(x) - 0.3));
    color += railEdge * (vec3(0.18, 0.19, 0.2) + vec3(1.0, 0.7, 0.4) * exp(-lampZ * lampZ * 1.4));
    color += vec3(0.05, 0.2, 0.55) * exp(-abs(x) * 1.6) * step(uTip.z, vWorld.z);
    gl_FragColor = vec4(color, 1.0);
  }
`

/** A dark hillside with an arch cut out of it, and the lit stone edge of that arch. */
const hillFragment = /* glsl */ `
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  varying vec3 vWorld;
  varying float vDist;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float ridge(float x) { return 7.0 + 5.0 * sin(x * 0.05 + 1.0) + 2.0 * sin(x * 0.17) + 0.6 * sin(x * 0.6) + 5.0 * exp(-x * x / 196.0); }
  void main() {
    vec2 p = vWorld.xy - vec2(${TUNNEL.x.toFixed(1)}, ${TUNNEL.y.toFixed(1)});
    float vTop = ridge(p.x) - p.y;
    float r = length(p);
    float edge = r - ${TUNNEL.radius.toFixed(1)};
    // Rock, with moonlight along the ridge and the warm light of the portal below.
    vec2 q = vWorld.xy;
    float rock = noise(q * 0.5) * 0.5 + noise(q * 1.3 + 7.0) * 0.3 + noise(q * 3.4) * 0.2;
    float lit = noise(q * 0.5 + vec2(0.35, -0.5)) * 0.5 + noise(q * 1.3 + 7.0 + vec2(0.3, -0.4)) * 0.3 + noise(q * 3.4 + vec2(0.3, -0.3)) * 0.2;
    float slope = clamp((rock - lit) * 2.0 + 0.3, 0.0, 1.0);
    vec3 color = vec3(0.004, 0.007, 0.012) + vec3(0.014, 0.028, 0.05) * slope;
    color += vec3(0.34, 0.19, 0.08) * slope * exp(-edge * 0.42);
    color += vec3(0.05, 0.13, 0.26) * (smoothstep(0.7, 0.0, vTop) + 0.3 * exp(-vTop * 0.45)) * (0.4 + slope);
    // Stones around the arch.
    float stones = smoothstep(0.0, 0.05, edge) * smoothstep(0.8, 0.74, edge);
    float gap = smoothstep(0.0, 0.06, abs(fract(atan(p.x, p.y) * 4.4) - 0.5));
    color += stones * gap * vec3(0.42, 0.33, 0.22) * (0.7 + 0.5 * hash(floor(vec2(atan(p.x, p.y) * 4.4 + 0.5, 1.0))));
    color += vec3(0.5, 0.3, 0.12) * exp(-abs(edge) * 0.9) * 0.35;
    gl_FragColor = vec4(mix(color, uFogColor, smoothstep(uFogNear, uFogFar, vDist) * 0.45), 1.0);
  }
`

export function Tunnel() {
  const group = useRef<Group>(null)
  const { wall, floor, hill, tube, side } = useMemo(() => {
    const uniforms = { uTip: { value: ride.tip }, uOn: { value: 1 }, ...fogUniforms }
    const side = new Shape()
    side.moveTo(-90, -4)
    for (let x = -90; x <= 90; x += 2) side.lineTo(x, 7 + 5 * Math.sin(x * 0.05 + 1) + 2 * Math.sin(x * 0.17) + 0.6 * Math.sin(x * 0.6) + 5 * Math.exp(-((x / 14) ** 2)))
    side.lineTo(90, -4)
    side.holes.push(new Path().absarc(0, 0, TUNNEL.radius - 0.02, 0, Math.PI * 2))
    return {
      wall: new ShaderMaterial({ uniforms, vertexShader, fragmentShader: wallFragment, side: BackSide }),
      floor: new ShaderMaterial({ uniforms, vertexShader, fragmentShader: floorFragment }),
      hill: new ShaderMaterial({ uniforms, vertexShader, fragmentShader: hillFragment, side: 2 }),
      tube: new CylinderGeometry(TUNNEL.radius, TUNNEL.radius, LENGTH, 48, 1, true).rotateX(Math.PI / 2),
      side,
    }
  }, [])
  const front = useRef<Group>(null)
  useFrame(() => {
    if (!group.current || !front.current) return
    group.current.visible = ride.u > 3 && ride.u < 4.22
    front.current.visible = ride.u < 4
    wall.uniforms.uOn.value = MathUtils.smoothstep(ride.u, 3.05, 3.3)
  })
  return (
    <group ref={group} userData={{ warmUp: true }}>
      <mesh geometry={tube} material={wall} position={[TUNNEL.x, TUNNEL.y, MIDDLE]} />
      <mesh material={floor} position={[TUNNEL.x, MAP.y + 0.01, MIDDLE]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[TUNNEL.radius * 2, LENGTH]} />
      </mesh>
      <group ref={front}>
        <mesh material={hill} position={[TUNNEL.x, TUNNEL.y, TUNNEL.from + 0.05]}>
          <shapeGeometry args={[side, 24]} />
        </mesh>
      </group>
    </group>
  )
}
