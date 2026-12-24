import { useEffect, useRef, type CSSProperties } from 'react'
import { CLIENT_LOGOS, pictureUrl } from './content'
import { posters, scroll } from './journey'

// The clients: a dark, quiet page with six thin lines of light, one for each company.
// - Every line moves in the rhythm of what that company does: stitches, a current,
//   a passing train, a heartbeat.
// - One line at a time opens like an eye and shows a moving picture of that field.
//   They take turns, until the mouse chooses one.
// - On the way in, the screen closes to a single line, and that line splits into six.
//   On the way out it goes the other way round.

/** How long a picture stays open by itself, in seconds. */
const TURN = 3.6

const vertex = `attribute vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }`
const fragment = /* glsl */ `
precision highp float;
uniform vec2 uSize;
uniform float uTime;
uniform float uRow[6];
uniform float uHalf[6];
uniform float uOpen[6];
uniform vec2 uSpan;
uniform float uLid;
uniform float uSplit;
uniform float uUnit;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

// HCLTech: folded light, for a company that builds digital things.
vec3 folds(vec2 p, float h) {
  float t = uTime * (0.25 + h * 0.25);
  p *= turn(0.5);
  float w = p.x * 3.4 + 0.7 * sin(p.y * 2.2 + t) + 0.35 * sin(p.y * 5.1 - t * 1.4);
  float f = fract(w), id = floor(w);
  float light = pow(f, 1.6);
  vec3 a = mix(vec3(0.16, 0.05, 0.75), vec3(0.02, 0.25, 0.95), 0.5 + 0.5 * sin(id * 1.7 + p.y));
  vec3 b = mix(vec3(0.75, 0.3, 1.0), vec3(0.3, 0.85, 1.0), 0.5 + 0.5 * sin(id * 2.3 + t));
  vec3 c = mix(a * 0.25, b, light);
  return c + vec3(0.6, 0.7, 1.0) * smoothstep(0.96, 1.0, f) * 0.5;
}

// Gap: denim, sewn with orange thread while you watch.
vec3 denim(vec2 p, float h) {
  vec2 q = p * 95.0;
  float twill = sin((q.x + q.y * 1.7) * 1.6) * 0.5 + 0.5;
  float weave = twill * 0.55 + 0.25 * noise(q * vec2(0.35, 2.2)) + 0.25 * noise(q * vec2(2.2, 0.35));
  float worn = noise(p * 2.3 + 4.0) * 0.6 + noise(p * 6.0) * 0.4;
  vec3 c = mix(vec3(0.015, 0.05, 0.16), vec3(0.16, 0.32, 0.6), weave * (0.35 + worn * 0.9));
  // Two seams with a fold between them.
  float bend = p.x * 0.9 + 0.22 * sin(p.y * 2.4 + 0.6);
  for (int i = 0; i < 2; i++) {
    float d = bend - (i == 0 ? -0.16 : -0.09);
    float along = p.y * 15.0 - uTime * (0.35 + h * 2.2);
    float stitch = smoothstep(0.42, 0.34, abs(fract(along) - 0.5));
    float thread = smoothstep(0.012, 0.007, abs(d + 0.004 * sin(along * 6.283)));
    c *= 1.0 - 0.6 * smoothstep(0.03, 0.0, abs(d + 0.006));
    c = mix(c, vec3(1.0, 0.45, 0.08) * (0.75 + 0.35 * sin(along * 30.0 + d * 700.0)), thread * stitch);
  }
  float fold = bend + 0.02;
  c *= 1.0 - 0.55 * smoothstep(0.05, 0.0, abs(fold)) + 0.3 * smoothstep(0.04, 0.0, abs(fold - 0.035));
  // A copper rivet.
  vec2 r = p - vec2(-0.09, 0.5);
  float d = length(r);
  vec3 copper = vec3(0.95, 0.48, 0.22) * (0.55 + 0.6 * smoothstep(0.05, -0.04, r.x - r.y)) * (0.8 + 0.4 * smoothstep(0.012, 0.016, abs(d - 0.022)));
  c *= 1.0 - 0.6 * smoothstep(0.075, 0.045, d);
  return mix(c, copper, smoothstep(0.045, 0.042, d));
}

// PGE: alternating current, wave upon wave.
vec3 current(vec2 p, float h) {
  vec3 c = mix(vec3(0.0, 0.14, 0.22), vec3(0.0, 0.42, 0.48), p.y + 0.5);
  float t = uTime * (1.1 + h * 1.6);
  for (int i = 0; i < 15; i++) {
    float k = float(i) / 14.0;
    float y = (k - 0.5) * 1.15;
    float amp = 0.055 * (1.0 + h) * (0.35 + 0.65 * sin(k * 3.1416)) * (0.6 + 0.4 * sin(t * 0.6 + k * 5.0));
    float wave = y + amp * sin(p.x * 13.0 + t * 2.0 + k * 7.0) + amp * 0.35 * sin(p.x * 31.0 - t * 3.0 + k * 3.0);
    float d = abs(p.y - wave);
    float live = smoothstep(0.6, 1.0, sin(p.x * 3.0 - t * 1.6 + k * 11.0));
    vec3 ink = mix(vec3(0.16, 0.82, 0.8), vec3(1.0, 0.82, 0.12), live);
    c = mix(c, ink, smoothstep(0.0065, 0.004, d) * (0.65 + 0.35 * live));
    c += vec3(1.0, 0.7, 0.1) * exp(-d * 70.0) * live * 0.5;
  }
  return c;
}

// Norfolk Southern: the track ahead, at night, seen from the cab.
vec3 rails(vec2 p, float h) {
  float horizon = 0.17;
  float below = horizon - p.y;
  if (below < 0.0) {
    vec3 sky = mix(vec3(0.2, 0.2, 0.21), vec3(0.015), smoothstep(0.0, 0.36, -below));
    // A signal beside the line.
    vec2 s = p - vec2(0.36, 0.215);
    sky = mix(sky, vec3(0.004), smoothstep(0.033, 0.031, max(abs(s.x), abs(s.y + 0.008) * 0.55)) + smoothstep(0.004, 0.003, abs(s.x)) * step(s.y, -0.05));
    float red = length(s - vec2(0.0, 0.018));
    return sky + vec3(1.0, 0.06, 0.03) * (smoothstep(0.017, 0.013, red) * 1.2 + exp(-red * 22.0) * 0.55);
  }
  float z = 0.9 / (below + 0.02);
  float x = p.x * z * 0.36 + 0.1 * sin(z * 0.35 + uTime * 0.3);
  float run = z * 2.0 + uTime * (2.2 + h * 5.0);
  float fade = exp(-z * 0.022);
  float ties = smoothstep(0.32, 0.26, abs(fract(run) - 0.5)) * step(abs(x), 0.34);
  vec3 c = vec3(0.05) + vec3(0.1) * noise(vec2(x * 14.0, run * 7.0));
  c = mix(c, vec3(0.8), ties);
  float rail = abs(abs(x) - 0.22);
  c = mix(c, vec3(0.0), smoothstep(0.05, 0.03, rail));
  c = mix(c, vec3(1.0), smoothstep(0.024, 0.014, rail));
  return mix(vec3(0.2, 0.2, 0.21), c, fade);
}

// apoBank: the bank of doctors and pharmacists. Capsules, turning in step.
vec3 capsules(vec2 p, float h) {
  vec3 c = vec3(0.0, 0.19, 0.27);
  vec2 q = p * 5.6;
  q.y += uTime * 0.12;
  float row = floor(q.y);
  q.x += mod(row, 2.0) * 0.5;
  vec2 cell = vec2(floor(q.x), row);
  vec2 l = fract(q) - 0.5;
  float a = uTime * (0.35 + h * 1.4) + (cell.x + cell.y) * 0.55;
  vec2 s = turn(-0.35) * (l + 0.05);
  c = mix(c, vec3(0.0, 0.09, 0.14), smoothstep(0.24, 0.1, length(l + vec2(-0.04, 0.07))) * 0.8);
  l *= turn(a);
  float d = length(vec2(l.x, max(abs(l.y) - 0.17, 0.0))) - 0.13;
  float shade = sqrt(max(0.0, 1.0 - pow(min(abs(l.x) / 0.13, 1.0), 2.0)));
  vec3 top = hash(cell) > 0.72 ? vec3(1.0, 0.42, 0.3) : vec3(0.05, 0.72, 0.66);
  vec3 pill = mix(vec3(0.93, 0.97, 0.95), top, step(0.0, l.y)) * (0.35 + 0.75 * shade);
  pill += smoothstep(0.035, 0.0, abs(l.x - 0.05)) * smoothstep(0.2, 0.12, abs(l.y)) * 0.45;
  pill *= 1.0 - 0.35 * smoothstep(0.014, 0.006, abs(l.y));
  return mix(c, pill, smoothstep(0.008, -0.008, d));
}

// George Brown College: blocks that build themselves, for research and learning.
vec3 blocks(vec2 p, float h) {
  vec2 q = p * 5.2;
  vec2 r = vec2(1.0, 1.7320508), hf = r * 0.5;
  vec2 a = mod(q, r) - hf, b = mod(q - hf, r) - hf;
  vec2 g = dot(a, a) < dot(b, b) ? a : b;
  // Rounded, or tiny errors would give the pixels of one block different colours.
  vec2 id = floor((q - g) * 4.0 + 0.5) * 0.25;
  float up = 0.5 + 0.5 * sin(uTime * (0.7 + h * 1.5) + id.x * 1.3 + id.y * 0.9);
  float ang = atan(g.x, g.y);
  // Three faces of a cube. They fill with colour one after another.
  float face = abs(ang) > 2.0944 ? 0.0 : ang > 0.0 ? 1.0 : 2.0;
  face = g.y > abs(g.x) * 0.57735 ? 0.0 : g.x > 0.0 ? 1.0 : 2.0;
  bool warm = hash(id + 0.5) > 0.55;
  vec3 base = warm ? vec3(1.0, 0.36, 0.05) : vec3(0.05, 0.2, 0.62);
  float light = face < 0.5 ? 1.15 : face < 1.5 ? 0.62 : 0.32;
  vec3 c = base * light;
  c = mix(c, vec3(1.0, 0.93, 0.84) * light, step(0.86, hash(id * 1.7)));
  float inner = max(abs(g.x) * 1.1547, abs(g.x) * 0.57735 + abs(g.y)) / 0.57735;
  float size = mix(0.5, 1.0, smoothstep(0.15, 0.7, up));
  return mix(vec3(0.02, 0.05, 0.17), c, smoothstep(size, size - 0.03, inner));
}

// The lines at rest: x runs along the line, in heights of the screen.
vec3 thread(int k, float x) {
  float t = uTime;
  if (k == 0) {
    // Bits.
    float bit = floor(x * 42.0 - t * 5.0);
    return mix(vec3(0.42, 0.25, 1.0), vec3(0.35, 0.8, 1.0), hash(vec2(bit, 3.0))) * (0.16 + step(0.5, hash(vec2(bit, 1.0))));
  }
  if (k == 1) {
    // A running stitch.
    float s = fract(x * 30.0 - t * 0.9);
    return vec3(1.0, 0.5, 0.16) * (0.1 + smoothstep(0.0, 0.08, s) * smoothstep(0.66, 0.58, s));
  }
  if (k == 2) {
    // Alternating current.
    float a = 0.5 + 0.5 * sin(x * 24.0 - t * 5.0);
    return mix(vec3(0.05, 0.6, 0.62), vec3(1.0, 0.84, 0.22), a * a) * (0.35 + 0.75 * a * a);
  }
  if (k == 3) {
    // A train goes by, wagon after wagon.
    float d = mod(t * 0.55, 3.4) - 0.5 - x;
    float train = step(0.0, d) * step(d, 0.6) * smoothstep(0.0, 0.08, fract(d * 10.0)) * smoothstep(1.0, 0.92, fract(d * 10.0));
    return vec3(0.34) + vec3(0.85, 0.82, 0.76) * train + vec3(1.0, 0.85, 0.55) * exp(-abs(d) * 26.0) * 1.3;
  }
  if (k == 4) {
    // A heartbeat, travelling.
    float d = fract(x * 1.1 - t * 0.55);
    float beat = exp(-pow((d - 0.5) * 34.0, 2.0)) + 0.55 * exp(-pow((d - 0.41) * 34.0, 2.0));
    return mix(vec3(0.04, 0.5, 0.48), vec3(0.5, 1.0, 0.92), beat) * (0.55 + beat);
  }
  // Blocks that fill up, one by one.
  float block = floor(x * 17.0), f = fract(x * 17.0);
  float full = smoothstep(0.35, 0.65, 0.5 + 0.5 * sin(t * 0.9 - block * 0.75));
  vec3 c = hash(vec2(block, 7.0)) > 0.5 ? vec3(1.0, 0.45, 0.12) : hash(vec2(block, 2.0)) > 0.6 ? vec3(1.0, 0.93, 0.84) : vec3(0.22, 0.42, 1.0);
  return c * (0.14 + full) * smoothstep(0.0, 0.05, f) * smoothstep(0.86, 0.8, f);
}

vec3 glow(int k) {
  if (k == 0) return vec3(0.35, 0.4, 1.0);
  if (k == 1) return vec3(0.8, 0.4, 0.15);
  if (k == 2) return vec3(0.4, 0.7, 0.45);
  if (k == 3) return vec3(0.5);
  if (k == 4) return vec3(0.1, 0.75, 0.7);
  return vec3(0.6, 0.45, 0.55);
}

vec3 picture(int k, vec2 p, float h) {
  if (k == 0) return folds(p * 0.9, 0.2);
  // The seams run along the line.
  if (k == 1) return denim(vec2(p.y * 0.9 - 0.125, p.x * 0.9), 0.1);
  if (k == 2) return current(p * vec2(0.8, 1.5), 0.0);
  if (k == 3) return rails(p * vec2(0.95, 1.35) + vec2(0.0, 0.095), 0.15);
  if (k == 4) return capsules(p, 0.1);
  return blocks(p, 0.2);
}

void main() {
  vec2 px = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y);
  // Two dark lids close over the page. Between them it is still visible.
  float middle = abs(px.y - uSize.y * 0.5);
  float slit = (1.0 - uLid) * uSize.y * 0.5;
  if (middle < slit) {
    float rim = exp(-(slit - middle) / (5.0 * uUnit)) * smoothstep(0.0, 0.4, uLid);
    gl_FragColor = vec4(vec3(0.7, 0.85, 1.0) * rim, rim);
    return;
  }
  vec3 c = vec3(0.010, 0.012, 0.026);
  float wide = (uSpan.y - uSpan.x) * 0.5, mid = (uSpan.x + uSpan.y) * 0.5;
  for (int k = 0; k < 6; k++) {
    float hf = uHalf[k];
    vec2 d = vec2(px.x - mid, px.y - uRow[k]);
    float r = min(hf, 16.0 * uUnit);
    vec2 q = abs(d) - vec2(wide, hf) + r;
    float edge = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
    float x = (px.x - uSpan.x) / uSize.y;
    float open = uOpen[k];
    // The line lights the dark around it.
    if (edge > 0.0 && edge < 90.0 * uUnit) c += glow(k) * exp(-edge / ((5.0 + 20.0 * open) * uUnit)) * mix(0.10, 0.05, open) * uSplit;
    if (edge < 1.0) {
      vec3 line = mix(vec3(0.85, 0.93, 1.0), thread(k, x), uSplit);
      vec3 art = line;
      if (open > 0.02) {
        // The picture stands still while the window opens over it.
        art = picture(k, vec2(d.x, -d.y) / uSize.y, open);
        float dark = smoothstep(0.0, 26.0 * uUnit, -edge);
        art *= 0.62 + 0.38 * dark;
        art = mix(line, art, smoothstep(0.02, 0.3, open));
      }
      art += (hash(gl_FragCoord.xy + fract(uTime)) - 0.5) * 0.03 * open;
      c = mix(c, art, clamp(0.5 - edge, 0.0, 1.0));
    }
  }
  gl_FragColor = vec4(c, 1.0);
}`

const ease = (t: number) => t * t * (3 - 2 * t)
const clamp = (n: number, low = 0, high = 1) => Math.min(Math.max(n, low), high)

export function ClientWall({ still, onCovered }: { still: boolean; onCovered: (covered: boolean) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const list = useRef<HTMLUListElement>(null)

  useEffect(() => {
    const surface = canvas.current!
    const gl = surface.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true })
    if (!gl) return
    const program = gl.createProgram()!
    for (const [kind, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(kind)!
      gl.shaderSource(shader, code)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(shader))
      gl.attachShader(program, shader)
    }
    gl.linkProgram(program)
    gl.useProgram(program)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const spot = gl.getAttribLocation(program, 'a')
    gl.enableVertexAttribArray(spot)
    gl.vertexAttribPointer(spot, 2, gl.FLOAT, false, 0, 0)
    const at = (name: string) => gl.getUniformLocation(program, name)
    const places = { size: at('uSize'), time: at('uTime'), row: at('uRow'), half: at('uHalf'), open: at('uOpen'), span: at('uSpan'), lid: at('uLid'), split: at('uSplit'), unit: at('uUnit') }

    const items = [...list.current!.children] as HTMLElement[]
    const open = items.map(() => 0)
    let chosen = -1
    let turn = 0
    let since = 0
    let covered = false
    let last = performance.now()
    let time = 8
    let frame = 0

    const pick = (event: Event) => {
      const left = event.type === 'pointerleave' || event.type === 'focusout'
      // When the mouse leaves, the last one stays open for a full turn.
      if (left && chosen >= 0) [turn, since] = [chosen, 0]
      chosen = left ? -1 : items.findIndex((item) => item.contains(event.target as Node))
    }
    const wall = list.current!
    const onMove = (event: PointerEvent) => event.pointerType === 'mouse' && pick(event)
    wall.addEventListener('pointermove', onMove)
    wall.addEventListener('pointerleave', pick)
    wall.addEventListener('focusin', pick)
    wall.addEventListener('focusout', pick)

    const draw = (now: number) => {
      frame = requestAnimationFrame(draw)
      const dt = Math.min((now - last) / 1000, 0.05)
      last = now
      let [come, go] = posters(scroll.u)
      if (still) [come, go] = [scroll.u >= 8 && scroll.u < 9 ? 1 : 0, 0]
      const seen = come > 0 && go < 1
      surface.style.visibility = seen ? 'visible' : 'hidden'
      wall.style.visibility = seen ? 'visible' : 'hidden'
      const full = come >= 1 && go <= 0
      if (full !== covered) onCovered((covered = full))
      if (!seen) {
        turn = since = 0
        open.fill(0)
        return
      }
      if (!still) time += dt

      // First the lids, then the split. On the way out the other way round.
      const lid = ease(clamp(come / 0.5)) * (1 - ease(clamp((go - 0.5) / 0.5)))
      const split = ease(clamp((come - 0.5) / 0.5)) * (1 - ease(clamp(go / 0.5)))
      if (split > 0.98 && !still && (since += dt) > TURN) [turn, since] = [(turn + 1) % items.length, 0]
      const active = chosen >= 0 ? chosen : still ? 0 : turn
      const quick = still ? 1 : 1 - Math.exp(-5.5 * dt)
      open.forEach((n, i) => (open[i] = n + ((active === i && split > 0.9 ? 1 : 0) - n) * quick))

      const scale = Math.min(devicePixelRatio, innerWidth > 1800 ? 1 : 1.5)
      const [w, h] = [Math.round(innerWidth * scale), Math.round(innerHeight * scale)]
      if (surface.width !== w || surface.height !== h) {
        surface.width = w
        surface.height = h
        gl.viewport(0, 0, w, h)
      }
      const narrow = innerWidth < 769
      const top = innerHeight * (narrow ? 0.12 : 0.135)
      const room = innerHeight * (narrow ? 0.82 : 0.8)
      const weights = open.map((n) => 1 + n * (narrow ? 0.9 : 1.9))
      const total = weights.reduce((sum, n) => sum + n, 0)
      const line = list.current!.querySelector('.mark')!.getBoundingClientRect()
      const from = line.right + innerWidth * (narrow ? 0.05 : 0.035)
      const to = innerWidth * (narrow ? 0.9 : 0.885)
      let y = top
      const rows: number[] = []
      const halves: number[] = []
      items.forEach((item, i) => {
        const high = (weights[i] / total) * room
        item.style.top = `${y}px`
        item.style.height = `${high}px`
        item.style.setProperty('--open', String(open[i]))
        item.style.setProperty('--shown', String(ease(clamp((split - 0.35 - i * 0.05) / 0.4))))
        const middle = y + high / 2
        rows.push((innerHeight / 2 + (middle - innerHeight / 2) * split) * scale)
        halves.push((1.25 + (high / 2 - (narrow ? 9 : 14) - 1.25) * open[i]) * scale)
        y += high
      })
      gl.uniform2f(places.size, w, h)
      gl.uniform1f(places.time, time)
      gl.uniform1fv(places.row, rows)
      gl.uniform1fv(places.half, halves)
      gl.uniform1fv(places.open, open)
      gl.uniform2f(places.span, from * split * scale, (innerWidth + (to - innerWidth) * split) * scale)
      gl.uniform1f(places.lid, lid)
      gl.uniform1f(places.split, split)
      gl.uniform1f(places.unit, scale)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    frame = requestAnimationFrame(draw)
    return () => {
      cancelAnimationFrame(frame)
      wall.removeEventListener('pointermove', onMove)
      wall.removeEventListener('pointerleave', pick)
      wall.removeEventListener('focusin', pick)
      wall.removeEventListener('focusout', pick)
      onCovered(false)
    }
  }, [still, onCovered])

  return (
    <>
      <canvas ref={canvas} className="posters" aria-hidden="true" />
      <ul ref={list} className="wall">
        {CLIENT_LOGOS.map((client) => (
          <li key={client.name} style={{ '--ratio': client.ratio, visibility: 'inherit' } as CSSProperties}>
            <a href={client.url} target="_blank" rel="noreferrer" aria-label={`${client.name} (opens in a new tab)`}>
              <span className="mark">
                <img src={pictureUrl('clients', client.logo)} alt="" />
                <span className="visit" aria-hidden="true">
                  {new URL(client.url).hostname.replace('www.', '')}
                  <svg viewBox="0 0 24 24">
                    <path d="M7 17 17 7M9 7h8v8" />
                  </svg>
                </span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </>
  )
}
