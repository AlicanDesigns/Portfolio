import { useEffect, useRef, useState, useSyncExternalStore, type MouseEvent } from 'react'
import { isMuted, loudness, onMuted, play, setMuted, wakeSound } from './sound'

// The two controls at the top hold real 3D objects, each drawn by a small shader.
// - The version toggle: for Magic a glass sphere with light flowing inside and a skin of
//   points; for Classic a flat white tile with the same points in a grid. In between it
//   is a liquid that pours itself from one side to the other.
// - The sound switch: a drop of magnetic liquid metal. It grows spikes with every sound
//   the site really makes. Muted, it melts into a still puddle.

const VERSIONS = [
  { name: 'Magic', tip: 'The full 3D experience.' },
  { name: 'Classic', tip: 'The same work, lighter on your device.' },
]

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const ease = (t: number) => t * t * (3 - 2 * t)
const clamp = (n: number) => Math.min(Math.max(n, 0), 1)
const mix = (a: number, b: number, t: number) => a + (b - a) * t

/** From the hot light of the hero to its blue. */
const HUES = [[255, 146, 84], [255, 84, 128], [168, 104, 255], [96, 160, 255]]
function hue(t: number, pale = 0) {
  const k = clamp(t) * 2.999
  const i = Math.floor(k)
  return HUES[i].map((c, j) => Math.round(mix(mix(c, HUES[i + 1][j], k - i), [243, 240, 233][j], pale))).join(' ')
}

/** What both objects share: noise-free flowing colours, a studio to reflect, and the march. */
const head = /* glsl */ `
precision highp float;
uniform vec2 uSize;
uniform float uUnit;
uniform float uTime;
uniform vec2 uMouse;
const vec3 HOT = vec3(1.0, 0.42, 0.16);
const vec3 ROSE = vec3(1.0, 0.16, 0.45);
const vec3 VIOLET = vec3(0.48, 0.2, 1.0);
const vec3 BLUE = vec3(0.12, 0.5, 1.0);

vec3 flow(float k) {
  k = fract(k) * 4.0;
  if (k < 1.0) return mix(HOT, ROSE, k);
  if (k < 2.0) return mix(ROSE, VIOLET, k - 1.0);
  if (k < 3.0) return mix(VIOLET, BLUE, k - 2.0);
  return mix(BLUE, HOT, k - 3.0);
}
mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
/** Fades the glow out before the canvas ends. */
float frame() { vec2 b = abs(gl_FragCoord.xy / uSize - 0.5) * 2.0; return (1.0 - smoothstep(0.72, 1.0, b.x)) * (1.0 - smoothstep(0.72, 1.0, b.y)); }
float melt(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
/** A dark studio with a long lamp above, a warm one on the left and a blue one on the right. */
vec3 studio(vec3 d) {
  vec3 c = vec3(0.02, 0.025, 0.06);
  c += vec3(1.0, 0.98, 0.95) * 2.2 * smoothstep(0.1, 0.0, abs(d.y - 0.72 - uMouse.y * 0.12) - 0.09) * smoothstep(0.75, 0.35, abs(d.x + uMouse.x * 0.25));
  c += mix(HOT, ROSE, 0.4) * 1.5 * smoothstep(0.3, 0.95, -d.x + d.z * 0.1);
  c += BLUE * 1.5 * smoothstep(0.3, 0.95, d.x - d.y * 0.25);
  c += VIOLET * 0.7 * smoothstep(0.3, 1.0, -d.y);
  return c;
}
`

const swarm = /* glsl */ `
uniform float uM;
uniform float uLure;
uniform float uSpin;
const float AX = -1.12;
const float BX = 1.12;

float map(vec3 p) {
  float leave = smoothstep(0.05, 0.62, uM), land = smoothstep(0.42, 0.95, uM);
  float breath = 1.0 + 0.02 * sin(uTime * 1.6);
  float ra = (1.0 - leave) * breath, rb = land;
  float d = 9.0;
  if (ra > 0.03) d = length(p - vec3(AX, 0.0, 0.0)) - ra;
  if (rb > 0.03) {
    vec3 q = p - vec3(BX, 0.0, 0.0);
    q.xz *= turn(uMouse.x * 0.45 + sin(uTime * 0.8) * 0.12);
    q.yz *= turn(-uMouse.y * 0.4);
    vec3 b = abs(q) - vec3(0.62, 0.62, 0.1) * rb;
    d = melt(d, length(max(b, 0.0)) + min(max(b.x, max(b.y, b.z)), 0.0) - 0.14 * rb, 0.5 * (1.0 - land) + 0.01);
  }
  // What pours over, and what already leans that way when the mouse is on the other name.
  float over = sin(3.14159 * clamp((uM - 0.02) / 0.96, 0.0, 1.0));
  if (over > 0.05) d = melt(d, length((p - vec3(mix(AX, BX, smoothstep(0.1, 0.8, uM)), 0.16 * over * sin(uTime * 9.0), 0.0)) * vec3(0.72, 1.0, 1.0)) - 0.62 * over, 0.7);
  if (uLure > 0.05) {
    float side = uM < 0.5 ? 1.0 : -1.0;
    d = melt(d, length(p - vec3((uM < 0.5 ? AX : BX) + side * (0.55 + 0.62 * uLure), 0.07 * sin(uTime * 6.0), 0.0)) - 0.3 * uLure, 0.6);
  }
  return d;
}

/** Points of light on the skin of the sphere. */
float skin(vec3 n) {
  float band = floor(asin(clamp(n.y, -1.0, 1.0)) * 5.1 + 0.5);
  float lat = band / 5.1;
  float many = max(floor(cos(lat) * 32.0 * 0.62), 1.0);
  float lon = atan(n.z, n.x) / 6.28318 * many + band * 0.37;
  vec2 cell = vec2((fract(lon) - 0.5) / many * 6.28318 * cos(lat), asin(clamp(n.y, -1.0, 1.0)) - lat);
  float twinkle = 0.55 + 0.45 * sin(floor(lon) * 4.7 + band * 2.3 + uTime * 2.6);
  return smoothstep(0.062, 0.02, length(cell)) * twinkle;
}

void main() {
  vec2 uv = (gl_FragCoord.xy - uSize * 0.5) / uUnit;
  vec3 ro = vec3(uv, 3.0), rd = vec3(0.0, 0.0, -1.0);
  float t = 1.6, near = 9.0;
  bool hit = false;
  for (int i = 0; i < 56; i++) {
    float d = map(ro + rd * t);
    near = min(near, d);
    if (d < 0.002) { hit = true; break; }
    t += d * 0.8;
    if (t > 4.6) break;
  }
  // The light it throws on the glass around it.
  float classic = smoothstep(-0.7, 0.7, uv.x + (uM - 0.5) * 1.2);
  vec3 aura = mix(flow(uTime * 0.05 + 0.3 + uv.x * 0.08), vec3(0.75, 0.8, 1.0), classic);
  float haze = exp(-max(near, 0.0) * 4.2) * mix(0.62, 0.2, classic) * frame();
  vec4 result = vec4(aura * haze, haze * 0.75);
  if (hit) {
    vec3 p = ro + rd * t;
    vec2 e = vec2(0.004, 0.0);
    vec3 n = normalize(vec3(map(p + e.xyy) - map(p - e.xyy), map(p + e.yxy) - map(p - e.yxy), map(p + e.yyx) - map(p - e.yyx)));
    float rim = pow(1.0 - max(n.z, 0.0), 2.6);
    vec3 mirror = studio(reflect(rd, n));

    // Magic: light that flows through glass, seen in five layers.
    vec3 q = p - vec3(AX, 0.0, 0.0);
    vec3 inward = refract(rd, n, 0.72);
    vec3 glass = vec3(0.0);
    for (int i = 0; i < 5; i++) {
      vec3 s = q + inward * (0.12 + float(i) * 0.3);
      s.xz *= turn(uSpin * 0.5);
      for (int j = 1; j < 4; j++) s += sin(s.yzx * (1.3 + float(j) * 0.9) + uTime * 0.55 + float(j)) * 0.42;
      float vein = pow(0.5 + 0.5 * sin(s.x * 2.4 + s.y * 1.7), 5.0);
      glass += flow(s.y * 0.16 + s.z * 0.1 + uTime * 0.04) * (0.1 + vein * 1.25) * exp(-float(i) * 0.32);
    }
    glass *= 0.62;
    vec3 s = normalize(q);
    s.yz *= turn(0.42);
    s.xz *= turn(uSpin);
    glass += vec3(1.0, 0.95, 0.9) * skin(s) * 0.95 * smoothstep(-0.1, 0.5, n.z);
    glass += mirror * (0.16 + rim * 0.9) + flow(0.45 + n.x * 0.2) * rim * 0.8;

    // Classic: a matt white tile with a grid of points.
    vec3 g = p - vec3(BX, 0.0, 0.0);
    vec2 cell = abs(fract(g.xy * 3.7 + 0.5) - 0.5) / 3.7;
    float scan = exp(-pow((g.x + g.y) * 1.6 - (fract(uTime * 0.22) * 7.0 - 3.5), 2.0) * 3.0);
    float point = smoothstep(0.066, 0.05, length(cell)) * step(max(abs(g.x), abs(g.y)), 0.68) * smoothstep(0.6, 0.9, n.z);
    vec3 tile = vec3(0.95, 0.94, 0.91) * (0.36 + 0.7 * max(dot(n, normalize(vec3(-0.35, 0.6, 0.75))), 0.0)) + mirror * 0.07;
    tile = mix(tile, mix(vec3(0.07, 0.08, 0.14), flow(0.35 + g.x * 0.2), scan), point);

    vec3 c = mix(glass, tile, smoothstep(0.35, 0.65, classic));
    c = c / (1.0 + max(max(c.r, c.g), c.b) * 0.28) * 1.16;
    float edge = smoothstep(0.0, 0.1, n.z);
    result = mix(result, vec4(c, 1.0), edge);
  }
  gl_FragColor = result;
}`

const metal = /* glsl */ `
uniform float uOn;
uniform float uLevel;
uniform float uSpin;

/** Spikes stand where the corners and the faces of an icosahedron are: 32 in all. */
float spikes(vec3 n) {
  n = abs(n);
  float a = max(max(dot(n, vec3(0.0, 0.5257, 0.8507)), dot(n, vec3(0.5257, 0.8507, 0.0))), dot(n, vec3(0.8507, 0.0, 0.5257)));
  float b = max(max(dot(n, vec3(0.5774)), dot(n, vec3(0.0, 0.9342, 0.3568))), max(dot(n, vec3(0.9342, 0.3568, 0.0)), dot(n, vec3(0.3568, 0.0, 0.9342))));
  return max(exp((a - 1.0) * mix(16.0, 44.0, uLevel)), exp((b - 1.0) * mix(16.0, 44.0, uLevel)) * 0.8);
}

float map(vec3 p) {
  float flat_ = 1.0 - uOn;
  // Muted: a puddle, seen a little from above.
  vec3 q = p;
  q.yz *= turn(-0.42 * flat_);
  float drop = length(q * vec3(1.0, 1.0 + flat_ * 5.0, 1.0)) - 0.72 - flat_ * 0.14;
  drop /= 1.0 + flat_ * 4.0;
  if (uOn < 0.02) return drop;
  vec3 r = p;
  r.xz *= turn(uSpin);
  r.xy *= turn(uSpin * 0.6);
  vec3 n = normalize(r);
  float wave = 0.5 + 0.5 * sin(uTime * 2.1 + n.y * 3.0 + n.x * 2.0);
  // At rest it only ripples. The spikes come with the sound.
  float tall = (0.02 + 0.075 * wave + uLevel * 0.5) * uOn;
  return drop + (0.02 + uLevel * 0.2) * uOn - spikes(n) * tall;
}

void main() {
  vec2 uv = (gl_FragCoord.xy - uSize * 0.5) / uUnit;
  vec3 ro = vec3(uv, 3.0), rd = vec3(0.0, 0.0, -1.0);
  float t = 1.6, near = 9.0;
  bool hit = false;
  for (int i = 0; i < 72; i++) {
    float d = map(ro + rd * t);
    near = min(near, d);
    if (d < 0.003) { hit = true; break; }
    t += d * 0.45;
    if (t > 4.4) break;
  }
  float haze = exp(-max(near, 0.0) * 5.0) * (0.2 + uLevel * 0.7) * uOn * frame();
  vec4 result = vec4(flow(0.4 + uv.x * 0.12 + uTime * 0.04) * haze, haze * 0.6);
  if (hit) {
    vec3 p = ro + rd * t;
    vec2 e = vec2(0.006, 0.0);
    vec3 n = normalize(vec3(map(p + e.xyy) - map(p - e.xyy), map(p + e.yxy) - map(p - e.yxy), map(p + e.yyx) - map(p - e.yyx)));
    float rim = pow(1.0 - max(n.z, 0.0), 3.0);
    vec3 c = studio(reflect(rd, n)) * 1.05 + studio(n) * 0.08;
    // A film of colour, as on oil. It lights up with the sound.
    c += flow(dot(n, vec3(0.3, 0.5, 0.2)) + uTime * 0.05) * (0.05 + rim * 0.6 + uLevel * 0.45 * smoothstep(0.5, 1.0, length(p)));
    c = mix(vec3(dot(c, vec3(0.3, 0.5, 0.2))) * 0.62 + 0.1, c, uOn);
    c = c / (1.0 + max(max(c.r, c.g), c.b) * 0.25) * 1.15;
    result = mix(result, vec4(c, 1.0), smoothstep(0.0, 0.12, n.z));
  }
  gl_FragColor = result;
}`

/** Draws a shader on a small canvas. `step` moves things along and returns its numbers. With reduced motion it only draws when `change` does. */
function useObject(code: string, unit: number, step: (dt: number, still: boolean) => Record<string, number>, change: unknown) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const latest = useRef(step)
  latest.current = step
  const redraw = useRef(() => {})

  useEffect(() => {
    const surface = canvas.current!
    const gl = surface.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true })
    if (!gl) return
    const program = gl.createProgram()!
    for (const [kind, text] of [[gl.VERTEX_SHADER, 'attribute vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }'], [gl.FRAGMENT_SHADER, head + code]] as const) {
      const shader = gl.createShader(kind)!
      gl.shaderSource(shader, text)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(shader))
      gl.attachShader(program, shader)
    }
    gl.linkProgram(program)
    gl.useProgram(program)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.bindAttribLocation(program, 0, 'a')
    gl.vertexAttribPointer(gl.getAttribLocation(program, 'a'), 2, gl.FLOAT, false, 0, 0)
    const spots: Record<string, WebGLUniformLocation | null> = {}
    const set = (name: string, n: number) => gl.uniform1f((spots[name] ??= gl.getUniformLocation(program, name)), n)
    const size = gl.getUniformLocation(program, 'uSize')
    const mouse = gl.getUniformLocation(program, 'uMouse')

    const still = calm()
    const goal = [0, 0]
    const at = [0, 0]
    // It looks at the mouse, wherever that is on the page.
    const look = (event: PointerEvent) => {
      const box = surface.getBoundingClientRect()
      const [x, y] = [event.clientX - box.x - box.width / 2, box.y + box.height / 2 - event.clientY]
      const far = Math.hypot(x, y) + 120
      goal[0] = x / far
      goal[1] = y / far
    }
    if (!still) window.addEventListener('pointermove', look)

    let frame = 0
    let last = performance.now()
    const run = (now: number) => {
      const dt = still ? 9 : Math.min((now - last) / 1000, 0.05)
      last = now
      const sharp = Math.min(Math.max(devicePixelRatio, 1.5), 3)
      const [w, h] = [Math.round(surface.clientWidth * sharp), Math.round(surface.clientHeight * sharp)]
      if (surface.width !== w || surface.height !== h) {
        surface.width = w
        surface.height = h
        gl.viewport(0, 0, w, h)
      }
      at.forEach((n, i) => (at[i] = n + (goal[i] - n) * Math.min(dt * 5, 1)))
      gl.uniform2f(size, w, h)
      gl.uniform2f(mouse, at[0], at[1])
      set('uUnit', h * unit)
      set('uTime', still ? 4 : now / 1000)
      Object.entries(latest.current(dt, still)).forEach(([name, n]) => set(name, n))
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      if (!still) frame = requestAnimationFrame(run)
    }
    frame = requestAnimationFrame(run)
    redraw.current = () => {
      if (still) requestAnimationFrame(run)
    }
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', look)
    }
  }, [code, unit])

  useEffect(() => redraw.current(), [change])
  return canvas
}

// --- Magic or Classic -----------------------------------------------------

/** The page turns into blocks, starting at the toggle, and then the other version opens. */
function dissolve(x: number, y: number, classic: boolean, done: () => void) {
  const canvas = document.createElement('canvas')
  canvas.className = 'dissolve'
  canvas.width = innerWidth
  canvas.height = innerHeight
  document.body.append(canvas)
  const ink = canvas.getContext('2d')!
  const size = Math.max(26, Math.round(innerWidth / 44))
  const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))
  const cells: [number, number, number, number][] = []
  for (let cy = size / 2; cy < innerHeight + size; cy += size)
    for (let cx = size / 2; cx < innerWidth + size; cx += size) cells.push([cx, cy, (Math.hypot(cx - x, cy - y) / far) * 0.62 + Math.random() * 0.14, Math.random()])
  const start = performance.now()
  let left = false
  const run = (now: number) => {
    const t = (now - start) / 760
    ink.clearRect(0, 0, canvas.width, canvas.height)
    for (const [cx, cy, late, luck] of cells) {
      const k = clamp((t - late) / 0.24)
      if (!k) continue
      const s = (size + 1) * ease(k)
      // The front glows, and cools down to the colour of the page that comes next.
      const heat = 1 - clamp((t - late - 0.05) / 0.26)
      ink.fillStyle = classic ? `rgb(${8 + luck * 5} ${11 + luck * 6} ${30 + luck * 14})` : `rgb(${2 + luck * 6} ${8 + luck * 14} ${60 + luck * 70})`
      ink.fillRect(cx - s / 2, cy - s / 2, s, s)
      if (heat > 0) {
        ink.fillStyle = `rgb(${hue(1 - heat * 0.9)} / ${heat * (0.35 + luck * 0.5)})`
        ink.fillRect(cx - s / 2, cy - s / 2, s, s)
      }
    }
    if (t > 1.02 && !left) {
      left = true
      done()
    }
    // It keeps the page covered until the next one is there.
    if (t < 1.4) requestAnimationFrame(run)
  }
  requestAnimationFrame(run)
}

export function VersionToggle({ magic }: { magic: boolean }) {
  const current = magic ? 0 : 1
  const [on, setOn] = useState(current)
  const [lure, setLure] = useState(-1)
  const busy = useRef(false)
  const state = useRef({ m: current, lure: 0, spin: 0 })

  useEffect(() => {
    setOn(current)
    // Coming back with the browser's back button shows this page as it was left.
    const back = (event: PageTransitionEvent) => {
      if (!event.persisted) return
      busy.current = false
      setOn(current)
      document.querySelectorAll('.dissolve').forEach((canvas) => canvas.remove())
    }
    window.addEventListener('pageshow', back)
    return () => window.removeEventListener('pageshow', back)
  }, [current])

  const canvas = useObject(
    swarm,
    0.355,
    (dt, still) => {
      const s = state.current
      // The liquid takes a steady time to pour over.
      s.m = still ? on : clamp(s.m + Math.sign(on - s.m) * Math.min(dt / 0.72, Math.abs(on - s.m)))
      s.lure += ((lure >= 0 && lure !== on && !still ? 1 : 0) - s.lure) * Math.min(dt * 6, 1)
      const pouring = Math.sin(Math.PI * s.m)
      s.spin += still ? 0 : dt * (0.55 + s.lure * 1.6 + pouring * 6)
      return { uM: s.m, uLure: s.lure, uSpin: s.spin }
    },
    on,
  )

  const go = (event: MouseEvent, to: number) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return
    event.preventDefault()
    if (to === current || busy.current) return
    busy.current = true
    const open = () => location.assign(to ? '?simple' : location.pathname)
    setOn(to)
    if (calm()) return open()
    const box = canvas.current!.getBoundingClientRect()
    setTimeout(() => play(to ? 'close' : 'open'), 430)
    setTimeout(() => dissolve(box.x + box.width * (to ? 0.71 : 0.29), box.y + box.height / 2, to === 1, open), 700)
  }

  const option = (i: number) => (
    <span className="option" onPointerEnter={() => setLure(i)} onPointerLeave={() => setLure(-1)}>
      <a href={i ? '?simple' : location.pathname} aria-current={i === current ? 'true' : undefined} aria-describedby={`tip-${i}`} onClick={(event) => go(event, i)}>
        {VERSIONS[i].name}
      </a>
      <span className="tip" id={`tip-${i}`} role="tooltip">
        {VERSIONS[i].tip}
      </span>
    </span>
  )

  return (
    <span className="control toggle" role="group" aria-label="Version of this site" data-on={on}>
      {option(0)}
      {/* The names on both sides do the same for the keyboard and for screen readers. */}
      <canvas ref={canvas} className="swarm" aria-hidden="true" onClick={(event) => go(event, 1 - current)} onPointerEnter={() => setLure(1 - current)} onPointerLeave={() => setLure(-1)} />
      {option(1)}
    </span>
  )
}

// --- Sound ----------------------------------------------------------------

export function SoundSwitch() {
  const quiet = useSyncExternalStore(onMuted, isMuted)
  const state = useRef({ level: 0, on: quiet ? 0 : 1, speed: 0, spin: 0.4 })

  const canvas = useObject(
    metal,
    0.36,
    (dt, still) => {
      const s = state.current
      const goal = quiet ? 0 : 1
      // It springs up, and overshoots a little.
      if (still) s.on = goal
      else {
        s.speed += ((goal - s.on) * 130 - s.speed * 13) * dt
        s.on = clamp(s.on + s.speed * dt)
      }
      const loud = still ? 0 : loudness()
      s.level = loud > s.level ? s.level + (loud - s.level) * Math.min(dt * 30, 1) : s.level + (loud - s.level) * Math.min(dt * 4, 1)
      s.spin += still ? 0 : dt * (0.35 + s.level * 2.4)
      return { uOn: s.on, uLevel: s.level, uSpin: s.spin }
    },
    quiet,
  )

  return (
    <button
      type="button"
      className="control sound"
      aria-label="Sound"
      aria-pressed={!quiet}
      onClick={() => {
        setMuted(!quiet)
        if (quiet) {
          wakeSound()
          play('open')
        }
      }}
    >
      <canvas ref={canvas} aria-hidden="true" />
      <span className="word-state" aria-hidden="true">
        <span>Sound</span>
        <span>Muted</span>
      </span>
      <span className="tip" aria-hidden="true">
        {quiet ? 'Turn the sound on.' : 'Mute the site.'}
      </span>
    </button>
  )
}
