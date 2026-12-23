import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Euler, Group, MathUtils, Mesh, MeshBasicMaterial, Quaternion, Vector3 } from 'three'
import { Panel } from './Panels'
import { ride } from './ride'
import type { Triple } from './screens'

// Three of the loose wireframes in the intro are PGE's app in the making. They lead
// the dive, line up in front of the camera and land exactly where the phones
// stand. There the real screens switch on inside them.

const START: { at: Triple; turn: Triple; scale: number }[] = [
  { at: [-8.4, -0.6, -5], turn: [0.1, 0.8, 0.16], scale: 0.41 },
  { at: [3.7, 1.7, 0.2], turn: [-0.12, -0.6, 0.12], scale: 0.42 },
  { at: [5.6, -1.9, -2.5], turn: [0.2, -0.7, -0.14], scale: 0.34 },
]
/** Size of the finished phone, including its frame. */
const WIDTH = 3.5
const HEIGHT = 7.35
const DRAWN = 2.3

const at = new Vector3()
const formation = new Vector3()
const turned = new Quaternion()
const wanted = new Quaternion()
const parentTurn = new Quaternion()
const euler = new Euler()

/** Goes inside the floating group of a phone, so its last pose is simply "no offset". */
export function Blueprint({ index, show, still }: { index: number; show: number; still: boolean }) {
  const group = useRef<Group>(null)
  const start = useMemo(() => ({ at: new Vector3(...START[index].at), turn: new Quaternion().setFromEuler(new Euler(...START[index].turn)) }), [index])

  useFrame(({ camera, clock }) => {
    const panel = group.current
    const parent = panel?.parent
    if (!panel || !parent) return
    // Handed over once the real screen is lit.
    const left = 1 - MathUtils.smoothstep(ride.u, show + 0.02, show + 0.1)
    panel.visible = left > 0.001 && ride.u < 3
    if (!panel.visible) return
    const time = still ? 0 : clock.elapsedTime
    const u = ride.u - index * 0.05
    const gather = MathUtils.smootherstep(u, 0.08, 0.72)
    const land = MathUtils.smootherstep(u, 1.0, 1.78)

    // In front of the camera, a little fan that opens and turns as it flies.
    camera.updateMatrixWorld()
    parent.updateWorldMatrix(true, false)
    const side = index - 1
    formation.set(side * (ride.narrow ? 2.9 : 4.3), -0.3 + Math.sin(u * 3 + index * 2) * 0.7 - Math.abs(side) * 0.4, (ride.narrow ? -20 : -15.5) - Math.abs(side) * 1.4)
    camera.localToWorld(formation)
    at.copy(start.at)
    at.y += Math.sin(time * 0.3 + index * 1.7) * 0.16 * (1 - gather)
    at.lerp(formation, gather)
    turned.copy(start.turn)
    // One full turn on the way, so the glass catches the light.
    wanted.copy(camera.quaternion).multiply(parentTurn.setFromEuler(euler.set(0, -side * 0.35 + (1 - gather) * -2.6 + Math.sin(land * Math.PI) * 0.5, side * -0.06)))
    turned.slerp(wanted, gather)

    // From the world into the phone's own space, where home is zero.
    parent.worldToLocal(at)
    panel.position.copy(at).multiplyScalar(1 - land)
    parent.getWorldQuaternion(parentTurn).invert()
    panel.quaternion.copy(parentTurn.multiply(turned)).slerp(wanted.identity(), land)
    panel.scale.setScalar(MathUtils.lerp(MathUtils.lerp(START[index].scale, 0.62, gather), 1, land))
    panel.traverse((child) => {
      if (!(child instanceof Mesh)) return
      const material = child.material as MeshBasicMaterial
      material.opacity = (material.userData.full ??= material.opacity) * left
    })
  })

  return (
    <group ref={group}>
      {/* Drawn small and enlarged, so the lines are as strong as on the other wireframes. */}
      <group scale={DRAWN}>
        <Panel kind="phone" w={WIDTH / DRAWN} h={HEIGHT / DRAWN} />
      </group>
    </group>
  )
}
