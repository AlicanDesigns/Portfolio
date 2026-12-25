import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Color, DynamicDrawUsage, Group, IcosahedronGeometry, InstancedMesh, MathUtils, Mesh, MeshPhysicalMaterial, Raycaster, ShaderMaterial, Vector2, Vector3, type PerspectiveCamera } from 'three'
import { CLIENT_LINE, CLIENTS, gallery } from '../journey'
import { COUNT, FLIGHT, FORMS } from './clientForms'
import { wall } from '../wall'
import { ride } from './ride'
import { Chapter, Glow } from './screens'

// The clients: one sculpture of 6,000 beads that floats on the line, in the same dark
// space as the projects. It takes a form from the field of each company in turn, and the
// light behind it takes the colour of that company. The logos around it are on the page.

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
    group.position.set(...CLIENT_LINE)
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
      p: new Vector3(), pointer: new Vector2(), caster: new Raycaster(), lean: new Vector2(), tint: new Color(LIGHTS[0]), goal: new Color(),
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
    group.position.y = CLIENT_LINE[1] + (ride.narrow ? 3.1 : 0.12)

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
    group.rotation.set(0.2 - lean.y * 0.16, own.turn + own.spin + lean.x * 0.35, 0)
    group.updateMatrixWorld()
    own.tint.lerp(own.goal.set(LIGHTS[own.form]), soft)
    for (const child of glow.current?.children ?? []) ((child as Mesh).material as ShaderMaterial).uniforms.uColor.value.copy(own.tint).multiplyScalar(0.8 * come * (1 - go))

    // Beads move out of the way of the mouse.
    own.push += ((wall.mouse && !still ? 1 : 0) - own.push) * soft
    if (wall.mouse) own.pointer.set(wall.mouse[0], wall.mouse[1])
    own.caster.setFromCamera(own.pointer, camera)
    const { origin: o, direction: d } = own.caster.ray.applyMatrix4(group.matrixWorld.clone().invert())

    const arrive = 1 - (1 - come) ** 3
    const leave = go * go * (3 - 2 * go)
    const matrices = beads.instanceMatrix.array
    const colours = beads.instanceColor!.array
    const base = own.form * COUNT * 4
    const tint = tints[own.form]
    // The current of the line runs through all of it.
    const spark = -2.6 + ((time * 0.75) % 1.9) * 2.8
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
      if (arrive < 1) p.multiplyScalar(1 + (1 - arrive) * (1.5 + a * 5))
      if (leave > 0) p.multiplyScalar(1 - leave * 0.96)

      const r = own.bead * big * 1.02
      const m = i * 16
      matrices[m] = matrices[m + 5] = matrices[m + 10] = r
      matrices[m + 12] = p.x
      matrices[m + 13] = p.y
      matrices[m + 14] = p.z
      const pass = still ? 0 : Math.exp(-((p.x - spark) ** 2) * 16 - p.y * p.y * 1.4) * 2.2
      const lit = bright + near * 1.5
      for (let j = 0; j < 3; j++) {
        shade[i3 + j] = shadeFrom[i3 + j] + (tint[i3 + j] - shadeFrom[i3 + j]) * k
        colours[i3 + j] = shade[i3 + j] * lit + pass * (j === 0 ? 0.25 : j === 1 ? 0.6 : 1.2)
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
