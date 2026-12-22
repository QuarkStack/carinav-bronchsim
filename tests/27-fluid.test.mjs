// Fluid in the airways (22/12/2026): it runs and pools by gravity with the patient supine, nothing is lost or made on
// the way, suction needs the channel in it, and part of it does not come back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anatomy } from './helpers.mjs';
import { AirwayFluid, slicesOf, FLUID, KINDS } from '../src/scope/fluid.js';
import { LensCare, seedNumber } from '../src/scope/lens-care.js';

const DT = 1 / 120;
const { airway, sdf } = anatomy();
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`);
const grid = slicesOf(sdf);
const random = (seed) => { let s = seedNumber(seed) % 2147483647 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
const fresh = (seed = 'a') => new AirwayFluid(sdf, random(seed));
const on = (id, t) => { const b = airway.byId[id]; return b.start.map((x, i) => x + (b.end[i] - x) * t); };
const sum = (f) => { const t = f.total(); return t.airways + t.distal + t.gone; };
/** Add ml at a place at 5 mL/s, then wait. */
function pour(f, id, t, ml, s, kind = 0) {
  const i = f.at(on(id, t));
  for (let k = 0; k * DT < Math.max(s, ml / 5); k++) { if (k * DT < ml / 5 - 1e-9) f.add(i, 5 * DT, kind); f.step(DT); }
  return f;
}
/** mL in each branch, those past a segment counted with it. */
function where(f) {
  const out = {};
  f.v.forEach((v, i) => {
    let b = airway.branches[grid.cells[i].branch];
    while (b.parent && !b.slot) b = airway.byId[b.parent];
    const id = b.slot || airway.branches[grid.cells[i].branch].id;
    out[id] = (out[id] || 0) + v / 1000;
  });
  return out;
}
/** The lens in a branch, off: mm toward the back of the patient. */
function lensIn(id, t, off = 0) {
  const f = airway.byId[id].dir, d = -f[1];
  let u = [0, -1, 0].map((x, i) => x - d * f[i]);
  const l = Math.hypot(...u); u = u.map((x) => x / l);
  return { pos: on(id, t).map((x, i) => x - u[i] * off), fwd: f, up: u };
}
const care = (o = {}) => new LensCare({ sdf, presetId: 'standard', tipR: 2.45, nearMm: 3, gap: 20, seed: 'test', ...o });
function run(c, lens, s, o = {}) { for (let k = 0; k < Math.round(s / DT); k++) c.update(DT, { lens, gap: 20, ...o }); return c; }

test('the numbers say where they come from, and the slices cover the tree', () => {
  for (const [k, o] of Object.entries(FLUID)) { assert.ok(['derived', 'estimate'].includes(o.basis), k); assert.ok(o.note.length > 10, k); }
  assert.ok(FLUID.returnShare.note.includes('10.1111/crj.13462') && FLUID.returnShare.note.includes('10.1371/journal.pone.0275377'));
  assert.ok(grid.cells.length > 500 && grid.cells.length < 1000, `${grid.cells.length} slices`);
  assert.equal(grid.links.length, grid.cells.length - 1, 'one tree');
  const ml = grid.cells.reduce((a, c) => a + c.full, 0) / 1000;
  assert.ok(ml > 45 && ml < 70, `${ml} mL in all`);
  for (const c of grid.cells) for (let s = 1; s < c.level.length; s++) assert.ok(c.level[s] > c.level[s - 1]);
});

test('fluid is neither lost nor made, and levels stay sane, from a drop to a flood', () => {
  for (const [id, ml] of [['TR', 1], ['TR', 40], ['RB4', 5], ['LB6', 10]]) {
    const f = fresh(); pour(f, id, 0.4, ml, 15);
    near(sum(f), ml, 1e-6 + DT * 5, `${ml} mL in ${id}`);
    assert.ok(f.v.every((v) => v >= 0 && Number.isFinite(v)));
  }
});

test('from the trachea it runs down and ends in the segments that point backward', () => {
  const f = pour(fresh(), 'TR', 0.4, 20, 10), w = where(f);
  const back = ['RB2', 'RB6', 'RB10', 'LB6', 'LB10', 'LB9', 'RB9'].reduce((a, k) => a + (w[k] || 0), 0);
  const front = ['RB3', 'RB4', 'RB5', 'LB3', 'LB4', 'LB5', 'RB8'].reduce((a, k) => a + (w[k] || 0), 0);
  assert.ok(back > 2.5, `behind ${back}: ${JSON.stringify(w)}`);
  assert.ok(front < 0.1 * back, `in front ${front} against ${back}`);
  assert.ok(w.LB6 > 0.5 && w.RB6 > 0.5);
  // both lungs take some, and it takes seconds, not an instant
  const early = where(pour(fresh(), 'TR', 0.4, 5, 1));
  assert.ok(early.TR > 3.5, `still in the trachea after a second: ${early.TR}`);
});

test('the middle lobe empties itself; a wedged tip keeps the fluid in', () => {
  const left = (wedged) => {
    const f = fresh(), i = f.at(on('RB4', 0.3));
    if (wedged) f.scope(i, 2.45);
    for (let k = 0; k < 4 / DT; k++) { if (k < 0.4 / DT) f.add(i, 5 * DT); f.step(DT); }
    const t = f.total();
    return { up: (where(f).RB6 || 0) + (where(f).BI || 0), low: (where(f).RB4 || 0) + t.distal + t.gone };
  };
  const open = left(false), shut = left(true);
  assert.ok(open.up > 0.6, `ran back out ${open.up}`);
  assert.ok(shut.up < 0.3 * open.up, `wedged ${shut.up} against ${open.up}`);
});

test('a flush floods a segment and puts the lens under; in the trachea the lens stays above it', () => {
  const seg = lensIn('RB6', 0.3), c = run(care(), seg, 1, { flush: true });
  run(c, seg, 1);
  assert.ok(c.over > 0.5 && c.under > 0.9, `${c.over} mm, ${c.under}`);
  const mid = lensIn('TR', 0.6), t = run(care(), mid, 1, { flush: true });
  run(t, mid, 1.5);
  assert.ok(t.over < -3 && t.under < 0.05, `${t.over} mm, ${t.under}`);
});

test('suction draws only with the channel in the fluid; touching the surface wets the lens', () => {
  const high = run(care(), lensIn('TR', 0.6), 1, { flush: true }), low = run(care(), lensIn('TR', 0.6, 5.5), 1, { flush: true });
  run(high, lensIn('TR', 0.6), 2, { suction: 1 }); run(low, lensIn('TR', 0.6, 5.5), 2, { suction: 1 });
  assert.ok(high.count.suckedMl < 0.05, `in the middle of the lumen ${high.count.suckedMl}`);
  assert.ok(low.count.suckedMl > 0.6, `with the tip down in it ${low.count.suckedMl}`);
  // a clean lens lowered to a surface it only just touches
  const c = care(), i = c.fluid.at(on('TR', 0.6));
  c.fluid.add(i, 1);
  const L = lensIn('TR', 0.6), pos = L.pos.slice();
  for (let k = 0; k < 40; k++) { pos[1] = -c.fluid.lv[i] - 0.3; c.update(DT, { lens: { ...L, pos }, gap: 20 }); }
  assert.ok(c.fx.drops.length > 0);
});

/** Wedged lavage: 10 pushes of 5 mL, then sucked back in bursts until it stops. Share that came back. */
function lavage(id, seed) {
  const c = care({ seed }), lens = lensIn(id, 0.4);
  for (let n = 0; n < 10; n++) { run(c, lens, 1.05, { flush: true }); run(c, lens, 0.5); }
  for (let b = 0; b < 25; b++) { run(c, lens, 1, { suction: 1 }); run(c, lens, 0.4); }
  return c.count.suckedMl / c.count.salineMl;
}
test('wedged lavage returns about half, within the published range, and not the same each run', () => {
  const all = ['a', 'b', 'c', 'd', 'e', 'f'].map((s) => lavage('RB5', s)), mean = all.reduce((a, x) => a + x, 0) / all.length;
  assert.ok(mean > 0.4 && mean < 0.68, `mean ${mean}`);
  for (const x of all) assert.ok(x > 0.09 && x < 0.9, `${x}`);
  assert.ok(Math.max(...all) - Math.min(...all) > 0.08, JSON.stringify(all));
  assert.equal(lavage('RB5', 'a'), all[0], 'and the same again for the same run');
});

test('the more goes in, the more there is to suck out', () => {
  const left = (n) => { const c = care(), L = lensIn('LMB', 0.5); for (let k = 0; k < n; k++) { run(c, L, 1.05, { flush: true }); run(c, L, 0.2); } run(c, L, 5); return c.fluid.total().airways; };
  const one = left(1), four = left(4);
  assert.ok(four > 2 * one, `${four} against ${one}`);
});

test('a mix of saline, mucus and blood keeps its shares as it runs and as it is sucked out', () => {
  assert.deepEqual(KINDS, ['saline', 'mucus', 'blood']);
  const f = fresh(), i = f.at(on('LMB', 0.4));
  f.add(i, 2, 0); f.add(i, 1, 2);
  for (let k = 0; k < 3 / DT; k++) f.step(DT);
  f.v.forEach((v, c) => { if (v > 1) near(f.mix[c * 3 + 2] / v, 1 / 3, 1e-6, 'blood'); });
  const c = f.v.indexOf(Math.max(...f.v)), port = grid.cells[c].c.slice(); port[1] = -f.lv[c] + 0.5;
  assert.ok(f.suck(c, port, 0.05, 0, DT) > 0.01);
  near(f.taken[2] / (f.taken[0] + f.taken[1] + f.taken[2]), 1 / 3, 1e-6, 'and up the channel');
});
