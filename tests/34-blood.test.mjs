// Blood in the airways (23/12/2026): how it runs, stains, clots and is cleared, and a segment that bleeds.
import test from 'node:test';
import assert from 'node:assert/strict';
import { anatomy, scopes, scoring } from './helpers.mjs';
import { AirwayFluid, FLUID } from '../src/scope/fluid.js';
import { LensCare } from '../src/scope/lens-care.js';
import { BleedingSite } from '../src/scope/bleeding.js';
import { placeSecretions, clearedOf, BLOODY } from '../src/scope/secretions.js';
import { cloudy, tinge, BLOOD_MM } from '../src/render/cloud.js';
import { WaterSurface } from '../src/render/water-surface.js';
import { makeAirwayMaterial } from '../src/render/airway-material.js';
import { ReachDrill, rerunReplay } from '../src/drills/drill-reach.js';

const { sdf, airway } = anatomy(), DT = 1 / 120;
const near = (a, b, tol, what = '') => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`);
const fresh = () => new AirwayFluid(sdf, () => 0.5), grid = fresh().grid;
const slice = (id, k = 0) => grid.first[airway.branches.findIndex((b) => b.id === id)] + k;
const random = (seed) => { let s = [...seed].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7); return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const all = (f) => { const b = f.bloodMl(); return b.clot + b.airways + b.distal; };
function lensIn(id, t) {
  const b = airway.byId[id], f = b.dir; let u = [0, -1, 0].map((x, k) => x + f[1] * f[k]); const l = Math.hypot(...u); u = u.map((x) => x / l);
  return { pos: b.start.map((x, k) => x + (b.end[k] - x) * t), fwd: f, up: u };
}
const care = (o = {}) => new LensCare({ sdf, presetId: 'standard', tipR: 2.45, nearMm: 3, gap: 20, seed: 'a', ...o });
const run = (c, s, o = {}) => { for (let k = 0; k < Math.round(s / DT); k++) c.update(DT, { gap: 20, ...o }); };

test('blood runs like the rest, a little slower, and none of it is lost to the lung', () => {
  const after = (kind) => { const f = fresh(); f.add(slice('TR', 8), 6, kind); for (let k = 0; k < 90; k++) f.step(DT); return f.v.slice(slice('TR'), slice('TR') + 20).reduce((a, x) => a + x, 0); };
  assert.ok(after(2) > 1.15 * after(0), 'slower to leave the trachea than saline');
  const f = fresh(); f.add(slice('RB6'), 5, 2); f.add(slice('RB10'), 5, 2);
  for (let k = 0; k < 2400; k++) f.step(1 / 60);
  near(all(f), 10, 1e-6, 'all of it is still there'); assert.equal(f.gone, 0); assert.equal(f.resets, 0);
  assert.ok(f.bloodMl().distal > 1, 'some of it further down');
});

test('it clots where it stands still, not where it is stirred or much diluted, and the slider sets when', () => {
  const stood = (s, set = {}, each = null, share = 1) => {
    const f = fresh(); f.shut = true; f.tune(set);
    for (let k = 0; k < 4; k++) { f.add(slice('RB10', k % 3), 0.05 * share, 2); if (share < 1) f.add(slice('RB10', k % 3), 0.05 * (1 - share), 0); }
    f.stir.fill(0);
    for (let k = 0; k < s * 30; k++) { if (each) each(f); f.step(1 / 30); }
    return f;
  };
  const early = stood(FLUID.clotS.value - 20), late = stood(FLUID.clotS.value + 150);
  assert.equal(early.bloodMl().clot, 0, 'still fluid'); assert.ok(late.bloodMl().clot > 0.12, `${late.bloodMl().clot} mL of clot`);
  near(all(late), 0.2, 1e-9, 'as much as there was'); assert.ok(late.gelled);
  assert.ok(stood(90, { clotS: 20 }).bloodMl().clot > 0.1);
  assert.equal(stood(90, { clotS: 20 }, (f) => f.stir.fill(0.6)).bloodMl().clot, 0, 'stirred');
  assert.equal(stood(90, { clotS: 20 }, null, 0.2).bloodMl().clot, 0, 'one part in five');
});

test('clot holds harder than thick mucus, washes away more slowly, and gives its blood back', () => {
  const washed = (kind) => { const f = fresh(), i = slice('BI', 3); f.stick(i, 0.2, kind); f.add(i, 1.5, 0); for (let k = 0; k < 60; k++) { f.rouse(i, 1); f.step(DT); } return { f, left: f.gel[i] }; };
  const m = washed(1), c = washed(2);
  assert.ok(200 - c.left < 0.6 * (200 - m.left), `clot lost ${200 - c.left}, mucus ${200 - m.left}`); assert.ok(200 - c.left > 1);
  near(all(c.f), 0.2, 1e-9, 'blood in the clot and out of it'); assert.equal(c.f.mucusMl().airways, 0, 'and no mucus');
  assert.equal(m.f.bloodMl().clot, 0); assert.equal(m.f.clotted(slice('BI', 3)), 0);
  // on a slope that thick mucus creeps down, clot stays
  const crept = (kind) => { const f = fresh(), i = slice('RB8', 0); f.stick(i, (0.8 * grid.cells[i].full) / 1000, kind); f.tune({ yieldPa: 6 }); const was = f.gel[i]; for (let k = 0; k < 600; k++) f.step(1 / 60); return was - f.gel[i]; };
  assert.ok(crept(2) < 0.5 * crept(1), `clot moved ${crept(2)}, mucus ${crept(1)}`);
});

test('suction takes blood and clot, counts both, and clot blocks the channel until it is flushed', () => {
  const c = care(), i = slice('RB6', 0), L = lensIn('RB6', 0.1);
  c.fluid.add(i, 1, 2); run(c, 3, { lens: L, suction: 1 });
  assert.ok(c.count.bloodMl > 0.3, `${c.count.bloodMl} mL of blood`); near(c.count.bloodMl, c.count.suckedMl, 1e-9, 'nothing else came up'); assert.equal(c.count.mucusMl, 0);
  const d = care(), F = d.fluid;
  for (let k = 0; k < 40 && !d.blocked; k++) { for (const j of [-1, 0, 1]) if (F.gel[i + 1 + j] < 0.5 * grid.cells[i + 1 + j].full) F.stick(i + 1 + j, 0.05, 2); run(d, 0.5, { lens: lensIn('RB6', 0.4), suction: 1 }); }
  assert.ok(d.blocked, 'the channel is blocked'); assert.ok(d.count.bloodMl > 0.1); assert.equal(d.count.mucusMl, 0);
  assert.ok(d.inClot > 0.5); assert.ok(d.blood > 0.1, 'and there is blood on the lens'); assert.equal(d.fx.smear, 0, 'but no mucus');
  run(d, 1.2, { lens: lensIn('RB6', 0.4), flush: true }); assert.ok(!d.blocked);
});

test('the lens: hidden in blood, reddened in blood-stained fluid, and filmed as it comes up out of blood', () => {
  const dip = (share) => { const c = care(), L = lensIn('BI', 0.6), i = c.fluid.at(L.pos); c.fluid.tune({ runMmS: 75 }); for (const j of [-2, -1, 0, 1, 2]) { c.fluid.add(i + j, 1.2 * share, 2); if (share < 1) c.fluid.add(i + j, 1.2 * (1 - share), 0); } run(c, 0.5, { lens: L }); return c; };
  const frank = dip(1), pink = dip(0.012), clear = dip(0);
  assert.ok(frank.under > 0.9 && frank.stain > 0.7, `${frank.under} ${frank.stain}`); assert.equal(frank.state(), 'in blood');
  assert.ok(frank.blood > 0.2, 'a film on the lens');
  near(pink.stain, 0.012, 0.004, 'as much as was put in'); assert.equal(pink.blood, 0, 'no film from so little'); assert.equal(pink.state(), 'under water');
  assert.equal(clear.stain, 0); assert.equal(clear.tinge, 0);
  // haemoglobin lets red through: 5 mm of blood-stained fluid leaves most of the red and little of the green, 1 mm of blood neither
  const [r, g, b] = tinge(0.012, 5); assert.ok(r > 0.8 && g < 0.15 && b < 0.15, `${r} ${g} ${b}`);
  const [R, G] = tinge(1, 1); assert.ok(R < 0.12 && G < 1e-6); assert.ok(BLOOD_MM[1] > 10 * BLOOD_MM[0]);
  // the camera: the same as before without blood, finite with any
  assert.deepEqual(cloudy([0.06, 5], 12, 1, 70, 2), cloudy([0.06, 5, 0], 12, 1, 70, 2));
  for (const s of [0, 1e-9, 0.01, 1]) for (const mm of [0, 0.5, 30, 400]) for (const x of cloudy([0.02, 99, s], mm, 0, 70, 2)) assert.ok(Number.isFinite(x) && x >= 0);
});

test('at the start: blood-stained, blood and bleeding, the same for the same seed, and nothing goes wrong', () => {
  const lay = (kind, seed) => { const f = fresh(), x = placeSecretions(f, kind, random(seed)); return { f, ...x }; };
  for (const kind of BLOODY) {
    const a = lay(kind, 'one'), b = lay(kind, 'one'), c = lay(kind, 'two');
    assert.deepEqual([...a.f.mix], [...b.f.mix]); assert.notDeepEqual([...a.f.mix], [...c.f.mix]);
    for (const x of [a, c, lay(kind, 'three'), lay(kind, 'four')]) {
      assert.equal(x.f.resets, 0); assert.ok(x.places.length >= 2, `${kind}: ${x.places.length} segments`);
      assert.deepEqual(clearedOf(x.f, x.places), { of: x.places.length, cleared: 0 });
      const m = x.f.bloodMl(), t = x.f.total(), share = m.airways / t.airways;
      if (kind === 'stained') { assert.ok(share > 0.002 && share < 0.03, `share ${share}`); assert.equal(m.clot, 0); assert.ok(t.airways > 3); }
      else assert.ok(share > 0.99);
      if (kind === 'blood') assert.ok(m.clot > 0.2 && m.clot < 3 && m.airways > 3, `${m.clot} ${m.airways}`);
      assert.equal(!!x.site, kind === 'bleeding');
    }
    a.f.mix.fill(0); a.f.clot.fill(0); assert.equal(clearedOf(a.f, a.places).cleared, a.places.length);
  }
  assert.ok(new Set([1, 2, 3, 4, 5, 6].map((k) => lay('bleeding', `s${k}`).site.slot)).size > 2, 'not always the same segment');
});

test('a bleeding segment slows by itself, and stops sooner with the scope wedged in it', () => {
  const site = () => { const f = fresh(); return new BleedingSite(f, slice('RB8', 2), 'RB8'); };
  const a = site(); for (let k = 0; k < 60 * 30; k++) a.step(1 / 30);
  near(a.lost, 60 * FLUID.bleedMlS.value, 0.6, 'the first minute'); assert.ok(!a.stopped);
  near(all(a.fluid), a.lost, 1e-9, 'it is in the airways');
  const b = site(); for (let k = 0; k < 170 * 30; k++) b.step(1 / 30, slice('RB8', 0), 2.45);
  assert.ok(b.wedged > 0.5 && b.stopped, `wedged ${b.wedged}, sealed ${b.seal}`); assert.ok(b.lost < 0.6 * a.lost);
  const c = site(); for (let k = 0; k < 170 * 30; k++) c.step(1 / 30, slice('RB9', 0), 2.45);
  assert.equal(c.wedged, 0, 'another segment does nothing'); assert.ok(!c.stopped);
  let n = 0; while (!c.stopped && n++ < 1e5) c.step(1 / 30); assert.ok(c.stopped && c.t > 600 && c.t < 1800, `${c.t} s by itself`);
  const still = c.lost; c.step(1); assert.equal(c.lost, still);
});

test('suction held on the wall until it bleeds leaves a trace of blood in the airway, a tenth of a millilitre at most', () => {
  const c = care(), L = lensIn('RB6', 0.5); run(c, 12, { lens: L, suction: 1 });
  const ml = c.fluid.bloodMl(); assert.ok(c.blood > 0); assert.ok(c.count.bloodMl + ml.airways + ml.distal + ml.clot > 0.02, 'some'); assert.ok(c.count.bloodMl + all(c.fluid) <= 0.101);
});

test('the drawing is told where there is blood, and that the wall keeps a stain until it is washed', () => {
  const m = makeAirwayMaterial(), w = new WaterSurface(m), f = fresh(), i = slice('BI', 3), T = () => m.uniforms.uFluid.value.image.data;
  f.add(i, 1, 2); for (let k = 0; k < 40; k++) { f.step(DT); w.update(f, DT); }
  const wide = m.uniforms.uFluid.value.image.width * 4; assert.equal(m.uniforms.uGore.value, 1);
  assert.ok(T()[i * wide + 9] > 0.9 && T()[i * wide + 17] > 0.5);
  for (const j of f.v.keys()) { f.v[j] = 0; for (let k = 0; k < 3; k++) f.mix[j * 3 + k] = 0; f._stands(j); }
  for (let k = 0; k < 240; k++) { f.wet = true; f.step(DT); w.update(f, DT); }
  assert.ok(T()[i * wide + 17] > 0.4, 'the stain stays when the blood is gone');
  for (let k = 0; k < 360; k++) { if (k % 60 === 0) f.add(i, 1, 0); f.step(DT); w.update(f, DT); }
  assert.ok(T()[i * wide + 17] < 0.12, `saline takes it off: ${T()[i * wide + 17]}`);
  for (const x of T()) assert.ok(Number.isFinite(x));
  const g = fresh(), v = new WaterSurface(makeAirwayMaterial()); g.add(i, 1, 0); g.step(DT); v.update(g, DT); assert.equal(v.gore, 0, 'none of it is worked out without blood');
});

test('a run with a bleeding segment repeats from its replay, and the results name the segment', () => {
  const d = new ReachDrill({ airway, sdf, scopes, scoring, presetId: 'standard', seed: 'red', autoFinish: false, secretions: 'bleeding' });
  for (let k = 0; k < 600; k++) d.tick({ advance: k < 420 ? 1 : 0, roll: 0, lever: 0, suction: k > 400 ? 0.6 : 0, buttons: 0 });
  assert.equal(d.readout().suction > 0.5, true);
  d.finish();
  const x = d.summary.lensCare.bleeding; assert.ok(airway.branches.some((b) => b.slot === x.slot), x.slot); assert.ok(x.lostMl > 5 && !x.stopped);
  const again = rerunReplay(d.replay, { buildAirway: () => ({ airway, sdf }), scopes, scoring });
  assert.equal(again.header.secretions, 'bleeding'); assert.deepEqual(again.drill.summary.lensCare, d.summary.lensCare);
});
