import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, BufferAttribute, BufferGeometry, MathUtils, Matrix4, Mesh, PerspectiveCamera, PlaneGeometry, ShaderMaterial, Vector3 } from 'three'
import { APOLLO, cameraAt, leanAt, LINE_STRING, STRING_Y, STRINGS, stringsAt } from '../journey'
import { clock, voice } from './GuideLine'
import { ride } from './ride'

// The way from the AI booking to Apollo. The voice of the assistant splits into six voices, from a low and
// slow one to a high and quick one. They are pulled tight, until each of them is a string. Then they turn into
// the distance, somebody strums them, and the neck of the guitar comes up around them.
// The sea and the guitar are two places far apart. Everything but the six is dark while one changes to the other.

const DETAIL = 700

const vertexShader = /* glsl */ `
  attribute float aAlong;
  attribute float aEdge;
  attribute float aString;
  uniform mat4 uSea;
  uniform mat4 uNeck;
  uniform float uTime;
  uniform float uSplit;
  uniform float uTaut;
  uniform float uTurn;
  uniform float uStrum;
  uniform float uPixel;
  uniform float uHere[6];
  varying float vEdge;
  varying float vWide;
  varying float vAlong;
  varying float vString;
  varying float vSolid;
  varying float vFar;
  ${voice}
  vec3 place(float k) {
    // Over the sea: across the picture, with the most detail in the middle.
    float c = k * 2.0 - 1.0, run = c * (15.0 + 45.0 * c * c), x = -1.0 - run, low = aString;
    float own = 2.3 + (low - 2.0) * 0.5;
    float call = 0.52 * sin(x * own * 0.62 + uTime * (2.0 + low * 0.5) + low * 1.9) + 0.3 * sin(x * own * 1.24 - uTime * (3.0 + low * 0.7) + low) + 0.08 * sin(x * own * 2.1 + uTime * 5.0);
    call *= (0.78 - low * 0.05) * smoothstep(19.0, 5.0, abs(x + 1.0)) * (0.6 + 0.4 * sin(uTime * 1.1 + low * 1.3 + x * 0.2));
    float y = mix(speak(x, uTime), call, uSplit) * (1.0 - uTaut);
    // The low string on top, as a player sees them from above.
    y += (2.5 - low) * 0.92 * uSplit;
    // Pulled tight, it still trembles for a moment.
    y += exp(-run * run * 0.004) * sin(uTime * (30.0 + low * 7.0)) * 0.4 * uTaut * (1.0 - uTaut);
    // On the guitar: away into the distance.
    float away = 141.0 * k * k;
    float strum = sin(clamp(away / 100.0, 0.0, 1.0) * 3.14159) * sin(uTime * (34.0 + low * 6.0)) * 0.2 * uStrum;
    vec3 a = (uSea * vec4(-1.0, -30.4 + y, -428.0, 1.0)).xyz, b = (uNeck * vec4(uHere[int(aString + 0.5)], ${STRING_Y.toFixed(1)} + strum, -452.0, 1.0)).xyz;
    // They swing round together, like a gate, and do not bend.
    float turn = clamp(uTurn * 1.03 - low * 0.006, 0.0, 1.0);
    vec3 to = normalize(mix(mat3(uSea) * vec3(-1.0, 0.0, 0.0), mat3(uNeck) * vec3(0.0, 0.0, -1.0), turn));
    return mix(a, b, turn) + to * mix(run, away, turn);
  }
  void main() {
    vec3 p = place(aAlong), q = place(aAlong + 0.002);
    vec3 side = normalize(cross(q - p, p) + vec3(0.0, 1e-5, 0.0));
    float far = max(-p.z, 0.05);
    float size = mix(0.017, 0.026, uTurn) + (5.0 - aString) * 0.0045;
    size *= min(1.0, far / 4.5);
    float wide = max(size, uPixel * far * 0.8);
    vSolid = size / wide;
    // Room for the glow around it.
    p += side * aEdge * wide * 7.0;
    // The distance itself, not a share of the width: otherwise the edges would look sawn where the width changes.
    vEdge = aEdge * 7.0 * wide;
    vWide = wide;
    vAlong = aAlong;
    vString = aString;
    vFar = far;
    gl_Position = projectionMatrix * vec4(p, 1.0);
  }
`
const fragmentShader = /* glsl */ `
  uniform float uOn;
  uniform float uSplit;
  uniform float uTaut;
  uniform float uTurn;
  uniform float uStrum;
  uniform float uSurge;
  uniform float uTip;
  varying float vEdge;
  varying float vWide;
  varying float vAlong;
  varying float vString;
  varying float vSolid;
  varying float vFar;
  void main() {
    float d = abs(vEdge) / vWide;
    float core = smoothstep(1.25, 0.55, d), glow = exp(-d * 0.7) * smoothstep(7.0, 4.0, d);
    float line = 1.0 - step(0.5, abs(vString - ${LINE_STRING.toFixed(1)}));
    // The five new ones take on the green of the night, and later the warm light of the guitar.
    vec3 blue = vec3(0.16, 0.5, 1.15), green = vec3(0.1, 0.95, 0.62), warm = vec3(1.15, 0.42, 0.24);
    vec3 own = mix(mix(blue, green, smoothstep(0.0, 1.0, uSplit) * 0.75), warm, smoothstep(0.25, 0.95, uTurn));
    own = mix(own, blue * 1.25, line);
    // One pulse runs along each of them as it is pulled tight, and one more when they are strummed.
    float run = exp(-pow((vAlong - uSurge * 1.5 + 0.12 + vString * 0.045) * 11.0, 2.0)) * step(0.001, uSurge) * step(uSurge, 0.999);
    float power = mix(0.75, 1.0, line) + run * 2.2 + uStrum * 0.7;
    vec3 c = (own * 1.5 + vec3(0.32)) * core * power * vSolid * 1.25 + own * glow * power * 0.2 * vSolid;
    c *= smoothstep(130.0, 45.0, vFar);
    // The line itself only reaches as far as its bright end.
    c *= 1.0 - line * smoothstep(0.55, 0.9, uTurn) * smoothstep(uTip - 0.01, uTip, vAlong);
    gl_FragColor = vec4(c * uOn * mix(uSplit, 1.0, line), 1.0);
  }
`

function shape() {
  const along: number[] = [], edge: number[] = [], string: number[] = [], index: number[] = []
  STRINGS.forEach((_, s) => {
    for (let i = 0; i <= DETAIL; i++) {
      for (const side of [-1, 1]) {
        along.push(i / DETAIL)
        edge.push(side)
        string.push(s)
      }
      const at = (s * (DETAIL + 1) + i) * 2
      if (i < DETAIL) index.push(at, at + 1, at + 2, at + 1, at + 3, at + 2)
    }
  })
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(along.length * 3), 3))
  geometry.setAttribute('aAlong', new BufferAttribute(new Float32Array(along), 1))
  geometry.setAttribute('aEdge', new BufferAttribute(new Float32Array(edge), 1))
  geometry.setAttribute('aString', new BufferAttribute(new Float32Array(string), 1))
  geometry.setIndex(index)
  return geometry
}

export function VoiceStrings({ still }: { still: boolean }) {
  const { strings, night, uniforms, shade, ghost, look, base } = useMemo(() => {
    const uniforms = {
      uSea: { value: new Matrix4() }, uNeck: { value: new Matrix4() }, uTime: clock, uSplit: { value: 0 }, uTaut: { value: 0 }, uTurn: { value: 0 }, uStrum: { value: 0 },
      uSurge: { value: 0 }, uPixel: { value: 0.001 }, uTip: { value: 1 }, uOn: { value: 0 }, uHere: { value: STRINGS },
    }
    const over = { transparent: true, depthTest: false, depthWrite: false }
    const strings = new Mesh(shape(), new ShaderMaterial({ uniforms, vertexShader, fragmentShader, side: 2, blending: AdditiveBlending, ...over }))
    const shade = { uDark: { value: 0 }, uOpen: { value: 0 } }
    const night = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({
        uniforms: shade,
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        // It closes from the edges towards the voice, and opens from the end of the neck towards the visitor.
        fragmentShader: `uniform float uDark; uniform float uOpen; varying vec2 vUv;
          void main() {
            float away = abs(vUv.y - 0.5) * 2.0;
            float close = smoothstep(0.0, 1.0, uDark * 1.9 - (1.0 - away) * 0.9);
            float far = length((vUv - vec2(0.5, 0.52)) * vec2(1.0, 1.25));
            float open = smoothstep(0.0, 1.0, uOpen * 2.0 - far * 1.25);
            gl_FragColor = vec4(0.0, 0.0, 0.0, close * (1.0 - open));
          }`,
        ...over,
      }),
    )
    for (const mesh of [strings, night]) mesh.frustumCulled = false
    night.renderOrder = 50
    strings.renderOrder = 51
    return { strings, night, uniforms, shade, ghost: new PerspectiveCamera(), look: new Vector3(), base: new Vector3() }
  }, [])
  useEffect(() => () => {
    for (const mesh of [strings, night]) {
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
  }, [strings, night])

  useFrame(({ camera, gl }) => {
    const at = still ? null : stringsAt(ride.u)
    strings.visible = night.visible = Boolean(at)
    if (!at) return
    shade.uDark.value = at.dark
    shade.uOpen.value = at.open
    uniforms.uOn.value = at.on
    uniforms.uSplit.value = at.split
    uniforms.uTaut.value = at.taut
    uniforms.uTurn.value = at.turn
    uniforms.uStrum.value = at.strum
    uniforms.uSurge.value = at.surge
    const lens = camera as PerspectiveCamera
    uniforms.uPixel.value = Math.tan(MathUtils.degToRad(lens.fov / 2)) / (gl.domElement.height / 2)
    uniforms.uTip.value = Math.sqrt(MathUtils.clamp((-452 - ride.tip.z) / 141, 0, 1))
    // How both places look from the camera, or would look if it were already or still there.
    cameraAt(ride.u, base, look, ride.narrow)
    const sway = base.subVectors(camera.position, base)
    ;[Math.min(ride.u, APOLLO - 0.008), Math.max(ride.u, APOLLO + 0.008)].forEach((u, side) => {
      cameraAt(u, ghost.position, look, ride.narrow)
      ghost.position.add(sway)
      ghost.lookAt(look)
      ghost.rotateZ(leanAt(u))
      ghost.updateMatrixWorld()
      ;(side ? uniforms.uNeck : uniforms.uSea).value.copy(ghost.matrixWorldInverse)
    })
  })
  return (
    <group userData={{ warmUp: true }}>
      <primitive object={night} />
      <primitive object={strings} />
    </group>
  )
}
