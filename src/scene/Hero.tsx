import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { AdditiveBlending, Color, Euler, Group, MathUtils, Matrix4, Mesh, type PerspectiveCamera, PlaneGeometry, Quaternion, ShaderMaterial, Vector2, Vector3, Vector4 } from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { HERO } from '../journey'
import { play } from '../sound'
import { touch } from '../touch'
import { Liquid } from './liquid'
import { ride } from './ride'
import { Valley } from './valley'

// The hero: a doorway.
// - The line of light comes out of the dark, over black water, and builds a door: it runs once around
//   the frame, then touches the middle, and liquid glass fills it. Behind it the sun comes up over a lake.
// - The end of the line follows the mouse, everywhere on this page. On the door it draws through the glass,
//   which is a real liquid, and the waves bend what is behind it.
// - A touch lets the next hour of the day wash in.
// - Scrolling goes through the glass, over the lake, and down to the first project.

const ease = MathUtils.smoothstep
const [WIDE, TALL] = HERO.door
const THICK = 0.34
const FRONT = THICK / 2
/** When the line arrives. */
const TOUCH = 1.55
/** When it has drawn the whole frame, and when the glass starts to fill it. */
const BUILT = TOUCH + 1.75
const FILL = BUILT + 0.3

/** A spot on the frame, this far along it. The shaders have the same way round, see around(). */
function onFrame(share: number, target: Vector3) {
  const x = WIDE / 2 - 0.03, y = TALL / 2 - 0.03
  let way = (share % 1) * 4 * (x + y)
  const up = y - HERO.touch[1]
  if (way < up) return target.set(-x, HERO.touch[1] + way, 0.2)
  if ((way -= up) < 2 * x) return target.set(way - x, y, 0.2)
  if ((way -= 2 * x) < 2 * y) return target.set(x, y - way, 0.2)
  if ((way -= 2 * y) < 2 * x) return target.set(x - way, -y, 0.2)
  return target.set(-x, way - 2 * x - y, 0.2)
}

const studio = /* glsl */ `
  /** What the dark room around it looks like in a mirror: long lamps, a red one low on the right. */
  vec3 studio(vec3 d) {
    float k = smoothstep(0.35, 0.95, dot(d, normalize(vec3(-0.55, 0.8, 0.25))));
    vec3 c = vec3(0.004, 0.009, 0.03) + vec3(0.012, 0.03, 0.1) * (0.5 + 0.5 * d.y);
    c += vec3(0.75, 0.92, 1.25) * k * k * 1.3;
    c += vec3(0.8, 0.95, 1.3) * smoothstep(0.035, 0.0, abs(d.x * 0.8 + d.y * 0.35 - 0.32)) * step(0.0, d.y) * 0.8;
    c += vec3(1.3, 0.07, 0.04) * pow(max(dot(d, normalize(vec3(0.9, -0.32, 0.12))), 0.0), 7.0) * 1.1;
    return c;
  }
`
const localVertex = /* glsl */ `
  varying vec3 vLocal;
  varying vec3 vNormalLocal;
  varying vec3 vWorld;
  varying mat3 vTurn;
  void main() {
    vLocal = position;
    vNormalLocal = normal;
    vTurn = mat3(modelMatrix);
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`
/** How far along the frame a spot is, from 0 to 1. The light starts on the left edge, goes up, and comes back from below. */
const around = /* glsl */ `
  #define TOUCH vec2(${HERO.touch[0].toFixed(2)}, ${HERO.touch[1].toFixed(2)})
  float around(vec2 p, vec2 h) {
    vec2 in2 = h - abs(p);
    float up = h.y - TOUCH.y, round2 = 4.0 * (h.x + h.y);
    if (in2.x < in2.y) return (p.x > 0.0 ? up + 2.0 * h.x + h.y - p.y : p.y > TOUCH.y ? p.y - TOUCH.y : round2 + p.y - TOUCH.y) / round2;
    return (p.y > 0.0 ? up + p.x + h.x : up + 2.0 * h.x + 2.0 * h.y + h.x - p.x) / round2;
  }
`
const glass = /* glsl */ `
  ${around}
  uniform sampler2D uView;
  uniform sampler2D uWaves;
  uniform sampler2D uNoise;
  uniform vec2 uScreen;
  uniform vec2 uHalf;
  uniform vec2 uCell;
  uniform vec3 uTouch;
  uniform float uDraw;
  uniform float uFill;
  uniform float uTime;
  uniform float uNear;
  uniform float uPower;
  uniform vec3 uShine;
  uniform mat4 uLook;
  varying vec3 vLocal;
  varying vec3 vNormalLocal;
  varying vec3 vWorld;
  varying mat3 vTurn;
  ${studio}
  vec2 slope(vec2 uv) {
    vec2 g = vec2(0.0);
    // Two distances, so the waves are smooth and still have fine crests.
    for (int i = 1; i < 3; i++) {
      vec2 s = uCell * (float(i) * 1.5 - 0.3);
      g += vec2(texture2D(uWaves, uv + vec2(s.x, 0.0)).x - texture2D(uWaves, uv - vec2(s.x, 0.0)).x,
                texture2D(uWaves, uv + vec2(0.0, s.y)).x - texture2D(uWaves, uv - vec2(0.0, s.y)).x) / (0.086 * (float(i) * 1.5 - 0.3));
    }
    // Even at rest it flows a little, like old glass that never set.
    vec2 q = uv * vec2(5.0, 8.7);
    g += 0.014 * vec2(cos(q.x * 1.1 + q.y * 0.5 + uTime * 0.35) + 0.6 * cos(q.x * 2.3 - q.y * 1.3 - uTime * 0.27), cos(q.y * 0.9 - q.x * 0.7 - uTime * 0.31) + 0.6 * sin(q.y * 1.9 + q.x * 1.7 + uTime * 0.23));
    return g;
  }
  vec3 film(float c) {
    return 0.5 + 0.5 * cos(6.2832 * (c * 1.35 + vec3(0.02, 0.3, 0.62)));
  }
  void main() {
    vec3 nl = normalize(vNormalLocal);
    vec3 v = normalize(cameraPosition - vWorld);
    vec2 p = vLocal.xy;
    float edge = min(uHalf.x - abs(p.x), uHalf.y - abs(p.y));
    float face = smoothstep(0.96, 0.999, nl.z);
    // The light draws the frame: once all the way round.
    float along = around(p, uHalf);
    float drawn = smoothstep(uDraw + 0.001, uDraw - 0.004, along);
    float head = exp(-max(uDraw - along, 0.0) * 34.0) * drawn * smoothstep(1.12, 1.0, uDraw);
    // The liquid spreads from the spot that was touched.
    float r = length(p - uTouch.xy), r0 = length(p - TOUCH);
    float wob = (textureLod(uNoise, p * 0.06 + 0.3, 0.0).y - 0.5) * 2.2;
    float full = smoothstep(uFill, uFill - 0.12, r0 + wob) * step(0.001, uFill);
    float lip = exp(-pow((r0 + wob - uFill + 0.1) * 7.0, 2.0)) * step(uFill, 7.5) * smoothstep(0.0, 0.3, uFill);

    vec2 g = slope(p / uHalf * 0.5 + 0.5) * face;
    g += normalize(p - TOUCH + 0.0001) * lip * 1.6;
    vec3 n = normalize(vTurn * normalize(nl - vec3(g, 0.0) * 0.6));
    float nv = clamp(dot(n, v), 0.0, 1.0);
    float fresnel = 0.035 + 0.965 * pow(1.0 - nv, 5.0);
    vec3 m = reflect(-v, n);

    // What is behind it, bent by the waves. Red bends less than blue.
    vec2 at = gl_FragCoord.xy / uScreen;
    vec2 bend = (uLook * vec4(vTurn * vec3(g, 0.0), 0.0)).xy * vec2(uScreen.y / uScreen.x, 1.0) * -0.042 * uNear;
    // The glass gets thicker towards the frame, like a lens.
    vec2 thick = sign(p) * exp(-(uHalf - abs(p)) * 7.0);
    bend += thick * vec2(uScreen.y / uScreen.x, 1.0) * -0.022 * uNear;
    vec3 world = vec3(texture2D(uView, at + bend * 0.93).r, texture2D(uView, at + bend).g, texture2D(uView, at + bend * 1.08).b);
    float steep = length(g);
    vec3 c = world * (1.0 - fresnel) * (0.92 + 0.35 * clamp(-g.y, -0.6, 1.0));
    c += studio(m) * (fresnel * 0.75 + 0.05 * smoothstep(0.03, 0.8, steep));
    c += film(nv * 1.4 + g.x * 0.5 + g.y * 0.35) * vec3(0.55, 0.6, 1.0) * (fresnel * 0.04 + 0.045 * smoothstep(0.06, 0.9, steep));
    // Crests catch the light of the line.
    vec3 to = vec3(uTouch.xy, uTouch.z + 0.75) - vLocal;
    float shine = pow(max(dot(normalize(vTurn * normalize(to)), m), 0.0), 60.0);
    c += vec3(0.62, 0.84, 1.0) * shine * uPower * 0.3 / (1.0 + dot(to, to) * 0.35);
    c += vec3(0.5, 0.78, 1.0) * uPower * (exp(-r * r * 26.0) * 1.7 + exp(-r * 2.6) * 0.16);
    c = mix(studio(reflect(-v, normalize(vTurn * nl))) * fresnel, c, full);
    c += vec3(0.6, 0.86, 1.0) * lip * 1.7;

    // The frame: thick, clear glass, with light running in it.
    vec3 hard = normalize(vTurn * nl);
    vec3 ms = reflect(-v, hard);
    float fs = 0.06 + 0.94 * pow(1.0 - clamp(dot(hard, v), 0.0, 1.0), 3.0);
    float layers = 0.6 + 0.4 * smoothstep(0.35, 0.65, fract((vLocal.z + 0.17) * 9.0));
    vec3 side = studio(ms) * (0.22 + 0.9 * fs) + uShine * (0.22 + 0.7 * smoothstep(-0.17, 0.17, -vLocal.z)) * layers + vec3(0.02, 0.07, 0.22);
    float border = face * smoothstep(0.1, 0.075, edge);
    vec3 frame = mix(side, c * 0.75 + side * 0.4, face);
    c = mix(mix(side, c, face), frame, border);
    vec3 light = mix(vec3(0.5, 0.78, 1.0), uShine * 2.2 + 0.25, 0.45);
    float bevel = smoothstep(0.0, 0.5, 1.0 - max(abs(nl.x), max(abs(nl.y), abs(nl.z)))) * 2.2;
    float hair = face * smoothstep(0.06, 0.035, edge);
    c += light * (bevel * 1.6 + hair * 0.9) * drawn + vec3(0.7, 0.9, 1.0) * head * (bevel + hair + 0.25 * border + (1.0 - face) * 0.6) * 5.0;
    float there = clamp(max(max(full * face, drawn * (1.0 - face * (1.0 - border))), max(lip, head * 0.7)), 0.0, 1.0);
    gl_FragColor = vec4(max(c, 0.0), there);
  }
`
const water = /* glsl */ `
  ${around}
  uniform sampler2D uView;
  uniform sampler2D uNoise;
  uniform mat4 uCamera;
  uniform mat4 uDoor;
  uniform mat4 uUndoor;
  uniform vec2 uHalf;
  uniform vec3 uLineA;
  uniform vec3 uLineB;
  uniform vec3 uShine;
  uniform float uTime;
  uniform float uDraw;
  uniform float uFill;
  uniform float uPower;
  uniform vec4 uRing;
  varying vec3 vWorld;
  ${studio}
  void main() {
    vec3 v = cameraPosition - vWorld;
    float far = length(v);
    v /= far;
    vec2 p = vWorld.xz;
    // Slow swell, with finer ripples in it. Far away they are too small to be seen one by one.
    float t = uTime;
    float lod = clamp(log2(far * 0.11), 0.0, 5.0);
    vec2 e = vec2(0.004, 0.0);
    vec2 a = p * vec2(0.021, 0.034) + vec2(t * 0.0032, t * 0.0021), b = p * vec2(0.061, 0.1) - vec2(t * 0.006, -t * 0.0043);
    vec2 g = vec2(textureLod(uNoise, a + e.xy, lod + 1.5).y - textureLod(uNoise, a - e.xy, lod + 1.5).y, textureLod(uNoise, a + e.yx, lod + 1.5).y - textureLod(uNoise, a - e.yx, lod + 1.5).y) * 0.5
      + vec2(textureLod(uNoise, b + e.xy, lod + 1.0).y - textureLod(uNoise, b - e.xy, lod + 1.0).y, textureLod(uNoise, b + e.yx, lod + 1.0).y - textureLod(uNoise, b - e.yx, lod + 1.0).y) * 0.32;
    // Rings run out from the door.
    vec3 lw = (uUndoor * vec4(vWorld, 1.0)).xyz;
    float away = length(max(abs(lw.xz) - vec2(uHalf.x, 0.17), 0.0));
    vec2 out2 = normalize(p - uDoor[3].xz);
    float ring = sin(away * 9.0 - t * 2.6) * exp(-away * 0.75) * 0.035 * smoothstep(0.0, 1.0, uDraw);
    float d2 = away - uRing.x;
    ring += sin(d2 * 7.0) * exp(-d2 * d2 * 1.4) * uRing.y;
    g += out2 * ring;
    vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
    float nv = max(dot(n, v), 0.0);
    float fresnel = 0.05 + 0.95 * pow(1.0 - nv, 4.0);
    vec3 c = vec3(0.0);
    // The door in the water. A few looks, further apart up and down, for a mirror that is not quite still.
    vec3 back = vec3(0.0);
    for (int i = 0; i < 4; i++) {
      float k = (float(i) - 1.5) / 1.5;
      vec3 r = reflect(-v, normalize(n + vec3(0.0, 0.0, k * (0.006 + away * 0.004))));
      r.y = abs(r.y) + 0.001;
      vec3 o = (uUndoor * vec4(vWorld, 1.0)).xyz, d = mat3(uUndoor) * r;
      float s = ((d.z < 0.0 ? 0.17 : -0.17) - o.z) / d.z;
      if (s > 0.0) {
        vec3 q = o + d * s;
        vec2 far2 = abs(q.xy) - uHalf;
        float outside = max(far2.x, far2.y);
        float rim = exp(-abs(outside + 0.05) * 22.0) * step(outside, 0.12) * smoothstep(uDraw + 0.01, uDraw - 0.01, around(q.xy, uHalf));
        float shown = smoothstep(uFill, uFill - 0.3, length(q.xy - TOUCH)) * step(0.001, uFill);
        if (outside < 0.0 && d.z < 0.0) {
          vec4 on = uCamera * uDoor * vec4(q, 1.0);
          back += texture2D(uView, clamp(on.xy / on.w * 0.5 + 0.5, 0.0, 1.0)).rgb * shown;
        }
        back += (uShine * 1.5 + vec3(0.2, 0.36, 0.55)) * rim + uShine * exp(-max(outside, 0.0) * 1.7) * 0.05 * shown;
      }
    }
    c += back * 0.25;
    vec3 r = reflect(-v, n);
    c += vec3(1.0, 0.05, 0.03) * pow(max(dot(r, normalize(vec3(0.9, 0.12, -0.3))), 0.0), 5.0) * 0.05;
    // The line of light in the water: how close the mirrored look passes by it.
    vec3 u = uLineB - uLineA, w = vWorld - uLineA;
    float uu = dot(u, u), ur = dot(u, r), uw = dot(u, w), rw = dot(r, w), den = max(uu - ur * ur, 0.0001);
    float su = clamp((uw - ur * rw) / den, 0.0, 1.0);
    vec3 q = uLineA + u * su - vWorld;
    float sr = max(dot(q, r), 0.0);
    float near = length(q - r * sr);
    c += vec3(0.42, 0.72, 1.0) * uPower * (0.006 / (near * near + 0.004) + 0.05 / (1.0 + near * 5.0)) * mix(0.1, 1.0, su * su);
    c *= fresnel * 1.5;
    // Light falls out of the door and lies on the water in front of it.
    float front = smoothstep(-0.2, 0.6, lw.z);
    float beam = exp(-pow(max(abs(lw.x) - uHalf.x * 0.7, 0.0) / (0.5 + max(lw.z, 0.0) * 0.32), 2.0)) * exp(-max(lw.z, 0.0) * 0.27);
    float glitter = 0.35 + 2.2 * pow(clamp(0.5 + (g.y + g.x * 0.5) * 7.0, 0.0, 1.0), 3.0);
    c += uShine * beam * front * glitter * 0.16 + uShine * exp(-away * 0.9) * 0.035 * uDraw;
    float alpha = smoothstep(46.0, 15.0, far) * smoothstep(26.0, 9.0, abs(p.x - 2.0));
    gl_FragColor = vec4(max(c, 0.0), alpha);
  }
`
const inside = /* glsl */ `
  uniform sampler2D uView;
  uniform float uShow;
  varying vec2 vUv;
  void main() {
    gl_FragColor = vec4(texture2D(uView, vUv).rgb, uShow);
  }
`
// Specks of light drift out of the door.
const moteVertex = /* glsl */ `
  attribute vec4 aLuck;
  uniform float uTime;
  uniform float uScale;
  uniform mat4 uDoor;
  uniform vec2 uHalf;
  varying float vGlow;
  void main() {
    float life = fract(uTime * (0.03 + aLuck.w * 0.05) + aLuck.z);
    vec3 p = vec3((aLuck.xy * 2.0 - 1.0) * uHalf * (0.95 + life * 0.7), 0.2 + life * (3.0 + aLuck.w * 6.0));
    p.xy += vec2(sin(uTime * 0.3 + aLuck.z * 40.0), cos(uTime * 0.23 + aLuck.x * 40.0)) * 0.3 * life;
    vec4 view = viewMatrix * uDoor * vec4(p, 1.0);
    vGlow = smoothstep(0.0, 0.12, life) * pow(1.0 - life, 1.5) * (0.35 + aLuck.w);
    gl_PointSize = uScale * (0.012 + 0.03 * aLuck.w * aLuck.w) / -view.z;
    gl_Position = projectionMatrix * view;
  }
`
const mote = /* glsl */ `
  uniform vec3 uShine;
  varying float vGlow;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    gl_FragColor = vec4((uShine + 0.12) * vGlow * pow(max(1.0 - r, 0.0), 1.6) * 2.4, 1.0);
  }
`

export function Hero({ still, light }: { still: boolean; light: boolean }) {
  const [few] = useState(light)
  const root = useRef<Group>(null)
  const gl = useThree((state) => state.gl)
  const things = useMemo(() => {
    const door = new Matrix4().compose(new Vector3(...HERO.at), new Quaternion().setFromEuler(new Euler(0, HERO.turn, 0)), new Vector3(1, 1, 1))
    const undoor = door.clone().invert()
    const valley = new Valley(few, door)
    const liquid = new Liquid()
    const half = new Vector2(WIDE / 2, TALL / 2)
    const shared = {
      uView: { value: valley.view.texture }, uNoise: valley.uniforms.uNoise, uTime: { value: 0 }, uDraw: { value: 0 }, uFill: { value: 0 }, uPower: { value: 0 },
      uShine: { value: new Color() }, uHalf: { value: half }, uDoor: { value: door }, uLook: { value: new Matrix4() },
    }
    const slab = new Mesh(new RoundedBoxGeometry(WIDE, TALL, THICK, 5, 0.07), new ShaderMaterial({
      uniforms: { ...shared, uWaves: { value: liquid.texture }, uScreen: { value: new Vector2() }, uCell: { value: new Vector2(liquid.cell / WIDE, liquid.cell / TALL) }, uTouch: { value: new Vector3(HERO.touch[0], HERO.touch[1], FRONT) }, uNear: { value: 1 } },
      vertexShader: localVertex, fragmentShader: glass, transparent: true,
    }))
    slab.applyMatrix4(door)
    slab.renderOrder = -0.2
    const floor = new Mesh(new PlaneGeometry(64, 60).rotateX(-Math.PI / 2), new ShaderMaterial({
      uniforms: { ...shared, uUndoor: { value: undoor }, uCamera: { value: new Matrix4() }, uLineA: { value: new Vector3() }, uLineB: { value: new Vector3() }, uRing: { value: new Vector4() } },
      vertexShader: 'varying vec3 vWorld; void main() { vec4 world = modelMatrix * vec4(position, 1.0); vWorld = world.xyz; gl_Position = projectionMatrix * viewMatrix * world; }',
      fragmentShader: water, transparent: true, depthWrite: false,
    }))
    floor.position.set(2, HERO.at[1] - TALL / 2 + 0.02, -14)
    floor.renderOrder = -0.3
    let seed = 5
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const beyond = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
      uniforms: { uView: shared.uView, uShow: { value: 1 } }, transparent: true, depthWrite: false, depthTest: false,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.99999, 1.0); }', fragmentShader: inside,
    }))
    beyond.frustumCulled = false
    beyond.renderOrder = -0.9
    // The air behind the door takes on the colour of the world in it.
    const air = new Mesh(new PlaneGeometry(34, 26), new ShaderMaterial({
      uniforms: { ...shared, uShow: { value: 1 } }, transparent: true, depthWrite: false, blending: AdditiveBlending,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 uShine; uniform float uShow; varying vec2 vUv; void main() { float r = length(vUv); gl_FragColor = vec4((uShine * 0.5 + vec3(0.004, 0.012, 0.05)) * uShow * pow(max(1.0 - r, 0.0), 2.4), 1.0); }',
    }))
    air.position.set(HERO.at[0], HERO.at[1] + 0.3, -9)
    air.renderOrder = -0.6
    const luck = Float32Array.from({ length: (few ? 90 : 240) * 4 }, random)
    const motes = new ShaderMaterial({ uniforms: { ...shared, uScale: { value: 1000 } }, vertexShader: moteVertex, fragmentShader: mote, transparent: true, depthWrite: false, blending: AdditiveBlending })
    return { door, undoor, valley, liquid, shared, slab, floor, beyond, air, luck, motes }
  }, [few])
  useEffect(() => () => {
    things.valley.dispose()
    things.liquid.dispose()
  }, [things])
  const state = useRef({ age: 0, again: ride.again, idle: 99, down: false, held: 0, flash: 0, ring: 99, ringPower: 0, beat: 0, here: false, quick: 3, over: false, dot: new Vector3(), start: new Vector2() })
  const tools = useMemo(() => ({ pointer: new Vector2(), hand: new Vector2(), last: new Vector2(), goal: new Vector3(), way: new Vector3(), spot: new Vector3(), eye: new Vector3(), ahead: new Vector3(), base: new Vector3(), rect: [0, 0, 1, 1] }), [])

  useEffect(() => {
    if (still) return
    const s = state.current
    const free = (event: Event) => ride.u < 0.05 && !location.hash.startsWith('#work/') && !(event.target as Element).closest?.('a, button, dialog')
    const move = (event: PointerEvent) => {
      tools.pointer.set((event.clientX / innerWidth) * 2 - 1, 1 - (event.clientY / innerHeight) * 2)
      if (event.pointerType === 'mouse' || touch.held) {
        s.idle = 0
        s.here = true
      }
      if (!touch.undecided) return
      const dx = Math.abs(event.clientX - s.start.x)
      const dy = Math.abs(event.clientY - s.start.y)
      if (Math.max(dx, dy) < 8) return
      // A finger that goes up or down wants to travel on. Sideways, it plays with the glass.
      touch.undecided = false
      touch.held = dx > dy
      if (!touch.held) s.down = false
    }
    const down = (event: PointerEvent) => {
      if (!free(event) || event.button || !event.isPrimary) return
      move(event)
      s.idle = 0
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
      if (!s.down) return
      s.down = false
      s.held = 1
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
  }, [still, tools])

  useFrame(({ camera }, delta) => {
    if (!root.current) return
    const { door, undoor, valley, liquid, shared, slab, floor, beyond, motes } = things
    const s = state.current
    const u = ride.u
    root.current.visible = still ? u < 0.5 : u < 1.75
    if (!root.current.visible) {
      // Everywhere else the line keeps to its own way.
      ride.lead.setScalar(0)
      return
    }
    const dt = Math.min(delta, 0.05)
    if (s.again !== ride.again) {
      s.again = ride.again
      s.age = 0
      valley.reset()
    }
    if (ride.hurry && s.age < TOUCH) s.age = TOUCH
    const before = s.age
    s.age = still ? 30 : s.age + dt
    s.idle += dt
    shared.uTime.value = s.age
    const lens = camera as PerspectiveCamera
    lens.updateMatrixWorld()
    const stay = 1 - ease(u, 0.02, 0.2)

    // Where the mouse is on the glass.
    const awake = !still && s.idle < 6
    tools.eye.copy(camera.position).applyMatrix4(undoor)
    tools.last.copy(tools.hand)
    if (awake || s.here) {
      const tall = Math.tan(MathUtils.degToRad(lens.fov / 2))
      tools.way.set(tools.pointer.x * tall * lens.aspect, tools.pointer.y * tall, -1).transformDirection(camera.matrixWorld).transformDirection(undoor)
      const t = (FRONT - tools.eye.z) / tools.way.z
      tools.spot.copy(tools.eye).addScaledVector(tools.way, t)
      tools.hand.set(tools.spot.x, tools.spot.y)
      // The dot hangs just in front of the glass. Beside the door it stays as far away as the edge of the door,
      // and over the water it comes nearer, so that it never sinks.
      let far = (0.2 - tools.eye.z) / tools.way.z
      const x = tools.eye.x + tools.way.x * far, edge = MathUtils.clamp(x, -WIDE / 2, WIDE / 2 + 0.8)
      if (x !== edge) {
        tools.ahead.set(0, 0, -1).transformDirection(camera.matrixWorld).transformDirection(undoor)
        const deep = (edge - tools.eye.x) * tools.ahead.x + (tools.eye.y + tools.way.y * far - tools.eye.y) * tools.ahead.y + (0.2 - tools.eye.z) * tools.ahead.z
        far = deep / tools.way.dot(tools.ahead)
      }
      if (tools.way.y < 0) far = Math.min(far, (0.22 - TALL / 2 - tools.eye.y) / tools.way.y)
      s.dot.copy(tools.eye).addScaledVector(tools.way, far)
    }
    const over = !still && (awake || s.here) && Math.abs(tools.hand.x) < WIDE / 2 && Math.abs(tools.hand.y) < TALL / 2
    const ready = s.age > FILL + 0.6 && u < 0.4
    if (over && s.over && ready) liquid.hand(tools.last, tools.hand, Math.min(tools.last.distanceTo(tools.hand) * 0.17, 0.026) + (s.down ? 0.012 : 0))
    s.over = over

    // Where the line would end without a lead. It is still on its last bit of way when it arrives.
    tools.base.copy(ride.tip).sub(ride.lead)
    const draw = MathUtils.clamp((s.age - TOUCH) / (BUILT - TOUCH), 0, 1) ** 1.25
    if (still || u >= 0.2) ride.lead.multiplyScalar(still ? 0 : stay)
    else if (s.age < BUILT) {
      // The light comes, and draws the frame: once all the way round.
      onFrame(draw, tools.goal).applyMatrix4(door)
      const late = 1 - ease(s.age, TOUCH - 0.5, TOUCH)
      tools.base.lerp(tools.spot.set(...HERO.core), late)
      ride.lead.copy(tools.goal).sub(tools.base).multiplyScalar(stay)
      s.quick = 9
    } else {
      // Then it follows the mouse, wherever that goes. Without a mouse it waits on the glass.
      const follow = s.here && s.age > FILL + 0.35 && u < 0.05
      if (follow) tools.goal.copy(s.dot)
      else tools.goal.set(HERO.touch[0] + Math.sin(s.age * 0.5) * 0.12, HERO.touch[1] + Math.cos(s.age * 0.37) * 0.16, 0.2)
      tools.goal.applyMatrix4(door).sub(tools.spot.set(...HERO.core)).multiplyScalar(stay)
      s.quick = MathUtils.damp(s.quick, follow ? 14 : s.age < FILL + 0.6 ? 9 : 3, 6, dt)
      ride.lead.lerp(tools.goal, 1 - Math.exp(-s.quick * dt))
    }
    tools.spot.copy(ride.tip).applyMatrix4(undoor)
    const tipX = u < 0.05 && s.age > TOUCH ? tools.spot.x : HERO.touch[0], tipY = u < 0.05 && s.age > TOUCH ? tools.spot.y : HERO.touch[1]
    ;(slab.material as ShaderMaterial).uniforms.uTouch.value.set(tipX, tipY, FRONT)

    if (!still) {
      // The line keeps the glass moving, like a finger on a drum.
      s.beat -= dt
      if (s.beat < 0 && s.age > FILL + 0.2 && u < 0.4) {
        s.beat = 1.1
        if (Math.abs(tipX) < WIDE / 2 && Math.abs(tipY) < TALL / 2) liquid.drop(tipX, tipY, 0.1, -0.07, true)
      }
      if (before < TOUCH && s.age >= TOUCH) s.flash = 0.5
      if (before < FILL && s.age >= FILL) {
        s.flash = 1.6
        s.ring = 0
        s.ringPower = 0.22
        liquid.drop(HERO.touch[0], HERO.touch[1], 0.2, -0.5)
      }
      // A touch: a wave runs out from it, drops fly off, and another hour of the day washes in.
      if (s.held && ready) {
        const x = MathUtils.clamp(tipX, -WIDE / 2, WIDE / 2), y = MathUtils.clamp(tipY, -TALL / 2, TALL / 2)
        liquid.drop(x, y, 0.2, -0.75)
        valley.turn(x, y)
        s.flash = 1
        s.ring = 0
        s.ringPower = 0.3
        play('open')
      }
      s.held = 0
      liquid.run(gl, dt)
    }
    ;(slab.material as ShaderMaterial).uniforms.uWaves.value = liquid.texture
    s.flash = MathUtils.damp(s.flash, 0, 2.2, dt)
    s.ring += dt
    shared.uPower.value = still ? 1 : ease(s.age, 0.5, TOUCH) * (0.85 + 0.08 * Math.sin(s.age * 2.1)) + s.flash
    shared.uDraw.value = still ? 1.2 : Math.min(draw, 1) + ease(s.age, BUILT, BUILT + 0.5) * 0.2
    shared.uFill.value = still ? 20 : Math.max(s.age - FILL, 0) ** 1.5 * 3.6
    valley.rise = still ? 1 : 1 - (1 - MathUtils.clamp((s.age - FILL - 0.1) / 4.6, 0, 1)) ** 2.6
    valley.shine(shared.uShine.value).multiplyScalar(Math.min(shared.uFill.value / 5, 1))

    // Through the glass: on the other side the world is all around.
    const through = !still && tools.eye.z < FRONT + 0.12 && u > 0.2
    slab.visible = floor.visible = things.air.visible = !through
    beyond.visible = through
    ;(beyond.material as ShaderMaterial).uniforms.uShow.value = 1 - ease(u, 1.02, 1.62)
    // Only the part of the screen with the door in it has to be drawn.
    const rect = tools.rect
    if (through) rect.splice(0, 4, 0, 0, 1, 1)
    else {
      rect.splice(0, 4, 1, 1, 0, 0)
      for (let i = 0; i < 8; i++) {
        tools.way.set(i & 1 ? WIDE / 2 : -WIDE / 2, i & 2 ? TALL / 2 : -TALL / 2, i & 4 ? FRONT : -FRONT).applyMatrix4(door).applyMatrix4(camera.matrixWorldInverse)
        if (tools.way.z > -0.3) {
          rect.splice(0, 4, 0, 0, 1, 1)
          break
        }
        tools.way.applyMatrix4(camera.projectionMatrix)
        const x = tools.way.x * 0.5 + 0.5, y = tools.way.y * 0.5 + 0.5
        rect[0] = Math.min(rect[0], x)
        rect[1] = Math.min(rect[1], y)
        rect[2] = Math.max(rect[2], x)
        rect[3] = Math.max(rect[3], y)
      }
    }
    if (shared.uFill.value > 0 || through) {
      const room = through ? 0 : 0.04
      valley.draw(gl, lens, still ? 0 : dt, few || light ? 0.5 : through ? 0.55 : 0.62, [rect[0] - room, rect[1] - room, rect[2] + room, rect[3] + room])
    }

    const own = (slab.material as ShaderMaterial).uniforms
    gl.getDrawingBufferSize(own.uScreen.value)
    motes.uniforms.uScale.value = own.uScreen.value.y * 1.2
    // Close to the glass the waves would tear the picture apart.
    own.uNear.value = ease(tools.eye.z, 0.2, 4)
    shared.uLook.value.copy(camera.matrixWorldInverse)
    const wet = (floor.material as ShaderMaterial).uniforms
    wet.uCamera.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    wet.uLineB.value.copy(ride.tip)
    wet.uLineA.value.set(...HERO.from)
    wet.uRing.value.set(s.ring * 3.4, s.ringPower * Math.exp(-s.ring * 0.9), 0, 0)
  })

  return (
    <group ref={root} userData={{ warmUp: true }}>
      <primitive object={things.air} />
      <primitive object={things.beyond} />
      <primitive object={things.floor} />
      <primitive object={things.slab} />
      <points frustumCulled={false} material={things.motes}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[new Float32Array((things.luck.length / 4) * 3), 3]} />
          <bufferAttribute attach="attributes-aLuck" args={[things.luck, 4]} />
        </bufferGeometry>
      </points>
    </group>
  )
}
