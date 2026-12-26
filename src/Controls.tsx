import { useEffect, useRef, useState, useSyncExternalStore, type MouseEvent } from 'react'
import { flushSync } from 'react-dom'
import { bands, isMuted, loudness, onMuted, play, setMuted, wakeSound } from './sound'

// The two controls at the top, made of what the site is made of: dark stone, the blue line of
// light, and lava. Both are drawn by small shaders.
// - The version toggle: for Magic, the moon of the hero with an orbit of light. On the way to
//   Classic it rolls along the line, loses its depth, and the orbit turns to face the viewer:
//   what arrives is a plain radio button. An edge of light wipes the new version in. Both
//   versions live in the same page, so nothing has to load again.
// - The sound switch: three columns of basalt. They are an equalizer of what the site really
//   plays. Muted, they sink into the ground and their light goes out.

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

const moon = /* glsl */ `
/** 0 is Magic, 1 is Classic. */
uniform float uAt;
uniform float uLure;
uniform float uMove;
uniform float uSpin;
const float ENDS = 0.98;

/** Distance to an ellipse, good enough near its line. */
float oval(vec2 p, vec2 r) {
  float g = length(p / r);
  return abs(g - 1.0) * g / max(length(p / (r * r)), 0.001);
}

void main() {
  vec2 uv = (gl_FragCoord.xy - uSize * 0.5) / uUnit;
  float px = 1.0 / uUnit;
  float plain = smoothstep(0.35, 0.95, uAt);
  float x = mix(-ENDS, ENDS, uAt);
  vec2 p = uv - vec2(x, 0.0);
  float r = length(p);
  float R = mix(0.43, 0.215, plain), Q = mix(0.74, 0.42, plain);
  vec4 o = vec4(0.0);

  // The line it rolls on, and the empty place at the other end.
  float inside = min(smoothstep(-ENDS + 0.44, -ENDS + 0.6, uv.x), 1.0 - smoothstep(ENDS - 0.6, ENDS - 0.44, uv.x)) * smoothstep(R + 0.06, R + 0.3, r);
  float path = smoothstep(px * 1.1, 0.0, abs(uv.y) - 0.004) * inside;
  o = shine(o, mix(LINE, PAPER, 0.5), path * 0.34);
  // It lights up behind the moon as it rolls, and ahead of it when someone is about to press.
  float ahead = fract(uTime * 0.9) * 2.0 * ENDS, run = uAt < 0.5 ? uv.x + ENDS : ENDS - uv.x;
  float pulse = exp(-max(ahead - run, 0.0) * 5.0) * step(run, ahead) * uLure + uMove * 0.9;
  o = shine(o, WHITE, path * pulse);
  o = shine(o, LINE, exp(-abs(uv.y) * 16.0) * inside * pulse * 0.5);
  float open = 1.0 - smoothstep(0.35, 0.8, uAt), shut = smoothstep(0.2, 0.65, uAt);
  float ring1 = smoothstep(px * 1.2, 0.0, abs(length(uv - vec2(ENDS, 0.0)) - 0.42) - 0.012);
  o = shine(o, PAPER, ring1 * open * (0.4 + uLure * 0.4));
  vec2 back = turn(0.42) * (uv + vec2(ENDS, 0.0));
  float ring0 = max(smoothstep(px * 1.2, 0.0, oval(back, vec2(0.66, 0.2)) - 0.01) * smoothstep(0.3, 0.33, length(uv + vec2(ENDS, 0.0))), smoothstep(px * 1.2, 0.0, abs(length(uv + vec2(ENDS, 0.0)) - 0.33) - 0.01));
  o = shine(o, mix(LINE, PAPER, 0.6), ring0 * shut * (0.4 + uLure * 0.4));

  // The orbit: tilted in space for Magic, facing the viewer for Classic.
  float tilt = mix(0.27 + uMouse.y * 0.1, 1.0, plain);
  vec2 q = turn(mix(0.42 + uMouse.x * 0.14, 0.0, plain)) * p;
  float d = oval(q, vec2(Q, Q * tilt));
  float angle = atan(q.y / tilt, q.x) / 6.2832;
  // A light travels round it, with a long tail.
  float tail = pow(fract(angle - uSpin * 0.22), 3.0) * smoothstep(1.0, 0.985, fract(angle - uSpin * 0.22));
  float strong = mix(0.3 + tail * 1.1 + uMove * 0.6 + uLure * 0.25, 1.0, plain);
  float thin = mix(0.012 + tail * 0.018, 0.026, plain);
  float band = smoothstep(px * 1.1, 0.0, d - thin);
  float halo = exp(-d * 15.0) * (1.0 - plain) * strong * 0.42;
  vec3 ringColor = mix(mix(LINE, WHITE, clamp(tail * 1.5 + 0.2, 0.0, 1.0)), PAPER, plain);
  float front = mix(smoothstep(0.02, -0.02, q.y), 1.0, plain);
  o = shine(o, LINE, halo * (1.0 - front));
  o = over(o, ringColor, band * strong * (1.0 - front));

  // The moon.
  float cover = smoothstep(px * 0.7, -px * 0.7, r - R);
  o = shine(o, LINE, exp(-max(r - R, 0.0) * 6.5) * (0.13 + uLure * 0.12 + uMove * 0.2) * (1.0 - plain));
  if (cover > 0.0) {
    vec3 n = vec3(p, sqrt(max(R * R - r * r, 0.0))) / R;
    vec3 m = n;
    m.yz *= turn(0.35);
    m.xz *= turn(uSpin * 0.3 + uAt * 4.4);
    // Plates: every spot belongs to the nearest of these points, and the cracks run in between.
    vec3 at = m * 1.42 + 4.3 + (noise(m * 5.0) - 0.5) * 0.16, cell = floor(at), own = vec3(0.0);
    float a = 9.0, b = 9.0;
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) for (int k = -1; k <= 1; k++) {
      vec3 c = cell + vec3(i, j, k);
      vec3 to = c + 0.15 + 0.7 * vec3(hash(c + 1.3), hash(c + 7.7), hash(c + 13.1)) - at;
      float e = dot(to, to);
      if (e < a) { b = a; a = e; own = c; } else if (e < b) b = e;
    }
    float gap = sqrt(b) - sqrt(a);
    float wide = 0.022 + uLure * 0.04 + uMove * 0.07;
    float soft = px / R * 1.6;
    float crack = 1.0 - smoothstep(wide, wide + soft, gap);
    // Every plate leans its own way, and has a worn edge.
    vec3 lean = normalize(n + (vec3(hash(own + 3.1), hash(own + 5.9), hash(own + 9.7)) - 0.5) * 0.75);
    float grain = noise(m * 9.0) * 0.6 + noise(m * 21.0) * 0.4;
    vec3 stone = vec3(0.075, 0.085, 0.115) * (0.45 + grain);
    vec3 lamp = normalize(vec3(-0.55 + uMouse.x * 0.7, 0.62 + uMouse.y * 0.5, 0.62));
    float lit = max(dot(lean, lamp), 0.0);
    vec3 c = stone * (0.35 + lit * lit * vec3(4.2, 5.4, 7.6));
    c += vec3(0.5, 0.72, 1.0) * pow(max(dot(lean, normalize(lamp + vec3(0.0, 0.0, 1.0))), 0.0), 22.0) * 0.55 * grain;
    c += LINE * smoothstep(wide + 0.16, wide, gap) * lit * 0.35;
    // The orbit lights the edge of the stone.
    c += mix(LINE, WHITE, 0.25) * pow(1.0 - n.z, 2.6) * (0.35 + 0.75 * max(dot(n, normalize(vec3(0.7, -0.5, 0.1))), 0.0));
    // Lava below. It moves, and turns to white light when the moon is about to go.
    float melt = noise(m * 3.4 + vec3(0.0, uTime * 0.35, uTime * 0.2));
    vec3 lava = mix(vec3(0.62, 0.02, 0.012), vec3(1.0, 0.27, 0.06), smoothstep(0.35, 0.8, melt)) * (0.45 + 0.6 * melt);
    lava = mix(lava, mix(LINE, WHITE, 0.7) * 1.15, clamp(uMove * 1.3, 0.0, 1.0));
    c = mix(c, lava, crack * smoothstep(0.02, 0.35, n.z));
    o = over(o, mix(c, PAPER, plain), cover);
  }
  o = shine(o, LINE, halo * front);
  o = over(o, ringColor, band * strong * front);
  gl_FragColor = vec4(min(o.rgb, 1.0), clamp(o.a, 0.0, 1.0));
}`

const basalt = /* glsl */ `
uniform float uOn;
uniform float uLevel;
uniform float uSpin;
uniform float uTall[3];

const float WIDE = 0.24;
/** They stand in a row, like the bars of an equalizer. */
vec2 place(int i) { return vec2((float(i) - 1.0) * 0.6, 0.0); }
float hex(vec2 p) { p = abs(p); return max(p.x * 0.5 + p.y * 0.8660254, p.x); }

/** Distance, then the height of the top, then which column. */
vec3 map(vec3 p) {
  vec3 best = vec3(9.0, 0.0, 0.0);
  for (int i = 0; i < 3; i++) {
    vec2 q = p.xz - place(i);
    float top = uTall[i] - 0.6;
    vec2 d = vec2(hex(q) - WIDE + 0.02, p.y - top + 0.02);
    // Endless below: the ground swallows them.
    float s = min(max(d.x, d.y), 0.0) + length(max(d, 0.0)) - 0.02;
    if (s < best.x) best = vec3(s, top, float(i));
  }
  return best;
}

vec4 look(vec2 uv) {
  vec3 ro = vec3(uv - vec2(0.0, 0.1), 4.0), rd = vec3(0.0, 0.0, -1.0);
  // v * turn(a) looks down when a is below 0.
  mat2 down = turn(-0.5 + uMouse.y * 0.12), round_ = turn(uMouse.x * 0.3);
  ro.yz = ro.yz * down; rd.yz = rd.yz * down;
  ro.xz *= round_; rd.xz *= round_;
  float t = 2.0, near = 9.0;
  vec3 h = vec3(0.0);
  bool hit = false;
  for (int i = 0; i < 56; i++) {
    vec3 p = ro + rd * t;
    h = map(p);
    near = min(near, h.x);
    if (h.x < 0.004) { hit = true; break; }
    t += h.x * 0.9;
    if (t > 7.0) break;
  }
  if (!hit) return vec4(0.0);
  vec3 p = ro + rd * t;
  // Below the ground there is nothing.
  float ground = smoothstep(-0.98, -0.74, p.y);
  vec2 e = vec2(0.004, 0.0);
  vec3 n = normalize(vec3(map(p + e.xyy).x - map(p - e.xyy).x, map(p + e.yxy).x - map(p - e.yxy).x, map(p + e.yyx).x - map(p - e.yyx).x));
  vec2 q = p.xz - place(int(h.z + 0.5));
  float below = h.y - p.y, up = smoothstep(0.5, 0.9, n.y);
  float grain = noise(p * 7.0 + h.z * 9.0) * 0.6 + noise(p * 19.0) * 0.4;
  vec3 stone = vec3(0.07, 0.08, 0.108) * (0.5 + grain);
  vec3 lamp = vec3(-0.45, 0.75, 0.5);
  lamp.xz *= round_;
  float lit = max(dot(n, normalize(lamp)), 0.0);
  vec3 c = stone * (0.35 + lit * vec3(2.6, 3.4, 5.0));
  // How high it stands decides how much light it has: blue first, white when it is loud.
  float full = clamp((h.y + 0.5) * 0.95, 0.0, 1.0);
  vec3 light = mix(LINE, WHITE, 0.15 + full * 0.65);
  // A line of light around the top, and light that runs down its sides.
  float rim = smoothstep(WIDE - 0.075, WIDE - 0.04, hex(q)) * smoothstep(0.07, 0.03, below);
  c += light * (rim * (0.5 + full) + up * (0.12 + full * 0.45)) * uOn;
  c += light * (1.0 - up) * exp(-below * 3.6) * (0.14 + full * 0.5) * uOn;
  // Lava at the foot, in the gaps.
  float melt = noise(vec3(p.x * 3.0, p.y * 2.0 - uTime * 0.5, p.z * 3.0));
  c += mix(vec3(0.75, 0.03, 0.015), vec3(1.0, 0.3, 0.07), melt) * (1.0 - up) * smoothstep(-0.5, -0.8, p.y) * (0.25 + melt * 0.6 + uLevel * 0.6) * uOn;
  // Muted: cold stone with a pale edge.
  c += PAPER * rim * 0.5 * (1.0 - uOn);
  return vec4(min(c, 1.0) * ground, ground);
}

void main() {
  vec2 uv = (gl_FragCoord.xy - uSize * 0.5) / uUnit;
  float px = 0.25 / uUnit;
  vec4 o = (look(uv + vec2(px, px * 0.4)) + look(uv + vec2(-px * 0.4, px)) + look(uv + vec2(-px, -px * 0.4)) + look(uv + vec2(px * 0.4, -px))) * 0.25;
  float haze = exp(-dot(uv * vec2(1.0, 1.25), uv * vec2(1.0, 1.25)) * 2.0) * (0.12 + uLevel * 0.4) * uOn;
  gl_FragColor = o + vec4(LINE * haze, haze * 0.6) * (1.0 - o.a);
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
    moon,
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
    basalt,
    0.36,
    (dt, still) => {
      const goal = quiet ? 0 : 1
      // They push up, and overshoot a little.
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
        // At rest they breathe, one after the other. With sound each follows its own pitch.
        const rest = 0.32 + 0.16 * Math.sin(s.spin * 1.6 + i * 1.3) + [0.06, 0.34, 0.16][i]
        const goal = still ? rest : Math.max(rest, heard[i] * 1.3)
        s.tall[i] = tall + (goal - tall) * Math.min(dt * (goal > tall ? 24 : 5), 1)
        numbers[`uTall[${i}]`] = 0.04 + s.tall[i] * s.on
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
