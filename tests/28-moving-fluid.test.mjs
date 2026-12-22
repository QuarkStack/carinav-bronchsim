// How the fluid moves and is drawn (23/12/2026): surfaces that do not rock, films that stay on the wall, an airway that
// drains, bubbles that change nothing else, and a picture made of whole numbers with no break where airways meet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anatomy } from './helpers.mjs';
import { AirwaySDF } from '../src/anatomy/sdf.js';
import { buildAirwayMesh } from '../src/anatomy/mesh.js';
import { slicesAlong } from '../src/anatomy/slices.js';
import { AirwayFluid, slicesOf } from '../src/scope/fluid.js';
import { LensCare, seedNumber } from '../src/scope/lens-care.js';
import { MOST } from '../src/scope/bubbles.js';
import { WaterSurface } from '../src/render/water-surface.js';

const DT = 1 / 120;
const { airway, sdf } = anatomy();
const grid = slicesOf(sdf);
const random = (seed) => { let s = seedNumber(seed) % 2147483647 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
const fresh = () => new AirwayFluid(sdf, random('a'));
const on = (id, t) => { const b = airway.byId[id]; return b.start.map((x, i) => x + (b.end[i] - x) * t); };
/** Add ml at a place at 5 mL/s, for s seconds in all; each: called after every step. */
function pour(f, id, t, ml, s, each) {
  const i = f.at(on(id, t));
  for (let k = 0; k * DT < s; k++) { if (k * DT < ml / 5 - 1e-9) f.add(i, 5 * DT); f.step(DT); if (each) each(k); }
  return f;
}
const held = (f, id) => { const b = airway.branches.indexOf(airway.byId[id]); let v = 0; for (let k = 0; k < grid.count[b]; k++) v += f.v[grid.first[b] + k]; return v / 1000; };
function lensIn(id, t) {
  const f = airway.byId[id].dir, d = -f[1];
  let u = [0, -1, 0].map((x, i) => x - d * f[i]);
  const l = Math.hypot(...u); u = u.map((x) => x / l);
  return { pos: on(id, t), fwd: f, up: u };
}
const care = (seed = 'test') => new LensCare({ sdf, presetId: 'standard', tipR: 2.45, nearMm: 3, gap: 20, seed });
/** A flush of 5 mL, a wait, and suction, with what each tick leaves. */
function flush(c, id, t, each) {
  const lens = lensIn(id, t);
  for (let k = 0; k < 480; k++) { c.update(DT, { lens, gap: 20, flush: k < 130, suction: k > 260 && k < 380 ? 1 : 0 }); if (each) each(k); }
  return c;
}

test('a surface rises and falls without rocking, even in a flood', () => {
  // worked out all at once, a slice fed from three sides went past level and back every tick, by up to 88 mm at the carina
  for (const [id, ml, s] of [['TR', 20, 9], ['LMB', 10, 6], ['RB6', 5, 5]]) {
    const f = fresh(); let a = f.lv.slice(), b = a, worst = 0;
    pour(f, id, 0.4, ml, s, () => {
      for (let j = 0; j < f.v.length; j++) { const x = b[j] - a[j], y = f.lv[j] - b[j]; if (x * y < 0 && f.v[j] > 2) worst = Math.max(worst, Math.min(Math.abs(x), Math.abs(y))); }
      a = b; b = f.lv.slice();
    });
    assert.ok(worst < 3, `${ml} mL in ${id}: back and forth by ${worst.toFixed(1)} mm in a tick`);
  }
});

test('the trachea drains, and what lies still is not taken to be running', () => {
  const f = pour(fresh(), 'TR', 0.1, 5, 10);
  assert.ok(held(f, 'TR') < 0.35, `${held(f, 'TR').toFixed(2)} mL still on the tracheal wall after 10 s`);
  // in a low spot, below the lip on every side, nothing leaves
  const pool = fresh(), sill = (c) => Math.min(...c.links.map((l) => pool.floor[grid.links[l].a === c.i ? grid.links[l].b : grid.links[l].a]));
  pool.tune({ distalMlS: 0 });
  const low = grid.cells.filter((c) => pool.floor[c.i] < sill(c) - 0.4);
  assert.ok(low.length > 3, `${low.length} low spots`);
  for (const c of low) { pool.add(c.i, pool._below(c.i, sill(c) - 0.1) / 1000); pool.speed[c.i] = 40; }
  for (let k = 0; k < 120; k++) pool.step(DT);
  for (const c of low) assert.ok(Math.abs(pool.speed[c.i]) < 1, `${pool.speed[c.i].toFixed(1)} mm/s in slice ${c.i}, which holds what it had`);
});

test('a film down a steep airway wets its lower wall, not a lens in the middle of it', () => {
  for (const id of ['LB6', 'RB10', 'RB6']) {
    const f = fresh(), i = f.at(on(id, 0.5)), c = grid.cells[i];
    f.add(i, 0.02);
    if (!f.runs(i)) continue;
    assert.ok(f.over(i, c.c) < -1, `${id}: ${f.over(i, c.c).toFixed(1)} mm over the axis`);
    const wall = c.c.map((x, k) => x + c.low[k] * (Math.min(c.deep, c.r) - 0.02));
    assert.ok(f.over(i, wall) > 0, `${id}: the wall under it is wet`);
  }
  assert.ok(['LB6', 'RB10', 'RB6'].some((id) => { const f = fresh(), i = f.at(on(id, 0.5)); f.add(i, 0.02); return f.runs(i); }), 'one of them is steep');
});

test('bubbles come with a flush, stay in the airways, repeat with the seed and change nothing else', () => {
  let most = 0;
  const one = care(), log = [];
  flush(one, 'TR', 0.6, () => {
    const L = one.bubbles.list; most = Math.max(most, L.length);
    for (const q of L) {
      assert.ok(q.pos.every(Number.isFinite) && q.r > 0.1 && q.r < 1, JSON.stringify(q));
      assert.ok(sdf.phi(q.pos) < 0.6, `a bubble ${sdf.phi(q.pos).toFixed(1)} mm outside the wall`);
    }
    if (log.length < 480) log.push(L.map((q) => q.pos[0]).join());
  });
  assert.ok(most > 5 && most <= MOST, `${most} at most`);
  const again = [], two = care(); flush(two, 'TR', 0.6, () => again.push(two.bubbles.list.map((q) => q.pos[0]).join()));
  assert.deepEqual(again, log);
  // without them the water, the drops on the lens and the run's other chances are the same
  const none = care(); none.bubbles = { air() {}, step() {}, list: [] }; flush(none, 'TR', 0.6);
  assert.deepEqual([...none.fluid.v], [...one.fluid.v]);
  assert.deepEqual(none.fx.drops, one.fx.drops);
  assert.equal(none.count.suckedMl, one.count.suckedMl);
  assert.equal(none._rand(), one._rand());
  // and they are gone once the airways are dry
  one.fluid.v.fill(0); one.fluid.mix.fill(0); for (const s of one.fluid.stores) { s.v = 0; s.mix.fill(0); }
  one.fluid.step(DT); one.bubbles.step(DT); assert.equal(one.bubbles.list.length, 0);
});

test('the picture of the fluid is made of finite numbers, within its room, and empties again', () => {
  const uniforms = new Proxy({}, { get: (t, k) => (t[k] ||= { value: k === 'uTime' ? 0 : null }) });
  const f = fresh(), w = new WaterSurface({ uniforms }), finite = (a, n, what) => { for (let i = 0; i < n; i++) assert.ok(Number.isFinite(a[i]), `${what} ${i}: ${a[i]}`); };
  w.update(f, DT); assert.equal(w.mesh.visible, false); assert.equal(uniforms.uWet.value, 0);
  let sheets = 0, faces = 0;
  pour(f, 'TR', 0.6, 40, 10, (k) => {
    if (k % 2) return;
    w.update(f, 2 * DT);
    if (k % 60) return;
    const g = w.geometry.attributes, top = Math.max(...w.geometry.index.array.subarray(0, w.ni));
    assert.ok(w.nv <= g.position.count && top < Math.max(1, w.nv), `${w.nv} points, ${top} used`);
    finite(g.position.array, 3 * w.nv, 'place'); finite(g.normal.array, 3 * w.nv, 'normal'); finite(g.aFlow.array, 4 * w.nv, 'flow'); finite(g.aBody.array, 4 * w.nv, 'body');
    finite(uniforms.uFluid.value.image.data, uniforms.uFluid.value.image.data.length, 'wall');
    for (let i = 0; i < w.nv; i++) if (g.aFlow.array[4 * i + 1] > 1.5) faces++; else sheets++;
  });
  assert.ok(sheets > 0 && faces > 0, `${sheets} points of sheets, ${faces} of faces`);
  // a new run starts dry
  w.update(fresh(), DT); assert.equal(w.mesh.visible, false); assert.equal(uniforms.uWet.value, 0);
});

test('the wall knows which slice of fluid it shows, the same on both sides of every seam', () => {
  const m = buildAirwayMesh(new AirwaySDF(airway, { membraneEase: 6 }), { cell: 0.8, split: true }), n = m.position.length / 3;
  const { first, count } = slicesAlong(airway.branches), all = first[first.length - 1] + count[count.length - 1];
  assert.equal(all, grid.cells.length, 'cut as the fluid is');
  const at = new Map(); let copies = 0;
  for (let i = 0; i < n; i++) {
    const S = m.aSlice.subarray(4 * i, 4 * i + 4), one = Math.floor(S[3]) / 1000, two = S[3] - Math.floor(S[3]);
    for (let k = 0; k < 3; k++) assert.ok(S[k] >= 0 && S[k] <= all - 1, `slice ${S[k]}`);
    assert.ok(one >= 0 && one <= 0.5 && two >= 0 && two <= 0.334, `shares ${one}, ${two}`);
    assert.ok(m.aSeam[i] >= 0 && m.aSeam[i] <= 1);
    const key = m.position.subarray(3 * i, 3 * i + 3).join(), was = at.get(key);
    if (was === undefined) at.set(key, i);
    else { copies++; assert.deepEqual([...S], [...m.aSlice.subarray(4 * was, 4 * was + 4)]); }
  }
  assert.ok(copies > 100, `${copies} points on a seam`);
});
