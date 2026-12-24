import { useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { AdditiveBlending, BufferAttribute, BufferGeometry, Points, ShaderMaterial, Vector3, Vector4 } from 'three'
import { QUOTE_LINE, scroll, VOICES } from '../journey'
import { ride } from './ride'

// The room the quotes float in: a floor and a ceiling of dots that move like
// sound. The mouse, a burst of letters and every new quote send rings through them.

const STEP = 0.55
const WAVES = 8

const vertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uShift;
  uniform float uPixels;
  uniform float uHere;
  uniform float uEnergy;
  uniform vec4 uWaves[${WAVES}];
  varying vec3 vColor;
  void main() {
    vec3 p = position;
    float up = sign(p.y);
    p.x += uShift;
    float swell = 0.5 * sin(p.x * 0.33 + uTime * 0.7) + 0.38 * sin(p.z * 0.42 - uTime * 0.9 + p.x * 0.16) + 0.16 * sin(p.x * 0.9 - p.z * 0.6 + uTime * 1.6);
    float ring = 0.0;
    for (int i = 0; i < ${WAVES}; i++) {
      float age = uTime - uWaves[i].z;
      float d = distance(p.xz, uWaves[i].xy);
      ring += uWaves[i].w * exp(-age * 0.9) * exp(-pow((d - age * 9.0) / 2.4, 2.0)) * cos((d - age * 9.0) * 1.25);
    }
    float h = swell * (0.55 + uEnergy * 0.7) + ring * 1.7;
    vec3 world = vec3(p.x, ${QUOTE_LINE[1].toFixed(2)} + 4.3 + up * 7.6 + h * -up, p.z);
    vec4 view = viewMatrix * vec4(world, 1.0);
    gl_Position = projectionMatrix * view;
    float dist = -view.z;
    float crest = smoothstep(0.1, 1.1, h);
    float far = exp(-pow(max(dist - 9.0, 0.0) / 24.0, 1.5)) * smoothstep(2.5, 8.0, dist);
    gl_PointSize = clamp((0.05 + crest * 0.05 + abs(ring) * 0.05) * uPixels / dist, 1.0, 14.0);
    vColor = mix(vec3(0.05, 0.16, 0.5), vec3(0.32, 0.78, 1.5), crest) + vec3(0.5, 1.1, 1.9) * clamp(abs(ring), 0.0, 1.2);
    vColor *= far * uHere * (up > 0.0 ? 0.5 : 0.85);
  }
`
const fragmentShader = /* glsl */ `
  varying vec3 vColor;
  void main() {
    if (length(gl_PointCoord - 0.5) > 0.5) discard;
    gl_FragColor = vec4(vColor, 1.0);
  }
`

export function SoundField({ still, light }: { still: boolean; light: boolean }) {
  const { gl, size, camera } = useThree()
  const points = useMemo(() => {
    const across = light ? 74 : 150
    const deep = light ? 60 : 88
    const list: number[] = []
    for (const side of [-1, 1])
      for (let i = 0; i < across; i++) for (let j = 0; j < deep; j++) list.push((i - across / 2) * STEP, side, QUOTE_LINE[2] + 16 - j * STEP)
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(list), 3))
    const material = new ShaderMaterial({
      uniforms: {
        uTime: { value: 20 },
        uShift: { value: 0 },
        uPixels: { value: 1000 },
        uHere: { value: 0 },
        uEnergy: { value: 0 },
        uWaves: { value: Array.from({ length: WAVES }, () => new Vector4(0, 0, -100, 0)) },
      },
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    })
    const points = new Points(geometry, material)
    points.frustumCulled = false
    return points
  }, [light])
  const next = useRef(0)
  const seen = useRef({ x: 0, y: 0, at: 0 })
  const ray = useMemo(() => new Vector3(), [])

  useFrame(({ pointer }, delta) => {
    const u = (points.material as ShaderMaterial).uniforms
    const rise = (from: number, to: number) => Math.min(Math.max((ride.u - VOICES - from) / (to - from), 0), 1)
    u.uHere.value = rise(0.005, 0.1) * (1 - rise(0.82, 0.98))
    u.uShift.value = Math.round(camera.position.x / STEP) * STEP
    u.uPixels.value = (camera.projectionMatrix.elements[5] * size.height * gl.getPixelRatio()) / 2
    if (still || u.uHere.value === 0) return void (scroll.waves.length = 0)
    const now = (u.uTime.value += Math.min(delta, 0.05))
    u.uEnergy.value = scroll.energy

    // The mouse leaves rings behind, stronger when it moves fast.
    const moved = Math.hypot(pointer.x - seen.current.x, pointer.y - seen.current.y)
    if (now - seen.current.at > 0.2) {
      if (moved > 0.05) scroll.waves.push({ x: pointer.x, y: pointer.y, power: Math.min(moved * 0.9, 0.7) })
      seen.current = { x: pointer.x, y: pointer.y, at: now }
    }
    for (const { x, y, power } of scroll.waves.splice(0)) {
      // Where a look through that spot on the screen meets the floor or the ceiling.
      ray.set(x, Math.abs(y) < 0.12 ? -0.12 : y, 0.5).unproject(camera).sub(camera.position).normalize()
      const far = Math.min(7.6 / Math.max(Math.abs(ray.y), 0.05), 34)
      ;(u.uWaves.value as Vector4[])[next.current++ % WAVES].set(camera.position.x + ray.x * far, camera.position.z + ray.z * far, now, power)
    }
  })

  return <primitive object={points} />
}
