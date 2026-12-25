import { useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { BackSide, Color, DirectionalLight, Fog, MathUtils, Mesh, ShaderMaterial } from 'three'
import { colourAt } from '../journey'
import { Ash } from './Ash'
import { Dust } from './Dust'
import { ride } from './ride'

type Mood = { deep: Color; glow: Color; key: Color; fog: [number, number]; light: number }
const mood = (deep: string, glow: string, key: string, fog: [number, number], light = 1.1): Mood => ({
  deep: new Color(deep),
  glow: new Color(glow),
  key: new Color(key),
  fog,
  light,
})

// One set of colours per chapter, in the same order as CHAPTERS.
const MOODS = [
  mood('#010206', '#050d2e', '#9fb2ff', [16, 60]),
  mood('#01030a', '#0a2350', '#93bbff', [18, 74], 1.2),
  mood('#01040b', '#0b3148', '#8fc4ff', [22, 90], 1.3),
  mood('#040302', '#2b2110', '#ffe0a6', [34, 100], 1.5),
  mood('#020407', '#10283a', '#bcd8ff', [30, 80], 1.6),
  mood('#010d0c', '#06493c', '#a6ffe0', [34, 150], 1.2),
  mood('#050101', '#43060a', '#ff9c86', [22, 80], 1.4),
  mood('#02040c', '#10305c', '#a9cbff', [20, 70]),
  mood('#02030c', '#142a6a', '#b4ccff', [22, 80]),
  mood('#02030d', '#1c2a78', '#c4d0ff', [24, 80]),
]

/** Fog values for the custom materials, kept in step with the scene's own fog. */
export const fogUniforms = {
  uFogColor: { value: new Color() },
  uFogNear: { value: 14 },
  uFogFar: { value: 46 },
}

const skyVertex = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const skyFragment = /* glsl */ `
  uniform vec3 uDeep;
  uniform vec3 uGlow;
  uniform float uTime;
  varying vec3 vDir;
  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float noise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  float smoke(vec3 p) {
    return noise(p) * 0.5 + noise(p * 2.1 + 7.0) * 0.27 + noise(p * 4.3 + 3.0) * 0.15 + noise(p * 8.9) * 0.08;
  }
  void main() {
    vec3 d = normalize(vDir);
    // Thin smoke: noise that is pulled along by more noise.
    vec3 q = d * 3.0 + vec3(0.0, uTime * 0.012, 0.0);
    float pull = smoke(q);
    float cloud = smoke(q + vec3(pull * 2.6, pull * 1.8, uTime * 0.02));
    float wisp = pow(1.0 - abs(cloud * 2.0 - 1.0), 7.0);
    float center = smoothstep(0.5, 1.0, -d.z);
    vec3 color = mix(uDeep, uGlow, center * (0.2 + 1.3 * smoothstep(0.3, 0.75, cloud) * cloud));
    color += uGlow * wisp * 0.1 * (0.3 + center);
    gl_FragColor = vec4(color, 1.0);
  }
`

/** How many ash flakes for each speck of dust. Phones see a narrow slice, so they never go below 6000. */
const ASH = 0.4

export function Atmosphere({ dust, still }: { dust: number; still: boolean }) {
  const sky = useRef<Mesh>(null)
  const key = useRef<DirectionalLight>(null)
  const skyMaterial = useRef<ShaderMaterial>(null)
  const scene = useThree((state) => state.scene)

  const skyUniforms = useMemo(
    () => ({ uDeep: { value: new Color() }, uGlow: { value: new Color() }, uTime: { value: 0 } }),
    [],
  )
  const keyColor = useMemo(() => new Color(), [])
  const fog = useMemo(() => new Fog('#000000', 14, 46), [])

  useFrame(({ camera }, delta) => {
    if (!sky.current || !key.current || !skyMaterial.current) return
    const at = MathUtils.clamp(colourAt(ride.u), 0, MOODS.length - 1)
    const from = MOODS[Math.floor(at)]
    const to = MOODS[Math.ceil(at)]
    const mix = at % 1
    const s = skyMaterial.current.uniforms
    s.uDeep.value.lerpColors(from.deep, to.deep, mix)
    s.uGlow.value.lerpColors(from.glow, to.glow, mix)
    key.current.color.lerpColors(from.key, to.key, mix)
    key.current.intensity = MathUtils.lerp(from.light, to.light, mix)
    keyColor.copy(key.current.color)
    fog.color.lerpColors(s.uDeep.value, s.uGlow.value, 0.3)
    fog.near = fogUniforms.uFogNear.value = MathUtils.lerp(from.fog[0], to.fog[0], mix)
    fog.far = fogUniforms.uFogFar.value = MathUtils.lerp(from.fog[1], to.fog[1], mix)
    fogUniforms.uFogColor.value.copy(fog.color)
    scene.fog = fog
    if (!still) s.uTime.value += Math.min(delta, 0.1)
    sky.current.position.copy(camera.position)
  })

  return (
    <>
      <mesh ref={sky} renderOrder={-1} frustumCulled={false}>
        <sphereGeometry args={[60, 32, 32]} />
        <shaderMaterial
          ref={skyMaterial}
          uniforms={skyUniforms}
          vertexShader={skyVertex}
          fragmentShader={skyFragment}
          side={BackSide}
          depthWrite={false}
        />
      </mesh>
      <Ash count={Math.max(Math.round(dust * ASH), 6000)} still={still} />
      <Dust count={dust} still={still} keyColor={keyColor} glowColor={skyUniforms.uGlow.value} />
      <ambientLight intensity={0.12} />
      <directionalLight ref={key} position={[6, 9, 4]} intensity={1.1} />
    </>
  )
}
