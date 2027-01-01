// Where the biopsy was taken (bleeding drill, replay header bleedRev 2): a point on the airway wall a few mm ahead of the scope,
// in the segment that bleeds, on the roof or the side so that what comes out of it runs down into the pool. The blood seeps into
// the slice of the fluid grid that point lies in, and the drawing shows a wound there and, with each beat, a short jet from it
// (render/spurt-view.js). Pure, and only arithmetic, sqrt and dmath, so that a replay picks the same point.
//
// Exports: SPOT (the numbers), biopsySpot().

import { dsin, dcos, hyp3 } from '../dmath.js';

export const SPOT = {
  fromMm: { value: 5, basis: 'estimate', note: 'the nearest the wall point can be to the lens: the forceps reach a little past the tip' },
  toMm: { value: 14, basis: 'estimate', note: 'the furthest the wall point can be from the lens: a bite is taken within reach of the scope, and a wound further off would be too small to see' },
  tiltDeg: { value: [22, 34], basis: 'estimate', note: 'how far off the scope\'s axis the rays that look for it are tilted, two rings of them' },
  rays: { value: 12, basis: 'estimate', note: 'rays in each ring, turned round the scope\'s axis, that look for the wall point' },
  liftMm: { value: 0.12, basis: 'estimate', note: 'the start of the jet lies this far in from the wall' },
  speedMmS: { value: 320, basis: 'estimate', note: 'how fast the jet leaves the wall' },
  jets: { value: 6, basis: 'estimate', note: 'jets worked out, each a little different: a beat takes one in turn' },
  spread: { value: 0.35, basis: 'estimate', note: 'how far each is turned from the first, as a share of its direction' },
  toLens: { value: 0.1, basis: 'estimate', note: 'how far the jet leans toward the lens, against straight out from the wall: a little, so that it is not drawn end on' },
};
const V = (k) => SPOT[k].value, G = 9810; // mm/s2, down is +y
const DEG = Math.PI / 180, STEP = 0.002, MAXS = 0.06;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => { const l = hyp3(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const at = (p, d, s) => [p[0] + d[0] * s, p[1] + d[1] * s, p[2] + d[2] * s];

/**
 * lens: { pos, fwd, up }. fluid: the AirwayFluid (its slices). sdf: the distance field. slotOf(i): the segment slice i lies in, or null.
 * slot: the segment that bleeds. draw: 0..1 from the run's seed (turns the rays and picks the jets).
 * Returns { p: the wall point, in: the way out of the wall, p0: where the jet starts, cell: the slice, s: mm from the lens,
 * jets: [{ pts: [[x, y, z], ...], hit: [x, y, z] }] } or null if no point qualifies (then the run bleeds as it did in 0.36.0).
 */
export function biopsySpot({ lens, fluid: F, sdf, slotOf, slot, draw = 0 }) {
  const { pos, fwd, up } = lens, right = unit(cross(fwd, up)), from = F.at(pos);
  if (from < 0) return null;
  const ahead = new Set([from, ...F._beyond(from)]), near = V('fromMm'), far = V('toMm');
  let best = null;
  V('tiltDeg').forEach((deg, ring) => {
    const tilt = deg * DEG, ct = dcos(tilt), st = dsin(tilt);
    for (let k = 0; k < V('rays'); k++) {
      const roll = ((k + draw + 0.5 * ring) / V('rays')) * 2 * Math.PI, cr = dcos(roll), sr = dsin(roll);
      const d = unit([0, 1, 2].map((m) => fwd[m] * ct + (right[m] * cr + up[m] * sr) * st));
      const s = sdf.raycast(pos, d, far + 1);
      if (s < near || s > far) continue;
      const wall = at(pos, d, s), out = sdf.grad(wall), inn = [-out[0], -out[1], -out[2]];
      if (!(hyp3(out[0], out[1], out[2]) > 0.5)) continue;
      const p0 = at(wall, inn, V('liftMm'));
      if (!(sdf.phi(p0) < -0.05)) continue;
      const cell = F.at(p0);
      if (cell < 0 || !ahead.has(cell) || slotOf(cell) !== slot) continue;
      // the roof or the side (down is +y, so a roof looks down along inn), near 8 mm, and not far from the middle of the picture
      const score = inn[1] - 0.3 * Math.abs(s - 8) / 8 - 0.4 * (tilt / (V('tiltDeg')[1] * DEG));
      if (!best || score > best.score) best = { score, p: wall, inn, p0, cell, s };
    }
  });
  if (!best) return null;
  return { p: best.p, in: best.inn, p0: best.p0, cell: best.cell, s: best.s, jets: jetsFrom(best, pos, sdf, draw) };
}

/** The jets of a spot: each leaves the wall leaning toward the lens by toLens, turned a little off the first, and falls under gravity until it meets the wall. */
function jetsFrom({ inn, p0 }, eye, sdf, draw) {
  const home = unit(sub(eye, p0)), t1 = unit(cross(inn, Math.abs(inn[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), t2 = cross(inn, t1), out = [];
  for (let j = 0; j < V('jets'); j++) {
    const turn = ((j + draw) / V('jets')) * 2 * Math.PI, w = j === 0 ? 0 : V('spread');
    const d = unit([0, 1, 2].map((m) => inn[m] + V('toLens') * home[m] + w * (t1[m] * dcos(turn) + t2[m] * dsin(turn))));
    const pts = [p0];
    let hit = p0;
    for (let t = STEP; t <= MAXS; t += STEP) {
      const q = [p0[0] + d[0] * V('speedMmS') * t, p0[1] + d[1] * V('speedMmS') * t + 0.5 * G * t * t, p0[2] + d[2] * V('speedMmS') * t];
      if (sdf.phi(q) > -0.02) break;
      pts.push(q); hit = q;
    }
    out.push({ pts, hit });
  }
  return out;
}
