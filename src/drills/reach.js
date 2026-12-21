// Static reach: can a straight-through scope of a preset's distal diameter pass along the centreline from the
// trachea to 1 mm beyond a segment's mouth? Clearance = wall distance minus the scope radius, sampled every
// 0.25 mm. The bands match the rod's contact zones (scopes.json reach_rule_mm): free at +0.25 mm or more (the
// lumen is at least the scope diameter plus 0.5 mm), blocked below -0.5 mm (the hard limit), wedged in between.
// It ignores bending, so it is a ceiling on reach; the physics test drives the real rod into a few segments.

import { SLOTS, pathTo } from '../anatomy/tree.js';
import { hyp3 } from '../dmath.js';

const v = (o) => (o && typeof o === 'object' && 'value' in o ? o.value : o);

/** Smallest clearance (mm) along a polyline for a scope of radius r. */
export function minClearanceAlong(sdf, pts, r, stepMm = 0.25) {
  let min = Infinity, at = null;
  const p = [0, 0, 0];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const L = hyp3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const n = Math.max(1, Math.ceil(L / stepMm));
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      p[0] = a[0] + (b[0] - a[0]) * t; p[1] = a[1] + (b[1] - a[1]) * t; p[2] = a[2] + (b[2] - a[2]) * t;
      const c = -sdf.phi(p) - r;
      if (c < min) { min = c; at = p.slice(); }
    }
  }
  return { min, at };
}

/** Band for a clearance, using the handling rule (defaults: free >= +0.25, blocked < -0.5). */
export function reachBand(c, handling) {
  const rule = handling?.reach_rule_mm || {};
  const freeAt = (rule.free_if_lumen_at_least_od_plus ?? 0.5) / 2;
  const blockedBelow = -(rule.blocked_if_lumen_below_od_minus ?? 1.0) / 2;
  return c >= freeAt ? 'free' : c >= blockedBelow ? 'wedged' : 'blocked';
}

/**
 * Static reach of all 18 slots for one preset: { slot: { band, clearance, branch } }. A slot with several mouths
 * (a variant that splits its segment bronchus) takes the roomiest one.
 */
export function staticReach(airway, sdf, preset, handling) {
  const r = v(preset.distal_od_mm) / 2;
  const out = {};
  for (const s of SLOTS) {
    const mouths = airway.slotTops ? airway.slotTops[s] || [] : airway.orifices[s] ? [airway.orifices[s]] : [];
    if (!mouths.length) { out[s] = { band: 'missing', clearance: null }; continue; }
    let best = null;
    for (const o of mouths) {
      const b = airway.byId[o.branch];
      const pts = pathTo(airway, b.parent).points.slice(1);
      pts.push(b.start, [o.point[0] + o.normal[0], o.point[1] + o.normal[1], o.point[2] + o.normal[2]]);
      const { min } = minClearanceAlong(sdf, pts, r);
      if (!best || min > best.min) best = { min, branch: o.branch };
    }
    out[s] = { band: reachBand(best.min, handling), clearance: Number(best.min.toFixed(3)), branch: best.branch };
  }
  return out;
}

/** Subsegmental branches whose mouths a preset can reach without passing the hard limit. */
export function reachableSubsegments(airway, sdf, preset, level = 'subsegmental') {
  const r = v(preset.distal_od_mm) / 2;
  const ids = [];
  for (const b of airway.branches) {
    if (b.level !== level) continue;
    const pts = pathTo(airway, b.id).points;
    const d = Math.min(b.length * 0.5, b.r0 + 1);
    const mouth = [b.start[0] + b.dir[0] * d, b.start[1] + b.dir[1] * d, b.start[2] + b.dir[2] * d];
    const { min } = minClearanceAlong(sdf, pts.slice(1, -1).concat([mouth]), r);
    if (min >= -0.5) ids.push(b.id);
  }
  return ids;
}
