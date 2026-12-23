import { useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { AdditiveBlending, BackSide, Color, DirectionalLight, Fog, MathUtils, Mesh, ShaderMaterial, Vector3 } from 'three'
import { colourAt } from '../journey'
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
  mood('#010207', '#0c1238', '#9fb2ff', [14, 46]),
  mood('#040201', '#331404', '#ffb066', [14, 46]),
  mood('#01040b', '#0b3148', '#8fc4ff', [22, 90], 1.3),
  mood('#030302', '#241d10', '#ffe0a6', [30, 95]),
  mood('#020407', '#10283a', '#bcd8ff', [30, 80], 1.6),
  mood('#0e0716', '#7a3226', '#ffb489', [30, 130]),
  mood('#050101', '#43060a', '#ff9c86', [22, 80], 1.4),
  mood('#02040c', '#10305c', '#a9cbff', [20, 70]),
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
  void main() {
    vec3 d = normalize(vDir);
    vec3 q = d * 2.4;
    q += 0.7 * sin(q.yzx * 1.7 + uTime * 0.05);
    q += 0.4 * sin(q.zxy * 3.1 - uTime * 0.04);
    float cloud = 0.5 + 0.5 * sin(q.x + q.y * 1.3 + q.z);
    float center = smoothstep(0.55, 1.0, -d.z);
    gl_FragColor = vec4(mix(uDeep, uGlow, center * (0.25 + 0.6 * cloud * cloud)), 1.0);
  }
`

const dustVertex = /* glsl */ `
  attribute float aSize;
  uniform float uTime;
  uniform float uScale;
  uniform vec3 uEye;
  varying float vAlpha;
  const vec3 BOX = vec3(36.0, 26.0, 44.0);
  void main() {
    vec3 p = position * BOX;
    p.x += sin(uTime * 0.15 + position.y * 26.0) * 0.4;
    p.y += cos(uTime * 0.12 + position.x * 36.0) * 0.4;
    // The cloud repeats, so there is always dust around the camera.
    p = mod(p - uEye + BOX * 0.5, BOX) - BOX * 0.5 + uEye;
    vec4 view = viewMatrix * vec4(p, 1.0);
    float dist = -view.z;
    // Dust close to the lens is bigger and fainter, like it is out of focus.
    vAlpha = smoothstep(0.6, 5.0, dist) * (1.0 - smoothstep(12.0, 21.0, dist));
    gl_PointSize = min(aSize * uScale / max(dist, 0.1), 46.0 * uScale / 900.0);
    gl_Position = projectionMatrix * view;
  }
`

const dustFragment = /* glsl */ `
  uniform vec3 uColor;
  varying float vAlpha;
  void main() {
    float r = length(gl_PointCoord - 0.5);
    float disc = smoothstep(0.5, 0.05, r);
    if (disc < 0.02) discard;
    gl_FragColor = vec4(uColor, disc * vAlpha * 0.8);
  }
`

export function Atmosphere({ dust, still }: { dust: number; still: boolean }) {
  const sky = useRef<Mesh>(null)
  const key = useRef<DirectionalLight>(null)
  const skyMaterial = useRef<ShaderMaterial>(null)
  const dustMaterial = useRef<ShaderMaterial>(null)
  const { scene, gl } = useThree()

  const skyUniforms = useMemo(
    () => ({ uDeep: { value: new Color() }, uGlow: { value: new Color() }, uTime: { value: 0 } }),
    [],
  )
  const dustUniforms = useMemo(
    () => ({ uColor: { value: new Color() }, uTime: { value: 0 }, uScale: { value: 900 }, uEye: { value: new Vector3() } }),
    [],
  )
  const fog = useMemo(() => new Fog('#000000', 14, 46), [])

  const { positions, sizes } = useMemo(() => {
    const positions = new Float32Array(dust * 3)
    const sizes = new Float32Array(dust)
    for (let i = 0; i < dust; i++) {
      for (let axis = 0; axis < 3; axis++) positions[i * 3 + axis] = Math.random()
      sizes[i] = 0.018 + Math.random() ** 6 * 0.13
    }
    return { positions, sizes }
  }, [dust])

  useFrame(({ camera, size }, delta) => {
    if (!sky.current || !key.current || !skyMaterial.current || !dustMaterial.current) return
    const at = MathUtils.clamp(colourAt(ride.u), 0, MOODS.length - 1)
    const from = MOODS[Math.floor(at)]
    const to = MOODS[Math.ceil(at)]
    const mix = at % 1
    const s = skyMaterial.current.uniforms
    const d = dustMaterial.current.uniforms
    s.uDeep.value.lerpColors(from.deep, to.deep, mix)
    s.uGlow.value.lerpColors(from.glow, to.glow, mix)
    key.current.color.lerpColors(from.key, to.key, mix)
    key.current.intensity = MathUtils.lerp(from.light, to.light, mix)
    d.uColor.value.copy(key.current.color)
    fog.color.lerpColors(s.uDeep.value, s.uGlow.value, 0.3)
    fog.near = fogUniforms.uFogNear.value = MathUtils.lerp(from.fog[0], to.fog[0], mix)
    fog.far = fogUniforms.uFogFar.value = MathUtils.lerp(from.fog[1], to.fog[1], mix)
    fogUniforms.uFogColor.value.copy(fog.color)
    scene.fog = fog
    d.uScale.value = size.height * gl.getPixelRatio()
    d.uEye.value.copy(camera.position)
    if (!still) {
      s.uTime.value += delta
      d.uTime.value += delta
    }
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
      <points frustumCulled={false} renderOrder={10}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[positions, 3]} />
          <bufferAttribute attach="attributes-aSize" args={[sizes, 1]} />
        </bufferGeometry>
        <shaderMaterial
          ref={dustMaterial}
          uniforms={dustUniforms}
          vertexShader={dustVertex}
          fragmentShader={dustFragment}
          transparent
          depthWrite={false}
          blending={AdditiveBlending}
        />
      </points>
      <ambientLight intensity={0.12} />
      <directionalLight ref={key} position={[6, 9, 4]} intensity={1.1} />
    </>
  )
}
