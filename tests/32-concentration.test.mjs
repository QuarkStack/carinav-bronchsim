// How cloudy the fluid is, worked out as the run goes (23/12/2026): the mucus in it over the volume it has at that moment.
// The lung takes up saline and leaves the mucus, so fluid that waits gets cloudier; suction takes both and leaves it as it is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anatomy } from './helpers.mjs';
import { AirwayFluid, slicesOf, FLUID } from '../src/scope/fluid.js';
import { LensCare, seedNumber } from '../src/scope/lens-care.js';

const DT = 1 / 120, S = FLUID.swells.value;
const { airway, sdf } = anatomy();
const grid = slicesOf(sdf);
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`);
const random = (seed) => { let s = seedNumber(seed) % 2147483647 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
const fresh = (seed = 'a') => new AirwayFluid(sdf, random(seed), {});
const first = (id) => grid.first[airway.branches.findIndex((b) => b.id === id)];
const wait = (f, s, each) => { for (let k = 0; k < Math.round(s / DT); k++) { each?.(k); f.step(DT); } return f; };
const all = (f) => { const m = f.mucusMl(); return m.stuck + m.airways + m.distal; };
/** mL of thick mucus in each litre of all the fluid still in the airways. */
const strength = (f) => { const m = f.mucusMl(), t = f.total(); return (1000 * (m.airways + m.distal)) / (t.airways + t.distal); };

test('the lung takes up saline and no mucus: the less is left, the cloudier it is', () => {
  const f = fresh(), i = first('RB9');
  wait(f, 4, () => { f.add(i, 0.975 * 20 * (DT / 4), 0); f.add(i, 0.025 * 20 * (DT / 4), 1); });
  const was = strength(f), had = all(f);
  near(had, 0.5 / S, 1e-9, 'all of the mucus is there');
  let last = was;
  for (let k = 0; k < 6; k++) { wait(f, 5); const now = strength(f); assert.ok(now >= last - 1e-9, `${now} after ${last}`); last = now; }
  near(all(f), had, 1e-9, 'and stays'); assert.ok(f.gone > 4000, 'while saline goes');
  const t = f.total(); near(strength(f), (1000 * had) / (t.airways + t.distal), 1e-9, 'mucus over the volume left');
  assert.ok(last > 1.25 * was, `${last} from ${was}`);
  // and what stands in sight in the segment is cloudier for it as well
  const seen = f._beyond(i).filter((j) => f.v[j] > 1).map((j) => f.perLitre(j));
  assert.ok(Math.max(...seen) > was, `${Math.max(...seen)} from ${was}`);
});

test('mucus is never made or lost as saline takes it up, runs, waits and is sucked out', () => {
  const f = fresh(), i = first('BI') + 2;
  for (const d of [-1, 0, 1]) f.stick(i + d, 0.3);
  let out = 0;
  wait(f, 5, () => f.add(i - 2, 6 * DT, 0));
  const m = f.mucusMl();
  assert.ok(m.stuck < 0.75 && m.airways > 0.1, `stuck ${m.stuck}, in the fluid ${m.airways}`);
  const port = grid.cells[i].c.slice(); port[1] = -f.floor[i] - 0.5;
  wait(f, 5, () => { f.suck(i, port, 6 * DT, 0.5, DT); out += f.thick + (f.taken[1] - f.thick) / S; });
  assert.ok(out > 20, `${out} mm3 out`);
  near(all(f) + out / 1000, 0.9, 1e-6, 'mL of it in all');
  assert.equal(f.resets, 0);
});

test('suction by itself changes how much there is, not how cloudy it is; saline clears it', () => {
  const f = fresh(), i = first('LMB') + 5, port = grid.cells[i].c.slice();
  f.add(i, 0.9, 0); f.add(i, 0.3, 1);
  const was = f.perLitre(i), v = f.v[i]; port[1] = -f.floor[i] - 0.5;
  f.suck(i, port, 0.3, 0, DT);
  assert.ok(f.v[i] < 0.9 * v); near(f.perLitre(i), was, 1e-9, 'after suction');
  f.add(i, 1, 0); assert.ok(f.perLitre(i) < 0.6 * was, 'after saline');
});

test('what suction brings up from beyond the tip clouds the fluid in front of the lens', () => {
  const f = fresh(), i = first('RB9') + 1, port = [...f.grid.cells[i].c], ahead = f._beyond(i);
  // cloudy fluid in the small airways of the segment, and none in the airways drawn
  let held = 0;
  for (const j of ahead) { const s = f.grid.cells[j].store; if (s >= 0) { Object.assign(f.stores[s], { v: 500 }); f.stores[s].mix.set([400, 100, 0]); held += 500; } }
  f.wet = true;
  assert.equal(f.mucus(ahead[0]), 0);
  let out = 0, most = 0, last = 0;
  for (let k = 0; k < 6 / DT; k++) { f.step(DT); out += f.suck(i, port, 6 * DT, 1, DT); most = Math.max(most, ...ahead.slice(0, 5).map((j) => (f.v[j] > 5 ? f.mucus(j) : 0))); if (k === Math.round(1 / DT)) last = out; }
  near(most, 0.2, 0.02, 'as cloudy as what lies further down');
  assert.ok(last > 0.4 && last < 2.2, `${last} mL in the first second`);
  const free = held / 1000 - FLUID.clings.value; // the rest stays on the wall as a film
  assert.ok(out > 0.93 * free && out < 1.01 * free, `${out} of ${free} mL came up`);
});

test('a flush on a heap of thick mucus clouds the view to a few cm, and more saline clears it again', () => {
  const b = airway.byId.BI, f = b.dir; let u = [0, -1, 0].map((x, k) => x + f[1] * f[k]); const l = Math.hypot(...u); u = u.map((x) => x / l);
  const L = { pos: b.start.map((x, k) => x + (b.end[k] - x) * 0.2 - u[k] * 3), fwd: f, up: u, right: [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]] };
  const c = new LensCare({ sdf, presetId: 'standard', tipR: 2.45, nearMm: 3, gap: 20, seed: 'a', secretions: 'mixed' });
  const run = (s, o = {}) => { for (let k = 0; k < Math.round(s / DT); k++) c.update(DT, { lens: L, gap: 20, ...o }); };
  const seen = [];
  for (let k = 0; k < 10; k++) { run(1.05, { flush: true }); run(0.5); if (c.under > 0.8) seen.push(1.5 / c.cloud); }
  const least = Math.min(...seen);
  assert.ok(least < 40, `${least.toFixed(0)} mm at the least`);
  assert.ok(seen.at(-1) > 1.5 * least, `then ${seen.at(-1).toFixed(0)} mm`);
});
