import { Effect, EffectAttribute } from 'postprocessing'
import { Uniform, Vector2 } from 'three'

// Everything the "camera lens" does to the finished picture:
// - streaks outwards when the ride is fast
// - splits colours slightly towards the edges
// - bends the image like liquid on the way from the intro to the first project
// - folds it like marbled ink between projects, and darkens all but the line
const shader = /* glsl */ `
  uniform float uLiquid;
  uniform float uClock;
  uniform float uStreak;
  uniform float uFold;
  uniform float uDark;
  uniform vec2 uHeading;

  vec2 bend(vec2 uv) {
    vec2 q = uv * vec2(aspect, 1.0) * 3.2;
    q += 0.7 * sin(q.yx * 1.6 + uClock * 0.6);
    q += 0.45 * sin(q.yx * 3.1 - uClock * 0.8);
    return vec2(sin(q.y * 1.8 + uClock * 0.5), cos(q.x * 1.6 - uClock * 0.4));
  }

  // Layers of waves that push each other along, large ones first.
  vec2 marble(vec2 uv, float amount) {
    vec2 start = uv * vec2(aspect, 1.0) * 1.5;
    vec2 p = start;
    for (float i = 1.0; i < 6.0; i++) {
      p.x += amount / i * sin(i * 1.9 * p.y + uClock * 0.35 + i * 1.7);
      p.y += amount / i * cos(i * 1.6 * p.x - uClock * 0.28 + i * 2.3);
    }
    return (p - start) / vec2(aspect, 1.0) / 1.5;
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
    vec2 split = dir * edge * (0.012 + uStreak * 0.05) + flow * 0.07;
    vec2 red = vec2(0.0), blue = vec2(0.0);
    if (uFold > 0.001) {
      // Each colour folds a little differently, so edges fray into a rainbow.
      vec2 green = marble(uv, uFold * 0.5);
      red = marble(uv, uFold * 0.4978) - green;
      blue = marble(uv, uFold * 0.5022) - green;
      flow += green;
    }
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
    // Fully opaque, or the untouched picture would show through.
    outputColor = vec4(sum, 1.0);
  }
`

export class LensEffect extends Effect {
  constructor() {
    super('LensEffect', shader, {
      attributes: EffectAttribute.CONVOLUTION,
      uniforms: new Map<string, Uniform>([
        ['uLiquid', new Uniform(0)],
        ['uClock', new Uniform(0)],
        ['uStreak', new Uniform(0)],
        ['uFold', new Uniform(0)],
        ['uDark', new Uniform(0)],
        ['uHeading', new Uniform(new Vector2())],
      ]),
    })
  }

  set({ liquid, fold, dark, streak, clock, heading }: { liquid: number; fold: number; dark: number; streak: number; clock: number; heading: Vector2 }) {
    this.uniforms.get('uFold')!.value = fold
    this.uniforms.get('uDark')!.value = dark
    this.uniforms.get('uHeading')!.value.copy(heading)
    this.uniforms.get('uLiquid')!.value = liquid
    this.uniforms.get('uStreak')!.value = streak
    this.uniforms.get('uClock')!.value = clock
  }
}
