// The slices the airways are cut into for the fluid (fluid.js), about 4 mm long, numbered branch by branch. The mesh
// (mesh.js) needs the same numbers, to tell each point of the wall which slices it lies in.
//
// A mouth start has three runs of slices more (24/12/2026), numbered after the tree's. Each is to them what a branch is to those:
// - the mouth, from the front teeth to behind the tongue. With the patient on their back it leads steeply down, so fluid
//   only runs there;
// - the throat, on along its back wall to the mouth of the oesophagus, which is held shut. Here fluid gathers: behind the
//   larynx, and in the piriform fossae on either side of it (on their back a patient's valleculae hold none);
// - the larynx, from the notch between the arytenoids, over which that pool spills once it is full, through the cords to
//   the trachea.

import { clamp } from '../math.js';

export const SLICE = 4; // mm
/**
 * How far above the cords the oesophagus begins to be held shut (mm). Set by a published measurement: in 25 healthy adults
 * with a numbed throat, sitting 45 degrees up, the pool behind the larynx held 0.7 mL before it spilled over the notch (Dua
 * 2011, doi 10.1152/ajpgi.00046.2011). So does this one at that angle; lying flat it holds a little over 2 mL.
 */
const SHUT_MM = 1;
const STEEP = 0.7; // the mouth's run goes on for as long as the way down is steeper than this
const WIDE = 24.5; // mm: as far to either side as the piriform fossae reach

/**
 * For each branch, and after them for each run of an upper airway (UpperAirway), the number of its first slice and how many
 * it has. runs: those runs, as { length, wide: mm to either side, at(mm along it): { pos, dir } }. place(p): which run a point lies in (its number in
 * first and count) and how far along it (mm; less than nothing in front of the teeth), or null in the trachea and beyond.
 * sliceAt: the slice that far along one, as a number that runs on from the middle of each to the middle of the next.
 */
export function slicesAlong(branches, upper = null) {
  const first = [], count = [], { runs, place } = upper ? throat(upper, branches.length) : { runs: [], place: () => null }, all = [...branches, ...runs];
  let n = 0;
  all.forEach((b, i) => { first[i] = n; n += count[i] = Math.max(1, Math.round(b.length / SLICE)); });
  return { first, count, runs, place, sliceAt: (i, mm) => first[i] + clamp((mm / all[i].length) * count[i] - 0.5, 0, count[i] - 1) };
}

function throat(upper, from) {
  const { U1, u1S, wall, A } = upper, at = (s) => U1.at(s - u1S.offset), notch = wall.notch_a_mm, foot = -upper.data.sizes.subglottis_length_mm.value;
  let turns = u1S.arcEnd;
  while (at(turns).dir[1] < STEEP) turns -= 0.5;
  let end = turns;
  while (upper.height(at(end).pos) > SHUT_MM) end += 0.25;
  const down = A.map((c) => -c);
  return {
    runs: [
      { length: turns, wide: WIDE, at },
      { length: end - turns, wide: WIDE, at: (mm) => at(turns + mm) },
      { length: notch - foot, wide: wall.half_width_mm, at: (mm) => ({ pos: upper.W(notch - mm, 0), dir: down }) },
    ],
    place(p) {
      if (!upper.inBounds(p)) return null;
      const [a, back, x] = upper.local(p);
      if (back < (wall.p_mm[0] + wall.p_mm[1]) / 2 && Math.abs(x) < wall.half_width_mm) { // in front of the arytenoids
        if (a < foot) return null;
        if (a < notch) return { i: from + 2, mm: notch - a };
      }
      const s = upper.along(p);
      return s < turns ? { i: from, mm: s } : { i: from + 1, mm: s - turns };
    },
  };
}
