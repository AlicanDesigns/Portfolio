import { BufferGeometry, Mesh, type ShaderMaterial, Vector3 } from 'three'
import type { Part, Skin } from './forms'

/** Every rock holds two shapes at once, and moves from one to the other. */
export const morphing = /* glsl */ `
  attribute vec3 aPosition2;
  attribute vec3 aNormal2;
  uniform float uMorph;
  vec3 morphed() { return mix(position, aPosition2, uMorph); }
`

const dress = (g: BufferGeometry, a: Skin, b: Skin) => {
  g.setAttribute('position', a.position)
  g.setAttribute('normal', a.normal)
  g.setAttribute('aInfo', a.info)
  g.setAttribute('aWay', a.way)
  g.setAttribute('aPosition2', b.position)
  g.setAttribute('aNormal2', b.normal)
  g.setAttribute('aInfo2', b.info)
  g.setAttribute('aWay2', b.way)
}

export class Rock {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>
  /** For the shadows. */
  readonly rough = new BufferGeometry()
  from!: Part
  readonly shove = new Vector3()
  /** Rocks set off one after the other, each in its own way. */
  readonly late: number
  readonly wild: Vector3

  constructor(material: ShaderMaterial, [fine, rough]: BufferGeometry[], index: number) {
    const g = new BufferGeometry()
    g.setIndex(fine.index)
    this.rough.setIndex(rough.index)
    this.mesh = new Mesh(g, material)
    this.mesh.frustumCulled = false
    this.late = (index * 0.618) % 1
    this.wild = new Vector3(Math.sin(index * 2.3), Math.cos(index * 1.7), Math.sin(index * 4.1)).normalize()
  }

  show(from: Part, to: Part) {
    this.from = from
    dress(this.mesh.geometry, from.fine, to.fine)
    dress(this.rough, from.rough, to.rough)
  }
}
