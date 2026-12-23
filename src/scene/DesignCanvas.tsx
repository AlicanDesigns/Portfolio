import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, Color, MathUtils, Mesh, Vector3 } from 'three'
import { pierceAt } from '../journey'
import { ride } from './ride'

// The dotted canvas of a design tool, as a backdrop in the hero. It is only visible
// where light falls on it. The dive breaks through it, and a ring runs outwards.

const vertexShader = /* glsl */ `
  varying vec2 vPlane;
  varying vec3 vWorld;
  void main() {
    vPlane = position.xy;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`

const dotShader = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uTipColor;
  uniform vec3 uTip;
  uniform vec3 uFocus;
  uniform float uReach;
  uniform float uStrength;
  uniform float uPierce;
  varying vec2 vPlane;
  varying vec3 vWorld;
  void main() {
    float from = length(vPlane - vec2(0.2, -0.8));
    float ring = exp(-pow((from - uPierce * 24.0) / 2.2, 2.0)) * smoothstep(0.0, 0.15, uPierce) * (1.0 - uPierce);
    vec2 grid = (vPlane - normalize(vPlane - vec2(0.2, -0.8) + 0.001) * ring * 1.5) / 0.75;
    vec2 cell = abs(fract(grid) - 0.5);
    float soft = length(fwidth(grid));
    float dots = 1.0 - smoothstep(0.022, 0.022 + soft, length(cell));
    dots *= 1.0 - smoothstep(0.25, 0.7, soft);
    float base = exp(-pow(distance(vWorld, uFocus) / uReach, 2.0));
    float tip = exp(-pow(distance(vWorld, uTip) / 6.0, 2.0));
    vec3 color = uColor * base * (dots * 0.5 + 0.03) + uTipColor * tip * (dots * 1.1 + 0.04);
    color += vec3(0.35, 0.8, 1.6) * ring * (dots * 3.0 + 0.05);
    gl_FragColor = vec4(color * uStrength, 1.0);
  }
`

const TIP_COLOR = new Color('#2f9dff')

type Strength = { value: number }

function Dots({ color, focus, reach, strength, pierce }: { color: string; focus: [number, number, number]; reach: number; strength: Strength; pierce: Strength }) {
  const material = useMemo(
    () => ({
      uniforms: {
        uColor: { value: new Color(color) },
        uTipColor: { value: TIP_COLOR },
        uTip: { value: ride.tip },
        uFocus: { value: new Vector3(...focus) },
        uReach: { value: reach },
        uStrength: strength,
        uPierce: pierce,
      },
      vertexShader,
      fragmentShader: dotShader,
    }),
    // The values are fixed for each use.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )
  return <shaderMaterial args={[material]} transparent blending={AdditiveBlending} />
}

export function DesignCanvas() {
  const { back, pierce } = useMemo(() => ({ back: { value: 1 }, pierce: { value: 0 } }), [])
  const backdrop = useRef<Mesh>(null)
  useFrame(({ camera }) => {
    // Dissolves right in front of the lens.
    back.value = MathUtils.smoothstep(camera.position.z, -12, -7)
    pierce.value = pierceAt(ride.u)
    if (backdrop.current) backdrop.current.visible = back.value > 0.01
  })

  return (
    <mesh ref={backdrop} position={[0, -2, -12]}>
      <planeGeometry args={[60, 40]} />
      <Dots color="#5a6cff" focus={[4, 1, -12]} reach={11} strength={back} pierce={pierce} />
    </mesh>
  )
}
