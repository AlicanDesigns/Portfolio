import { useEffect, useRef, useState, useSyncExternalStore, type MouseEvent } from 'react'
import { flushSync } from 'react-dom'
import { bands, isMuted, loudness, onMuted, play, setMuted, wakeSound } from './sound'

// The two controls at the top. Both are drawn by small shaders.
// - The version toggle: Magic is a cube of glass with a light inside, Classic a plain square.
//   On the way from one to the other it rolls along the line and loses its depth: the same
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

const cube = /* glsl */ `
/** 0 is Magic, 1 is Classic. */
uniform float uAt;
uniform float uLure;
uniform float uMove;
uniform float uSpin;
const float ENDS = 0.98;
const vec3 VIOLET = vec3(0.56, 0.3, 1.0);
const vec3 ROSE = vec3(1.0, 0.3, 0.42);

float square(vec2 p, float h, float round_) { vec2 d = abs(p) - h + round_; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - round_; }
float line(vec2 p, vec2 a, vec2 b) { vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0)); }

/** How far a spot on a face of the box is from the nearest edge: 0 on it, 1 in the middle. */
float inward(vec3 q, float h) { vec3 m = abs(q) / h; return 1.0 - max(min(m.x, m.y), min(max(m.x, m.y), m.z)); }

/** The colours in the glass: they slide over it as it turns. */
vec3 sheen(float k) {
  k = fract(k) * 3.0;
  return k < 1.0 ? mix(LINE, VIOLET, k) : k < 2.0 ? mix(VIOLET, ROSE, (k - 1.0) * 0.75) : mix(mix(VIOLET, ROSE, 0.75), LINE, k - 2.0);
}

/** A cube of glass with a light inside. Without its depth it is a plain square. */
vec4 look(vec2 p, float plain, float h, float px) {
  float depth = 1.0 - plain;
  // A quarter turn looks the same as no turn, so it can always come to rest facing the viewer.
  mat2 tip = turn((0.62 + uMouse.y * 0.22) * depth), spin = turn((mod(uSpin * 0.55, 1.5707963) + uMouse.x * 0.3) * depth), roll = turn(uAt * 3.1415927);
  vec3 ro = vec3(p * roll, 2.0), rd = vec3(0.0, 0.0, -1.0);
  ro.yz *= tip; rd.yz *= tip;
  ro.xz *= spin; rd.xz *= spin;
  vec3 inv = 1.0 / (rd + 1e-4), t0 = (-h * sign(inv) - ro) * inv, t1 = (h * sign(inv) - ro) * inv;
  float tn = max(max(t0.x, t0.y), t0.z), tf = min(min(t1.x, t1.y), t1.z);
  if (tn > tf) return vec4(0.0);
  vec3 a = ro + rd * tn;
  vec3 n = -sign(rd) * step(vec3(tn - 1e-4), t0);
  n = normalize(n);
  // The light bends on its way in, so the edges at the back do not line up with those in front.
  vec3 rr = refract(rd, n, 0.72);
  vec3 out_ = (h * sign(rr) - a) / (rr + 1e-4);
  float far = min(min(out_.x, out_.y), out_.z);
  vec3 b = a + rr * far;
  float thin = px / h;
  float front = inward(a, h), back = inward(b, h);
  float face = dot(n, normalize(vec3(0.35, 0.8, 0.5)));
  vec3 tint = sheen(face * 0.45 + dot(a, vec3(0.5, 0.35, -0.4)) + uSpin * 0.05);
  vec4 o = vec4(tint * (0.1 + 0.16 * max(face, 0.0)), 0.3);
  // The wall behind, seen through the glass.
  o = shine(o, sheen(dot(b, vec3(0.7, -0.4, 0.5)) + 0.35 + uSpin * 0.05), smoothstep(0.13 + thin, 0.0, back) * 0.5);
  // The light in the middle.
  float off = length(cross(rr, -a));
  o = shine(o, LINE, exp(-off / h * 3.4) * (0.7 + uLure * 0.3 + uMove * 0.5));
  o = shine(o, WHITE, exp(-off * off / (h * h) * 26.0) * (0.9 + uMove * 0.4));
  // A soft window mirrored in the faces, and the edges, which catch the most light.
  float window_ = smoothstep(0.1, 0.0, abs(dot(a, vec3(0.6, 0.7, 0.4)) / h - 0.35 + n.x * 0.5) - 0.12);
  o = shine(o, WHITE, window_ * 0.13 * (0.4 + max(face, 0.0)));
  o = shine(o, tint, smoothstep(0.34, 0.0, front) * 0.32);
  o = shine(o, mix(tint, WHITE, 0.72), smoothstep(0.05 + thin * 1.3, 0.05, front) * (0.62 + 0.38 * max(face, 0.0) + uLure * 0.2));
  return mix(vec4(min(o.rgb, 1.0), clamp(o.a, 0.0, 1.0)), vec4(PAPER, 1.0), plain);
}

void main() {
  vec2 uv = (gl_FragCoord.xy - uSize * 0.5) / uUnit;
  float px = 1.0 / uUnit;
  float plain = smoothstep(0.45, 0.95, uAt);
  float x = mix(-ENDS, ENDS, uAt);
  // It rolls over its edges, so it goes up a little on the way.
  vec2 p = uv - vec2(x, abs(sin(uAt * 6.2832)) * 0.07);
  float h = mix(0.31, 0.17, plain);
  vec4 o = vec4(0.0);

  // The way between the two places.
  float inside = smoothstep(-ENDS + 0.5, -ENDS + 0.62, uv.x) * (1.0 - smoothstep(ENDS - 0.56, ENDS - 0.44, uv.x)) * smoothstep(0.4, 0.62, length(p));
  float path = smoothstep(px * 1.1, 0.0, abs(uv.y) - 0.004) * inside;
  o = shine(o, mix(LINE, PAPER, 0.5), path * 0.34);
  float ahead = fract(uTime * 0.9) * 2.0 * ENDS, run = uAt < 0.5 ? uv.x + ENDS : ENDS - uv.x;
  float pulse = exp(-max(ahead - run, 0.0) * 5.0) * step(run, ahead) * uLure + uMove * 0.9;
  o = shine(o, WHITE, path * pulse);
  o = shine(o, LINE, exp(-abs(uv.y) * 16.0) * inside * pulse * 0.5);

  // The empty place for Classic is a square. Once it is taken, the square frames it.
  float frame = smoothstep(px * 1.2, 0.0, abs(square(uv - vec2(ENDS, 0.0), 0.33, 0.07)) - 0.011);
  o = shine(o, PAPER, frame * mix(0.4 + uLure * 0.4, 1.0, plain));
  // The empty place for Magic is the drawing of a cube.
  vec2 q = uv + vec2(ENDS, 0.0);
  vec2 A = vec2(0.0, 0.4), B = vec2(0.346, 0.2), C = vec2(0.346, -0.2);
  vec2 m = vec2(abs(q.x), q.y);
  float wire = min(min(line(m, A, B), line(m, B, C)), min(line(m, C, -A), min(line(m, vec2(0.0), B), line(m, vec2(0.0), -A))));
  o = shine(o, mix(LINE, PAPER, 0.6), smoothstep(px * 1.2, 0.0, wire - 0.008) * smoothstep(0.3, 0.7, uAt) * (0.42 + uLure * 0.4));

  o = shine(o, mix(LINE, VIOLET, 0.35), exp(-max(length(p) - h, 0.0) * 6.0) * (0.17 + uLure * 0.12 + uMove * 0.25) * (1.0 - plain));
  float e = px * 0.33;
  vec4 c = (look(p + vec2(e, e * 0.4), plain, h, px) + look(p + vec2(-e * 0.4, e), plain, h, px) + look(p + vec2(-e, -e * 0.4), plain, h, px) + look(p + vec2(e * 0.4, -e), plain, h, px)) * 0.25;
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
    cube,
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
