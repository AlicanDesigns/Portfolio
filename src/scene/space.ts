// The shaders of the hero: see Hero.tsx for what they show.

const noise = /* glsl */ `
  float hash(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  float noise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  float clouds(vec3 p) {
    // Every layer is turned, so the grid behind the noise never lines up into an edge.
    const mat3 turn = mat3(0.00, 1.60, 1.20, -1.60, 0.72, -0.96, -1.20, -0.96, 1.28);
    p = turn * p * 0.5;
    float sum = noise(p) * 0.52;
    p = turn * p + 7.1;
    sum += noise(p) * 0.27;
    p = turn * p + 3.3;
    sum += noise(p) * 0.14;
    p = turn * p + 1.7;
    return sum + noise(p) * 0.07;
  }
`

export const skyVertex = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

export const skyFragment = /* glsl */ `
  uniform float uTime;
  uniform vec3 uHole;
  uniform float uSize;
  uniform mat3 uInto;
  uniform float uBorn;
  uniform float uWave;
  uniform int uSteps;
  uniform float uPower;
  uniform float uSpin;
  varying vec3 vDir;
  ${noise}

  // Around the hole, beyond this distance, light goes practically straight.
  const float REACH = 16.0;
  const float INNER = 2.5;
  const float OUTER = 9.6;

  vec3 stars(vec3 d, float cells, float size, float share) {
    vec3 cell = floor(d * cells);
    float pick = hash(cell);
    if (pick > share) return vec3(0.0);
    vec3 seed = vec3(hash(cell + 11.0), hash(cell + 23.0), hash(cell + 37.0));
    vec3 at = normalize((cell + 0.2 + 0.6 * seed) / cells);
    float far = length(d - at) / size;
    float glow = exp(-far * far) + 0.05 / (1.0 + far * far * 0.6) * smoothstep(9.0, 3.0, far);
    float twinkle = 0.75 + 0.25 * sin(uTime * (0.6 + seed.x * 2.0) + seed.y * 40.0);
    return mix(vec3(0.55, 0.75, 1.0), vec3(1.0, 0.78, 0.6), seed.z * seed.z) * glow * twinkle * (0.3 + 3.2 * pow(seed.y, 5.0));
  }

  vec3 space(vec3 d, float calm) {
    // Nebulas: clouds pushed around by other clouds, with dark dust in front.
    vec3 q = d * 2.1 + vec3(2.0, 0.4, 5.0);
    float push = clouds(q);
    float gas = clouds(q * 1.35 + push * 1.7 + uTime * 0.004);
    float dust = clouds(q * 2.6 - push * 1.4 + 9.0);
    float body = smoothstep(0.42, 0.8, gas);
    float rim = pow(1.0 - abs(gas * 2.0 - 1.0), 8.0);
    vec3 tint = mix(vec3(0.012, 0.055, 0.20), vec3(0.13, 0.028, 0.15), smoothstep(0.35, 0.65, push));
    tint = mix(tint, vec3(0.006, 0.13, 0.19), smoothstep(0.5, 0.75, dust) * 0.6);
    vec3 color = vec3(0.0015, 0.0025, 0.009);
    color += tint * (body * 0.75 + rim * 0.12) * smoothstep(0.75, 0.38, dust);
    color += (stars(d, 95.0, 0.0010, 0.13) + stars(d, 38.0, 0.0015, 0.06) * 1.6) * calm;
    return color;
  }

  // The disk: gas that is torn into rings, because the inside turns faster.
  float gasAt(float r, float a, float t) {
    float turned = a + t * 5.5 / pow(r, 1.5);
    vec2 c = vec2(cos(turned), sin(turned));
    float n = noise(vec3(c * 1.8, r * 2.3)) * 0.5 + noise(vec3(c * 4.0 + 5.0, r * 5.7)) * 0.3 + noise(vec3(c * 9.0, r * 13.0)) * 0.2;
    return n;
  }
  vec4 disk(vec3 hit, vec3 v) {
    float r = length(hit.xz);
    if (r < INNER || r > OUTER) return vec4(0.0);
    float a = atan(hit.z, hit.x) - uSpin;
    // Two copies take turns, so the rings never wind up into mush.
    const float T = 26.0;
    float p0 = fract(uTime / T), p1 = fract(uTime / T + 0.5);
    float w = abs(p0 * 2.0 - 1.0);
    float gas = mix(gasAt(r, a, (p0 - 0.5) * T), gasAt(r + 3.7, a, (p1 - 0.5) * T), w);
    float k = (r - INNER) / (OUTER - INNER);
    gas = smoothstep(0.26 + k * 0.16, 0.86, gas);
    float edge = smoothstep(0.0, 0.05, k) * pow(1.0 - k, 1.4);
    vec3 color = mix(vec3(1.0, 0.86, 0.68), vec3(1.0, 0.42, 0.10), smoothstep(0.0, 0.17, k));
    color = mix(color, vec3(0.86, 0.14, 0.13), smoothstep(0.12, 0.45, k));
    color = mix(color, vec3(0.24, 0.10, 0.52), smoothstep(0.42, 0.9, k));
    float heat = 0.4 + 2.3 * pow(INNER / r, 2.2);
    // The side that turns towards us is brighter and bluer.
    vec3 flow = normalize(vec3(hit.z, 0.0, -hit.x));
    float boost = 1.0 / (1.0 - dot(flow, -normalize(v)) * 0.62 * sqrt(INNER / r));
    color = mix(color, color.bgr * vec3(0.7, 0.9, 1.1), clamp((boost - 1.15) * 0.3, 0.0, 0.3));
    float wave = exp(-pow((r - uWave) / 1.3, 2.0)) * uPower;
    color *= (gas * 1.5 + 0.06) * heat * pow(boost, 1.7) * (1.0 + wave * 5.0);
    float lit = smoothstep(k - 0.25, k + 0.05, uBorn * 1.3 - 0.2);
    return vec4(color * edge * lit, clamp(gas * 1.25 + 0.1, 0.0, 0.96) * edge * lit);
  }

  void main() {
    vec3 p = uInto * (cameraPosition - uHole) / uSize;
    vec3 v = uInto * normalize(vDir);
    vec3 color = vec3(0.0);
    float left = 1.0;
    float nearest = 1e3;

    // To the edge of the hole's reach in one go.
    float b = dot(p, v);
    float c = dot(p, p) - REACH * REACH;
    float disc = b * b - c;
    bool meets = disc > 0.0 && (c < 0.0 || b < 0.0);
    bool caught = false;
    if (meets) {
      if (c > 0.0) p += v * (-b - sqrt(disc));
      vec3 turn = cross(p, v);
      float h2 = dot(turn, turn);
      for (int i = 0; i < 110; i++) {
        if (i >= uSteps) break;
        float r = length(p);
        nearest = min(nearest, r);
        if (r < 1.0) { caught = true; break; }
        if (r > REACH + 0.1 && dot(p, v) > 0.0) break;
        float dt = clamp((r - 0.6) * 0.17, 0.045, 1.6);
        v -= 1.5 * h2 * p / (r * r * r * r * r) * dt;
        vec3 next = p + v * dt;
        if (p.y * next.y < 0.0) {
          vec4 d = disk(mix(p, next, p.y / (p.y - next.y)), v);
          color += d.rgb * left;
          left *= 1.0 - d.a;
          if (left < 0.02) break;
        }
        p = next;
      }
    }
    if (!caught && left > 0.02) {
      color += space(normalize(v), mix(0.12, 1.0, smoothstep(6.0, 15.5, nearest))) * left * (0.25 + 0.75 * uBorn);
      // The thin ring of light that has circled the hole.
      color += vec3(1.0, 0.62, 0.38) * exp(-pow((nearest - 1.5) * 7.0, 2.0)) * 0.9 * left * uBorn;
    }
    gl_FragColor = vec4(color, 1.0);
  }
`

/** The galaxy: position holds the distance from the hole, the angle and the height. */
export const galaxyVertex = /* glsl */ `
  attribute vec3 aLook;
  uniform float uTime;
  uniform vec3 uHole;
  uniform float uSize;
  uniform mat3 uOut;
  uniform float uBorn;
  uniform float uWave;
  uniform float uPower;
  uniform vec3 uMouse;
  uniform float uTouch;
  uniform float uSpin;
  uniform float uPixels;
  uniform float uGas;
  varying vec3 vColor;
  void main() {
    float r = position.x;
    // They stream out of the centre when the page loads.
    float born = smoothstep(0.0, 1.0, uBorn * 1.6 - (r - 10.0) / 27.0 * 0.6);
    float a = position.y + uSpin - uTime * 0.012 - (1.0 - born) * 2.4;
    r *= mix(0.3, 1.0, born);
    vec3 at = vec3(cos(a) * r, position.z, sin(a) * r);
    at.y += sin(uTime * 0.4 + aLook.x * 40.0) * 0.12;

    // Stars near the mouse rise out of the disk and swirl.
    float reach = distance(at.xz, uMouse.xz);
    float near = exp(-reach * reach / 14.0) * uTouch * (1.0 - uGas * 0.7);
    at.y += near * (0.8 + 2.6 * aLook.x);
    float wave = exp(-pow((r - uWave) / 1.9, 2.0)) * uPower;
    at.y += wave * (1.5 + 2.5 * aLook.y);

    vec3 world = uHole + uOut * at * uSize;
    // Behind the hole, their light bends around it as well.
    vec3 axis = uHole - cameraPosition;
    float toHole = length(axis);
    axis /= toHole;
    vec3 q = world - cameraPosition;
    float depth = dot(q, axis);
    if (depth > toHole) {
      vec3 side = q - axis * depth;
      float b = max(length(side) / depth, 0.0001);
      float bent = 2.0 * uSize * (depth - toHole) / (toHole * depth);
      side *= (b + sqrt(b * b + 4.0 * bent)) * 0.5 / b;
      world = cameraPosition + axis * depth + side;
    }
    vec4 view = viewMatrix * vec4(world, 1.0);
    gl_Position = projectionMatrix * view;
    float dist = max(-view.z, 0.5);
    float k = (position.x - 10.0) / 27.0;
    float px = projectionMatrix[1][1] * uPixels * 0.5 / dist;

    vec3 blue = mix(vec3(0.10, 0.32, 1.0), vec3(0.62, 0.82, 1.0), aLook.x * aLook.x);
    vec3 warm = mix(vec3(1.0, 0.34, 0.24), vec3(1.0, 0.74, 0.50), aLook.x);
    vec3 color = mix(warm, blue, smoothstep(0.02, 0.38, k + (aLook.y - 0.5) * 0.25));
    // Here and there a pink cloud where stars are born.
    float nursery = smoothstep(0.62, 0.95, sin(position.y * 5.0 + position.x * 0.9) * 0.5 + 0.5) * (1.0 - aLook.z);
    color = mix(color, vec3(1.0, 0.26, 0.42), nursery * 0.4);

    float alpha;
    if (uGas > 0.5) {
      gl_PointSize = min((1.6 + aLook.x * 2.6) * px, uPixels * 0.3);
      alpha = 0.013 * (1.0 - smoothstep(0.55, 1.0, k)) * (0.3 + 0.7 * smoothstep(0.0, 0.3, k));
      color = mix(color, vec3(0.14, 0.18, 0.9), 0.5 * aLook.y);
    } else {
      float big = pow(aLook.y, 14.0);
      float size = min((0.006 + 0.007 * aLook.x + big * 0.034) * px * 2.0, uPixels * (0.0028 + big * 0.004));
      gl_PointSize = max(size, 1.4);
      alpha = min(size / 1.4, 1.0) * (0.30 + big * 1.7) * (1.0 - smoothstep(0.7, 1.0, k) * 0.7) * (0.22 + 0.78 * smoothstep(0.0, 0.32, k));
      alpha *= 1.0 + near * 2.0 + wave * 4.0;
      color = mix(color, vec3(0.5, 0.95, 1.0), clamp(near * 0.7 + wave * 0.5, 0.0, 0.8));
    }
    // Room for the words in the lower left corner.
    vec2 ndc = gl_Position.xy / gl_Position.w;
    float words = projectionMatrix[0][0] < projectionMatrix[1][1] ? smoothstep(0.1, -0.7, ndc.x) * smoothstep(0.15, -0.35, ndc.y) : smoothstep(0.1, -0.3, ndc.y);
    alpha *= 1.0 - 0.8 * words;
    alpha *= smoothstep(0.6, 3.0, dist) * born;
    vColor = color * alpha;
  }
`

export const galaxyFragment = /* glsl */ `
  uniform float uGas;
  varying vec3 vColor;
  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float d = dot(p, p);
    if (d > 1.0) discard;
    float shape = uGas > 0.5 ? (1.0 - d) * (1.0 - d) : exp(-d * 4.0) * (1.0 - d);
    gl_FragColor = vec4(vColor * shape, 1.0);
  }
`

export const planetVertex = /* glsl */ `
  varying vec3 vAt;
  varying vec3 vWorld;
  varying vec3 vNormalWorld;
  void main() {
    vAt = normalize(position);
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vNormalWorld = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`

export const planetFragment = /* glsl */ `
  uniform vec3 uHole;
  uniform float uKind;
  uniform float uAir;
  uniform float uBorn;
  varying vec3 vAt;
  varying vec3 vWorld;
  varying vec3 vNormalWorld;
  ${noise}
  void main() {
    vec3 n = normalize(vNormalWorld);
    vec3 eye = normalize(cameraPosition - vWorld);
    vec3 sun = normalize(uHole - vWorld);
    float light = dot(n, sun);
    if (uAir > 0.5) {
      float rim = pow(clamp(dot(-n, eye) * 2.4, 0.0, 1.0), 2.6);
      vec3 glow = mix(vec3(0.10, 0.35, 1.0), vec3(1.0, 0.54, 0.34), smoothstep(0.35, 0.95, light));
      gl_FragColor = vec4(glow * rim * smoothstep(-0.35, 0.7, light) * 1.5 * uBorn, 1.0);
      return;
    }
    vec3 color;
    float day = smoothstep(-0.08, 0.6, light);
    float edge = pow(1.0 - max(dot(n, eye), 0.0), 3.5);
    if (uKind > 0.5) {
      // A moon: grey rock with craters.
      float rock = clouds(vAt * 5.0);
      color = vec3(0.45, 0.42, 0.5) * (0.35 + rock) * day * 0.9 + vec3(0.01, 0.015, 0.035);
    } else {
      float land = clouds(vAt * 2.3 + 4.0);
      float coast = smoothstep(0.5, 0.53, land);
      // Weather: bands of cloud, torn up into finer and finer shreds.
      vec3 blown = vAt * vec3(5.0, 11.0, 5.0) + clouds(vAt * 6.0) * 1.1;
      float sheet = clouds(blown) * 0.62 + clouds(blown * 4.3 + 2.0) * 0.26 + clouds(blown * 15.0) * 0.12;
      float cloud = smoothstep(0.5, 0.72, sheet);
      vec3 ground = mix(vec3(0.01, 0.035, 0.10), vec3(0.05, 0.06, 0.09) * (0.5 + land), coast);
      color = ground * (0.12 + day * 1.2) * mix(vec3(0.6, 0.7, 1.2), vec3(1.4, 0.8, 0.75), day);
      color += cloud * vec3(0.62, 0.46, 0.42) * day * 0.3 + cloud * vec3(0.006, 0.01, 0.03);
      // The night side is a living world: cities, and lines of light between them.
      vec3 g = vAt * 30.0;
      float town = smoothstep(0.52, 0.8, noise(vAt * 11.0)) * coast;
      float lamps = smoothstep(0.72, 0.95, noise(g * 6.0)) * 1.3 + pow(1.0 - abs(noise(g * 0.8) * 2.0 - 1.0), 30.0) * 0.35;
      color += mix(vec3(1.0, 0.55, 0.2), vec3(0.25, 0.8, 1.0), noise(vAt * 4.0)) * town * lamps * 0.9 * smoothstep(0.1, 0.45, dot(n, eye)) * (1.0 - smoothstep(-0.05, 0.25, light)) * (1.0 - cloud * 0.8);
    }
    vec3 air = mix(vec3(0.08, 0.32, 1.0), vec3(1.0, 0.56, 0.36), smoothstep(0.2, 0.9, light));
    color += air * edge * smoothstep(-0.45, 0.5, light) * (uKind > 0.5 ? 0.25 : 2.0);
    gl_FragColor = vec4(color * uBorn, 1.0);
  }
`

/** Inside the hole: a tunnel of light around the camera, with the way out in the middle. */
export const tunnelFragment = /* glsl */ `
  uniform float uTime;
  uniform float uTravel;
  uniform float uShow;
  uniform float uExit;
  uniform mat4 uView;
  varying vec3 vDir;
  ${noise}
  void main() {
    vec3 d = normalize(mat3(uView) * vDir);
    float r = length(d.xy) / max(-d.z, 0.001);
    if (d.z > -0.05) r = 20.0;
    float a = atan(d.y, d.x);
    // How far down the wall of the tunnel this pixel is.
    float deep = 1.0 / max(r, 0.02);
    float z = deep * 1.1 + uTravel + uTime * 0.6;
    a += 0.35 * sin(z * 0.16) + deep * 0.07;
    vec2 c = vec2(cos(a), sin(a));
    float walls = clouds(vec3(c * 2.4, z * 0.42));
    float lines = noise(vec3(c * 17.0, z * 0.30));
    float fine = noise(vec3(c * 52.0, z * 0.7));
    float glow = smoothstep(0.42, 0.85, walls);
    float streak = pow(lines, 7.0) * 4.0 + pow(fine, 12.0) * 12.0;
    float hue = noise(vec3(c * 1.1, z * 0.13));
    vec3 tint = mix(vec3(1.0, 0.20, 0.35), vec3(0.30, 0.14, 1.0), smoothstep(0.25, 0.5, hue));
    tint = mix(tint, vec3(0.05, 0.62, 1.0), smoothstep(0.5, 0.72, hue));
    float fade = exp(-deep * 0.11);
    vec3 color = tint * (glow * 0.75 + 0.03) * fade + mix(tint, vec3(1.0), 0.14) * streak * (0.25 + glow) * fade;
    // Light from the far end.
    color += vec3(0.35, 0.6, 1.0) * exp(-r * r * 26.0) * 1.3;

    // The way out opens as a hole in the wall of light, frayed at the edge.
    float border = uExit * (0.92 + 0.16 * noise(vec3(c * 3.0, uTime * 0.7)));
    float open = uExit > 0.001 ? smoothstep(border, border * 0.86, r) : 0.0;
    float ring = uExit > 0.001 ? exp(-pow((r - border) / (0.03 + uExit * 0.07), 2.0)) : 0.0;
    color += vec3(0.5, 0.8, 1.6) * ring * 1.1 * smoothstep(3.2, 1.2, uExit);
    float alpha = uShow * (1.0 - open);
    gl_FragColor = vec4(color, alpha);
  }
`
