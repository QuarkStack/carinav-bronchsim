// Airways beyond the table: two more generations past the first subsegmental division, grown by a model rule so
// an ultrathin scope has somewhere to go. No published table gives per-branch directions this deep, so every value
// here is a model (basis 'model'), not a measurement:
//  - calibre: each division gives a larger and a smaller daughter, 0.84 and 0.74 of the parent (mean 0.79, the
//    per-generation ratio of Weibel's 1963 symmetric model, 2^-1/3);
//  - length: 3 diameters (Weibel 1963: length about 3 times diameter from the subsegments outward);
//  - angles: the larger daughter turns 25 degrees, the smaller 40 (the larger daughter turns less, as in flow-
//    dividing models such as Kitaoka 1999);
//  - plane: each division turns about 90 degrees from the one before (airways alternate their branching plane),
//    tried at a few nearby angles and on both sides, keeping the one with the most room from the airways around it.
// Names follow the usual nomenclature below the segment: a/b, then i/ii, then alpha/beta (B1a, B1ai, B1ai-alpha).

import { add, sub, scale, norm, dot, cross, len, addScaled, perp, DEG } from '../math.js';
import { dsin, dcos } from '../dmath.js';

export const DEEP = {
  generations: 2,
  ratioMajor: 0.84, ratioMinor: 0.74,
  angleMajorDeg: 25, angleMinorDeg: 40,
  lengthPerDiameter: 3.0,
  minDiameterMm: 1.2,
  planeTriesDeg: [90, 60, 120, 30, 150, 0],
};

// suffixes for each tier of names, and the tier that follows
const NAMES = { letter: ['a', 'b'], roman: ['i', 'ii'], greek: ['\u03b1', '\u03b2'], digit: ['1', '2'] };
const TIER_AFTER = { letter: 'roman', roman: 'greek', greek: 'digit', digit: 'digit' };

/** Closest distance between segments p0-p1 and q0-q1. */
function segDist(p0, p1, q0, q1) {
  const d1 = sub(p1, p0), d2 = sub(q1, q0), r = sub(p0, q0);
  const a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, r);
  let s, t;
  if (a <= 1e-12 && e <= 1e-12) return len(r);
  if (a <= 1e-12) { s = 0; t = Math.min(1, Math.max(0, f / e)); } else {
    const c = dot(d1, r);
    if (e <= 1e-12) { t = 0; s = Math.min(1, Math.max(0, -c / a)); } else {
      const b = dot(d1, d2), den = a * e - b * b;
      s = den > 1e-12 ? Math.min(1, Math.max(0, (b * f - c * e) / den)) : 0;
      t = (b * s + f) / e;
      if (t < 0) { t = 0; s = Math.min(1, Math.max(0, -c / a)); } else if (t > 1) { t = 1; s = Math.min(1, Math.max(0, (b - c) / a)); }
    }
  }
  return len(sub(addScaled(p0, d1, s), addScaled(q0, d2, t)));
}

/**
 * Records with the deep generations added under every segmental or subsegmental leaf (and under the added ones,
 * generation by generation). positionsOf(records) must return { byId } with start, end, dir, r0 for each branch:
 * the airway builder, passed in so this file does not import it.
 */
export function addDeepAirways(records, positionsOf, generations = DEEP.generations, P = DEEP) {
  if (!generations) return records;
  let out = records.slice();
  for (let g = 1; g <= generations; g++) {
    const air = positionsOf(out);
    const all = Object.values(air.byId);
    const hasKids = new Set(out.map((r) => r.parent).filter(Boolean));
    const leaves = out.filter((r) => !hasKids.has(r.id) && (g === 1 ? ['segmental', 'subsegmental'].includes(r.level) : r.deepGen === g - 1));
    // everything already placed is an obstacle for the new branches (capsules)
    const obstacles = all.map((b) => ({ id: b.id, a: b.start, b: b.end, r: b.r0 }));
    const added = [];
    for (const rec of leaves) {
      const leaf = air.byId[rec.id];
      const dMaj = rec.diameter * P.ratioMajor, dMin = rec.diameter * P.ratioMinor;
      if (dMin < P.minDiameterMm) continue;
      const parent = leaf.parent ? air.byId[leaf.parent] : null;
      let n = parent ? cross(parent.dir, leaf.dir) : perp(leaf.dir);
      n = len(n) < 0.05 ? perp(leaf.dir) : norm(n);
      const start = leaf.end;
      const LMaj = dMaj * P.lengthPerDiameter, LMin = dMin * P.lengthPerDiameter;
      const aMaj = P.angleMajorDeg * DEG, aMin = P.angleMinorDeg * DEG;
      let best = null;
      for (const rotDeg of P.planeTriesDeg) {
        for (const sgn of [1, -1]) {
          // n is perpendicular to the leaf's axis, so turning it about that axis is n cos + (axis x n) sin
          const m = scale(add(scale(n, dcos(rotDeg * DEG)), scale(cross(leaf.dir, n), dsin(rotDeg * DEG))), sgn);
          const uMaj = norm(add(scale(leaf.dir, dcos(aMaj)), scale(m, dsin(aMaj))));
          const uMin = norm(add(scale(leaf.dir, dcos(aMin)), scale(m, -dsin(aMin))));
          const eMaj = addScaled(start, uMaj, LMaj), eMin = addScaled(start, uMin, LMin);
          let room = Infinity;
          for (const o of obstacles) {
            if (o.id === rec.id) continue;
            // start the check a radius in, where the daughter has left its parent's lumen
            room = Math.min(room,
              segDist(addScaled(start, uMaj, dMaj / 2), eMaj, o.a, o.b) - dMaj / 2 - o.r,
              segDist(addScaled(start, uMin, dMin / 2), eMin, o.a, o.b) - dMin / 2 - o.r);
          }
          const score = room - 0.01 * Math.abs(rotDeg - 90);
          if (!best || score > best.score) best = { score, room, uMaj, uMin, eMaj, eMin };
        }
      }
      const tier = rec.nomen ? TIER_AFTER[rec.nomen] : rec.level === 'segmental' ? 'letter' : 'roman';
      const [s1, s2] = NAMES[tier];
      const base = { parent: rec.id, lobe: rec.lobe, side: rec.side, deepGen: g, nomen: tier,
        level: g === 1 ? 'deep1' : 'deep2', basis: { length: 'model', diameter: 'model', direction: 'model' }, crossSection: null, slot: undefined, room: best.room };
      const kids = [
        { ...base, id: rec.id + s1, name: rec.id + s1, length: LMaj, diameter: dMaj, dir: best.uMaj },
        { ...base, id: rec.id + s2, name: rec.id + s2, length: LMin, diameter: dMin, dir: best.uMin },
      ];
      for (const k of kids) {
        added.push(k);
        obstacles.push({ id: k.id, a: addScaled(start, k.dir, k.diameter / 2), b: addScaled(start, k.dir, k.length), r: k.diameter / 2 });
      }
    }
    out = out.concat(added);
  }
  return out;
}
