// Cloudy fluid and what floats in it (23/12/2026): how cloudy it is follows the share of mucus in it, and the debris is
// there to be looked at only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anatomy } from './helpers.mjs';
import { AirwayFluid, slicesOf, FLUID } from '../src/scope/fluid.js';
import { LensCare, seedNumber } from '../src/scope/lens-care.js';
import { Debris } from '../src/render/debris.js';
import { cloudy, glow } from '../src/render/cloud.js';

const DT = 1 / 120;
const { airway, sdf } = anatomy();
const grid = slicesOf(sdf);
const random = (seed) => { let s = seedNumber(seed) % 2147483647 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
const fresh = (seed = 'a') => new AirwayFluid(sdf, random(seed), {});
const first = (id) => grid.first[airway.branches.findIndex((b) => b.id === id)];
const sum = (f, k) => { let x = 0; for (let i = 0; i < f.v.length; i++) x += f.mix[3 * i + k]; for (const s of f.stores) x += s.mix[k]; return x; };
/** The lens on the axis of an airway, `back` mm before its end, looking down it. */
function lens(id, back) {
  const b = airway.byId[id], f = b.dir, d = -f[1];
  let u = [0, -1, 0].map((x, i) => x - d * f[i]);
  const l = Math.hypot(...u); u = u.map((x) => x / l);
  return { pos: b.end.map((x, i) => x - f[i] * back), fwd: f, up: u, right: [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]] };
}
const care = (secretions, seed = 'a') => new LensCare({ sdf, presetId: 'standard', tipR: 2.45, nearMm: 3, gap: 20, seed, secretions });
/** The light that comes back through s mm of fluid that is this much mucus. */
const through = (share, s) => cloudy([FLUID.clouds.value * share, 99], s, 0, 70, 2)[1];

test('fluid is cloudier the more mucus it holds: saline clears it, mucus clouds it, without steps', () => {
  const f = fresh(), i = first('BI') + 2, seen = [];
  f.add(i, 0.5, 1);
  for (let k = 0; k < 40; k++) { seen.push(f.cloud(i)); f.add(i, 0.05 + 0.02 * k, 0); }
  for (let k = 1; k < seen.length; k++) { assert.ok(seen[k] < seen[k - 1], 'saline clears it'); assert.ok(seen[k] > 0.8 * seen[k - 1], 'bit by bit'); }
  const was = f.cloud(i); f.add(i, 0.5, 1); assert.ok(f.cloud(i) > was, 'mucus clouds it');
  assert.ok(Math.abs(f.cloud(i) - FLUID.clouds.value * f.mucus(i)) < 1e-12);
  assert.equal(fresh().cloud(i), 0);
});

test('the lens sees 2 to 3 cm through mucoid fluid and far through dilute fluid', () => {
  assert.ok(through(0.32, 10) > 0.2 && through(0.32, 20) > 0.05 && through(0.32, 30) < 0.05, `${through(0.32, 20)} at 2 cm`);
  assert.ok(through(0.035, 30) > 0.6, `${through(0.035, 30)} at 3 cm`);
  assert.deepEqual(cloudy([0, 99], 30, 0, 70, 2), [0, 1]); assert.equal(glow(0), 0);
  // above the surface the air is clear: looking up out of it, only the part under the surface counts
  assert.ok(cloudy([0.06, 1], 30, 25, 70, 2)[1] > 0.8 && cloudy([0.06, -1], 30, 25, 70, 2)[1] === 1);
  for (const s of [0, 1e-9, 1, 400]) for (const over of [-99, 0, 0.5, 99]) for (const x of cloudy([0.2, over], s, s, 70, 2)) assert.ok(Number.isFinite(x) && x >= 0);
});

test('stirred fluid mixes with its neighbours, and nothing is lost by it', () => {
  const lay = (stirs) => { const f = fresh(), i = first('RB9') + 1; f.add(i, 0.15, 1); f.add(i + 1, 0.15, 0); const was = [0, 1, 2].map((k) => sum(f, k)); f.speed.fill(0); for (let k = 0; k < 60; k++) { f.stir.fill(stirs); f._blend(DT); } return { f, i, was }; };
  const a = lay(1), b = lay(0);
  assert.ok(Math.abs(a.f.mucus(a.i) - a.f.mucus(a.i + 1)) < 0.5 * Math.abs(b.f.mucus(b.i) - b.f.mucus(b.i + 1)));
  for (const k of [0, 1, 2]) assert.ok(Math.abs(sum(a.f, k) - a.was[k]) < 1e-6);
});

test('dilute and mucoid secretions fill segments deep enough to cover the lens, and stay there', () => {
  for (const [kind, least, most] of [['dilute', 0.02, 0.05], ['thin', 0.25, 0.4]]) for (const seed of ['a', 'b', 'c', 'd']) {
    const c = care(kind, seed), F = c.fluid, full = c.places.map((p) => p.cells.reduce((a, j) => (F.fill(j) > F.fill(a) ? j : a))).filter((j) => F.fill(j) > 0.7);
    const ml = F.total().airways;
    assert.ok(full.length >= 2, `${kind} ${seed}: ${full.length} full segments`); assert.ok(ml > 5 && ml < 18, `${ml} mL`);
    for (const j of full) { const m = F.mucus(j); assert.ok(m > least && m < most, `${m} mucus`); }
    for (let k = 0; k < 20 / DT; k++) F.step(DT);
    assert.ok(F.total().airways > 0.75 * ml, `${kind} ${seed}: ${F.total().airways} of ${ml} mL left`); assert.equal(F.resets, 0);
  }
});

/** The debris round a lens under the surface: a run of it, with what the controls do at t. Gives the mean speed of those near the lens at each time asked for. */
function watch(kind, act, times) {
  const c = care(kind), D = new Debris(), p = lens('LB9+10', 2), out = [];
  let k = 0;
  for (const T of times) {
    for (; k < T / DT; k++) { c.update(DT, { lens: p, gap: 20, ...act(k * DT) }); if (k % 2) D.step(c, 2 * DT, p); }
    const near = D.list.filter((q) => Math.hypot(...q.p.map((x, e) => x - p.pos[e])) < 15);
    out.push({ n: near.length, speed: near.reduce((a, q) => a + Math.hypot(...q.v), 0) / Math.max(1, near.length) });
  }
  return { c, D, p, out };
}

test('debris floats in fluid with mucus in it, whirls when it is flushed or suctioned, and calms down', () => {
  const { c, D, p, out: [still, flushed, later] } = watch('dilute', (t) => ({ flush: t > 3 && t < 3.1 }), [3, 3.4, 12]);
  assert.ok(still.n > 30 && still.speed < 3, `${still.n} at ${still.speed} mm/s`);
  assert.ok(flushed.n > 25 && flushed.speed > 6 * still.speed && flushed.speed > 12, `${flushed.speed} mm/s after a flush`);
  assert.ok(later.n > 15 && later.speed < 0.3 * flushed.speed, `${later.speed} mm/s in the end`);
  const s = watch('dilute', (t) => ({ suction: t > 3 ? 1 : 0 }), [3, 3.15]).out;
  assert.ok(s[1].speed > 12, `${s[1].speed} mm/s under suction`);
  // inside the airways, under the surface, finite
  for (const q of D.list) {
    assert.ok(q.p.every(Number.isFinite) && q.a >= 0 && q.a <= 1 && q.r > 0);
    assert.ok(sdf.phi(q.p) < 0.8, `${sdf.phi(q.p)} mm into the wall`);
  }
  const at = D.list.map((q) => [...q.p]); D.step(c, 0, p);
  D.list.slice(0, 20).forEach((q, k) => assert.deepEqual(q.p, at[k], 'they stand still in a pause'));
});

test('clean saline has none, and it changes nothing in the run', () => {
  const act = (t) => ({ flush: t > 0.2 && t < 1.2, suction: t > 2 ? 1 : 0 });
  assert.equal(watch('none', act, [3]).D.list.length, 0);
  const a = watch('dilute', act, [3]).c, b = care('dilute'), p = lens('LB9+10', 2);
  for (let k = 0; k < 3 / DT; k++) b.update(DT, { lens: p, gap: 20, ...act(k * DT) });
  assert.deepEqual([...a.fluid.v], [...b.fluid.v]); assert.deepEqual(a.summary(), b.summary());
});
