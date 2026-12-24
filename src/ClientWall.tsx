import { useEffect, useRef, type CSSProperties } from 'react'
import { CLIENT_LOGOS, pictureUrl } from './content'
import { posters, scroll } from './journey'

// The clients: six posters slam shut over the whole screen. Each is a moving
// artwork about what the company does, drawn live, and each is a link. The one
// under the mouse opens up and pushes the others aside.

/** How far the cuts between the posters lean, as a share of the height. */
const SLANT = 0.16

const vertex = `attribute vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }`
const fragment = /* glsl */ `
precision highp float;
uniform vec2 uSize;
uniform float uTime;
uniform float uEdge[7];
uniform float uHover[6];
uniform float uCome[6];
uniform float uGo[6];
uniform vec2 uMouse;
uniform float uTall;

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
  vec2 r = p - vec2(0.13, 0.3);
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
    vec2 s = p - vec2(0.115, 0.3);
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

void main() {
  vec2 px = gl_FragCoord.xy / uSize;
  // On upright screens the posters are bands from top to bottom.
  float aspect = uTall > 0.5 ? uSize.y / uSize.x : uSize.x / uSize.y;
  vec2 uv = uTall > 0.5 ? vec2(1.0 - px.y, px.x) : px;
  float lean = ${SLANT.toFixed(3)} * (0.5 - uv.y) / aspect;
  float x = uv.x + lean;
  int k = 5;
  float left = uEdge[5], right = uEdge[6], hover = 0.0, come = 0.0, go = 0.0;
  for (int i = 5; i >= 0; i--) {
    if (x < uEdge[i + 1] || i == 5) { k = i; left = uEdge[i]; right = uEdge[i + 1]; hover = uHover[i]; come = uCome[i]; go = uGo[i]; }
  }
  // Every other one falls from above, the rest shoot up from below.
  float side = mod(float(k), 2.0) < 0.5 ? 1.0 : -1.0;
  float shift = (1.0 - come) * side - go * side;
  float y = uv.y - shift;
  if (y < 0.0 || y > 1.0) { gl_FragColor = vec4(0.0); return; }

  vec2 p = vec2((x - (left + right) * 0.5) * aspect, y - 0.5);
  if (uTall > 0.5) p = vec2((px.x - 0.5) / aspect * 1.6, (0.5 - (x - left) / (right - left)) * (right - left) * 1.6);
  // The artwork leans in with the poster, and grows a little when it opens.
  p *= 1.0 - 0.13 * hover;
  vec2 m = px - uMouse;
  m.x *= uSize.x / uSize.y;
  p += m * exp(-dot(m, m) * 26.0) * 0.16 * hover;

  vec3 c;
  if (k == 0) c = folds(p, hover);
  else if (k == 1) c = denim(p, hover);
  else if (k == 2) c = current(p, hover);
  else if (k == 3) c = rails(p, hover);
  else if (k == 4) c = capsules(p, hover);
  else c = blocks(p, hover);

  // A calm, darker middle for the logo. The poster that is open shows more of its art.
  float mid = uTall > 0.5 ? exp(-pow((px.x - 0.5) * 2.7, 2.0)) : exp(-pow(p.y * 4.6, 2.0));
  c *= mix(0.92, 1.08, hover) * (1.0 - mid * mix(0.74, 0.62, hover));

  // Shadow from the neighbour, and the line of light in the cuts.
  float unit = uTall > 0.5 ? uSize.y : uSize.x;
  float d0 = (x - left) * unit, d1 = (right - x) * unit;
  if (k > 0) c *= 0.35 + 0.65 * smoothstep(0.0, 46.0, d0);
  float slam = smoothstep(0.75, 1.0, come) * (1.0 - smoothstep(0.0, 0.2, go));
  float cut = (k > 0 ? smoothstep(2.6, 1.2, d0) : 0.0) + (k < 5 ? smoothstep(2.6, 1.2, d1) : 0.0);
  float run = pow(0.5 + 0.5 * sin(uv.y * 5.0 - uTime * 1.3 + float(k) * 1.1), 8.0);
  c = mix(c, vec3(0.3, 0.8, 1.0) * (0.35 + 1.1 * run), clamp(cut, 0.0, 1.0) * slam);
  c += (hash(gl_FragCoord.xy + fract(uTime)) - 0.5) * 0.035;
  gl_FragColor = vec4(c, 1.0);
}`

const ease = (t: number) => 1 - (1 - t) ** 3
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
    const places = { size: at('uSize'), time: at('uTime'), edge: at('uEdge'), hover: at('uHover'), come: at('uCome'), go: at('uGo'), mouse: at('uMouse'), tall: at('uTall') }

    const items = [...list.current!.children] as HTMLElement[]
    const widths = items.map(() => 1)
    const hover = items.map(() => 0)
    const mouse = [0.5, 0.5]
    let chosen = -1
    let covered = false
    let last = performance.now()
    let time = 8
    let frame = 0

    const pick = (event: Event) => {
      chosen = event.type === 'pointerleave' || event.type === 'focusout' ? -1 : items.findIndex((item) => item.contains(event.target as Node))
    }
    const wall = list.current!
    const onMove = (event: PointerEvent) => {
      mouse[0] = event.clientX / innerWidth
      mouse[1] = 1 - event.clientY / innerHeight
      if (event.pointerType === 'mouse') pick(event)
    }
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
      if (!seen) return
      if (!still) time += dt

      const scale = Math.min(devicePixelRatio, innerWidth > 1800 ? 1 : 1.5)
      const [w, h] = [Math.round(innerWidth * scale), Math.round(innerHeight * scale)]
      if (surface.width !== w || surface.height !== h) {
        surface.width = w
        surface.height = h
        gl.viewport(0, 0, w, h)
      }
      const tall = innerWidth < innerHeight
      const comes = items.map((_, i) => ease(clamp(come * 1.9 - i * 0.18)))
      const goes = items.map((_, i) => clamp(go * 1.9 - (5 - i) * 0.18) ** 2)
      const quick = still ? 1 : 1 - Math.exp(-7 * dt)
      items.forEach((_, i) => {
        widths[i] += ((chosen < 0 ? 1 : chosen === i ? 2.3 : 0.74) - widths[i]) * quick
        hover[i] += ((chosen === i ? 1 : 0) - hover[i]) * quick
      })
      const total = widths.reduce((sum, n) => sum + n, 0)
      const edges = [0]
      widths.forEach((n) => edges.push(edges.at(-1)! + n / total))
      // The outer cuts lie outside the screen.
      const reach = tall ? innerHeight : innerWidth
      const across = tall ? innerWidth : innerHeight
      const lean = (SLANT * across) / 2 / reach
      items.forEach((item, i) => {
        const [a, b] = [edges[i], edges[i + 1]]
        // The clickable shape is the poster itself, slanted sides included.
        const l0 = (i ? a - lean : 0) * 100
        const l1 = (i ? a + lean : 0) * 100
        const r0 = (i < 5 ? b - lean : 1) * 100
        const r1 = (i < 5 ? b + lean : 1) * 100
        item.style.clipPath = tall ? `polygon(0 ${l0}%, 100% ${l1}%, 100% ${r1}%, 0 ${r0}%)` : `polygon(${l1}% 0, ${r1}% 0, ${r0}% 100%, ${l0}% 100%)`
        const side = i % 2 ? -1 : 1
        const shift = ((1 - comes[i]) * -side + goes[i] * side) * 100
        item.style.transform = `translate${tall ? 'X' : 'Y'}(${tall ? -shift : shift}%)`
        item.style.setProperty('--mid', `${((a + b) / 2) * 100}%`)
        item.style.setProperty('--wide', `${(b - a) * reach}px`)
        item.style.setProperty('--open', String(hover[i]))
      })
      gl.uniform2f(places.size, w, h)
      gl.uniform1f(places.time, time)
      gl.uniform1fv(places.edge, edges)
      gl.uniform1fv(places.hover, hover)
      gl.uniform1fv(places.come, comes)
      gl.uniform1fv(places.go, goes)
      gl.uniform2f(places.mouse, mouse[0], mouse[1])
      gl.uniform1f(places.tall, tall ? 1 : 0)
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
