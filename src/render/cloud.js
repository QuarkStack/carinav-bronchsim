// Cloudy fluid round the lens (23/12/2026): what the scope sees when its lens lies in fluid that holds mucus. Each mm of
// it takes a share of the light, on the way out and again on the way back, and sends a little of it straight back into
// the lens as a pale veil, most of all from close by. So with much mucus the view ends 2 to 3 cm ahead, in a cream
// haze; with a little of it the wall is nearly as plain as in saline and only the depths are pale instead of black.
// How cloudy it is goes by the share of mucus in it alone (fluid.js: cloud), with no steps in between.
//
// Everything drawn in the airway (the wall, the fluid's surface, mucus, bubbles, debris) asks the same function, and so
// does the camera's exposure. Above the fluid's surface the air is clear.
//
// Blood (23/12/2026) takes the colours apart: haemoglobin takes thirty times as much of the green and the blue as of the
// red. So a hundredth of it turns the wall red from a centimetre off, and with a few hundredths there is nothing but a
// dark red glow from just in front of the lens. The same numbers colour fluid seen from above, froth and bubbles: `bled`
// gives a colour as seen through so many mm of fluid with that share of blood.

const BACK = 0.2, THICK = 0.064;  // of the light lost, the share that comes straight back to the lens in fluid this cloudy; set by eye
const PALE = [1.0, 0.76, 0.56];   // the colour of it, before the tint of being under water

/** The share that comes straight back, for fluid that takes `lost` of the light in each mm: more of it the fewer specks there are to block the way. */
export const glow = (lost) => (lost > 0 ? BACK * lost * Math.pow(lost / THICK, -0.55) : 0);

export const MILKY = 1.7;         // from outside: how fast fluid hides what is under it, by the mm and the share of mucus

/**
 * The share of the light that undiluted blood takes in each mm, red, green and blue: from the absorption of oxygenated
 * haemoglobin at 150 g/L (tabulated by S. Prahl, omlc.org/spectra/hemoglobin), averaged over 600 to 645, 500 to 579 and
 * 450 to 500 nm: 0.57, 20.7 and 19.1. To the red, which mostly gets lost by being scattered about, 0.8 is added (estimate).
 */
export const BLOOD_MM = [1.37, 20.7, 19.1];
const GLOWS = 0.30;               // of the red light, the share that undiluted blood sends straight back in each mm; set by eye
const DARK = 4.5;                 // how much darker than by its brightness alone the camera shows that glow; set by eye
export const BLOOD = [0.155, 0.0050, 0.0047]; // the colour of so much blood that nothing shows through it; set by eye, as red as those numbers allow

/** What is left of red, green and blue after going to and fro through mm of fluid with this share of blood. */
export const tinge = (share, mm) => BLOOD_MM.map((k) => Math.exp(-2 * k * share * mm));

const f = (x) => x.toFixed(4);
const vec = (v) => `vec3(${v.map(f).join(', ')})`;
/**
 * Blood also scatters, which the numbers above leave out: by them alone half of the red light still comes through 0.25 mm of
 * it and back, and dark things show through. So what lies under blood is taken out of the picture before its colour is worked out.
 * HIDES: how fast, for each mm of undiluted blood (98% by 0.2 mm; set by eye). solid(): how much of that is left when it is
 * diluted: next to nothing below a twentieth, where it is a red stain as before. BARE: the colour of a film of it too thin to
 * be dark, in the place of whatever it hides. evened(): the light on blood, held nearer to the middle of the picture's range,
 * so that a pool stays the same red from 3 mm to 12 mm off, and red rather than white close by. lamped(): the same for blood
 * in the air and in films: it falls off with the distance and out of the beam as the light on the wall does, and is only held back close by.
 */
export const HIDES = 20;
export const BARE = [0.50, 0.0125, 0.0120];
export const solid = (share) => share * share * (3 - 2 * share);
/** The share of what lies under mm of fluid with this share of blood that is hidden. */
export const buried = (share, mm) => 1 - Math.exp(-HIDES * solid(share) * Math.max(0, mm));
/** GLSL: a colour seen through mm of fluid with this share of blood in it, on the way there and back. */
export const BLED = /* glsl */ `
vec3 bled(vec3 c, float share, float mm) { vec3 t = exp(-2.0 * share * mm * ${vec(BLOOD_MM)}); return c * t + ${vec(BLOOD)} * (1.0 - t); }
float solid(float share) { return share * share * (3.0 - 2.0 * share); }`;
/** GLSL for the same. Goes after CLOUD. */
export const OPAQUE = /* glsl */ `
#define BARE ${vec(BARE)}
uniform float uShown; // the exposure of the picture
float buried(float share, float mm) { return 1.0 - exp(-${f(HIDES)} * solid(share) * max(mm, 0.0)); }
float evened(float fall) { float x = max(fall * uShown, 1e-5) / 0.55; return 0.55 * min(pow(max(x, 0.0), 0.4), 1.5) / max(uShown, 1e-3); }
float lamped(float fall) { return 0.75 * fall / (1.0 + max(fall * uShown, 0.0) / 2.0); }`;
/** Goes after the shader's own uLight, uBeam, uGain, uD0, uTime and uNoise. */
export const CLOUD = /* glsl */ `${BLED}
uniform float uStain; // the share of blood in the fluid round the lens
uniform vec4 uCloud; // the share of light lost in each mm round the lens; how far over the lens the surface stands (mm); how milky fluid looks from outside; glow()
// lit is what p sends to the lens, d mm away with l the way there: how it arrives. hides: how much of what lies behind p it hides, 0..1
vec3 clouded(vec3 lit, float hides, vec3 p, float d, vec3 l) {
  if (uCloud.x + uStain <= 0.0) return lit;
  float rise = uLight.y - p.y, s = rise > uCloud.y ? d * max(uCloud.y, 0.0) / max(rise, 1e-3) : d; // only as far as the fluid goes
  float above = uCloud.y < 0.0 && rise <= uCloud.y ? smoothstep(0.0, 0.02, uStain) : 0.0; // (and, for blood with the lens still over it, only from where the sight goes under)
  s *= 1.0 - above * uCloud.y / min(rise, -1e-3);
  float a = max(atan(s / uD0), 1e-4), mid = 0.5 * uD0 * log(1.0 + s * s / (uD0 * uD0)) / a; // where on the way the veil comes from
  float drifts = 0.72 + 0.56 * textureLod(uNoise, ((uLight - l * min(s, 9.0)) * 0.14 + vec3(0.0, 0.2, 0.4) * uTime) / 64.0, 0.0).r;
  float veil = uGain * uCloud.w * drifts * a / uD0 * exp(-2.0 * uCloud.x * mid) * mix(0.35, 1.0, smoothstep(0.35, 0.95, dot(-l, uBeam)));
  vec3 lost = uCloud.x + uStain * ${vec(BLOOD_MM)}, k = 2.0 * lost + 0.64 / uD0;
  vec3 pale = ${vec(PALE)} * veil * exp(-2.0 * uStain * mid * ${vec(BLOOD_MM)});
  vec3 red = vec3(uGain * ${f(GLOWS)} * uStain * (0.55 + 0.9 * (drifts - 0.5)) * mix(0.35, 1.0, smoothstep(0.35, 0.95, dot(-l, uBeam))) / (uD0 * uD0)) * (1.0 - exp(-k * s)) / k * (1.0 - 0.55 * above); // light sent back by the blood on the way; from over it, no more than its surface does (water-surface.js)
  return lit * exp(-(2.0 * lost + ${f(HIDES)} * solid(clamp(uStain, 0.0, 1.0))) * s) + (pale + red) * hides;
}`;

/** The same for the exposure: cloud [lost, over, share of blood], s mm to the wall, rise mm it lies above the lens. Gives [veil, left]. */
export function cloudy([lost, over, stain = 0], s, rise, gain, d0) {
  if (rise > over) s *= Math.max(over, 0) / Math.max(rise, 1e-3);
  else if (over < 0 && stain > 0) s *= 1 - (Math.min(1, stain / 0.02) * over) / Math.min(rise, -1e-3);
  const a = Math.max(Math.atan(s / d0), 1e-4), mid = (0.5 * d0 * Math.log(1 + (s * s) / (d0 * d0))) / a;
  const veil = (0.8 * gain * glow(lost) * a * Math.exp(-2 * lost * mid)) / d0, left = Math.exp(-2 * lost * s);
  if (!(stain > 0)) return [veil, left];
  // red is all there is to go by, and a picture that is nothing but red comes out dark
  const r = BLOOD_MM[0], k = 2 * (lost + stain * r) + 0.64 / d0, see = (mm) => Math.exp(-2 * stain * r * mm), hides = Math.exp(-HIDES * solid(Math.min(1, stain)) * s);
  return [veil * see(mid) + (DARK * 0.55 * gain * GLOWS * stain * (1 - Math.exp(-k * s))) / (k * d0 * d0), left * see(s) * hides];
}
