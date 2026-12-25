import { useMemo } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { InstancedBufferAttribute, InstancedBufferGeometry, MathUtils, Mesh, PlaneGeometry, ShaderMaterial, DoubleSide, Vector2, Vector3 } from 'three'
import { HERO, pointAlong } from '../journey'
import { ride } from './ride'

// The ash around the stone moon. Thin, torn, slightly curled flakes that sink and tumble.
// They are grey and give no light of their own: the line and the lava light them.
// A few still have a smouldering edge.

const LIT = 8
const GAP = 6

const vertexShader = /* glsl */ `
  attribute vec4 aSeed;
  attribute vec4 aLook;
  uniform float uTime;
  uniform float uSharp;
  uniform float uFocus;
  uniform float uHero;
  uniform float uHeight;
  uniform vec3 uMoon;
  uniform vec3 uEye;
  uniform vec3 uLine[${LIT}];
  varying vec2 vAt;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSoft;
  varying float vSeed;
  varying float vEmber;
  const vec3 BOX = vec3(34.0, 24.0, 34.0);

  vec3 turn(vec3 v, vec3 axis, float a) {
    return v * cos(a) + cross(axis, v) * sin(a) + axis * dot(axis, v) * (1.0 - cos(a));
  }

  void main() {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    if (uHero < 0.01) return;
    float t = uTime;
    vec3 p = aSeed.xyz * BOX;
    // Sinks slowly and swings from side to side, like a leaf without weight.
    float swing = t * (0.35 + aLook.x * 0.4) + aLook.y * 40.0;
    p.y -= t * (0.16 + aLook.x * 0.3) + sin(swing * 2.0) * 0.12;
    p.x += t * 0.12 + sin(swing) * 0.55;
    p.z += cos(swing * 0.8) * 0.45;
    p = mod(p - uEye + BOX * 0.5, BOX) - BOX * 0.5 + uEye;
    // The heat of the moon carries the nearest flakes around it.
    vec3 out3 = p - uMoon;
    float heat = exp(-dot(out3, out3) * 0.03);
    p.y += heat * sin(t * 0.4 + aLook.z * 20.0) * 0.9;

    float dist = -(viewMatrix * vec4(p, 1.0)).z;
    if (dist < 1.6 || dist > 17.0) return;
    float pixels = projectionMatrix[1][1] * uHeight * 0.5 / dist;
    float size = max(aSeed.w, 0.9 / pixels);
    float blur = min(abs(dist - uFocus) / uFocus * 0.05, 0.012 * uHeight / pixels);
    bool sharp = blur * pixels < 1.8;
    if (sharp != (uSharp > 0.5)) return;

    vec3 axis = normalize(aLook.xyz - 0.5 + vec3(0.001));
    float a = swing * 1.3 + aLook.w * 6.28;
    vec3 flat3 = vec3(position.x, position.y * (0.28 + aLook.z * 0.45), 0.0);
    flat3.z = (position.x * position.x - 0.4) * (aLook.y - 0.3) * 1.3;
    float grow = size + blur;
    vec3 world = p + turn(flat3, axis, a) * grow;
    vec3 normal = turn(normalize(vec3(-position.x * (aLook.y - 0.3) * 1.6, 0.0, 1.0)), axis, a);

    vec3 to = vec3(0.0);
    float near = 1e4;
    for (int i = 0; i < ${LIT}; i++) {
      vec3 d = uLine[i] - p;
      float l = length(d);
      if (l < near) { near = l; to = d / max(l, 0.001); }
    }
    // Thin enough for light to come through from behind.
    float face = 0.3 + 0.7 * abs(dot(normal, to));
    float grey = 0.55 + aLook.w * 0.45;
    vec3 lit = vec3(0.085, 0.09, 0.1);
    lit += vec3(0.62, 0.76, 1.0) * face * (exp(-near * 0.3) * 0.75 + exp(-near * 1.1) * 1.3);
    lit += vec3(0.8, 0.16, 0.08) * heat * 0.22 * (0.3 + 0.7 * abs(dot(normal, normalize(out3 + 0.001))));
    vColor = lit * grey;

    vEmber = step(0.93, aLook.x) * smoothstep(0.1, 0.55, heat) * (0.6 + 0.4 * sin(t * 2.3 + aLook.y * 50.0));
    vAt = position.xy;
    vSeed = aLook.y * 80.0 + aLook.w * 13.0;
    vSoft = clamp(blur / grow, 0.0, 1.0);
    float spread = size / grow;
    vAlpha = uHero * mix(1.0, max(spread * spread, 0.12), 1.0 - uSharp);
    vAlpha *= smoothstep(1.6, 3.5, dist) * (1.0 - smoothstep(12.0, 17.0, dist));
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`

const fragmentShader = /* glsl */ `
  uniform float uSharp;
  varying vec2 vAt;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSoft;
  varying float vSeed;
  varying float vEmber;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
  }

  void main() {
    // A torn outline, different for every flake.
    float torn = noise(vAt * 1.9 + vSeed) * 0.75 + noise(vAt * 5.0 + vSeed) * 0.45;
    float inside = 1.0 - length(vAt) - torn * mix(0.85, 0.5, vSoft);
    float edge = max(fwidth(inside), 0.02 + vSoft * 0.5);
    float shape = smoothstep(0.0, edge, inside);
    float alpha = shape * vAlpha;
    if (alpha < mix(0.006, 0.3, uSharp)) discard;
    vec3 color = vColor * (0.65 + 0.6 * noise(vAt * 6.0 + vSeed * 2.0));
    color += vec3(1.0, 0.09, 0.03) * vEmber * (1.0 - smoothstep(0.0, 0.22, inside)) * 1.5;
    gl_FragColor = vec4(color, alpha);
  }
`

export function Ash({ count, still }: { count: number; still: boolean }) {
  const gl = useThree((state) => state.gl)
  const { sharp, soft, shared } = useMemo(() => {
    const plane = new PlaneGeometry(2, 2, 3, 1)
    const geometry = new InstancedBufferGeometry()
    geometry.index = plane.index
    geometry.setAttribute('position', plane.getAttribute('position'))
    geometry.instanceCount = count
    const seed = new Float32Array(count * 4)
    const look = new Float32Array(count * 4)
    for (let i = 0; i < count; i++) {
      // Mostly crumbs, with a few larger flakes.
      seed.set([Math.random(), Math.random(), Math.random(), 0.016 + Math.random() ** 4 * 0.12], i * 4)
      look.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4)
    }
    geometry.setAttribute('aSeed', new InstancedBufferAttribute(seed, 4))
    geometry.setAttribute('aLook', new InstancedBufferAttribute(look, 4))
    const shared = {
      uTime: { value: 0 },
      uFocus: { value: 11 },
      uHero: { value: 0 },
      uHeight: { value: 1 },
      uMoon: { value: new Vector3(...HERO.at) },
      uEye: { value: new Vector3() },
      uLine: { value: Array.from({ length: LIT }, () => new Vector3()) },
    }
    const layer = (isSharp: boolean) => {
      const mesh = new Mesh(
        geometry,
        new ShaderMaterial({
          uniforms: { ...shared, uSharp: { value: isSharp ? 1 : 0 } },
          vertexShader,
          fragmentShader,
          transparent: true,
          side: DoubleSide,
          // Sharp flakes tell the depth blur where they are.
          depthWrite: isSharp,
        }),
      )
      mesh.frustumCulled = false
      mesh.renderOrder = isSharp ? 11 : 10
      return mesh
    }
    return { sharp: layer(true), soft: layer(false), shared }
  }, [count])
  const size = useMemo(() => new Vector2(), [])

  useFrame(({ camera }, delta) => {
    const hero = 1 - MathUtils.smoothstep(ride.u, 0.4, 1.4)
    shared.uHero.value = hero
    sharp.visible = soft.visible = hero > 0.01
    if (hero <= 0.01) return
    shared.uHeight.value = gl.getDrawingBufferSize(size).y
    shared.uEye.value.copy(camera.position)
    shared.uFocus.value = Math.min(Math.max(camera.position.distanceTo(ride.focus), 7), 20)
    shared.uLine.value.forEach((point, i) => pointAlong(ride.drawn - i * GAP, point))
    if (!still) shared.uTime.value += Math.min(delta, 0.1)
  })

  return (
    <>
      <primitive object={soft} />
      <primitive object={sharp} />
    </>
  )
}
