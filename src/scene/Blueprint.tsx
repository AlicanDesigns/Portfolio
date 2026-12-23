import { useCallback, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Euler, Group, MathUtils, Quaternion, Vector3 } from 'three'
import { heroPose, Sheet } from './Hero'
import { ride } from './ride'

// The three sheets of the hero are PGE's app in the making. When the dive begins
// they lead the way, and land exactly where the phones stand. There the parts go,
// and the real screens switch on in their place.

const at = new Vector3()
const formation = new Vector3()
const turned = new Quaternion()
const wanted = new Quaternion()
const parentTurn = new Quaternion()
const euler = new Euler()

/** Goes inside the floating group of a phone, so its last pose is simply "no offset". */
export function Blueprint({ index, show, still }: { index: number; show: number; still: boolean }) {
  const group = useRef<Group>(null)
  const leave = useCallback(() => MathUtils.smoothstep(ride.u, show - 0.07, show + 0.02), [show])

  useFrame(({ camera }) => {
    const panel = group.current
    const parent = panel?.parent
    if (!panel || !parent) return
    // Handed over once the real screen is lit.
    panel.visible = ride.u < show + 0.03
    if (!panel.visible) return
    const side = index - 1
    const u = ride.u - index * 0.05
    const gather = MathUtils.smootherstep(u, 0.03, 0.72)
    const land = MathUtils.smootherstep(u, 1.0, 1.78)

    // In front of the camera, a little fan that opens and turns as it flies.
    camera.updateMatrixWorld()
    parent.updateWorldMatrix(true, false)
    formation.set(side * (ride.narrow ? 2.9 : 4.3), -0.3 + Math.sin(u * 3 + index * 2) * 0.7 - Math.abs(side) * 0.4, (ride.narrow ? -20 : -15.5) - Math.abs(side) * 1.4)
    camera.localToWorld(formation)
    const size = heroPose(index, at, turned)
    at.lerp(formation, gather)
    // They stand up and swing round on the way, so the glass catches the light.
    wanted.copy(camera.quaternion).multiply(parentTurn.setFromEuler(euler.set(0, -side * 0.35 + (1 - gather) * -1.6 + Math.sin(land * Math.PI) * 0.5, side * -0.06)))
    turned.slerp(wanted, gather)

    // From the world into the phone's own space, where home is zero.
    parent.worldToLocal(at)
    panel.position.copy(at).multiplyScalar(1 - land)
    parent.getWorldQuaternion(parentTurn).invert()
    panel.quaternion.copy(parentTurn.multiply(turned)).slerp(wanted.identity(), land)
    panel.scale.setScalar(MathUtils.lerp(MathUtils.lerp(size, 0.72, gather), 1, land))
  })

  return (
    <group ref={group}>
      <Sheet index={index} leave={leave} still={still} />
    </group>
  )
}
