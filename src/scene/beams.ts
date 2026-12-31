import { AdditiveBlending, BufferGeometry, Camera, CubeCamera, HalfFloatType, Matrix4, Mesh, OrthographicCamera, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial, Vector2, Vector3, WebGLCubeRenderTarget, WebGLRenderer, WebGLRenderTarget } from 'three'
import { morphing, type Rock } from './rock'

// The light of the hero, as in a film: the stone throws real shadows, and the air is hazy,
// so the light stands in it as beams that come through the gaps.
// 1. From the light, the distance to the stone is taken in all directions (a cube picture).
// 2. The same from the camera, at half size, so beams stop at the stone in front of them.
// 3. For every pixel a few steps are taken along the view, each asking if the light gets there.

const distanceVertex = /* glsl */ `
  varying vec3 vWorld;
  ${morphing}
  void main() {
    vec4 world = modelMatrix * vec4(morphed(), 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`
// One divided by the distance: where there is nothing it stays zero, which means far away.
const distanceFragment = /* glsl */ `
  uniform vec3 uEye;
  varying vec3 vWorld;
  void main() { gl_FragColor = vec4(1.0 / distance(vWorld, uEye), 0.0, 0.0, 1.0); }
`
const fullVertex = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`
const marchFragment = /* glsl */ `
  uniform samplerCube uCast;
  uniform sampler2D uDepth;
  uniform vec3 uCore;
  uniform vec3 uEye;
  uniform mat4 uUnproject;
  uniform mat4 uCamera;
  uniform float uPower;
  uniform float uTime;
  varying vec2 vUv;
  float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) {
    vec3 i = floor(x), f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  void main() {
    vec3 ray = (uUnproject * vec4(vUv * 2.0 - 1.0, 0.5, 1.0)).xyz;
    ray = normalize((uCamera * vec4(normalize(ray), 0.0)).xyz);
    float wall = texture2D(uDepth, vUv).r;
    float end = wall > 0.0 ? min(1.0 / wall, 40.0) : 40.0;
    // Most steps are taken where the light is close.
    float middle = dot(uCore - uEye, ray);
    float away = sqrt(max(dot(uCore - uEye, uCore - uEye) - middle * middle, 0.0) + 0.16);
    float a = atan((0.6 - middle) / away), b = atan((end - middle) / away);
    float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    vec3 sum = vec3(0.0);
    for (int i = 0; i < STEPS; i++) {
      vec3 p = uEye + ray * (middle + away * tan(mix(a, b, (float(i) + jitter) / float(STEPS))));
      vec3 d = p - uCore;
      float r = length(d);
      float open = step(textureCube(uCast, d).r * (r - 0.05), 1.0);
      vec3 q = p * 0.33 + vec3(uTime * 0.05, -uTime * 0.03, uTime * 0.02);
      float smoke = noise(q) * 0.62 + noise(q * 2.7 + 5.0) * 0.38;
      float thick = 0.1 + 2.0 * smoothstep(0.4, 0.8, smoke);
      // Clear air between the camera and the stone, so the dark side of it stays dark.
      thick *= mix(1.0, 0.1, smoothstep(0.6, 3.4, p.z - uCore.z));
      // Close to the light the air is almost white, further out it turns to deep blue.
      sum += mix(vec3(0.02, 0.09, 0.62), vec3(0.2, 0.52, 1.0), exp(-r * 0.62)) * open * thick * exp(-r * 0.09);
    }
    gl_FragColor = vec4(sum / float(STEPS) * (b - a) / away * uPower, 1.0);
  }
`
const showFragment = /* glsl */ `
  uniform sampler2D uBeams;
  uniform vec2 uTexel;
  varying vec2 vUv;
  void main() {
    // The steps are scattered over 4 x 4 pixels, so their average is smooth.
    vec3 c = vec3(0.0);
    for (int x = 0; x < 4; x++) for (int y = 0; y < 4; y++) c += texture2D(uBeams, vUv + (vec2(x, y) - 1.5) * uTexel).rgb;
    gl_FragColor = vec4(c / 16.0, 1.0);
  }
`

const plane = () => new PlaneGeometry(2, 2)
const picture = () => new WebGLRenderTarget(4, 4, { type: HalfFloatType })

export class Beams {
  /** Distance to the stone from the light, for the shadows on the stone itself. */
  readonly cast: WebGLCubeRenderTarget
  /** To put in the scene: the beams, over the whole screen. */
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>
  private eye = { value: new Vector3() }
  private stones = new Scene()
  private depth = new WebGLRenderTarget(4, 4, { type: HalfFloatType })
  private beams = picture()
  private around: CubeCamera
  private march: Mesh<BufferGeometry, ShaderMaterial>
  private flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private paper = new Scene()
  private size = new Vector2()
  private pairs: [Mesh, Mesh][]

  constructor(rocks: Rock[], public share: number, steps: number) {
    this.cast = new WebGLCubeRenderTarget(steps > 16 ? 384 : 256, { type: HalfFloatType })
    this.around = new CubeCamera(0.45, 60, this.cast)
    this.pairs = rocks.map(({ mesh, rough }) => {
      const twin = new Mesh(rough, new ShaderMaterial({ uniforms: { uEye: this.eye, uMorph: (mesh.material as ShaderMaterial).uniforms.uMorph }, vertexShader: distanceVertex, fragmentShader: distanceFragment }))
      twin.frustumCulled = false
      twin.matrixAutoUpdate = false
      this.stones.add(twin)
      return [mesh, twin]
    })
    this.march = new Mesh(
      plane(),
      new ShaderMaterial({
        defines: { STEPS: steps },
        uniforms: {
          uCast: { value: this.cast.texture }, uDepth: { value: this.depth.texture }, uCore: { value: new Vector3() }, uEye: { value: new Vector3() },
          uUnproject: { value: new Matrix4() }, uCamera: { value: new Matrix4() }, uPower: { value: 0 }, uTime: { value: 0 },
        },
        vertexShader: fullVertex,
        fragmentShader: marchFragment,
        depthTest: false,
        depthWrite: false,
      }),
    )
    this.march.frustumCulled = false
    this.paper.add(this.march)
    this.mesh = new Mesh(
      plane(),
      new ShaderMaterial({
        uniforms: { uBeams: { value: this.beams.texture }, uTexel: { value: new Vector2() } },
        vertexShader: fullVertex,
        fragmentShader: showFragment,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    )
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 5
  }

  draw(gl: WebGLRenderer, camera: Camera, core: Vector3, power: number, time: number) {
    gl.getDrawingBufferSize(this.size)
    const [w, h] = [Math.max(Math.round(this.size.x * this.share), 2), Math.max(Math.round(this.size.y * this.share), 2)]
    if (this.beams.width !== w || this.beams.height !== h) {
      this.beams.setSize(w, h)
      this.depth.setSize(w, h)
      this.mesh.material.uniforms.uTexel.value.set(1 / w, 1 / h)
    }
    for (const [piece, twin] of this.pairs) {
      piece.updateMatrix()
      twin.matrix.copy(piece.matrix)
      twin.matrixWorldNeedsUpdate = true
    }
    const [clears, before] = [gl.autoClear, gl.getRenderTarget()]
    gl.autoClear = true
    this.eye.value.copy(core)
    this.around.position.copy(core)
    this.around.updateMatrixWorld()
    this.around.update(gl, this.stones)
    camera.updateMatrixWorld()
    this.eye.value.setFromMatrixPosition(camera.matrixWorld)
    gl.setRenderTarget(this.depth)
    gl.render(this.stones, camera)
    const u = this.march.material.uniforms
    u.uCore.value.copy(core)
    u.uEye.value.copy(this.eye.value)
    u.uUnproject.value.copy((camera as PerspectiveCamera).projectionMatrixInverse)
    u.uCamera.value.copy(camera.matrixWorld)
    u.uPower.value = power
    u.uTime.value = time
    gl.setRenderTarget(this.beams)
    gl.render(this.paper, this.flat)
    gl.setRenderTarget(before)
    gl.autoClear = clears
  }

  dispose() {
    for (const thing of [this.cast, this.depth, this.beams, this.march.material, this.mesh.material]) thing.dispose()
  }
}
