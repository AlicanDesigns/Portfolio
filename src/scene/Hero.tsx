import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, BufferAttribute, Color, InstancedBufferAttribute, InstancedBufferGeometry, MathUtils, Mesh, type PerspectiveCamera, PlaneGeometry, ShaderMaterial, Vector2, Vector3, Vector4 } from 'three'
import { OUT } from '../journey'
import { awake, isMuted, output } from '../sound'
import { touch } from '../touch'
import { LINE_AT, rollAt, seaAt, sideAt, waveCode, wayAt } from '../wave'
import { LEAVE, WaveSound } from '../waveSound'
import { ride } from './ride'

// The hero: a giant wave of threads (its shape is in wave.ts).
// - It is there from the first moment and never stands still. Sparks run along the threads, like thoughts.
// - The mouse is a hand in it: threads part around it and keep swinging behind it. A click sends a shock through all of them.
// - Scrolling goes through the tunnel of the wave. One by one the threads go dark, until a single one is left.
//   That one is the line (GuideLine), and it runs on to the towers of the first project.
// - All of it can be heard as well: see waveSound.ts.

const ease = MathUtils.smoothstep
const RINGS = 7
/** Where the last threads end. */
const WAVE_END = 125
/** The end of the tunnel on screen, where all threads come from, and how far apart the ones are that can be heard. */
const SOURCE = [0.1, -0.2]
const APART = 0.15

const vertexShader = /* glsl */ `
  // Along the thread: how far, how rolled up, how wide the flat part is, and the same a little further on.
  attribute float aEdge;
  attribute vec4 aHere;
  attribute vec4 aNext;
  attribute vec4 aSideHere;
  attribute vec4 aSideNext;
  attribute vec2 aAlong;
  // Across: where this thread runs.
  attribute float aAcross;
  attribute vec4 aLuck;
  uniform float uTime;
  uniform float uPixel;
  uniform float uGone;
  uniform float uInside;
  uniform vec2 uTan;
  uniform vec3 uHand;
  uniform vec4 uRings[${RINGS}];
  varying float vA;
  varying float vD;
  varying float vTurn;
  varying float vRing;
  varying float vEdge;
  varying float vThin;
  varying vec4 vLuck;
  varying vec3 vT;
  varying vec3 vN;
  varying vec3 vWorld;
  ${waveCode}
  float swell(float a, float d) {
    float up = smoothstep(-6.0, 12.0, a);
    return (sin(d * 0.13 - uTime * 0.55 + a * 0.16) * 0.42 + sin(d * 0.31 - uTime * 0.8 - a * 0.33 + 1.7) * 0.17) * (0.25 + up)
      + sin(d * 0.9 - uTime * 1.3 + aLuck.x * 40.0 + a) * 0.035;
  }
  vec3 place(vec4 way, vec4 side, float d, out vec3 normal, out float a, out float turn) {
    a = aAcross < 0.0 ? aAcross * side.w : aAcross * CURL;
    // The threads run in strands, and those wander.
    a += sin(d * 0.11 + aLuck.y * 6.28 + aAcross * 21.0) * 0.32 + sin(d * 0.043 + aAcross * 57.0) * 0.45;
    float lip = smoothstep(0.74, 1.0, aAcross);
    a += lip * lip * (aLuck.z * 5.0 - 1.0) * (0.75 + 0.25 * sin(d * 0.09 + aLuck.x * 30.0));
    turn = a > 0.0 ? way.w * pow(a / CURL, 1.22) : 0.0;
    normal = normalize(-side.xyz * sin(turn) + vec3(0.0, cos(turn), 0.0));
    vec2 p = section(a, way.w);
    float off = swell(a, d) + (aLuck.x - 0.5) * 0.5;
    // Loose at the crest, like spray.
    vec2 loose = vec2(sin(d * 0.12 + aLuck.x * 9.0 - uTime * 0.4), cos(d * 0.1 + aLuck.y * 9.0 - uTime * 0.35)) * lip * lip * (0.25 + 1.5 * aLuck.z * aLuck.z);
    return way.xyz + side.xyz * (p.x + loose.x) + vec3(0.0, p.y + loose.y, 0.0) + normal * off;
  }
  void main() {
    float a, turn, a1, turn1;
    vec3 n, n1;
    vec3 p = place(aHere, aSideHere, aAlong.x, n, a, turn), q = place(aNext, aSideNext, aAlong.y, n1, a1, turn1);
    vec3 v = (viewMatrix * vec4(p, 1.0)).xyz, w = (viewMatrix * vec4(q, 1.0)).xyz, nv = mat3(viewMatrix) * n;
    float far = max(-v.z, 0.05);
    // The hand, and the rings that run out from where it was.
    vec2 at = v.xy / far / uTan, wide = vec2(uTan.x / uTan.y, 1.0);
    vec2 away = (at - uHand.xy) * wide;
    float ahead = step(0.2, -v.z), near = exp(-dot(away, away) * 11.0) * uHand.z * ahead;
    float ring = 0.0;
    for (int i = 0; i < ${RINGS}; i++) {
      float r = length((at - uRings[i].xy) * wide), d = r - uRings[i].z * 0.95;
      ring += exp(-d * d * 30.0) * uRings[i].w * sin(d * 13.0 + 1.0);
    }
    ring *= ahead;
    vec3 push = vec3(normalize(away + 0.0001) * near * far * 0.032 * uTan.y / 0.414 * smoothstep(0.0, 0.3, length(away)), -near * far * 0.022) + nv * ring * far * 0.034;
    v += push;
    w += push;
    vec3 t = normalize(w - v), side = cross(t, normalize(v));
    float size = (0.009 + 0.026 * aLuck.w * aLuck.w * aLuck.w) * mix(1.0, 0.6, smoothstep(0.7, 1.0, aAcross)) * mix(1.0, 0.75, step(0.0, -aAcross)), least = uPixel * far * 0.62;
    float gone = smoothstep(aLuck.y, aLuck.y + 0.16, max(uGone, max(smoothstep(108.0, 124.0, aAlong.x), (1.0 - uInside) * smoothstep(33.0, 52.0, far))) * 1.17);
    vThin = clamp(size / least, 0.25, 1.0) * (1.0 - gone);
    v += normalize(side + 0.00001) * aEdge * max(size, least) * (1.0 - gone * gone);
    vA = a;
    vD = aAlong.x;
    vTurn = turn;
    vRing = abs(ring) * 0.45 + near * near * 0.22;
    vEdge = aEdge;
    vLuck = aLuck;
    vT = normalize(q - p);
    vN = n;
    vWorld = p;
    gl_Position = projectionMatrix * vec4(v, 1.0);
    if (gone > 0.93) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }
`
const fragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uShow;
  uniform float uPower;
  uniform float uInside;
  uniform vec4 uShock;
  uniform vec3 uSun;
  varying float vA;
  varying float vD;
  varying float vTurn;
  varying float vRing;
  varying float vEdge;
  varying float vThin;
  varying vec4 vLuck;
  varying vec3 vT;
  varying vec3 vN;
  varying vec3 vWorld;
  /** Light along a thread: a silky band instead of a dot. */
  float silk(vec3 t, vec3 l, vec3 v, float tight) {
    float c = dot(t, normalize(l + v));
    return pow(max(1.0 - c * c, 0.0), tight);
  }
  void main() {
    vec3 t = normalize(vT), n = normalize(vN), v = normalize(cameraPosition - vWorld);
    float up = clamp(vA / CURL_, 0.0, 1.0);
    // Deep blue at the foot, through violet, to a burning crest.
    vec3 deep = vec3(0.004, 0.011, 0.05), blue = vec3(0.007, 0.045, 0.3), violet = vec3(0.1, 0.02, 0.3), hot = vec3(0.85, 0.028, 0.022);
    vec3 own = mix(deep, blue, smoothstep(-0.05, 0.3, up));
    own = mix(own, violet, smoothstep(0.34, 0.66, up));
    own = mix(own, hot, smoothstep(0.62, 0.95, up + (vLuck.z - 0.5) * 0.22));
    own *= 0.55 + 0.9 * vLuck.x;
    vec3 sun = normalize(uSun - vWorld), key = normalize(vec3(-0.35, 0.85, 0.5));
    float round2 = sqrt(max(1.0 - vEdge * vEdge, 0.0)) * 0.55 + 0.45;
    // Light from above and in front, light that shines through the crest from behind, and the glow at the end of the tunnel.
    float front = dot(n, v) > 0.0 ? 1.0 : 0.55;
    float body = 0.1 + 0.6 * max(dot(n, key), 0.0) + 0.35 * pow(1.0 - abs(dot(n, v)), 2.0);
    vec3 c = own * body * 1.25;
    float band = silk(t, key, v, 46.0) * (0.35 + 0.65 * abs(dot(n, normalize(key + v))));
    c += mix(vec3(0.3, 0.55, 1.2), own * 2.6 + vec3(0.1, 0.04, 0.05), smoothstep(0.35, 0.8, up)) * band * (0.35 + vLuck.w) * 0.5 * front;
    float back = pow(max(dot(-v, sun), 0.0), 3.0);
    c += own * back * 1.5 * smoothstep(0.1, 0.6, up);
    c += (own * 2.0 + vec3(0.02, 0.07, 0.2)) * silk(t, sun, v, 10.0) * exp(-abs(vD - 96.0) * 0.05) * (0.35 + 0.65 * uInside);
    // The line lights the threads next to it.
    float close = abs(vA - ${LINE_AT.toFixed(1)});
    c += vec3(0.12, 0.42, 1.0) * uPower * (0.9 * exp(-close * 1.5) + 0.16 * exp(-close * 0.32)) * (0.4 + 0.8 * vLuck.x) * smoothstep(20.0, 46.0, vD);
    // The end of the tunnel is bright.
    c += (own * 1.5 + vec3(0.01, 0.045, 0.13)) * smoothstep(76.0, 122.0, vD) * uInside * (0.4 + vLuck.x);
    // Thoughts: sparks that run along some of the threads.
    float lane = vLuck.y * 91.0, going = fract(vD / 46.0 - uTime * (0.045 + 0.09 * vLuck.x) + lane);
    float spark = smoothstep(0.955, 0.999, going) * step(0.8, fract(lane * 7.3));
    c += mix(vec3(0.4, 0.75, 1.3), vec3(1.6, 0.5, 0.35), smoothstep(0.5, 0.85, up)) * spark * 2.6;
    // What the hand does.
    c += (own * 5.0 + vec3(0.06, 0.12, 0.26)) * vRing * 1.2;
    float hit = exp(-pow((length(vWorld - uShock.xyz) - uShock.w * 26.0) * 0.42, 2.0)) * exp(-uShock.w * 1.1);
    c += (own * 7.0 + vec3(0.1, 0.22, 0.5)) * hit;
    // From outside, the tunnel disappears in the dark. Close to the camera the threads are out of the light.
    float far = length(cameraPosition - vWorld);
    c *= mix(smoothstep(54.0, 27.0, far) * smoothstep(9.0, 25.0, far + max(0.0, up * 14.0)), smoothstep(2.0, 9.0, far), uInside);
    // Deep between the strands it is dark, and so is the sea in front, where the words are.
    c *= 0.4 + 0.75 * smoothstep(0.05, 0.75, 0.5 + 0.28 * sin(vA * 5.1 + sin(vD * 0.1) * 2.0) + 0.3 * sin(vA * 1.7 + vD * 0.05) + (vLuck.x - 0.5) * 0.9);
    c *= round2 * vThin * uShow;
    gl_FragColor = vec4(c, 1.0);
  }
`
const airVertex = 'varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }'
const airShader = /* glsl */ `
  uniform float uShow;
  varying vec2 vUv;
  void main() {
    float r = length(vUv);
    vec3 c = vec3(0.17, 0.008, 0.035) * pow(max(1.0 - length((vUv - vec2(0.12, 0.3)) * vec2(1.3, 1.9)), 0.0), 2.0) + vec3(0.01, 0.03, 0.13) * pow(max(1.0 - r, 0.0), 1.6);
    gl_FragColor = vec4(c * uShow, 1.0);
  }
`

/** One thread, used thousands of times: a ribbon that always faces the camera. */
function threads(count: number, detail: number) {
  const shape = new InstancedBufferGeometry()
  const rows = detail + 1
  const at = (d: number) => {
    const p = wayAt(d), side = sideAt(d)
    return { way: [p.x, p.y, p.z, rollAt(d)], side: [side.x, side.y, side.z, seaAt(d)] }
  }
  const lists = { aEdge: [] as number[], aHere: [] as number[], aNext: [] as number[], aSideHere: [] as number[], aSideNext: [] as number[], aAlong: [] as number[] }
  const index: number[] = []
  for (let i = 0; i < rows; i++) {
    const d = (i / detail) * WAVE_END, next = d + 0.5
    const here = at(d), then = at(next)
    for (const edge of [-1, 1]) {
      lists.aEdge.push(edge)
      lists.aHere.push(...here.way)
      lists.aNext.push(...then.way)
      lists.aSideHere.push(...here.side)
      lists.aSideNext.push(...then.side)
      lists.aAlong.push(d, next)
    }
    if (i < detail) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
  }
  const sizes = { aEdge: 1, aHere: 4, aNext: 4, aSideHere: 4, aSideNext: 4, aAlong: 2 }
  for (const [name, list] of Object.entries(lists)) shape.setAttribute(name, new BufferAttribute(new Float32Array(list), sizes[name as keyof typeof sizes]))
  shape.setAttribute('position', new BufferAttribute(new Float32Array(rows * 2 * 3), 3))
  shape.setIndex(index)
  let seed = 11
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const across = new Float32Array(count), luck = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    const k = (i + random()) / count
    across[i] = k < 0.33 ? k / 0.33 - 1 : (k - 0.33) / 0.67
    for (let j = 0; j < 4; j++) luck[i * 4 + j] = random()
  }
  shape.setAttribute('aAcross', new InstancedBufferAttribute(across, 1))
  shape.setAttribute('aLuck', new InstancedBufferAttribute(luck, 4))
  shape.instanceCount = count
  return shape
}

export function Hero({ still, light }: { still: boolean; light: boolean }) {
  const [few] = useState(light)
  const things = useMemo(() => {
    const uniforms = {
      uTime: { value: 0 }, uShow: { value: 0 }, uPixel: { value: 0.001 }, uGone: { value: 0 }, uTan: { value: new Vector2(1, 1) }, uPower: { value: 1 }, uInside: { value: 0 },
      uHand: { value: new Vector3() }, uRings: { value: Array.from({ length: RINGS }, () => new Vector4(0, 0, 9, 0)) }, uShock: { value: new Vector4(0, 0, 0, 99) }, uSun: { value: wayAt(110) },
    }
    const wave = new Mesh(threads(few ? 1700 : 4800, few ? 130 : 180), new ShaderMaterial({ defines: { CURL_: '31.0' }, uniforms, vertexShader, fragmentShader, side: 2 }))
    wave.frustumCulled = false
    const air = new Mesh(new PlaneGeometry(150, 90), new ShaderMaterial({ uniforms: { uShow: { value: 0 } }, vertexShader: airVertex, fragmentShader: airShader, transparent: true, depthWrite: false, blending: AdditiveBlending }))
    air.position.set(6, 4, -46)
    air.renderOrder = -0.6
    return { wave, air, uniforms, color: new Color() }
  }, [few])
  useEffect(() => () => {
    for (const mesh of [things.wave, things.air]) {
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
  }, [things])
  const state = useRef({ age: 0, again: ride.again, here: false, down: false, click: false, ring: 0, start: new Vector2(), pointer: new Vector2(), last: new Vector2(), hold: 0, wait: 0, string: 0, rest: 0, u: 0, quiet: 0, idle: 0 })
  const sound = useRef<WaveSound | null>(null)
  useEffect(() => () => {
    sound.current?.stop()
    sound.current = null
  }, [])

  useEffect(() => {
    if (still) return
    const s = state.current
    const free = (event: Event) => ride.u < 0.05 && !location.hash.startsWith('#work/') && !(event.target as Element).closest?.('a, button, dialog')
    const move = (event: PointerEvent) => {
      s.pointer.set((event.clientX / innerWidth) * 2 - 1, 1 - (event.clientY / innerHeight) * 2)
      if (event.pointerType === 'mouse' || touch.held) s.here = true
      s.idle = 0
      if (!touch.undecided) return
      const dx = Math.abs(event.clientX - s.start.x)
      const dy = Math.abs(event.clientY - s.start.y)
      if (Math.max(dx, dy) < 8) return
      // A finger that goes up or down wants to travel on. Sideways, it plays with the threads.
      touch.undecided = false
      touch.held = dx > dy
      if (!touch.held) s.down = false
    }
    const down = (event: PointerEvent) => {
      if (!free(event) || event.button || !event.isPrimary) return
      move(event)
      s.down = true
      s.start.set(event.clientX, event.clientY)
      touch.undecided = event.pointerType !== 'mouse'
    }
    const leave = () => {
      s.here = false
    }
    const up = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') s.here = false
      touch.held = touch.undecided = false
      if (s.down) s.click = true
      s.down = false
    }
    const cancel = () => {
      touch.held = touch.undecided = s.down = false
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerdown', down)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
    document.documentElement.addEventListener('pointerleave', leave)
    return () => {
      cancel()
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerdown', down)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
      document.documentElement.removeEventListener('pointerleave', leave)
    }
  }, [still])

  useFrame(({ camera, gl }, delta) => {
    const { wave, air, uniforms } = things
    const s = state.current, u = ride.u
    // The sound is there from the first click on, and a little longer than the picture.
    const audio = awake(), on = !isMuted()
    s.idle += delta
    s.quiet = u < LEAVE ? 0 : s.quiet + delta
    if (u < LEAVE && on && audio) sound.current ??= new WaveSound(audio, output(audio))
    if (sound.current) {
      if (s.quiet > 5) {
        sound.current.stop()
        sound.current = null
      } else sound.current.follow(u, still ? 0 : ride.speed * 1.6, s.hold * Math.min(s.last.distanceTo(s.pointer) * 6, 1), on, s.idle)
    }
    // Forwards only: on the way back nothing strikes.
    if (!still && on && s.u < 1.5 && u >= 1.5 && u < 1.7) sound.current?.strike()
    s.u = u
    wave.visible = air.visible = still ? u < 0.5 : u < OUT
    if (!wave.visible) return
    const dt = Math.min(delta, 0.05)
    if (s.again !== ride.again) {
      s.again = ride.again
      s.age = 0
    }
    if (ride.hurry) s.age = Math.max(s.age, 3)
    s.age = still ? 30 : s.age + dt
    const lens = camera as PerspectiveCamera, tall = Math.tan(MathUtils.degToRad(lens.fov / 2))
    if (!still) uniforms.uTime.value += dt
    uniforms.uTan.value.set(tall * lens.aspect, tall)
    uniforms.uPixel.value = tall / (gl.domElement.height / 2)
    // It comes out of the dark, complete.
    uniforms.uShow.value = ease(s.age, 0.1, 1.9)
    uniforms.uGone.value = ease(u, 0.74, OUT - 0.03) ** 1.4
    uniforms.uInside.value = ease(u, 0.1, 0.42)
    ;(air.material as ShaderMaterial).uniforms.uShow.value = uniforms.uShow.value * (1 - ease(u, 0.2, 0.7))

    const free = !still && u < 0.3
    s.hold = MathUtils.damp(s.hold, free && s.here ? 1 : 0, 5, dt)
    const hand = uniforms.uHand.value
    hand.x = MathUtils.damp(hand.x, s.pointer.x, 11, dt)
    hand.y = MathUtils.damp(hand.y, s.pointer.y, 11, dt)
    hand.z = s.hold
    const rings = uniforms.uRings.value
    for (const ring of rings) {
      ring.z += dt
      ring.w *= Math.exp(-1.9 * dt)
    }
    s.wait -= dt
    // Which thread is under the mouse. Along a thread nothing sounds, across them each one does.
    s.rest -= dt
    const string = Math.floor(Math.atan2(s.pointer.y - SOURCE[1], (s.pointer.x - SOURCE[0]) * lens.aspect) / APART) * 100 + Math.floor(s.pointer.y * 6)
    if (string !== s.string && s.rest < 0) {
      const quick = Math.hypot(s.pointer.x - hand.x, s.pointer.y - hand.y)
      if (free && on && s.here && s.hold > 0.05) sound.current?.pluck(s.pointer.x, s.pointer.y, Math.min(quick * 2.2, 1))
      s.string = string
      s.rest = 0.06
    }
    const moved = s.last.distanceTo(s.pointer)
    if (free && s.here && moved > 0.05 && s.wait < 0) {
      rings[s.ring++ % RINGS].set(hand.x, hand.y, 0, Math.min(0.25 + moved * 1.4, 0.8))
      s.last.copy(s.pointer)
      s.wait = 0.16
    }
    const shock = uniforms.uShock.value
    shock.w += dt
    if (s.click && free) {
      rings[s.ring++ % RINGS].set(s.pointer.x, s.pointer.y, 0, 1.9)
      const place = new Vector3(s.pointer.x * tall * lens.aspect, s.pointer.y * tall, -1).multiplyScalar(20).applyMatrix4(camera.matrixWorld)
      shock.set(place.x, place.y, place.z, 0)
      if (on) sound.current?.shock(s.pointer.x)
    }
    s.click = false
  })

  return (
    <group userData={{ warmUp: true }}>
      <primitive object={things.air} />
      <primitive object={things.wave} />
    </group>
  )
}
