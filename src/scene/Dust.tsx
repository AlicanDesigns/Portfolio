import { useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { AdditiveBlending, Color, InstancedBufferAttribute, InstancedBufferGeometry, MathUtils, Matrix4, Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector3 } from 'three'
import { CLIENTS, darkAt, pointAlong } from '../journey'
import { ride } from './ride'

// The specks in the air. Each one:
// - catches the light of the line when it is near it
// - is sharp at the focus distance, and a soft flat disc nearer or further away
// - stretches along its own path when the camera moves
// - tumbles, so it glints now and then

/** Pieces of the line behind its tip that light the dust, and the gap between them. */
const LIT = 12
const GAP = 4

const vertexShader = /* glsl */ `
  attribute vec4 aSeed;
  attribute vec3 aLook;
  uniform float uTime;
  uniform float uSharp;
  uniform float uFocus;
  uniform float uCalm;
  uniform float uShow;
  uniform float uDark;
  uniform float uShutter;
  uniform float uHero;
  uniform float uStill;
  uniform vec2 uScreen;
  uniform vec3 uEye;
  uniform mat4 uBefore;
  uniform vec3 uLine[${LIT}];
  uniform vec3 uKey;
  uniform vec3 uGlow;
  varying vec2 vAt;
  varying float vLong;
  varying float vSoft;
  varying vec4 vColor;
  const vec3 BOX = vec3(64.0, 44.0, 64.0);

  float toLine(vec3 p) {
    float best = 1e4;
    for (int i = 0; i < ${LIT - 1}; i++) {
      vec3 a = uLine[i];
      vec3 ab = uLine[i + 1] - a;
      vec3 d = p - a - ab * clamp(dot(p - a, ab) / max(dot(ab, ab), 0.0001), 0.0, 1.0);
      best = min(best, dot(d, d));
    }
    return sqrt(best);
  }

  void main() {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    if (uShow * (1.0 - uHero) < 0.01) return;
    vec3 p = aSeed.xyz * BOX;
    float t = uTime * (0.5 + aLook.x);
    p += vec3(sin(t * 0.31 + aSeed.y * 40.0), cos(t * 0.27 + aSeed.x * 40.0) + sin(t * 0.13 + aSeed.z * 30.0), cos(t * 0.23 + aSeed.x * 30.0)) * 0.7;
    // The cloud repeats, so there is always dust around the camera.
    p = mod(p - uEye + BOX * 0.5, BOX) - BOX * 0.5 + uEye;
    vec4 view = viewMatrix * vec4(p, 1.0);
    float dist = -view.z;
    if (dist < 0.7 || dist > 31.0) return;

    // Sizes in pixels: the speck itself, plus the blur of the lens.
    float pixels = projectionMatrix[1][1] * uScreen.y * 0.5 / dist;
    float speck = max(aSeed.w * pixels, 0.75 + uStill * 0.65);
    float blur = min(abs(dist - uFocus) / uFocus * 0.034 * pixels * 2.2, uScreen.y * mix(0.02, 0.011, uHero));
    bool sharp = blur < 1.6;
    if (sharp != (uSharp > 0.5)) return;
    float radius = speck + blur;

    // How far it moved while the shutter was open.
    vec4 now = projectionMatrix * view;
    vec4 old = uBefore * vec4(p, 1.0);
    vec2 move = old.w > 0.3 ? (now.xy / now.w - old.xy / old.w) * uScreen * 0.5 * uShutter : vec2(0.0);
    float far = length(move);
    vec2 along = far > 0.01 ? move / far : vec2(cos(aLook.y * 6.28), sin(aLook.y * 6.28));
    float trail = min(far, uScreen.y * 0.11) * 0.5;
    vLong = trail / radius;
    vSoft = clamp(1.6 / radius, 0.06, 0.8);
    vAt = position.xy * vec2(vLong + 1.0, 1.0);
    vec2 offset = along * position.x * (trail + radius) + vec2(-along.y, along.x) * position.y * radius;
    gl_Position = vec4(now.xy + offset / (uScreen * 0.5) * now.w, now.zw);

    float near = toLine(p);
    float lit = exp(-near * 0.26) * 3.2 + exp(-near * 1.2) * 7.0;
    // Between chapters the line is the only light, and the dust around it shows the way.
    lit *= 1.0 + uDark * 2.5;
    float glint = pow(0.5 + 0.5 * sin(t * 1.9 + aLook.y * 60.0), 14.0);
    // Around the sculpture of the clients nothing sparkles: specks thinner than a pixel would flicker there.
    glint *= 1.0 - uStill * 0.9;
    lit *= 1.0 - uStill * 0.6;
    vec3 line = mix(vec3(0.16, 0.5, 1.0), vec3(0.75, 0.9, 1.0), aLook.z);
    vec3 own = mix(uKey, uGlow * 3.0 + uKey * 0.25, step(0.6, aLook.z));
    vec3 color = own * (0.5 + glint * 1.6) + line * lit * (0.55 + glint);
    // The same light, spread over a larger disc or a longer trail.
    float spread = speck / radius;
    float alpha = max(spread * spread, 0.026) / (1.0 + vLong * 0.35);
    alpha *= smoothstep(0.7, 2.6, dist) * (1.0 - smoothstep(20.0, 31.0, dist));
    // Keeps the view clear between the camera and the screens.
    alpha *= 1.0 - uCalm * 0.85 * (1.0 - smoothstep(uFocus * 0.8, uFocus * 1.05, dist));
    // In the hero small rocks fly out of the moon instead, see Hero.tsx.
    vColor = vec4(color, alpha * uShow * (1.0 - uHero));
  }
`

const fragmentShader = /* glsl */ `
  uniform float uSharp;
  varying vec2 vAt;
  varying float vLong;
  varying float vSoft;
  varying vec4 vColor;
  void main() {
    float r = length(vec2(max(abs(vAt.x) - vLong, 0.0), vAt.y));
    float disc = 1.0 - smoothstep(1.0 - vSoft, 1.0, r);
    // Out-of-focus light is a flat disc with a slightly brighter rim.
    disc *= mix(0.8 + 0.4 * smoothstep(0.55, 0.95, r), 1.0, uSharp);
    if (disc * vColor.a < 0.004) discard;
    gl_FragColor = vec4(vColor.rgb, disc * vColor.a);
  }
`

export function Dust({ count, still, keyColor, glowColor }: { count: number; still: boolean; keyColor: Color; glowColor: Color }) {
  const gl = useThree((state) => state.gl)
  const { sharp, soft, shared } = useMemo(() => {
    const plane = new PlaneGeometry(2, 2)
    const geometry = new InstancedBufferGeometry()
    geometry.index = plane.index
    geometry.setAttribute('position', plane.getAttribute('position'))
    geometry.instanceCount = count
    const seed = new Float32Array(count * 4)
    const look = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      // Mostly fine dust, with a few larger flakes.
      seed.set([Math.random(), Math.random(), Math.random(), 0.007 + Math.random() ** 5 * 0.042], i * 4)
      look.set([Math.random(), Math.random(), Math.random()], i * 3)
    }
    geometry.setAttribute('aSeed', new InstancedBufferAttribute(seed, 4))
    geometry.setAttribute('aLook', new InstancedBufferAttribute(look, 3))
    const shared = {
      uTime: { value: 0 },
      uFocus: { value: 11 },
      uCalm: { value: 0 },
      uShow: { value: 0 },
      uDark: { value: 0 },
      uShutter: { value: 0 },
      uHero: { value: 0 },
      uStill: { value: 0 },
      uScreen: { value: new Vector2(1, 1) },
      uEye: { value: new Vector3() },
      uBefore: { value: new Matrix4() },
      uLine: { value: Array.from({ length: LIT }, () => new Vector3()) },
      uKey: { value: keyColor },
      uGlow: { value: glowColor },
    }
    const layer = (isSharp: boolean) => {
      const mesh = new Mesh(
        geometry,
        new ShaderMaterial({
          uniforms: { ...shared, uSharp: { value: isSharp ? 1 : 0 } },
          vertexShader,
          fragmentShader,
          transparent: true,
          // Sharp specks tell the depth blur where they are. Otherwise it would blur them with the sky.
          depthWrite: isSharp,
          blending: AdditiveBlending,
        }),
      )
      mesh.frustumCulled = false
      mesh.renderOrder = isSharp ? 11 : 10
      return mesh
    }
    return { sharp: layer(true), soft: layer(false), shared }
  }, [count, keyColor, glowColor])
  const before = useRef<Matrix4 | null>(null)

  useFrame(({ camera, size }, delta) => {
    const ratio = gl.getPixelRatio()
    camera.updateMatrixWorld()
    const now = shared.uBefore.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).clone()
    if (before.current) shared.uBefore.value.copy(before.current)
    before.current = now
    // The same trail at any frame rate: the shutter stays open for 1/38 second.
    shared.uShutter.value = still ? 0 : Math.min(1 / 38 / Math.max(delta, 0.001), 4)
    shared.uScreen.value.set(size.width * ratio, size.height * ratio)
    shared.uEye.value.copy(camera.position)
    shared.uFocus.value = Math.min(Math.max(camera.position.distanceTo(ride.focus), 7), 20)
    shared.uDark.value = still ? 0 : darkAt(ride.u)
    shared.uCalm.value = ride.calm
    shared.uHero.value = 1 - MathUtils.smoothstep(ride.u, 0.4, 1.4)
    shared.uStill.value = MathUtils.smoothstep(ride.u, CLIENTS + 0.1, CLIENTS + 0.4) * (1 - MathUtils.smoothstep(ride.u, CLIENTS + 0.7, CLIENTS + 0.9))
    shared.uShow.value = 1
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
