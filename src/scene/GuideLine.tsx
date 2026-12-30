import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Billboard } from '@react-three/drei'
import { AdditiveBlending, AlwaysDepth, Color, Group, LessEqualDepth, type Material, MathUtils, Mesh, PointLight, ShaderMaterial, TubeGeometry, Vector2 } from 'three'
import { APOLLO, CHAT, CLIENTS, line, pointAlong, QUOTE_GAP, QUOTE_LINE, quoteWeight, scroll, SPE, Stretch, tipDistance, VOICES } from '../journey'
import { ride } from './ride'

const COLOR = new Color('#2f9dff')
const INTRO_SECONDS = 2.2

// The line in pieces: [from, to, first and last chapter time it can be seen, thickness, detail].
const STRETCHES: [string | number, string | number, number, number, number, number][] = [
  [0, 'about', -1, 2.1, 0.034, 1100],
  ['about', 'pole4', 0.2, 3.25, 0.032, 700],
  ['pole4', 'mapEnd', 2.5, 4.0, 0.05, 1300],
  ['mapEnd', 'waveIn', 3.3, 5.0, 0.036, 1000],
  ['waveIn', 'stringIn', 4.99, 6.35, 0.028, 1000],
  ['stringIn', 'stringOut', 5.7, 7.1, 0.03, 500],
  ['stringOut', 'quote5', 6.6, 8.2, 0.032, 700],
  ['quote5', 'clientsIn', 7.6, 8.9, 0.036, 600],
  ['clientsIn', 'logoIn', 7.8, 10.1, 0.045, 700],
  ['logoIn', 'logoOut', 8.6, 10.1, 0.05, 1200],
]

// Three lights that move from chapter to chapter. Their number never changes,
// because adding or removing a light makes the graphics card rebuild every material.
const onLine = (index: number) => line.getPoint(index / (line.points.length - 1)).toArray()
type Lamp = { at: number[]; color: string; power: number; reach: number }
const lamp = (at: number[], color: string, power: number, reach: number): Lamp => ({ at, color, power, reach })
const LAMPS: Lamp[][] = [
  // The hero's stone brings its own light.
  [lamp([-5, 5, 6], '#5fa8ff', 45, 22), lamp([10, -3, 5], '#ff4f9a', 60, 22), lamp([3, -8, 6], '#8a5cff', 40, 22)],
  [5, 7, 8].map((i) => lamp(onLine(i), '#2f9dff', 55, 16)),
  [lamp([-10, -20, -112], '#ffb35c', 160, 30), lamp([12, -20, -114], '#ffb35c', 160, 30), lamp([4, -14, -96], '#9fd0ff', 80, 26)],
  [lamp([13, -18, -246], '#ffd9a0', 300, 40), lamp([-3, -19, -243], '#ffe6c0', 220, 34), lamp([4, -17, -268], '#bcd8ff', 260, 34)],
  [lamp([13, -20, -349], '#ffffff', 560, 44), lamp([-3, -20.5, -350], '#cfe0ff', 420, 44), lamp([-9, -25, -347], '#fff1dc', 200, 34)],
  [lamp([10, -24, -422], '#5cffc0', 130, 34), lamp([-8, -25, -422], '#8affd9', 110, 30), lamp([2, -29, -424], '#5ab8ff', 60, 18)],
  [lamp([6, -17, -482], '#ff4a3a', 220, 34), lamp([-6, -19, -492], '#ff2a2a', 220, 34), lamp([0, -20, -472], '#ffd9c0', 90, 20)],
  [lamp([-4, -14, -582], '#5aa8ff', 130, 30), lamp([12, -14, -582], '#8f9dff', 130, 30), lamp([4, -25, -582], '#5aa8ff', 90, 26)],
  [lamp([-9, 3, -652], '#5aa8ff', 110, 30), lamp([9, 3, -652], '#8f9dff', 110, 30), lamp([0, -8, -652], '#5aa8ff', 80, 26)],
  [lamp([-2, 20, -710], '#6fa8ff', 200, 34), lamp([12, 20, -710], '#a58cff', 200, 34), lamp([5, 10, -708], '#ffffff', 90, 26)],
]

// In the AI chapter the line is a voice; in the Apollo chapter, a guitar string.
const bend = /* glsl */ `
  uniform float uTime;
  uniform float uWave;
  uniform float uPluck;
  uniform vec2 uVoice;
  uniform vec3 uLead;
  uniform vec3 uRoot;
  uniform vec3 uPull;
  uniform float uLed;
  uniform vec3 uEnd;
  uniform float uTip;
  uniform float uBirth;
  uniform vec2 uStrand;
  vec3 bend(vec3 p, float along) {
    // The whole line gives a little, evenly, so it never folds back on itself.
    float give = clamp(1.0 - (uTip - along) / 32.0, 0.0, 1.0);
    p += uLead * give * give * 1.1 / (give + 0.1);
    // In the visitor's hand the line leaves its way through the moon, and swings round in front of the rocks.
    float s = clamp(1.0 - (uTip - along) / 22.0, 0.0, 1.0);
    vec3 way = mix(mix(uRoot, uPull, s), mix(uPull, uEnd, s), s);
    p = mix(p, way, uLed * smoothstep(0.0, 0.35, s));
    // Fine threads that wind around the line of the hero and join it at the end.
    float loose = uStrand.y * (1.0 - smoothstep(uBirth - 6.0, uBirth - 0.4, along)) * (0.7 + 0.5 * sin(along * 0.31 + uStrand.x));
    p.yz += vec2(cos(along * 0.62 - uTime * 0.7 + uStrand.x), sin(along * 0.62 - uTime * 0.7 + uStrand.x)) * loose;
    float speech = 0.55 + 0.45 * sin(uTime * 1.3 + p.x * 0.35) * sin(uTime * 0.7);
    float envelope = smoothstep(14.0, 6.0, p.x) * smoothstep(-13.0, -5.0, p.x);
    p.y += uWave * envelope * speech * (0.5 * sin(p.x * 2.3 + uTime * 3.1) + 0.34 * sin(p.x * 4.1 - uTime * 4.3) + 0.2 * sin(p.x * 7.3 + uTime * 6.0));
    p.y += uPluck * sin(3.14159 * clamp((-467.0 - p.z) / 73.0, 0.0, 1.0)) * sin(uTime * 46.0);
    // Below the quotes it is the sound of a voice: calm, until the letters are stirred.
    if (uVoice.y > 0.0) {
      float near = smoothstep(15.0, 4.0, abs(p.x - uVoice.x)) * smoothstep(3.0, 0.5, abs(p.z + 590.0));
      float beat = 0.6 + 0.4 * sin(uTime * 1.9 + p.x * 0.3);
      p.y += uVoice.y * near * beat * (0.5 * sin(p.x * 1.7 + uTime * 3.4) + 0.32 * sin(p.x * 3.3 - uTime * 5.1) + 0.2 * sin(p.x * 5.9 + uTime * 7.3));
    }
    return p;
  }
`
function bendTip() {
  const p = ride.tip
  p.add(ride.lead)
  if (ride.u > CHAT - 0.05 && ride.u < APOLLO - 0.1 && p.z > -429 && p.z < -427) {
    const t = clock.value
    const speech = 0.55 + 0.45 * Math.sin(t * 1.3 + p.x * 0.35) * Math.sin(t * 0.7)
    const envelope = (1 - MathUtils.smoothstep(p.x, 6, 14)) * MathUtils.smoothstep(p.x, -13, -5)
    p.y += envelope * speech * (0.5 * Math.sin(p.x * 2.3 + t * 3.1) + 0.34 * Math.sin(p.x * 4.1 - t * 4.3) + 0.2 * Math.sin(p.x * 7.3 + t * 6))
  }
}
const clock = { value: 0 }
const uLed = { value: 0 }

const vertexShader = /* glsl */ `
  uniform float uFrom;
  uniform float uTo;
  uniform float uSlim;
  uniform float uRadius;
  varying float vAlong;
  varying float vDist;
  varying vec3 vNormalView;
  varying vec3 vView;
  ${bend}
  void main() {
    vAlong = mix(uFrom, uTo, uv.x);
    vec4 view = modelViewMatrix * vec4(bend(position - normal * uRadius, vAlong) + normal * (uRadius - uSlim * (1.0 - smoothstep(uBirth, uBirth + 9.0, vAlong))), 1.0);
    vDist = -view.z;
    vNormalView = normalize(normalMatrix * normal);
    vView = normalize(-view.xyz);
    gl_Position = projectionMatrix * view;
  }
`

const coreShader = /* glsl */ `
  uniform float uGone;
  uniform float uTip;
  uniform float uTime;
  uniform vec3 uColor;
  uniform float uBirth;
  uniform vec2 uStrand;
  varying float vAlong;
  varying float vDist;
  void main() {
    float behind = uTip - vAlong;
    if (behind < 0.0) discard;
    float nearTip = exp(-behind * 0.6);
    float pulse = pow(0.5 + 0.5 * sin(vAlong * 1.7 - uTime * 1.6), 12.0);
    vec3 color = uColor * (5.0 + pulse * 5.0) + vec3(1.6 + nearTip * 5.0);
    // The hero's line comes out of the dark.
    color *= mix(0.09, 1.0, pow(smoothstep(uBirth - 24.0, uBirth, vAlong), 1.6)) * (uStrand.y > 0.0 ? 0.17 : 1.0);
    gl_FragColor = vec4(color, (1.0 - smoothstep(55.0, 120.0, vDist)) * smoothstep(uGone - 3.0, uGone, vAlong));
  }
`

// A wide, faint tube around the core, so the line lights the air around it.
const haloShader = /* glsl */ `
  uniform float uGone;
  uniform float uTip;
  uniform vec3 uColor;
  uniform float uBirth;
  varying float vAlong;
  varying float vDist;
  varying vec3 vNormalView;
  varying vec3 vView;
  void main() {
    float behind = uTip - vAlong;
    if (behind < 0.0) discard;
    float facing = max(dot(normalize(vNormalView), normalize(vView)), 0.0);
    float glow = pow(facing, 5.0) * smoothstep(0.0, 0.7, behind) * (1.0 - smoothstep(40.0, 90.0, vDist));
    gl_FragColor = vec4(uColor * glow * smoothstep(uGone - 3.0, uGone, vAlong) * 0.3 * mix(0.12, 1.0, smoothstep(uBirth - 20.0, uBirth + 6.0, vAlong)), 1.0);
  }
`

const flareVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv * 2.0 - 1.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const flareShader = /* glsl */ `
  uniform vec3 uColor;
  varying vec2 vUv;
  void main() {
    float streak = exp(-abs(vUv.y) * 26.0) * pow(max(1.0 - abs(vUv.x), 0.0), 3.0);
    gl_FragColor = vec4(uColor * streak * 0.9, 1.0);
  }
`

export function GuideLine({ still }: { still: boolean }) {
  const { pieces, strands, flare, uArrive, ringAt, uTip, uPluck, uVoice } = useMemo(() => {
    // All pieces share these values, so they always move together.
    const uTip = { value: 0 }
    const uPluck = { value: 0 }
    const uVoice = { value: new Vector2() }
    const uColor = { value: COLOR }
    const additive = { transparent: true, depthWrite: false, blending: AdditiveBlending }
    // Only the first piece is the hero's: thinner, and born in the dark.
    const birth = new Stretch(0, 'core').to
    // The way to the ring below the clients' sculpture goes dark when the ring is closed.
    const [inAt, ringAt] = [new Stretch('clientsIn', 'ring').from, new Stretch('clientsIn', 'ring').to]
    const uArrive = { value: inAt }
    const plain = { uBirth: { value: -200 }, uSlim: { value: 0 }, uStrand: { value: new Vector2() }, uGone: { value: -200 } }
    const hero = { uBirth: { value: birth }, uSlim: { value: 0.017 }, uStrand: { value: new Vector2() }, uGone: { value: -200 } }
    const strands = [0, 2.1, 4.4].map((phase, i) => {
      const stretch = new Stretch(0, 'core')
      const uniforms = {
        ...hero, uTip, uTime: clock, uColor, uLead: { value: ride.lead }, uRoot: { value: ride.root }, uPull: { value: ride.pull }, uLed, uEnd: { value: ride.tip }, uPluck: { value: 0 }, uVoice: { value: new Vector2() }, uWave: { value: 0 },
        uSlim: { value: 0 }, uStrand: { value: new Vector2(phase, 0.17 + i * 0.09) }, uFrom: { value: stretch.from }, uTo: { value: stretch.to },
      }
      const mesh = new Mesh(new TubeGeometry(stretch, 500, 0.011, 6, false), new ShaderMaterial({ uniforms: { ...uniforms, uRadius: { value: 0.011 } }, vertexShader, fragmentShader: coreShader, transparent: true }))
      mesh.frustumCulled = false
      return mesh
    })
    return {
      strands,
      uArrive,
      ringAt: [inAt, ringAt],
      uTip,
      uPluck,
      uVoice,
      flare: new ShaderMaterial({ uniforms: { uColor }, vertexShader: flareVertex, fragmentShader: flareShader, ...additive }),
      pieces: STRETCHES.map(([from, to, first, last, radius, detail]) => {
        const stretch = new Stretch(from, to)
        const uniforms = {
          ...(from === 0 ? hero : plain),
          ...(from === 'clientsIn' && { uGone: uArrive }),
          uTip,
          uTime: clock,
          uColor,
          uLead: { value: ride.lead }, uRoot: { value: ride.root }, uPull: { value: ride.pull }, uLed, uEnd: { value: ride.tip },
          uPluck: from === 'stringIn' ? uPluck : { value: 0 },
          uVoice: from === 'stringOut' ? uVoice : { value: new Vector2() },
          uWave: { value: from === 'waveIn' ? 1 : 0 },
          uFrom: { value: stretch.from },
          uTo: { value: stretch.to },
        }
        return {
          first,
          last,
          core: new Mesh(
            new TubeGeometry(stretch, detail, radius, 8, false),
            new ShaderMaterial({ uniforms: { ...uniforms, uRadius: { value: radius } }, vertexShader, fragmentShader: coreShader, transparent: true }),
          ),
          halo: new Mesh(
            new TubeGeometry(stretch, Math.round(detail / 2), radius * 12 + 0.2, 16, false),
            new ShaderMaterial({ uniforms: { ...uniforms, uRadius: { value: radius * 12 + 0.2 } }, vertexShader, fragmentShader: haloShader, ...additive }),
          ),
        }
      }),
    }
  }, [])
  const tip = useRef<Group>(null)
  const dot = useRef<Mesh>(null)
  const streak = useRef<Mesh>(null)
  const tipLight = useRef<PointLight>(null)
  const lamps = useRef<Group>(null)
  const intro = useRef(still ? 1 : 0)

  useFrame((_, delta) => {
    if (!tip.current || !tipLight.current || !lamps.current) return
    // On load the line draws itself down the screen; after that, scroll drives it.
    intro.current = Math.min(1, intro.current + Math.min(delta, 0.2) / INTRO_SECONDS)
    const shown = 1 - (1 - intro.current) ** 3 * 0.75
    ride.drawn = uTip.value = shown * tipDistance(ride.u, ride.quote)
    if (!still) clock.value += Math.min(delta, 0.1)
    uPluck.value = ride.pluck
    uArrive.value = MathUtils.lerp(ringAt[0], ringAt[1], MathUtils.smoothstep(ride.u, CLIENTS + 0.3, CLIENTS + 0.45))
    uVoice.value.set(QUOTE_LINE[0] + ride.quote * QUOTE_GAP, still ? 0 : (0.34 + scroll.energy * 1.5) * quoteWeight(ride.u))
    pointAlong(ride.drawn, ride.tip)
    pointAlong(Math.max(ride.drawn - 22, 0), ride.root)
    uLed.value = ride.led
    // Nothing may cover it then, wherever a rock drifts. It still writes its depth, so the lens keeps it even.
    const above = ride.led > 0.25
    for (const mesh of [...strands, pieces[0].core, pieces[0].halo, dot.current!, streak.current!]) {
      ;(mesh.material as Material).depthFunc = above ? AlwaysDepth : LessEqualDepth
      mesh.renderOrder = above ? 4 : 0
    }
    bendTip()
    tip.current.position.copy(ride.tip)
    tipLight.current.position.copy(ride.tip).z += 1.2
    for (const { first, last, core, halo } of pieces) core.visible = halo.visible = ride.u > first && ride.u < last

    for (const strand of strands) strand.visible = ride.u < 1

    // Lamps dim, move and come back while the picture is rippling between chapters.
    const chapter = MathUtils.clamp(Math.floor(ride.u + 0.02), 0, LAMPS.length - 1)
    const edge = Math.abs(ride.u + 0.02 - Math.round(ride.u + 0.02))
    const strength = ride.u < 1.2 ? 1 : MathUtils.smoothstep(edge, 0, 0.03)
    lamps.current.children.forEach((child, i) => {
      const { at, color, power, reach } = LAMPS[chapter][i]
      const light = child as PointLight
      light.position.set(at[0] + (chapter === VOICES ? ride.quote * QUOTE_GAP : chapter === SPE ? Math.min(Math.max(ride.look.x, -8), 15) : 0), at[1], at[2] + (chapter < 2 ? 0.4 : 0))
      light.color.set(color)
      light.intensity = power * strength
      light.distance = reach
    })
  })

  return (
    <>
      {pieces.map(({ core, halo }, i) => (
        <group key={i} userData={{ warmUp: true }}>
          <primitive object={core} frustumCulled={false} />
          <primitive object={halo} frustumCulled={false} />
        </group>
      ))}
      <group userData={{ warmUp: true }}>
        {strands.map((strand, i) => (
          <primitive key={i} object={strand} />
        ))}
      </group>
      <group ref={tip}>
        <mesh ref={dot}>
          <sphereGeometry args={[0.06, 16, 16]} />
          <meshBasicMaterial color={[9, 12, 15]} transparent />
        </mesh>
        <Billboard>
          <mesh ref={streak} material={flare}>
            <planeGeometry args={[16, 1.6]} />
          </mesh>
        </Billboard>
      </group>
      <pointLight ref={tipLight} color={COLOR} intensity={60} distance={20} />
      <group ref={lamps}>
        <pointLight />
        <pointLight />
        <pointLight />
      </group>
    </>
  )
}
