// How the airways' walls move in a cough (milestone 4 step 2a, 25/12/2026). For the picture only: the field the scope feels
// does not change.
//
// Two things narrow an airway then. The pressure round it, while the air rushes out: most in the main bronchi and the ones
// next to them, where the back wall comes forward as well, and little in the segments. And the lungs emptying, with each
// cough of a fit a bit more: the bronchi further out lose the pull that holds them open, and the squeeze reaches out to
// them too. So every point of the wall has two movements (mm), the first at the height of a cough with full lungs and the
// second what empty lungs add, and the shader adds up shares of the two (airway-material.js; the shares: patient.js, look).
// Thick mucus goes with the wall under it (mucus.js).

import { clamp, smoothstep } from '../math.js';

/**
 * As shares of the airway's radius: the back wall forward, and all of the wall inward, with full lungs; and how much further
 * inward with empty ones. What of an airway's area this takes is held to the published shares (docs/patient.md, test 43).
 */
export const GIVES = {
  trachea: [1.3, 0.02, 0.02], main: [1.25, 0.12, 0.05], intermediate: [0.9, 0.18, 0.08], lobar: [0, 0.27, 0.09], trunk: [0, 0.22, 0.12],
  accessory: [0, 0.05, 0.25], segmental: [0, 0.05, 0.25], subsegmental: [0, 0, 0.25], deep1: [0, 0, 0.21], deep2: [0, 0, 0.2],
};
const NECK = [20, 40]; // mm down the trachea: 2 to 4 cm of it lie in the neck, where the chest does not press on it
const EVEN = 4;        // rounds of evening out

/**
 * What the wall of a branch does at a place on or near it: (branch, place, out) puts into out how far it moves inward with
 * full lungs, how much further with empty ones, and how far forward as part of the back wall (mm).
 */
export function wallGives(sdf) {
  const at = { arc: 0, c: 1, s: 0, off: 0 };
  const B = sdf.airway.branches.map((b, j) => {
    const [back, first, later] = GIVES[b.level], r = b.r0;
    // cartilage all round: it goes oval and three-cornered, each airway in its own way
    const oval = back ? 0 : 0.45, corners = back ? 0 : 0.25, n = 2.4 * j, m = 1.7 * j;
    return { r, back: back * r, first: first * r, later: later * r, top: !b.parent, length: b.length, c2: oval * Math.cos(n), s2: oval * Math.sin(n), c3: corners * Math.cos(m), s3: corners * Math.sin(m) };
  });
  return (j, p, out) => {
    const b = B[j], { arc, c, s, off } = sdf.around(j, p, at), far = Math.min(1, off / b.r), k = b.top ? smoothstep(NECK[0], NECK[1], arc) : 1;
    const lop = k * (1 + far * far * (b.c2 * (c * c - s * s) + b.s2 * 2 * c * s + b.c3 * c * (4 * c * c - 3) + b.s3 * s * (3 - 4 * s * s)));
    out[0] = lop * b.first; out[1] = lop * b.later; out[2] = 0;
    if (b.back === 0 || c <= 0) return out;
    const side = (off * s) / (0.88 * b.r); // the back wall: a dome between the ends of the rings, lower where the airway divides
    if (side * side < 1) out[2] = k * b.back * (1 - side * side) * smoothstep(0, 0.4, (off * c) / b.r) * (b.top ? 1 : 1 - 0.5 * smoothstep(b.length - 1.5 * b.r, b.length, arc));
    return out;
  };
}

/**
 * The movements of a mesh's vertices, six numbers each. position, normal (into the lumen) and index: the mesh; owner, next,
 * margin, next2, margin2: the branches each vertex lies in and near, and how far off those are (AirwaySDF.surface). Near the
 * next two branches a vertex does a share of what they do, equal on the boundary; and the inward movement is evened out over
 * the neighbours, so that no carina or lip of an orifice turns ragged.
 */
export function wallMoves(sdf, { position, normal, index, owner, next, margin, next2, margin2 }) {
  const nv = owner.length, p = [0, 0, 0], g = [0, 0, 0], gives = wallGives(sdf), B = sdf.airway.branches;
  let all, first, later, dome;
  const add = (j, k) => { gives(j, p, g); first += k * g[0]; later += k * g[1]; dome += k * g[2]; };
  const near = (o, j, mm) => (j < 0 ? 0 : 1 - smoothstep(0, clamp(Math.min(B[o].r0, B[j].r0), 1.2, 6), mm));
  let moves = new Float32Array(nv * 6), was = new Float32Array(nv * 6); const domes = new Float32Array(nv);
  for (let v = 0; v < nv; v++) {
    const o = owner[v];
    if (o < 0) continue;
    for (let k = 0; k < 3; k++) p[k] = position[v * 3 + k];
    const a = near(o, next[v], margin[v]), b = near(o, next2[v], margin2[v]);
    all = 1 + a + b; first = later = dome = 0;
    add(o, 1); if (a > 0) add(next[v], a); if (b > 0) add(next2[v], b);
    for (let k = 0; k < 3; k++) { moves[v * 6 + k] = (first * normal[v * 3 + k]) / all; moves[v * 6 + 3 + k] = (later * normal[v * 3 + k]) / all; }
    domes[v] = dome / all;
  }
  const n = new Float32Array(nv);
  for (let round = 0; round < EVEN; round++) {
    [was, moves] = [moves, was];
    moves.set(was); n.fill(1);
    for (let t = 0; t < index.length; t += 3)
      for (let e = 0; e < 3; e++) {
        const i = index[t + e], j = index[t + (e + 1) % 3];
        if (i > j || owner[i] < 0 || owner[j] < 0) continue; // (each edge comes twice, once from either end)
        n[i]++; n[j]++;
        for (let k = 0, x = i * 6, y = j * 6; k < 6; k++, x++, y++) { moves[x] += was[y]; moves[y] += was[x]; }
      }
    for (let v = 0, x = 0; v < nv; v++) for (let k = 0; k < 6; k++, x++) moves[x] /= n[v];
  }
  for (let v = 0; v < nv; v++) moves[v * 6 + 1] -= domes[v]; // (+y is the back)
  return moves;
}
