// The waves on the fluid in the airways (23/12/2026). In a tube a few millimetres to a centimetre wide water does not
// ripple like a pond: it rocks from side to side and to and fro, in a few smooth waves about as long as the airway is
// wide. Here they are six, two rocking and four running across them, laid out over the whole chest seen from above, so
// that they go on over a carina without a break. How high they stand differs from place to place with how much the fluid
// there has been stirred (water-surface.js), and all of them keep the fluid's own time, which slows as it settles.
//
// The same table makes the shaders' waves (the surface, its edge on the wall, and the light it bends onto the wall
// under it) and those that the bubbles ride on, so that all of them agree.

// for each: radians per mm along x and z, its share of the height, 1 if it runs or 0 if it rocks, and how fast
const TABLE = [
  [0.38, 0.06, 0.50, 0, 1],
  [0.10, 0.34, 0.34, 0, 1.25],
  [0.47, -0.36, 0.26, 1, 1.75],
  [-0.30, 0.66, 0.19, 1, 2.25],
  [0.84, 0.72, 0.12, 1, 3],
  [-1.25, 0.80, 0.07, 1, 3.5],
];
export const TURN = 8 * Math.PI; // the clock starts again after this much without a jump: every wave has come round

const f = (x) => x.toFixed(4);
export const WAVES = /* glsl */ `
uniform float uWave;  // how far the waves have come (radians)
uniform vec4 uChurn;  // where suction is drawing the fluid in, and how hard (0..1)
// at a place seen from above (x and z, mm): the height of the waves, 1 for the highest; their slope along x and z, by
// the mm; and how sharply they are bowed, which gathers the light under a crest and spreads it under a trough
vec4 waves(vec2 p) {
  float a, s, c;
  vec4 w = vec4(0.0);
${TABLE.map(([x, z, much, runs, k]) => `  a = dot(p, vec2(${f(x)}, ${f(z)}))${runs ? ` - ${f(k)} * uWave` : ''}; ${runs ? `s = ${f(much)} * sin(a); c = ${f(much)} * cos(a);` : `c = ${f(much)} * cos(${f(k)} * uWave); s = c * sin(a); c *= cos(a);`}
  w += vec4(s, c * ${f(x)}, c * ${f(z)}, s * ${f(x * x + z * z)});`).join('\n')}
  return w;
}
// round the channel's mouth under suction (mm): a hollow, and rings that run in to it
vec3 churned(vec2 p) {
  vec2 q = p - uChurn.xz;
  float r = sqrt(dot(q, q) + 0.6), e = exp(-r * r / 7.0), g = exp(-r / 6.0), a = 1.3 * r + 2.0 * uWave;
  float h = -1.1 * e + 0.42 * g * sin(a), d = 2.2 * r / 7.0 * e + 0.42 * g * (1.3 * cos(a) - sin(a) / 6.0);
  return uChurn.w * vec3(h, d * q / r);
}`;

/** The height of the waves at x, z (as waves() above gives it), with the clock at `turn`. */
export function waveAt(x, z, turn) {
  let h = 0;
  for (const [kx, kz, much, runs, k] of TABLE) h += runs ? much * Math.sin(kx * x + kz * z - k * turn) : much * Math.sin(kx * x + kz * z) * Math.cos(k * turn);
  return h;
}
