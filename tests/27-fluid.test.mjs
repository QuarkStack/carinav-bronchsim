// Fluid in the airways (22/12/2026): it runs and pools by gravity with the patient supine, nothing is lost or made on
// the way, suction needs the channel in it, and part of it does not come back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anatomy, scopes, scoring } from './helpers.mjs';
import { ReachDrill, rerunReplay } from '../src/drills/drill-reach.js';
import { AirwayFluid, slicesOf, FLUID, FLUID_TUNING, KINDS } from '../src/scope/fluid.js';
import { CARE, LensCare, seedNumber } from '../src/scope/lens-care.js';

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
  // a stream down the back wall of the trachea at about half a metre a second (FLUID.runMmS), not a column that stands in it
  const early = where(pour(fresh(), 'TR', 0.4, 5, 1)), late = where(pour(fresh(), 'TR', 0.4, 20, 5));
  assert.ok(early.TR > 0.4 && early.TR < 2, `in the trachea as 5 mL go in: ${early.TR}`);
  assert.ok(late.TR < 0.5, `in the trachea a second after 20 mL: ${late.TR}`);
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
  assert.ok(open.up > 0.5, `ran back out ${open.up}`);
  assert.ok(shut.up < 0.3 * open.up, `wedged ${shut.up} against ${open.up}`);
});

test('a flush floods a segment and puts the lens under; in the trachea the lens stays above it', () => {
  const seg = lensIn('RB6', 0.3), c = run(care(), seg, 1, { flush: true });
  assert.ok(c.over > 0.5 && c.under > 0.9, `${c.over} mm, ${c.under}`);
  run(c, seg, 1.5);
  assert.ok(c.over < -1 && c.under < 0.05, `and clear again as it runs on: ${c.over} mm, ${c.under}`);
  const mid = lensIn('TR', 0.6), t = run(care(), mid, 1, { flush: true });
  run(t, mid, 1.5);
  assert.ok(t.over < -3 && t.under < 0.05, `${t.over} mm, ${t.under}`);
});

test('suction draws only with the channel in the fluid; touching the surface wets the lens', () => {
  // (in the trachea it has run past within a second: suction has to be on while it does)
  const both = { flush: true, suction: 1 }, high = run(care(), lensIn('TR', 0.6), 1, both), low = run(care(), lensIn('TR', 0.6, 7), 1, both);
  assert.ok(high.count.suckedMl < 0.05, `in the middle of the lumen ${high.count.suckedMl}`);
  assert.ok(low.count.suckedMl > 1.5, `with the tip down in it ${low.count.suckedMl}`);
  // a clean lens lowered to a surface it only just touches (slowed down, so that the fluid is still there to touch)
  const c = care(), i = c.fluid.at(on('TR', 0.6));
  c.fluid.tune({ runMmS: 75 });
  c.fluid.add(i, 1);
  const L = lensIn('TR', 0.6), pos = L.pos.slice();
  for (let k = 0; k < 40; k++) { pos[1] = -c.fluid.lv[i] - 0.3; c.update(DT, { lens: { ...L, pos }, gap: 20 }); }
  assert.ok(c.fx.drops.length > 0);
});

/** Wedged lavage: 50 mL in pushes of 5, sucked back in bursts until it stops, `times` over. mL that came back each time. */
function lavage(id, seed, times) {
  const c = care({ seed }), lens = lensIn(id, 0.4), back = [];
  for (let k = 0; k < times; k++) {
    for (let n = 0; n < 10; n++) { run(c, lens, 1.05, { flush: true }); run(c, lens, 0.05); }
    const was = c.count.suckedMl;
    for (let n = 0, had = -1; n < 40 && c.count.suckedMl - had > 0.05; n++) { had = c.count.suckedMl; run(c, lens, 1, { suction: 1 }); run(c, lens, 0.4); }
    back.push(c.count.suckedMl - was);
  }
  return back;
}
test('wedged lavage returns what it does in life: less of the first 50 mL than of the next, about half of 150 mL, and not the same each run', () => {
  const all = ['1', '2', '3', '4', '5', '6'].map((s, k) => lavage(k % 2 ? 'LB4' : 'RB4', s, 3)), mean = (f) => all.reduce((a, x) => a + f(x), 0) / all.length;
  const first = mean((x) => x[0]), second = mean((x) => x[1]), share = mean((x) => (x[0] + x[1] + x[2]) / 150);
  assert.ok(first > 12 && first < 22, `the first 50 mL returned ${first} (published: median 15.5)`);
  assert.ok(second > 20 && second < 32, `the second ${second} (25)`);
  assert.ok(share > 0.42 && share < 0.62, `of all ${share} (0.51 to 0.55)`);
  for (const x of all) { assert.ok(x[1] > x[0] + 3 && x[2] > x[1] + 2, x.join(' ')); assert.ok(x[0] > 2 && x[2] < 46, x.join(' ')); }
  const spread = all.map((x) => x[0]); assert.ok(Math.max(...spread) - Math.min(...spread) > 3, spread.join(' '));
  assert.deepEqual(lavage('RB4', '1', 1), all[0].slice(0, 1), 'and the same again for the same run');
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
  // (a very little more where the small airways have taken up some saline: test 32)
  f.v.forEach((v, c) => { if (v > 1) { const b = f.mix[c * 3 + 2] / v; assert.ok(b > 1 / 3 - 1e-9 && b < 0.38, `blood: ${b}`); } });
  const c = f.v.indexOf(Math.max(...f.v)), port = grid.cells[c].c.slice(); port[1] = -f.lv[c] + 0.5;
  assert.ok(f.suck(c, port, 0.05, 0, DT) > 0.01);
  near(f.taken[2] / (f.taken[0] + f.taken[1] + f.taken[2]), f.mix[c * 3 + 2] / f.v[c], 1e-3, 'and up the channel');
});

test('two slices exactly level with each other pass nothing on, and stay numbers', () => {
  // equal floors and equal surfaces gave 0/0, which spread to the lens and blacked out the view (22/12/2026)
  for (const { a, b } of grid.links.filter((l, i) => i % 7 === 0)) {
    const f = fresh();
    f.floor[a] = f.floor[b] = Math.min(f.floor[a], f.floor[b]);
    f.add(a, 0.02); f.add(b, 0.02);
    f.lv[a] = f.lv[b] = Math.max(f.lv[a], f.lv[b]);
    f.step(DT);
    assert.ok(f.v.every(Number.isFinite) && f.lv.every(Number.isFinite) && Number.isFinite(sum(f)), `slices ${a} and ${b}`);
    assert.equal(f.resets, 0);
  }
  // and if one ever did go wrong, it is emptied there and then
  const f = fresh(); f.add(5, 1); f.add(300, 1);
  f.mix[5 * KINDS.length] = NaN; f.step(DT);
  assert.ok(f.v.every(Number.isFinite) && f.lv.every(Number.isFinite)); assert.ok(f.resets >= 1 && f.resets <= 4, `${f.resets}`);
  assert.ok(f.total().airways > 0.9, 'the rest is untouched');
});

test('the debug panel can change the fluid during a run, and the replay repeats it without moving the scope', () => {
  const still = pour(fresh(), 'RB6', 0.4, 5, 10);
  const slow = fresh(); slow.tune({ distalMlS: 0 }); pour(slow, 'RB6', 0.4, 5, 10);
  assert.ok(still.total().distal > 0.5); assert.equal(slow.total().distal, 0);
  const f = fresh(); f.took.fill(9e4);
  const was = f.stores.map((_, i) => f._keeps(i)); f.tune({ returnMean: FLUID_TUNING.returnMean + 0.1 });
  f.stores.forEach((s, i) => near(f._keeps(i), was[i] + 0.1, 1e-9, 'share'));
  f.tune({ runMmS: NaN, nonsense: 4 }); assert.equal(f.set.runMmS, FLUID_TUNING.runMmS);
  const c = care(); c.tune({ suctionMlS: 3 }); assert.equal(c.drawMlS, 3); assert.equal(care().drawMlS, CARE.suctionMlS.value.standard);

  const drive = (change) => {
    const d = new ReachDrill({ airway, sdf, scopes, scoring, seed: 'tune', autoFinish: false, overrides: { fluid: { wedgedMlS: 4 } } });
    for (let k = 0; k < 600; k++) {
      if (change && k === 300) d.tuneFluid({ runMmS: 60 });
      d.tick({ advance: 0.6, roll: 0, lever: 0.1, buttons: k < 120 ? 2048 : 0 });
    }
    d.finish();
    return d;
  };
  const a = drive(true), b = drive(false), again = rerunReplay(a.replay, { buildAirway: () => ({ airway, sdf }), scopes, scoring });
  assert.ok(a.care.count.salineMl > 2);
  assert.equal(a.care.fluid.set.wedgedMlS, 4);
  assert.deepEqual(again.header.fluidChanges, [[300, { runMmS: 60 }]]);
  assert.deepEqual([...again.drill.care.fluid.v], [...a.care.fluid.v], 'the same fluid');
  assert.notDeepEqual([...b.care.fluid.v], [...a.care.fluid.v], 'and not the same without the change');
  assert.deepEqual(a.rod.tipPos(), b.rod.tipPos(), 'the scope went the same way');
});
