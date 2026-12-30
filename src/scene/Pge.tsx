import { useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, InstancedMesh, MathUtils, Mesh, Object3D, Quaternion, Shape, ShaderMaterial, Vector3 } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { PGE, POLES } from '../journey'
import { fogUniforms } from './Atmosphere'
import { ride } from './ride'
import { PgePhones } from './PgePhones'
import { Chapter } from './screens'

// PGE: the line becomes the power line. As the current passes, the town below
// lights up, and the app switches from dark mode to light mode. At every tower the current
// jumps over as one flash of lightning. It strikes once, when the line passes.

const GROUND = -27.5

/** The same "random" numbers every time, so the town never changes. */
function random(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
}

const HOUSES = (() => {
  const next = random(7)
  return Array.from({ length: 170 }, () => {
    const depth = next()
    return {
      x: -46 + next() * 100,
      z: -113 - depth * 36,
      w: 1 + next() * 1.4,
      h: 0.9 + next() ** 3 * 3.4,
      d: 1 + next(),
      seed: next(),
    }
  }).filter((h) => !POLES.some((pole) => Math.abs(pole[0] - h.x) < 3.2 && Math.abs(pole[2] - h.z) < 3.4))
})()

/**
 * Light from the black hole spills into the valley: a wave runs over the ground, up the
 * towers and across the mountains, in the colours of the tunnel, and dies away.
 */
const wave = { value: 0 }
const spill = /* glsl */ `
  uniform float uWave;
  vec3 spill(vec3 w) {
    float behind = uWave * 130.0 - length(w.xz - vec2(0.0, -66.0));
    float after = smoothstep(-2.0, 4.0, behind) * exp(-max(behind, 0.0) * 0.035) * (1.0 - smoothstep(0.5, 1.0, uWave));
    float front = exp(-behind * behind * 0.03) * (1.0 - uWave * uWave);
    vec3 hue = mix(vec3(0.05, 0.75, 1.1), vec3(0.75, 0.22, 1.3), smoothstep(-38.0, 34.0, w.x));
    return hue * (after * 0.42 + front * 1.1) * step(0.001, uWave) * step(uWave, 0.999);
  }
`

/** The wave on the ground: it catches on the grass. */
function Spill() {
  const mesh = useRef<Mesh>(null)
  const material = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: { uWave: wave },
        vertexShader: 'varying vec3 vWorld; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: `varying vec3 vWorld; ${spill}
          float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
          void main() {
            float land = 0.35 + 0.8 * noise(vWorld.xz * vec2(0.25, 0.5)) * (0.5 + noise(vWorld.xz * vec2(2.2, 5.0)));
            gl_FragColor = vec4(spill(vWorld) * land * 0.8, 1.0);
          }`,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    [],
  )
  useFrame(() => {
    wave.value = MathUtils.clamp((ride.u - 1.17) / 0.85, 0, 1)
    if (mesh.current) mesh.current.visible = wave.value > 0 && wave.value < 1
  })
  return (
    <mesh ref={mesh} position={[0, GROUND + 0.03, -115]} rotation-x={-Math.PI / 2} material={material}>
      <planeGeometry args={[240, 120]} />
    </mesh>
  )
}

const lightVertex = /* glsl */ `
  attribute float aSeed;
  uniform float uTipX;
  uniform float uTime;
  uniform float uScale;
  varying float vOn;
  varying float vSeed;
  void main() {
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    float since = uTipX - position.x - aSeed * 5.0;
    float flicker = step(0.35, fract(sin(floor(since * 5.0) * 12.9 + aSeed * 78.0) * 43758.5));
    vOn = smoothstep(0.0, 0.6, since) * mix(flicker, 1.0, smoothstep(1.0, 3.5, since));
    vSeed = aSeed;
    gl_PointSize = 0.34 * uScale / -view.z;
    gl_Position = projectionMatrix * view;
  }
`
const lightFragment = /* glsl */ `
  varying float vOn;
  varying float vSeed;
  void main() {
    vec2 p = abs(gl_PointCoord - 0.5);
    float pane = (1.0 - smoothstep(0.13, 0.17, p.x)) * (1.0 - smoothstep(0.17, 0.21, p.y));
    float glow = exp(-dot(p, p) * 26.0) * 0.22;
    vec3 warm = mix(vec3(3.4, 1.7, 0.6), vec3(2.6, 2.1, 1.3), vSeed);
    gl_FragColor = vec4(warm * (pane + glow) * vOn, 1.0);
  }
`

function Town() {
  const houses = useRef<InstancedMesh>(null)
  const { positions, seeds } = useMemo(() => {
    const next = random(23)
    const positions: number[] = []
    const seeds: number[] = []
    for (const h of HOUSES) {
      const floors = Math.max(1, Math.floor(h.h / 0.8))
      for (let floor = 0; floor < floors; floor++)
        for (const side of [-0.27, 0.27]) {
          if (next() < 0.22) continue
          positions.push(h.x + side * h.w, GROUND + 0.5 + floor * 0.8, h.z + h.d / 2 + 0.04)
          seeds.push(next())
        }
    }
    return { positions: new Float32Array(positions), seeds: new Float32Array(seeds) }
  }, [])
  const material = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: { uTipX: { value: -100 }, uTime: { value: 0 }, uScale: { value: 900 } },
        vertexShader: lightVertex,
        fragmentShader: lightFragment,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    [],
  )

  useLayoutEffect(() => {
    const dummy = new Object3D()
    HOUSES.forEach((h, i) => {
      dummy.position.set(h.x, GROUND + h.h / 2, h.z)
      dummy.scale.set(h.w, h.h, h.d)
      dummy.updateMatrix()
      houses.current?.setMatrixAt(i, dummy.matrix)
    })
    if (houses.current) houses.current.instanceMatrix.needsUpdate = true
  }, [])

  useFrame(({ gl, size }) => {
    if (Math.abs(ride.u - 2.5) > 1) return
    // Before and after this chapter the line is elsewhere, so its position means nothing here.
    material.uniforms.uTipX.value = ride.u > 2.93 ? 100 : ride.u < 1.9 ? -100 : ride.tip.x
    material.uniforms.uScale.value = size.height * gl.getPixelRatio()
  })

  return (
    <>
      <instancedMesh ref={houses} args={[undefined, undefined, HOUSES.length]} frustumCulled={false}>
        <boxGeometry />
        <meshStandardMaterial color="#0c1420" roughness={0.8} />
      </instancedMesh>
      <points material={material} frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[positions, 3]} />
          <bufferAttribute attach="attributes-aSeed" args={[seeds, 1]} />
        </bufferGeometry>
      </points>
    </>
  )
}

/** Layers of hills, paler with distance, like the mountains on the app's welcome screen. */
function Ridges() {
  const layers = useMemo(
    () =>
      [
        { z: -150, height: 7, color: '#071a29', seed: 1 },
        { z: -162, height: 13, color: '#0b2a3f', seed: 4 },
        { z: -174, height: 21, color: '#113a55', seed: 9 },
      ].map((layer) => {
        const shape = new Shape()
        shape.moveTo(-110, -20)
        for (let x = -110; x <= 110; x += 1.5) {
          const s = layer.seed
          const rise = 0.5 + 0.24 * Math.sin(x * 0.06 + s) + 0.16 * Math.sin(x * 0.13 + s * 3) + 0.05 * Math.sin(x * 0.5 + s * 5) + 0.03 * Math.sin(x * 1.3 + s)
          // One tall, snow-capped peak on the far layer.
          const peak = layer.seed === 9 ? Math.max(0, 1 - Math.abs(x + 24) / 22) * 0.75 : 0
          shape.lineTo(x, (rise + peak) * layer.height)
        }
        shape.lineTo(110, -20)
        return { ...layer, shape }
      }),
    [],
  )
  return (
    <>
      {layers.map(({ z, color, shape }) => (
        <mesh key={z} position={[0, GROUND, z]}>
          <shapeGeometry args={[shape]} />
          <shaderMaterial
            uniforms={{ uColor: { value: new Float32Array(hex(color)) }, uWave: wave, ...fogUniforms }}
            vertexShader={`varying float vY; varying vec3 vWorld; void main() { vY = position.y; vWorld = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`}
            fragmentShader={`uniform vec3 uColor; uniform vec3 uFogColor; varying float vY; varying vec3 vWorld; ${spill}
              void main() { vec3 c = mix(uFogColor * 0.7, uColor, smoothstep(0.0, 14.0, vY)); c += vec3(0.1, 0.17, 0.24) * smoothstep(20.0, 27.0, vY); c += spill(vWorld) * (0.12 + 0.5 * smoothstep(2.0, 24.0, vY)); gl_FragColor = vec4(c, 1.0); }`}
          />
        </mesh>
      ))}
    </>
  )
}
const hex = (color: string) => [1, 3, 5].map((i) => (parseInt(color.slice(i, i + 2), 16) / 255) ** 2.2)

// --- The towers -------------------------------------------------------------

const TOWER = 15.4
/** Half the width of a tower at a height. It narrows quickly, then hardly at all. */
const half = (y: number) => MathUtils.lerp(1.75, 0.42, Math.min(y / 9.2, 1)) - Math.max(0, y - 9.2) * 0.022
/** The arms: height, and how far they reach to both sides. */
const ARMS: [number, number][] = [[10.2, 3.1], [12, 3.9], [13.8, 2.7]]

/** One tower of steel struts. aUp says how high each point is, for the light that climbs it. */
const tower = (() => {
  let made: BufferGeometry | null = null
  return () => {
    if (made) return made
    const parts: BufferGeometry[] = []
    const a = new Vector3()
    const b = new Vector3()
    const strut = (from: number[], to: number[], thick: number) => {
      a.fromArray(from)
      b.fromArray(to)
      const bar = new BoxGeometry(thick, a.distanceTo(b) + thick * 0.5, thick)
      const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), b.clone().sub(a).normalize())
      parts.push(bar.applyQuaternion(turn).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2))
    }
    const levels = [0, 2.6, 4.9, 6.9, 8.6, 10.2, 11.1, 12, 12.9, 13.8, TOWER]
    for (let i = 0; i < levels.length - 1; i++) {
      const [y0, y1] = [levels[i], levels[i + 1]]
      const [w0, w1] = [half(y0), i === levels.length - 2 ? 0.05 : half(y1)]
      for (const [sx, sz] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) {
        strut([sx * w0, y0, sz * w0], [sx * w1, y1, sz * w1], 0.11)
        // Each side of the tower: a cross, and a bar on top.
        const [tx, tz] = [-sz, sx]
        strut([sx * w0, y0, sz * w0], [tx * w1, y1, tz * w1], 0.055)
        strut([tx * w0, y0, tz * w0], [sx * w1, y1, sz * w1], 0.055)
        strut([sx * w1, y1, sz * w1], [tx * w1, y1, tz * w1], 0.055)
      }
    }
    for (const [y, reach] of ARMS)
      for (const side of [-1, 1]) {
        const w = half(y)
        const end = [0, y + 0.12, side * reach]
        for (const sx of [-1, 1]) {
          strut([sx * w, y, side * w], end, 0.07)
          strut([sx * w, y + 0.85, side * w], end, 0.06)
          for (const k of [0.3, 0.6]) {
            const low = [sx * w * (1 - k), MathUtils.lerp(y, end[1], k), side * MathUtils.lerp(w, reach, k)]
            strut(low, [low[0], MathUtils.lerp(y + 0.85, end[1], k), low[2]], 0.045)
          }
        }
      }
    made = mergeGeometries(parts)!
    const p = made.attributes.position
    made.setAttribute('aUp', new BufferAttribute(Float32Array.from({ length: p.count }, (_, i) => p.getY(i) / TOWER), 1))
    return made
  }
})()

const towerVertex = /* glsl */ `
  attribute float aUp;
  varying float vUp;
  varying vec3 vNormal;
  varying vec3 vAt;
  varying vec3 vWorld;
  varying float vDist;
  void main() {
    vUp = aUp;
    vAt = position;
    vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
    vNormal = mat3(modelMatrix) * normal;
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    vDist = -view.z;
    gl_Position = projectionMatrix * view;
  }
`
const towerFragment = /* glsl */ `
  uniform float uSince;
  uniform float uStrike;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  varying float vUp;
  varying vec3 vNormal;
  varying vec3 vAt;
  varying vec3 vWorld;
  varying float vDist;
  ${spill}
  void main() {
    vec3 n = normalize(vNormal);
    vec3 color = vec3(0.05, 0.07, 0.09) * (0.35 + 0.65 * max(dot(n, normalize(vec3(-0.4, 0.7, 0.6))), 0.0));
    color += spill(vWorld) * (0.25 + 0.75 * max(n.z, 0.0));
    // The current strikes the top and runs down the steel, once. A calm light stays.
    float on = smoothstep(0.0, 0.5, uSince);
    float down = 1.0 - uSince * 0.28;
    float front = exp(-pow((vUp - down) * 7.0, 2.0)) * step(0.0, uSince) * step(uSince, 5.0);
    float lit = smoothstep(down - 0.02, down + 0.2, vUp) * on;
    vec3 blue = vec3(0.16, 0.62, 1.7);
    color += blue * lit * (0.08 + 0.34 * vUp * vUp) * (1.0 + 1.6 * exp(-uSince * 0.9));
    color += vec3(0.7, 1.7, 3.6) * front * smoothstep(0.0, 0.25, vUp);
    // The flash lights the steel around it.
    float flash = step(0.0, uStrike) * exp(-max(uStrike, 0.0) * 7.0);
    color += vec3(0.9, 1.5, 2.6) * flash * vUp * vUp * (0.3 + 0.7 * max(n.z, 0.0));
    gl_FragColor = vec4(mix(color, uFogColor, smoothstep(uFogNear, uFogFar, vDist)), 1.0);
  }
`
const discFragment = /* glsl */ `
  /** Seconds since the line passed. */
  uniform float uStrike;
  uniform float uSeed;
  varying vec2 vUv;
  float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
  float noise(float x) { float i = floor(x), f = fract(x); return mix(hash(i), hash(i + 1.0), f * f * (3.0 - 2.0 * f)) * 2.0 - 1.0; }
  /** The same without rounding: lightning goes in straight bits. */
  float jag(float x) { float i = floor(x); return mix(hash(i), hash(i + 1.0), fract(x)) * 2.0 - 1.0; }
  /** How far the channel is off its straight way: a soft bend, with ever finer kinks in it. */
  float stray(float k, float seed) {
    return noise(k * 1.7 + seed * 7.3) * 0.5 + jag(k * 6.0 + seed * 3.1) * 0.2 + jag(k * 15.0 + seed * 11.7) * 0.085 + jag(k * 37.0 + seed * 5.9) * 0.032;
  }
  /** One channel from a to b. It grows along its way, and gets thinner. */
  vec2 channel(vec2 p, vec2 a, vec2 b, float seed, float grown, float wide, float loose) {
    vec2 d = b - a;
    float size = length(d);
    d /= size;
    float k = dot(p - a, d) / size;
    float c = clamp(k, 0.0, 1.0);
    float bend = stray(c, seed) * size * 0.34 * smoothstep(0.0, 0.18, c) * mix(smoothstep(1.0, 0.82, c), 1.0, loose);
    float off = length(vec2(dot(p - a, vec2(-d.y, d.x)) - bend, (k - c) * size));
    float w = wide * mix(1.0, 0.25, c);
    float there = 1.0 - smoothstep(grown - 0.04, grown, c);
    float edge = fwidth(p.x);
    return vec2(smoothstep(w + edge, max(w - edge, 0.0), off), exp(-off * 60.0) * 0.42 + exp(-off * 11.0) * 0.07) * there * mix(1.0, 0.45, c * loose);
  }
  /** A channel with two side branches. */
  vec2 bolt(vec2 p, vec2 a, vec2 b, float seed, float grown, float loose) {
    vec2 sum = channel(p, a, b, seed, grown, 0.0058, loose);
    vec2 d = b - a, across = vec2(-d.y, d.x);
    for (int i = 0; i < 2; i++) {
      float s = seed * 3.7 + float(i) * 5.3, k = 0.28 + 0.3 * float(i) + 0.12 * hash(s);
      vec2 from = a + d * k + across * stray(k, seed) * 0.34;
      float side = hash(s + 2.0) > 0.5 ? 1.0 : -1.0;
      sum += channel(p, from, from + d * (0.3 + 0.2 * hash(s + 1.0)) + across * side * (0.2 + 0.2 * hash(s + 4.0)), s, clamp((grown - k) * 2.2, 0.0, 1.0), 0.003, 1.0) * 0.6;
    }
    return sum;
  }
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float t = uStrike;
    float near = step(0.0, t);
    vec3 color = vec3(0.0);
    if (t >= 0.0 && t < 1.5) {
      // Real lightning: a first stroke, and two more down the same channel. Then it cools off.
      float power = exp(-t * 14.0) + step(0.14, t) * exp(-(t - 0.14) * 11.0) * 0.75 + step(0.3, t) * exp(-(t - 0.3) * 4.2);
      float grown = clamp(t / 0.075, 0.0, 1.0) * 1.05;
      float seed = uSeed * 13.0 + 2.0;
      vec2 top = vec2(0.0, 0.04);
      vec2 sum = bolt(p, top, vec2(-0.5, -0.24), seed, grown, 0.0) + bolt(p, top, vec2(0.5, -0.24), seed + 1.7, grown, 0.0)
        + bolt(p, top, vec2(-0.62 + 0.2 * hash(seed), 0.62), seed + 3.1, grown, 1.0) + bolt(p, top, vec2(0.42 + 0.3 * hash(seed + 1.0), 0.7), seed + 5.9, grown, 1.0);
      // White while it burns, and blue as it dies.
      float hot = clamp(power, 0.0, 1.0);
      color += mix(vec3(0.25, 0.8, 2.4), vec3(3.4, 4.2, 5.4), hot) * sum.x * power * 1.5;
      color += vec3(0.16, 0.55, 1.9) * sum.y * power;
      color += vec3(0.35, 0.8, 2.0) * exp(-r * 6.0) * power * 0.5;
    }
    // The wire keeps a small, calm glow.
    color += vec3(0.12, 0.45, 1.2) * exp(-r * 5.5) * near * (0.16 + 0.5 * exp(-t * 1.6));
    gl_FragColor = vec4(color * smoothstep(1.0, 0.7, r), 1.0);
  }
`
/** Sparks that rain down from the top. */
const sparkVertex = /* glsl */ `
  attribute vec4 aSpark;
  uniform float uSince;
  uniform float uScale;
  varying float vHot;
  void main() {
    float t = uSince * 0.42 - aSpark.w * 0.8;
    vHot = step(0.0, t) * max(0.0, 1.0 - t / 1.5);
    vec3 p = vec3(0.0, 0.1, 0.0) + vec3(aSpark.x, aSpark.y + 1.2, aSpark.z) * 3.6 * t - vec3(0.0, 4.6 * t * t, 0.0);
    vec4 view = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = vHot > 0.0 ? 0.085 * uScale / -view.z : 0.0;
    gl_Position = projectionMatrix * view;
  }
`

function Pole({ at, index }: { at: [number, number, number]; index: number }) {
  const { steel, disc, sparks, spray } = useMemo(() => {
    const since = { value: -10 }
    const strike = { value: -1 }
    const next = random(index + 41)
    const spray = new BufferGeometry()
    spray.setAttribute('position', new BufferAttribute(new Float32Array(270), 3))
    spray.setAttribute('aSpark', new BufferAttribute(Float32Array.from({ length: 360 }, (_, i) => (i % 4 === 3 ? next() : next() * 2 - 1)), 4))
    const add = { transparent: true, depthWrite: false, blending: AdditiveBlending }
    return {
      steel: new ShaderMaterial({ uniforms: { uSince: since, uStrike: strike, uWave: wave, ...fogUniforms }, vertexShader: towerVertex, fragmentShader: towerFragment }),
      disc: new ShaderMaterial({ uniforms: { uStrike: strike, uSeed: { value: index } }, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: discFragment, ...add }),
      sparks: new ShaderMaterial({
        uniforms: { uSince: since, uScale: { value: 900 } },
        vertexShader: sparkVertex,
        fragmentShader: 'varying float vHot; void main() { float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(mix(vec3(3.0, 1.1, 0.25), vec3(3.0, 3.4, 4.2), vHot * vHot) * smoothstep(0.5, 0.1, d) * vHot, 1.0); }',
        ...add,
      }),
      spray,
    }
  }, [index])
  const face = useRef<Mesh>(null)
  const passed = useRef(0)
  const fresh = useRef(true)
  useFrame(({ camera, gl, size }, delta) => {
    if (Math.abs(ride.u - 2.5) > 1) {
      fresh.current = true
      return
    }
    // How far the current is past this tower. Once it has jumped over, time takes it further, so the
    // show plays out even when the scrolling stops.
    const beyond = ride.u > 2.995 ? 50 : ride.u < 1.9 ? -10 : ride.tip.x - at[0]
    passed.current = beyond > 0 ? passed.current + Math.min(delta, 0.05) * 2.2 : 0
    steel.uniforms.uSince.value = beyond > 0 ? Math.max(passed.current, Math.min(beyond * 0.35, 6)) : beyond
    // Whoever lands past this tower has missed the flash.
    if (fresh.current && beyond > 6) passed.current = 20
    fresh.current = false
    steel.uniforms.uStrike.value = beyond > 0 ? passed.current / 2.2 : -1
    sparks.uniforms.uScale.value = size.height * gl.getPixelRatio()
    face.current?.quaternion.copy(camera.quaternion)
  })
  return (
    <group position={at}>
      <mesh geometry={tower()} material={steel} position-y={-(at[1] - GROUND) - 0.15} rotation-y={0.35} />
      {ARMS.flatMap(([y, reach]) =>
        [-1, 1].map((side) => (
          <mesh key={y + side} position={[Math.sin(0.35) * side * reach, y - TOWER - 0.3, Math.cos(0.35) * side * reach]}>
            <cylinderGeometry args={[0.07, 0.11, 0.62, 8]} />
            <meshStandardMaterial color="#9fb6c4" roughness={0.15} metalness={0.4} />
          </mesh>
        )),
      )}
      <mesh ref={face} material={disc}>
        <planeGeometry args={[11, 11]} />
      </mesh>
      <points geometry={spray} material={sparks} frustumCulled={false} />
    </group>
  )
}

export function Pge({ still }: { still: boolean }) {
  return (
    <>
    <Chapter index={PGE} before={1.05} after={0}>
      <mesh position={[0, GROUND, -130]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[240, 90]} />
        <meshStandardMaterial color="#060c14" roughness={0.95} />
      </mesh>
      <Spill />
      <Ridges />
      <Town />
      {POLES.map((pole, i) => (
        <Pole key={pole[0]} at={pole} index={i} />
      ))}
    </Chapter>
    <PgePhones still={still} />
    </>
  )
}
