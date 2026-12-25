// How quiet breathing and the heartbeat move the airways (milestone 4 step 2c, 25/12/2026).
//
// Everything in the simulator is kept where it lies in the lung at the end of a quiet breath out: the field the scope feels,
// the drawn wall, the fluid and the marks. That never moves. What moves is how far the lung has gone, in the room, from that
// place: this file gives it for any point (mm, LPS, the carina at the origin). The scope, held by a hand in the room, is solved
// there (rod.js), and is the thing that slides against the airway; so what is seen, felt and scored all follow by themselves.
// The picture needs one thing more, that a place further on moves further than the one round the lens (HEAVE).
//
// Breathing: the lung goes down, a little forward and outward, by more the lower it lies, and the neck stays still. The heart:
// round each of six places next to the airways the tissue is moved one way with each beat, less the further from it.
// How big each is, and where that was measured: docs/patient.md, checked by test 45. Only + - * /, so that a run can be made again
// from its replay to the last bit.

/** How far a full quiet breath in takes the lung, by the published averages (a run takes a share of it: MOTION in patient.js), at the lowest airways (100 mm under the carina): x for each mm from the middle, y, z (mm). */
export const BREATH = [0.03, -3, -10.5];
const TOP = 100, SPAN = 200, LOW = 0.52; // from the top of the trachea in the chest down; and how evenly it grows

/** at: the middle of what moves; r: how far it reaches (mm); by: how far it takes the tissue there, at most (mm); beat: 1 the great vessels, 2 the heart itself. */
export const BEATS = [ // (since 0.23.1 more round the left main bronchus, the left upper lobe and the lingula, less in the left lower lobe and on the right)
  { name: 'aortic arch', at: [24, 4, 4], r: 42, by: [-0.9, -0.4, -1.0], beat: 1 },
  { name: 'left pulmonary artery', at: [44, -2, -20], r: 38, by: [-0.45, -0.3, -0.2], beat: 1 },
  { name: 'left atrium', at: [24, -6, -28], r: 42, by: [-0.3, -0.6, -0.8], beat: 2 },
  { name: 'left ventricle', at: [55, -24, -44], r: 46, by: [-1.5, -0.8, -0.5], beat: 2 },
  { name: 'left ventricle, lower part', at: [46, -22, -84], r: 62, by: [-1.2, -0.5, -0.5], beat: 2 },
  { name: 'right atrium', at: [-18, -30, -48], r: 48, by: [0.45, -0.25, -0.4], beat: 2 },
];

/** Where a lung is in its breath and its beat, all 0 at rest. breath: 1 at the end of a quiet breath in; vessels, heart: 1 at the height of a beat. */
export const still = () => ({ breath: 0, vessels: 0, heart: 0 });

/** How far the lung at (x, y, z) has moved (mm), into out. h: see still. */
export function heaveAt(h, x, y, z, out) {
  const s = z >= TOP ? 0 : Math.min(1.2, (TOP - z) / SPAN), b = h.breath * s * (LOW + (1 - LOW) * s);
  out[0] = b * BREATH[0] * x; out[1] = b * BREATH[1]; out[2] = b * BREATH[2];
  for (let k = 0; k < BEATS.length; k++) {
    const B = BEATS[k], dx = x - B.at[0], dy = y - B.at[1], dz = z - B.at[2], q = 1 - (dx * dx + dy * dy + dz * dz) / (B.r * B.r);
    if (q <= 0) continue;
    const w = q * q * (B.beat === 1 ? h.vessels : h.heart);
    out[0] += w * B.by[0]; out[1] += w * B.by[1]; out[2] += w * B.by[2];
  }
  return out;
}

const f = (x) => (Number.isInteger(x) ? `${x}.0` : String(x)), v3 = (a) => `vec3(${a.map(f).join(', ')})`;
/** The same for the picture: where a point of the lung is seen, the lens being where it is. For every shader that draws something in the airways. */
export const HEAVE = /* glsl */ `
uniform vec3 uHeave;  // breath, vessels, heart
uniform vec3 uHeaved; // how far the lung round the lens has moved (mm)
vec3 heaved(vec3 p) {
  if (uHeave == vec3(0.0)) return p;
  float s = clamp((${f(TOP)} - p.z) / ${f(SPAN)}, 0.0, 1.2), q;
  vec3 u = uHeave.x * s * (${f(LOW)} + ${f(1 - LOW)} * s) * vec3(${f(BREATH[0])} * p.x, ${f(BREATH[1])}, ${f(BREATH[2])}), d;
${BEATS.map((B) => `  d = p - ${v3(B.at)}; q = max(0.0, 1.0 - dot(d, d) / ${f(B.r * B.r)}); u += q * q * ${B.beat === 1 ? 'uHeave.y' : 'uHeave.z'} * ${v3(B.by)};`).join('\n')}
  return p + u - uHeaved;
}`;
