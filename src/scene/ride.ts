import { Vector3 } from 'three'

// What the 3D scene shares between its parts each frame.
export const ride = {
  /** The eased scroll position, 0 to 1. */
  progress: 0,
  /** How fast the camera is travelling, in progress per second. */
  speed: 0,
  /** True on upright screens such as phones. */
  narrow: false,
  /** Where the bright end of the line is. */
  tip: new Vector3(),
  /** What the camera looks at, and so what is in focus. */
  look: new Vector3(),
}
