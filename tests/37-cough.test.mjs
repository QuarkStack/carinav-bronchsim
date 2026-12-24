// The patient (milestone 4 step 1c): what sets off a cough and how one goes, what lignocaine takes away, and replays that
// cough and breathe just as the run did.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anatomy, scopes, scoring } from './helpers.mjs';
import { Patient, PATIENT, COUGHS } from '../src/scope/patient.js';
import { LensCare, CARE, doseMg, STRENGTHS, DOSE_LIMIT } from '../src/scope/lens-care.js';
import { AirwayFluid } from '../src/scope/fluid.js';
import { ReachDrill, rerunReplay } from '../src/drills/drill-reach.js';
import { BTN } from '../src/input/control-frame.js';

const DT = 1 / 120;
const { airway, sdf, upper } = anatomy([], { upper: true });
const plain = anatomy();
const none = { dosed: false, gaveMl: 0, fluid: { blow() {} }, coughedOn() {} };
/** A scope whose tip lies at p and presses there with N. */
const tipAt = (p, N, r = 2.4) => ({ n: 1, x: [...p], s: [0], radius: [r], contact: [N] });
const middle = (id) => { const b = airway.byId[id]; return b.start.map((x, i) => x + 0.5 * b.length * b.dir[i]); };
const SPOTS = { cords: upper.W(0, 6, 4), carina: [0, 0, 2], trachea: middle('TR'), segment: middle('RB9') };
/** Seconds until the first cough with the tip pressing at p, over a few patients: the middle one (99: not in 15 s). */
function waits(p, N, o = {}) {
  const all = [];
  for (let seed = 1; seed <= 9; seed++) {
    const P = new Patient({ sdf, seed: seed * 7919, coughs: 'usual', breathes: false, ...o }), rod = tipAt(p, N), lens = { pos: p };
    if (o.numb) for (const z in P.feel) P.feel[z] = P._feels[z] = o.numb;
    let k = 0; while (k < 1800 && !P.cough) { P.update(DT, { rod, lens, care: none }); k++; }
    all.push(P.cough ? k * DT : 99);
  }
  return all.sort((a, b) => a - b)[4];
}

test('the cords and the carina set off a cough first, the trachea when it is pressed hard, a segment hardly ever', () => {
  const at = Object.fromEntries(Object.entries(SPOTS).map(([k, p]) => [k, new Patient({ sdf, seed: 1 }).whereIs(p, 2.4)]));
  assert.deepEqual([at.cords.part, at.carina.part, at.trachea.part, at.segment.part], ['cords', 'carina', 'trachea', 'segment']);
  assert.deepEqual([at.cords.zone, at.carina.zone, at.trachea.zone, at.segment.zone], ['larynx', 'trachea', 'trachea', 'right']);
  const soft = Object.fromEntries(Object.entries(SPOTS).map(([k, p]) => [k, waits(p, 0.1)])), hard = Object.fromEntries(Object.entries(SPOTS).map(([k, p]) => [k, waits(p, 0.4)]));
  assert.ok(soft.cords < 0.6 && soft.carina < 3, JSON.stringify(soft)); assert.equal(soft.trachea, 99); assert.equal(soft.segment, 99);
  assert.ok(hard.cords < 0.1 && hard.trachea < 12 && hard.segment === 99, JSON.stringify(hard));
  assert.ok(waits(SPOTS.carina, 0.1, { coughs: 'brisk' }) < soft.carina); assert.equal(waits(SPOTS.cords, 0.4, { coughs: 'none' }), 99);
  assert.equal(waits(SPOTS.carina, 0.1, { numb: 0.2 }), 99, 'numb');
  assert.deepEqual(COUGHS, ['none', 'usual', 'brisk']);
});

test('one cough: a fifth of a second, the cords shut, then the burst; the view goes for a moment and comes back dark', () => {
  const P = new Patient({ sdf, seed: 3, coughs: 'usual', breathes: true }), p = SPOTS.carina, lens = { pos: p }, blown = [];
  const care = { ...none, fluid: { blow: (k) => blown.push(k) }, coughedOn: (k, inside) => blown.push(inside) };
  const rod = tipAt(p, 0.6), marks = {}; let t = 0, lostS = 0, dim = 1, bulge = 0;
  while (!P.cough && t < 20) { P.update(DT, { rod, lens, care }); t += DT; }
  assert.deepEqual(P.take(), [{ type: 'cough', by: 'touch', where: 'carina' }]); assert.deepEqual(P.take(), []);
  const bout = P.cough.more + 1, still = tipAt(p, 0); let s = 0;
  while (P.cough && s < 12) {
    P.update(DT, { rod: still, lens, care }); s += DT;
    if (!marks.shut && upper.folds.cords.half[0] < 0) marks.shut = s;
    if (!marks.burst && P.look.blast > 0.3) marks.burst = s;
    if (P.look.lost > 0.5) lostS += DT;
    dim = Math.min(dim, P.look.dim); bulge = Math.max(bulge, P.look.bulge);
  }
  assert.ok(marks.shut > 0.2 && marks.shut < 0.35, `shut after ${marks.shut} s`); assert.ok(marks.burst > 0.38 && marks.burst < 0.5, `burst after ${marks.burst} s`);
  assert.equal(P.count.coughs, bout); assert.equal(P.count.bouts, 1); assert.ok(bout >= 1 && bout <= PATIENT.fit.value[1]);
  assert.ok(lostS > 0.2 && lostS < 0.9, `the view is lost for ${lostS} s: in the first cough or two of the fit`);
  assert.ok(dim < 0.6 && bulge > 0.5); assert.ok(blown.length > 10 && blown.includes(true), 'fluid is blown up, and drops land on the lens');
  assert.ok(P.rest >= 2 && P.rest <= 4);
  for (let k = 0; k < 120; k++) P.update(DT, { rod: still, lens, care });
  assert.deepEqual([P.look.lost, P.look.dim, P.look.bulge], [0, 1, 0]); assert.deepEqual(P.look.jolt, [0, 0, 0], 'and it all comes back to rest');
  upper.folds.cords.half = [3, 3];
});

test('coughs come in fits of a few seconds, at uneven intervals; each shakes the picture and leaves drops, and takes less of the view', () => {
  const p = SPOTS.trachea, lens = { pos: p }, still = tipAt(p, 0), sizes = [], gaps = [], spans = [];
  for (let seed = 1; seed <= 60; seed++) {
    const drops = [], lost = [], shook = []; let s = 0, n = 0;
    const P = new Patient({ sdf, seed: seed * 7919, coughs: 'usual' }), care = { ...none, coughedOn: (k) => drops.push([s, k]) };
    P.level = 1.6; P._last = { by: 'touch', where: 'trachea' };
    do {
      P.update(DT, { rod: still, lens, care }); s += DT;
      if (P.count.coughs > n) { n = P.count.coughs; lost.push(0); shook.push(0); }
      if (n) { lost[n - 1] = Math.max(lost[n - 1], P.look.lost); shook[n - 1] = Math.max(shook[n - 1], Math.hypot(...P.look.jolt)); }
    } while (P.cough);
    sizes.push(n); assert.equal(drops.length, n, 'drops from every one'); assert.ok(Math.min(...drops.map((d) => d[1])) > 0.45);
    for (let k = 1; k < n; k++) { gaps.push(drops[k][0] - drops[k - 1][0]); assert.ok(lost[k] < lost[k - 1] + 0.02, `${lost}`); }
    assert.ok(Math.min(...shook) > 0.03, `${shook}`); if (n > 1) spans.push(drops[n - 1][0] - drops[0][0]);
  }
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  assert.ok(mean(sizes) > 2.5 && mean(sizes) < 5 && Math.max(...sizes) <= 6 && sizes.includes(1), `${sizes}`);
  assert.ok(Math.min(...gaps) < 0.6 && Math.max(...gaps) > 1.1, 'uneven'); assert.ok(mean(spans) > 1.5 && mean(spans) < 4.5, `${mean(spans)} s`);
});

test('above the cords the folds round the larynx answer too, the piriform fossae less, the epiglottis little, the tongue not at all', () => {
  const P = new Patient({ sdf, seed: 1 }), E = upper.epi, tip = E.tip.map((x, i) => x + 2 * E.e[i]);
  const at = (p) => { const w = P.whereIs(p, 2.4); return w && w.part; };
  assert.equal(at(upper.W(22, 6, 8.2)), 'inlet'); assert.equal(at(upper.W(19, 13, 6.8)), 'inlet'); assert.equal(at(upper.W(12, 10, 17)), 'piriform'); assert.equal(at(tip), 'epiglottis');
  const seen = (p) => { let got; const N = new Patient({ sdf, seed: 3, coughs: 'usual' }), care = { ...none, coughedOn: (k, inside, near) => { got ??= [inside, near]; } }, lens = { pos: p }; N.level = 9; N._last = { by: 'touch', where: 'cords' }; while (!got) N.update(DT, { rod: tipAt(p, 0), lens, care }); return got; };
  const near = seen(upper.W(30, 6, 0)), far = seen(upper.route[2]); assert.ok(!near[0] && !far[0] && near[1] > 2 * far[1], 'more drops just above the larynx than in the mouth');
  assert.equal(at(upper.W(46, -2, 0)), null); assert.equal(at(upper.W(50, 12, 0)), null);
  const F = PATIENT.feels.value; assert.ok(F.cords[0] > F.inlet[0] && F.inlet[0] > F.piriform[0] && F.piriform[0] > F.epiglottis[0]);
  const Q = new Patient({ sdf, seed: 2, coughs: 'usual' }), lens = { pos: upper.W(35, 10, 0) }, rod = tipAt(lens.pos, 0);
  Q.update(DT, { rod, lens, care: { ...none, gaveMl: 10 } }); assert.equal(Q.count.by.saline, 1, 'saline run down onto the larynx from above');
  const M = new Patient({ sdf, seed: 2, coughs: 'brisk' }), mouth = { pos: upper.route[2] };
  M.update(DT, { rod: tipAt(mouth.pos, 0), lens: mouth, care: { ...none, gaveMl: 10, dosed: true } }); assert.equal(M.level, 0, 'nothing from the mouth');
});

test('a dose stings, then numbs the part it lands in, and the parts next to it less', () => {
  const P = new Patient({ sdf, seed: 8, coughs: 'none' }), far = tipAt(SPOTS.trachea, 0), step = (care, pos) => P.update(DT, { rod: far, lens: { pos }, care });
  step({ ...none, dosed: true }, SPOTS.cords);
  for (let k = 0; k < 120 * 40; k++) step(none, SPOTS.cords);
  const left = 1 - PATIENT.numbs.value;
  assert.ok(Math.abs(P.feel.larynx - left) < 0.03, `${P.feel.larynx}`); assert.ok(P.feel.trachea < 0.85 && P.feel.trachea > P.feel.larynx); assert.equal(P.feel.right, 1);
  for (let n = 0; n < 2; n++) step({ ...none, dosed: true }, middle('RMB'));
  for (let k = 0; k < 120 * 40; k++) step(none, SPOTS.cords);
  assert.ok(P.feel.right < 0.25 && P.feel.left === 1, 'each lung by itself');
  let set = 0; for (let seed = 1; seed <= 20; seed++) {
    const q = new Patient({ sdf, seed: seed * 104729, coughs: 'usual' }); q.update(DT, { rod: far, lens: { pos: SPOTS.trachea }, care: { ...none, dosed: true } });
    for (let k = 0; k < 60; k++) q.update(DT, { rod: far, lens: { pos: SPOTS.trachea }, care: none });
    set += q.count.bouts;
  }
  assert.equal(set, 0, 'one squirt by itself, in a patient at rest, stays under the level of a cough...');
  let brisk = 0; for (let seed = 1; seed <= 20; seed++) {
    const q = new Patient({ sdf, seed: seed * 104729, coughs: 'brisk' }); q.update(DT, { rod: far, lens: { pos: SPOTS.trachea }, care: { ...none, dosed: true } });
    brisk += q.count.bouts;
  }
  assert.ok(brisk >= 15, `...but sets off a brisk one (${brisk} of 20)`);
});

test('a press gives one dose of 2 mL, 20 mg of the usual 1%; holding it gives no more, and the next needs a second', () => {
  assert.equal(CARE.doseMl.value, 2); assert.deepEqual(STRENGTHS.map(doseMg), [20, 40, 80]);
  assert.ok(DOSE_LIMIT.mgPerKg * DOSE_LIMIT.leanKg > 480 && DOSE_LIMIT.mgPerKg * DOSE_LIMIT.leanKg < 520);
  const ml = (f) => { const t = f.total(); return t.airways + t.distal + t.gone; };
  const c = new LensCare({ sdf: plain.sdf, presetId: 'standard', tipR: 2.4, nearMm: 3, gap: 50, seed: 's' }), lens = { pos: middle('TR'), fwd: airway.byId.TR.dir, up: [0, 1, 0] };
  const run = (s, spray) => { let began = 0; for (let k = 0; k < Math.round(s / DT); k++) { c.update(DT, { spray, lens }); if (c.dosed) began++; } return began; };
  assert.equal(run(2, true), 1, 'held: one'); assert.equal(c.count.doses, 1);
  assert.ok(Math.abs(ml(c.fluid) - 2) < 1e-6, `${ml(c.fluid)} mL in the airway`);
  assert.equal(run(0.1, false) + run(0.1, true), 1); assert.equal(run(0.1, false) + run(0.1, true), 0, 'too soon');
  run(1, false); assert.equal(run(0.1, true), 1); assert.equal(c.count.doses, 3);
  run(1, false); assert.equal(c.count.salineMl, 0, 'not counted as saline...'); assert.ok(Math.abs(c.count.lignocaineMl - 6) < 1e-9, '...but by itself, in mL');
});

test('lignocaine counts as fluid given: with the saline in the tally, and at the strength chosen in the milligrams', () => {
  const at = (lignocaine) => {
    const d = new ReachDrill({ airway: plain.airway, sdf: plain.sdf, scopes, scoring, presetId: 'standard', seed: 'ml-1', autoFinish: false, ...(lignocaine ? { lignocaine } : {}) });
    for (let k = 0; k < 120 * 6; k++) d.tick({ advance: k < 200 ? 0.5 : 0, roll: 0, lever: 0, suction: k > 480 ? 1 : 0, buttons: k === 210 || k === 360 ? BTN.spray : k > 60 && k < 70 ? BTN.flush : 0 });
    const ro = d.readout(), s = d.finish(); return { d, ro, c: s.lensCare, p: s.patient };
  };
  const one = at(), two = at(2), four = at(4);
  assert.ok(Math.abs(one.c.lignocaineMl - 4) < 1e-6 && Math.abs(one.c.salineMl - 2) < 1e-6, JSON.stringify([one.c.lignocaineMl, one.c.salineMl])); assert.ok(Math.abs(one.ro.instilledMl - 6) < 1e-6, 'both');
  assert.deepEqual([one, two, four].map((r) => [r.p.lignocaineMg, r.p.strength, r.ro.lignocaineMg]), [[40, 1, 40], [80, 2, 80], [160, 4, 160]]);
  assert.deepEqual([one, two, four].map((r) => r.d.header.lignocaine), [undefined, 2, 4], 'the usual 1% is not written down');
  assert.equal(two.d.rod.stateHash(), one.d.rod.stateHash()); assert.deepEqual(two.c, one.c, 'the same volume, so the same fluid');
  assert.equal(at(3).p.strength, 1, 'no such strength: 1%');
  const again = rerunReplay(four.d.replay, { buildAirway: () => plain, scopes, scoring }).drill; assert.deepEqual(again.summary.patient, four.p);
});

test('a cough carries fluid up the airway, loses none of it on the way, and clears some past the top', () => {
  const f = new AirwayFluid(plain.sdf, () => 0.5), at = f.at(middle('RMB')), h = () => { let s = 0, m = 0; for (let i = 0; i < f.v.length; i++) { m += f.v[i]; s += f.v[i] * f.grid.cells[i].c[2]; } return s / m; };
  f.add(at, 6);
  const all = () => { const t = f.total(); return t.airways + t.distal + t.gone; }, had = all(), low = h();
  for (let k = 0; k < 40; k++) f.blow(1, DT);
  assert.ok(Math.abs(all() - had) < 1e-6, `${had} to ${all()}`); assert.ok(h() > low + 3, 'higher up');
  for (let k = 0; k < 400; k++) f.blow(1, DT);
  assert.ok(f.coughed > 0 && Math.abs(all() - had) < 1e-6);
});

test('a run with touches, coughs and doses plays back the same, and says what set them off', () => {
  const d = new ReachDrill({ airway: plain.airway, sdf: plain.sdf, scopes, scoring, presetId: 'standard', seed: 'cough-1', coughs: 'brisk', autoFinish: false });
  for (let k = 0; k < 120 * 12; k++) d.tick({ advance: k < 500 ? 1 : 0, roll: 0, lever: k > 200 && k < 700 ? 0.8 : 0, suction: k > 900 ? 1 : 0, buttons: k % 400 === 50 ? BTN.spray : 0 });
  const s = d.finish().patient;
  assert.equal(d.header.coughs, 'brisk'); assert.ok(s.coughs >= 1 && s.doses === 4 && s.lignocaineMg === 80, JSON.stringify(s));
  assert.equal(s.by.touch + s.by.lignocaine + s.by.saline, s.bouts);
  const again = rerunReplay(d.replay, { buildAirway: () => plain, scopes, scoring }).drill;
  assert.equal(again.rod.stateHash(), d.rod.stateHash()); assert.deepEqual(again.summary.patient, s); assert.deepEqual(again.summary.lensCare, d.summary.lensCare);
  // and nothing of the patient reaches the scope from the trachea on: the same moves without the reflex end in the same place
  const calm = new ReachDrill({ airway: plain.airway, sdf: plain.sdf, scopes, scoring, presetId: 'standard', seed: 'cough-1', autoFinish: false });
  for (let k = 0; k < 120 * 12; k++) calm.tick({ advance: k < 500 ? 1 : 0, roll: 0, lever: k > 200 && k < 700 ? 0.8 : 0, suction: k > 900 ? 1 : 0, buttons: k % 400 === 50 ? BTN.spray : 0 });
  assert.equal(calm.rod.stateHash(), d.rod.stateHash()); assert.equal(calm.header.coughs, undefined); assert.equal(calm.finish().patient.coughs, 0);
});
