// The look of the airway wall (22/12/2026). Rings and folds are drawn from each vertex's place along its branch;
// a triangle whose corners were placed on two different branches drew a jagged black line where one bronchus met the
// next. The thin edges of the carinas are drawn as edges, not as steps of the grid.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anatomy } from './helpers.mjs';
import { AirwaySDF } from '../src/anatomy/sdf.js';
import { buildAirwayMesh } from '../src/anatomy/mesh.js';

const { airway, sdf } = anatomy();
const drawn = new AirwaySDF(airway, { membraneEase: 6 }); // as the sim draws it
const split = buildAirwayMesh(drawn, { split: true });

/** Triangles with an edge along which the place on the branch changes faster than the distance does. */
function torn(m) {
  let n = 0;
  const P = m.position, A = m.aAround;
  for (let t = 0; t < m.index.length; t += 3) {
    let bad = false;
    for (let k = 0; k < 3; k++) {
      const a = m.index[t + k], b = m.index[t + (k + 1) % 3];
      const d = Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
      if (Math.abs(A[a * 4] - A[b * 4]) > d + 0.01) bad = true;
    }
    if (bad) n++;
  }
  return n;
}

test('wall pattern: no triangle is stretched between two branches (the jagged black lines)', (t) => {
  assert.equal(torn(split), 0);
  const plain = buildAirwayMesh(drawn);
  t.diagnostic(`${torn(plain)} torn triangles without the split, ${split.stats.copies} vertices copied to mend them`);
  assert.ok(torn(plain) > 1000, 'the check sees them when the split is left out');
  // the copies lie on the originals: same surface, same shading
  assert.deepEqual(split.position.subarray(0, plain.position.length), plain.position);
  assert.deepEqual(split.normal.subarray(0, plain.normal.length), plain.normal);
  assert.equal(split.index.length, plain.index.length);
});

test('carinas: the edge between two daughters is drawn on the edge, lit toward the parent', () => {
  for (const [a, b] of [['RMB', 'LMB'], ['RUL', 'BI'], ['LUL', 'LLL'], ['LB6', 'LLL-BT']]) {
    const i = sdf.index[a], j = sdf.index[b], c = drawn._carina(i, j), m = c.m;
    // down between the two, off centre toward the smaller lumen, until out of both: the edge at its deepest point
    const x = (sdf.r0[j] - sdf.r0[i]) / (2 * c.cos), at = (z) => c.J.map((q, k) => q + x * c.w[k] + z * m[k]);
    let z = 0, p = at(0);
    while (z < 40 && Math.min(drawn.capsule(i, p), drawn.capsule(j, p)) < 0) { z += 0.01; p = at(z); }
    // the nearest vertex drawn there, and which way it faces
    let best = -1, bd = Infinity;
    for (let v = 0; v < split.position.length / 3; v++) {
      const d = Math.hypot(split.position[v * 3] - p[0], split.position[v * 3 + 1] - p[1], split.position[v * 3 + 2] - p[2]);
      if (d < bd) { bd = d; best = v; }
    }
    const up = -(split.normal[best * 3] * m[0] + split.normal[best * 3 + 1] * m[1] + split.normal[best * 3 + 2] * m[2]);
    const s = drawn.surface([0, 1, 2].map((k) => split.position[best * 3 + k]), {});
    assert.ok(s.edge < 0.15, `${a}|${b}: vertex ${s.edge.toFixed(2)} mm off the edge`);
    assert.ok(Math.abs(s.across) < 0.25 && s.web < 0.3, `${a}|${b}: on the web (across ${s.across.toFixed(2)}, web ${s.web.toFixed(2)})`);
    assert.ok(up > 0.7, `${a}|${b}: faces the parent (${up.toFixed(2)})`);
  }
});

test('carinas: the web runs on up the parent wall and fades; none in mid-trachea', () => {
  const tr = airway.byId[airway.root], c = drawn._carina(sdf.index.RMB, sdf.index.LMB);
  const wall = (up, side = 1) => { // the wall `up` mm above the end of the trachea, in line with the edge
    const o = c.J.map((q, k) => q + c.x * c.w[k] - tr.dir[k] * up);
    let r = 0;
    while (r < 20 && drawn.phi(o.map((q, k) => q + side * c.v[k] * r)) < 0) r += 0.02;
    return drawn.surface(o.map((q, k) => q + side * c.v[k] * r), {});
  };
  for (const side of [1, -1]) {
    const near = wall(1, side), mid = wall(3, side);
    assert.ok(near.up > 0 && near.web < 1, JSON.stringify(near));
    assert.ok(mid.web > near.web && mid.up > near.up, JSON.stringify([near, mid]));
  }
  assert.ok(wall(50).web > 5);
  assert.equal(drawn.surface([0, 0, 500], {}).index, -1);
});
