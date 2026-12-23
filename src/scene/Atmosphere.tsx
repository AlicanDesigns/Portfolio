import { useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { AdditiveBlending, BackSide, Color, DirectionalLight, Fog, Mesh, ShaderMaterial } from 'three'
import { moodAt } from '../journey'
import { ride } from './ride'

const FIRST = { deep: new Color('#010207'), glow: new Color('#0c1238'), key: new Color('#9fb2ff') }
const SECOND = { deep: new Color('#040201'), glow: new Color('#331404'), key: new Color('#ffb066') }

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
  varying float vAlpha;
  void main() {
    vec3 p = position;
    p.x += sin(uTime * 0.15 + position.y) * 0.4;
    p.y += cos(uTime * 0.12 + position.x) * 0.4;
    vec4 view = modelViewMatrix * vec4(p, 1.0);
    float dist = -view.z;
    // Dust close to the lens is bigger and fainter, like it is out of focus.
    vAlpha = smoothstep(0.6, 5.0, dist) * (1.0 - smoothstep(24.0, 42.0, dist));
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
    () => ({ uColor: { value: new Color() }, uTime: { value: 0 }, uScale: { value: 900 } }),
    [],
  )
  const fog = useMemo(() => new Fog('#000000', 14, 46), [])

  const { positions, sizes } = useMemo(() => {
    const positions = new Float32Array(dust * 3)
    const sizes = new Float32Array(dust)
    for (let i = 0; i < dust; i++) {
      // A slanted cloud that surrounds the whole ride, from first scene to last.
      const along = Math.random()
      positions[i * 3] = (Math.random() - 0.5) * 34
      positions[i * 3 + 1] = 8 - along * 32 + (Math.random() - 0.5) * 18
      positions[i * 3 + 2] = 8 - along * 56 + (Math.random() - 0.5) * 18
      sizes[i] = 0.018 + Math.random() ** 6 * 0.13
    }
    return { positions, sizes }
  }, [dust])

  useFrame(({ camera, size }, delta) => {
    if (!sky.current || !key.current || !skyMaterial.current || !dustMaterial.current) return
    const mood = moodAt(ride.progress)
    const s = skyMaterial.current.uniforms
    const d = dustMaterial.current.uniforms
    s.uDeep.value.lerpColors(FIRST.deep, SECOND.deep, mood)
    s.uGlow.value.lerpColors(FIRST.glow, SECOND.glow, mood)
    key.current.color.lerpColors(FIRST.key, SECOND.key, mood)
    d.uColor.value.copy(key.current.color)
    fog.color.lerpColors(s.uDeep.value, s.uGlow.value, 0.3)
    scene.fog = fog
    d.uScale.value = size.height * gl.getPixelRatio()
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
          blending={AdditiveBlending}
        />
      </points>
      <ambientLight intensity={0.12} />
      <directionalLight ref={key} position={[6, 9, -4]} intensity={1.1} />
    </>
  )
}
