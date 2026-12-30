import { Effect, EffectAttribute } from 'postprocessing'
import { Color, Uniform, Vector2, Vector3, Vector4 } from 'three'
import { THREAD } from '../journey'

// Everything the "camera lens" does to the finished picture:
// - streaks outwards when the ride is fast
// - splits colours slightly towards the edges
// - bends the image like liquid as the camera falls into the black hole
// - darkens all but the line, which swings round from a power line into a rail
// - darkens all but the headlight, which becomes the moon
// - lets water rise and fall over it
// - darkens all but the line inside the guitar
const shader = /* glsl */ `
  uniform float uLiquid;
  uniform float uClock;
  uniform float uStreak;
  uniform vec2 uThread[THREAD];
  uniform vec3 uThreadOn;
  uniform vec3 uLampColor;
  uniform vec4 uLamp;
  uniform vec2 uLampOn;
  uniform vec2 uWater;
  uniform float uDark;
  uniform vec2 uHeading;

  vec2 bend(vec2 uv) {
    vec2 q = uv * vec2(aspect, 1.0) * 3.2;
    q += 0.7 * sin(q.yx * 1.6 + uClock * 0.6);
    q += 0.45 * sin(q.yx * 3.1 - uClock * 0.8);
    return vec2(sin(q.y * 1.8 + uClock * 0.5), cos(q.x * 1.6 - uClock * 0.4));
  }

  float hash1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float bubbles(vec2 uv, float size, float speed) {
    vec2 p = vec2(uv.x * aspect, uv.y - uClock * speed) * size;
    vec2 cell = floor(p);
    float r = hash1(cell);
    vec2 c = 0.25 + 0.5 * vec2(hash1(cell + 7.0), hash1(cell + 13.0));
    c.x += 0.12 * sin(uClock * 3.0 + r * 40.0);
    float d = length(fract(p) - c), size1 = 0.04 + 0.12 * r * r;
    float ring = smoothstep(size1, size1 * 0.8, d) * (0.15 + 0.85 * smoothstep(size1 * 0.45, size1, d));
    return ring * step(0.62, hash1(cell + 3.0));
  }
  /** The view under water: green after the sea, red before the guitar. */
  vec3 below(vec2 uv, float surface, vec3 seen) {
    float deep = clamp(surface - uv.y, 0.0, 1.3);
    // Green sinks into the dark before the red comes up.
    vec3 tint = mix(vec3(0.05, 0.95, 0.62) * smoothstep(0.55, 0.0, uWater.y), vec3(1.0, 0.16, 0.08), smoothstep(0.45, 1.0, uWater.y));
    vec2 p = vec2((uv.x - 0.5) * aspect, uv.y - 1.5);
    float a = p.x / -p.y * 7.0;
    float rays = pow(0.5 + 0.5 * sin(a * 2.3 + sin(a * 1.1 + uClock * 0.5) * 1.7 + uClock * 0.35), 3.0);
    vec3 color = tint * (0.035 + 0.5 * exp(-deep * 2.6)) + tint * rays * 0.5 * exp(-deep * 1.3);
    color += (tint + 0.35) * (bubbles(uv, 7.0, 0.32) + bubbles(uv + 3.7, 13.0, 0.22) * 0.7 + bubbles(uv + 9.1, 24.0, 0.16) * 0.5) * 0.9;
    // The line dives along: still a voice in the green, pulled tight in the red, and then it
    // turns into the direction of the strings.
    float taut = smoothstep(0.1, 0.8, uWater.y);
    float lean = 1.45 * smoothstep(0.45, 1.0, uWater.y);
    vec2 q = (uv - vec2(0.5, 0.47)) * vec2(aspect, 1.0);
    q = mat2(cos(lean), -sin(lean), sin(lean), cos(lean)) * q;
    float wave = (0.5 * sin(q.x * 13.0 + uClock * 3.1) + 0.34 * sin(q.x * 23.0 - uClock * 4.3) + 0.2 * sin(q.x * 41.0 + uClock * 6.0)) * exp(-q.x * q.x * 2.2);
    float hum = 0.006 * sin(uClock * 46.0) * exp(-q.x * q.x * 3.0) * taut;
    float off = abs(q.y - wave * 0.13 * (1.0 - taut) - hum);
    float strand = smoothstep(0.0034, 0.0016, off) * 2.6 + exp(-off * 75.0) * 0.55 + exp(-off * 16.0) * 0.12;
    color += mix(vec3(0.35, 0.75, 1.3), vec3(0.8, 0.95, 1.2), smoothstep(0.004, 0.0, off)) * strand * smoothstep(0.8, 0.97, uWater.x);
    // Shallow water is clear, deep water hides the change of place.
    float clear = 1.0 - smoothstep(0.55, 0.95, uWater.x);
    return color + seen * mix(vec3(0.75), tint, 0.65) * clear * exp(-deep * 1.4);
  }
  vec3 rim(vec2 uv, float surface) {
    float d = abs(uv.y - surface);
    vec3 tint = mix(vec3(0.35, 1.5, 1.05), vec3(1.7, 0.6, 0.35), uWater.y);
    return tint * (exp(-d * 420.0) * 1.6 + exp(-d * 60.0) * 0.18) * step(0.001, uWater.x) * step(uWater.x, 0.999);
  }
  // Past the edge the picture continues as its own mirror image.
  vec2 mirror(vec2 uv) {
    return 1.0 - abs(1.0 - mod(uv, 2.0));
  }

  void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
    vec2 dir = uv - 0.5;
    float edge = dot(dir, dir);
    vec2 center = 0.5 + uHeading * 0.5;
    vec2 away = uv - center;
    // Calm at the borders, where there is no picture left to pull in.
    vec2 border = smoothstep(0.0, 0.12, uv) * smoothstep(0.0, 0.12, 1.0 - uv);
    vec2 flow = bend(uv) * border.x * border.y * uLiquid * 0.055;
    vec2 split = dir * edge * (0.004 + uStreak * 0.05) + flow * 0.07;
    vec2 red = vec2(0.0), blue = vec2(0.0);
    // Under the surface everything sways.
    float sway = 0.012 * sin(uv.x * 9.0 + uClock * 1.3) + 0.007 * sin(uv.x * 23.0 - uClock * 2.1);
    float surface = mix(-0.12, 1.12, uWater.x) + sway * 1.6;
    float under = uWater.x > 0.001 ? smoothstep(0.003, -0.003, uv.y - surface) : 0.0;
    flow += under * vec2(sin(uv.y * 14.0 + uClock * 1.7), cos(uv.x * 11.0 + uClock * 1.4)) * 0.009;
    red += split;
    blue -= split;
    float reach = uStreak * smoothstep(0.0, 0.3, dot(away, away));
    int count = reach > 0.002 ? 20 : 1;
    float jitter = count > 1 ? rand(uv + fract(uClock)) : 0.0;

    vec3 sum = vec3(0.0);
    for (int i = 0; i < 20; i++) {
      if (i >= count) break;
      vec2 at = center + away * (1.0 - reach * (float(i) + jitter) / 20.0) + flow;
      vec3 c = vec3(
        texture2D(inputBuffer, mirror(at + red)).r,
        texture2D(inputBuffer, mirror(at)).g,
        texture2D(inputBuffer, mirror(at + blue)).b
      );
      // Very bright things leave only a faint streak, or the line would become a wide ribbon.
      sum += count > 1 ? c * min(1.0, 1.1 / max(max(c.r, max(c.g, c.b)), 0.001)) : c;
    }
    sum /= float(count);
    if (count > 1) {
      // The line itself stays thin and sharp on top of its streak.
      vec3 c = vec3(
        texture2D(inputBuffer, mirror(uv + flow + red)).r,
        texture2D(inputBuffer, mirror(uv + flow)).g,
        texture2D(inputBuffer, mirror(uv + flow + blue)).b
      );
      sum = mix(sum, max(sum, c), smoothstep(1.2, 2.6, max(c.r, max(c.g, c.b))));
    }
    // Only what glows, the line and the dust around it, stays lit.
    float bright = max(sum.r, max(sum.g, sum.b));
    sum *= mix(1.0, 0.06 + smoothstep(0.35, 1.7, bright), uDark);
    if (uWater.x > 0.001) sum = mix(sum, below(uv, surface, sum), under) + rim(uv, surface);
    if (uThreadOn.x + uThreadOn.y > 0.001) {
      // How far it is to the line, and where along it that is.
      float far = 9.0, along = 0.0;
      vec2 p = uv * vec2(aspect, 1.0);
      for (int i = 0; i < THREAD - 1; i++) {
        vec2 a = uThread[i] * vec2(aspect, 1.0), b = uThread[i + 1] * vec2(aspect, 1.0) - a;
        float k = clamp(dot(p - a, b) / max(dot(b, b), 1e-8), 0.0, 1.0);
        float d = length(p - a - b * k);
        if (d < far) { far = d; along = (float(i) + k) / float(THREAD - 1); }
      }
      // The dark closes in on the line, and later opens from it.
      float open = mix(2.4, 0.05, 1.0 - pow(1.0 - uThreadOn.y, 2.2));
      sum *= 1.0 - smoothstep(open * 0.2, open, far) * smoothstep(0.0, 0.25, uThreadOn.y);
      sum *= 1.0 - smoothstep(0.7, 0.97, uThreadOn.y);
      // One surge of current runs along it while it turns.
      float head = mix(-0.15, 1.15, uThreadOn.z);
      float surge = exp(-pow((along - head) / 0.09, 2.0)) * smoothstep(0.0, 0.1, uThreadOn.z) * smoothstep(1.0, 0.9, uThreadOn.z);
      float core = smoothstep(mix(0.0046, 0.0029, uThreadOn.z), mix(0.0022, 0.0012, uThreadOn.z), far);
      float air = exp(-far * 95.0) * 0.42 + exp(-far * 17.0) * (0.075 + surge * 0.12);
      sum += (vec3(0.75, 0.92, 1.15) * core * (2.0 + surge * 3.0) + vec3(0.12, 0.42, 1.0) * air * (1.0 + surge)) * uThreadOn.x;
    }
    if (uLampOn.x + uLampOn.y > 0.001) {
      vec2 at = (uv - uLamp.xy) * vec2(aspect, 1.0);
      float far = length(at), r = uLamp.z;
      // The dark closes in on the light, and later opens from it. No hard edge: it is light that fades.
      float open = mix(1.9, r * 1.4, uLampOn.y);
      sum *= 1.0 - smoothstep(open * 0.35, open, far) * smoothstep(0.0, 0.2, uLampOn.y);
      sum *= 1.0 - 0.96 * smoothstep(0.75, 1.0, uLampOn.y);
      float disc = 1.0 - smoothstep(r - 0.0025, r + 0.0025, far);
      float outside = max(far - r, 0.0);
      float halo = exp(-outside / (r * 0.7)) * 0.42 + exp(-outside / (r * 3.0)) * 0.1;
      // The flat streak belongs to the headlight only.
      float flare = exp(-abs(at.y) / 0.0035) * exp(-abs(at.x) * 3.2) * uLamp.w;
      sum = mix(sum, uLampColor * (1.5 - 0.35 * far / r), disc * uLampOn.x);
      sum += uLampColor * (halo * (1.0 - disc) + flare * 0.9) * uLampOn.x;
    }
    // Fully opaque, or the untouched picture would show through.
    // One broken pixel would spread through the glow and turn the whole picture black for a moment.
    if (any(isnan(sum)) || any(isinf(sum))) sum = vec3(0.0);
    outputColor = vec4(sum, 1.0);
  }
`

type LensState = {
  liquid: number
  dark: number
  streak: number
  clock: number
  heading: Vector2
  /** How high the water stands, and how far it has turned from green to red. */
  water: number
  ember: number
  /** The line between the towers and the tracks: its shape on the picture, how clear it is, how dark the rest, how far it has turned. */
  thread: Vector2[]
  threadOn: Vector3
  lampColor: Color
  /** The headlight that becomes the moon: its place, size and streak, how clear it is, and how dark the rest. */
  lamp: Vector4
  lampOn: Vector2
}

export class LensEffect extends Effect {
  constructor() {
    super('LensEffect', shader, {
      attributes: EffectAttribute.CONVOLUTION,
      defines: new Map([['THREAD', String(THREAD)]]),
      uniforms: new Map<string, Uniform>([
        ['uThread', new Uniform(Array.from({ length: THREAD }, () => new Vector2()))],
        ['uThreadOn', new Uniform(new Vector3())],
        ['uLampColor', new Uniform(new Color())],
        ['uLamp', new Uniform(new Vector4())],
        ['uLampOn', new Uniform(new Vector2())],
        ['uWater', new Uniform(new Vector2())],
        ['uLiquid', new Uniform(0)],
        ['uClock', new Uniform(0)],
        ['uStreak', new Uniform(0)],
        ['uDark', new Uniform(0)],
        ['uHeading', new Uniform(new Vector2())],
      ]),
    })
  }

  set({ liquid, dark, streak, clock, heading, water, ember, thread, threadOn, lampColor, lamp, lampOn }: LensState) {
    this.uniforms.get('uLamp')!.value.copy(lamp)
    this.uniforms.get('uLampOn')!.value.copy(lampOn)
    this.uniforms.get('uWater')!.value.set(water, ember)
    this.uniforms.get('uThread')!.value = thread
    this.uniforms.get('uThreadOn')!.value.copy(threadOn)
    this.uniforms.get('uLampColor')!.value.copy(lampColor)
    this.uniforms.get('uDark')!.value = dark
    this.uniforms.get('uHeading')!.value.copy(heading)
    this.uniforms.get('uLiquid')!.value = liquid
    this.uniforms.get('uStreak')!.value = streak
    this.uniforms.get('uClock')!.value = clock
  }
}
