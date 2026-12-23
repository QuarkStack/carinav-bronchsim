// How much fluid the airways hold and give back, and what is seen of it as it comes up out of the small ones (23/12/2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { anatomy } from './helpers.mjs';
import { AirwayFluid, FLUID } from '../src/scope/fluid.js';
import { LensCare } from '../src/scope/lens-care.js';
import { DrawUpView } from '../src/render/draw-up-view.js';
import { makeAirwayMaterial } from '../src/render/airway-material.js';

const { sdf, airway } = anatomy(), DT = 1 / 120;
const near = (a, b, tol, what = '') => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`);
const fresh = () => new AirwayFluid(sdf, () => 0.5);
const on = (id, t) => { const b = airway.byId[id]; return b.start.map((x, k) => x + (b.end[k] - x) * t); };
const mL = (f, of) => f.grid.cells.reduce((a, c) => a + (of(airway.branches[c.branch]) ? c.full : 0), 0) / 1000;
const under = (id) => { const s = new Set([id]); for (const b of airway.branches) if (s.has(b.parent)) s.add(b.id); return (b) => s.has(b.id); };
function lensIn(id, t) {
  const b = airway.byId[id], f = b.dir; let u = [0, -1, 0].map((x, k) => x + f[1] * f[k]); const l = Math.hypot(...u); u = u.map((x) => x / l);
  return { pos: on(id, t), fwd: f, up: u, right: [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]] };
}
const care = (seed = 'a') => new LensCare({ sdf, presetId: 'standard', tipR: 2.45, nearMm: 3, gap: 20, seed });
const run = (c, lens, s, o = {}, each) => { for (let k = 0; k < Math.round(s / DT); k++) { c.update(DT, { lens, gap: 20, ...o }); if (each) each(c); } };
const instil = (c, lens, ml) => { for (let k = 0; k < ml / 5; k++) { run(c, lens, 1.05, { flush: true }); run(c, lens, 0.05); } };

test('the airways hold what they do in life', () => {
  const f = fresh(), all = mL(f, () => true), trachea = mL(f, (b) => b.id === 'TR');
  assert.ok(trachea > 15 && trachea < 35, `trachea ${trachea} mL`);
  assert.ok(all > 40 && all < 70, `down to the smallest drawn ${all} mL`);
  for (const id of ['RB1', 'RB4', 'RB5', 'RB6', 'RB10', 'LB4', 'LB6', 'LB10']) { const v = mL(f, under(id)); assert.ok(v > 0.3 && v < 2.5, `${id} and beyond ${v} mL`); }
});

test('no airway is filled far beyond what it holds, however fast saline goes in', () => {
  for (const [id, t, ml] of [['RB5', 0.3, 50], ['BI', 0.5, 50], ['LLL', 0.4, 30]]) {
    const c = care(), F = c.fluid, L = lensIn(id, t), { cells } = F.grid; let worst = 0, held = 0;
    for (let k = 0; k < ml / 5; k++) run(c, L, 1.1, { flush: k * 1.1 < 99 }, () => {
      let much = 0;
      for (const x of cells) { if (F.v[x.i] > 1.6 * x.full) much++; worst = Math.max(worst, F.v[x.i] / x.full); held += 0; }
      assert.ok(much <= 6, `${much} slices overfull in ${id}`);
    });
    run(c, L, 0.5, {});
    assert.ok(Math.max(...cells.map((x) => F.v[x.i] / x.full)) < 1.4, `${id} settles`);
    // nothing is lost or made on the way
    const s = F.total(); near(s.airways + s.distal + s.gone, c.count.salineMl, 1e-6, `${id}: all of it is somewhere`);
  }
});

test('the first saline in a segment mostly stays there, and each segment keeps its own tally', () => {
  const f = fresh(), s = f.grid.cells.findIndex((c) => c.store >= 0), a = f.grid.cells[s].store, seg = f.grid.stores[a].seg;
  const first = f._keeps(a); f.took[seg] = 100000; const later = f._keeps(a);
  assert.ok(first < 0.3 && later > first + 0.3, `${first} then ${later}`);
  const other = f.grid.stores.findIndex((x) => x.seg !== seg);
  near(f._keeps(other) - f.stores[other].off, first - f.stores[a].off, 0.03, 'another segment is as it was');
});

test('saline in the small airways is taken up slowly, and mucus is not', () => {
  const f = fresh(), low = f.grid.stores.reduce((a, s, i, all) => (s.floor < all[a].floor ? i : a), 0), st = f.stores[low]; st.v = 1000; st.mix.set([900, 100, 0]); f.wet = true;
  for (let k = 0; k < 120 / DT; k++) f.step(DT);
  let saline = f.stores.reduce((a, x) => a + x.mix[0], 0), mucus = f.stores.reduce((a, x) => a + x.mix[1], 0);
  for (let i = 0; i < f.v.length; i++) { saline += f.mix[3 * i]; mucus += f.mix[3 * i + 1]; }
  near(saline, 900 * Math.pow(1 - FLUID.absorbH.value, 120 / 3600), 12, 'after two minutes'); near(mucus, 100, 0.5, 'the mucus');
});

test('fluid drawn up out of the small airways is seen on its way, until there is no more', () => {
  const c = care('b'), L = lensIn('RB4', 0.3), F = c.fluid, seen = new Set(); let faces = 0, sheets = 0, drops = 0, ticks = 0, bare = 0;
  instil(c, L, 50); run(c, L, 2.5);
  assert.ok(c.drawn.idle, 'nothing without suction');
  run(c, L, 0.4, { suction: 1 }, () => { sheets += c.drawn.sheets.length > 0; });
  run(c, L, 2.5, { suction: 1 }, () => {
    ticks++; faces += c.drawn.faces.length > 0; sheets += c.drawn.sheets.length > 0; drops += c.drawn.drops.length > 0;
    for (const f of c.drawn.faces) seen.add(f.how);
    if (c.flow > 0.8 && c.drawn.act < 0.15) bare++;
  });
  assert.equal(faces, ticks, 'something fills the openings all the time');
  assert.ok(sheets > 0 && drops > 0.2 * ticks, `sheets ${sheets}, drops ${drops} of ${ticks}`);
  assert.ok(seen.has('froth') && seen.has('wells'), [...seen].join(' '));
  assert.equal(bare, 0, 'fluid never comes up the channel with nothing to be seen');
  // let go: the froth clears and the level sinks out of sight
  const s = c.drawn.faces[0].s; run(c, L, 0.8);
  assert.ok(c.drawn.faces.length && c.drawn.faces[0].s > s && c.drawn.faces[0].how === 'sinks');
  run(c, L, 6); assert.ok(c.drawn.idle, 'and is gone');
  // to the last of it
  run(c, L, 30, { suction: 1 });
  assert.ok(c.drawn.idle && c.flow < 0.02, `nothing left, ${c.flow} mL/s`);
  assert.ok(F.total().distal < 1.5);
});

test('plenty comes up seething with bubbles; the last of it as a few specks, with the openings empty; and a film stays on the wall', () => {
  const c = care('b'), L = lensIn('RB4', 0.3), F = c.fluid, last = { ticks: 0, faces: 0, sheets: 0, foam: 0, drops: 0, most: 0 }; let foam = 0, much = 0, spits = 0, was = 0, gave = 0;
  instil(c, L, 50); run(c, L, 2.5);
  const low = F.stores.findIndex((s) => s.v > 0);
  run(c, L, 30, { suction: 1 }, () => {
    const D = c.drawn;
    if (F.plenty === 1 && D.act > 0.8) { much++; foam += D.foam.length; }
    if (F.rest > 0.02 && F.rest < 0.5) {
      last.ticks++; last.faces += D.faces.some((f) => f.k > 0.1); last.sheets += D.sheets.length; last.foam += D.foam.length; last.drops += D.drops.length > 0; last.most = Math.max(last.most, D.drops.length);
      if (F.spits > 0.5 && was <= 0.5) spits++; was = F.spits; gave += c._rate / 120;
      if (F.rest > 0.1) assert.ok(c.fold < 0.05, 'the wall stays back until it is up');
    }
  });
  assert.ok(much > 60 && foam / much > 15, `${foam / much} bubbles at a time over ${much} ticks`);
  assert.ok(last.ticks > 200 && spits >= 2, `${last.ticks} ticks, ${spits} spits`);
  assert.ok(gave > 0.35, `${gave} mL still comes`);
  assert.equal(last.sheets, 0); assert.ok(last.faces < 0.1 * last.ticks && last.foam < 0.1 * last.ticks, `faces ${last.faces}, bubbles ${last.foam} of ${last.ticks}`);
  assert.ok(last.drops > 0 && last.drops < 0.4 * last.ticks && last.most <= 4, `specks in ${last.drops} of ${last.ticks}, ${last.most} at most`);
  const seg = F.grid.stores[low].seg, stays = F.stores.reduce((a, s, i) => a + (F.grid.stores[i].seg === seg ? s.v : 0), 0) / 1000;
  assert.ok(stays > 0.05 && stays <= FLUID.clings.value + 0.02, `${stays} mL stays on the wall`);
});

test('what is returned counts all that comes up: saline, mucus and blood alike, also when nothing was instilled', () => {
  const c = care('e'), L = lensIn('BI', 0.5), F = c.fluid, i = F.at(L.pos), low = { ...L, pos: L.pos.map((x, k) => x + F.grid.cells[i].low[k] * 0.5 * F.grid.cells[i].r) };
  F.add(i, 1, 0); F.add(i, 1, 1); F.add(i, 1, 2); const had = F.total();
  run(c, low, 1.5, { suction: 1 });
  const s = F.total(), left = s.airways + s.distal + s.gone;
  assert.ok(c.count.suckedMl > 1); assert.equal(c.count.salineMl, 0);
  near(c.count.suckedMl, had.airways - left, 0.02, 'all of it is counted');
  const got = [0, 1, 2].map((k) => 1 - F.grid.cells.reduce((a, x) => a + F.mix[3 * x.i + k], 0) / 1000);
  assert.ok(Math.min(...got) > 0.3, `each kind came up: ${got}`);
});

test('what is drawn for it is look only: the fluid and what is sucked out do not depend on it', () => {
  const go = (off) => { const c = care('c'), L = lensIn('LB5', 0.4); if (off) c.drawn.step = () => ({ drops: 0, sheet: 0 }); instil(c, L, 15); run(c, L, 3, { suction: 1 }); return [c.count.suckedMl, ...c.fluid.v]; };
  assert.deepEqual(go(true), go(false));
});

test('the picture of it is made of finite numbers, within its room, stands still in a pause, and is off when there is none', () => {
  const wall = makeAirwayMaterial(), w = new DrawUpView(wall), c = care('d'), L = lensIn('RB6', 0.35), P = w.geometry.attributes.position;
  w.update(c.drawn, DT, L, null); assert.equal(w.mesh.visible, false); assert.equal(wall.uniforms.uFroth.value, 0);
  instil(c, L, 20); run(c, L, 2); let shown = 0, froth = 0;
  run(c, L, 2.5, { suction: 1 }, () => {
    w.update(c.drawn, DT, L, c.port);
    if (!w.mesh.visible) return;
    shown++; froth = Math.max(froth, wall.uniforms.uFroth.value);
    assert.ok(w.nv <= P.count && w.ni <= w._index.length, `${w.nv} points, ${w.ni} corners`);
    for (const k in w.geometry.attributes) { const a = w.geometry.attributes[k]; for (let i = 0; i < w.nv * a.itemSize; i += 7) assert.ok(Number.isFinite(a.array[i]), k); }
    for (let i = 0; i < w.ni; i++) assert.ok(w._index[i] < w.nv);
  });
  assert.ok(shown > 100 && froth > 0.5, `shown ${shown}, froth ${froth}`);
  const t = wall.uniforms.uRuns.value; w.update(c.drawn, 0, L, c.port); assert.equal(wall.uniforms.uRuns.value, t);
});
