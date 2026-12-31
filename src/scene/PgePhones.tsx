import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { ExtrudeGeometry, Group, MathUtils, Matrix4, PerspectiveCamera, Quaternion, ShaderMaterial, Shape, Vector2, Vector3 } from 'three'
import { OUT } from '../journey'
import { PHONES, phones, SCREEN } from '../phones'
import { ride } from './ride'

// The three phones over the valley. Their screens are real pages, laid exactly over the glass,
// so they can be used. A phone that is picked up turns once in the air and comes to the visitor.

const WIDTH = 3.3
const HEIGHT = (WIDTH * SCREEN.height) / SCREEN.width
const RIM = 0.13
const FACE = 0.175

const PLACES = [
  { at: [1.25, -17.7, -104.9], turn: 0.2, show: 1.64 },
  { at: [5.3, -17.2, -105.6], turn: 0.02, show: OUT - 0.1 },
  { at: [9.15, -17.7, -104.8], turn: -0.18, show: 1.8 },
]

function plate(width: number, height: number, radius: number) {
  const [x, y] = [width / 2, height / 2]
  const s = new Shape()
  s.moveTo(-x + radius, -y).lineTo(x - radius, -y)
  s.absarc(x - radius, -y + radius, radius, -Math.PI / 2, 0, false)
  s.lineTo(x, y - radius)
  s.absarc(x - radius, y - radius, radius, 0, Math.PI / 2, false)
  s.lineTo(-x + radius, y)
  s.absarc(-x + radius, y - radius, radius, Math.PI / 2, Math.PI, false)
  s.lineTo(-x, -y + radius)
  s.absarc(-x + radius, -y + radius, radius, Math.PI, Math.PI * 1.5, false)
  return s
}

/** A slab with round corners and soft edges, as devices have. */
export const solid = (width: number, height: number, radius: number, depth: number, bevel: number) =>
  new ExtrudeGeometry(plate(width - bevel * 2, height - bevel * 2, radius - bevel), { depth: depth - bevel * 2, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4, curveSegments: 14 }).translate(0, 0, -depth / 2 + bevel)

function useShapes() {
  return useMemo(() => {
    return {
      body: solid(WIDTH + RIM * 2, HEIGHT + RIM * 2, 0.6, 0.32, 0.06),
      glass: solid(WIDTH + RIM * 1.1, HEIGHT + RIM * 1.1, 0.53, 0.03, 0.01),
      map: solid(WIDTH, HEIGHT, 0.47, 0.02, 0.004),
      camera: solid(1.35, 1.35, 0.34, 0.1, 0.03),
    }
  }, [])
}

/** The city of the hero, on the middle phone. At first it fills the whole picture, just as it did before. Then it takes its place on the glass. */
const mapVertex = 'varying vec2 vAt; void main() { vAt = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }'
const map = /* glsl */ `
  uniform sampler2D uView;
  uniform vec2 uScreen;
  uniform float uPlace;
  uniform float uShow;
  varying vec2 vAt;
  void main() {
    vec2 on = vAt / vec2(${WIDTH.toFixed(3)}, ${HEIGHT.toFixed(3)});
    vec2 glass = vec2(on.x * ${(WIDTH / HEIGHT).toFixed(4)} * uScreen.y / uScreen.x, on.y) + 0.5;
    vec3 c = texture2D(uView, mix(gl_FragCoord.xy / uScreen, glass, uPlace)).rgb;
    gl_FragColor = vec4(c, uShow);
  }
`

/** Where a point of the screen design ends up on the visitor's screen, as a CSS matrix. */
const toPage = (() => {
  const m = new Matrix4()
  const local = new Matrix4()
  const page = new Matrix4()
  return (group: Group, camera: PerspectiveCamera, width: number, height: number) => {
    const k = WIDTH / SCREEN.width
    local.set(k, 0, 0, -WIDTH / 2, 0, -k, 0, HEIGHT / 2, 0, 0, k, FACE + 0.012, 0, 0, 0, 1)
    page.set(width / 2, 0, 0, width / 2, 0, -height / 2, 0, height / 2, 0, 0, 1, 0, 0, 0, 0, 1)
    m.copy(page).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse).multiply(group.matrixWorld).multiply(local)
    const e = m.elements
    // Depth on the page only has to sort the parts that float off the glass.
    e[2] = 0
    e[6] = 0
    e[10] = e[15]
    e[14] = 0
    const w = e[15]
    return `matrix3d(${e.map((n) => +(n / w).toFixed(9)).join(',')})`
  }
})()

export function PgePhones({ still }: { still: boolean }) {
  const { body, glass, map: sheet, camera: bump } = useShapes()
  const city = useMemo(() => new ShaderMaterial({ uniforms: { uView: { value: null }, uScreen: { value: new Vector2() }, uPlace: { value: 0 }, uShow: { value: 1 } }, vertexShader: mapVertex, fragmentShader: map, transparent: true }), [])
  const groups = useRef<(Group | null)[]>([])
  const state = useMemo(() => PLACES.map(() => ({ held: 0, away: 0, night: 1, lean: { x: 0, y: 0 } })), [])
  const t = useMemo(() => ({ place: new Vector3(), hand: new Vector3(), away: new Vector3(), face: new Vector3(), turn: new Quaternion(), spin: new Quaternion(), up: new Vector3(0, 1, 0), side: new Vector3(1, 0, 0) }), [])

  useFrame(({ camera: any, clock, gl, pointer, size }, delta) => {
    const camera = any as PerspectiveCamera
    const dt = Math.min(delta, 0.05)
    const awake = ride.u > OUT - 0.05 && ride.u < 2.9
    if (awake !== phones.awake) {
      phones.awake = awake
      phones.onAwake(awake)
    }
    if (!awake) {
      if (phones.held >= 0) phones.drop()
      groups.current.forEach((group) => group && (group.visible = false))
      return
    }
    camera.updateMatrixWorld()
    city.visible = !still && ride.u < 2.2
    if (city.visible) {
      city.uniforms.uView.value = ride.view
      gl.getDrawingBufferSize(city.uniforms.uScreen.value)
      city.uniforms.uPlace.value = MathUtils.smootherstep(ride.u, OUT, 1.66)
      city.uniforms.uShow.value = 1 - MathUtils.smoothstep(ride.u, 2.06, 2.18)
    }
    PLACES.forEach(({ at, turn, show }, i) => {
      const group = groups.current[i]
      const slot = phones.slots[i]
      if (!group) return
      const s = state[i]
      const mine = phones.held === i ? 1 : 0
      const other = phones.held >= 0 && !mine ? 1 : 0
      s.held = still ? mine : MathUtils.damp(s.held, mine, mine ? 4.2 : 5.5, dt)
      s.away = still ? other : MathUtils.damp(s.away, other, 5, dt)
      if (Math.abs(s.held - mine) < 0.0004) s.held = mine
      const h = s.held
      const held = h * h * (3 - 2 * h)
      const seconds = clock.elapsedTime

      // Floating over the valley.
      // On less wide windows the three stand closer together.
      const tight = ride.narrow ? 1 : MathUtils.clamp(camera.aspect / 1.93, 0.72, 1)
      t.place.set(MathUtils.lerp(5.5, at[0], tight), at[1], at[2])
      // On upright screens the words need more room below.
      if (ride.narrow) t.place.y += 1.5
      if (!still) t.place.y += Math.sin(seconds * 0.5 + i * 1.7) * 0.12
      // The others make room: they sink out of the picture.
      t.place.x += (i - 1 || (phones.held === 0 ? 1 : -1)) * s.away * 1.2
      t.place.y -= s.away * s.away * 9
      s.lean.x = MathUtils.damp(s.lean.x, still ? 0 : -pointer.y * MathUtils.lerp(0.09, 0.16, held), 3, dt)
      s.lean.y = MathUtils.damp(s.lean.y, still ? 0 : pointer.x * MathUtils.lerp(0.13, 0.22, held), 3, dt)
      group.rotation.set(s.lean.x, turn + s.lean.y + (still ? 0 : Math.sin(seconds * 0.3 + i) * 0.03), 0)

      let scale = tight
      if (held > 0) {
        // In the hand: as large as the window allows, at the same distance, so it stays as sharp.
        t.away.set(at[0], at[1], at[2]).sub(camera.position)
        camera.getWorldDirection(t.face)
        const far = t.away.dot(t.face)
        const high = 2 * far * Math.tan(MathUtils.degToRad(camera.fov / 2))
        const wide = high * camera.aspect
        const fit = ride.narrow ? Math.min((high * 0.76) / HEIGHT, (wide * 0.86) / WIDTH) : (high * 0.87) / HEIGHT
        // To the right of the words, but with room for what floats next to it.
        const right = Math.min(wide * 0.17, wide * 0.47 - 4.45 * fit)
        t.hand.set(ride.narrow ? 0 : right, ride.narrow ? high * 0.018 : -high * 0.012, 0).applyQuaternion(camera.quaternion)
        t.hand.add(camera.position).addScaledVector(t.face, far)
        t.place.lerp(t.hand, held)
        scale = MathUtils.lerp(tight, fit, held)
        t.turn.copy(camera.quaternion)
        t.spin.setFromAxisAngle(t.up, s.lean.y - (ride.narrow ? 0 : 0.1))
        t.turn.multiply(t.spin)
        t.spin.setFromAxisAngle(t.side, s.lean.x)
        t.turn.multiply(t.spin)
        group.quaternion.slerp(t.turn, held)
        // One full turn on the way, seen from the back in the middle.
        if (!still && mine && h < 1) {
          t.spin.setFromAxisAngle(t.up, held * Math.PI * 2)
          group.quaternion.multiply(t.spin)
        }
      }
      group.position.copy(t.place)
      group.scale.setScalar(scale)

      const shown = MathUtils.smoothstep(ride.u, show, show + 0.09)
      group.visible = shown > 0.001
      group.scale.y *= 0.02 + 0.98 * (1 - (1 - MathUtils.clamp(shown * 1.5, 0, 1)) ** 3)
      group.updateWorldMatrix(true, false)

      if (!slot) return
      // Seen from the back, or behind the camera, there is no screen.
      t.face.set(0, 0, 1).transformDirection(group.matrixWorld)
      t.away.copy(camera.position).sub(group.position)
      camera.getWorldDirection(t.hand)
      const front = t.face.dot(t.away) > 0 && t.away.dot(t.hand) < -2
      const light = (1 - s.away) * (1 - MathUtils.smoothstep(ride.u, 2.83, 2.87))
      const on = front && shown > 0.001 && light > 0.01
      slot.style.visibility = on ? 'visible' : 'hidden'
      if (!on) return
      slot.style.transform = toPage(group, camera, size.width, size.height)
      slot.style.opacity = light.toFixed(3)
      slot.style.zIndex = mine || h > 0.02 ? '5' : '1'
      // The city stays on the middle phone for a moment, before its app opens.
      const open = i === 1 && !still ? MathUtils.smoothstep(ride.u, 1.98, 2.14) : shown * shown
      slot.style.setProperty('--open', open.toFixed(3))
      // Dark mode comes first and gives way to light mode as the power comes on, or at the visitor's wish.
      const dusk = 1 - MathUtils.smoothstep(ride.u, 2.44 + i * 0.06, 2.56 + i * 0.06)
      if (phones.chosen !== null && h > 0.02) s.night = still ? phones.chosen : MathUtils.damp(s.night, phones.chosen, 3.4, dt)
      else s.night = Math.abs(s.night - dusk) < 0.12 || still ? dusk : MathUtils.damp(s.night, dusk, 5, dt)
      const night = s.night < 0.004 ? 0 : s.night > 0.996 ? 1 : s.night
      if (night !== phones.night[i] || !slot.dataset.night) {
        phones.night[i] = night
        slot.dataset.night = night === 0 ? 'day' : night === 1 ? 'night' : 'both'
        // The edge between the two leans a little.
        const edge = (up: number) => ((night * 1.3 - 0.15 - up * 0.15) / 0.85) * 100
        slot.style.setProperty('--top', `${edge(1).toFixed(2)}%`)
        slot.style.setProperty('--foot', `${edge(0).toFixed(2)}%`)
      }
    })
  })

  return (
    <group userData={{ warmUp: true }}>
      {PHONES.map(({ id }, i) => (
        <group key={id} ref={(group) => void (groups.current[i] = group)} visible={false}>
          <mesh geometry={body}>
            <meshStandardMaterial color="#59606c" roughness={0.28} metalness={1} envMapIntensity={1.6} />
          </mesh>
          <mesh geometry={glass} position-z={FACE - 0.015}>
            <meshStandardMaterial color="#020306" roughness={0.12} metalness={0.2} />
          </mesh>
          {i === 1 && <mesh geometry={sheet} position-z={FACE + 0.004} material={city} />}
          {/* The back, for the moment it turns. */}
          <mesh geometry={glass} position-z={-FACE + 0.012}>
            <meshStandardMaterial color="#0b2740" roughness={0.35} metalness={0.6} envMapIntensity={1.5} />
          </mesh>
          <group position={[0.85, HEIGHT / 2 - 0.85, -FACE - 0.03]}>
            <mesh geometry={bump}>
              <meshStandardMaterial color="#0e2f4c" roughness={0.3} metalness={0.7} />
            </mesh>
            {[[-0.28, 0.28], [-0.28, -0.28], [0.28, 0]].map(([x, y]) => (
              <mesh key={y} position={[x, y, -0.06]} rotation-x={Math.PI / 2}>
                <cylinderGeometry args={[0.23, 0.25, 0.09, 28]} />
                <meshStandardMaterial color="#05070b" roughness={0.1} metalness={0.9} />
              </mesh>
            ))}
          </group>
          {/* Buttons on the side. */}
          {[[1, 1.35, 0.85], [-1, 1.75, 0.5], [-1, 1.05, 0.5]].map(([side, y, tall]) => (
            <mesh key={side + ' ' + y} position={[side * (WIDTH / 2 + RIM + 0.012), y, 0]}>
              <boxGeometry args={[0.05, tall, 0.11]} />
              <meshStandardMaterial color="#59606c" roughness={0.3} metalness={1} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  )
}
