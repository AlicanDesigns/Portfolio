import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Environment, Lightformer, PerformanceMonitor } from '@react-three/drei'
import { Bloom, EffectComposer, Noise, ToneMapping, Vignette } from '@react-three/postprocessing'
import { DepthOfFieldEffect, EffectPass, ToneMappingMode } from 'postprocessing'
import { Color, MathUtils, PerspectiveCamera, Vector2, Vector3, Vector4 } from 'three'
import { APOLLO, cameraAt, CHAT, CLIENT_AT, CLIENTS, darkAt, lampAt, leanAt, PGE, QUOTE_GAP, quoteWeight, restAt, scroll, SHOP, SPE, THREAD, threadAt, threadShapes, threadSides } from '../journey'
import { Apollo } from './Apollo'
import { Atmosphere } from './Atmosphere'
import { Clients } from './Clients'
import { Chat, MOON, MOON_RADIUS, MOONLIGHT } from './Chat'
import { Contact, Voices } from './Ending'
import { GuideLine } from './GuideLine'
import { Hero } from './Hero'
import { LensEffect } from './lens'
import { Locomotive } from './Locomotive'
import { Pge } from './Pge'
import { wayAt } from '../wave'
import { ride } from './ride'
import { Preload } from './screens'
import { ShopMap } from './ShopMap'
import { Soundtrack } from './Soundtrack'
import { Tunnel } from './Tunnel'
import { VoiceStrings } from './VoiceStrings'

// The depth blur focuses on the screens, so the designs on them stay sharp:
// [chapter, from, place].
const FOCUS: [number, number, Vector3][] = [
  [PGE, -0.82, new Vector3(5.1, -17.6, -105.2)],
  [SHOP, 0.28, new Vector3(8, -18, -273)],
  [SPE, 0.1, new Vector3(0, -21, -358)],
  [CHAT, 0.08, new Vector3(4, -25.6, -430.5)],
  [APOLLO, 0.05, new Vector3(5.4, -20, -492)],
  [CLIENTS, 0, new Vector3(...CLIENT_AT)],
]

const HERO_AT = wayAt(40)

function CameraRig({ still }: { still: boolean }) {
  const sway = useMemo(() => ({ x: 0, y: 0 }), [])
  const last = useMemo(() => new Vector3(0, 0, 11), [])
  const heading = useMemo(() => new Vector3(), [])
  const started = useRef(false)
  const age = useRef(0)
  const again = useRef(ride.again)

  useFrame(({ camera, clock, pointer, size }, delta) => {
    const dt = Math.min(delta, 0.05)
    // Reduced motion: no ride, just one calm view per chapter.
    // A link to a chapter further on also starts there, without flying past everything.
    if (still) ride.u = restAt(scroll.u)
    else if (!started.current || again.current !== ride.again) {
      // The first picture, or straight back to the start: the opening shot plays from its beginning.
      if (started.current) age.current = 0
      started.current = false
      again.current = ride.again
      ride.u = scroll.u
      ride.quote = scroll.quote
    }
    else ride.u = MathUtils.damp(ride.u, scroll.u, 5, dt)
    ride.narrow = size.width < size.height
    ride.quote = still ? scroll.quote : MathUtils.damp(ride.quote, scroll.quote, 4, dt)
    cameraAt(ride.u, camera.position, ride.look, ride.narrow)
    const along = ride.quote * QUOTE_GAP * quoteWeight(ride.u)
    camera.position.x += along
    ride.look.x += along
    ride.focus.copy(ride.look)
    ride.calm = quoteWeight(ride.u)
    // The mouth of the tunnel is sharp, and the threads close to the camera are not.
    ride.focus.lerp(HERO_AT, 1 - MathUtils.smoothstep(ride.u, 0.1, 0.5))
    for (const [chapter, from, place] of FOCUS) {
      const t = ride.u - chapter
      const near = MathUtils.smoothstep(t, from, from + 0.1) * (1 - MathUtils.smoothstep(t, 0.76, 0.86))
      ride.calm = Math.max(ride.calm, near)
      if (near > 0) ride.focus.lerp(chapter === SPE ? place.setX(camera.position.x) : place, near)
    }
    const speed = still || !started.current ? 0 : camera.position.distanceTo(last) / Math.max(dt, 0.001) / 60
    ride.speed = MathUtils.damp(ride.speed, speed, 6, dt)
    if (!still) {
      // Where we are heading, on screen: the streaks start there.
      heading.copy(camera.position).sub(last)
      if (heading.length() > 0.004) {
        heading.normalize().multiplyScalar(20).add(camera.position).project(camera)
        const inFront = heading.z < 1 && ride.u > 2
        ride.heading.x = MathUtils.damp(ride.heading.x, inFront ? MathUtils.clamp(heading.x, -0.5, 0.5) : 0, 4, dt)
        ride.heading.y = MathUtils.damp(ride.heading.y, inFront ? MathUtils.clamp(heading.y, -0.5, 0.5) : 0, 4, dt)
      }
    }
    last.copy(camera.position)
    started.current = true
    if (!still) {
      sway.x = MathUtils.damp(sway.x, pointer.x * 0.6, 2.5, dt)
      sway.y = MathUtils.damp(sway.y, pointer.y * 0.35, 2.5, dt)
      // In the hero the mouse moves the camera much further, so the depth of space shows.
      const wide = 1 + 1.6 * (1 - MathUtils.smoothstep(ride.u, 0, 0.3))
      camera.position.x += sway.x * wide
      camera.position.y += sway.y * wide
    }
    if (!still) {
      // The opening shot: a slow push towards the wave, then the camera never quite stands still.
      age.current = ride.hurry ? 99 : age.current + dt
      const hero = 1 - MathUtils.smoothstep(ride.u, 0, 0.35)
      const t = clock.elapsedTime
      const left = Math.max(1 - age.current / 6.5, 0) ** 3
      camera.position.x += (Math.sin(t * 0.19) * 0.32 - left * 2.6) * hero
      camera.position.y += (Math.sin(t * 0.143 + 1) * 0.2 - left * 1.3) * hero
      camera.position.z += (Math.sin(t * 0.11) * 0.3 + left * 5.5) * hero
    }
    camera.lookAt(ride.look)
    // Lean into the ride a little, like a camera on a rail.
    if (!still) camera.rotateZ(leanAt(ride.u))

    // Narrow screens see a wider angle, so the objects still fit.
    const lens = camera as PerspectiveCamera
    // In the tunnel the view widens, so it rushes past.
    const rush = still ? 0 : MathUtils.smoothstep(ride.u, 0.1, 0.5) * (1 - MathUtils.smoothstep(ride.u, 0.9, 1.4))
    const fov = (ride.narrow ? 68 : 45) + 17 * rush
    if (Math.abs(lens.fov - fov) > 0.01) {
      lens.fov = fov
      lens.updateProjectionMatrix()
    }
  }, -1)

  return null
}

function Effects({ still, small, simple }: { still: boolean; small: boolean; simple: boolean }) {
  const camera = useThree((state) => state.camera)
  // The lens gets a pass of its own, so the glow after it follows the bent picture.
  const { lens, lensPass } = useMemo(() => {
    const lens = new LensEffect()
    return { lens, lensPass: new EffectPass(camera, lens) }
  }, [camera])
  const blurring = useMemo(() => {
    if (small) return null
    const effect = new DepthOfFieldEffect(camera, { worldFocusRange: 21, bokehScale: 3.2, resolutionScale: 0.75 })
    effect.target = ride.focus
    return { blur: effect, pass: new EffectPass(camera, effect) }
  }, [camera, small])
  useEffect(() => () => blurring?.pass.dispose(), [blurring])
  // Switched off, not taken out, if the computer turns out to be slow: that costs no time.
  useEffect(() => {
    if (blurring) blurring.pass.enabled = !simple
  }, [blurring, simple])

  const twin = useMemo(() => {
    const spots = [0, 1].map(() => Array.from({ length: THREAD }, () => new Vector2()))
    return { ghost: new PerspectiveCamera(), base: new Vector3(), look: new Vector3(), place: new Vector3(), spots }
  }, [])
  const light = useMemo(() => ({ place: new Vector3(), color: new Color(), thread: Array.from({ length: THREAD }, () => new Vector2()), threadOn: new Vector3(), lamp: new Vector4(), lampOn: new Vector2() }), [])
  useFrame(({ clock, camera }) => {
    if (blurring) {
      // In the yard both the screen at the back and the locomotives in front should be sharp.
      const yard = MathUtils.smoothstep(ride.u, 3.2, 3.36) * (1 - MathUtils.smoothstep(ride.u, 3.62, 3.78))
      // The lightning on the towers is far behind the phones, and has to be crisp.
      const storm = MathUtils.smoothstep(ride.u, 2.28, 2.34) * (1 - MathUtils.smoothstep(ride.u, 2.6, 2.74))
      // The threads of the tunnel are fine, and should stay crisp.
      const tunnel = MathUtils.smoothstep(ride.u, 0.1, 0.3) * (1 - MathUtils.smoothstep(ride.u, 1.5, 1.9))
      // So should the voice and the strings it becomes.
      const voices = MathUtils.smoothstep(ride.u, 5.6, 5.7) * (1 - MathUtils.smoothstep(ride.u, 6.14, 6.26))
      blurring.blur.bokehScale = 3.2 * (1 - Math.max(0.8 * yard, 0.8 * storm, tunnel, voices))
    }
    // The way to the first project keeps its own, stronger streak. Later there are designs to read.
    const most = ride.u < 2 ? 0.2 * (1 - ride.calm) : 0.15 * (1 - ride.calm * 0.7)
    const streak = still ? 0 : MathUtils.clamp((ride.speed - 0.03) * 1.7, 0, most)
    // The line as it looks from both sides of the cut, and on its way from one shape to the other.
    const thread = still ? null : threadAt(ride.u)
    if (thread) {
      const { ghost, base, look, place, spots } = twin
      ghost.projectionMatrix.copy(camera.projectionMatrix)
      cameraAt(ride.u, base, look, ride.narrow)
      const sway = base.subVectors(camera.position, base)
      threadSides(ride.u).forEach((u, side) => {
        cameraAt(u, ghost.position, look, ride.narrow)
        ghost.position.add(sway)
        ghost.lookAt(look)
        ghost.rotateZ(leanAt(u))
        ghost.updateMatrixWorld()
        threadShapes[side].forEach((point, i) => {
          place.copy(point).project(ghost)
          spots[side][i].set(place.x * 0.5 + 0.5, place.y * 0.5 + 0.5)
        })
      })
      light.thread.forEach((spot, i) => spot.lerpVectors(spots[0][i], spots[1][i], thread.swing))
      light.threadOn.set(thread.on, thread.dark, thread.swing)
    } else light.threadOn.set(0, 0, 0)
    const lamp = still ? null : lampAt(ride.u)
    if (lamp) {
      const { place, color } = light
      place.copy(lamp.before ? ride.headlight : MOON).project(camera)
      const x = MathUtils.lerp(MathUtils.clamp(place.x, -2, 2) * 0.5 + 0.5, 0.5, lamp.middle)
      const y = MathUtils.lerp(MathUtils.clamp(place.y, -2, 2) * 0.5 + 0.5, 0.5, lamp.middle)
      // As large as the real moon when it hands over to it.
      const unit = 2 * Math.tan(MathUtils.degToRad((camera as PerspectiveCamera).fov / 2))
      place.copy(MOON).applyMatrix4(camera.matrixWorldInverse)
      const size = lamp.before ? 0.006 : MOON_RADIUS / (-place.z * unit)
      light.lamp.set(x, y, MathUtils.lerp(size, 0.1, lamp.middle), lamp.before ? 1 - lamp.middle * 0.8 : 0.2 * lamp.middle)
      color.set('#ffe9c4').lerp(MOONLIGHT, MathUtils.smoothstep(ride.u, CHAT - 0.015, CHAT + 0.03))
      light.lampOn.set(lamp.on, lamp.dark)
    } else light.lampOn.set(0, 0)
    lens.set({
      thread: light.thread,
      threadOn: light.threadOn,
      lamp: light.lamp,
      lampOn: light.lampOn,
      lampColor: light.color,
      dark: still ? 0 : darkAt(ride.u),
      streak,
      clock: clock.elapsedTime,
      heading: ride.heading,
    })
  })

  return (
    <EffectComposer multisampling={small ? 2 : 4}>
      {blurring ? <primitive object={blurring.pass} /> : <></>}
      <primitive object={lensPass} />
      <Bloom mipmapBlur intensity={0.95} luminanceThreshold={1} luminanceSmoothing={0.3} radius={0.86} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <Vignette offset={0.22} darkness={0.78} />
      <Noise premultiply opacity={0.14} />
    </EffectComposer>
  )
}

const World = memo(function World({ still, light, simple }: { still: boolean; light: boolean; simple: boolean }) {
  return (
    <>
      <CameraRig still={still} />
      {/* Studio lights that only show up as reflections in the glass. */}
      <Environment resolution={128} frames={1}>
        <Lightformer form="rect" intensity={2.2} color="#cfe0ff" position={[-6, 5, 4]} scale={[8, 0.6, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={1.4} color="#ffffff" position={[7, 2, 3]} scale={[0.5, 7, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={0.8} color="#7f9bff" position={[0, -6, 2]} scale={[10, 0.5, 1]} target={[0, 0, 0]} />
      </Environment>
      <Atmosphere dust={light ? 6000 : 26000} still={still} />
      <GuideLine still={still} />
      <Hero still={still} light={simple} />
      <Pge still={still} />
      <ShopMap still={still} light={simple} />
      <Tunnel />
      <Locomotive still={still} />
      <Chat still={still} />
      <Apollo still={still} />
      <VoiceStrings still={still} />
      <Voices still={still} light={light} />
      <Clients still={still} light={light} />
      <Contact />
      <Soundtrack still={still} />
      <Preload samples={light ? 2 : 4} />
      <Effects still={still} small={light} simple={simple} />
    </>
  )
})

/** Redrawn by React only when one of these settings changes, never because the page moved on a chapter. */
export default memo(function Scene({ still, light, paused }: { still: boolean; light: boolean; paused: boolean }) {
  // Starts at full quality and steps down once if the frame rate can't keep up.
  const [slow, setSlow] = useState(false)
  const simple = light || slow

  return (
    <Canvas
      camera={{ position: [0, 0, 11], fov: 45, near: 0.1, far: 480 }}
      frameloop={paused ? 'never' : 'always'}
      dpr={slow ? 1 : light ? [1, 1.25] : [1, 2]}
      gl={{ antialias: false, powerPreference: 'high-performance' }}
      eventSource={document.getElementById('root')!}
      eventPrefix="client"
    >
      <PerformanceMonitor bounds={() => [42, 1000]} onDecline={() => setSlow(true)} />
      <World still={still} light={light} simple={simple} />
    </Canvas>
  )
})
