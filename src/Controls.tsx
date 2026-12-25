import { useEffect, useRef, useState, useSyncExternalStore, type MouseEvent } from 'react'
import { flushSync } from 'react-dom'
import { isMuted, loudness, onMuted, play, setMuted, wakeSound } from './sound'

// The two controls at the top.
// - The version toggle: one thread of light, like the line that runs through the site. For
//   Magic it is a knot that turns in space, for Classic a flat square. Switching pulls the
//   thread from one to the other, and an edge of light wipes the new version in. Both
//   versions live in the same page, so nothing has to load again.
// - The sound switch: a drop of magnetic liquid metal, drawn by a small shader. It grows
//   spikes with every sound the site really makes. Muted, it melts into a still puddle.

const VERSIONS = [
  { name: 'Magic', tip: 'The full 3D experience.' },
  { name: 'Classic', tip: 'The same work, lighter on your device.' },
]

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const ease = (t: number) => t * t * (3 - 2 * t)
const clamp = (n: number) => Math.min(Math.max(n, 0), 1)
const mix = (a: number, b: number, t: number) => a + (b - a) * t

/** Noise-free flowing colours, a studio to reflect, and the march. */
const head = /* glsl */ `
precision highp float;
uniform vec2 uSize;
uniform float uUnit;
uniform float uTime;
uniform vec2 uMouse;
const vec3 HOT = vec3(0.3, 0.85, 1.0);
const vec3 ROSE = vec3(0.18, 0.42, 1.0);
const vec3 VIOLET = vec3(0.4, 0.3, 1.0);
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

/** The new version is wiped in by an edge of light, in the direction the thread runs. */
const SWEEP = 460
function sweep(right: boolean, change: () => void) {
  if (!document.startViewTransition || calm()) return change()
  const edge = document.createElement('i')
  edge.className = 'sweep'
  const shift = document.startViewTransition(() => {
    change()
    document.body.append(edge)
  })
  shift.ready
    .then(() => {
      const timing = { duration: SWEEP, easing: 'cubic-bezier(0.5, 0, 0.2, 1)', fill: 'both' as const }
      const root = document.documentElement
      root.animate({ clipPath: [right ? 'inset(0 100% 0 0)' : 'inset(0 0 0 100%)', 'inset(0)'] }, { ...timing, pseudoElement: '::view-transition-new(root)' })
      root.animate({ translate: right ? ['0', '100vw'] : ['100vw', '0'] }, { ...timing, pseudoElement: '::view-transition-group(sweep)' })
    })
    .catch(() => {})
  shift.finished.finally(() => edge.remove())
}

const POINTS = 150
/** Where point `s` (0 to 1) of the thread is in each version: a knot in space, or a square on paper. */
function knot(s: number, turn: number, tilt: number): [number, number, number] {
  const a = s * Math.PI * 2
  const r = 2 + Math.cos(3 * a)
  const [x, y, z] = [(r * Math.cos(2 * a)) / 3, (r * Math.sin(2 * a)) / 3, Math.sin(3 * a) / 2.4]
  const [c, d] = [Math.cos(turn), Math.sin(turn)]
  const [X, Z] = [x * c - z * d, x * d + z * c]
  const [e, f] = [Math.cos(tilt), Math.sin(tilt)]
  return [X, y * e - Z * f, y * f + Z * e]
}
function square(s: number): [number, number, number] {
  const side = Math.floor(s * 4) % 4
  const t = (s * 4) % 1
  const along = t * 2 - 1
  const [x, y] = [[along, -1], [1, along], [-along, 1], [-1, -along]][side]
  return [x * 0.66, y * 0.66, 0]
}

type ToggleProps = {
  magic: boolean
  /** False where 3D doesn't work. Then Magic is only a link. */
  able: boolean
  /** Someone may go to Magic soon: get it ready. */
  onReady: () => void
  onChange: (magic: boolean) => void
}

export function VersionToggle({ magic, able, onReady, onChange }: ToggleProps) {
  const on = magic ? 0 : 1
  const [lure, setLure] = useState(-1)
  const canvas = useRef<HTMLCanvasElement>(null)
  const now = useRef({ on, lure })
  now.current = { on, lure }
  const redraw = useRef(() => {})

  useEffect(() => {
    const surface = canvas.current!
    const ink = surface.getContext('2d')!
    const still = calm()
    const s = { m: now.current.on as number, lure: 0, turn: 0.5, x: 0, y: 0, goalX: 0, goalY: 0 }
    const look = (event: PointerEvent) => {
      s.goalX = (event.clientX / innerWidth) * 2 - 1
      s.goalY = (event.clientY / innerHeight) * 2 - 1
    }
    let frame = 0
    let last = performance.now()
    const run = (time: number) => {
      const dt = Math.min((time - last) / 1000, 0.05)
      last = time
      const { on, lure } = now.current
      if (still) s.m = on
      else s.m += Math.sign(on - s.m) * Math.min(dt / 0.62, Math.abs(on - s.m))
      s.lure += ((lure >= 0 && lure !== on && !still ? 1 : 0) - s.lure) * Math.min(dt * 7, 1)
      s.x += (s.goalX - s.x) * Math.min(dt * 5, 1)
      s.y += (s.goalY - s.y) * Math.min(dt * 5, 1)
      const under = Math.sin(Math.PI * s.m)
      if (!still) s.turn += dt * (0.7 + s.lure * 2.2 + under * 5)

      const sharp = Math.min(Math.max(devicePixelRatio, 1), 3)
      const [w, h] = [surface.clientWidth, surface.clientHeight]
      if (surface.width !== Math.round(w * sharp)) {
        surface.width = Math.round(w * sharp)
        surface.height = Math.round(h * sharp)
      }
      ink.setTransform(sharp, 0, 0, sharp, 0, 0)
      ink.clearRect(0, 0, w, h)
      ink.lineCap = 'round'
      const size = h * 0.3
      const [ax, bx, mid] = [w * 0.27, w * 0.73, h / 2]

      // Where the thread could go: a faint trace of the other form.
      const ghost = (form: (s: number) => [number, number, number], x: number, much: number) => {
        if (much < 0.02) return
        ink.strokeStyle = `rgb(170 205 255 / ${0.6 * much})`
        ink.lineWidth = 1
        ink.setLineDash([1.5, 2.5])
        ink.beginPath()
        for (let i = 0; i <= POINTS; i++) {
          const p = form((i % POINTS) / POINTS)
          ink.lineTo(x + p[0] * size, mid + p[1] * size)
        }
        ink.stroke()
        ink.setLineDash([])
      }
      ghost((t) => square(t), bx, 1 - s.m)
      ghost((t) => [Math.cos(t * 6.2832) * 0.8, Math.sin(t * 6.2832) * 0.8, 0], ax, s.m)

      // The thread. One end leaves first and the rest follows, so it is pulled across.
      const points: [number, number, number, number][] = []
      for (let i = 0; i <= POINTS; i++) {
        const t = (i % POINTS) / POINTS
        // Both ends of the loop stay together.
        const late = 1 - Math.abs(t * 2 - 1)
        let k = ease(clamp(s.m * 1.7 - late * 0.7))
        const reach = s.lure * 0.42 * clamp((s.m < 0.5 ? 0.3 - late : late - 0.7) / 0.3) ** 1.5
        k = clamp(k + (s.m < 0.5 ? reach : -reach))
        const p = knot(t, s.turn + s.x * 0.6, 0.35 + s.y * 0.5)
        const q = square(t)
        const loose = 4 * k * (1 - k)
        const sway = still ? 0 : Math.sin(t * 19 + time * 0.009) * 0.22 * loose
        points.push([ax + p[0] * size + (bx + q[0] * size - ax - p[0] * size) * k, mid + (p[1] + (q[1] - p[1]) * k) * size * (1 - loose * 0.55) + sway * size, p[2] * (1 - k), k])
      }
      // The far side first, so the near side of the knot lies over it.
      const parts = points.slice(1).map((p, i) => ({ a: points[i], b: p, z: (points[i][2] + p[2]) / 2 }))
      parts.sort((a, b) => a.z - b.z)
      for (const glow of [true, false]) {
        ink.globalCompositeOperation = glow ? 'lighter' : 'source-over'
        for (const { a, b, z } of parts) {
          const k = b[3]
          const near = clamp(0.5 + z * 0.62)
          ink.beginPath()
          ink.moveTo(a[0], a[1])
          ink.lineTo(b[0], b[1])
          if (glow) {
            ink.lineWidth = 5.5
            ink.strokeStyle = `rgb(47 130 255 / ${0.2 * (0.35 + near) * (1 - k * 0.8)})`
          } else {
            const dim = mix(0.3 + 0.7 * near, 1, k)
            ink.lineWidth = mix(0.9 + near * 1.1, 1.6, k)
            ink.strokeStyle = `rgb(${mix(mix(60, 225, near), 243, k)} ${mix(mix(130, 242, near), 240, k)} ${mix(255, 233, k)} / ${dim})`
          }
          ink.stroke()
        }
      }
      ink.globalCompositeOperation = 'source-over'
      if (!still) frame = requestAnimationFrame(run)
    }
    frame = requestAnimationFrame(run)
    if (!still) window.addEventListener('pointermove', look)
    redraw.current = () => {
      if (still) requestAnimationFrame(run)
    }
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', look)
    }
  }, [])
  useEffect(() => redraw.current(), [on])

  const address = (i: number) => (i ? '?simple' : location.pathname)
  const go = (event: MouseEvent, to: number) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || (!to && !able)) return
    event.preventDefault()
    if (to === on) return
    play(to ? 'close' : 'open')
    sweep(to === 1, () => {
      history.pushState(null, '', location.pathname + (to ? '?simple' : ''))
      flushSync(() => onChange(!to))
    })
  }
  const lean = (i: number) => {
    setLure(i)
    if (i === 0 && able) onReady()
  }

  const option = (i: number) => (
    <span className="option" onPointerEnter={() => lean(i)} onPointerLeave={() => setLure(-1)}>
      <a href={address(i)} aria-current={i === on ? 'true' : undefined} aria-describedby={`tip-${i}`} onFocus={() => lean(i)} onBlur={() => setLure(-1)} onClick={(event) => go(event, i)}>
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
      <canvas ref={canvas} className="thread" aria-hidden="true" onClick={(event) => go(event, 1 - on)} onPointerEnter={() => lean(1 - on)} onPointerLeave={() => setLure(-1)} />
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
