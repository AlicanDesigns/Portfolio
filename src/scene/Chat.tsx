import { useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { CanvasTexture, Color, Group, MathUtils, ShaderMaterial, SRGBColorSpace, Vector3 } from 'three'
import { CHAT } from '../journey'
import { fogUniforms } from './Atmosphere'
import { ride } from './ride'
import { Chapter, Float, Screen, type Triple } from './screens'

// AI booking: a clear night at sea, under northern lights. The line is the
// assistant's voice, and the conversation from the real prototype floats up out
// of it. Green is the opposite of the red of Apollo, which comes next, so the two
// can't be mistaken for each other.

/** The moon: the headlight of the locomotive turns into it. */
export const MOON = new Vector3(-54, 6, -520)
/** Its visible disc: 0.132 of half its plane. */
export const MOON_RADIUS = 5.28
export const MOONLIGHT = new Color('#d8ffee')

const aurora = /* glsl */ `
  uniform float uTime;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  // One curtain: a waving lower edge, with rays that rise from it and fade.
  float curtain(vec2 p, float seed, out float up) {
    float x = p.x + 0.35 * sin(p.x * 1.7 + uTime * 0.07 + seed) + 0.6 * noise(vec2(p.x * 0.8 + seed, uTime * 0.05));
    // Folded like a curtain, not rounded like a hill.
    float edge = 0.05 * sin(x * 2.1 + seed * 2.0 + uTime * 0.06) + 0.13 * noise(vec2(x * 3.1 + seed * 5.0, uTime * 0.08)) + 0.045 * noise(vec2(x * 11.0 - seed, uTime * 0.12));
    up = p.y - edge;
    float rays = 0.16 + 1.3 * noise(vec2(x * 16.0 + seed * 9.0, uTime * 0.35)) * noise(vec2(x * 5.0 - uTime * 0.1, seed));
    // A bright, thin hem, and rays of different length above it.
    float tall = 2.6 + 5.0 * noise(vec2(x * 7.0 + seed, uTime * 0.2));
    float body = smoothstep(-0.01, 0.012, up) * (exp(-up * tall) * 0.46 + exp(-up * 30.0) * 0.5);
    float part = noise(vec2(x * 1.5 - uTime * 0.04, seed * 3.0));
    return body * rays * smoothstep(0.22, 0.75, part) * 1.5;
  }
  vec3 lights(vec2 p) {
    float a, b, c;
    float first = curtain(p - vec2(0.0, 0.16), 1.3, a);
    float second = curtain(p * vec2(1.3, 1.1) - vec2(0.7, 0.34), 4.1, b);
    float third = curtain(p * vec2(0.8, 1.3) - vec2(-0.4, 0.06), 7.7, c);
    vec3 low = vec3(0.12, 1.5, 0.72), high = vec3(0.3, 0.32, 1.25);
    return mix(low, high, smoothstep(0.05, 0.55, a)) * first * 1.7 + mix(vec3(0.05, 1.1, 0.95), high, smoothstep(0.05, 0.45, b)) * second * 1.2 + low * third * 0.7;
  }
`

const seaFragment = /* glsl */ `
  uniform vec3 uTip;
  varying vec3 vWorld;
  ${aurora}
  void main() {
    vec2 p = vWorld.xz;
    float far = length(cameraPosition - vWorld);
    float calm = exp(-far * 0.012);
    vec2 slope = vec2(0.0);
    slope += vec2(0.8, 0.3) * cos(dot(p, vec2(0.8, 0.3)) + uTime * 0.7) * 0.05;
    slope += vec2(-0.5, 1.1) * cos(dot(p, vec2(-0.5, 1.1)) + uTime * 0.9) * 0.05;
    slope += vec2(1.7, 2.1) * cos(dot(p, vec2(1.7, 2.1)) - uTime * 1.3) * 0.028;
    slope += vec2(-2.9, 3.3) * cos(dot(p, vec2(-2.9, 3.3)) + uTime * 1.7) * 0.016;
    vec3 n = normalize(vec3(-slope.x * calm, 1.0, -slope.y * calm));
    vec3 v = normalize(vWorld - cameraPosition);
    vec3 r = reflect(v, n);
    float fresnel = 0.05 + 0.95 * pow(1.0 - max(dot(-v, n), 0.0), 4.0);
    vec3 moon = normalize(vec3(${[-54, 6, -520].map((n) => n.toFixed(1)).join(', ')}) - cameraPosition);
    // The northern lights again, upside down and stretched by the waves.
    vec2 sky = vec2(r.x / max(-r.z, 0.2) * 1.15, max(r.y, 0.0) * 1.25 - 0.02);
    vec3 above = lights(sky) * 0.85 + vec3(0.01, 0.1, 0.08);
    float glint = pow(max(dot(r, moon), 0.0), 420.0) * 6.0 + pow(max(dot(r, moon), 0.0), 24.0) * 0.16;
    vec3 color = vec3(0.001, 0.012, 0.012) + above * fresnel * 0.8 + vec3(0.75, 1.0, 0.9) * glint;
    color += vec3(0.1, 0.42, 1.0) * exp(-distance(p, vec2(clamp(p.x, uTip.x, 13.0), -428.0 + 2.0)) * 0.5) * 0.22;
    gl_FragColor = vec4(mix(color, vec3(0.012, 0.13, 0.1), smoothstep(70.0, 150.0, far)), 1.0);
  }
`

const skyFragment = /* glsl */ `
  varying vec2 vUv;
  ${aurora}
  void main() {
    vec2 p = vec2((vUv.x - 0.5) * 7.54, vUv.y);
    vec3 color = lights(p) * smoothstep(0.0, 0.05, vUv.y) * smoothstep(1.0, 0.7, vUv.y);
    // Stars, fewer near the horizon.
    vec2 q = vUv * vec2(708.0, 105.0);
    vec2 cell = floor(q);
    float star = step(0.985, hash(cell)) * smoothstep(0.32, 0.0, length(fract(q) - 0.5)) * (0.6 + 0.4 * sin(uTime * 2.0 + hash(cell + 3.0) * 40.0));
    color += vec3(0.8, 1.0, 0.95) * star * smoothstep(0.02, 0.4, vUv.y);
    gl_FragColor = vec4(color, 1.0);
  }
`

const moonFragment = /* glsl */ `
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float disc = 1.0 - smoothstep(0.13, 0.134, r);
    float seas = noise(p * 26.0) * 0.6 + noise(p * 60.0) * 0.4;
    vec3 color = vec3(1.25, 1.42, 1.32) * (0.55 + 0.6 * smoothstep(0.25, 0.6, seas)) * disc;
    color += vec3(0.25, 0.85, 0.62) * pow(max(1.0 - r, 0.0), 5.0) * 0.45;
    gl_FragColor = vec4(color, 1.0);
  }
`

function bubbleTexture(text: string, mine: boolean) {
  const canvas = document.createElement('canvas')
  const g = canvas.getContext('2d')!
  const font = '500 44px "Hanken Grotesk Variable", system-ui, sans-serif'
  g.font = font
  const width = Math.ceil(g.measureText(text).width) + 96
  const height = 132
  canvas.width = width
  canvas.height = height
  g.font = font
  g.fillStyle = mine ? '#0f8f68' : '#e8f4ef'
  g.beginPath()
  // One square corner, on the speaker's side, as in the prototype.
  g.roundRect(2, 2, width - 4, height - 4, mine ? [40, 40, 6, 40] : [40, 40, 40, 6])
  g.fill()
  g.fillStyle = mine ? '#ffffff' : '#10131a'
  g.textBaseline = 'middle'
  g.fillText(text, 48, height / 2 + 3)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  return { texture, size: [width / 118, height / 118] as [number, number] }
}

// Lines from the prototype itself.
const TALK: { text: string; mine: boolean; at: Triple; when: number }[] = [
  { text: 'Shall we book your next vacation?', mine: false, at: [-5.2, -23.4, -429.5], when: 5.15 },
  { text: 'Yes', mine: true, at: [-2.6, -24.8, -428], when: 5.18 },
  { text: 'Would you like to go back to Orlando?', mine: false, at: [-5.1, -26.1, -429], when: 5.21 },
  { text: 'No.', mine: true, at: [-2.6, -27.4, -427.5], when: 5.24 },
]

function Bubble({ text, mine, at, when, still, seed }: (typeof TALK)[number] & { still: boolean; seed: number }) {
  const { texture, size } = useMemo(() => bubbleTexture(text, mine), [text, mine])
  const group = useRef<Group>(null)
  useFrame(() => {
    if (!group.current) return
    const t = MathUtils.smoothstep(ride.u, when, when + 0.07)
    // Each message rises out of the voice below.
    group.current.position.y = (1 - t) * (-30 - at[1]) * 0.7
    group.current.scale.setScalar(Math.max(t, 0.001))
  })
  return (
    <Float at={at} seed={seed} still={still}>
      <group ref={group}>
        <mesh>
          <planeGeometry args={size} />
          <meshBasicMaterial map={texture} transparent alphaTest={0.4} color="#d5d5d5" />
        </mesh>
      </group>
    </Float>
  )
}

export function Chat({ still }: { still: boolean }) {
  // Upright screens have no room for the larger monitor.
  const wide = useThree(({ size }) => size.width > size.height)
  const { sea, sky, moon } = useMemo(() => {
    const vertexShader = `varying vec2 vUv; varying vec3 vWorld; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`
    return {
      sea: new ShaderMaterial({ uniforms: { uTime: { value: 40 }, uTip: { value: ride.tip }, ...fogUniforms }, vertexShader, fragmentShader: seaFragment }),
      sky: new ShaderMaterial({ uniforms: { uTime: { value: 0 } }, vertexShader, fragmentShader: skyFragment, transparent: true, depthWrite: false, blending: 2 }),
      moon: new ShaderMaterial({ vertexShader, fragmentShader: moonFragment, transparent: true, depthWrite: false, blending: 2 }),
    }
  }, [])
  useFrame((_, delta) => {
    if (!still) sky.uniforms.uTime.value = sea.uniforms.uTime.value += Math.min(delta, 0.1)
  })
  return (
    <Chapter index={CHAT} before={0} after={0}>
      <mesh position={[0, -32, -470]} rotation-x={-Math.PI / 2} material={sea}>
        <planeGeometry args={[420, 240]} />
      </mesh>
      <mesh position={[0, 26, -532]} material={sky} renderOrder={-0.6}>
        <planeGeometry args={[800, 118]} />
      </mesh>
      <mesh position={MOON} material={moon} renderOrder={-0.5}>
        <planeGeometry args={[80, 80]} />
      </mesh>
      {TALK.map((line, i) => (
        <Bubble key={line.text} {...line} seed={i} still={still} />
      ))}
      <Float at={wide ? [7.7, -25.3, -431] : [6, -25.6, -431]} turn={[0, -0.14, 0]} seed={2} still={still}>
        <Screen
          names={['chat-start', 'chat-done']}
          width={wide ? 12.8 : 10.2}
          height={wide ? 7.11 : 5.67}
          ink={[0, 0.25]}
          project="chat"
          chapter={CHAT}
          show={5.14}
          step={() => MathUtils.smoothstep(ride.u, 5.36, 5.5)}
        />
      </Float>
    </Chapter>
  )
}
