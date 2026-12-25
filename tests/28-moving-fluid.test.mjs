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
import { Debris } from '../src/render/debris.js';
import { DrawUpView } from '../src/render/draw-up-view.js';
import { BubbleView } from '../src/render/bubble-view.js';
import { EndoscopeView } from '../src/render/endoscope-view.js';
import { makeAirwayMaterial } from '../src/render/airway-material.js';
import { waveAt, TURN } from '../src/render/waves.js';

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
      assert.ok(q.pos.every(Number.isFinite) && q.r > 0.04 && q.r <= q.size && q.size < 2.4, JSON.stringify(q));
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
  const { uniforms } = makeAirwayMaterial();
  const f = fresh(), w = new WaterSurface({ uniforms }), finite = (a, n, what) => { for (let i = 0; i < n; i++) assert.ok(Number.isFinite(a[i]), `${what} ${i}: ${a[i]}`); };
  w.update(f, DT); assert.equal(w.mesh.visible, false); assert.equal(uniforms.uWet.value, 0);
  let sheets = 0, faces = 0;
  pour(f, 'TR', 0.6, 40, 10, (k) => {
    if (k % 2) return;
    w.update(f, 2 * DT);
    if (k % 60) return;
    const g = w.geometry.attributes, top = Math.max(...w.geometry.index.array.subarray(0, w.ni));
    assert.ok(w.nv <= g.position.count && top < Math.max(1, w.nv), `${w.nv} points, ${top} used`);
    finite(g.position.array, 3 * w.nv, 'place'); finite(g.normal.array, 3 * w.nv, 'normal'); finite(g.aFlow.array, 4 * w.nv, 'flow'); finite(g.aBody.array, 4 * w.nv, 'body'); finite(g.aEnds.array, 4 * w.nv, 'ends');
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

test('the fluid moves fast while it is stirred, slower as it drains, slowly once it lies still, and not at all in a pause', () => {
  const c = care(), w = new WaterSurface(makeAirwayMaterial()), u = w.wall, lens = lensIn('RMB', 0.4), pace = [];
  const run = (s, o = {}) => { for (let k = 0; k < s * 60; k++) { for (let n = 0; n < 2; n++) c.update(DT, { lens, gap: 20, ...o }); w.update(c.fluid, 2 * DT, lens.pos, lens.fwd, c); pace.push(w.pace); } return w.pace; };
  assert.ok(run(1.1, { flush: true }) > 0.85, `${w.pace.toFixed(2)} as 5 mL go in`);
  const high = Math.max(...w.high);
  assert.ok(high > 0.5 && high < 2.5, `waves of ${high.toFixed(1)} mm`);
  assert.ok(run(1) > 0.6, `${w.pace.toFixed(2)} a second after`);
  const draining = run(1);
  assert.ok(draining > 0.2 && draining < 0.6, `${draining.toFixed(2)} as it drains`);
  assert.ok(run(14) < 0.06, `${w.pace.toFixed(2)} once it has settled`);
  // paused: the same picture, however long it is looked at
  const as = () => [u.uTime.value, u.uWave.value, w.pace, ...w.v, ...w.stir];
  const was = as();
  for (let k = 0; k < 200; k++) w.update(c.fluid, 0, lens.pos, lens.fwd, c);
  assert.deepEqual(as(), was);
  // stirred again: up to speed at once
  assert.ok(run(0.6, { flush: true }) > 0.8, `${w.pace.toFixed(2)} at the next flush`);
  // (the clock of the waves can start again without a jump)
  for (const [x, z] of [[3, 8], [-12, 40]]) assert.ok(Math.abs(waveAt(x, z, 0) - waveAt(x, z, TURN)) < 1e-9);
});

test('the view keeps the time of the run: it stands in a pause and goes at the speed of a replay', () => {
  const v = new EndoscopeView(null), at = (t) => { v.care = { t }; };
  at(5); assert.equal(v._ran(1 / 60), 0);
  let sum = 0;
  for (let k = 1; k <= 120; k++) { at(5 + k / 60); sum += v._ran(1 / 60); }
  assert.ok(sum > 1.9 && sum < 2, `${sum.toFixed(2)} s drawn of 2`);
  for (let k = 0; k < 60; k++) sum += v._ran(1 / 60);
  assert.ok(Math.abs(sum - 2) < 1e-6, 'and no more once it is paused');
  let fast = 0; for (let k = 1; k <= 60; k++) { at(7 + k / 15); const d = v._ran(1 / 60); if (k > 30) fast += d; }
  assert.ok(Math.abs(fast - 2) < 0.05, `${fast.toFixed(2)} s in half a second at four times the speed`);
  at(0); assert.equal(v._ran(1 / 60), 0, 'a new run starts from nothing');
});

test('a steep airway that is full holds its fluid no higher than its own mouth', () => {
  for (const id of ['LB6', 'RB6']) {
    const b = airway.branches.indexOf(airway.byId[id]), f = fresh(), w = new WaterSurface(makeAirwayMaterial()), n = grid.count[b], i0 = grid.first[b];
    for (let k = 0; k < n; k++) f.add(i0 + k, (1.02 * grid.cells[i0 + k].full) / 1000);
    for (let k = 0; k < 30; k++) w.update(f, 1 / 30);
    const J = w.joints[b], P = w.geometry.attributes.position.array, A = w.geometry.attributes.aFlow.array, B = w.geometry.attributes.aBody.array;
    let top = -Infinity, points = 0;
    for (let v = 0; v < w.nv; v++) if (A[4 * v + 1] === 2 && B[4 * v + 2] >= i0 && B[4 * v + 2] < i0 + n) { points++; top = Math.max(top, -P[3 * v + 1]); }
    assert.ok(points > 0, `${id} has a face`);
    assert.ok(top <= J.lip + 0.1 && top > J.lip - 2.5, `${id}: its middle stands ${(top - J.lip).toFixed(1)} mm over the lip`);
    // the lip itself lies clear of the airway before it
    const p = airway.byId[id], rim = p.start.map((x, k) => x + p.dir[k] * J.mouth);
    assert.ok(sdf.capsule(sdf.parentIdx[b], rim) > -1.6, `${id}: its mouth is ${sdf.capsule(sdf.parentIdx[b], rim).toFixed(1)} mm from the airway before it`);
  }
});

test('suction in a pool stirs it up and brings large bubbles', () => {
  const c = care(), lens = lensIn('RB6', 0.3), p = lens.pos.slice(); let big = 0, churn = 0, stir = 0;
  p[1] += 1;
  for (let k = 0; k < 480; k++) {
    c.update(DT, { lens: { ...lens, pos: p }, gap: 20, flush: k < 130, suction: k > 200 ? 1 : 0 });
    if (k > 200) { big = Math.max(big, ...c.bubbles.list.map((q) => q.r), 0); churn = Math.max(churn, c.churn); stir = Math.max(stir, ...c.fluid.stir); }
  }
  assert.ok(big > 1, `the largest is ${big.toFixed(1)} mm`);
  assert.ok(churn > 0.5 && stir > 0.9, `churn ${churn.toFixed(2)}, stir ${stir.toFixed(2)}`);
});

test('no shader of the airway can put out a point that is not a number', () => {
  const wall = makeAirwayMaterial(), fluid = new WaterSurface(wall), bodies = { wall, water: fluid.material, mucus: fluid.mucus.materials[0], bubbles: new BubbleView(wall).mesh.material, debris: new Debris(wall).mesh.material, drawn: new DrawUpView(wall).material };
  for (const [name, m] of Object.entries(bodies)) {
    const f = m.fragmentShader.replace(/\/\/.*/g, ''), last = f.slice(f.lastIndexOf('gl_FragColor'));
    assert.match(last, /clamp\(/, `${name}: its colour is clamped, which turns such a point plain`);
    for (const [, x] of f.matchAll(/pow\(([^,]*),/g)) assert.match(x, /^(max\(|cl$|nl$)/, `${name}: pow(${x}) of something that may be less than nothing`);
  }
});

test('the sharp reflections on wet wall come from slopes worked out from the noise, not from one point of the picture to the next', () => {
  const wall = makeAirwayMaterial(), f = wall.fragmentShader.replace(/\/\/.*/g, ''), uses = [...f.matchAll(/perturb\(vWorld[^;]*;/g)].map((m) => m[0]);
  assert.equal(uses.length, 1, 'only the tissue is shaded from the picture'); assert.match(uses[0], /w\.height/);
  for (const m of f.matchAll(/tilted\(([^;]*);/g)) assert.doesNotMatch(m[1], /dFd|fwidth/);
  const swells = f.slice(f.indexOf('vec3 swells('), f.indexOf('void wetWall('));
  assert.match(swells, /vslope/); assert.doesNotMatch(swells, /\btints?\(|dFd|fwidth/, 'nor from noise blended by the graphics card, whose steps show');
  assert.match(f, /fine = min\([^;]*w\.bend \* mmPerPx/, 'and one finer than a point of the picture is drawn wider and fainter, not as dots');
  // the moving patterns come round to where they began when the fluid's own time does (640 s, on noise that repeats every 64)
  for (const [, x] of swells.matchAll(/([\d.]+) \* uTime/g)) assert.ok(Math.abs((x * 10) % 1) < 1e-9 && Math.abs(((x * 640) / 64) % 1) < 1e-9, `${x} a second`);
  // and the way each airway runs reaches the wall's shader, for the ripples that travel along it
  const w = new WaterSurface(wall), c = care(), L = lensIn('RMB', 0.4);
  for (let k = 0; k < 60; k++) c.update(DT, { lens: L, gap: 20, flush: true });
  w.update(c.fluid, DT, L.pos, L.fwd, c);
  const T = wall.uniforms.uFluid.value.image.data, n = c.fluid.grid.cells.length, each = T.length / n;
  for (const x of c.fluid.grid.cells) assert.ok(Math.abs(Math.hypot(T[x.i * each + 13], T[x.i * each + 14], T[x.i * each + 15]) - 1) < 1e-3);
});
