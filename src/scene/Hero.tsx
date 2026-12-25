import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { type CubeTexture, Euler, Group, InstancedBufferAttribute, InstancedBufferGeometry, MathUtils, Mesh, Quaternion, ShaderMaterial, Vector2, Vector3, type PerspectiveCamera } from 'three'
import { HERO } from '../journey'
import { play } from '../sound'
import { touch } from '../touch'
import { Beams } from './beams'
import { makeShell, MOUTH } from './shell'
import { makePieces, makeSplinters } from './fragments'
import { ride } from './ride'
import { Glow } from './screens'

// The hero: where the line of light begins.
// - A moon of dark stone, broken open from the inside: the only light is the end of the
//   line, which has gone in from behind.
// - In its hollow float nine more pieces, turned away and out of order. They are Alican's
//   logo, for those who find it.
// - The end of the line follows the mouse, and its light travels over the stone.
// - A click drives the plates apart. Press and hold, and the moon opens and the pieces
//   inside come together as the logo.
// - Scrolling follows the line through the opening, down to the first project. At the very
//   end of the site the same line draws the logo again.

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
  uniform vec3 uLineA;
  uniform vec3 uLineB;
  varying vec3 vWorld;
  varying vec3 vLocal;
  varying vec3 vNormalLocal;
  varying mat3 vTurn;
  varying float vEdge;
  /** How far down the lava is. */
  const float DEEP = 0.34;
  float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  /** Noise together with its slope. */
  vec4 noised(vec3 x) {
    vec3 i = floor(x), w = fract(x);
    vec3 u = w * w * w * (w * (w * 6.0 - 15.0) + 10.0), du = 30.0 * w * w * (w * (w - 2.0) + 1.0);
    float a = hash(i), b = hash(i + vec3(1, 0, 0)), c = hash(i + vec3(0, 1, 0)), d = hash(i + vec3(1, 1, 0));
    float e = hash(i + vec3(0, 0, 1)), f = hash(i + vec3(1, 0, 1)), g = hash(i + vec3(0, 1, 1)), h = hash(i + vec3(1, 1, 1));
    float k1 = b - a, k2 = c - a, k3 = e - a, k4 = a - b - c + d, k5 = a - c - e + g, k6 = a - b - e + f, k7 = -a + b + c - d + e - f - g + h;
    return vec4(a + k1 * u.x + k2 * u.y + k3 * u.z + k4 * u.x * u.y + k5 * u.y * u.z + k6 * u.z * u.x + k7 * u.x * u.y * u.z,
      du * vec3(k1 + k4 * u.y + k6 * u.z + k7 * u.y * u.z, k2 + k5 * u.z + k4 * u.x + k7 * u.z * u.x, k3 + k6 * u.x + k5 * u.y + k7 * u.x * u.y));
  }
  /** How far down the eye gets into a crack before it meets a wall: 0 at the top, 1 at the bottom. The walls lean in. */
  float fall(float side, float drift, float wide) {
    float lean = wide * 0.6 / DEEP, t = DEEP;
    if (lean + drift > 0.0) t = min(t, (wide - side) / (lean + drift));
    if (lean - drift > 0.0) t = min(t, (wide + side) / (lean - drift));
    return clamp(t / DEEP, 0.0, 1.0);
  }
  /** A crack through the stone: how far away it is, and which way. */
  vec4 cleft(vec3 p, vec3 up, float size, vec3 bend) {
    vec4 k = noised(p * size + bend);
    float side = k.x * 2.0 - 1.0;
    vec3 way = k.yzw * 2.0 * size * sign(side);
    // Measured along the surface. Where a crack would run flat under it, there is none.
    way -= up * dot(way, up);
    float steep = length(way) / size;
    return vec4(abs(side) / (max(steep, 0.01) * size) + (1.0 - smoothstep(0.15, 0.5, steep)) * 0.2, way / (max(steep, 0.55) * size));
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
    // The moon: weathered outside, and glassy like obsidian where it broke.
    float high = length(vLocal);
    float skin = mix(1.0, smoothstep(2.85, 3.4, high + (n2.x - 0.5) * 0.16), uShell);
    // Black glass everywhere: satin where it cooled in the air, polished where it broke.
    float glass = mix(0.8, 0.42, skin);
    vec3 slope = n1.yzw * 0.22 + n2.yzw * mix(0.26, 0.17, glass) + n3.yzw * f3 * mix(0.24, 0.06, glass) + n4.yzw * f4 * mix(0.15, 0.02, glass) + n5.yzw * f5 * mix(0.07, 0.012, glass);
    // Breaks in glass run in fine shells.
    float shells = sin(length(vLocal - vec3(1.3, 4.1, 2.2)) * 21.0 + n1.x * 9.0);
    slope += normalize(vLocal - vec3(1.3, 4.1, 2.2)) * shells * 0.16 * glass * smoothstep(0.35, 0.7, n2.x);
    // The lines where the moon breaks: how far this spot is from the nearest one. On the broken
    // sides that is the way back to the outside, or to the hollow, and there is no line on them.
    vec3 flat3 = cross(dFdx(vLocal), dFdy(vLocal));
    float outer = smoothstep(0.5, 0.85, abs(dot(flat3, vLocal)) / max(length(flat3) * high, 1e-9));
    float under = min(max(3.2 - high, 0.0), max(high - 2.66, 0.0));
    float off = length(vec2(max(vEdge, 0.0), under)) + (1.0 - uShell) * 9.0;
    vec3 jag = n2.yzw * 0.06 + n3.yzw * 0.035;
    float rough = off + (n3.x - 0.5) * 0.035 + (n2.x - 0.5) * 0.03;
    // Where the eye ends up at the bottom of a crack: further along, the more it looks from the side.
    vec3 sight = -normalize(cameraPosition - vWorld) * vTurn;
    vec3 floor3 = vLocal + sight * (DEEP / max(-dot(sight, nl), 0.35));
    vec3 dx = dFdx(vLocal), dy = dFdy(vLocal);
    vec3 rise = (cross(dy, flat3) * dFdx(vEdge) + cross(flat3, dx) * dFdy(vEdge)) / max(dot(flat3, flat3), 1e-12);
    rise *= min(1.0, 1.5 / max(length(rise), 0.001));
    // The break is wide in some places and almost shut in others.
    float w1 = 0.065 + 0.095 * smoothstep(0.35, 0.75, n1.x);
    float g1 = (1.0 - smoothstep(w1 * 0.45, w1 + foot, rough)) * outer;
    // Finer cracks branch off from it, and end inside the stone.
    vec4 c2 = cleft(vLocal, nl, 1.25, jag * 1.2 + 31.0);
    float w2 = (0.036 + 0.062 * n2.x) * (1.0 - smoothstep(0.08, 0.45, off + (n1.x - 0.5) * 0.5));
    float g2 = w2 > 0.004 ? 1.0 - smoothstep(w2 * 0.45, w2 + foot, c2.x) : 0.0;
    float groove = max(g1, g2);
    // The skin of lava that was still moving when it set: it is pushed together into ropes.
    float folds = dot(vLocal, vec3(3.6, 7.4, 2.4)) + n1.x * 7.5 + n2.x * 1.5;
    vec3 across = vec3(3.6, 7.4, 2.4) + n1.yzw * 12.75 + n2.yzw * 7.65;
    float pushed = skin * smoothstep(0.22, 0.6, n2.x * 0.4 + n1.x * 0.6) * (1.0 - smoothstep(0.35, 1.1, foot * length(across)));
    float rope = abs(sin(folds)), strand = abs(sin(folds * 3.0 + n3.x * 2.2));
    slope += across * (sign(sin(folds)) * cos(folds) * 0.055 + sign(sin(folds * 3.0 + n3.x * 2.2)) * cos(folds * 3.0 + n3.x * 2.2) * 0.022 * f3) * pushed;
    float hole = pushed * (pow(1.0 - rope, 3.0) * 0.8 + pow(1.0 - strand, 4.0) * 0.25);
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

    // Nearly black, so the light lives in the sheen.
    base *= vec3(0.62, 0.6, 0.66);
    base *= uTone * (1.0 - hole * 0.8) * mix(1.0, 0.5, (1.0 - skin) * uShell);

    // The end of the line, and the rest of it.
    vec3 to = uCore - vWorld;
    float d = length(to);
    to /= d;
    // Turned away from the light it is dark anyway.
    float open = dot(plain, to) > -0.45 ? seen(vWorld + plain * 0.07) : 0.0;
    // White-hot up close, and bluer the further it has to go.
    vec3 blue = mix(vec3(0.05, 0.24, 1.0), vec3(0.42, 0.72, 1.0), exp(-d * 0.6));
    // Glowing stone takes less of the blue.
    blue *= mix(1.0, 0.6, glass * uShell);
    vec3 c = base * blue * max(dot(n, to), 0.0) * open * uPower * 21.0 / (0.8 + d * d * 0.15);
    vec3 h = normalize(to + v);
    float shine = max(dot(n, h), 0.0);
    c += (blue + 0.15) * mix(pow(shine, 26.0) * 0.55 + pow(shine, 90.0) * 1.8, pow(shine, 60.0) * 0.9 + pow(shine, 420.0) * 12.0, glass) * open * uPower / (1.0 + d * d * 0.16) * (0.25 + grain) * (1.0 - hole) * 0.6;
    // Grains of mica catch the light one by one.
    float mica = open * shine > 0.3 && skin < 0.5 ? pow(noised(vLocal * 85.0).x, 16.0) : 0.0;
    c += (blue + 0.4) * mica * pow(shine, 6.0) * open * uPower * 5.0 / (1.0 + d * d * 0.2);
    vec3 ab = uLineB - uLineA;
    vec3 q = uLineA + ab * clamp(dot(vWorld - uLineA, ab) / dot(ab, ab), 0.0, 1.0) - vWorld;
    float e = length(q);
    c += base * blue * max(dot(n, q / e), 0.0) * uPower * 5.0 / (1.0 + e * e * 0.4);
    // A cold, faint light from above shows the weight of the rest.
    c += base * vec3(0.5, 0.6, 0.85) * (max(dot(n, normalize(vec3(-0.5, 0.75, 0.55))), 0.0) * 0.32 + 0.03);
    // The glass mirrors a long lamp above and a pale one behind.
    vec3 m = reflect(-v, n);
    float fresnel = 0.05 + 0.95 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
    vec3 mirror = vec3(0.55, 0.75, 1.0) * 1.5 * smoothstep(0.62, 0.9, m.y) * smoothstep(0.9, 0.2, abs(m.x + 0.2)) + vec3(0.08, 0.3, 1.0) * 1.3 * smoothstep(0.35, 0.95, m.x);
    c += mirror * fresnel * mix(0.1, 1.0, glass) * mix(1.0, 0.55, skin) * (0.5 + 0.5 * n2.x) * min(uPower + 0.15, 1.3);
    // Fresh lava has a thin film on it that shimmers from steel blue to violet and bronze.
    float film = 0.5 + 0.5 * sin(dot(n, v) * 7.0 + n1.x * 5.0 + folds * 0.12);
    c += mix(mix(vec3(0.05, 0.16, 0.42), vec3(0.2, 0.09, 0.34), film), vec3(0.34, 0.17, 0.09), smoothstep(0.72, 1.0, film) * 0.7) * pow(1.0 - max(dot(n, v), 0.0), 2.0) * skin * (1.0 - hole) * 0.2 * (0.35 + 0.65 * min(uPower, 1.0));
    // No light from outside gets down into a crack.
    c *= 1.0 - groove;
    // Lava. It is at the bottom of the breaks and their branches and nowhere else. The near wall hides a part of it.
    float down = max(-dot(sight, nl), 0.35);
    float depth = max(g1 > 0.0 ? fall(min(rough, w1), dot(rise, sight) / down, w1) : 0.0, g2 > 0.0 ? fall(min(c2.x, w2), dot(c2.yzw, sight) / down, w2) : 0.0);
    // It flows: slowly in large tongues, faster in small ones, and now and then it swells.
    vec3 flow = vec3(uTime * 0.16, -uTime * 0.26, uTime * 0.1);
    float melt = noised(floor3 * 2.1 + flow).x * 0.62 + noised(floor3 * 6.3 + flow * 2.3 + 9.0).x * 0.38;
    float swell = 0.78 + 0.22 * sin(uTime * 0.85 + n1.x * 11.0 + vLocal.y * 1.3);
    // Dark crust drifts on it. Only where it is torn open is the lava bright.
    float torn = smoothstep(0.4, 0.66, melt) * swell;
    float pool = smoothstep(0.86, 1.0, depth) * groove;
    float heat = clamp(pool * (0.16 + 0.8 * torn), 0.0, 1.0);
    c += mix(vec3(0.42, 0.006, 0.003), vec3(1.0, 0.1, 0.014), heat * heat) * heat * 1.05 * uShell * uHeat;
    // It lights the lower part of the walls. Layers of older lava show in them.
    float layers = 0.55 + 0.45 * sin(depth * 26.0 + n2.x * 9.0);
    c += vec3(0.3, 0.012, 0.004) * exp((depth - 1.0) * 4.2) * (1.0 - pool) * groove * layers * (0.25 + 0.75 * torn) * uShell * uHeat;
    c += vec3(0.006, 0.009, 0.018) * pow(1.0 - depth, 2.0) * groove * layers;
    // A lamp far behind draws a thin edge around the dark side.
    float edge = pow(1.0 - max(dot(n, v), 0.0), 3.0) * (1.0 - groove * 0.9);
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
  attribute float aEdge;
  varying float vEdge;
  uniform vec3 uHome;
  void main() {
    vEdge = aEdge;
    // The pattern runs on from piece to piece, as in one block.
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
  uniform vec3 uMouth;
  uniform vec3 uCore;
  varying vec3 vWorld;
  varying vec3 vLocal;
  varying vec3 vNormalLocal;
  varying mat3 vTurn;
  varying float vEdge;
  void main() {
    vEdge = 1.0;
    float luck = fract(aAt.x * 3.71 + aAt.y * 1.93);
    float other = fract(aAt.y * 5.13 + aAt.z * 2.37), third = fract(aAt.z * 7.77 + aAt.x * 1.31);
    // All of them start in the hollow of the moon, and fly out when it breaks.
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
      uMoon: { value: new Vector3(...HERO.at) },
      uMouth: { value: MOUTH },
      uLineA: { value: new Vector3(...HERO.from) },
      uLineB: { value: new Vector3(...HERO.core) },
    }
    const pieces = makePieces(few ? 0.3 : 0.17).map((piece) => {
      const mesh = new Mesh(piece.geometry, new ShaderMaterial({ uniforms: { ...shared, uHome: { value: piece.home }, uSeam: { value: 1 }, uShell: { value: 0 } }, vertexShader: pieceVertex, fragmentShader: stone }))
      return { ...piece, mesh, shove: new Vector3() }
    })
    const plates = makeShell(few ? 12 : 20).map((plate) => {
      const mesh = new Mesh(plate.geometry, new ShaderMaterial({ uniforms: { ...shared, uHome: { value: plate.home }, uSeam: { value: 0 }, uShell: { value: 1 } }, vertexShader: pieceVertex, fragmentShader: stone }))
      return { ...plate, mesh, shove: new Vector3() }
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
    const beams = new Beams([...plates, ...pieces], few ? 0.34 : 0.5, few ? 14 : 24)
    cast.value = beams.cast.texture
    return { shared, plates, pieces, splinters, beams }
  }, [few])
  useEffect(() => () => things.beams.dispose(), [things])
  const state = useRef({ age: 0, idle: 99, down: false, held: 0, gather: 0, apart: 0, speed: 0, flash: 0, start: new Vector2() })
  const tools = useMemo(() => ({ pointer: new Vector2(), goal: new Vector3(), spot: new Vector3(), way: new Vector3(), hub: new Quaternion(), euler: new Euler() }), [])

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
    const { shared, plates, pieces } = things
    const s = state.current
    const u = ride.u
    root.current.visible = still ? u < 0.5 : u < 1.3
    if (!root.current.visible) return
    const dt = Math.min(delta, 0.05)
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
    const rest = still ? 0.46 : ease(s.age, 1.9, 3.4) * (0.46 + 0.07 * Math.sin(s.age * 0.6)) + ease(u, 0.05, 0.5) * 0.9
    if (still) s.apart = rest
    else
      for (let i = 0; i < 2; i++) {
        // A heavy spring: it overshoots a little, and settles.
        s.speed += ((rest - s.apart) * 26 - s.speed * 6.4) * (dt / 2)
        s.apart = Math.max(s.apart + s.speed * (dt / 2), 0)
      }
    shared.uPower.value = lit * (1 + 0.06 * Math.sin(s.age * 2.1) + s.flash * 1.1 + gather * 0.7)
    // Embers first, then the cracks light up from inside before the moon breaks.
    shared.uHeat.value = still ? 1 : (0.1 + 0.9 * ease(s.age, 0.8, 2.2)) * (1 + 0.08 * Math.sin(s.age * 1.3) + s.flash * 0.35 + gather * 0.15)
    // The rocks leave as the plates come apart.
    shared.uBurst.value = still ? 200 : Math.max(s.age - 2.15, 0)
    shared.uPush.value = Math.max(s.apart - 0.46, 0) * 1.6

    // The logo in the hollow: small, turned away and out of order, until someone holds.
    const whole = ease(gather, 0, 1)
    tools.hub.setFromEuler(tools.euler.set((1 - whole) * 0.5, (1 - whole) * (-0.95 + Math.sin(s.age * 0.12) * 0.3), (1 - whole) * 0.7))
    const small = MathUtils.lerp(0.5, 0.92, whole)

    plates.forEach(({ mesh, home, away, axis, turn, shove }, i) => {
      const out = (s.apart / 0.46) * (1 + whole * 1.5)
      mesh.position.set(...HERO.at).add(home).addScaledVector(away, out)
      // Held open, every plate leaves room for what is inside.
      mesh.position.addScaledVector(tools.way.copy(home).setZ(home.z * 0.4).normalize(), whole * 2.1)
      mesh.position.y += Math.sin(s.age * 0.4 + i * 1.7) * 0.05 * Math.min(s.apart, 1)
      tools.way.copy(mesh.position).sub(tools.spot).setZ(0)
      const near = awake && !s.down ? Math.exp(-tools.way.lengthSq() * 0.4) * 0.4 * stay : 0
      tools.way.setLength(near).z = 0
      shove.lerp(tools.way, 1 - Math.exp(-4 * dt))
      mesh.position.add(shove)
      mesh.quaternion.setFromAxisAngle(axis, turn * out * (1 + 0.2 * Math.sin(s.age * 0.27 + i)) + shove.length() * 0.3)
    })

    pieces.forEach(({ mesh, home, away, axis, turn, shove }, i) => {
      const loose = s.apart * 1.7 * (1 - whole)
      mesh.position.copy(home).addScaledVector(away, loose).multiplyScalar(small).applyQuaternion(tools.hub).add(tools.way.set(...HERO.at))
      mesh.scale.setScalar(small)
      mesh.position.y += Math.sin(s.age * 0.5 + i * 1.7) * 0.07 * Math.min(s.apart, 1)
      // Stone near the mouse gives way.
      tools.way.copy(mesh.position).sub(tools.spot).setZ(0)
      const near = awake && !s.down ? Math.exp(-tools.way.lengthSq() * 0.3) * 0.3 * stay : 0
      tools.way.setLength(near).z = -near * 0.9
      shove.lerp(tools.way, 1 - Math.exp(-4 * dt))
      mesh.position.add(shove)
      mesh.quaternion.setFromAxisAngle(axis, turn * loose * 3 * (1 + 0.25 * Math.sin(s.age * 0.33 + i)) + shove.length() * 0.35).premultiply(tools.hub)
    })
    // In the dive the camera passes through the light, so the haze thins out.
    // A computer that turns out to be slow gets softer beams.
    things.beams.share = few ? 0.34 : light ? 0.25 : 0.5
    things.beams.draw(gl, camera, shared.uCore.value, shared.uPower.value * (1 - ease(u, 0.2, 0.9)) * 0.95, s.age)
  })

  return (
    <group ref={root} userData={{ warmUp: true }}>
      <Glow at={[HERO.at[0], HERO.at[1], -22]} size={[56, 38]} color="#1a49e0" strength={0.05} hide={[0.25, 0.65]} />
      {things.plates.map(({ mesh }, i) => (
        <primitive key={i} object={mesh} />
      ))}
      {things.pieces.map(({ mesh }, i) => (
        <primitive key={i} object={mesh} />
      ))}
      {things.splinters.map((mesh, i) => (
        <primitive key={i} object={mesh} />
      ))}
      <primitive object={things.beams.mesh} />
    </group>
  )
}
