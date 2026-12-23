import { Effect } from 'postprocessing'
import { Uniform } from 'three'

// Bends the whole picture like liquid while travelling between the sections.
const shader = /* glsl */ `
  uniform float uAmount;
  uniform float uClock;
  void mainUv(inout vec2 uv) {
    vec2 q = uv * vec2(aspect, 1.0) * 3.0;
    q += 0.6 * sin(q.yx * 1.6 + uClock * 0.6);
    q += 0.35 * sin(q.yx * 2.9 - uClock * 0.8);
    vec2 bend = vec2(sin(q.y * 1.8 + uClock * 0.5), cos(q.x * 1.6 - uClock * 0.4));
    vec2 edge = smoothstep(0.0, 0.15, uv) * smoothstep(0.0, 0.15, 1.0 - uv);
    uv += bend * edge.x * edge.y * uAmount * 0.035;
  }
`

export class LiquidEffect extends Effect {
  constructor() {
    super('LiquidEffect', shader, {
      uniforms: new Map([
        ['uAmount', new Uniform(0)],
        ['uClock', new Uniform(0)],
      ]),
    })
  }

  set(amount: number, clock: number) {
    this.uniforms.get('uAmount')!.value = amount
    this.uniforms.get('uClock')!.value = clock
  }
}
