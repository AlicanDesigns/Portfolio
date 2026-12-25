/** Where the cracks are, and how the lava in them flows. The stone and the smoke share it. */
export const cracks = /* glsl */ `
  /** How far down the lava is. */
  const float DEEP = 0.34;
  float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  /** Noise together with its slope. */
  vec4 noised(vec3 x) {
    vec3 i = floor(x), w = fract(x);
    vec3 u = w * w * w * (w * (w * 6.0 - 15.0) + 10.0), du = 30.0 * w * w * (w * (w - 2.0) + 1.0);
    float a = hash(i), b = hash(i + vec3(1, 0, 0)), c = hash(i + vec3(0, 1, 0)), d = hash(i + vec3(1, 1, 0));
    float e = hash(i + vec3(0, 0, 1)), f = hash(i + vec3(1, 0, 1)), g = hash(i + vec3(0, 1, 1)), h = hash(i + vec3(1, 1, 1));
    float k1 = b - a, k2 = c - a, k3 = e - a, k4 = a - b - c + d, k5 = a - c - e + g, k6 = a - b - e + f, k7 = -a + b + c - d + e - f - g + h;
    return vec4(a + k1 * u.x + k2 * u.y + k3 * u.z + k4 * u.x * u.y + k5 * u.y * u.z + k6 * u.z * u.x + k7 * u.x * u.y * u.z,
      du * vec3(k1 + k4 * u.y + k6 * u.z + k7 * u.y * u.z, k2 + k5 * u.z + k4 * u.x + k7 * u.z * u.x, k3 + k6 * u.x + k5 * u.y + k7 * u.x * u.y));
  }
  /** A crack through the stone: how far away it is, and which way. */
  vec4 cleft(vec3 p, vec3 up, float size, vec3 bend) {
    vec4 k = noised(p * size + bend);
    float side = k.x * 2.0 - 1.0;
    vec3 way = k.yzw * 2.0 * size * sign(side);
    // Measured along the surface. Where a crack would run flat under it, there is none.
    way -= up * dot(way, up);
    float steep = length(way) / size;
    return vec4(abs(side) / (max(steep, 0.01) * size) + (1.0 - smoothstep(0.3, 0.8, steep)) * 0.3, way / (max(steep, 0.55) * size));
  }
  vec4 branch(vec3 p, vec3 up, vec3 jag) { return cleft(p, up, 1.25, jag * 1.2 + 31.0); }
  /** How wide a branch is. It starts at a break and ends inside the stone. */
  float branchWidth(float off, float wide, float fine) { return (0.044 + 0.06 * fine) * (1.0 - smoothstep(0.3, 0.95, off + (wide - 0.5) * 0.6)); }
  /** Dark crust drifts on the lava, and tears open: slowly in large tongues, faster in small ones. */
  float tornAt(vec3 p, float time) {
    vec3 flow = vec3(time * 0.16, -time * 0.26, time * 0.1);
    return smoothstep(0.36, 0.62, noised(p * 2.1 + flow).x * 0.62 + noised(p * 6.3 + flow * 2.3 + 9.0).x * 0.38);
  }
`
