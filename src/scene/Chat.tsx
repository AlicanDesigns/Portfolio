import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { CanvasTexture, Group, MathUtils, ShaderMaterial, SRGBColorSpace } from 'three'
import { CHAT } from '../journey'
import { fogUniforms } from './Atmosphere'
import { ride } from './ride'
import { Chapter, Float, Screen, type Triple } from './screens'

// AI booking: a warm evening at sea. The line is the assistant's voice, and the
// conversation from the real prototype floats up out of it.

const seaFragment = /* glsl */ `
  uniform float uTime;
  uniform vec3 uFogColor;
  uniform vec3 uTip;
  varying vec3 vWorld;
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
    vec3 sun = normalize(vec3(24.0, -23.0, -520.0) - cameraPosition);
    float high = max(r.y, 0.0);
    vec3 sky = mix(vec3(0.85, 0.27, 0.12), vec3(0.06, 0.03, 0.09), smoothstep(0.0, 0.42, high));
    float glint = pow(max(dot(r, sun), 0.0), 220.0) * 5.0 + pow(max(dot(r, sun), 0.0), 18.0) * 0.45;
    vec3 color = vec3(0.012, 0.008, 0.022) + sky * fresnel * 0.55 + vec3(1.0, 0.5, 0.22) * glint;
    color += vec3(0.1, 0.42, 1.0) * exp(-distance(p, vec2(clamp(p.x, uTip.x, 13.0), -428.0 + 2.0)) * 0.5) * 0.22;
    gl_FragColor = vec4(mix(color, vec3(0.42, 0.13, 0.08), smoothstep(60.0, 140.0, far)), 1.0);
  }
`

const sunFragment = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float disc = 1.0 - smoothstep(0.245, 0.255, r);
    float glow = pow(max(1.0 - r, 0.0), 3.0);
    vec3 color = mix(vec3(1.5, 0.42, 0.18), vec3(2.0, 1.1, 0.5), smoothstep(-0.2, 0.25, p.y)) * disc + vec3(0.9, 0.3, 0.13) * glow * 0.7;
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
  g.fillStyle = mine ? '#1257b8' : '#e9edf4'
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
  { text: 'Shall we book your next vacation?', mine: false, at: [-5.2, -23.4, -429.5], when: 5.14 },
  { text: 'Yes', mine: true, at: [-2.6, -24.8, -428], when: 5.2 },
  { text: 'Would you like to go back to Orlando?', mine: false, at: [-5.1, -26.1, -429], when: 5.27 },
  { text: 'No.', mine: true, at: [-2.6, -27.4, -427.5], when: 5.33 },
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
          <meshBasicMaterial map={texture} transparent color="#d5d5d5" />
        </mesh>
      </group>
    </Float>
  )
}

export function Chat({ still }: { still: boolean }) {
  const { sea, sun } = useMemo(() => {
    const vertexShader = `varying vec2 vUv; varying vec3 vWorld; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`
    return {
      sea: new ShaderMaterial({ uniforms: { uTime: { value: 0 }, uTip: { value: ride.tip }, ...fogUniforms }, vertexShader, fragmentShader: seaFragment }),
      sun: new ShaderMaterial({ vertexShader, fragmentShader: sunFragment, transparent: true, depthWrite: false, blending: 2 }),
    }
  }, [])
  useFrame((_, delta) => {
    if (!still) sea.uniforms.uTime.value += Math.min(delta, 0.1)
  })
  return (
    <Chapter index={CHAT} before={0.04} after={0.0}>
      <mesh position={[0, -32, -470]} rotation-x={-Math.PI / 2} material={sea}>
        <planeGeometry args={[420, 240]} />
      </mesh>
      <mesh position={[24, -23, -520]} material={sun} renderOrder={-0.5}>
        <planeGeometry args={[90, 90]} />
      </mesh>
      {TALK.map((line, i) => (
        <Bubble key={line.text} {...line} seed={i} still={still} />
      ))}
      <Float at={[6, -25.6, -431]} turn={[0, -0.14, 0]} seed={2} still={still}>
        <Screen
          names={['chat-start', 'chat-resort', 'chat-room', 'chat-done']}
          width={10.2}
          height={5.67}
          ink={[0, 0.25, 0.25, 0.25]}
          project="chat"
          chapter={CHAT}
          show={5.1}
          step={() =>
            MathUtils.smoothstep(ride.u, 5.34, 5.42) + MathUtils.smoothstep(ride.u, 5.48, 5.56) + MathUtils.smoothstep(ride.u, 5.63, 5.71)
          }
        />
      </Float>
    </Chapter>
  )
}
