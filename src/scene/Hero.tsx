import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { AdditiveBlending, type CubeTexture, Euler, Group, InstancedBufferAttribute, InstancedBufferGeometry, MathUtils, Mesh, PlaneGeometry, Quaternion, ShaderMaterial, Vector2, Vector3, type PerspectiveCamera } from 'three'
import { HERO } from '../journey'
import { play } from '../sound'
import { touch } from '../touch'
import { cracks } from './cracks'
import { makeSmoke } from './smoke'
import { Beams } from './beams'
import { type Form, makeForms, POINTER_TIP, ROCKS } from './forms'
import { makeSplinters } from './fragments'
import { morphing, Rock } from './rock'
import { ride } from './ride'
import { Glow } from './screens'

// The hero: where the line of light begins.
// - A jagged block of dark stone comes flying in, past the camera. The end of the line gets
//   inside it, and it breaks.
// - Its forty rocks build a giant mouse pointer around the light: interfaces.
// - A click makes the stone pointer click, and drives its rocks apart. Press and hold, and the
//   same rocks build an eye, with the light as its pupil: the people. It looks at the mouse, and blinks.
// - Scrolling follows the line through the light, down to the first project. At the very
//   end of the site the line draws Alican's logo.

const ease = MathUtils.smoothstep

const stone = /* glsl */ `
  uniform vec3 uCore;
  uniform samplerCube uCast;
  uniform float uPower;
  uniform float uTime;
  uniform float uSeam;
  uniform float uShell;
  uniform float uHeat;
  uniform float uTone;
  uniform float uIris;
  uniform vec3 uLineA;
  uniform vec3 uLineB;
  varying vec3 vWorld;
  varying vec3 vLocal;
  varying vec3 vNormalLocal;
  varying mat3 vTurn;
  varying vec2 vInfo;
  varying vec3 vWay;
  uniform float uSeal;
${cracks}  /** How far down the eye gets into a crack before it meets a wall: 0 at the top, 1 at the bottom. The walls lean in. */
  float fall(float side, float drift, float wide) {
    float lean = wide * 0.6 / DEEP, t = DEEP;
    if (lean + drift > 0.0) t = min(t, (wide - side) / (lean + drift));
    if (lean - drift > 0.0) t = min(t, (wide + side) / (lean - drift));
    return clamp(t / DEEP, 0.0, 1.0);
  }
  /** How much of the light gets here: many looks at the shadow picture, for a soft edge. */
  float seen(vec3 p) {
    vec3 d = p - uCore;
    float r = length(d);
    d /= r;
    vec3 a = normalize(cross(d, vec3(0.31, 0.9, 0.23))), b = cross(d, a);
    float spin = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2832;
    float open = 0.0;
    for (int i = 0; i < 8; i++) {
      float w = sqrt((float(i) + 0.5) / 8.0) * 0.032, t = spin + float(i) * 2.39996;
      open += step(textureCube(uCast, d + (a * cos(t) + b * sin(t)) * w).r * (r - 0.05 - r * 0.012), 1.0);
    }
    return open / 8.0;
  }
  void main() {
    // Broken stone on the sides, a calmer cut on the front.
    vec3 nl = normalize(vNormalLocal);
    float cut = smoothstep(0.8, 0.97, abs(nl.z)) * uSeam;
    // Detail finer than a pixel would only flicker.
    float foot = length(fwidth(vLocal));
    float f3 = 1.0 - smoothstep(0.03, 0.09, foot), f4 = 1.0 - smoothstep(0.011, 0.034, foot), f5 = 1.0 - smoothstep(0.004, 0.012, foot);
    vec4 n1 = noised(vLocal * 1.7), n2 = noised(vLocal * 5.1 + 3.0), n3 = noised(vLocal * 14.0), n4 = noised(vLocal * 37.0), n5 = noised(vLocal * 96.0);
    // Weathered outside, and glassy like obsidian where it broke.
    float skin = mix(1.0, 1.0 - smoothstep(0.1, 0.5, vInfo.y + (n2.x - 0.5) * 0.16), uShell);
    float glass = 1.0 - skin;
    vec3 slope = n1.yzw * 0.22 + n2.yzw * mix(0.26, 0.17, glass) + n3.yzw * f3 * mix(0.24, 0.06, glass) + n4.yzw * f4 * mix(0.15, 0.02, glass) + n5.yzw * f5 * mix(0.07, 0.012, glass);
    // Breaks in glass run in fine shells.
    float shells = sin(length(vLocal - vec3(1.3, 4.1, 2.2)) * 21.0 + n1.x * 9.0);
    slope += normalize(vLocal - vec3(1.3, 4.1, 2.2)) * shells * 0.16 * glass * smoothstep(0.35, 0.7, n2.x);
    // The lines where the block breaks: how far this spot is from the nearest one. On the broken
    // sides that is the way back to the outside, and there is no line on them.
    float outer = 1.0 - smoothstep(0.06, 0.2, vInfo.y);
    float off = length(vec2(max(vInfo.x, 0.0), max(vInfo.y - 0.05, 0.0))) + (1.0 - uShell) * 9.0;
    vec3 jag = n2.yzw * 0.06 + n3.yzw * 0.035;
    float rough = off + (n3.x - 0.5) * 0.035 + (n2.x - 0.5) * 0.03;
    // Where the eye ends up at the bottom of a crack: further along, the more it looks from the side.
    vec3 sight = -normalize(cameraPosition - vWorld) * vTurn;
    vec3 floor3 = vLocal + sight * (DEEP / max(-dot(sight, nl), 0.35));
    vec3 rise = (vWay - nl * dot(vWay, nl)) * uShell;
    // The break is wide in some places and almost shut in others.
    float w1 = 0.055 + 0.085 * smoothstep(0.35, 0.75, n1.x);
    // Once the pieces have come apart it is no crack any more, but an edge: the lava there goes out.
    w1 *= uSeal;
    float g1 = (1.0 - smoothstep(w1 * 0.75, w1 + foot, rough)) * outer * smoothstep(0.0, 0.3, uSeal);
    // Finer cracks branch off from it, and end inside the stone.
    vec4 c2 = branch(vLocal, nl, jag);
    float w2 = branchWidth(off, n1.x, n2.x) * outer;
    float g2 = w2 > 0.004 ? 1.0 - smoothstep(w2 * 0.75, w2 + foot, c2.x) : 0.0;
    float groove = max(g1, g2);
    // The walls of a crack fall away steeply.
    slope += c2.yzw * g2 * (1.0 - g2) * 2.6 + rise * g1 * (1.0 - g1) * 2.4;
    vec3 n = normalize(vTurn * normalize(nl - (slope - nl * dot(slope, nl)) * mix(1.0, 0.5, cut)));
    float grain = 0.5 + 0.5 * n2.x * n3.x + 0.25 * (n4.x - 0.5);
    vec3 v = normalize(cameraPosition - vWorld);
    vec3 plain = normalize(vTurn * nl);
    // Broken edges are paler than the weathered faces. Deep in the grain it is almost black.
    float worn = smoothstep(0.12, 0.45, abs(nl.z)) * (1.0 - smoothstep(0.8, 0.96, abs(nl.z))) * smoothstep(0.35, 0.65, n3.x) * uSeam;
    vec3 base = mix(vec3(0.028, 0.03, 0.036), vec3(0.13, 0.135, 0.15), grain * grain * 1.5) * mix(1.0, 0.8, cut) + worn * 0.09;
    base *= 0.45 + 0.55 * smoothstep(0.2, 0.6, n1.x);
    base *= mix(vec3(0.62, 0.7, 0.9), vec3(0.36, 0.38, 0.46), glass * uShell) / mix(vec3(0.62, 0.7, 0.9), vec3(1.0), uShell);

    base *= uTone;

    // The end of the line, and the rest of it.
    vec3 to = uCore - vWorld;
    float d = length(to);
    to /= d;
    // Turned away from the light it is dark anyway.
    float open = dot(plain, to) > -0.45 ? seen(vWorld + plain * 0.07) : 0.0;
    // White-hot up close, and bluer the further it has to go.
    vec3 blue = mix(vec3(0.05, 0.24, 1.0), vec3(0.42, 0.72, 1.0), exp(-d * 0.6));
    vec3 c = base * blue * max(dot(n, to), 0.0) * open * uPower * 21.0 / (0.8 + d * d * 0.15);
    vec3 h = normalize(to + v);
    float shine = max(dot(n, h), 0.0);
    c += (blue + 0.15) * mix(pow(shine, 26.0) * 0.55 + pow(shine, 90.0) * 1.8, pow(shine, 60.0) * 0.9 + pow(shine, 420.0) * 12.0, glass) * open * uPower / (1.0 + d * d * 0.16) * (0.25 + grain);
    // Grains of mica catch the light one by one.
    float mica = open * shine > 0.3 ? pow(noised(vLocal * 85.0).x, 16.0) : 0.0;
    c += (blue + 0.4) * mica * pow(shine, 6.0) * open * uPower * 26.0 / (1.0 + d * d * 0.2);
    vec3 ab = uLineB - uLineA;
    vec3 q = uLineA + ab * clamp(dot(vWorld - uLineA, ab) / dot(ab, ab), 0.0, 1.0) - vWorld;
    float e = length(q);
    c += base * blue * max(dot(n, q / e), 0.0) * uPower * 5.0 / (1.0 + e * e * 0.4);
    // A cold, faint light from above shows the weight of the rest.
    c += base * vec3(0.5, 0.6, 0.85) * (max(dot(n, normalize(vec3(-0.5, 0.75, 0.55))), 0.0) * 0.32 + 0.03);
    // The glass mirrors a long lamp above and a pale one behind.
    vec3 m = reflect(-v, n);
    float fresnel = 0.05 + 0.95 * pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 5.0);
    vec3 mirror = vec3(0.55, 0.75, 1.0) * 1.5 * smoothstep(0.62, 0.9, m.y) * smoothstep(0.9, 0.2, abs(m.x + 0.2)) + vec3(0.08, 0.3, 1.0) * 1.3 * smoothstep(0.35, 0.95, m.x);
    c += mirror * fresnel * mix(0.1, 1.0, glass) * (0.5 + 0.5 * n2.x) * min(uPower + 0.15, 1.3);
    c *= min(uTone, 1.0);
    if (uIris > 0.0) {
      // An iris: fine threads run from the pupil to its dark edge.
      vec2 from = vWorld.xy - uCore.xy;
      float r = length(from);
      vec2 way = from / max(r, 0.01);
      float fine = noised(vec3(way * 9.0, r * 0.7)).x, finer = noised(vec3(way * 24.0, r * 1.6 + 4.0)).x;
      float thread = smoothstep(0.25, 0.8, fine * 0.55 + finer * 0.45);
      vec3 iris = c * mix(vec3(0.12, 0.26, 0.8), vec3(1.0, 1.25, 1.5), thread) * mix(1.0, 0.12, smoothstep(1.15, 1.95, r));
      c = mix(c, iris, uIris);
    }
    // No light from outside gets down into a crack.
    c *= 1.0 - groove;
    // Lava. It is at the bottom of the breaks and their branches and nowhere else. The near wall hides a part of it.
    float down = max(-dot(sight, nl), 0.35);
    float depth = max(g1 > 0.0 ? fall(min(rough, w1), dot(rise, sight) / down, w1) : 0.0, g2 > 0.0 ? fall(min(c2.x, w2), dot(c2.yzw, sight) / down, w2) : 0.0);
    // It flows, and now and then it swells.
    float swell = 0.78 + 0.22 * sin(uTime * 0.85 + n1.x * 11.0 + vLocal.y * 1.3);
    // Dark crust drifts on it. Only where it is torn open is the lava bright.
    float torn = tornAt(floor3, uTime) * swell;
    float pool = smoothstep(0.86, 1.0, depth) * groove;
    float heat = clamp(pool * (0.16 + 0.8 * torn), 0.0, 1.0);
    c += mix(vec3(0.42, 0.006, 0.003), vec3(1.0, 0.1, 0.014), heat * heat) * heat * 1.05 * uShell * uHeat;
    // It lights the lower part of the walls. Layers of older lava show in them.
    float layers = 0.55 + 0.45 * sin(depth * 26.0 + n2.x * 9.0);
    c += vec3(0.3, 0.012, 0.004) * exp((depth - 1.0) * 4.2) * (1.0 - pool) * groove * layers * (0.25 + 0.75 * torn) * uShell * uHeat;
    c += vec3(0.006, 0.009, 0.018) * pow(max(1.0 - depth, 0.0), 2.0) * groove * layers;
    // A lamp far behind draws a thin edge around the dark side.
    float edge = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 3.0) * (1.0 - groove * 0.9);
    c += vec3(0.32, 0.52, 1.0) * edge * max(dot(n, normalize(vec3(0.55, 0.62, -0.56))), 0.0) * 0.9;
    c += vec3(0.02, 0.07, 0.3) * edge * 0.35;
    c = mix(c, vec3(0.0012, 0.003, 0.012), smoothstep(18.0, 44.0, distance(cameraPosition, vWorld)));
    gl_FragColor = vec4(c, 1.0);
  }
`
const pieceVertex = /* glsl */ `
  varying vec3 vWorld;
  varying vec3 vLocal;
  varying vec3 vNormalLocal;
  varying mat3 vTurn;
  ${morphing}
  attribute vec2 aInfo;
  attribute vec2 aInfo2;
  attribute vec3 aWay;
  attribute vec3 aWay2;
  varying vec2 vInfo;
  varying vec3 vWay;
  uniform vec3 uHome;
  void main() {
    vInfo = mix(aInfo, aInfo2, uMorph);
    vWay = mix(aWay, aWay2, uMorph);
    vec3 p = morphed();
    // Every rock keeps its own pattern, whatever it becomes.
    vLocal = p + uHome;
    vNormalLocal = mix(normal, aNormal2, uMorph);
    vTurn = mat3(modelMatrix);
    vec4 world = modelMatrix * vec4(p, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`
const splinterVertex = /* glsl */ `
  attribute vec4 aAt;
  uniform float uTime;
  uniform float uPush;
  uniform float uBurst;
  uniform vec3 uMoon;
  uniform vec3 uCore;
  varying vec3 vWorld;
  varying vec3 vLocal;
  varying vec3 vNormalLocal;
  varying mat3 vTurn;
  varying vec2 vInfo;
  varying vec3 vWay;
  void main() {
    vInfo = vec2(1.0, 0.0);
    vWay = vec3(0.0);
    float luck = fract(aAt.x * 3.71 + aAt.y * 1.93);
    float other = fract(aAt.y * 5.13 + aAt.z * 2.37), third = fract(aAt.z * 7.77 + aAt.x * 1.31);
    // All of them start inside the block, and fly out when it breaks.
    vec3 start = uMoon + (vec3(luck, other, third) - 0.5) * 2.4;
    float gone = max(uBurst - other * 0.35, 0.0);
    float k = 1.0 - exp(-gone * (0.55 + luck * 0.9));
    vec3 at = mix(start, aAt.xyz, k);
    float size = aAt.w * smoothstep(0.0, 0.12, k);
    if (aAt.w > 0.55) {
      // The far mountains and the stone at the lens have always been there.
      at = aAt.xyz;
      size = aAt.w;
    }
    // They tumble fast at first.
    float a = uTime * (0.06 + luck * 0.16) + luck * 60.0 + k * (6.0 + other * 14.0), b = a * 0.7 + luck * 9.0;
    mat3 turn = mat3(cos(a), 0.0, -sin(a), 0.0, 1.0, 0.0, sin(a), 0.0, cos(a)) * mat3(cos(b), sin(b), 0.0, -sin(b), cos(b), 0.0, 0.0, 0.0, 1.0);
    vLocal = position + luck * 50.0;
    vNormalLocal = normal;
    vTurn = turn;
    at += k * vec3(sin(uTime * 0.21 + luck * 30.0), cos(uTime * 0.17 + luck * 50.0), 0.0) * 0.25;
    at += normalize(at - uCore) * uPush * (0.6 + luck);
    vWorld = turn * position * size + at;
    gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
  }
`

// A click leaves a ring of light in the air, as pointers do.
const rippleVertex = /* glsl */ `
  varying vec2 vAt;
  void main() {
    vAt = position.xy * 2.0;
    vec4 view = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    view.xy += position.xy * 9.0;
    gl_Position = projectionMatrix * view;
  }
`
const rippleFragment = /* glsl */ `
  uniform float uAge;
  varying vec2 vAt;
  float ring(float r, float at, float thin) { float d = (r - at) / thin; return exp(-d * d) + 0.1 * exp(-abs(r - at) * 16.0) * step(r, at); }
  void main() {
    float r = length(vAt);
    float t = 1.0 - exp(-uAge * 2.6), t2 = 1.0 - exp(-max(uAge - 0.13, 0.0) * 2.4);
    float light = ring(r, t * 0.92, 0.009) * pow(1.0 - t, 1.2) + ring(r, t2 * 0.62, 0.006) * pow(1.0 - t2, 1.4) * 0.6 * step(0.13, uAge);
    // It writes its depth, or the lens would blur it with the background.
    if (light < 0.03) discard;
    gl_FragColor = vec4(vec3(0.45, 0.72, 1.0) * light * 6.0 * smoothstep(1.0, 0.9, r), 1.0);
  }
`

const HEART = new Vector3(...HERO.core)
const MIDDLE = new Vector3(...HERO.at)
/** When the block is there, and when it breaks. */
const LANDED = 2.0
const BUILT = 1.7

export function Hero({ still, light }: { still: boolean; light: boolean }) {
  const [few] = useState(light)
  const root = useRef<Group>(null)
  const gl = useThree((state) => state.gl)
  const things = useMemo(() => {
    const cast: { value: CubeTexture | null } = { value: null }
    const shared = {
      uCast: cast,
      uCore: { value: new Vector3(...HERO.core) },
      uPower: { value: 0 },
      uHeat: { value: 0 },
      uTime: { value: 0 },
      uPush: { value: 0 },
      uBurst: { value: 0 },
      uTone: { value: 1 },
      uIris: { value: 0 },
      uSmoke: { value: 0 },
      uSeal: { value: 1 },
      uMoon: { value: new Vector3(...HERO.at) },
      uLineA: { value: new Vector3(...HERO.from) },
      uLineB: { value: new Vector3(...HERO.core) },
    }
    const forms = makeForms(few ? 11 : 16)
    const rocks = Array.from({ length: ROCKS }, (_, i) => {
      const material = new ShaderMaterial({ uniforms: { ...shared, uHome: { value: forms.pointer[i].home }, uSeam: { value: 0 }, uShell: { value: 1 }, uSeal: { value: 1 }, uTone: { value: 1 }, uIris: { value: 0 }, uMorph: { value: 0 } }, vertexShader: pieceVertex, fragmentShader: stone })
      const rock = new Rock(material, forms.balls, i)
      rock.show(forms.raw[i], forms.pointer[i])
      rock.mesh.add(makeSmoke(forms.pointer[i], shared, few ? 6 : 11))
      return rock
    })
    // Larger splinters, and many small rocks.
    const splinters = [false, true].map((small) => {
      const { geometry, places } = makeSplinters(small ? (few ? 380 : 850) : few ? 60 : 190, small)
      const many = new InstancedBufferGeometry()
      for (const key of ['position', 'normal']) many.setAttribute(key, geometry.attributes[key])
      many.setAttribute('aAt', new InstancedBufferAttribute(places, 4))
      many.instanceCount = places.length / 4
      // Small ones are paler, or they would be lost in the dark.
      const mesh = new Mesh(many, new ShaderMaterial({ uniforms: { ...shared, uSeam: { value: 0 }, uShell: { value: 0 }, uTone: { value: small ? 2.6 : 1 } }, vertexShader: splinterVertex, fragmentShader: stone }))
      mesh.frustumCulled = false
      return mesh
    })
    const beams = new Beams(rocks, few ? 0.34 : 0.5, few ? 14 : 24)
    cast.value = beams.cast.texture
    const ripple = new Mesh(new PlaneGeometry(1, 1), new ShaderMaterial({ uniforms: { uAge: { value: 9 } }, vertexShader: rippleVertex, fragmentShader: rippleFragment, transparent: true, blending: AdditiveBlending }))
    ripple.frustumCulled = false
    ripple.renderOrder = 3
    return { shared, forms, rocks, splinters, beams, ripple }
  }, [few])
  useEffect(() => () => things.beams.dispose(), [things])
  const state = useRef({ age: 0, again: ride.again, idle: 99, down: false, held: 0, gather: 0, apart: 0, speed: 0, flash: 0, broken: false, building: false, build: 0, press: 0, ripple: 9, start: new Vector2() })
  const tools = useMemo(() => ({ pointer: new Vector2(), goal: new Vector3(), spot: new Vector3(), way: new Vector3(), euler: new Euler(), spin: new Quaternion(), a: new Vector3(), b: new Vector3(), qa: new Quaternion(), qb: new Quaternion(), flight: new Vector3(), tumble: new Quaternion(), stand: new Quaternion(), face: new Quaternion() }), [])

  useEffect(() => {
    if (still) return
    const s = state.current
    const free = (event: Event) => ride.u < 0.05 && !location.hash.startsWith('#work/') && !(event.target as Element).closest?.('a, button, dialog')
    const move = (event: PointerEvent) => {
      tools.pointer.set((event.clientX / innerWidth) * 2 - 1, 1 - (event.clientY / innerHeight) * 2)
      if (event.pointerType === 'mouse' || touch.held) s.idle = 0
      if (!touch.undecided) return
      const dx = Math.abs(event.clientX - s.start.x)
      const dy = Math.abs(event.clientY - s.start.y)
      if (Math.max(dx, dy) < 8) return
      // A finger that goes up or down wants to travel on. Sideways, it leads the light.
      touch.undecided = false
      touch.held = dx > dy
      if (!touch.held) s.down = false
    }
    const down = (event: PointerEvent) => {
      if (!free(event) || event.button || !event.isPrimary) return
      move(event)
      s.idle = 0
      s.down = true
      s.held = 0
      s.start.set(event.clientX, event.clientY)
      touch.undecided = event.pointerType !== 'mouse'
    }
    const up = () => {
      touch.held = touch.undecided = false
      if (!s.down) return
      s.down = false
      s.speed += s.held > 0.4 ? 11 : 6.5
      s.flash = s.held > 0.4 ? 1.6 : 1
      if (s.held <= 0.4 && s.building) s.ripple = 0
      play(s.held > 0.4 ? 'open' : 'pop')
      s.held = 0
    }
    const cancel = () => {
      touch.held = touch.undecided = s.down = false
      s.held = 0
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerdown', down)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
    return () => {
      cancel()
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerdown', down)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
    }
  }, [still, tools])

  useFrame(({ camera }, delta) => {
    if (!root.current) return
    const { shared, forms, rocks, ripple } = things
    const s = state.current
    const u = ride.u
    root.current.visible = still ? u < 0.5 : u < 1.3
    if (!root.current.visible) {
      // Everywhere else the line keeps to its own way.
      ride.lead.setScalar(0)
      return
    }
    const dt = Math.min(delta, 0.05)
    if (s.again !== ride.again) {
      s.again = ride.again
      s.age = s.speed = 0
      s.broken = false
    }
    if (ride.hurry && s.age < 1.6) s.age = 1.6
    s.age = still ? 20 : s.age + dt
    s.idle += dt
    shared.uTime.value = s.age
    if (s.down) s.held += dt

    // The end of the line leans towards the mouse. Alone it circles slowly.
    const awake = !still && s.idle < 6
    const lens = camera as PerspectiveCamera
    const stay = 1 - ease(u, 0.02, 0.2)
    if (awake) {
      const tall = Math.tan(MathUtils.degToRad(lens.fov / 2))
      tools.way.set(tools.pointer.x * tall * lens.aspect, tools.pointer.y * tall, -1).applyQuaternion(camera.quaternion)
      tools.spot.copy(tools.way).multiplyScalar((HERO.core[2] - camera.position.z) / tools.way.z).add(camera.position)
      tools.goal.copy(tools.spot).sub(tools.way.set(...HERO.core))
      tools.goal.setLength(Math.min(tools.goal.length() * 0.3, 1.15)).z = 0.3
    } else tools.goal.set(Math.sin(s.age * 0.5) * 0.35, Math.cos(s.age * 0.37) * 0.3, Math.sin(s.age * 0.29) * 0.6)
    tools.goal.multiplyScalar(still ? 0 : stay)
    ride.lead.lerp(tools.goal, 1 - Math.exp(-3.4 * dt))
    shared.uCore.value.copy(ride.tip)

    // The line arrives, the stone lights up, and then it breaks.
    const lit = still ? 1 : ease(s.age, 1.1, 2.6)
    s.flash = MathUtils.damp(s.flash, 0, 2.6, dt)
    s.gather = MathUtils.damp(s.gather, s.down && s.held > 0.15 ? 1 : 0, s.down ? 3.2 : 2.2, dt)
    const gather = s.gather
    const rest = still ? 0.46 : ease(s.age, LANDED, LANDED + 1.4) * (0.46 + 0.07 * Math.sin(s.age * 0.6)) + ease(u, 0.05, 0.5) * 0.9
    if (still) s.apart = rest
    else
      for (let i = 0; i < 2; i++) {
        // A heavy spring: it overshoots a little, and settles.
        s.speed += ((rest - s.apart) * 26 - s.speed * 6.4) * (dt / 2)
        s.apart = Math.max(s.apart + s.speed * (dt / 2), 0)
      }
    if (!s.broken && !still && s.age > LANDED + 0.1 && s.age < LANDED + 1) {
      // It breaks.
      s.broken = true
      s.flash = 1.3
      s.speed += 7
    }
    shared.uPower.value = lit * (1 + 0.06 * Math.sin(s.age * 2.1) + s.flash * 1.1 + gather * 0.7)
    // Embers first, then the cracks light up from inside before the block breaks.
    shared.uHeat.value = still ? 1 : (0.1 + 0.9 * ease(s.age, 0.8, 2.2)) * (1 + 0.08 * Math.sin(s.age * 1.3) + s.flash * 0.35 + gather * 0.15)
    // The rocks leave as the plates come apart.
    shared.uBurst.value = still ? 200 : Math.max(s.age - LANDED - 0.1, 0)
    shared.uPush.value = Math.max(s.apart - 0.46, 0) * 1.6

    // First the block becomes the pointer. From then on every hold turns the pointer into the eye.
    const first = still ? 1 : MathUtils.clamp((s.age - LANDED - 0.1) / BUILT, 0, 1)
    if (first < 1) s.building = false
    else if (!s.building) {
      s.building = true
      s.build = 0
      rocks.forEach((rock, i) => rock.show(forms.pointer[i], forms.eye[i]))
    }
    if (first < 1 && rocks[0].from !== forms.raw[0]) rocks.forEach((rock, i) => rock.show(forms.raw[i], forms.pointer[i]))
    const wanted = s.down && s.held > 0.18 ? 1 : 0
    s.build = MathUtils.clamp(s.build + (wanted ? dt / 1.5 : -dt / 1.15), 0, 1)
    s.press = MathUtils.damp(s.press, s.down ? 1 : 0, s.down ? 16 : 7, dt)
    const [from, to]: [Form, Form] = s.building ? [forms.pointer, forms.eye] : [forms.raw, forms.pointer]
    const progress = s.building ? s.build : first
    shared.uSmoke.value = s.building ? 1 - ease(progress, 0, 0.4) : ease(first, 0.6, 1)

    // The block comes from behind the camera, over the visitor's shoulder, and slows down.
    const fly = still ? 0 : (1 - MathUtils.clamp(s.age / LANDED, 0, 1)) ** 3
    tools.flight.copy(MIDDLE).add(tools.way.set(11.5, 7.5, 21).multiplyScalar(fly))
    tools.tumble.setFromEuler(tools.euler.set(0.3 + fly * 4.2, -0.4 - fly * 2.6, 0.75 + fly * 1.7))
    // The pointer stands a little turned, so its weight shows. It breathes.
    tools.stand.setFromEuler(tools.euler.set(-0.1 + Math.sin(s.age * 0.31) * 0.025 + s.press * 0.1, -0.36 + Math.sin(s.age * 0.23) * 0.05, 0.04))
    // The eye turns to the mouse.
    const look = tools.goal
    tools.face.setFromEuler(tools.euler.set(-look.y * 0.16, look.x * 0.2, 0.03))
    const blink = Math.max(1 - Math.abs(((s.age + 1.3) % 4.4) - 0.12) / 0.12, 0) ** 0.6
    const size = ride.narrow ? 0.66 : 1
    const loose = s.apart / 0.46

    /** Where a rock is in a form, and how it is turned. */
    const place = (form: Form, i: number, at: Vector3, turned: Quaternion) => {
      const { home, away, axis, turn, group } = form[i]
      if (form === forms.raw) {
        at.copy(home).addScaledVector(away, loose).applyQuaternion(tools.tumble).add(tools.flight)
        return turned.copy(tools.tumble)
      }
      if (form === forms.pointer) {
        at.copy(home).addScaledVector(away, loose)
        at.y += Math.sin(s.age * 0.4 + i * 1.7) * 0.045 * Math.min(s.apart, 1)
        at.sub(HEART).add(MIDDLE).applyQuaternion(tools.stand).add(HEART)
        at.z -= s.press * 0.9
        return turned.setFromAxisAngle(axis, turn * loose * (1 + 0.2 * Math.sin(s.age * 0.27 + i))).premultiply(tools.stand)
      }
      at.copy(home).addScaledVector(away, loose)
      // The lids open last, and blink.
      if (group === 0) at.y *= 1 - Math.max(blink * 0.62, 1 - ease(s.build, 0.8, 1)) * (home.y > 0 ? 0.72 : 0.5)
      if (group === 1) at.add(tools.way.copy(shared.uCore.value).sub(HEART).setZ(0).multiplyScalar(1 / size))
      at.multiplyScalar(size).applyQuaternion(tools.face).add(HEART)
      return turned.setFromAxisAngle(axis, turn * (1 + Math.sin(s.age * 0.5 + i))).premultiply(tools.face)
    }

    rocks.forEach((rock, i) => {
      const { mesh, shove, late, wild } = rock
      const k = ease(MathUtils.clamp(progress * 1.5 - late * 0.5, 0, 1), 0, 1)
      const swell = Math.sin(k * Math.PI)
      place(from, i, tools.a, tools.qa)
      place(to, i, tools.b, tools.qb)
      mesh.position.lerpVectors(tools.a, tools.b, k)
      if (swell > 0.001) {
        // On the way they swing out and around the light.
        tools.way.copy(mesh.position).sub(HEART)
        const [r, a] = [Math.hypot(tools.way.x, tools.way.y) + swell * (0.9 + late * 1.7), Math.atan2(tools.way.y, tools.way.x) + swell * (0.55 + late * 0.5)]
        mesh.position.set(HEART.x + Math.cos(a) * r, HEART.y + Math.sin(a) * r, mesh.position.z + swell * wild.z * 1.8)
      }
      mesh.quaternion.slerpQuaternions(tools.qa, tools.qb, k).premultiply(tools.spin.setFromAxisAngle(wild, swell * 2.1))
      mesh.scale.setScalar(MathUtils.lerp(1, to === forms.eye ? size : 1, k))
      const u2 = (mesh.material as ShaderMaterial).uniforms
      u2.uMorph.value = k
      // Whole, the lava stands in its breaks. Apart, it goes out there.
      const seal = (form: Form) => (form === forms.pointer ? 1 - ease(form[i].away.length() * loose, 0.2, 0.75) : form === forms.eye ? (form[i].group === 0 ? 0.8 : 0) : 1)
      u2.uSeal.value = MathUtils.lerp(seal(from), seal(to), k) * (1 - swell * 0.7)
      // The iris is so close to the light that it would burn out.
      const tone = (form: Form) => (form === forms.eye ? [1, 0.5, 0.75][form[i].group] : 1)
      u2.uIris.value = to === forms.eye && to[i].group === 1 ? k : 0
      u2.uTone.value = MathUtils.lerp(tone(from), tone(to), k)
      // Stone near the mouse gives way a little.
      tools.way.copy(mesh.position).sub(tools.spot).setZ(0)
      const near = awake && !s.down ? Math.exp(-tools.way.lengthSq() * 0.4) * 0.4 * stay : 0
      tools.way.setLength(near).z = 0
      shove.lerp(tools.way, 1 - Math.exp(-4 * dt))
      mesh.position.add(shove)
      mesh.quaternion.premultiply(tools.spin.setFromAxisAngle(wild, shove.length() * 0.3))
    })
    s.ripple += dt
    ripple.visible = s.ripple < 2.2
    ;(ripple.material as ShaderMaterial).uniforms.uAge.value = s.ripple
    ripple.position.copy(POINTER_TIP).add(MIDDLE).sub(HEART).applyQuaternion(tools.stand).add(HEART)
    // In the dive the camera passes through the light, so the haze thins out.
    // A computer that turns out to be slow gets softer beams.
    things.beams.share = few ? 0.34 : light ? 0.25 : 0.5
    things.beams.draw(gl, camera, shared.uCore.value, shared.uPower.value * (1 - ease(u, 0.2, 0.9)) * 0.95, s.age)
  })

  return (
    <group ref={root} userData={{ warmUp: true }}>
      <Glow at={[HERO.at[0], HERO.at[1], -22]} size={[56, 38]} color="#1a49e0" strength={0.05} hide={[0.25, 0.65]} />
      {things.rocks.map(({ mesh }, i) => (
        <primitive key={i} object={mesh} />
      ))}
      {things.splinters.map((mesh, i) => (
        <primitive key={i} object={mesh} />
      ))}
      <primitive object={things.ripple} />
      <primitive object={things.beams.mesh} />
    </group>
  )
}
