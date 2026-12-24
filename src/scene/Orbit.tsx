import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, Euler, Group, MathUtils, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, Plane, PlaneGeometry, Points, Quaternion, Raycaster, RingGeometry, ShaderMaterial, SphereGeometry, Vector2, Vector3 } from 'three'
import { carousel, frontOf, ITEMS } from '../carousel'
import { HOLE, holeLift } from '../journey'
import { play } from '../sound'
import { solid } from './PgePhones'
import { ride } from './ride'
import { design, picture, trueColor } from './screens'

// The carousel around the black hole: one device, or a pair of phones, for each project.
// - Drag, swipe, the arrow keys or the arrows on the page spin it. It has weight: a flick
//   lets it run on, and it always comes to rest with one project in front.
// - Up and down tips the whole ring, and it swings back when it is let go.
// - A click on the project in front opens it, a click on another one brings it to the front.
// - On scrolling, the hole pulls the devices in, one after the other.

const STEP = (Math.PI * 2) / ITEMS.length
const PHONE_HOLE = new Vector3(0, 4.3, -9)
/** The light of the glowing disk, and of the cold space around it. */
const WARM = new Color(1, 0.5, 0.2)
const COLD = new Color(0.25, 0.45, 1)

const screenVertex = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vView;
  varying vec3 vNormalView;
  void main() {
    vUv = uv;
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    vView = view.xyz;
    vNormalView = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * view;
  }
`
const screenFragment = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uOn;
  uniform float uBright;
  uniform float uHeat;
  uniform float uRadius;
  uniform vec2 uSize;
  uniform vec3 uHoleView;
  varying vec2 vUv;
  varying vec3 vView;
  varying vec3 vNormalView;
  ${design}
  ${trueColor}
  void main() {
    vec2 p = abs((vUv - 0.5) * uSize) - uSize * 0.5 + uRadius;
    float corner = length(max(p, 0.0)) - uRadius;
    float w = max(fwidth(corner), 0.002);
    float inside = 1.0 - smoothstep(-w, w, corner);
    // The backlight comes up from the middle.
    float lit = smoothstep(0.0, 1.0, uOn * 2.2 - length((vUv - 0.5) * vec2(1.0, 0.8)) * 1.5);
    vec3 color = trueColor(design(uMap, 0.45) * uBright) * lit;
    // Glass: a soft window of light that slides across as the device turns, and the
    // glow of the disk along the edge that is nearest to it.
    vec3 eye = normalize(vView);
    vec3 n = normalize(vNormalView);
    vec3 r = reflect(eye, n);
    float slant = r.x * 0.9 + r.y * 0.5;
    float window = smoothstep(0.30, 0.42, slant) * smoothstep(0.62, 0.48, slant) + 0.5 * smoothstep(0.66, 0.70, slant) * smoothstep(0.80, 0.74, slant);
    float fresnel = 0.04 + 0.96 * pow(1.0 - max(dot(-eye, n), 0.0), 5.0);
    color += vec3(0.5, 0.7, 1.0) * window * (0.028 + fresnel * 0.5);
    color += vec3(1.0, 0.5, 0.22) * fresnel * smoothstep(-0.2, 0.9, dot(r, normalize(uHoleView - vView))) * 0.9;
    // Falling, it glows like the disk itself.
    color = mix(color, vec3(3.0, 1.4, 0.55) * (0.5 + dot(color, vec3(0.5))), uHeat);
    gl_FragColor = vec4(color, inside);
  }
`

/** Dust along the track. It turns with the carousel, so every spin shows. */
const dustVertex = /* glsl */ `
  attribute vec3 aLook;
  uniform float uTurn;
  uniform float uTime;
  uniform float uBorn;
  uniform float uPixels;
  uniform float uSpeed;
  uniform vec2 uRadii;
  varying vec3 vColor;
  void main() {
    float a = position.y + uTurn * (0.86 + 0.28 * aLook.x) - uTime * 0.02;
    float off = position.x * (1.0 + 0.5 * uSpeed);
    vec3 at = vec3(sin(a) * (uRadii.x + off), position.z, cos(a) * (uRadii.y + off));
    vec4 view = modelViewMatrix * vec4(at, 1.0);
    gl_Position = projectionMatrix * view;
    float big = pow(aLook.y, 10.0);
    float size = (0.011 + 0.03 * big) * projectionMatrix[1][1] * uPixels * 0.5 / max(-view.z, 0.5) * 2.0;
    gl_PointSize = max(size, 1.3);
    float front = 0.35 + 0.65 * smoothstep(-1.0, 1.0, cos(a));
    float alpha = min(size / 1.3, 1.0) * (0.16 + big * 1.5) * exp(-position.x * position.x * 1.7) * front * (1.0 + uSpeed * 1.2) * uBorn;
    vColor = mix(vec3(1.0, 0.62, 0.36), vec3(0.45, 0.72, 1.0), smoothstep(-0.2, 1.0, cos(a) * 0.6 + aLook.z * 0.6)) * alpha;
  }
`
const dustFragment = /* glsl */ `
  varying vec3 vColor;
  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float d = dot(p, p);
    if (d > 1.0) discard;
    gl_FragColor = vec4(vColor * exp(-d * 3.5) * (1.0 - d), 1.0);
  }
`
const trackVertex = /* glsl */ `
  varying vec2 vAt;
  void main() {
    vAt = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`
const trackFragment = /* glsl */ `
  uniform float uBorn;
  uniform float uSpeed;
  varying vec2 vAt;
  void main() {
    float r = length(vAt), w = fwidth(r);
    float line = smoothstep(0.0016 + w, 0.0016, abs(r - 1.0));
    float glow = exp(-abs(r - 1.0) * 55.0) * 0.05;
    // Brightest where the project in front stands.
    float a = atan(vAt.x, -vAt.y);
    float front = 0.10 + 0.9 * exp(-a * a * 2.4);
    vec3 color = mix(vec3(1.0, 0.5, 0.25), vec3(0.5, 0.78, 1.0), front);
    gl_FragColor = vec4(color * (line + glow) * front * (1.0 + uSpeed) * uBorn, 1.0);
  }
`

const random = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647

/** Metal that is lit by the disk behind it. */
function metal(color: string, roughness: number, holeView: { value: Vector3 }, heat: { value: number }) {
  const material = new MeshStandardMaterial({ color, roughness, metalness: 0.9, envMapIntensity: 1.1, transparent: true, fog: false })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uHoleView: holeView, uHeat: heat, uWarm: { value: WARM }, uCold: { value: COLD } })
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uHoleView; uniform float uHeat; uniform vec3 uWarm; uniform vec3 uCold;')
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        vec3 toHole = normalize(uHoleView + vViewPosition);
        vec3 eyeAt = normalize(vViewPosition);
        float back = pow(clamp(dot(normal, toHole) * 0.6 + 0.4, 0.0, 1.0), 2.0);
        float glance = pow(1.0 - clamp(dot(normal, eyeAt), 0.0, 1.0), 1.6);
        outgoingLight += uWarm * back * (0.12 + glance * 1.5);
        outgoingLight += uCold * pow(clamp(dot(normal, normalize(vec3(-0.5, 0.8, 0.35))), 0.0, 1.0), 3.0) * 0.35;
        outgoingLight = mix(outgoingLight, vec3(3.0, 1.4, 0.55), uHeat);
        #include <opaque_fragment>`,
      )
  }
  return material
}

type Device = { group: Group; screen: Mesh<PlaneGeometry, ShaderMaterial>; meshes: Mesh[]; base: Vector3; turn: number }

export function Orbit({ still, light }: { still: boolean; light: boolean }) {
  const things = useMemo(() => {
    const root = new Group()
    root.userData.warmUp = true
    // Nothing can be seen through the hole itself.
    const shade = new Mesh(new SphereGeometry(2.45, 48, 32), new MeshBasicMaterial({ colorWrite: false }))
    root.add(shade)
    const holeView = { value: new Vector3() }

    const items = ITEMS.map((item) => {
      const group = new Group()
      const heat = { value: 0 }
      const on = { value: 0 }
      const bright = { value: 0.7 }
      const phone = item.pictures.length > 1
      const width = phone ? 1.72 : 5.7
      const height = width / item.shape
      const rim = phone ? 0.075 : 0.13
      const depth = phone ? 0.21 : 0.15
      const radius = phone ? 0.27 : 0.12
      const shell = solid(width + rim * 2, height + rim * 2, radius + rim, depth, phone ? 0.05 : 0.035)
      const face = solid(width + rim * 1.25, height + rim * 1.25, radius + rim * 0.62, 0.02, 0.006)
      const glass = new PlaneGeometry(width, height)
      const frame = metal(phone ? '#8b8f98' : '#7c828d', 0.3, holeView, heat)
      const black = metal('#020204', 0.2, holeView, heat)
      const devices: Device[] = item.pictures.map((name, i) => {
        const one = new Group()
        const texture = picture(name)
        const screen = new Mesh(
          glass,
          new ShaderMaterial({
            uniforms: { uMap: { value: texture }, uOn: on, uBright: bright, uHeat: heat, uRadius: { value: radius }, uSize: { value: new Vector2(width, height) }, uHoleView: holeView },
            vertexShader: screenVertex,
            fragmentShader: screenFragment,
            transparent: true,
          }),
        )
        screen.position.z = depth / 2 + 0.018
        const front = new Mesh(face, black)
        front.position.z = depth / 2 + 0.003
        const meshes: Mesh[] = [new Mesh(shell, frame), front, screen]
        if (phone) {
          for (const [side, y, tall] of [[1, height * 0.17, 0.5], [-1, height * 0.22, 0.28], [-1, height * 0.12, 0.28]]) {
            const button = new Mesh(solid(0.05, tall, 0.024, 0.07, 0.01), frame)
            button.position.set(side * (width / 2 + rim + 0.005), y, 0)
            meshes.unshift(button)
          }
        }
        one.add(...meshes)
        // A pair stands like two people in a photo: one in front, one behind the shoulder.
        const base = phone ? (i ? new Vector3(1.02, 0.1, -0.75) : new Vector3(-0.86, -0.04, 0.25)) : new Vector3()
        group.add(one)
        return { group: one, screen, meshes, base, turn: phone ? (i ? -0.2 : 0.16) : 0 }
      })
      root.add(group)
      return { group, devices, heat, on, bright, textures: item.pictures.map(picture), lean: new Vector2(), hover: 0, away: 0 }
    })

    const born = { value: 0 }
    const speed = { value: 0 }
    const track = new Mesh(
      new RingGeometry(0.9, 1.1, 256, 1),
      new ShaderMaterial({ uniforms: { uBorn: born, uSpeed: speed }, vertexShader: trackVertex, fragmentShader: trackFragment, transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending }),
    )
    track.rotation.x = -Math.PI / 2
    track.renderOrder = 5
    const next = random(33)
    const count = light ? 2500 : 9000
    const place = new Float32Array(count * 3)
    const look = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      const bell = () => next() + next() + next() - 1.5
      place.set([bell() * 1.3, next() * Math.PI * 2, bell() * 0.16], i * 3)
      look.set([next(), next(), next()], i * 3)
    }
    const grains = new BufferGeometry()
    grains.setAttribute('position', new BufferAttribute(place, 3))
    grains.setAttribute('aLook', new BufferAttribute(look, 3))
    const dust = new Points(
      grains,
      new ShaderMaterial({ uniforms: { uTurn: { value: 0 }, uTime: { value: 0 }, uBorn: born, uPixels: { value: 1000 }, uSpeed: speed, uRadii: { value: new Vector2(8, 7.4) } }, vertexShader: dustVertex, fragmentShader: dustFragment, transparent: true, depthWrite: false, blending: AdditiveBlending }),
    )
    dust.frustumCulled = false
    dust.renderOrder = 5.1
    const floor = new Group()
    floor.add(track, dust)
    root.add(floor)
    return { root, items, floor, track, dust, holeView, born, speed }
  }, [light])

  const state = useRef({ age: 0, at: 0, speed: 0, tip: 0, tipSpeed: 0, front: 0, hover: -1, mouse: false, wait: 0, camera: null as PerspectiveCamera | null, grab: null as null | { x: number; y: number; at: number; time: number; id: number } })
  const tools = useMemo(() => ({ ray: new Raycaster(), plane: new Plane(), hit: new Vector3(), n: new Vector3(), at: new Vector3(), lean: new Euler(), q: new Quaternion(), p: new Vector2() }), [])

  useEffect(() => {
    const s = state.current
    const { items } = things
    const free = (event: Event) => ride.u < 0.05 && !location.hash.startsWith('#work/') && !(event.target as Element).closest?.('a, button, dialog, h1, .about')
    /** Which project is at this place on screen. */
    const find = (x: number, y: number) => {
      if (!s.camera) return -1
      tools.ray.setFromCamera(tools.p.set((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), s.camera)
      let best = 1e3
      let found = -1
      items.forEach(({ devices }, i) =>
        devices.forEach(({ screen }) => {
          const hit = tools.ray.intersectObject(screen, false)[0]
          if (hit && hit.distance < best) {
            best = hit.distance
            found = i
          }
        }),
      )
      return found
    }
    /** How many projects go by for one pixel, so the one in front stays under the finger. */
    const perPixel = () => {
      const c = s.camera
      if (!c) return 0
      const { x, y } = things.dust.material.uniforms.uRadii.value
      const far = 20 - y
      return (2 * far * Math.tan(MathUtils.degToRad(c.fov / 2))) / innerHeight / x / STEP
    }
    const down = (event: PointerEvent) => {
      carousel.used = false
      if (!free(event) || event.button || !event.isPrimary) return
      s.grab = { x: event.clientX, y: event.clientY, at: s.at, time: event.timeStamp, id: event.pointerId }
      carousel.undecided = event.pointerType !== 'mouse'
    }
    const move = (event: PointerEvent) => {
      s.mouse = event.pointerType === 'mouse'
      const g = s.grab
      if (!g || g.id !== event.pointerId) {
        const over = s.mouse && free(event) ? find(event.clientX, event.clientY) : -1
        if (over !== s.hover && over >= 0) play('tick')
        s.hover = over
        if (s.mouse) document.body.style.cursor = !free(event) ? '' : over >= 0 ? 'pointer' : 'grab'
        return
      }
      const dx = event.clientX - g.x
      const dy = event.clientY - g.y
      if (!carousel.held) {
        if (Math.hypot(dx, dy) < 7) return
        // A finger that goes up or down wants to travel on.
        if (event.pointerType !== 'mouse' && Math.abs(dy) > Math.abs(dx)) return void letGo()
        carousel.held = carousel.used = carousel.touched = true
        carousel.undecided = false
        s.hover = -1
        g.x = event.clientX
        g.y = event.clientY
        g.at = s.at
        document.body.style.cursor = 'grabbing'
        document.body.style.userSelect = 'none'
        return
      }
      const to = g.at - dx * perPixel() * 1.35
      const dt = Math.max((event.timeStamp - g.time) / 1000, 0.004)
      s.speed = MathUtils.lerp(s.speed, MathUtils.clamp((to - s.at) / dt, -14, 14), 0.45)
      s.at = to
      g.time = event.timeStamp
      s.tip = event.pointerType === 'mouse' ? (dy > 0 ? 0.13 : 0.4) * Math.tanh((dy / innerHeight) * (dy > 0 ? 7 : 3)) : 0
    }
    const letGo = () => {
      if (carousel.held) {
        // It runs on for as long as it was pushed.
        if (performance.now() - (s.grab?.time ?? 0) > 90) s.speed = 0
        carousel.goal = Math.round(s.at + s.speed * 0.3)
        document.body.style.cursor = ''
        document.body.style.userSelect = ''
      }
      s.grab = null
      carousel.held = carousel.undecided = false
    }
    const click = (event: MouseEvent) => {
      if (carousel.used || !free(event)) return
      const hit = find(event.clientX, event.clientY)
      if (hit < 0) return
      carousel.used = carousel.touched = true
      if (hit === frontOf(s.at)) {
        document.body.style.cursor = ''
        location.hash = `#work/${ITEMS[hit].project}`
      } else {
        // The short way round.
        const n = ITEMS.length
        const by = (((hit - frontOf(s.at)) % n) + n) % n
        carousel.step(by > n / 2 ? by - n : by)
      }
    }
    // Pushes add up, and it snaps into place a moment after the last one.
    let rest = 0
    carousel.push = (by) => {
      carousel.touched = true
      carousel.goal += MathUtils.clamp(by, -120, 120) * 0.0032
      clearTimeout(rest)
      rest = window.setTimeout(() => (carousel.goal = Math.round(carousel.goal)), 160)
    }
    window.addEventListener('pointerdown', down)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', letGo)
    window.addEventListener('pointercancel', letGo)
    // Before the galaxy hears the same click.
    window.addEventListener('click', click, true)
    return () => {
      clearTimeout(rest)
      letGo()
      document.body.style.cursor = ''
      window.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', letGo)
      window.removeEventListener('pointercancel', letGo)
      window.removeEventListener('click', click, true)
    }
  }, [things, tools])

  useFrame(({ camera, pointer, size, gl }, delta) => {
    const s = state.current
    const dt = Math.min(delta, 0.05)
    const { root, items, floor, track, dust, holeView, born, speed } = things
    root.visible = ride.u < 0.5
    if (!root.visible) {
      if (s.hover >= 0 || s.mouse) document.body.style.cursor = ''
      s.hover = -1
      s.mouse = false
      return
    }
    s.camera = camera as PerspectiveCamera
    s.age = still ? 20 : s.age + dt
    const fall = MathUtils.smoothstep(ride.u, 0.03, 0.3)
    born.value = MathUtils.smootherstep(s.age, 1.4, 3.6) * (1 - MathUtils.smoothstep(ride.u, 0.04, 0.2))

    // By itself it moves on now and then, until someone takes over.
    if (!still && !carousel.touched && s.age > 5 && ride.u < 0.01 && s.hover < 0) {
      s.wait += dt
      if (s.wait > 5) {
        s.wait = 0
        carousel.goal = Math.round(carousel.goal) + 1
      }
    }
    if (!carousel.held) {
      if (still) {
        s.at = carousel.goal
        s.speed = 0
      } else {
        // A spring with weight, in small steps so it is the same at any frame rate.
        for (let i = 0; i < 4; i++) {
          s.speed += ((carousel.goal - s.at) * 38 - s.speed * 10.2) * (dt / 4)
          s.at += s.speed * (dt / 4)
          s.tipSpeed += (-s.tip * 60 - s.tipSpeed * 9) * (dt / 4)
          s.tip += s.tipSpeed * (dt / 4)
        }
      }
    } else s.tipSpeed = 0
    const front = frontOf(s.at)
    if (front !== s.front) {
      s.front = front
      if (s.age > 3 && carousel.touched) play('step', front)
      carousel.onFront(front)
    }
    const fast = Math.min(Math.abs(s.speed) / 5, 1)
    speed.value = MathUtils.damp(speed.value, fast, 6, dt)

    const wide = size.width / size.height
    root.position.copy(ride.narrow ? PHONE_HOLE : HOLE)
    if (!ride.narrow) {
      root.position.x = 0
      root.position.y += holeLift(size.height) + 0.95
    }
    root.position.lerp(HOLE, MathUtils.smoothstep(ride.u, 0.02, 0.3))
    const scale = ride.narrow ? 0.74 : 1
    root.scale.setScalar(1)
    camera.updateMatrixWorld()
    holeView.value.copy(root.position).applyMatrix4(camera.matrixWorldInverse)

    // The ring: wider than deep on wide screens, and tipped so the front comes down.
    const rx = ride.narrow ? 4.6 : MathUtils.clamp(8.6 * (wide / 1.9), 6.2, 9.2)
    const rz = 7.2
    const lean = (ride.narrow ? 0.12 : 0.1) + s.tip
    tools.lean.set(lean, 0, ride.narrow ? 0 : -0.05)
    floor.rotation.copy(tools.lean)
    floor.position.y = (ride.narrow ? -1.9 : -2.5) * Math.cos(s.tip)
    track.scale.set(rx, rz, 1)
    const grain = dust.material.uniforms
    grain.uTurn.value = -s.at * STEP
    grain.uTime.value = s.age
    grain.uPixels.value = size.height * gl.getPixelRatio()
    grain.uRadii.value.set(rx, rz)

    items.forEach((item, i) => {
      const { group, devices, heat, on, bright, textures } = item
      // They come in on a spiral, one after the other.
      const come = still ? 1 : MathUtils.smootherstep(s.age, 1.1 + i * 0.16, 3 + i * 0.16)
      const pull = MathUtils.clamp(fall * 1.5 - (((i - front + ITEMS.length) % ITEMS.length) * 0.1), 0, 1)
      const gone = pull * pull
      const angle = (i - s.at) * STEP - (1 - come) * 2.6 - gone * 3.6
      const near = (Math.cos(angle) + 1) / 2
      const reach = (1 + (1 - come) * 0.9) * (1 - gone * 0.96)
      group.position.set(Math.sin(angle) * rx * reach, (ride.narrow ? 0.1 : -0.55) * (1 - gone), Math.cos(angle) * rz * reach).applyEuler(tools.lean)
      group.visible = come > 0.001 && pull < 0.995
      if (!group.visible) return
      if (!still) group.position.y += Math.sin(s.age * 0.6 + i * 1.7) * 0.06 * (1 - gone)
      // The one in front takes a step forward, and follows the mouse.
      const facing = MathUtils.smoothstep(near, 0.86, 1)
      group.position.z += facing * 1.1 * (1 - gone)
      const follow = still ? 0 : facing * (carousel.held ? 0.25 : 1)
      item.lean.x = MathUtils.damp(item.lean.x, pointer.x * 0.34 * follow, 4, dt)
      item.lean.y = MathUtils.damp(item.lean.y, -pointer.y * 0.2 * follow, 4, dt)
      item.hover = MathUtils.damp(item.hover, s.hover === i ? 1 : 0, 9, dt)
      const swing = MathUtils.clamp(-s.speed * 0.07, -0.4, 0.4)
      group.rotation.set(item.lean.y + s.tip * 0.6, Math.sin(angle) * 0.95 + item.lean.x + swing, ride.narrow ? 0 : -0.02 * (1 - facing))
      // Drawn out along its way as it falls.
      const big = scale * (0.8 + 0.2 * near) * (1 + item.hover * 0.035) * MathUtils.lerp(0.4, 1, come)
      group.scale.set(big * (1 + gone * 1.6), big * (1 - gone * 0.93), big)
      heat.value = MathUtils.smoothstep(pull, 0.35, 0.9)
      const ready = textures.every((t) => t.userData.ready) && come > 0.55 ? 1 : 0
      on.value = still ? ready : MathUtils.damp(on.value, ready, 2.6, dt)
      bright.value = MathUtils.lerp(0.3, 0.7, MathUtils.smoothstep(near, 0.25, 0.98)) + item.hover * 0.06
      // A pair opens up in front, and closes on its way round.
      devices.forEach(({ group: one, meshes, base, turn }, k) => {
        const spread = 0.62 + 0.38 * facing
        one.position.set(base.x * spread, base.y, base.z + item.hover * (k ? 0 : 0.12))
        one.rotation.y = turn * spread
        // Those at the back first.
        meshes.forEach((mesh, m) => (mesh.renderOrder = 6 + near + (devices.length - k) * 0.02 + m * 0.001))
      })
    })
  }, -0.4)

  return <primitive object={things.root} />
}
