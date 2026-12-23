// The froth that suction draws up out of the small airways (scope/draw-up.js): a mass of bubbles too small to make out one by
// one, near white, combed toward the channel's mouth. The same pattern on the face of it in each opening
// (draw-up-view.js) and on the wall on its way to the channel (airway-material.js), so that they run into each other.

/** GLSL, after the noise: uPort (the channel's mouth), uRuns (how far it has run, s), uRise and uRiseK are wanted. */
export const FROTH = /* glsl */ `
uniform vec3 uPort;
uniform float uRuns;
uniform vec4 uRise[3];  // the openings it comes out of: middle, radius
uniform vec3 uRiseK;    // how much of it lies on the wall from there to the channel, 0..1
uniform vec3 uRiseF;    // and round the opening itself
/** x: how white it is here, y: how thick it lies, both 0..1. d: mm from the lens. */
vec2 combed(vec3 p, float d) {
  vec3 v = p - uPort;
  float far = max(length(v), 0.3);
  vec3 u = v / far;
  float run = 0.55 * far + 9.0 * uRuns;
  float a = vnoise(u * 9.0 + vec3(0.13, 0.21, 0.17) * run), b = vnoise(u * 34.0 + vec3(-0.3, 0.42, 0.24) * run + 17.0);
#if DETAIL > 0
  float c = vnoise(u * 60.0 + vec3(0.5, -0.33, 0.44) * run + 40.0);
#else
  float c = 0.5;
#endif
  float near = 1.0 - smoothstep(2.0, 6.0, d); // too near to focus
  float s = mix(0.40 * a + 0.33 * b + 0.27 * c, 0.5, 0.6 * near);
  return vec2(0.62 + 0.80 * (s - 0.2), s);
}
/** How much of the wall at p the froth covers on its way to the channel, before its pattern. */
float rises(vec3 p) {
  float m = 0.0;
  for (int i = 0; i < 3; i++) {
    float k = uRiseK[i], r = uRise[i].w;
    if (max(k, uRiseF[i]) <= 0.01) continue;
    vec3 o = uRise[i].xyz, way = uPort - o, q = p - o;
    float t = clamp(dot(q, way) / max(dot(way, way), 1e-3), 0.0, 1.0);
    float off = length(q - t * way) / mix(1.15 * r, 1.1, t);
    m = max(m, k * (1.0 - smoothstep(0.45, 1.75, off)) * (1.0 - 0.30 * t));
    m = max(m, uRiseF[i] * (1.0 - smoothstep(0.95, 1.75, length(q) / r)));
  }
  return m;
}
const vec3 WHITE = vec3(1.0, 0.86, 0.75);
/** The light that goes to and fro between the bubbles makes it paler than the wall round it, the more so further off. */
float glows(float d) { return 1.35 + min(d * d / 50.0, 3.4); }
`;
