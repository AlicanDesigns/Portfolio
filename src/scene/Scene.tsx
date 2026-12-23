import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Environment, Lightformer, PerformanceMonitor } from '@react-three/drei'
import { Bloom, EffectComposer, Noise, ToneMapping, Vignette } from '@react-three/postprocessing'
import { DepthOfFieldEffect, EffectPass, ToneMappingMode } from 'postprocessing'
import { MathUtils, PerspectiveCamera, Vector3 } from 'three'
import { APOLLO, cameraAt, CHAT, darkAt, foldAt, leadAt, clientWeight, liquidAt, PGE, QUOTE_GAP, quoteWeight, restAt, rushAt, scroll, SHOP, SPE } from '../journey'
import { Apollo } from './Apollo'
import { Atmosphere } from './Atmosphere'
import { Chat } from './Chat'
import { DesignCanvas } from './DesignCanvas'
import { Clients, Contact, Voices } from './Ending'
import { GuideLine } from './GuideLine'
import { LensEffect } from './lens'
import { Locomotive } from './Locomotive'
import { Panels } from './Panels'
import { Pge } from './Pge'
import { ride } from './ride'
import { Chapter, Preload } from './screens'
import { ShopMap } from './ShopMap'
import { Tangle } from './Tangle'

// The depth blur focuses on the screens, so the designs on them stay sharp:
// [chapter, from, place].
const FOCUS: [number, number, Vector3][] = [
  [PGE, -0.35, new Vector3(5.1, -17.6, -105.2)],
  [SHOP, 0.5, new Vector3(8, -18.7, -280)],
  [SPE, 0.1, new Vector3(0, -21, -358)],
  [CHAT, 0.08, new Vector3(4, -25.6, -430.5)],
  [APOLLO, 0.05, new Vector3(5.4, -20, -492)],
]

function CameraRig({ still }: { still: boolean }) {
  const sway = useMemo(() => ({ x: 0, y: 0 }), [])
  const last = useMemo(() => new Vector3(0, 0, 11), [])
  const heading = useMemo(() => new Vector3(), [])
  const ahead = useMemo(() => new Vector3(), [])
  const started = useRef(false)

  useFrame(({ camera, pointer, size }, delta) => {
    const dt = Math.min(delta, 0.05)
    // Reduced motion: no ride, just one calm view per chapter.
    // A link to a chapter further on also starts there, without flying past everything.
    if (still) ride.u = restAt(scroll.u)
    else if (!started.current) ride.u = scroll.u
    else ride.u = MathUtils.damp(ride.u, scroll.u, 5, dt)
    ride.narrow = size.width < size.height
    ride.quote = still ? scroll.quote : MathUtils.damp(ride.quote, scroll.quote, 4, dt)
    cameraAt(ride.u, camera.position, ride.look, ride.narrow)
    const along = ride.quote * QUOTE_GAP * quoteWeight(ride.u)
    camera.position.x += along
    ride.look.x += along
    ride.focus.copy(ride.look)
    // In the dive, the wireframes flying ahead are what is sharp.
    if (ride.u < 2) {
      ahead.copy(ride.look).sub(camera.position).normalize().multiplyScalar(ride.narrow ? 20 : 15.5).add(camera.position)
      ride.focus.lerp(ahead, MathUtils.smoothstep(ride.u, 0.2, 0.7))
    }
    ride.calm = Math.max(quoteWeight(ride.u), clientWeight(ride.u))
    for (const [chapter, from, place] of FOCUS) {
      const t = ride.u - chapter
      const near = MathUtils.smoothstep(t, from, from + 0.1) * (1 - MathUtils.smoothstep(t, 0.85, 0.95))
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
      // Between chapters the line leads the way.
      const lead = leadAt(ride.u) * 0.72
      if (lead > 0) ride.look.lerp(ride.tip, lead)
    }
    last.copy(camera.position)
    started.current = true
    if (!still) {
      sway.x = MathUtils.damp(sway.x, pointer.x * 0.6, 2.5, dt)
      sway.y = MathUtils.damp(sway.y, pointer.y * 0.35, 2.5, dt)
      camera.position.x += sway.x
      camera.position.y += sway.y
    }
    camera.lookAt(ride.look)
    // Lean into the ride a little, like a camera on a rail.
    if (!still) camera.rotateZ(Math.sin(ride.u * Math.PI * 2) * MathUtils.lerp(0.07, 0.035, MathUtils.smoothstep(ride.u, 1, 2)))

    // Narrow screens see a wider angle, so the objects still fit.
    const lens = camera as PerspectiveCamera
    const fov = ride.narrow ? 68 : 45
    if (lens.fov !== fov) {
      lens.fov = fov
      lens.updateProjectionMatrix()
    }
  }, -1)

  return null
}

function Effects({ still, depthBlur }: { still: boolean; depthBlur: boolean }) {
  const camera = useThree((state) => state.camera)
  // The lens gets a pass of its own, so the glow after it follows the bent picture.
  const { lens, lensPass } = useMemo(() => {
    const lens = new LensEffect()
    return { lens, lensPass: new EffectPass(camera, lens) }
  }, [camera])
  const blur = useMemo(() => {
    if (!depthBlur) return null
    const effect = new DepthOfFieldEffect(camera, { worldFocusRange: 21, bokehScale: 3.2, resolutionScale: 0.75 })
    effect.target = ride.focus
    return effect
  }, [camera, depthBlur])
  useEffect(() => () => blur?.dispose(), [blur])

  useFrame(({ clock }) => {
    // The way to the first project keeps its own, stronger streak. Later there are designs to read.
    const most = ride.u < 2 ? 0.2 * (1 - ride.calm) : 0.15 * (1 - ride.calm * 0.7)
    const streak = still ? 0 : MathUtils.clamp((ride.speed - 0.03) * 1.7, 0, most)
    const rush = still ? 0 : rushAt(ride.u) * MathUtils.clamp(ride.speed * 5, 0, 1) * 0.1
    lens.set({
      liquid: still ? 0 : liquidAt(ride.u),
      fold: still ? 0 : foldAt(ride.u),
      dark: still ? 0 : darkAt(ride.u),
      streak: streak + rush,
      clock: clock.elapsedTime,
      heading: ride.heading,
    })
  })

  return (
    <EffectComposer multisampling={depthBlur ? 4 : 2}>
      {blur ? <primitive object={blur} /> : <></>}
      <primitive object={lensPass} />
      <Bloom mipmapBlur intensity={0.95} luminanceThreshold={1} luminanceSmoothing={0.3} radius={0.86} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <Vignette offset={0.22} darkness={0.78} />
      <Noise premultiply opacity={0.14} />
    </EffectComposer>
  )
}

export default function Scene({ still, light, paused }: { still: boolean; light: boolean; paused: boolean }) {
  // Starts at full quality and steps down once if the frame rate can't keep up.
  const [slow, setSlow] = useState(false)
  const simple = light || slow

  return (
    <Canvas
      camera={{ position: [0, 0, 11], fov: 45, near: 0.1, far: 190 }}
      frameloop={paused ? 'never' : 'always'}
      dpr={slow ? 1 : light ? [1, 1.25] : [1, 1.5]}
      gl={{ antialias: false, powerPreference: 'high-performance' }}
      eventSource={document.getElementById('root')!}
      eventPrefix="client"
    >
      <PerformanceMonitor bounds={() => [42, 1000]} onDecline={() => setSlow(true)} />
      <CameraRig still={still} />
      {/* Studio lights that only show up as reflections in the glass. */}
      <Environment resolution={128} frames={1}>
        <Lightformer form="rect" intensity={2.2} color="#cfe0ff" position={[-6, 5, 4]} scale={[8, 0.6, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={1.4} color="#ffffff" position={[7, 2, 3]} scale={[0.5, 7, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={0.8} color="#7f9bff" position={[0, -6, 2]} scale={[10, 0.5, 1]} target={[0, 0, 0]} />
      </Environment>
      <Atmosphere dust={light ? 6000 : 26000} still={still} />
      <DesignCanvas />
      <GuideLine still={still} />
      <Tangle still={still} />
      <Chapter index={0} before={9} after={0.95}>
        <Panels still={still} />
      </Chapter>
      <Pge still={still} />
      <ShopMap still={still} />
      <Locomotive still={still} />
      <Chat still={still} />
      <Apollo still={still} />
      <Voices still={still} light={light} />
      <Clients />
      <Contact />
      <Preload samples={light ? 2 : 4} />
      <Effects key={simple ? 'simple' : 'full'} still={still} depthBlur={!simple} />
    </Canvas>
  )
}
