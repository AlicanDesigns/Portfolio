import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { BufferAttribute, BufferGeometry, DataTexture, FloatType, MathUtils, NearestFilter, PerspectiveCamera, Plane, Points, RGBAFormat, ShaderMaterial, Vector3 } from 'three'
import { QUOTES } from '../content'
import { QUOTE_GAP, QUOTE_LINE, scroll, VOICES } from '../journey'
import { ride } from './ride'

// The strongest words of each quote, written in the air with specks of light.
// Choosing another quote blows the letters apart and gathers them into the next.

const FONT = '"Hanken Grotesk Variable", system-ui, sans-serif'
const COLUMNS = 256
/** Distance from the camera to the words. */
const DISTANCE = 18.8
const SECONDS = 1.5

/** Breaks a phrase into one to three lines, whichever makes the letters largest. */
function layOut(g: CanvasRenderingContext2D, phrase: string, width: number, height: number) {
  const words = phrase.split(' ')
  let best = { lines: [phrase], size: 0 }
  const attempt = (lines: string[]) => {
    const widest = Math.max(...lines.map((line) => g.measureText(line).width)) / 100
    const size = Math.min(width / widest, height / (lines.length * 0.95))
    if (size > best.size) best = { lines, size }
  }
  attempt([phrase])
  for (let a = 1; a < words.length; a++) {
    attempt([words.slice(0, a).join(' '), words.slice(a).join(' ')])
    for (let b = a + 1; b < words.length; b++) attempt([words.slice(0, a).join(' '), words.slice(a, b).join(' '), words.slice(b).join(' ')])
  }
  return best
}

/** Random places inside the letters of every phrase, packed into one texture. */
function lettersTexture(count: number, width: number, height: number) {
  const rows = Math.ceil(count / COLUMNS)
  const data = new Float32Array(COLUMNS * rows * QUOTES.length * 4)
  const canvas = document.createElement('canvas')
  const g = canvas.getContext('2d', { willReadFrequently: true })!
  QUOTES.forEach(({ key }, q) => {
    g.font = `600 100px ${FONT}`
    const { lines, size } = layOut(g, key, width, height)
    const pixels = 110
    canvas.width = Math.ceil((width + 1) * pixels)
    canvas.height = Math.ceil((lines.length * 0.95 + 0.4) * size * pixels)
    g.font = `600 ${size * pixels}px ${FONT}`
    g.textAlign = 'center'
    lines.forEach((line, i) => g.fillText(line, (width / 2) * pixels, (i + 0.86) * size * 0.95 * pixels))
    const image = g.getImageData(0, 0, canvas.width, canvas.height).data
    const inside: number[] = []
    for (let i = 0; i < canvas.width * canvas.height; i++) if (image[i * 4 + 3] > 140) inside.push(i)
    // The last line stands just above the glowing line.
    const base = (lines.length - 1 + 0.86) * size * 0.95
    for (let i = 0; i < COLUMNS * rows; i++) {
      const at = inside[Math.floor(Math.random() * inside.length)] ?? 0
      const x = ((at % canvas.width) + Math.random()) / pixels - width / 2
      const y = base - (Math.floor(at / canvas.width) + Math.random()) / pixels
      data.set([x, y, (Math.random() - 0.5) * 0.35, 1], (q * COLUMNS * rows + i) * 4)
    }
  })
  const texture = new DataTexture(data, COLUMNS, rows * QUOTES.length, RGBAFormat, FloatType)
  texture.minFilter = texture.magFilter = NearestFilter
  texture.needsUpdate = true
  return { texture, rows }
}

const vertexShader = /* glsl */ `
  uniform sampler2D uLetters;
  uniform int uRows;
  uniform int uFrom;
  uniform int uTo;
  uniform float uMix;
  uniform float uHere;
  uniform float uTime;
  uniform float uWidth;
  uniform float uPixels;
  uniform vec3 uMouse;
  attribute vec4 aSeed;
  varying vec3 vColor;

  vec3 letter(int quote) {
    return texelFetch(uLetters, ivec2(gl_VertexID % ${COLUMNS}, gl_VertexID / ${COLUMNS} + quote * uRows), 0).xyz;
  }

  void main() {
    vec3 a = letter(uFrom);
    vec3 b = letter(uTo);
    // From left to right, each speck leaves a little later than the one before.
    float order = clamp(a.x / uWidth + 0.5, 0.0, 1.0) * 0.75 + aSeed.w * 0.25;
    float t = smoothstep(0.0, 1.0, clamp(uMix * 1.7 - order * 0.7, 0.0, 1.0));
    float air = sin(t * 3.14159);
    vec3 p = mix(a, b, t);
    // In between they swirl through the air, some close past the camera.
    float turn = aSeed.x * 6.283 + t * 4.0;
    vec3 fly = vec3(cos(turn) * (1.0 + aSeed.y * 3.5), sin(turn) * (0.6 + aSeed.z * 2.6), (aSeed.y - 0.25) * 9.0);
    p += fly * air * (0.35 + aSeed.w * 0.65);

    // On arrival they gather out of the dust, and at the end they drift off again.
    float here = smoothstep(0.0, 1.0, clamp(uHere * 1.6 - order * 0.6, 0.0, 1.0));
    vec3 cloud = (aSeed.xyz - 0.5) * vec3(uWidth * 2.2, 17.0, 22.0);
    cloud.xy += vec2(sin(uTime * 0.3 + aSeed.w * 30.0), cos(uTime * 0.24 + aSeed.x * 30.0));
    p = mix(cloud, p, here);

    // Letters breathe a little, and the mouse brushes them aside.
    p += 0.018 * vec3(sin(uTime * 1.3 + aSeed.x * 50.0), cos(uTime * 1.1 + aSeed.y * 50.0), 0.0);
    vec4 world = modelMatrix * vec4(p, 1.0);
    vec2 away = world.xy - uMouse.xy;
    float push = uMouse.z * exp(-dot(away, away) * 0.75);
    world.xy += normalize(away + 0.0001) * push * (0.35 + aSeed.w * 1.1);
    world.z += push * aSeed.y * 2.6;

    vec4 view = viewMatrix * world;
    gl_Position = projectionMatrix * view;
    float loose = max(1.0 - here, max(air, push));
    float glint = pow(0.5 + 0.5 * sin(uTime * (0.8 + aSeed.x) + aSeed.y * 60.0), 24.0);
    gl_PointSize = max((0.05 + aSeed.w * 0.025 + glint * 0.03) * (1.0 - air * 0.45) * uPixels / -view.z, 1.2);
    vColor = mix(vec3(0.82, 0.93, 1.0), vec3(0.22, 0.62, 1.5), clamp(loose * 0.8 + aSeed.z * 0.22, 0.0, 1.0));
    // Dimmer and smaller in the air, so a change never flashes.
    vColor *= (0.95 + glint * 2.4) * (1.0 - air * 0.6);
    vColor *= mix(0.55, 1.0, here) * step(0.02, uHere + aSeed.w * 0.02);
    if (-view.z < 1.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }
`

const fragmentShader = /* glsl */ `
  varying vec3 vColor;
  void main() {
    if (length(gl_PointCoord - 0.5) > 0.5) discard;
    gl_FragColor = vec4(vColor, 1.0);
  }
`

export function Words({ count, still }: { count: number; still: boolean }) {
  const { gl, size, camera } = useThree()
  const fov = size.width < size.height ? 68 : 45
  const seen = 2 * Math.tan(MathUtils.degToRad(fov / 2)) * DISTANCE * (size.width / size.height)
  // Rounded, so the letters are not rebuilt for every pixel while the window is resized.
  const width = Math.round(Math.min(seen * (size.width < size.height ? 0.82 : 0.9), 25) * 2) / 2
  const [ready, setReady] = useState(false)
  useEffect(() => {
    document.fonts.load(`600 100px ${FONT}`).finally(() => setReady(true))
  }, [])

  const letters = useMemo(() => (ready ? lettersTexture(count, width, width < 14 ? 5.6 : 4.7) : null), [ready, count, width])
  useEffect(() => () => letters?.texture.dispose(), [letters])

  const points = useMemo(() => {
    const geometry = new BufferGeometry()
    const total = Math.ceil(count / COLUMNS) * COLUMNS
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(total * 3), 3))
    geometry.setAttribute('aSeed', new BufferAttribute(Float32Array.from({ length: total * 4 }, Math.random), 4))
    const material = new ShaderMaterial({
      uniforms: {
        uLetters: { value: null },
        uRows: { value: 1 },
        uFrom: { value: 0 },
        uTo: { value: 0 },
        uMix: { value: 1 },
        uHere: { value: 0 },
        uTime: { value: 0 },
        uWidth: { value: 20 },
        uPixels: { value: 1000 },
        uMouse: { value: new Vector3() },
      },
      vertexShader,
      fragmentShader,
    })
    const points = new Points(geometry, material)
    points.frustumCulled = false
    return points
  }, [count])

  const plane = useMemo(() => new Plane(new Vector3(0, 0, 1), -QUOTE_LINE[2]), [])
  const hit = useMemo(() => new Vector3(), [])
  const mouse = useRef(false)
  useEffect(() => {
    const seen = (event: PointerEvent) => (mouse.current = event.pointerType === 'mouse')
    window.addEventListener('pointermove', seen)
    return () => window.removeEventListener('pointermove', seen)
  }, [])

  useFrame(({ raycaster, pointer }, delta) => {
    const u = (points.material as ShaderMaterial).uniforms
    if (!letters) return
    u.uLetters.value = letters.texture
    u.uRows.value = letters.rows
    u.uWidth.value = width
    u.uPixels.value = ((camera as PerspectiveCamera).projectionMatrix.elements[5] * size.height * gl.getPixelRatio()) / 2
    const dt = Math.min(delta, 0.05)
    if (still) {
      u.uFrom.value = u.uTo.value = scroll.quote
      u.uMix.value = u.uHere.value = 1
    } else {
      u.uTime.value += dt
      // A new choice waits until the letters are nearly there, then they leave at once.
      if (u.uTo.value !== scroll.quote && u.uMix.value > 0.85) {
        u.uFrom.value = u.uTo.value
        u.uTo.value = scroll.quote
        u.uMix.value = 0
      }
      const hurry = u.uTo.value !== scroll.quote ? 2.5 : 1
      u.uMix.value = Math.min(1, u.uMix.value + (dt / SECONDS) * hurry)
      u.uHere.value = MathUtils.smoothstep(ride.u, VOICES + 0.02, VOICES + 0.17) * (1 - MathUtils.smoothstep(ride.u, VOICES + 0.78, VOICES + 0.95))
      raycaster.setFromCamera(pointer, camera)
      const over = mouse.current && raycaster.ray.intersectPlane(plane, hit)
      if (over) {
        u.uMouse.value.x = hit.x
        u.uMouse.value.y = hit.y
      }
      u.uMouse.value.z = MathUtils.damp(u.uMouse.value.z, over ? 1 : 0, 4, dt)
    }
    points.position.set(QUOTE_LINE[0] + ride.quote * QUOTE_GAP, QUOTE_LINE[1] + 0.75, QUOTE_LINE[2])
  })

  return <primitive object={points} />
}
