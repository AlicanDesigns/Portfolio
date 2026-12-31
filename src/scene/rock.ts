import { BufferAttribute, BufferGeometry, Mesh, type ShaderMaterial, Vector3 } from 'three'

// The stones of the hero, whatever they are a part of.
// Next to its shape every point knows how far it is from the nearest break and how deep below
// the outside (aInfo), and which way leads away from that break (aWay). The head also knows how
// much of the moon a point can see, and how open it lies (aShade).

export type Part = {
  home: Vector3
  fine: BufferGeometry
  /** The same with fewer points, for the shadows. */
  rough: BufferGeometry
}

export class Rock {
  readonly home: Vector3
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>
  /** For the shadows. */
  readonly rough: BufferGeometry
  readonly shove = new Vector3()
  /** No two of them move the same way. */
  readonly luck: number
  readonly axis: Vector3

  constructor(material: ShaderMaterial, { home, fine, rough }: Part, index: number) {
    this.home = home
    this.rough = rough
    this.mesh = new Mesh(fine, material)
    this.mesh.frustumCulled = false
    this.luck = (index * 0.618) % 1
    this.axis = new Vector3(Math.sin(index * 2.3), Math.cos(index * 1.7), Math.sin(index * 4.1)).normalize()
  }
}

/** The head, as `tools/carve-head.mjs` wrote it. */
async function readHead(): Promise<Part[]> {
  const answer = await fetch(import.meta.env.BASE_URL + 'hero/head.bin')
  if (!answer.ok) throw new Error('The head of the hero is missing')
  const file = await answer.arrayBuffer()
  const view = new DataView(file)
  const long = view.getUint32(0, true)
  const list: { home: [number, number, number]; points: number; fine: number; rough: number }[] = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, long)))
  let at = 4 + Math.ceil(long / 4) * 4
  const skins = list.map(({ points }) => {
    const [position, normal, way, info, shade] = [new Float32Array(points * 3), new Float32Array(points * 3), new Float32Array(points * 3), new Float32Array(points * 2), new Float32Array(points * 2)]
    for (let i = 0; i < points; i++, at += 20) {
      for (let a = 0; a < 3; a++) {
        position[i * 3 + a] = view.getInt16(at + a * 2, true) / 8000
        normal[i * 3 + a] = view.getInt8(at + 12 + a) / 127
        way[i * 3 + a] = view.getInt8(at + 16 + a) / 127
      }
      shade[i * 2] = view.getUint8(at + 6) / 255
      shade[i * 2 + 1] = view.getUint8(at + 7) / 255
      info[i * 2] = view.getUint16(at + 8, true) / 10000
      info[i * 2 + 1] = view.getUint16(at + 10, true) / 10000
    }
    return { position: new BufferAttribute(position, 3), normal: new BufferAttribute(normal, 3), aInfo: new BufferAttribute(info, 2), aWay: new BufferAttribute(way, 3), aShade: new BufferAttribute(shade, 2) }
  })
  return list.map(({ home, fine, rough }, i) => {
    const [a, b] = [fine, rough].map((count) => {
      const g = new BufferGeometry()
      for (const [name, data] of Object.entries(skins[i])) g.setAttribute(name, data)
      g.setIndex(new BufferAttribute(new Uint16Array(file, at, count), 1))
      at += count * 2
      return g
    })
    return { home: new Vector3(...home), fine: a, rough: b }
  })
}
/** Starts to load as soon as the 3D part of the site does. */
export const headParts = readHead()
