import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, Euler, Group, MathUtils, Matrix3, Matrix4, Mesh, Plane, Points, Raycaster, ShaderMaterial, SphereGeometry, Vector3 } from 'three'
import { HOLE, holeLift } from '../journey'
import { carousel, TILT } from '../carousel'
import { play } from '../sound'
import { ride } from './ride'
import { galaxyFragment, galaxyVertex, planetFragment, planetVertex, skyFragment, skyVertex, tunnelFragment } from './space'

// The hero: a black hole in the heart of a galaxy.
// - The hole bends light for real: for every pixel a ray is followed around it, so the
//   glowing disk behind it appears above and below, and the stars smear into a ring.
// - The galaxy around it is made of stars in 3D. They rise towards the mouse, and a
//   click sends a wave through all of them.
// - Scrolling lets the camera fall in. Inside is a tunnel of light, and at its far end
//   the valley of the first project opens up.

/** The radius of the hole itself. Everything around it is measured in this unit. */
const SIZE = 0.98
const PHONE_HOLE = new Vector3(0, 4.3, -9)

const random = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647

/** Stars in two spiral arms, or, with large soft ones, the gas between them. */
function makeGalaxy(count: number, gas: boolean) {
  const next = random(gas ? 91 : 17)
  const bell = () => (next() + next() + next() - 1.5) / 1.5
  const place = new Float32Array(count * 3)
  const look = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    const r = 10 + 27 * next() ** (gas ? 0.9 : 1.25)
    const arm = Math.floor(next() * 2) * Math.PI
    // Tight along the middle of each arm, with loose stars in between.
    const loose = !gas && next() < 0.28
    const spread = loose ? next() * Math.PI * 2 : bell() * (gas ? 0.4 : 0.62)
    const angle = arm + Math.log(r / 10) * 2.7 + spread
    place.set([r, angle, bell() * (gas ? 0.35 : 0.5 + (loose ? 1.6 : 0)) * (0.5 + r * 0.03)], i * 3)
    look.set([next(), next(), loose ? 1 : Math.min(Math.abs(spread) * 1.6, 1)], i * 3)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(place, 3))
  geometry.setAttribute('aLook', new BufferAttribute(look, 3))
  return geometry
}

const PLANETS: { at: [number, number, number]; phone: [number, number, number]; size: number; kind: number }[] = [
  { at: [8.6, -5.9, -0.5], phone: [5.3, -2.3, -1], size: 3.5, kind: 0 },
  { at: [-14.6, 5.4, -14], phone: [-3.3, 7.6, -6], size: 0.62, kind: 1 },
]

export function Hero({ still, light }: { still: boolean; light: boolean }) {
  const { gl } = useThree()
  // Decided once. If the computer turns out to be slow later on, only the number of stars
  // and steps goes down: building everything anew would freeze the page.
  const [few] = useState(light)
  const { root, sky, tunnel, stars, planets, shared } = useMemo(() => {
    const shared = {
      uTime: { value: 0 },
      uHole: { value: HOLE.clone() },
      uSize: { value: SIZE },
      /** From the world to the hole's own space, where the disk lies flat. */
      uInto: { value: new Matrix3() },
      uOut: { value: new Matrix3() },
      /** 0 to 1 while everything lights up after loading. */
      uBorn: { value: 0 },
      /** How far the wave of the last click has run, and how strong it still is. */
      uWave: { value: -10 },
      uPower: { value: 0 },
      /** Where the mouse points on the disk, and how much it counts. */
      uMouse: { value: new Vector3() },
      uTouch: { value: 0 },
      /** How far it has been turned, together with the projects. */
      uSpin: { value: 0 },
      uPixels: { value: 1000 },
      /** How many steps a ray around the hole may take. */
      uSteps: { value: 110 },
    }
    const sky = new Mesh(
      new SphereGeometry(50, 32, 24),
      new ShaderMaterial({ uniforms: shared, vertexShader: skyVertex, fragmentShader: skyFragment, side: BackSide, depthWrite: false, depthTest: false }),
    )
    sky.renderOrder = -0.9
    const tunnel = new Mesh(
      new SphereGeometry(5, 32, 24),
      new ShaderMaterial({
        uniforms: { uTime: shared.uTime, uTravel: { value: 0 }, uShow: { value: 0 }, uExit: { value: 0 }, uView: { value: new Matrix4() } },
        vertexShader: skyVertex,
        fragmentShader: tunnelFragment,
        side: BackSide,
        transparent: true,
        depthWrite: false,
        depthTest: false,
      }),
    )
    tunnel.renderOrder = 60
    const layer = (count: number, gas: boolean) => {
      const points = new Points(
        makeGalaxy(count, gas),
        new ShaderMaterial({ uniforms: { ...shared, uGas: { value: gas ? 1 : 0 } }, vertexShader: galaxyVertex, fragmentShader: galaxyFragment, transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending }),
      )
      points.renderOrder = gas ? 1 : 2
      return points
    }
    const stars = [layer(few ? 260 : 750, true), layer(few ? 45000 : 170000, false)]
    const planets = PLANETS.map(({ size, kind }) => {
      const group = new Group()
      const uniforms = { ...shared, uKind: { value: kind }, uAir: { value: 0 } }
      const body = new Mesh(new SphereGeometry(size, 96, 64), new ShaderMaterial({ uniforms, vertexShader: planetVertex, fragmentShader: planetFragment, transparent: true }))
      body.renderOrder = 3
      group.add(body)
      if (kind === 0) {
        // The glow of its air, on a slightly larger shell.
        const air = new Mesh(new SphereGeometry(size * 1.09, 96, 64), new ShaderMaterial({ uniforms: { ...uniforms, uAir: { value: 1 } }, vertexShader: planetVertex, fragmentShader: planetFragment, transparent: true, depthWrite: false, side: BackSide, blending: AdditiveBlending }))
        air.renderOrder = 4
        group.add(air)
      }
      return group
    })
    const root = new Group()
    root.add(sky, ...stars, ...planets)
    root.userData.warmUp = tunnel.userData.warmUp = true
    for (const mesh of [sky, tunnel, ...stars]) mesh.frustumCulled = false
    return { root, sky, tunnel, stars, planets, shared }
  }, [few])

  useEffect(() => {
    shared.uSteps.value = light ? 56 : 110
    stars.forEach((layer, i) => layer.geometry.setDrawRange(0, light ? [260, 45000][i] : Infinity))
  }, [light, shared, stars])

  const click = useRef(-99)
  const idle = useRef(99)
  const age = useRef(0)
  const tools = useMemo(() => ({ lean: new Euler(), turn: new Matrix4(), ray: new Raycaster(), disk: new Plane(), up: new Vector3(), hit: new Vector3(), at: new Vector3() }), [])

  useEffect(() => {
    if (still) return
    const onMove = (event: PointerEvent) => {
      if (event.pointerType === 'mouse') idle.current = 0
    }
    const onClick = (event: MouseEvent) => {
      if (carousel.used || ride.u > 0.05 || location.hash.startsWith('#work/') || (event.target as Element).closest?.('a, button, dialog')) return
      click.current = age.current
      play('pop')
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('click', onClick)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('click', onClick)
    }
  }, [still])

  useFrame(({ camera, pointer, size }, delta) => {
    const u = ride.u
    const dt = Math.min(delta, 0.05)
    if (still) age.current = 20
    else age.current += dt
    idle.current += dt
    const t = (shared.uTime.value = age.current)

    // The tunnel covers everything while the scenery behind it is exchanged.
    root.visible = u < 0.62
    tunnel.visible = !still && u > 0.46 && u < 1.75
    if (tunnel.visible) {
      const s = tunnel.material.uniforms
      s.uShow.value = MathUtils.smoothstep(u, 0.46, 0.6)
      s.uTravel.value = u * 26
      s.uExit.value = MathUtils.smoothstep(u, 0.98, 1.7) ** 2 * 3.4
      camera.updateMatrixWorld()
      s.uView.value.copy(camera.matrixWorldInverse)
      tunnel.position.copy(camera.position)
    }
    if (!root.visible) return

    // Beside the text, or above it on upright screens. In the fall it lies on the camera's path.
    const fall = MathUtils.smoothstep(u, 0.02, 0.3)
    shared.uHole.value.copy(ride.narrow ? PHONE_HOLE : HOLE)
    // In the middle of the picture, where the carousel turns around it.
    if (!ride.narrow) shared.uHole.value.x = 0
    if (!ride.narrow) shared.uHole.value.y += 1.3
    if (!ride.narrow) shared.uHole.value.y += holeLift(size.height)
    shared.uHole.value.lerp(HOLE, fall)
    shared.uSize.value = SIZE * (ride.narrow ? MathUtils.lerp(0.8, 1, fall) : 1)
    tools.turn.makeRotationFromEuler(tools.lean.set(TILT.x + carousel.tip, 0, TILT.z))
    shared.uSpin.value = carousel.spin
    shared.uOut.value.setFromMatrix4(tools.turn)
    shared.uInto.value.copy(shared.uOut.value).transpose()
    shared.uBorn.value = still ? 1 : MathUtils.smootherstep(t, 0.15, 3.2)
    shared.uWave.value = (t - click.current) * 15
    shared.uPower.value = still ? 0 : Math.exp(-(t - click.current) * 1.1)
    shared.uPixels.value = size.height * gl.getPixelRatio()

    // Where the mouse meets the plane of the galaxy. By itself, a slow wanderer takes its place.
    tools.disk.setFromNormalAndCoplanarPoint(tools.up.set(0, 1, 0).applyMatrix3(shared.uOut.value), shared.uHole.value)
    tools.ray.setFromCamera(pointer, camera)
    const found = idle.current < 4 && tools.ray.ray.intersectPlane(tools.disk, tools.hit)
    if (found) tools.at.copy(tools.hit).sub(shared.uHole.value).applyMatrix3(shared.uInto.value).divideScalar(shared.uSize.value)
    else tools.at.set(Math.cos(t * 0.35) * 17, 0, Math.sin(t * 0.35) * 17)
    shared.uMouse.value.lerp(tools.at, 1 - Math.exp(-5 * dt))
    shared.uTouch.value = MathUtils.damp(shared.uTouch.value, still ? 0 : found ? 1 : 0.55, 3, dt)

    sky.position.copy(camera.position)
    for (const layer of stars) layer.visible = u < 0.5
    PLANETS.forEach(({ at, phone }, i) => {
      const [x, y, z] = ride.narrow ? phone : at
      planets[i].position.set(ride.narrow ? x : x * MathUtils.clamp(size.width / size.height / 1.75, 0.7, 1.15), y, z)
      planets[i].visible = u < 0.4
      planets[i].rotation.set(0.3, t * 0.02, 0.25)
    })
  }, -0.5)

  return (
    <>
      <primitive object={root} />
      <primitive object={tunnel} />
    </>
  )
}
