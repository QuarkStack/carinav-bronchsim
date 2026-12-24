// How the airways narrow in a cough (milestone 4 step 2a, src/anatomy/squeeze.js): by about as much as published, further out
// as a fit empties the lungs, with no gap where airways meet; and only in the picture. Sources: docs/patient.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anatomy } from './helpers.mjs';
import { AirwaySDF } from '../src/anatomy/sdf.js';
import { buildAirwayMesh } from '../src/anatomy/mesh.js';
import { GIVES } from '../src/anatomy/squeeze.js';
import { Patient, PATIENT } from '../src/scope/patient.js';
import { LensCare } from '../src/scope/lens-care.js';
import { WaterSurface } from '../src/render/water-surface.js';
import { makeAirwayMaterial } from '../src/render/airway-material.js';

const { airway, upper } = anatomy([], { upper: true });
const m = buildAirwayMesh(new AirwaySDF(airway, { membraneEase: 6, upper }), { cell: 0.5, split: true });
const P = m.position, nv = P.length / 3;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const on = new Map(airway.branches.map((b, i) => [i, []]));
for (let i = 0; i < nv; i++) if (m.aBranch[i] >= 0) on.get(m.aBranch[i]).push(i);
/** The share (%) of its area a branch has lost halfway along it: press, how hard the cough presses; spent, how empty the lungs are. */
function lost(b, press, spent) {
  const u = b.dir, e = Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], k = dot(e, u), l = Math.sqrt(1 - k * k);
  const x = e.map((c, i) => (c - k * u[i]) / l), y = [u[1] * x[2] - u[2] * x[1], u[2] * x[0] - u[0] * x[2], u[0] * x[1] - u[1] * x[0]];
  const slab = on.get(airway.branches.indexOf(b)).filter((i) => Math.abs(dot([0, 1, 2].map((k) => P[3 * i + k] - b.start[k]), u) - 0.5 * b.length) < Math.max(0.6, 0.1 * b.length));
  const area = (press, spent) => { // of the outline through the middles of 48 sectors
    const sum = Array.from({ length: 48 }, () => [0, 0, 0]);
    for (const i of slab) {
      const was = [0, 1, 2].map((k) => P[3 * i + k] - b.start[k]), now = was.map((c, k) => c + press * m.aPress[3 * i + k] + spent * m.aSpent[3 * i + k]);
      const s = sum[Math.min(47, Math.floor((48 * (Math.atan2(dot(was, y), dot(was, x)) + Math.PI)) / (2 * Math.PI)))];
      s[0] += dot(now, x); s[1] += dot(now, y); s[2]++;
    }
    const q = sum.filter((s) => s[2]).map((s) => [s[0] / s[2], s[1] / s[2]]);
    return 0.5 * Math.abs(q.reduce((a, [x0, y0], n) => a + x0 * q[(n + 1) % q.length][1] - q[(n + 1) % q.length][0] * y0, 0));
  };
  return 100 * (1 - area(press, spent) / area(0, 0));
}
const mean = (levels, press, spent) => { const all = airway.branches.filter((b) => levels.includes(b.level)).map((b) => lost(b, press, spent)); return all.reduce((a, b) => a + b, 0) / all.length; };
const between = (x, lo, hi, what) => assert.ok(x > lo && x < hi, `${what}: ${x.toFixed(0)}%, not ${lo} to ${hi}`);

test('at the height of a cough each airway loses about the published share of its area, the small ones little', () => {
  assert.ok(airway.branches.every((b) => GIVES[b.level]));
  between(lost(airway.byId.TR, 1, 0), 33, 63, 'trachea (48, standard deviation 15)');
  between(lost(airway.byId.RMB, 1, 0), 48, 86, 'right main (67, 19)');
  between(lost(airway.byId.LMB, 1, 0), 45, 78, 'left main (61, 17)');
  between(lost(airway.byId.BI, 1, 0), 39, 84, 'intermediate (62, 23)');
  between(mean(['lobar'], 1, 0), 38, 58, 'lobar (49)');
  between(mean(['segmental', 'accessory'], 1, 0), 5, 22, 'segments, with full lungs');
  between(mean(['subsegmental', 'deep1', 'deep2'], 1, 0), -1, 1, 'beyond them');
});

test('as the lungs empty the narrowing reaches further out, and some of it stays between the coughs', () => {
  between(mean(['segmental', 'accessory'], 1, 1), 40, 60, 'segments');
  between(mean(['subsegmental'], 1, 1), 34, 50, 'subsegments (34 from a breath out alone)');
  between(mean(['deep1', 'deep2'], 1, 1), 28, 45, 'beyond (38, 37)');
  between(mean(['segmental', 'accessory'], 0, 0.6), 15, 30, 'segments between two coughs (26 from a breath out)');
  for (const b of airway.branches) assert.ok(lost(b, 1, 1) < 80, `${b.id} stays open`);
});

test('no gap opens where airways meet, and nothing moves above the chest', () => {
  const at = new Map(); let copies = 0;
  for (let i = 0; i < nv; i++) {
    const move = [0, 1, 2].flatMap((k) => [m.aPress[3 * i + k], m.aSpent[3 * i + k]]), size = Math.hypot(...move);
    assert.ok(Number.isFinite(size));
    if (m.aBranch[i] < 0) { assert.equal(size, 0); continue; }
    if (P[3 * i + 2] > airway.byId.TR.start[2] - 15) assert.ok(size < 1e-3, 'in the neck');
    const key = `${P[3 * i]},${P[3 * i + 1]},${P[3 * i + 2]}`, was = at.get(key);
    if (was === undefined) at.set(key, move.join()); else { copies++; assert.equal(move.join(), was, 'all copies of a point on a boundary go the same way'); }
  }
  assert.ok(copies > 5000, `${copies}`);
});

test('what lies on the wall goes with it: thick mucus, and the pattern of the wall itself', () => {
  const { sdf } = anatomy(), wall = makeAirwayMaterial(), w = new WaterSurface(wall), c = new LensCare({ sdf, presetId: 'standard', tipR: 2.45, nearMm: 3, gap: 20, seed: 3, secretions: 'thick' });
  w.update(c.fluid, 1, null, null, c); w.update(c.fluid, 0, null, null, c);
  const g = w.mucus.geometry.attributes, tree = [], off = [], by = [];
  for (let i = 0; i < nv; i++) if (m.aBranch[i] >= 0) tree.push(i);
  for (let k = 0; k < w.mucus.nv; k += 29) {
    const thick = g.aLies.array[3 * k], q = [0, thick, 0].map((x, i) => x + g.position.array[3 * k + i]); // the wall under it
    if (thick < 0.05) continue; // (its rim lies in the wall)
    let best = 1e9, at = 0;
    for (const i of tree) { const d = (P[3 * i] - q[0]) ** 2 + (P[3 * i + 1] - q[1]) ** 2 + (P[3 * i + 2] - q[2]) ** 2; if (d < best) { best = d; at = i; } }
    off.push(Math.hypot(...[0, 1, 2].map((i) => m.aPress[3 * at + i] + m.aSpent[3 * at + i] - g.aPress.array[3 * k + i] - g.aSpent.array[3 * k + i])));
    by.push(Math.hypot(...[0, 1, 2].map((i) => m.aPress[3 * at + i] + m.aSpent[3 * at + i])));
  }
  const share = (x, q) => x.sort((a, b) => a - b)[Math.floor(q * x.length)];
  assert.ok(off.length > 60 && share(by, 0.9) > 4, `${off.length} points, on wall that moves by up to ${share(by, 0.9)} mm`);
  assert.ok(share(off, 0.5) < 0.4 && share(off, 0.9) < 1.6, `half within ${share(off, 0.5)} mm of what the wall does, nine in ten within ${share(off, 0.9)}`);
  // a pattern goes by where a point lies at rest: by where it is now, vessels slid over the wall in a cough (v0.21.0)
  for (const f of [wall.fragmentShader, w.mucus.materials[0].fragmentShader])
    for (const [use] of f.replace(/\/\/.*/g, '').matchAll(/\b(?:vnoise|vslope|tints?|fbm|capillaries|beads|beading|floor)\((?:vec3\()?vWorld[^;]*/g)) assert.match(use, /uTime/, 'only what runs along the wall anyway');
});

test('each cough of a fit empties the lungs a bit further; the breath in after it fills them, and the airways open again', () => {
  const { sdf } = anatomy(), lens = { pos: airway.byId.RMB.start }, care = { dosed: false, gaveMl: 0, fluid: { blow() {} }, coughedOn() {} };
  const rod = { n: 0, s: [], x: [], contact: [], radius: [] };
  for (const seed of [7, 8, 11]) {
    const p = new Patient({ sdf, seed, coughs: 'usual' }), empty = [];
    p.level = 9; p._last = { by: 'touch', where: 'trachea' };
    let k = 0, n = 0;
    do {
      p.update(1 / 120, { rod, lens, care }); k++;
      if (p.count.coughs > n) { n = p.count.coughs; empty.push(0); }
      if (n) empty[n - 1] = Math.max(empty[n - 1], p.look.empty); else assert.equal(p.look.empty, 0);
    } while (p.cough);
    assert.ok(n >= 3 && empty[0] > 0.35 && empty[0] < 0.5, `${empty}`); // (of all a fit brings up, the first cough brings 40 to 70%)
    for (let i = 1; i < n; i++) assert.ok(empty[i] > empty[i - 1] && empty[i] < 1, `${empty}`);
    const [a, b] = [empty[0] / empty[n - 1], (empty[1] - empty[0]) / empty[n - 1]];
    assert.ok(a > 0.4 && a < 0.7 && b > 0.18 && b < 0.32, `the first ${a}, the second ${b} of what the fit brought up`);
    for (let i = 0; i < 120 * PATIENT.fillsS.value + 2; i++) p.update(1 / 120, { rod, lens, care });
    assert.deepEqual([p.look.empty, p.look.bulge], [0, 0]);
  }
});
