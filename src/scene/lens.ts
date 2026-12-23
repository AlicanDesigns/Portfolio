import { Effect, EffectAttribute } from 'postprocessing'
import { Uniform } from 'three'

// Everything the "camera lens" does to the finished picture:
// - streaks outwards when the ride is fast
// - splits colours slightly towards the edges
// - bends the image like liquid between the two sections
const shader = /* glsl */ `
  uniform float uLiquid;
  uniform float uClock;
  uniform float uStreak;

  vec2 bend(vec2 uv) {
    vec2 q = uv * vec2(aspect, 1.0) * 3.2;
    q += 0.7 * sin(q.yx * 1.6 + uClock * 0.6);
    q += 0.45 * sin(q.yx * 3.1 - uClock * 0.8);
    return vec2(sin(q.y * 1.8 + uClock * 0.5), cos(q.x * 1.6 - uClock * 0.4));
  }

  void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
    vec2 dir = uv - 0.5;
    float edge = dot(dir, dir);
    // Calm at the borders, where there is no picture left to pull in.
    vec2 border = smoothstep(0.0, 0.12, uv) * smoothstep(0.0, 0.12, 1.0 - uv);
    vec2 flow = bend(uv) * border.x * border.y * uLiquid * 0.055;
    vec2 split = dir * edge * (0.012 + uStreak * 0.05) + flow * 0.07;
    float reach = uStreak * smoothstep(0.0, 0.35, edge);
    int count = reach > 0.002 ? 14 : 1;
    float jitter = count > 1 ? rand(uv + fract(uClock)) : 0.0;

    vec3 sum = vec3(0.0);
    for (int i = 0; i < 14; i++) {
      if (i >= count) break;
      vec2 at = 0.5 + dir * (1.0 - reach * (float(i) + jitter) / 14.0) + flow;
      sum.r += texture2D(inputBuffer, at + split).r;
      sum.g += texture2D(inputBuffer, at).g;
      sum.b += texture2D(inputBuffer, at - split).b;
    }
    // Fully opaque, or the untouched picture would show through.
    outputColor = vec4(sum / float(count), 1.0);
  }
`

export class LensEffect extends Effect {
  constructor() {
    super('LensEffect', shader, {
      attributes: EffectAttribute.CONVOLUTION,
      uniforms: new Map([
        ['uLiquid', new Uniform(0)],
        ['uClock', new Uniform(0)],
        ['uStreak', new Uniform(0)],
      ]),
    })
  }

  set(liquid: number, streak: number, clock: number) {
    this.uniforms.get('uLiquid')!.value = liquid
    this.uniforms.get('uStreak')!.value = streak
    this.uniforms.get('uClock')!.value = clock
  }
}
