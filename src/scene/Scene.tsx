import { useMemo } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { Bloom, EffectComposer, Noise, Vignette } from '@react-three/postprocessing'
import { MathUtils, PerspectiveCamera, Vector3 } from 'three'
import { cameraAt, liquidAt, scroll } from '../journey'
import { Atmosphere } from './Atmosphere'
import { GuideLine } from './GuideLine'
import { LiquidEffect } from './liquid'
import { Panels } from './Panels'
import { ride } from './ride'

function CameraRig({ still }: { still: boolean }) {
  const look = useMemo(() => new Vector3(), [])
  const sway = useMemo(() => ({ x: 0, y: 0 }), [])

  useFrame(({ camera, pointer, size }, delta) => {
    const dt = Math.min(delta, 0.05)
    // Reduced motion: no ride, just the first view or the second.
    ride.progress = still
      ? Math.round(scroll.progress)
      : MathUtils.damp(ride.progress, scroll.progress, 7, dt)
    ride.narrow = size.width < size.height
    cameraAt(ride.progress, camera.position, look, ride.narrow)
    if (!still) {
      sway.x = MathUtils.damp(sway.x, pointer.x * 0.5, 3, dt)
      sway.y = MathUtils.damp(sway.y, pointer.y * 0.3, 3, dt)
      camera.position.x += sway.x
      camera.position.y += sway.y
    }
    camera.lookAt(look)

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

function Effects({ still }: { still: boolean }) {
  const liquid = useMemo(() => new LiquidEffect(), [])
  useFrame(({ clock }) => {
    liquid.set(still ? 0 : liquidAt(ride.progress), clock.elapsedTime)
  })
  return (
    <EffectComposer multisampling={4}>
      <primitive object={liquid} />
      <Bloom mipmapBlur intensity={1.25} luminanceThreshold={0.85} luminanceSmoothing={0.2} radius={0.78} />
      <Vignette offset={0.25} darkness={0.72} />
      <Noise opacity={0.045} />
    </EffectComposer>
  )
}

export default function Scene({ still, light }: { still: boolean; light: boolean }) {
  return (
    <Canvas
      camera={{ position: [0, 0, 11], fov: 45, near: 0.1, far: 120 }}
      dpr={light ? 1 : [1, 1.5]}
      gl={{ antialias: false, powerPreference: 'high-performance' }}
      eventSource={document.getElementById('root')!}
      eventPrefix="client"
    >
      <CameraRig still={still} />
      <Atmosphere dust={light ? 500 : 1600} still={still} />
      <GuideLine still={still} />
      <Panels still={still} />
      <Effects still={still} />
    </Canvas>
  )
}
