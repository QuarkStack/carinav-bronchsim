// Fluid above the trachea and the push of lignocaine (24/12/2026): what is instilled in the mouth, the throat or the larynx
// runs to the back of the throat, gathers behind the larynx and spills over into it; nothing is taken up there; and what
// goes down the channel wets the walls and the cords.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anatomy } from './helpers.mjs';
import { buildAirwayMesh } from '../src/anatomy/mesh.js';
import { AirwayFluid, slicesOf } from '../src/scope/fluid.js';
import { LensCare, CARE } from '../src/scope/lens-care.js';
import { WaterSurface } from '../src/render/water-surface.js';
import { makeAirwayMaterial } from '../src/render/airway-material.js';

const DT = 1 / 120;
const { airway, sdf, upper } = anatomy([], { upper: true });
const plain = anatomy();
const grid = slicesOf(sdf), B = airway.branches.length, [MOUTH, THROAT, LARYNX] = [B, B + 1, B + 2];
const fresh = () => new AirwayFluid(sdf, () => 0.5);
const all = (f) => { const t = f.total(); return t.airways + t.throat + t.distal + t.gone; };
const held = (f, run) => { let v = 0; for (let k = 0; k < grid.count[run]; k++) v += f.v[grid.first[run] + k]; return v / 1000; };
/** Pour ml into slice i at 5 mL/s, and let it run for s seconds. */
function pour(f, i, ml, s) { for (let k = 0; k * DT < s; k++) { if (k * DT < ml / 5 - 1e-9) f.add(i, 5 * DT); f.step(DT); } return f; }
const behindTongue = grid.first[THROAT] + 2;
/** The lens at [up, back, left] from the glottis (mm), looking at another such place. */
function lensAt(from, to) {
  const pos = upper.W(...from), d = upper.W(...to).map((x, k) => x - pos[k]), l = Math.hypot(...d), fwd = d.map((x) => x / l), ant = upper.Pv.map((x) => -x), a = ant.reduce((s, x, k) => s + x * fwd[k], 0);
  const up = ant.map((x, k) => x - a * fwd[k]), m = Math.hypot(...up);
  return { pos, fwd, up: up.map((x) => x / m) };
}
const care = (o = {}) => new LensCare({ sdf, presetId: 'standard', tipR: 2.45, nearMm: 3, gap: 20, seed: 'throat', ...o });
const inTrachea = (() => { const b = airway.byId.TR, pos = b.start.map((x, k) => x + 0.4 * (b.end[k] - x)), fwd = b.dir, d = -fwd[1], u = [0, -1, 0].map((x, k) => x - d * fwd[k]), l = Math.hypot(...u); return { pos, fwd, up: u.map((x) => x / l) }; })();

test('with a mouth start the mouth, the throat and the larynx have slices too, and those of the airways below are as they were', () => {
  const was = slicesOf(plain.sdf), n = was.cells.length;
  assert.equal(was.runs.length, 0); assert.deepEqual([grid.runs.length, grid.first[MOUTH]], [3, n]);
  // (but for the top of the trachea, which opens into the larynx here)
  for (let i = 0; i < n; i++) for (const k of i < 12 ? ['r', 'below', 'store'] : ['full', 'deep', 'r', 'below', 'store']) assert.equal(grid.cells[i][k], was.cells[i][k], `${k} of slice ${i}`);
  // from the teeth on down every place lies in the slice that follows, or in the same
  let last = grid.first[MOUTH];
  for (const run of [0, 1]) for (let mm = 1; mm < grid.runs[run].length; mm++) { const i = fresh().at(grid.runs[run].at(mm).pos); assert.ok(i === last || i === last + 1, `${mm} mm along run ${run}: ${last} to ${i}`); last = i; }
  assert.equal(last, grid.first[LARYNX] - 1);
  assert.equal(fresh().at(upper.W(5, 5)), grid.first[LARYNX], 'in front of the arytenoids it is the larynx');
  assert.ok(fresh().at(upper.W(5, 18)) < grid.first[LARYNX] && fresh().at(upper.W(5, 18)) >= grid.first[THROAT], 'behind them it is the throat');
});

test('2 mL behind the tongue runs down and stays behind the larynx: none of it is lost, and none is taken up', () => {
  const f = pour(fresh(), behindTongue, 2, 30), t = f.total();
  assert.ok(held(f, THROAT) > 1.8, `${held(f, THROAT)} mL`); assert.ok(t.airways + t.distal + t.gone < 0.15, JSON.stringify(t));
  assert.ok(Math.abs(all(f) - 2) < 1e-6);
  for (const run of [MOUTH, THROAT, LARYNX]) for (let k = 0; k < grid.count[run]; k++) assert.equal(grid.cells[grid.first[run] + k].store, -1);
  const pool = f.lv[grid.first[LARYNX] - 1]; for (let k = 0; k < 120 * 60; k++) f.step(DT);
  assert.ok(Math.abs(f.lv[grid.first[LARYNX] - 1] - pool) < 0.3 && f.total().throat > 1.8, 'and it stays there');
});

test('more than that spills over between the arytenoids, through the cords and on down', () => {
  const f = fresh(), went = [];
  for (let k = 0; k < 120 * 40; k++) { if (k < 120) f.add(behindTongue, 5 * DT); f.step(DT); if (k % 60 === 0) went.push([held(f, LARYNX), held(f, 0)]); }
  const t = f.total();
  assert.ok(t.throat > 1.8 && t.throat < 2.9, `${t.throat} mL stays`); assert.ok(t.airways + t.distal + t.gone > 2, 'and the rest is in the airways'); assert.ok(Math.abs(all(f) - 5) < 1e-6);
  assert.ok(went.some(([larynx]) => larynx > 0.05) && went.some(([, trachea]) => trachea > 0.3), 'by way of the larynx');
  // put into the larynx itself it goes down, and next to none back over the notch, which stands higher than its floor
  const g = pour(fresh(), grid.first[LARYNX] + 2, 1.5, 20); assert.ok(g.total().throat < 0.4 && g.total().airways + g.total().distal + g.total().gone > 1.1, JSON.stringify(g.total()));
});

test('suction empties the pool, and does not reach over the notch into the larynx', () => {
  const c = care(), F = c.fluid, L = lensAt([5, 18, 0], [-6, 20, 0]);
  F.add(grid.first[LARYNX] - 1, 1.6); F.add(grid.first[LARYNX] + 1, 0.4); for (let k = 0; k < 60; k++) F.step(DT);
  const had = F.total().throat, port = [0, 1, 2].map((k) => L.pos[k]), i = F.at(port);
  const beyond = held(F, LARYNX) + held(F, 0); let got = 0;
  for (let k = 0; k < 120; k++) got += F.suck(i, port.map((x, m) => x + 6 * (m === 1)), 15 * DT, 0, DT);
  assert.ok(got > 0.8, `${got} of ${had} mL`); assert.ok(Math.abs(held(F, LARYNX) + held(F, 0) - beyond) < 1e-9, 'what lies in the larynx stays there');
  for (let k = 0; k < 720; k++) c.update(DT, { lens: L, gap: 9, suction: 1 });
  assert.ok(c.count.suckedMl > 0, 'and the scope draws it too'); assert.ok(Math.abs(all(F) + got + c.count.suckedMl - 2) < 1e-3, 'all of it accounted for');
});

test('a cough brings fluid up through the cords into the throat, where it stays; without a mouth it is coughed out', () => {
  const f = fresh(); f.add(3, 3);
  for (let k = 0; k < 60; k++) f.blow(1, DT);
  assert.ok(f.total().throat > 0.5, JSON.stringify(f.total())); assert.equal(f.coughed, 0); assert.ok(Math.abs(all(f) - 3) < 1e-6);
  const g = new AirwayFluid(plain.sdf, () => 0.5); g.add(3, 3); for (let k = 0; k < 60; k++) g.blow(1, DT); assert.ok(g.coughed > 0);
});

test('every point of the throat, the larynx and the cords knows its slice, and the wall runs on into the trachea', () => {
  const m = buildAirwayMesh(sdf, { cell: 1.2, split: true }), n = grid.cells.length;
  let seen = 0, cords = 0, joined = 0;
  for (let v = 0; v < m.aTis.length; v++) {
    const [a, b, , share] = m.aSlice.subarray(4 * v, 4 * v + 4);
    assert.ok(Number.isFinite(a + share)); if (m.aTis[v] < 0.99) continue;
    assert.ok(a < n - 0.99 && a >= -1); if (a < 0) { assert.ok(!upper.inBounds(m.position.subarray(3 * v, 3 * v + 3)) || m.aTis[v] < 4.5); continue; }
    seen++; if (m.aTis[v] > 4.5) { cords++; assert.ok(a >= grid.first[LARYNX] && a < grid.first[LARYNX] + grid.count[LARYNX]); }
    if (share > 0 && a >= grid.first[LARYNX]) { joined++; assert.equal(Math.floor(b), 0, 'with the top of the trachea'); }
  }
  assert.ok(seen > 5000 && cords > 300 && joined > 0, JSON.stringify([seen, cords, joined]));
});

test('a jet wets what lies ahead of it all round, the cords as well, and that dries again; in the trachea alone nothing is splashed', () => {
  const c = care(), W = new WaterSurface(makeAirwayMaterial()), L = lensAt([24, 8, 0], [4, 9, 0]), texel = (i) => W.wall.uFluid.value.image.data[i * 20 + 18];
  const run = (s, o = {}) => { for (let k = 0; k < s * 120; k++) { c.update(DT, { lens: L, gap: 60, ...(k < 10 ? o : {}) }); if (k % 4 === 0) W.update(c.fluid, 4 * DT, L.pos, L.fwd, c); } };
  run(0.1); assert.equal(W.wall.uGore.value, 0, 'dry to begin with');
  run(0.6, { spray: true });
  const cordsAt = c.fluid.at(upper.W(0, 5)), above = c.fluid.at(upper.W(45, 8));
  assert.ok(W.splash[cordsAt] > 0.9, `${W.splash[cordsAt]}`); assert.ok(W.splash[above] < 0.05, 'not behind the lens'); assert.ok(texel(cordsAt) > 0.9 && W.wall.uGore.value === 1, 'and the wall is told');
  assert.ok(W.splash[0] > 0.1 && W.splash[0] < 0.9, 'nor does it stop at the top of the trachea'); assert.equal(Math.max(...W.splash.subarray(grid.count[0], grid.first[MOUTH])), 0);
  run(20); const later = W.splash[cordsAt]; assert.ok(later > 0.25 && later < 0.7, `${later}`);
  for (let k = 0; k < 200; k++) W.update(c.fluid, 1, L.pos, L.fwd, c); assert.equal(W.splash[cordsAt], 0);
  const p = new LensCare({ sdf: plain.sdf, presetId: 'standard', tipR: 2.45, nearMm: 3, gap: 20, seed: 'x' }), V = new WaterSurface(makeAirwayMaterial());
  for (let k = 0; k < 120; k++) { p.update(DT, { lens: inTrachea, gap: 60, flush: k < 10 }); V.update(p.fluid, DT, inTrachea.pos, inTrachea.fwd, p); }
  assert.equal(Math.max(...V.splash), 0); assert.equal(V.wall.uGore.value, 0);
});

test('a push of lignocaine is a small, short flush full of air: foam over the lens, more and finer bubbles, a lower pool, and a short run of water off the lens', () => {
  const go = (what) => {
    const c = new LensCare({ sdf: plain.sdf, presetId: 'standard', tipR: 2.45, nearMm: 3, gap: 20, seed: 'x' }), r = { white: 0, murk: 0, under: 0, foam: 0, foamS: 0, cloudyS: 0, bubbles: 0, arcs: 0 };
    for (let k = 0; k < 240; k++) {
      c.update(DT, { lens: inTrachea, gap: 60, [what]: k < 10 });
      for (const x of ['white', 'murk', 'under', 'foam']) r[x] = Math.max(r[x], c[x]);
      if (c.foam > 0.05) r.foamS += DT; if (c.murk > 0.1) r.cloudyS += DT; if (c.arc.k > 0) r.arcs += DT;
      if (k === 60) { const q = c.bubbles.list, i = c.fluid.at([0, 0, 52]); r.bubbles = q.length; r.mm = q.reduce((a, b) => a + b.size, 0) / q.length; r.deep = c.fluid.lv[i] - c.fluid.floor[i]; }
    }
    r.c = c; r.left = c.fluid.total(); return r;
  };
  const salt = go('flush'), numb = go('spray');
  assert.equal(numb.c.count.lignocaineMl, CARE.doseMl.value); assert.ok(Math.abs(salt.c.count.salineMl - 2) < 1e-9);
  for (const x of ['white', 'murk', 'under']) assert.ok(numb[x] > 0.25 && numb[x] < 0.8 * salt[x], `${x} ${numb[x]} against ${salt[x]}`);
  assert.equal(salt.foam, 0); assert.ok(numb.foam > 0.95 && numb.foamS > 0.2 && numb.foamS < 0.5, `foam for ${numb.foamS} s`);
  assert.ok(numb.cloudyS < 0.5 && numb.cloudyS < 0.5 * salt.cloudyS, `cloudy for ${numb.cloudyS} s against ${salt.cloudyS}`);
  assert.ok(numb.bubbles > 5 * salt.bubbles && numb.mm < 0.8 * salt.mm, `${numb.bubbles} bubbles of ${numb.mm} mm against ${salt.bubbles} of ${salt.mm}`);
  assert.ok(numb.deep > 0.3 && numb.deep < 0.8 * salt.deep, `${numb.deep} mm deep ahead of the lens against ${salt.deep}`);
  assert.ok(numb.arcs > 0.1 && numb.arcs < 0.6, `${numb.arcs} s of it running off`);
  assert.ok(Math.abs(numb.left.airways + numb.left.distal + numb.left.gone - 2) < 1e-6 && numb.left.airways > 1.5, 'and it lies in the airway like saline');
  assert.ok(numb.c.fx.drops.length > 0, 'a few drops stay on the lens');
});

test('further on from a slice: down the airway, and where it divides to one side or the other by turns', () => {
  const F = care().fluid, { cells } = F.grid, from = grid.first[0], seen = new Set();
  assert.equal(F.further(from, 0), from); assert.equal(F.further(from, 3), from + 3);
  for (let k = 0; k < 12; k++) { const i = F.further(from, 60, k); assert.ok(cells[i], 'always a slice'); seen.add(cells[i].branch); }
  assert.ok(seen.size > 4, `${seen.size} airways`);
  const last = F.further(from, 1000, 5); assert.equal(F.further(last, 1), last, 'and no further than the last there is');
  // a push goes on past where the airway turns, but not through what it meets in the throat
  const lies = (L, gap, o) => { const c = o(); for (let k = 0; k < 30; k++) c.update(DT, { lens: L, gap, spray: k < 10 }); return c.fluid; };
  const down = lies(inTrachea, 10, () => new LensCare({ sdf: plain.sdf, presetId: 'standard', tipR: 2.45, nearMm: 3, gap: 20, seed: 'x' })), at = down.at(inTrachea.pos);
  assert.ok(down.v[at + 8] > 20, `${down.v[at + 8]} mm3 lies 3 cm on`);
  const up = lies(lensAt([24, 8, 0], [4, 9, 0]), 5, care); assert.equal(Math.max(...up.v.subarray(grid.first[0], grid.first[0] + grid.count[0])), 0, 'none is through the cords yet');
});
