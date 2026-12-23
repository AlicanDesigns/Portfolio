import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, Color, MathUtils, Mesh, Vector3 } from 'three'
import { moodAt } from '../journey'
import { ride } from './ride'

// The dotted canvas of a design tool, as a backdrop in the hero and a
// floor below the flight to the first project. It is only visible where light falls on it.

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
  varying vec2 vPlane;
  varying vec3 vWorld;
  void main() {
    vec2 grid = vPlane / 0.75;
    vec2 cell = abs(fract(grid) - 0.5);
    float soft = length(fwidth(grid));
    float dots = 1.0 - smoothstep(0.022, 0.022 + soft, length(cell));
    dots *= 1.0 - smoothstep(0.25, 0.7, soft);
    float base = exp(-pow(distance(vWorld, uFocus) / uReach, 2.0));
    float tip = exp(-pow(distance(vWorld, uTip) / 6.0, 2.0));
    vec3 color = uColor * base * (dots * 0.5 + 0.03) + uTipColor * tip * (dots * 1.1 + 0.04);
    gl_FragColor = vec4(color * uStrength, 1.0);
  }
`

const TIP_COLOR = new Color('#2f9dff')

type Strength = { value: number }

function Dots({ color, focus, reach, strength }: { color: string; focus: [number, number, number]; reach: number; strength: Strength }) {
  const material = useMemo(
    () => ({
      uniforms: {
        uColor: { value: new Color(color) },
        uTipColor: { value: TIP_COLOR },
        uTip: { value: ride.tip },
        uFocus: { value: new Vector3(...focus) },
        uReach: { value: reach },
        uStrength: strength,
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
  const { back, floor } = useMemo(() => ({ back: { value: 1 }, floor: { value: 0 } }), [])
  const backdrop = useRef<Mesh>(null)
  useFrame(() => {
    const mood = moodAt(ride.u)
    back.value = 1 - mood
    // Fades as the camera leaves for the first project.
    const leaving = 1 - MathUtils.smoothstep(ride.u, 1.1, 1.6)
    floor.value = mood * leaving
    // Out of the way once the camera has flown past it.
    if (backdrop.current) backdrop.current.visible = back.value > 0.01
  })

  return (
    <>
      <mesh ref={backdrop} position={[0, -2, -12]}>
        <planeGeometry args={[60, 40]} />
        <Dots color="#5a6cff" focus={[0, 0, -12]} reach={10} strength={back} />
      </mesh>
      <mesh position={[0, -26.2, -50]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[90, 70]} />
        <Dots color="#4f7dff" focus={[2, -26.2, -44]} reach={17} strength={floor} />
      </mesh>
    </>
  )
}
