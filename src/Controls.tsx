import { useEffect, useRef, useState, useSyncExternalStore, type MouseEvent } from 'react'
import { flushSync } from 'react-dom'
import { bands, isHeard, isMuted, loudness, onMuted, play, setMuted, wakeSound } from './sound'

// The two controls at the top. Both are drawn by small shaders.
// - The version toggle: Magic is a ring of crystal with a twist in it, Classic a plain ring.
//   On the way from one to the other it rolls along the line, and loses its twist and its depth: the same
//   thing with and without the third dimension, as the site is. An edge of light wipes the new
//   version in. Both versions live in the same page, so nothing has to load again.
// - The sound switch: one thin line that moves with what the site really plays. Muted, it is flat.

const VERSIONS = [
  { name: 'Magic', tip: 'The full 3D experience.' },
  { name: 'Classic', tip: 'The same work, lighter on your device.' },
]

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const ease = (t: number) => t * t * (3 - 2 * t)
const clamp = (n: number) => Math.min(Math.max(n, 0), 1)

const head = /* glsl */ `
precision highp float;
uniform vec2 uSize;
uniform float uUnit;
uniform float uTime;
uniform vec2 uMouse;
const vec3 LINE = vec3(0.2, 0.56, 1.0);
const vec3 WHITE = vec3(0.86, 0.95, 1.0);
const vec3 PAPER = vec3(0.953, 0.941, 0.914);
mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x), w = fract(x);
  w = w * w * (3.0 - 2.0 * w);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), w.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), w.x), w.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), w.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), w.x), w.y), w.z);
}
/** Lays one colour over another. */
vec4 over(vec4 under, vec3 c, float a) { a = clamp(a, 0.0, 1.0); return vec4(mix(under.rgb, c, a), a + under.a * (1.0 - a)); }
/** Light only adds. */
vec4 shine(vec4 under, vec3 c, float a) { return vec4(under.rgb + c * a, min(under.a + a * 0.6, 1.0)); }
`

const ribbon = /* glsl */ `
/** 0 is Magic, 1 is Classic. */
uniform float uAt;
uniform float uLure;
uniform float uMove;
uniform float uSpin;
const float ENDS = 0.98;
const vec3 VIOLET = vec3(0.56, 0.3, 1.0);
const vec3 ROSE = vec3(1.0, 0.3, 0.42);


/** The colours in the glass: they slide over it as it turns. */
vec3 sheen(float k) {
  k = fract(k) * 3.0;
  return k < 1.0 ? mix(LINE, VIOLET, k) : k < 2.0 ? mix(VIOLET, ROSE, (k - 1.0) * 0.75) : mix(mix(VIOLET, ROSE, 0.75), LINE, k - 2.0);
}

/** A ring with a square section that twists on its way round. Without its depth it is a flat ring. */
float ring(vec3 p, float depth) {
  vec2 d = vec2(length(p.xy) - 0.37, p.z);
  // Three quarters of a turn on the way round: a square fits onto itself again after each quarter.
  d *= turn((atan(p.y, p.x) * 0.75 + uSpin * 0.5) * depth);
  vec2 b = abs(d) - vec2(mix(0.045, 0.118, depth));
  return length(max(b, 0.0)) + min(max(b.x, b.y), 0.0) - 0.022;
}

vec4 look(vec2 p, float plain, float px) {
  float depth = 1.0 - plain;
  mat2 tip = turn((0.72 + sin(uSpin * 0.31) * 0.14 + uMouse.y * 0.35) * depth), side = turn((sin(uSpin * 0.43) * 0.5 + uMouse.x * 0.5) * depth), roll = turn(uAt * -6.2831853);
  mat3 m = mat3(1.0);
  for (int i = 0; i < 3; i++) { vec3 v = m[i]; v.xz *= side; v.yz *= tip; v.xy *= roll; m[i] = v; }
  vec3 ro = m * vec3(p, 1.2), rd = m * vec3(0.0, 0.0, -1.0);
  float t = 0.0, d = 1.0;
  for (int i = 0; i < 44; i++) {
    d = ring(ro + rd * t, depth);
    if (d < 0.002 || t > 2.4) break;
    t += d * 0.72;
  }
  if (d > 0.01) return vec4(0.0);
  vec3 a = ro + rd * t;
  vec2 e = vec2(0.006, 0.0);
  vec3 n = normalize(vec3(ring(a + e.xyy, depth), ring(a + e.yxy, depth), ring(a + e.yyx, depth)) - ring(a, depth) + 1e-6);
  // As the viewer sees it, so the light stays where it is while the ring moves.
  vec3 v = n * m;
  vec3 l = normalize(vec3(-0.5, 0.75, 0.5)), back = reflect(vec3(0.0, 0.0, -1.0), v);
  float lit = max(dot(v, l), 0.0), low = max(dot(v, normalize(vec3(0.7, -0.7, 0.25))), 0.0);
  float rim = pow(clamp(1.0 - v.z, 0.0, 1.0), 2.0);
  vec3 tint = sheen(atan(a.y, a.x) * 0.159155 + dot(v, vec3(0.16, 0.2, 0.1)) + uSpin * 0.05);
  vec3 c = tint * (0.07 + lit * 0.85) + LINE * low * 0.5 + tint * rim * 0.45;
  c += WHITE * (pow(max(dot(back, l), 0.0), 14.0) * 1.1 + smoothstep(0.86, 0.95, dot(back, normalize(vec3(0.6, 0.35, 0.7)))) * 0.45);
  // The inside of the ring lies in its own shade, with a little light from the middle.
  float inner = smoothstep(0.0, -0.14, length(a.xy) - 0.37);
  c = c * (1.0 - inner * 0.35) + mix(LINE, WHITE, 0.3) * inner * (0.12 + uLure * 0.25 + uMove * 0.4);
  return mix(vec4(min(c, 1.0), 1.0), vec4(PAPER, 1.0), plain);
}

void main() {
  vec2 uv = (gl_FragCoord.xy - uSize * 0.5) / uUnit;
  float px = 1.0 / uUnit;
  float plain = smoothstep(0.45, 0.95, uAt);
  float x = mix(-ENDS, ENDS, uAt);
  // It rolls over its edges, so it goes up a little on the way.
  vec2 p = uv - vec2(x, abs(sin(uAt * 6.2832)) * 0.07);
  vec4 o = vec4(0.0);

  // The way between the two places.
  float inside = smoothstep(-ENDS + 0.5, -ENDS + 0.62, uv.x) * (1.0 - smoothstep(ENDS - 0.56, ENDS - 0.44, uv.x)) * smoothstep(0.4, 0.62, length(p));
  float path = smoothstep(px * 1.1, 0.0, abs(uv.y) - 0.004) * inside;
  o = shine(o, mix(LINE, PAPER, 0.5), path * 0.34);
  float ahead = fract(uTime * 0.9) * 2.0 * ENDS, run = uAt < 0.5 ? uv.x + ENDS : ENDS - uv.x;
  float pulse = exp(-max(ahead - run, 0.0) * 5.0) * step(run, ahead) * uLure + uMove * 0.9;
  o = shine(o, WHITE, path * pulse);
  o = shine(o, LINE, exp(-abs(uv.y) * 16.0) * inside * pulse * 0.5);

  // An empty place is the outline of the ring that belongs there.
  vec2 left = uv + vec2(ENDS, 0.0), right = uv - vec2(ENDS, 0.0);
  float flat_ = abs(abs(length(right) - 0.37) - 0.067), deep = abs(abs(length(left) - 0.37) - 0.13);
  o = shine(o, PAPER, smoothstep(px * 1.2, 0.0, flat_ - 0.006) * (1.0 - smoothstep(0.3, 0.7, uAt)) * (0.42 + uLure * 0.4));
  o = shine(o, mix(LINE, PAPER, 0.6), smoothstep(px * 1.2, 0.0, deep - 0.006) * smoothstep(0.3, 0.7, uAt) * (0.36 + uLure * 0.4));

  o = shine(o, mix(LINE, VIOLET, 0.35), exp(-abs(length(p) - 0.37) * 6.0) * (0.17 + uLure * 0.12 + uMove * 0.25) * (1.0 - plain));
  float e = px * 0.33;
  vec4 c = (look(p + vec2(e, e * 0.4), plain, px) + look(p + vec2(-e * 0.4, e), plain, px) + look(p + vec2(-e, -e * 0.4), plain, px) + look(p + vec2(e * 0.4, -e), plain, px)) * 0.25;
  o = c + o * (1.0 - c.a);
  gl_FragColor = vec4(min(o.rgb, 1.0), clamp(o.a, 0.0, 1.0));
}`

const wave = /* glsl */ `
uniform float uOn;
uniform float uLevel;
uniform float uSpin;
uniform float uTall[3];

/** One line: low sounds bend it slowly, high ones finely. It is still at both ends. */
float sound(float x) {
  float rest = pow(max(1.0 - x * x, 0.0), 1.6);
  return rest * (uTall[0] * sin(x * 4.2 - uSpin * 2.6) + uTall[1] * sin(x * 7.6 + uSpin * 3.7 + 1.0) * 0.72 + uTall[2] * sin(x * 13.0 - uSpin * 5.6) * 0.42);
}

void main() {
  vec2 uv = (gl_FragCoord.xy - uSize * 0.5) / uUnit;
  float px = 1.0 / uUnit;
  float x = uv.x / 0.92;
  float y = sound(clamp(x, -1.0, 1.0));
  float slope = (sound(clamp(x + 0.02, -1.0, 1.0)) - y) / (0.02 * 0.92);
  float off = length(vec2(max(abs(uv.x) - 0.92, 0.0), (uv.y - y) / sqrt(1.0 + slope * slope)));
  float body = smoothstep(px * 0.75, -px * 0.75, off - 0.03);
  float fade = smoothstep(1.02, 0.45, abs(x));
  vec4 o = shine(vec4(0.0), LINE, exp(-off * 9.0) * fade * uOn * (0.22 + uLevel * 0.5));
  o = over(o, mix(PAPER, mix(LINE, WHITE, 0.35 + 0.65 * fade), uOn), body * mix(0.5, 0.45 + 0.55 * fade, uOn));
  gl_FragColor = vec4(min(o.rgb, 1.0), clamp(o.a, 0.0, 1.0));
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

    const asleep = calm()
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
    if (!asleep) window.addEventListener('pointermove', look)

    let frame = 0
    let last = performance.now()
    const run = (now: number) => {
      // In Classic nothing moves by itself.
      const still = asleep || !!surface.closest('.flat')
      if (still) goal.fill(0)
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
      if (!asleep) frame = requestAnimationFrame(run)
    }
    frame = requestAnimationFrame(run)
    redraw.current = () => {
      if (asleep) requestAnimationFrame(run)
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
  const s = useRef({ at: on, lure: 0, spin: 0.6 }).current
  const canvas = useObject(
    ribbon,
    0.5,
    (dt, still) => {
      if (still) s.at = on
      else s.at += Math.sign(on - s.at) * Math.min(dt / 0.7, Math.abs(on - s.at))
      const at = ease(s.at)
      const move = still ? 0 : Math.sin(Math.PI * at)
      s.lure += ((lure >= 0 && lure !== on && !still ? 1 : 0) - s.lure) * Math.min(dt * 7, 1)
      s.spin += still ? 0 : dt * (1 + s.lure * 1.6 + move * 3)
      return { uAt: at, uLure: s.lure, uMove: move, uSpin: s.spin }
    },
    on,
  )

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
      <canvas ref={canvas} className="orbit" aria-hidden="true" onClick={(event) => go(event, 1 - on)} onPointerEnter={() => lean(1 - on)} onPointerLeave={() => setLure(-1)} />
      {option(1)}
    </span>
  )
}

// --- Sound ----------------------------------------------------------------

export function SoundSwitch() {
  const quiet = useSyncExternalStore(onMuted, isMuted)
  // The browser may still be waiting for a first click. If that click is on this switch, it starts the sound.
  const playing = useSyncExternalStore(onMuted, isHeard)
  const waited = useRef(false)
  const note = () => void (waited.current = !quiet && !playing)
  const s = useRef({ level: 0, on: quiet ? 0 : 1, speed: 0, spin: 0.4, tall: new Float32Array(3) }).current
  const canvas = useObject(
    wave,
    0.36,
    (dt, still) => {
      const goal = quiet ? 0 : 1
      // It springs up, and overshoots a little.
      if (still) s.on = goal
      else {
        s.speed += ((goal - s.on) * 120 - s.speed * 13) * dt
        s.on = Math.max(s.on + s.speed * dt, 0)
      }
      const loud = still ? 0 : loudness()
      s.level += (loud - s.level) * Math.min(dt * (loud > s.level ? 30 : 4), 1)
      s.spin += still ? 0 : dt
      const heard = bands()
      const numbers: Record<string, number> = { uOn: clamp(s.on), uLevel: s.level, uSpin: s.spin }
      s.tall.forEach((tall, i) => {
        // At rest it breathes. With sound every part of it follows its own pitch.
        const rest = [0.2, 0.09, 0][i] * (1 + 0.3 * Math.sin(s.spin * 0.9 + i * 2))
        const goal = still ? rest : Math.max(rest, heard[i] * 0.62)
        s.tall[i] = tall + (goal - tall) * Math.min(dt * (goal > tall ? 20 : 4), 1)
        numbers[`uTall[${i}]`] = s.tall[i] * s.on
      })
      return numbers
    },
    quiet,
  )

  return (
    <button
      type="button"
      className="control sound"
      aria-label="Sound"
      aria-pressed={!quiet}
      onPointerDown={note}
      onKeyDown={note}
      onClick={() => {
        const first = waited.current
        waited.current = false
        if (!first) setMuted(!quiet)
        if (quiet || first) {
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
        {quiet ? 'Turn the sound on.' : playing ? 'Mute the site.' : 'Click to start the sound.'}
      </span>
    </button>
  )
}
