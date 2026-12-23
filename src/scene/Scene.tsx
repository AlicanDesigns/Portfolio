import { useEffect, useMemo, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Environment, Lightformer, PerformanceMonitor } from '@react-three/drei'
import { Bloom, EffectComposer, Noise, ToneMapping, Vignette } from '@react-three/postprocessing'
import { DepthOfFieldEffect, EffectPass, ToneMappingMode } from 'postprocessing'
import { MathUtils, PerspectiveCamera } from 'three'
import { cameraAt, liquidAt, scroll } from '../journey'
import { Atmosphere } from './Atmosphere'
import { DesignCanvas } from './DesignCanvas'
import { GuideLine } from './GuideLine'
import { LensEffect } from './lens'
import { Panels } from './Panels'
import { ride } from './ride'

function CameraRig({ still }: { still: boolean }) {
  const sway = useMemo(() => ({ x: 0, y: 0 }), [])

  useFrame(({ camera, pointer, size }, delta) => {
    const dt = Math.min(delta, 0.05)
    const before = ride.progress
    // Reduced motion: no ride, just the first view or the second.
    ride.progress = still
      ? Math.round(scroll.progress)
      : MathUtils.damp(ride.progress, scroll.progress, 5, dt)
    const speed = still ? 0 : Math.abs(ride.progress - before) / Math.max(dt, 0.001)
    ride.speed = MathUtils.damp(ride.speed, speed, 6, dt)
    ride.narrow = size.width < size.height
    cameraAt(ride.progress, camera.position, ride.look, ride.narrow)
    if (!still) {
      sway.x = MathUtils.damp(sway.x, pointer.x * 0.6, 2.5, dt)
      sway.y = MathUtils.damp(sway.y, pointer.y * 0.35, 2.5, dt)
      camera.position.x += sway.x
      camera.position.y += sway.y
    }
    camera.lookAt(ride.look)
    // Lean into the ride a little, like a camera on a rail.
    if (!still) camera.rotateZ(Math.sin(ride.progress * Math.PI * 2) * 0.07)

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
    effect.target = ride.look
    return effect
  }, [camera, depthBlur])
  useEffect(() => () => blur?.dispose(), [blur])

  useFrame(({ clock }) => {
    const streak = still ? 0 : MathUtils.clamp((ride.speed - 0.03) * 1.7, 0, 0.32)
    lens.set(still ? 0 : liquidAt(ride.progress), streak, clock.elapsedTime)
  })

  return (
    <EffectComposer multisampling={depthBlur ? 4 : 2}>
      {blur ? <primitive object={blur} /> : <></>}
      <primitive object={lensPass} />
      <Bloom mipmapBlur intensity={0.95} luminanceThreshold={1} luminanceSmoothing={0.3} radius={0.86} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <Vignette offset={0.22} darkness={0.78} />
      <Noise premultiply opacity={0.35} />
    </EffectComposer>
  )
}

export default function Scene({ still, light }: { still: boolean; light: boolean }) {
  // Starts at full quality and steps down once if the frame rate can't keep up.
  const [slow, setSlow] = useState(false)
  const simple = light || slow

  return (
    <Canvas
      camera={{ position: [0, 0, 11], fov: 45, near: 0.1, far: 120 }}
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
      <Atmosphere dust={light ? 700 : 2600} still={still} />
      <DesignCanvas />
      <GuideLine still={still} />
      <Panels still={still} />
      <Effects key={simple ? 'simple' : 'full'} still={still} depthBlur={!simple} />
    </Canvas>
  )
}
