import { Effect, EffectAttribute } from 'postprocessing'
import { Color, Uniform, Vector2, Vector3, Vector4 } from 'three'
import { THREAD } from '../journey'

// Everything the "camera lens" does to the finished picture:
// - streaks outwards when the ride is fast
// - splits colours slightly towards the edges
// - darkens all but the line, which swings round from a power line into a rail
// - darkens all but the headlight, which becomes the moon
// - darkens all but the line inside the guitar
const shader = /* glsl */ `
  uniform float uClock;
  uniform float uStreak;
  uniform vec2 uThread[THREAD];
  uniform vec3 uThreadOn;
  uniform vec3 uLampColor;
  uniform vec4 uLamp;
  uniform vec2 uLampOn;
  uniform float uDark;
  uniform vec2 uHeading;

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
    vec2 flow = vec2(0.0), split = dir * edge * (0.004 + uStreak * 0.05);
    vec2 red = vec2(0.0), blue = vec2(0.0);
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
  dark: number
  streak: number
  clock: number
  heading: Vector2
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
        ['uClock', new Uniform(0)],
        ['uStreak', new Uniform(0)],
        ['uDark', new Uniform(0)],
        ['uHeading', new Uniform(new Vector2())],
      ]),
    })
  }

  set({ dark, streak, clock, heading, thread, threadOn, lampColor, lamp, lampOn }: LensState) {
    this.uniforms.get('uLamp')!.value.copy(lamp)
    this.uniforms.get('uLampOn')!.value.copy(lampOn)
    this.uniforms.get('uThread')!.value = thread
    this.uniforms.get('uThreadOn')!.value.copy(threadOn)
    this.uniforms.get('uLampColor')!.value.copy(lampColor)
    this.uniforms.get('uDark')!.value = dark
    this.uniforms.get('uHeading')!.value.copy(heading)
    this.uniforms.get('uStreak')!.value = streak
    this.uniforms.get('uClock')!.value = clock
  }
}
