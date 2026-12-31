import { HalfFloatType, LinearFilter, Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, Vector2, Vector4, type WebGLRenderer, WebGLRenderTarget } from 'three'
import { HERO } from '../journey'

// The surface of the liquid glass: real waves. Every spot is pulled towards the height of its
// neighbours, so whatever touches it sends out rings that run, cross and bounce off the frame.

const CELL = 0.0215
const step = /* glsl */ `
  uniform sampler2D uWas;
  uniform vec2 uCell;
  uniform vec2 uSize;
  uniform vec4 uHand;
  uniform float uPress;
  uniform vec4 uDrop;
  uniform vec4 uDrop2;
  varying vec2 vUv;
  float bump(vec2 p, vec4 drop) {
    vec2 d = p - drop.xy;
    return drop.w * exp(-dot(d, d) / (drop.z * drop.z));
  }
  void main() {
    vec2 was = texture2D(uWas, vUv).xy;
    float around = texture2D(uWas, vUv + vec2(uCell.x, 0.0)).x + texture2D(uWas, vUv - vec2(uCell.x, 0.0)).x
      + texture2D(uWas, vUv + vec2(0.0, uCell.y)).x + texture2D(uWas, vUv - vec2(0.0, uCell.y)).x;
    float speed = (was.x - was.y) * 0.987;
    float height = was.x + speed + (around * 0.25 - was.x) * 0.62;
    vec2 p = (vUv - 0.5) * uSize;
    // The mouse is a finger that is drawn through it.
    vec2 ab = uHand.zw - uHand.xy;
    vec2 q = p - uHand.xy - ab * clamp(dot(p - uHand.xy, ab) / max(dot(ab, ab), 0.00001), 0.0, 1.0);
    height -= uPress * exp(-dot(q, q) / 0.022);
    height += bump(p, uDrop) + bump(p, uDrop2);
    gl_FragColor = vec4(clamp(height * 0.9992, -1.0, 1.0), was.x, 0.0, 1.0);
  }
`

export class Liquid {
  readonly cell = CELL
  private now: WebGLRenderTarget
  private next: WebGLRenderTarget
  private scene = new Scene()
  private camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private left = 0
  private material: ShaderMaterial
  constructor() {
    const [width, height] = HERO.door.map((side) => Math.round(side / CELL))
    const make = () => new WebGLRenderTarget(width, height, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false })
    this.now = make()
    this.next = make()
    this.material = new ShaderMaterial({
      uniforms: {
        uWas: { value: null }, uCell: { value: new Vector2(1 / width, 1 / height) }, uSize: { value: new Vector2(...HERO.door) },
        uHand: { value: new Vector4() }, uPress: { value: 0 }, uDrop: { value: new Vector4(0, 0, 1, 0) }, uDrop2: { value: new Vector4(0, 0, 1, 0) },
      },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: step,
      depthTest: false,
      depthWrite: false,
    })
    const quad = new Mesh(new PlaneGeometry(2, 2), this.material)
    quad.frustumCulled = false
    this.scene.add(quad)
  }
  get texture() {
    return this.now.texture
  }
  /** The mouse moved over it, from one place to another. */
  hand(from: Vector2, to: Vector2, press: number) {
    this.material.uniforms.uHand.value.set(from.x, from.y, to.x, to.y)
    this.material.uniforms.uPress.value = press
  }
  /** Something falls into it. The second one is for the line of light. */
  drop(x: number, y: number, radius: number, height: number, second = false) {
    this.material.uniforms[second ? 'uDrop2' : 'uDrop'].value.set(x, y, radius, height)
  }
  run(gl: WebGLRenderer, dt: number) {
    const { uWas, uDrop, uDrop2, uPress } = this.material.uniforms
    const before = gl.getRenderTarget()
    this.left = Math.min(this.left + dt * 120, 5)
    while (this.left >= 1) {
      this.left--
      uWas.value = this.now.texture
      gl.setRenderTarget(this.next)
      gl.render(this.scene, this.camera)
      ;[this.now, this.next] = [this.next, this.now]
      uDrop.value.w = uDrop2.value.w = 0
      uPress.value *= 0.5
    }
    gl.setRenderTarget(before)
  }
  dispose() {
    this.now.dispose()
    this.next.dispose()
    this.material.dispose()
  }
}
