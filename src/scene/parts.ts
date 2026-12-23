import { BufferAttribute, BufferGeometry, Color, MathUtils, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, PMREMGenerator, PlaneGeometry, Scene, ShaderMaterial, SphereGeometry, Texture, TorusGeometry, Vector2, type WebGLRenderer } from 'three'

// Solid, glossy interface parts: soft edges, two colours each, lit by a studio of
// their own. Everything in the hero is built from these few shapes.

export const CORAL = '#ff3d2e'
export const AMBER = '#ff9d00'
export const LIME = '#a6e800'
export const MINT = '#00d68f'
export const SKY = '#0a9bff'
export const VIOLET = '#6a35ff'
export const PINK = '#ff2e93'
export const PAPER = '#f4f2ff'

export type Flat = [number, number]
type Spot = [number, number, number]

/** Two colours, from the top of a shape to its bottom. */
function tint(geometry: BufferGeometry, top: string, bottom = top) {
  const position = geometry.getAttribute('position')
  geometry.computeBoundingBox()
  const { min, max } = geometry.boundingBox!
  const a = new Color(top)
  const b = new Color(bottom)
  const mixed = new Color()
  const colors = new Float32Array(position.count * 3)
  for (let i = 0; i < position.count; i++) {
    mixed.copy(b).lerp(a, (position.getY(i) - min.y) / Math.max(max.y - min.y, 0.001))
    colors.set([mixed.r, mixed.g, mixed.b], i * 3)
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3))
  return geometry
}

/**
 * A solid with rounded corners and soft edges. The corners are the middles of the
 * round corners, counter-clockwise. Its back lies at z 0.
 */
export function solid(corners: Flat[], radius: number, depth: number, soft: number, top: string, bottom = top) {
  const bevel = Math.min(soft, radius, depth / 2)
  // The outline: a spot, and which way is out.
  const outline: { x: number; y: number; nx: number; ny: number }[] = []
  const count = corners.length
  const out = (ax: number, ay: number, bx: number, by: number) => new Vector2(by - ay, ax - bx).normalize()
  corners.forEach(([x, y], i) => {
    const [px, py] = corners[(i + count - 1) % count]
    const [qx, qy] = corners[(i + 1) % count]
    const a = out(px, py, x, y)
    const b = out(x, y, qx, qy)
    const turn = Math.atan2(a.x * b.y - a.y * b.x, a.dot(b))
    if (turn < 0) {
      // An inner corner stays sharp.
      const m = a.clone().add(b).divideScalar(1 + a.dot(b))
      outline.push({ x, y, nx: m.x, ny: m.y })
      return
    }
    const steps = Math.max(2, Math.ceil(turn / 0.13))
    const from = Math.atan2(a.y, a.x)
    for (let k = 0; k <= steps; k++) {
      const angle = from + (turn * k) / steps
      outline.push({ x, y, nx: Math.cos(angle), ny: Math.sin(angle) })
    }
  })
  const RINGS = 7
  const rings: { out: number; z: number; flat: number; up: number }[] = []
  for (const side of [-1, 1])
    for (let k = 0; k < RINGS; k++) {
      const angle = ((side < 0 ? k / (RINGS - 1) - 1 : k / (RINGS - 1)) * Math.PI) / 2
      rings.push({ out: radius - bevel + bevel * Math.cos(angle), z: (side < 0 ? bevel : depth - bevel) + bevel * Math.sin(angle), flat: Math.cos(angle), up: Math.sin(angle) })
    }
  const position: number[] = []
  const normal: number[] = []
  const index: number[] = []
  const n = outline.length
  for (const ring of rings)
    for (const o of outline) {
      position.push(o.x + o.nx * ring.out, o.y + o.ny * ring.out, ring.z)
      const l = Math.hypot(o.nx, o.ny) || 1
      normal.push((o.nx / l) * ring.flat, (o.ny / l) * ring.flat, ring.up)
    }
  for (let r = 0; r < rings.length - 1; r++)
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      const a = r * n
      index.push(a + i, a + j, a + n + i, a + j, a + n + j, a + n + i)
    }
  const mx = corners.reduce((sum, [x]) => sum + x, 0) / count
  const my = corners.reduce((sum, [, y]) => sum + y, 0) / count
  for (const front of [0, 1]) {
    const middle = position.length / 3
    position.push(mx, my, front ? depth : 0)
    normal.push(0, 0, front ? 1 : -1)
    const a = front ? (rings.length - 1) * n : 0
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      if (front) index.push(middle, a + i, a + j)
      else index.push(middle, a + j, a + i)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3))
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3))
  geometry.setIndex(index)
  return tint(geometry, top, bottom)
}

/** A plate, a button or a round knob, by its size. */
export function plate(w: number, h: number, radius: number, depth: number, top: string, bottom = top, soft = 0.09) {
  const r = Math.min(radius, w / 2, h / 2)
  // Never quite zero, so a round shape still knows which way its sides face.
  const a = Math.max(w / 2 - r, 0.0005)
  const b = Math.max(h / 2 - r, 0.0005)
  return solid([[-a, -b], [a, -b], [a, b], [-a, b]], r, depth, soft, top, bottom)
}
export const ball = (r: number, top: string, bottom = top) => tint(new SphereGeometry(r, 40, 28), top, bottom)
export const arc = (r: number, tube: number, from: number, length: number, top: string, bottom = top) => tint(new TorusGeometry(r, tube, 22, 72, length).rotateZ(from), top, bottom)

/** Soft boxes around the parts: they give the round highlights and the coloured edges. */
function studio(gl: WebGLRenderer): Texture {
  const scene = new Scene()
  const lamp = (color: string, power: number, at: Spot, size: Flat) => {
    const mesh = new Mesh(new PlaneGeometry(...size), new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power), side: 2 }))
    mesh.position.set(...at)
    mesh.lookAt(0, 0, 0)
    scene.add(mesh)
  }
  scene.background = new Color('#1a1440')
  lamp('#ffffff', 7, [-3, 9, 5], [9, 5])
  lamp('#ffffff', 3.2, [-9, 2, 6], [2.2, 9])
  lamp('#ff5aa8', 5, [10, 1, 1], [4, 9])
  lamp('#3a7bff', 5, [-9, -1, -5], [6, 10])
  lamp('#ff8a3c', 2.4, [3, -9, 3], [9, 4])
  const maker = new PMREMGenerator(gl)
  const { texture } = maker.fromScene(scene, 0.02)
  maker.dispose()
  return texture
}

export function makeMaterials(gl: WebGLRenderer) {
  const envMap = studio(gl)
  const parts = new MeshPhysicalMaterial({ vertexColors: true, roughness: 0.34, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.12, envMap, envMapIntensity: 0.82 })
  const glass = new MeshPhysicalMaterial({ vertexColors: true, roughness: 0.16, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.05, envMap, envMapIntensity: 0.9, transparent: true, opacity: 0.8 })
  return { parts, glass }
}

/** The soft shadow of a part on the glass below it. */
export function makeShadow(w: number, h: number, radius: number) {
  const pad = 0.7
  return new Mesh(
    new PlaneGeometry(w + pad * 2, h + pad * 2),
    new ShaderMaterial({
      uniforms: { uHalf: { value: new Vector2(w / 2, h / 2) }, uPad: { value: pad }, uRadius: { value: Math.min(radius, w / 2, h / 2) }, uLift: { value: 0 }, uShow: { value: 1 } },
      vertexShader: /* glsl */ `
        varying vec2 vAt;
        uniform vec2 uHalf;
        uniform float uPad;
        void main() {
          vAt = (uv * 2.0 - 1.0) * (uHalf + uPad);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vAt;
        uniform vec2 uHalf;
        uniform float uRadius;
        uniform float uLift;
        uniform float uShow;
        void main() {
          vec2 q = abs(vAt) - uHalf + uRadius;
          float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uRadius;
          float blur = 0.16 + uLift * 0.4;
          gl_FragColor = vec4(0.004, 0.0, 0.03, (1.0 - smoothstep(-blur, blur, d)) * uShow * 0.72 / (1.0 + uLift * 1.1));
        }
      `,
      transparent: true,
      depthWrite: false,
    }),
  )
}

export const clamp01 = (x: number) => MathUtils.clamp(x, 0, 1)
