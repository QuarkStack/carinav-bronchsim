// Mucus in the airways (23/12/2026): mixed into the fluid it slows it, thick it sticks and plugs, saline takes it up bit
// by bit, suction draws it slowly and it can block the channel. Without any, everything is as it was.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anatomy, scopes, scoring } from './helpers.mjs';
import { ReachDrill, rerunReplay } from '../src/drills/drill-reach.js';
import { AirwayFluid, slicesOf, FLUID, NONE } from '../src/scope/fluid.js';
import { placeSecretions, clearedOf } from '../src/scope/secretions.js';
import { CARE, LensCare, seedNumber } from '../src/scope/lens-care.js';
import { WaterSurface } from '../src/render/water-surface.js';
import { makeAirwayMaterial } from '../src/render/airway-material.js';

const DT = 1 / 120;
const { airway, sdf } = anatomy();
const grid = slicesOf(sdf);
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`);
const random = (seed) => { let s = seedNumber(seed) % 2147483647 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
const fresh = (seed = 'a', tuning = {}) => new AirwayFluid(sdf, random(seed), tuning);
const first = (id) => grid.first[airway.branches.findIndex((b) => b.id === id)];
const on = (id, t) => { const b = airway.byId[id]; return b.start.map((x, i) => x + (b.end[i] - x) * t); };
const sum = (f) => { const t = f.total(); return t.airways + t.distal + t.gone + t.thick; };
const fill = (f, i, share) => f.stick(i, (share * grid.cells[i].full) / 1000);
const wait = (f, s) => { for (let k = 0; k < s / DT; k++) f.step(DT); return f; };
function lensIn(id, t, off = 0) {
  const f = airway.byId[id].dir, d = -f[1];
  let u = [0, -1, 0].map((x, i) => x - d * f[i]);
  const l = Math.hypot(...u); u = u.map((x) => x / l);
  return { pos: on(id, t).map((x, i) => x - u[i] * off), fwd: f, up: u };
}
const care = (o = {}) => new LensCare({ sdf, presetId: 'standard', tipR: 2.45, nearMm: 3, gap: 20, seed: 'test', ...o });
const run = (c, lens, s, o = {}) => { for (let k = 0; k < Math.round(s / DT); k++) c.update(DT, { lens, gap: 20, ...o }); return c; };
const RB6 = first('RB6');

test('thick mucus stays where it sticks, unless there is enough of it on a slope for how thick it is', () => {
  const f = fresh(); fill(f, RB6, 0.5); fill(f, RB6 + 1, 1);
  const was = [...f.gel]; wait(f, 30);
  assert.deepEqual([...f.gel], was, 'a plug of the usual thickness holds');
  const thin = fresh('a', { yieldPa: 3 }); fill(thin, RB6, 0.5); fill(thin, RB6 + 1, 1);
  wait(thin, 30);
  assert.ok(thin.gel[RB6] < 0.7 * was[RB6], 'a thin one creeps on down');
  near(thin.total().thick, f.total().thick, 1e-9, 'and none of it is lost');
});

test('a plug holds up the fluid that runs down to it, and none is lost or made', () => {
  const pour = (f) => { const i = f.at(on('BI', 0.8)); for (let k = 0; k < 3 / DT; k++) { if (k < 48) f.add(i, 5 * DT); f.step(DT); } return f; };
  const open = pour(fresh()), shut = fresh(); fill(shut, RB6, 0.6); fill(shut, RB6 + 1, 1.05);
  const thick = shut.total().thick; pour(shut);
  const beyond = (f) => f._beyond(RB6 + 1).reduce((a, j) => a + f.v[j], 0);
  assert.ok(beyond(open) > 100 && beyond(shut) < 0.1 * beyond(open), `past the plug: ${beyond(shut).toFixed(1)} against ${beyond(open).toFixed(1)} mm3`);
  near(sum(shut), 2 + thick, 1e-9, 'saline and mucus together');
  assert.ok(shut.lv[RB6 + 1] >= shut.floor[RB6 + 1] && shut.floor[RB6 + 1] > grid.cells[RB6 + 1].level[0] + 2, 'the mucus raises the floor');
});

test('the more mucus in the fluid, the slower it runs', () => {
  const far = (share) => { const f = fresh(), i = f.at(on('TR', 0.3)); f.add(i, 2 * (1 - share), 0); f.add(i, 2 * share, 1); wait(f, 2); return f.v.slice(0, grid.count[0]).reduce((a, x) => a + x, 0); };
  const [a, b, c] = [0, 0.12, 0.5].map(far);
  assert.ok(a < b && b < c, `left in the trachea after 2 s: ${[a, b, c].map((x) => x.toFixed(0))} mm3`);
  assert.equal(fresh()._ease(5), 1, 'and saline exactly as before');
});

test('a flush with suction takes about half of a small plug', () => {
  const c = care(), L = lensIn('RB6', 0.02, 0.5);
  fill(c.fluid, RB6, 0.3); fill(c.fluid, RB6 + 1, 0.8);
  const had = c.fluid.total().thick;
  run(c, L, 1, { flush: true });
  const flushed = c.fluid.total().thick;
  run(c, L, 1.5, { suction: 1 });
  const left = c.fluid.total().thick;
  assert.ok(flushed < 0.95 * had && flushed > 0.4 * had, `the flush alone: ${(flushed / had).toFixed(2)} left`);
  assert.ok(left < 0.7 * had, `with suction: ${(left / had).toFixed(2)} left`);
  // lying still, saline does next to nothing
  const f = fresh(); fill(f, RB6 + 1, 0.8); const b4 = f.total().thick; f.add(RB6, 0.05); f.stir.fill(0); wait(f, 5);
  assert.ok(f.total().thick > 0.85 * b4, 'without a flush it hardly dissolves');
});

test('suction draws thick mucus only where it touches it, slowly', () => {
  const at = (off, t = 0.5) => { const c = care(), L = lensIn('TR', t, off), i = c.fluid.at(L.pos); for (const j of [i - 1, i, i + 1]) c.fluid.stick(j, 0.12); run(c, L, 2, { suction: 1 }); return c; };
  const clear = at(-3), touching = at(6);
  assert.equal(clear.count.mucusMl, 0, 'nothing from the middle of the trachea');
  assert.ok(touching.count.mucusMl > 0.05 && touching.count.mucusMl < 0.5, `${touching.count.mucusMl.toFixed(2)} mL in 2 s, where saline would be 12`);
  assert.ok(touching.fx.smear > 0.2, 'and it smears the lens');
  near(touching.count.suckedMl, touching.count.mucusMl, 1e-9, 'all of what came up was mucus');
  // wedged, from a few mm on
  const c = care(), L = lensIn('RB6', 0.05); fill(c.fluid, RB6 + 1, 0.9);
  run(c, L, 2, { suction: 1 });
  assert.ok(c.count.mucusMl > 0.02, `wedged: ${c.count.mucusMl.toFixed(3)} mL`);
});

test('thick mucus without saline blocks the channel, and a flush clears it', () => {
  const c = care({ presetId: 'ultrathin', tipR: 1.9 }), L = lensIn('TR', 0.5, 6), i = c.fluid.at(L.pos);
  for (let j = i - 2; j <= i + 2; j++) c.fluid.stick(j, 0.4);
  run(c, L, 12, { suction: 1 });
  assert.ok(c.blocked && c.take().includes('blocked'), `blocked: clog ${c.clog.toFixed(2)}`);
  const up = c.count.suckedMl; run(c, L, 2, { suction: 1 });
  assert.equal(c.count.suckedMl, up, 'then nothing comes up');
  run(c, L, 1, { flush: true });
  assert.ok(!c.blocked && c.take().includes('unblocked'), 'until it is flushed');
  run(c, L, 1, { suction: 1 });
  assert.ok(c.count.suckedMl > up, 'and it draws again');
  for (const k of ['standard', 'therapeutic', 'ultrathin']) assert.ok(CARE.blockMl.value[k] > 0);
});

test('secretions: the same for the same seed, another place for another, none by default', () => {
  const lay = (kind, seed) => { const f = fresh(seed), { places } = placeSecretions(f, kind, random(seed + 'x')); return { f, places, ml: f.total() }; };
  const a = lay('thick', 'one'), b = lay('thick', 'one'), c = lay('thick', 'two'), t = lay('thin', 'one');
  assert.deepEqual([...a.f.gel], [...b.f.gel]); assert.notDeepEqual([...a.f.gel], [...c.f.gel]);
  let least = 9;
  for (let k = 0; k < 12; k++) { const x = lay('thick', `s${k}`); least = Math.min(least, x.places.length); assert.ok(x.ml.thick > 0.4 && x.ml.thick < 4, `${x.ml.thick} mL`); assert.equal(x.f.resets, 0); }
  assert.ok(least >= 2, `at least two segments to clear (${least})`);
  assert.equal(t.ml.thick, 0, 'thin secretions do not stick'); assert.ok(t.ml.airways > 0.5, `${t.ml.airways} mL of them`);
  assert.deepEqual(clearedOf(a.f, a.places), { of: a.places.length, cleared: 0 });
  a.f.gel.fill(0); a.f.mix.fill(0);
  assert.equal(clearedOf(a.f, a.places).cleared, a.places.length);
  // mixed: a heap and plugs on both sides, and dilute fluid as well
  for (let k = 0; k < 6; k++) {
    const { f, places, ml } = lay('mixed', `m${k}`), of = (side) => places.filter((p) => p.slot[0] === side && p.cells.some((j) => f.gel[j] > 20)).length;
    assert.ok(of('R') >= 1 && of('L') >= 1, 'plugs in segments of both lungs');
    for (const id of ['BI', 'LMB']) { const i = airway.branches.findIndex((b) => b.id === id); let x = 0; for (let j = grid.first[i]; j < grid.first[i] + grid.count[i]; j++) x += f.gel[j]; assert.ok(x > 250 && x < 1500, `${id}: ${x} mm3`); }
    assert.ok(ml.airways > 3 && ml.thick < 4, `${ml.airways} mL of fluid, ${ml.thick} mL thick`);
  }
  assert.deepEqual([...lay('mixed', 'one').f.gel], [...lay('mixed', 'one').f.gel]);
  const none = lay('none', 'one'); assert.equal(none.places.length, 0); assert.ok(!none.f.wet && !none.f.gelled);
});

test('a run with secretions repeats from its replay, and one without has nothing of them in it', () => {
  const make = (o = {}) => new ReachDrill({ airway, sdf, scopes, scoring, presetId: 'standard', seed: 'mucus', autoFinish: false, ...o });
  const drive = (d) => {
    for (let k = 0; k < 720; k++) {
      if (k === 300) d.tuneFluid({ put: 'thick' });
      d.tick({ advance: k < 420 ? 1 : 0, roll: 0, lever: 0, suction: k > 500 ? 1 : 0, buttons: k > 430 && k < 480 ? 2048 : 0 });
    }
    d.finish(); return d;
  };
  const a = drive(make({ secretions: 'thick' })), again = rerunReplay(a.replay, { buildAirway: () => ({ airway, sdf }), scopes, scoring });
  assert.equal(again.header.secretions, 'thick');
  assert.deepEqual([...again.drill.care.fluid.gel], [...a.care.fluid.gel]);
  assert.deepEqual([...again.drill.care.fluid.v], [...a.care.fluid.v]);
  assert.deepEqual(again.drill.summary.lensCare, a.summary.lensCare);
  assert.ok(a.summary.lensCare.secretions.of >= 1 && a.care.count.salineMl > 1 && a.care.count.suctionS > 1);
  assert.deepEqual(again.header.fluidChanges, [[300, { put: 'thick' }]]);
  const plain = make(); for (let k = 0; k < 60; k++) plain.tick({ advance: 1, roll: 0, lever: 0, buttons: 0 }); plain.finish();
  assert.ok(!('secretions' in plain.header) && !plain.summary.lensCare.secretions);
});

test('it is drawn as high as it stands, inside the airway', () => {
  const c = care({ secretions: 'thick' }), w = new WaterSurface(makeAirwayMaterial()), F = c.fluid;
  w.update(F, 1, null, null, c); w.update(F, 0, null, null, c);
  const m = w.mucus, P = m.geometry.attributes.position.array, N = m.geometry.attributes.normal.array;
  assert.ok(m.mesh.visible && m.nv > 500 && m.ni > 1500);
  for (let k = 0; k < m.nv * 3; k++) assert.ok(Number.isFinite(P[k]) && Number.isFinite(N[k]));
  for (let k = 0; k < m.ni; k++) assert.ok(m.geometry.index.array[k] < m.nv);
  let out = 0;
  for (let k = 0; k < m.nv; k++) if (sdf.phi([P[3 * k], P[3 * k + 1], P[3 * k + 2]]) > 3) out++;
  assert.ok(out < 0.02 * m.nv, `${out} of ${m.nv} points more than 3 mm into the wall`);
  assert.equal(F.gelRise(0, 0), NONE); near(F.gelRise(RB6, grid.cells[RB6].full), 2 * grid.cells[RB6].r, 1e-6, 'a plug reaches the roof');
  w.update(fresh(), 1); assert.ok(!m.mesh.visible, 'and nothing of it in clear airways');
  assert.ok(['derived', 'estimate'].includes(FLUID.yieldPa.basis) && FLUID.yieldPa.note.includes('10.3390/ijms25031933'));
});
