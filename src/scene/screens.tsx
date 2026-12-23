import { useEffect, useMemo, useRef, type ReactNode } from 'react'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { RoundedBox } from '@react-three/drei'
import { Color, Group, HalfFloatType, MathUtils, Object3D, ShaderMaterial, SRGBColorSpace, Texture, TextureLoader, WebGLRenderTarget } from 'three'
import { fogUniforms } from './Atmosphere'
import { ride } from './ride'

export type Triple = [number, number, number]

/** Shows its children only around their own chapter. */
export function Chapter({ index, before = 0.35, after = 0.12, children }: { index: number; before?: number; after?: number; children: ReactNode }) {
  const group = useRef<Group>(null)
  useFrame(() => {
    if (group.current) group.current.visible = ride.u > index - before && ride.u < index + 1 + after
  })
  return (
    <group ref={group} userData={{ warmUp: true }}>
      {children}
    </group>
  )
}

// --- Pictures -------------------------------------------------------------

const pictures = new Map<string, Texture>()
const waiting: { name: string; texture: Texture }[] = []

/** A picture from public/work/scene. It is empty at first and loads in the background. */
export function picture(name: string) {
  let texture = pictures.get(name)
  if (!texture) {
    texture = new Texture()
    texture.colorSpace = SRGBColorSpace
    texture.anisotropy = 8
    pictures.set(name, texture)
    waiting.push({ name, texture })
  }
  return texture
}

/** Loads the pictures one by one and prepares every material, so the ride doesn't stutter later. */
export function Preload({ samples }: { samples: number }) {
  const { gl, scene, camera } = useThree()
  useEffect(() => {
    let stopped = false
    const target = new WebGLRenderTarget(64, 64, { type: HalfFloatType, samples })
    const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
    const run = async () => {
      await pause(400)
      if (stopped) return
      // Materials are built for the off-screen picture that the effects work on.
      // Drawing each chapter once, out of sight, also sends its shapes to the graphics card.
      const draw = (part?: Object3D) => {
        const shown = part?.visible
        const culled: Object3D[] = []
        if (part) {
          part.visible = true
          part.traverse((child) => {
            if (child.frustumCulled) culled.push(child)
            child.frustumCulled = false
          })
        }
        const before = gl.getRenderTarget()
        gl.setRenderTarget(target)
        if (part) gl.render(scene, camera)
        else gl.compile(scene, camera)
        gl.setRenderTarget(before)
        if (part) part.visible = shown!
        for (const child of culled) child.frustumCulled = true
      }
      draw()
      const parts: Object3D[] = []
      scene.traverse((object) => {
        if (object.userData.warmUp) parts.push(object)
      })
      for (const part of parts) {
        await pause(80)
        if (stopped) return
        draw(part)
      }
      const loader = new TextureLoader()
      while (waiting.length && !stopped) {
        const { name, texture } = waiting.shift()!
        try {
          const loaded = await loader.loadAsync(`${import.meta.env.BASE_URL}work/scene/${name}.webp`)
          await loaded.image.decode?.()
          texture.image = loaded.image
          texture.needsUpdate = true
          gl.initTexture(texture)
          texture.userData.ready = true
        } catch {
          console.warn(`Picture ${name} could not be loaded`)
        }
        await pause(60)
      }
    }
    run()
    return () => {
      stopped = true
      target.dispose()
    }
  }, [gl, scene, camera, samples])
  return null
}

const screenVertex = /* glsl */ `
  varying vec2 vUv;
  varying float vDist;
  void main() {
    vUv = uv;
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    vDist = -view.z;
    gl_Position = projectionMatrix * view;
  }
`

const screenFragment = /* glsl */ `
  uniform sampler2D uA;
  uniform sampler2D uB;
  uniform float uMix;
  uniform float uReady;
  uniform float uShow;
  uniform float uBright;
  uniform float uRadius;
  uniform vec2 uSize;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  varying vec2 vUv;
  varying float vDist;
  void main() {
    vec2 p = abs((vUv - 0.5) * uSize) - uSize * 0.5 + uRadius;
    float corner = length(max(p, 0.0)) - uRadius;
    float inside = 1.0 - smoothstep(-0.012, 0.012, corner);
    // The second picture sweeps in from the left, behind a thin bright edge.
    float sweep = uMix * 1.3 - 0.15 - vUv.x * 0.85 - vUv.y * 0.15;
    vec3 color = mix(texture2D(uA, vUv).rgb, texture2D(uB, vUv).rgb, smoothstep(0.0, 0.03, sweep));
    color *= uBright;
    color += vec3(0.3, 0.9, 2.2) * exp(-pow(sweep * 40.0, 2.0)) * step(0.001, uMix) * step(uMix, 0.999);
    // Switching on: a line of light opens up into the picture.
    float open = smoothstep(0.0, 1.0, uReady * uShow);
    float band = abs(vUv.y - 0.5) * 2.0;
    float lit = 1.0 - smoothstep(open - 0.02, open + 0.02, band * 1.02);
    lit *= step(0.001, open);
    color = color * lit + vec3(0.4, 1.1, 2.4) * exp(-pow((band - open) * 30.0, 2.0)) * (1.0 - open) * step(0.01, open);
    color = mix(color, uFogColor, smoothstep(uFogNear, uFogFar, vDist));
    gl_FragColor = vec4(color, inside);
  }
`

/** Opens a case study, unless the click was meant for a link or button on the page. */
function openProject(event: ThreeEvent<MouseEvent>, id: string, chapter: number) {
  const target = event.nativeEvent.target as HTMLElement
  if (Math.floor(ride.u + 0.05) !== chapter || target.closest('a, button, dialog')) return
  event.stopPropagation()
  location.hash = `work/${id}`
}

type ScreenProps = {
  /** Pictures to show. More than one: they change as the ride goes on. */
  names: string[]
  width: number
  height: number
  radius?: number
  phone?: boolean
  bright?: number
  project: string
  chapter: number
  /** When the screen switches on, in chapter time. */
  show: number
  /** Which picture to show now: 0 is the first, 1.5 halfway from the second to the third. */
  step?: () => number
}

/** A floating phone or monitor showing one of Alican's real designs. */
export function Screen({ names, width, height, radius = 0.12, phone = false, bright = 0.82, project, chapter, show, step }: ScreenProps) {
  const material = useMemo(() => {
    const first = picture(names[0])
    names.forEach(picture)
    return new ShaderMaterial({
      uniforms: {
        uA: { value: first },
        uB: { value: names[1] ? picture(names[1]) : first },
        uMix: { value: 0 },
        uReady: { value: 0 },
        uShow: { value: 0 },
        uBright: { value: bright },
        uRadius: { value: radius },
        uSize: { value: { x: width, y: height } },
        ...fogUniforms,
      },
      vertexShader: screenVertex,
      fragmentShader: screenFragment,
      transparent: true,
    })
    // Each screen keeps its settings for as long as it exists.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useFrame((_, delta) => {
    if (Math.abs(ride.u - chapter - 0.5) > 1) return
    const u = material.uniforms
    const at = MathUtils.clamp(step ? step() : 0, 0, names.length - 1)
    const index = Math.min(Math.floor(at), Math.max(names.length - 2, 0))
    const a = picture(names[index])
    const b = picture(names[Math.min(index + 1, names.length - 1)])
    u.uA.value = a
    u.uB.value = b
    u.uMix.value = at - index
    const ready = a.userData.ready && b.userData.ready ? 1 : 0
    u.uReady.value = MathUtils.damp(u.uReady.value, ready, 4, Math.min(delta, 0.05))
    u.uShow.value = MathUtils.smoothstep(ride.u, show, show + 0.09)
  })

  const edge = phone ? 0.1 : 0.07
  return (
    <group>
      <RoundedBox args={[width + edge * 2, height + edge * 2, 0.16]} radius={0.078} smoothness={4}>
        <meshStandardMaterial color="#0b0e15" roughness={0.32} metalness={0.8} envMapIntensity={1.4} />
      </RoundedBox>
      <mesh
        position-z={0.085}
        material={material}
        onClick={(event) => openProject(event, project, chapter)}
        onPointerOver={() => (document.body.style.cursor = Math.floor(ride.u + 0.05) === chapter ? 'pointer' : '')}
        onPointerOut={() => (document.body.style.cursor = '')}
      >
        <planeGeometry args={[width, height]} />
      </mesh>
    </group>
  )
}

/** Gentle floating, a little different for each object. */
export function Float({ at, turn = [0, 0, 0], seed = 0, still, children }: { at: Triple; turn?: Triple; seed?: number; still: boolean; children: ReactNode }) {
  const group = useRef<Group>(null)
  const lean = useRef({ x: 0, y: 0 })
  useFrame(({ clock, pointer }, delta) => {
    if (still || !group.current) return
    const t = clock.elapsedTime
    const dt = Math.min(delta, 0.05)
    lean.current.x = MathUtils.damp(lean.current.x, -pointer.y * 0.09, 2, dt)
    lean.current.y = MathUtils.damp(lean.current.y, pointer.x * 0.13, 2, dt)
    group.current.position.y = at[1] + Math.sin(t * 0.5 + seed * 1.7) * 0.12
    group.current.rotation.set(turn[0] + lean.current.x, turn[1] + lean.current.y + Math.sin(t * 0.3 + seed) * 0.03, turn[2])
  })
  return (
    <group ref={group} position={at} rotation={turn}>
      {children}
    </group>
  )
}

/** Soft light from behind, on a plane facing the camera. */
export function Glow({ at, size, color, strength = 1, show, hide }: { at: Triple; size: [number, number]; color: string; strength?: number; show?: [number, number]; hide?: [number, number] }) {
  const uniforms = useMemo(() => ({ uColor: { value: new Color(color).multiplyScalar(strength) }, uShow: { value: 1 } }), [color, strength])
  useFrame(() => {
    uniforms.uShow.value = (show ? MathUtils.smoothstep(ride.u, ...show) : 1) * (hide ? 1 - MathUtils.smoothstep(ride.u, ...hide) : 1)
  })
  return (
    <mesh position={at} renderOrder={-0.5}>
      <planeGeometry args={size} />
      <shaderMaterial
        uniforms={uniforms}
        vertexShader={`varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`}
        fragmentShader={`uniform vec3 uColor; uniform float uShow; varying vec2 vUv; void main() { gl_FragColor = vec4(uColor * uShow * pow(max(1.0 - length(vUv), 0.0), 2.2), 1.0); }`}
        transparent
        depthWrite={false}
        blending={2}
      />
    </mesh>
  )
}
