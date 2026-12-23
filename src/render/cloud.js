// Cloudy fluid round the lens (23/12/2026): what the scope sees when its lens lies in fluid that holds mucus. Each mm of
// it takes a share of the light, on the way out and again on the way back, and sends a little of it straight back into
// the lens as a pale veil, most of all from close by. So with much mucus the view ends 2 to 3 cm ahead, in a cream
// haze; with a little of it the wall is nearly as plain as in saline and only the depths are pale instead of black.
// How cloudy it is goes by the share of mucus in it alone (fluid.js: cloud), with no steps in between.
//
// Everything drawn in the airway (the wall, the fluid's surface, mucus, bubbles, debris) asks the same function, and so
// does the camera's exposure. Above the fluid's surface the air is clear.

const BACK = 0.2, THICK = 0.064;  // of the light lost, the share that comes straight back to the lens in fluid this cloudy; set by eye
const PALE = [1.0, 0.76, 0.56];   // the colour of it, before the tint of being under water

/** The share that comes straight back, for fluid that takes `lost` of the light in each mm: more of it the fewer specks there are to block the way. */
export const glow = (lost) => (lost > 0 ? BACK * lost * Math.pow(lost / THICK, -0.55) : 0);

export const MILKY = 1.7;         // from outside: how fast fluid hides what is under it, by the mm and the share of mucus

const f = (x) => x.toFixed(4);
/** Goes after the shader's own uLight, uBeam, uGain, uD0, uTime and uNoise. */
export const CLOUD = /* glsl */ `
uniform vec4 uCloud; // the share of light lost in each mm round the lens; how far over the lens the surface stands (mm); how milky fluid looks from outside; glow()
// what is seen at p, d mm away with l the way from there to the lens: rgb the veil before it, a what is left of its light
vec4 cloudy(vec3 p, float d, vec3 l) {
  float rise = uLight.y - p.y, s = rise > uCloud.y ? d * max(uCloud.y, 0.0) / max(rise, 1e-3) : d; // only as far as the fluid goes
  float a = max(atan(s / uD0), 1e-4), mid = 0.5 * uD0 * log(1.0 + s * s / (uD0 * uD0)) / a; // where on the way the veil comes from
  float drifts = 0.72 + 0.56 * textureLod(uNoise, ((uLight - l * min(s, 9.0)) * 0.14 + vec3(0.0, 0.2, 0.4) * uTime) / 64.0, 0.0).r;
  float veil = uGain * uCloud.w * drifts * a / uD0 * exp(-2.0 * uCloud.x * mid) * mix(0.35, 1.0, smoothstep(0.35, 0.95, dot(-l, uBeam)));
  return vec4(vec3(${PALE.map(f).join(', ')}) * veil, exp(-2.0 * uCloud.x * s));
}`;

/** The same for the exposure: cloud [lost, over], s mm to the wall, rise mm it lies above the lens. Gives [veil, left]. */
export function cloudy([lost, over], s, rise, gain, d0) {
  if (rise > over) s *= Math.max(over, 0) / Math.max(rise, 1e-3);
  const a = Math.max(Math.atan(s / d0), 1e-4), mid = (0.5 * d0 * Math.log(1 + (s * s) / (d0 * d0))) / a;
  return [(0.8 * gain * glow(lost) * a * Math.exp(-2 * lost * mid)) / d0, Math.exp(-2 * lost * s)];
}
