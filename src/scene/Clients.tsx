import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Color, DynamicDrawUsage, Group, IcosahedronGeometry, InstancedMesh, MathUtils, Mesh, MeshPhysicalMaterial, Raycaster, ShaderMaterial, Vector2, Vector3, type PerspectiveCamera } from 'three'
import { CLIENT_AT, CLIENTS, gallery, RING } from '../journey'
import { COUNT, FLIGHT, FORMS } from './clientForms'
import { wall } from '../wall'
import { ride } from './ride'
import { Chapter, Glow } from './screens'

// The clients: one sculpture of 6,000 beads that floats over a ring drawn by the line, in
// the same dark space as the projects. The beads arrive as a calm sea of dots, the ceiling
// of the room before, and spiral up into the form. At the end they sink into the ring.
// Each company has its own form and its own light. The logos around it are on the page.

/** The light behind the sculpture, for each company. */
const LIGHTS = ['#3a22d8', '#1546d0', '#9a5a06', '#123a86', '#a80d36', '#1c3cc8']
const SIZE = 2.75

export function Clients({ still, light }: { still: boolean; light: boolean }) {
  const things = useMemo(() => {
    const material = new MeshPhysicalMaterial({ roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.25, envMapIntensity: 0.35 })
    // Every bead shines a little in its own colour, most at its edge. The blue light of the line would turn warm colours green.
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        'float edge = pow(1.0 - max(dot(normalize(vNormal), normalize(vViewPosition)), 0.0), 2.5); totalEmissiveRadiance += vColor.rgb * (0.07 + 0.55 * edge) + vec3(0.03, 0.14, 0.45) * edge;',
      )
    }
    const beads = new InstancedMesh(new IcosahedronGeometry(1, light ? 1 : 2), material, COUNT)
    beads.instanceMatrix.setUsage(DynamicDrawUsage)
    beads.setColorAt(0, new Color())
    beads.frustumCulled = false
    beads.count = 0
    const group = new Group().add(beads)
    group.position.set(...CLIENT_AT)
    group.scale.setScalar(SIZE)
    return { beads, group, data: null as Int16Array | null, tints: [] as Float32Array[] }
  }, [light])

  // The forms are loaded after everything that is needed earlier.
  useEffect(() => {
    let gone = false
    const load = async () => {
      const data = new Int16Array(await (await fetch(`${import.meta.env.BASE_URL}work/clients/shapes.bin`)).arrayBuffer())
      if (gone) return
      // Colours of every bead in every form.
      things.tints = FORMS.map((form, f) => {
        const palette = form.palette.map((c) => new Color(c))
        const smooth = f === 0 || f === 4
        const list = new Float32Array(COUNT * 3)
        const mix = new Color()
        for (let i = 0; i < COUNT; i++) {
          const c = data[(f * COUNT + i) * 4 + 3] / 1000
          if (smooth) {
            const k = MathUtils.clamp(c, 0, 0.9999) * (palette.length - 1)
            mix.lerpColors(palette[Math.floor(k)], palette[Math.floor(k) + 1], k % 1)
          } else mix.copy(palette[Math.round(c)])
          mix.toArray(list, i * 3)
        }
        return list
      })
      things.data = data
      things.beads.count = COUNT
    }
    const timer = setTimeout(() => load().catch(console.error), 2500)
    return () => {
      gone = true
      clearTimeout(timer)
    }
  }, [things])

  const own = useMemo(
    () => ({
      luck: Float32Array.from({ length: COUNT * 2 }, Math.random),
      now: new Float32Array(COUNT * 3),
      from: new Float32Array(COUNT * 3),
      shade: new Float32Array(COUNT * 3),
      shadeFrom: new Float32Array(COUNT * 3),
      form: -1, since: 99, turn: 0, spin: 0, bead: 0.03, push: 0, time: 0,
      p: new Vector3(), pointer: new Vector2(), caster: new Raycaster(), lean: new Vector2(), tint: new Color(LIGHTS[wall.form]), goal: new Color(),
    }),
    [],
  )
  const glow = useRef<Group>(null)

  useFrame(({ camera }, delta) => {
    const { beads, group, data, tints } = things
    const u = ride.u
    let [come, go] = gallery(u)
    if (still) [come, go] = [u >= CLIENTS && u < CLIENTS + 1 ? 1 : 0, 0]
    group.visible = come > 0 && go < 1
    if (!group.visible || !data) return
    const dt = Math.min(delta, 0.05)
    if (!still) own.time += dt
    const time = own.time
    const { luck, now, from, shade, shadeFrom, p, lean } = own

    // An upright phone has room above the logos, but less at the sides.
    const lens = camera as PerspectiveCamera
    const size = ride.narrow ? SIZE * Math.min(1, lens.aspect * 1.5) : SIZE
    group.scale.setScalar(size)
    // How far the sea has come in, and how far the sculpture has risen from it.
    const sea = MathUtils.smoothstep(come, 0, 0.22)
    const rise = MathUtils.clamp((come - 0.26) / 0.74, 0, 1)
    const [floor, ring] = [(RING.y - CLIENT_AT[1]) / size, RING.radius / size]

    if (wall.form !== own.form) {
      const first = own.form < 0
      own.form = wall.form
      own.since = first || still ? 99 : 0
      from.set(now)
      shadeFrom.set(shade)
      if (first) own.turn = FORMS[own.form].turn
    }
    own.since += dt
    const live = FORMS[own.form]
    const soft = still ? 1 : 1 - Math.exp(-3 * dt)
    // Forms without a front keep turning. When one with a front comes, it takes the short way round.
    if (!live.sway) own.spin += dt * 0.35 * (still ? 0 : 1)
    else own.spin += (Math.round(own.spin / (Math.PI * 2)) * Math.PI * 2 - own.spin) * soft
    own.turn += (live.turn + Math.sin(time * 0.45) * live.sway * (still ? 0 : 1) - own.turn) * soft
    own.bead += (live.bead - own.bead) * soft
    lean.x += ((wall.mouse ? wall.mouse[0] : 0) - lean.x) * soft
    lean.y += ((wall.mouse ? wall.mouse[1] : 0) - lean.y) * soft
    group.rotation.set((0.12 - lean.y * 0.16) * rise * (1 - go), own.turn + own.spin + lean.x * 0.35, 0)
    group.updateMatrixWorld()
    own.tint.lerp(own.goal.set(LIGHTS[own.form]), soft)
    for (const child of glow.current?.children ?? []) ((child as Mesh).material as ShaderMaterial).uniforms.uColor.value.copy(own.tint).multiplyScalar(0.8 * come * (1 - go))

    // Beads move out of the way of the mouse.
    own.push += ((wall.mouse && !still ? 1 : 0) - own.push) * soft
    if (wall.mouse) own.pointer.set(wall.mouse[0], wall.mouse[1])
    own.caster.setFromCamera(own.pointer, camera)
    const { origin: o, direction: d } = own.caster.ray.applyMatrix4(group.matrixWorld.clone().invert())

    const matrices = beads.instanceMatrix.array
    const colours = beads.instanceColor!.array
    const base = own.form * COUNT * 4
    const tint = tints[own.form]
    // The light of the ring climbs up through it now and then.
    const scan = -1.9 + ((time * 0.22) % 1) * 6
    for (let i = 0; i < COUNT; i++) {
      const [i3, i4] = [i * 3, base + i * 4]
      const [a, b] = [luck[i * 2], luck[i * 2 + 1]]
      p.set(data[i4] / 8000, data[i4 + 1] / 8000, data[i4 + 2] / 8000)
      let [big, bright] = [1, 1]
      const more = live.live?.(p, time, data[i4 + 3] / 1000)
      if (more) [big, bright] = [more.size ?? 1, more.light ?? 1]
      let k = 1
      if (own.since < FLIGHT) {
        // The change runs through the form from the top down, and swirls on its way.
        k = MathUtils.clamp((own.since / FLIGHT - (i / COUNT) * 0.32 - a * 0.1) / 0.58, 0, 1)
        k = k * k * k * (k * (k * 6 - 15) + 10)
        const x = from[i3] + (p.x - from[i3]) * k, y = from[i3 + 1] + (p.y - from[i3 + 1]) * k, z = from[i3 + 2] + (p.z - from[i3 + 2]) * k
        const arc = 4 * k * (1 - k)
        const wide = 1 + arc * (0.18 + b * 0.5)
        const w = arc * (0.7 + a * 0.5)
        const [c, s] = [Math.cos(w), Math.sin(w)]
        p.set((x * c - z * s) * wide, y + arc * (a - 0.5) * 0.7, (x * s + z * c) * wide)
        big = 1 + (big - 1) * k
        bright = 1 + (bright - 1) * k + arc * 1.2
      }
      now[i3] = p.x
      now[i3 + 1] = p.y
      now[i3 + 2] = p.z

      let near = 0
      if (own.push > 0.01) {
        const far = (p.x - o.x) * d.x + (p.y - o.y) * d.y + (p.z - o.z) * d.z
        const x = p.x - o.x - d.x * far, y = p.y - o.y - d.y * far, z = p.z - o.z - d.z * far
        const off = Math.hypot(x, y, z)
        if (off < 0.42) {
          near = own.push * (1 - off / 0.42) ** 2
          const f = (near * 0.3) / (off + 0.02)
          p.x += x * f
          p.y += y * f
          p.z += z * f
        }
      }
      let sunk = 1
      let blue = 0
      if (rise < 1) {
        // From the feet up. Every bead swims round the ring on its way.
        let q = MathUtils.clamp((rise - (1 - i / COUNT) ** 0.8 * 0.5 - a * 0.08) / 0.42, 0, 1)
        q = q * q * (3 - 2 * q)
        const away = ring * 0.7 + Math.sqrt(b) * 11
        const angle = a * 6.2832 + b * 40
        const x = Math.cos(angle) * away * (1 - q) + p.x * q, z = Math.sin(angle) * away * (1 - q) + p.z * q
        const [c, s] = [Math.cos((1 - q) * (1 + rise) * 1.3), Math.sin((1 - q) * (1 + rise) * 1.3)]
        const swell = Math.sin(away * 1.5 - time * 1.6) * 0.07 + Math.sin(angle * 3 + time) * 0.05
        p.set(x * c - z * s, (floor + swell) * (1 - q * q) + p.y * q * q, x * s + z * c)
        sunk = (0.5 + 0.5 * q) * sea
        blue = 1 - q
      }
      if (go > 0) {
        let q = MathUtils.clamp((go - (1 - i / COUNT) * 0.3 - a * 0.1) / 0.55, 0, 1)
        q = q * q * (3 - 2 * q)
        const angle = a * 6.2832
        const x = p.x + (Math.cos(angle) * ring - p.x) * q, z = p.z + (Math.sin(angle) * ring - p.z) * q
        const [c, s] = [Math.cos(q * 1.8), Math.sin(q * 1.8)]
        p.set(x * c - z * s, p.y + (floor - p.y) * q * q, x * s + z * c)
        sunk = 1 - q * 0.55 - MathUtils.smoothstep(go, 0.8, 1) * 0.45
        blue = q
      }

      const r = own.bead * big * 1.02 * sunk
      const m = i * 16
      matrices[m] = matrices[m + 5] = matrices[m + 10] = r
      matrices[m + 12] = p.x
      matrices[m + 13] = p.y
      matrices[m + 14] = p.z
      const pass = still ? 0 : Math.exp(-((p.y - scan) ** 2) * 14) * 0.5 + Math.exp((floor - p.y) * 2.6) * 0.55
      const lit = bright + near * 1.5
      for (let j = 0; j < 3; j++) {
        shade[i3 + j] = shadeFrom[i3 + j] + (tint[i3 + j] - shadeFrom[i3 + j]) * k
        colours[i3 + j] = shade[i3 + j] * lit * (1 - blue * 0.7) + (pass + blue * 1.1) * (j === 0 ? 0.2 : j === 1 ? 0.6 : 1.3)
      }
    }
    beads.instanceMatrix.needsUpdate = true
    beads.instanceColor!.needsUpdate = true
  })

  return (
    <Chapter index={CLIENTS} before={0.3} after={0.05}>
      <group ref={glow}>
        <Glow at={[0, -1.6, -684]} size={[62, 40]} color="#1546d0" />
      </group>
      <primitive object={things.group} />
    </Chapter>
  )
}
