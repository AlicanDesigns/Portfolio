import { type BufferGeometry, type IUniform, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial, type Vector3 } from 'three'
import { cracks } from './cracks'

// Thin smoke over the lava. Every wisp stands on a crack that has lava in it, thickens where
// the crust is torn open and thins out where it closes. It leaves the crack straight, then the
// air takes it: up, and in slow curls.

const vertexShader = /* glsl */ `
  attribute vec3 aSpot;
  attribute vec3 aOut;
  attribute vec3 aWay;
  attribute vec2 aLook;
  uniform vec3 uHome;
  uniform vec3 uCore;
  uniform float uTime;
  uniform float uHeat;
  uniform float uPower;
  varying vec2 vAt;
  varying float vSeed;
  varying float vHot;
  varying float vThick;
  varying vec3 vLight;
  ${cracks}
  void main() {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    // Slide from the chosen spot into the nearest crack.
    vec3 p = aSpot;
    float gap = 1.0, wide = 0.0;
    for (int i = 0; i < 4; i++) {
      vec4 n2 = noised(p * 5.1 + 3.0), n3 = noised(p * 14.0);
      vec4 c = branch(p, aOut, n2.yzw * 0.06 + n3.yzw * 0.035);
      gap = c.x;
      wide = branchWidth(max(aLook.x + dot(p - aSpot, aWay), 0.0), noised(p * 1.7).x, n2.x);
      if (i < 3) p -= normalize(c.yzw + 1e-5) * min(c.x, 0.25);
    }
    // No crack here, or one without lava: no smoke.
    float there = smoothstep(0.02, 0.045, wide) * (1.0 - smoothstep(wide * 0.6, wide * 1.2, gap));
    vHot = tornAt(p - aOut * DEEP, uTime) * uHeat;
    vThick = there * (0.04 + 0.96 * tornAt(p - aOut * DEEP, uTime - 0.8)) * smoothstep(0.35, 1.0, uHeat);
    if (vThick < 0.02) return;

    float t = uv.y, k = aLook.y;
    float tall = 1.1 + k * 1.5;
    vec3 from = (modelMatrix * vec4(p - uHome, 1.0)).xyz;
    vec3 out3 = normalize(mat3(modelMatrix) * aOut);
    // Under an overhang it could not rise.
    vThick *= smoothstep(-0.6, -0.25, out3.y);
    out3 = normalize(vec3(out3.x, max(out3.y, 0.0), out3.z));
    vec3 rise = normalize(vec3(0.14, 1.0, 0.1));
    float time = uTime * 0.5 + k * 40.0;
    vec3 sway = vec3(sin(time - t * 3.4) + 0.5 * sin(time * 1.7 - t * 6.1), 0.0, cos(time * 0.8 - t * 3.0)) * 0.13 * t * t;
    vec3 at = from + tall * (out3 * 0.24 * (1.0 - exp(-t * 2.6)) + rise * t * t * 0.85 + rise * t * 0.3 + sway);
    vec3 along = normalize(out3 * 0.62 * exp(-t * 2.6) + rise * (1.7 * t + 0.3));
    vec3 look = cameraPosition - at;
    // One direction for the whole wisp, so it never twists. Seen from its end it fades.
    vec3 side = normalize(cross(rise, normalize(cameraPosition - from)));
    vThick *= smoothstep(0.25, 0.6, abs(dot(normalize(cross(along, look) + 1e-5), side))) * smoothstep(0.15, 0.4, length(cross(along, normalize(look))));
    at += side * position.x * mix(0.05, 0.7, pow(t, 0.75)) * (0.75 + k * 0.5);
    // Close to the lens there is none.
    vThick *= smoothstep(1.2, 3.0, length(look)) * (1.0 - smoothstep(13.0, 22.0, length(look)));
    vAt = vec2(position.x * 2.0, t);
    vSeed = k * 57.0;
    float d = distance(at, uCore);
    // Lit by the lava at its foot, and by the end of the line from the side.
    vLight = vec3(0.13, 0.15, 0.2) + mix(vec3(0.05, 0.2, 0.75), vec3(0.4, 0.66, 1.0), exp(-d * 0.6)) * uPower * 1.1 / (1.0 + d * d * 0.35);
    gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
  }
`

const fragmentShader = /* glsl */ `
  uniform float uTime;
  varying vec2 vAt;
  varying float vSeed;
  varying float vHot;
  varying float vThick;
  varying vec3 vLight;
  ${cracks}
  void main() {
    float t = vAt.y;
    float climb = uTime * 0.42;
    // Slow curls bend the finer threads.
    vec4 curl = noised(vec3(vAt.x * 0.9, t * 2.2 - climb, vSeed));
    vec2 q = vec2(vAt.x, t) + curl.yz * vec2(0.16, 0.05) * (0.3 + t);
    float body = noised(vec3(q.x * 1.5, q.y * 3.4 - climb * 1.5, vSeed + 7.0)).x;
    float thread = 1.0 - abs(noised(vec3(q.x * 2.3, q.y * 2.6 - climb * 1.3, vSeed + 19.0)).x * 2.0 - 1.0);
    float veil = smoothstep(0.25, 0.85, body) * 0.6 + pow(thread, 5.0) * 0.75;
    float shape = pow(max(1.0 - q.x * q.x, 0.0), 1.6) * (1.0 - smoothstep(0.75, 1.0, abs(vAt.x)));
    float a = veil * shape * smoothstep(0.0, 0.2, t) * pow(max(1.0 - t, 0.0), 1.4) * vThick;
    vec3 ember = vec3(0.07, 0.016, 0.008) * vHot * exp(-t * 7.0);
    gl_FragColor = vec4(vLight + ember, clamp(a * 0.8, 0.0, 1.0));
  }
`

export function makeSmoke(plate: { geometry: BufferGeometry; home: Vector3 }, shared: Record<string, IUniform>, count: number) {
  const { position, normal, aEdge, aWay } = plate.geometry.attributes
  const { x, y, z } = plate.home
  // Spots on the outside of the plate, evenly picked.
  const outside: number[] = []
  for (let i = 0; i < position.count; i++) {
    const [px, py, pz] = [position.getX(i) + x, position.getY(i) + y, position.getZ(i) + z]
    const high = Math.hypot(px, py, pz)
    const facing = (normal.getX(i) * px + normal.getY(i) * py + normal.getZ(i) * pz) / high
    if (high > 3 && facing > 0.72 && aEdge.getX(i) > 0.08 && aEdge.getX(i) < 0.8) outside.push(i)
  }
  const spot = new Float32Array(count * 3)
  const out = new Float32Array(count * 3)
  const way = new Float32Array(count * 3)
  const look = new Float32Array(count * 2)
  const some = outside.length ? count : 0
  for (let n = 0; n < some; n++) {
    const i = outside[Math.floor(((n + 0.5) / count) * outside.length)]
    spot.set([position.getX(i) + x, position.getY(i) + y, position.getZ(i) + z], n * 3)
    out.set([normal.getX(i), normal.getY(i), normal.getZ(i)], n * 3)
    way.set([aWay.getX(i), aWay.getY(i), aWay.getZ(i)], n * 3)
    look.set([aEdge.getX(i), (n * 0.618 + Math.abs(x) * 3.1) % 1], n * 2)
  }
  const strip = new PlaneGeometry(1, 1, 1, 14)
  const g = new InstancedBufferGeometry()
  g.setIndex(strip.index)
  g.setAttribute('position', strip.attributes.position)
  g.setAttribute('uv', strip.attributes.uv)
  g.setAttribute('aSpot', new InstancedBufferAttribute(spot, 3))
  g.setAttribute('aOut', new InstancedBufferAttribute(out, 3))
  g.setAttribute('aWay', new InstancedBufferAttribute(way, 3))
  g.setAttribute('aLook', new InstancedBufferAttribute(look, 2))
  g.instanceCount = some
  const mesh = new Mesh(g, new ShaderMaterial({ uniforms: { ...shared, uHome: { value: plate.home } }, vertexShader, fragmentShader, transparent: true, depthWrite: false, side: 2 }))
  mesh.frustumCulled = false
  mesh.renderOrder = 2
  return mesh
}
