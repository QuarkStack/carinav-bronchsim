// The vocal cords and the false cords (milestone 4 step 1c): what is drawn is what the scope feels, they open and close
// with each breath as far as was measured, and they close round the scope without ever pushing it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anatomy, scopes, scoring } from './helpers.mjs';
import { foldMesh, FOLD_KINDS } from '../src/anatomy/folds.js';
import { Patient, PATIENT } from '../src/scope/patient.js';
import { ReachDrill } from '../src/drills/drill-reach.js';

const DT = 1 / 120;
const { airway, sdf, upper } = anatomy([], { upper: true });
const { cords, falseCords } = upper.folds;
const lens = { pos: upper.W(20, 6, 0), fwd: upper.A.map((x) => -x), up: upper.P ?? [0, 1, 0] };
const care = { dosed: false, gaveMl: 0, fluid: { blow() {} }, coughedOn() {} };
/** A straight scope down the larynx to the height a, at p and x, as the patient sees it. */
function scopeAt(a, p, x, r = 2.4) {
  const at = []; for (let h = 60; h > a; h -= 4) at.push(h); at.push(a);
  const pos = at.map((h) => upper.W(h, p, x));
  return { n: at.length, x: pos.flat(), s: at.map((h) => h - a), radius: at.map(() => r), contact: at.map(() => 0) };
}
const reset = () => { cords.half = [cords.rest, cords.rest]; falseCords.half = [falseCords.rest, falseCords.rest]; };

test('the cords as drawn lie on the wall the scope feels, wherever they stand, and face the way it does', () => {
  const g = [0, 0, 0];
  for (const half of [-0.2, 1, 3, 5]) {
    cords.half = [half, half * 0.8];
    let off = 0, turned = 0;
    for (const F of [cords, falseCords]) for (const [u, h, nu, na] of F.section(6)) for (let p = F.front - 1; p < F.back - 0.1; p += 0.37) for (const side of [1, -1]) {
      const stands = F.half[side > 0 ? 0 : 1], e = stands * F.shape(p), bends = stands * F.bends, c = 1 / Math.sqrt(1 + bends * bends), x = e + u / c;
      if (x > F.lateral - 0.2) continue; // (in the side wall)
      off = Math.max(off, Math.abs(F.dist(F.height + h, p, side * x, side, g)));
      turned = Math.max(turned, Math.hypot(g[0] - na, g[1] + nu * c * bends, g[2] - nu * c * side));
    }
    assert.ok(off < 1e-6, `half ${half}: ${off} mm off`); assert.ok(turned < 1e-6, `half ${half}: normals ${turned} off`);
  }
  reset();
  const m = foldMesh(upper); // and every triangle faces the lumen
  const V = (i) => m.position.slice(3 * i, 3 * i + 3), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  let wrong = 0;
  for (let t = 0; t < m.index.length; t += 3) {
    const F = Math.abs(m.aAround[4 * m.index[t] + 3]) > 1.5 ? falseCords : cords; // (the root, folded in deep in the wall, is never seen)
    if ([0, 1, 2].some((k) => Math.abs(upper.local(V(m.index[t + k]))[2]) > F.lateral - 1e-3)) continue;
    const [A, B, C] = [0, 1, 2].map((k) => V(m.index[t + k])), i = m.index[t], side = Math.sign(m.aAround[4 * i + 3]);
    const n = cross(B.map((x, k) => x - A[k]), C.map((x, k) => x - A[k])), out = upper.L.map((l, k) => l * side * m.normal[3 * i] + upper.A[k] * m.normal[3 * i + 1]);
    if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] <= 0) wrong++;
  }
  assert.equal(wrong, 0);
});

test('the opening has about the area measured in quiet breathing, wide and narrow', () => {
  const area = (half) => { let sum = 0; for (let p = cords.front; p < cords.back; p += 0.05) sum += 0.1 * Math.max(0, half * cords.shape(p)); return sum; };
  assert.ok(Math.abs(area(5) - 126) < 0.12 * 126, `${area(5)}`); assert.ok(Math.abs(area(2.85) - 70) < 0.12 * 70, `${area(2.85)}`);
});

test('breathing: they open to 10 mm and come back to 6, about 16 times a minute; the false cords keep still', () => {
  const out = upper.widths.out / 2, wide = upper.widths.in / 2;
  assert.deepEqual([out, wide], [3, 5]);
  const P = new Patient({ sdf, seed: 5, coughs: 'usual', breathes: true }), far = scopeAt(40, 6, 0);
  let least = 99, most = 0, breaths = 0, was = P.breath.t, open = 0;
  const n = 120 * 60;
  for (let k = 0; k < n; k++) {
    P.update(DT, { rod: far, lens, care });
    if (P.breath.t < was) breaths++;
    was = P.breath.t; least = Math.min(least, cords.half[0]); most = Math.max(most, cords.half[0]);
    assert.equal(cords.half[0], cords.half[1]); assert.equal(falseCords.half[0], falseCords.rest);
    if (P.open > 0.5) open++;
  }
  assert.ok(breaths >= 14 && breaths <= 18, `${breaths} breaths in a minute`);
  assert.ok(Math.abs(least - out) < 0.05 && most > wide - 0.4 && most < wide + 0.6, `${least} to ${most}`);
  assert.ok(open / n > 0.25 && open / n < 0.45, `open for ${(100 * open) / n}% of the time`);
  assert.equal(P.count.coughs, 0, 'nothing touched it');
  const mm = PATIENT.breathS.value; assert.ok(mm > 3 && mm < 5);
  reset();
});

test('they close round the scope wherever it lies, never into it, and shut when it has gone', () => {
  for (const [p, x, r] of [[6, 0, 2.4], [2, 1, 2.4], [8, -2, 2.4], [6, 0.5, 3.1], [9, 0, 1.4]]) {
    const P = new Patient({ sdf, seed: 11, coughs: 'usual', breathes: true }), through = scopeAt(-30, p, x, r);
    // the scope came down while they were as wide as it needed
    cords.half = [7, 7];
    let near = 99, closest = 99;
    P.cough = { t: 0, more: 2, k: 1, by: 'touch', first: true, wet: false }; // at its hardest: a cough shuts them
    for (let k = 0; k < 120 * 6; k++) {
      P.update(DT, { rod: through, lens, care });
      for (let a = -5; a <= 11; a += 0.5) near = Math.min(near, upper.cordDistance(upper.W(a, p, x)) - r);
      closest = Math.min(closest, cords.half[0] + cords.half[1]);
    }
    assert.ok(near > 0.1, `scope at ${p}, ${x}: ${near} mm clear`);
    assert.ok(near < 0.4, `and they come close to it (${near} mm)`);
    if (r < 2) assert.ok(closest < 5, `closer round a thin one (${closest})`);
    reset();
  }
  const P = new Patient({ sdf, seed: 11, coughs: 'usual', breathes: true }), above = scopeAt(30, 6, 0);
  P.cough = { t: 0, more: 0, k: 1, by: 'touch', first: true, wet: false };
  let shut = 99, squeezed = 99;
  for (let k = 0; k < 120; k++) { P.update(DT, { rod: above, lens, care }); shut = Math.min(shut, cords.half[0]); squeezed = Math.min(squeezed, falseCords.half[0]); }
  assert.ok(shut < 0 && squeezed < falseCords.rest - 3, `${shut}, ${squeezed}`);
  reset();
});

test('from the trachea there are no cords to move, and a new run brings them back to rest', () => {
  cords.half = [1, 2];
  const d = new ReachDrill({ airway, sdf, scopes, scoring, presetId: 'standard', start: 'mouth', seed: 'x' });
  assert.deepEqual(cords.half, [cords.rest, cords.rest]); assert.ok(d.patient.upper);
  const plain = anatomy(), t = new ReachDrill({ airway: plain.airway, sdf: plain.sdf, scopes, scoring, presetId: 'standard', seed: 'x' });
  assert.equal(t.patient.upper, null); t.tick({ advance: 1, roll: 0, lever: 0, suction: 0, buttons: 0 }); assert.equal(t.patient.open, 0);
  assert.deepEqual(FOLD_KINDS.map((k) => !!upper.folds[k]), [true, true]);
});
