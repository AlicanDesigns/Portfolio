import { use, useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { type CubeTexture, Euler, Group, InstancedBufferAttribute, InstancedBufferGeometry, MathUtils, Mesh, Quaternion, ShaderMaterial, Vector2, Vector3, type PerspectiveCamera } from 'three'
import { HERO } from '../journey'
import { play } from '../sound'
import { touch } from '../touch'
import { cracks } from './cracks'
import { makeSmoke } from './smoke'
import { Beams } from './beams'
import { makeBlock } from './block'
import { makeSplinters } from './fragments'
import { headParts, type Part, Rock } from './rock'
import { ride } from './ride'
import { Glow } from './screens'

// The hero: where the line of light begins.
// - A jagged block of dark stone comes flying in, past the camera. The end of the line gets
//   inside it, and it breaks: there was a giant head in it all along.
// - The light is the mind of it. The head is made of plates of stone. The crown stands open,
//   and the light comes out there and through every break.
// - The head turns to the mouse. A click drives its plates apart; held down, it opens slowly.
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
  uniform float uCarved;
  uniform vec3 uLineA;
  uniform vec3 uLineB;
  varying vec3 vWorld;
  varying vec3 vLocal;
  varying vec3 vNormalLocal;
  varying mat3 vTurn;
  varying vec2 vInfo;
  varying vec3 vWay;
  varying vec2 vShade;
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
    // A carved face is smoother than raw stone, or it would be lost in the grain.
    float calm = 1.0 - uCarved * skin * 0.93;
    vec3 slope = calm * n1.yzw * 0.22 + calm * n2.yzw * mix(0.26, 0.17, glass) + mix(1.0, calm, 0.93) * n3.yzw * f3 * mix(0.24, 0.06, glass) + mix(1.0, calm, 0.85) * n4.yzw * f4 * mix(0.15, 0.02, glass) + mix(1.0, calm, 0.7) * n5.yzw * f5 * mix(0.07, 0.012, glass);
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
    w1 *= uSeal * (1.0 - 0.62 * uCarved);
    float g1 = (1.0 - smoothstep(w1 * 0.75, w1 + foot, rough)) * outer * smoothstep(0.0, 0.3, uSeal);
    // Finer cracks branch off from it, and end inside the stone.
    vec4 c2 = branch(vLocal, nl, jag);
    float w2 = branchWidth(off, n1.x, n2.x) * outer * (1.0 - uCarved);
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
    // The moon shows the face, from the side it looks to. A red glow comes from below, like from a fire.
    vec3 moon = normalize(vTurn * vec3(-0.5, 0.52, 0.69));
    float face = uCarved * skin, polish = 0.7 + 0.6 * grain;
    float lamp = vShade.x * max(dot(n, moon), 0.0);
    c += face * vec3(0.05, 0.064, 0.1) * lamp * lamp * 5.0 * polish;
    c += face * vec3(0.5, 0.68, 1.0) * vShade.x * (pow(max(dot(n, normalize(moon + v)), 0.0), 18.0) * 0.1 + pow(max(dot(n, normalize(moon + v)), 0.0), 80.0) * 0.2) * polish;
    c += face * vec3(0.16, 0.012, 0.007) * pow(max(dot(n, normalize(vec3(0.75, -0.6, 0.2))), 0.0), 1.5) * vShade.y * polish;
    c *= mix(1.0, vShade.y, face);
    c *= min(uTone, 1.0);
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
  attribute vec2 aInfo;
  attribute vec3 aWay;
  attribute vec2 aShade;
  varying vec2 vShade;
  varying vec2 vInfo;
  varying vec3 vWay;
  uniform vec3 uHome;
  void main() {
    vInfo = aInfo;
    vShade = aShade;
    vWay = aWay;
    // Every stone keeps its own pattern, wherever it goes.
    vLocal = position + uHome;
    vNormalLocal = normal;
    vTurn = mat3(modelMatrix);
    vec4 world = modelMatrix * vec4(position, 1.0);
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
  varying vec2 vShade;
  void main() {
    vShade = vec2(0.0, 1.0);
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

const MIDDLE = new Vector3(...HERO.at)
/** When the block is there, and when it breaks. */
const LANDED = 2.0
/** The middle of the head. Its light is a little above, behind the forehead. */
const HEAD = new Vector3(MIDDLE.x, MIDDLE.y + 0.3, MIDDLE.z)

/** Where a plate of the head floats once the head has opened. */
function floating({ home }: Part, i: number) {
  const away = home.clone().setY(home.y - 0.6).normalize()
  const luck = (i * 0.618) % 1
  // The crown is open: its plates have come loose, and rise.
  const crown = MathUtils.smoothstep(home.y, 1.25, 2.4) * MathUtils.smoothstep(home.z + home.x * 0.6, -2.2, 0.6)
  away.multiplyScalar(0.035 + luck * 0.05 + crown * (0.75 + luck * 1.1))
  away.y += crown * (0.35 + luck * 0.7)
  // The neck falls apart towards its end.
  const low = MathUtils.smoothstep(-home.y, 3, 4.4)
  away.y -= low * (0.1 + luck * 0.3)
  return { away, turn: (0.02 + crown * 0.75 + low * 0.3) * (i % 2 ? 1 : -1) }
}

export function Hero({ still, light }: { still: boolean; light: boolean }) {
  const [few] = useState(light)
  const parts = use(headParts)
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
      uCarved: { value: 0 },
      uSmoke: { value: 0 },
      uSeal: { value: 1 },
      uMoon: { value: new Vector3(...HERO.at) },
      uLineA: { value: new Vector3(...HERO.from) },
      uLineB: { value: new Vector3(...HERO.core) },
    }
    const cut = (parts: Part[], carved: number) =>
      parts.map((part, i) => {
        const material = new ShaderMaterial({ uniforms: { ...shared, uHome: { value: part.home }, uSeam: { value: 0 }, uShell: { value: 1 }, uSeal: { value: 1 }, uTone: { value: 1 }, uCarved: { value: carved } }, vertexShader: pieceVertex, fragmentShader: stone })
        return new Rock(material, part, i)
      })
    const block = still ? [] : cut(makeBlock(few ? 11 : 16), 0)
    const head = cut(parts, 1)
    head.forEach((rock, i) => rock.mesh.add(makeSmoke(parts[i], shared, few ? 4 : 7)))
    const floats = parts.map(floating)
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
    const beams = new Beams([...block, ...head], few ? 0.34 : 0.5, few ? 14 : 24)
    cast.value = beams.cast.texture
    return { shared, block, head, floats, splinters, beams }
  }, [few, still, parts])
  useEffect(() => () => things.beams.dispose(), [things])
  const state = useRef({ age: 0, again: ride.again, idle: 99, down: false, held: 0, gather: 0, apart: 0, speed: 0, flash: 0, yaw: 0, pitch: 0, broken: false, start: new Vector2() })
  const tools = useMemo(() => ({ pointer: new Vector2(), goal: new Vector3(), spot: new Vector3(), way: new Vector3(), euler: new Euler(), spin: new Quaternion(), flight: new Vector3(), tumble: new Quaternion(), face: new Quaternion() }), [])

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
    const { shared, block, head, floats } = things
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

    // The block comes from behind the camera, over the visitor's shoulder, and slows down.
    const fly = still ? 0 : (1 - MathUtils.clamp(s.age / LANDED, 0, 1)) ** 3
    tools.flight.copy(HEAD).add(tools.way.set(11.5, 7.5, 21).multiplyScalar(fly))
    tools.tumble.setFromEuler(tools.euler.set(0.06 + fly * 4.2, -0.4 - fly * 2.6, 0.12 + fly * 1.7))
    // It breaks, and its pieces are thrown into the dark.
    const out = still ? 1 : 1 - Math.exp(-Math.max(s.age - LANDED - 0.1, 0) * 1.15)
    for (const { mesh, home, luck, axis } of block) {
      mesh.visible = out < 0.985
      tools.way.copy(home).setY(home.y * 0.55).normalize()
      mesh.position.copy(home).multiplyScalar(1.3).addScaledVector(tools.way, out * (15 + luck * 14)).applyQuaternion(tools.tumble).add(tools.flight)
      mesh.position.z -= out * 5
      mesh.quaternion.setFromAxisAngle(axis, out * (3 + luck * 6)).premultiply(tools.tumble)
      mesh.scale.setScalar(1.3)
    }

    // The head was in it. It looks away at first, and slowly turns to the light of the moon.
    const wake = still ? 1 : 1 - (1 - MathUtils.clamp((s.age - LANDED) / 4.2, 0, 1)) ** 3
    const look = tools.goal
    s.yaw = MathUtils.damp(s.yaw, look.x * 0.2, 2.4, dt)
    s.pitch = MathUtils.damp(s.pitch, -look.y * 0.12, 2.4, dt)
    tools.face.setFromEuler(tools.euler.set(0.02 + (1 - wake) * 0.45 + s.pitch + Math.sin(s.age * 0.31) * 0.012, -0.62 + (1 - wake) * 1.5 + s.yaw + Math.sin(s.age * 0.23) * 0.03, 0.05 - (1 - wake) * 0.2))
    const loose = s.apart / 0.46
    // Held down, the face opens too. It also makes way for the dive.
    const wide = 1 + gather * 5 + Math.max(loose - 1, 0) * (1 - ease(u, 0.02, 0.1)) * 5 + ease(u, 0.04, 0.34) * 9
    // It has to fit into the block it comes from.
    const grown = still ? 1 : 0.8 + 0.2 * ease(s.age, LANDED, LANDED + 0.55)
    head.forEach(({ mesh, home, shove, luck, axis }, i) => {
      mesh.visible = still || s.age > LANDED + 0.12
      const { away, turn } = floats[i]
      const far = away.length() > 0.4 ? 1 + gather * 0.5 : wide
      mesh.position.copy(home).addScaledVector(away, loose * far)
      mesh.position.y += Math.sin(s.age * 0.4 + i * 1.7) * 0.05 * Math.min(away.length() * loose, 1)
      mesh.position.multiplyScalar(grown).applyQuaternion(tools.face).add(HEAD)
      mesh.scale.setScalar(grown)
      mesh.quaternion.setFromAxisAngle(axis, turn * loose * (1 + 0.2 * Math.sin(s.age * 0.27 + i)) + gather * (luck - 0.5) * 0.25).premultiply(tools.face)
      // Whole, the lava stands in its breaks. Apart, it goes out there.
      ;(mesh.material as ShaderMaterial).uniforms.uSeal.value = 1 - ease(away.length() * loose * far, 0.25, 0.8)
      // Stone near the mouse gives way a little.
      tools.way.copy(mesh.position).sub(tools.spot).setZ(0)
      const near = awake && !s.down ? Math.exp(-tools.way.lengthSq() * 0.4) * 0.22 * stay : 0
      tools.way.setLength(near).z = 0
      shove.lerp(tools.way, 1 - Math.exp(-4 * dt))
      mesh.position.add(shove)
      mesh.quaternion.premultiply(tools.spin.setFromAxisAngle(axis, shove.length() * 0.3))
    })
    shared.uSmoke.value = still ? 1 : ease(s.age, LANDED + 1.5, LANDED + 3.5)
    // In the dive the camera passes through the light, so the haze thins out.
    // A computer that turns out to be slow gets softer beams.
    things.beams.share = few ? 0.34 : light ? 0.25 : 0.5
    things.beams.draw(gl, camera, shared.uCore.value, shared.uPower.value * (1 - ease(u, 0.2, 0.9)) * 0.95, s.age)
  })

  return (
    <group ref={root} userData={{ warmUp: true }}>
      <Glow at={[HERO.at[0], HERO.at[1], -22]} size={[56, 38]} color="#1a49e0" strength={0.05} hide={[0.25, 0.65]} />
      {[...things.block, ...things.head].map(({ mesh }, i) => (
        <primitive key={i} object={mesh} />
      ))}
      {things.splinters.map((mesh, i) => (
        <primitive key={i} object={mesh} />
      ))}
      <primitive object={things.beams.mesh} />
    </group>
  )
}
