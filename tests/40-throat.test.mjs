// A relaxed throat (milestone 4 step 1c): how far the tongue and the epiglottis fall back, that the back wall and the larynx
// stay, that what is drawn is what is felt, how it rests on the scope, and that a run plays back the same.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anatomy, scopes, scoring } from './helpers.mjs';
import { FALLS } from '../src/anatomy/upper.js';
import { landmarksOf } from '../src/anatomy/landmarks.js';
import { buildAirwayMesh } from '../src/anatomy/mesh.js';
import { Patient } from '../src/scope/patient.js';
import { RelaxedThroat, THROAT } from '../src/scope/throat.js';
import { ReachDrill, rerunReplay } from '../src/drills/drill-reach.js';
import { BTN } from '../src/input/control-frame.js';

const DT = 1 / 120;
const { airway, sdf, upper: U } = anatomy([], { upper: true });
const v = (k) => THROAT[k].value;
let u = 0.37; const rand = () => { u = (u * 997.13 + 0.317) % 1; return u; };
const somewhere = () => U.W(14 + 52 * rand(), -20 + 42 * rand(), -18 + 36 * rand());
/** From the front of the throat to its back wall in the midline, at a height (mm). */
const depth = (a, fall) => { U.fall = fall; let back = null, front = null; for (let p = 22; p >= -30 && front === null; p -= 0.02) { const open = U.phi(U.W(a, p, 0), null) < 0; if (open && back === null) back = p; else if (!open && back !== null) front = p; } U.fall = 0; return back === null || front === null ? 0 : back - front; };

test('awake, the throat is just as it was, to the last digit', () => {
  const g = [0, 0, 0], h = [0, 0, 0]; U.fall = 0;
  for (let k = 0; k < 4000; k++) { const p = somewhere(); assert.equal(U.phi(p, g), U._rest(p, h)); assert.deepEqual(g, h); }
});

test('it falls back between the larynx and the mouth: the front of it moves, the back wall and the larynx stay', () => {
  const at = (a, fall) => { U.fall = fall; let open = null, front = null, back = null; for (let p = 22; p >= -30; p -= 0.02) { const o = U.phi(U.W(a, p, 0), null) < 0; if (o && back === null) back = p; if (!o && back !== null) { front = p; break; } } U.fall = 0; return [front, back, open]; };
  for (const a of [46, 40, 34]) { const [f0, b0] = at(a, 0), [f1, b1] = at(a, 9); assert.ok(Math.abs(f1 - f0 - 9 * U.sag(a)) < 0.1, `front at ${a}: ${f0} to ${f1}`); assert.ok(Math.abs(b1 - b0) < 0.1, `back at ${a}: ${b0} to ${b1}`); }
  for (const a of [FALLS[0] - 2, 5, 0, FALLS[3] + 1]) assert.equal(U.sag(a), 0);
  const p = U.W(6, 4, 1); U.fall = 0; const was = U.phi(p, null); U.fall = 15; assert.equal(U.phi(p, null), was, 'the larynx'); U.fall = 0;
});

test('and by as much as measured: about half the depth is left behind the epiglottis, four fifths with a jaw thrust', () => {
  const tip = 39, awake = depth(tip, 0), relaxed = depth(tip, v('relaxed')) / awake, jaw = depth(tip, v('jaw')) / awake, breath = depth(tip, v('relaxed') + v('breath'));
  assert.ok(Math.abs(relaxed - 5.4 / 11.6) < 0.03, `${(100 * relaxed).toFixed(0)}% relaxed (47% measured)`); assert.ok(Math.abs(jaw - 9.3 / 11.6) < 0.03, `${(100 * jaw).toFixed(0)}% with a jaw thrust (80%)`);
  assert.ok(breath < 4, `${breath.toFixed(1)} mm left in a breath in`);
});

test('the field stays as fit to press against as awake: as seldom too steep, or with its slope pointing another way', () => {
  const awake = {};
  for (const fall of [0, 3.4, 9, 16]) {
    U.fall = fall; u = 0.37; const g = [0, 0, 0]; let n = 0, steep = 0, off = 0;
    for (let k = 0; k < 6000; k++) {
      const p = somewhere(), d = U.phi(p, g); if (d > 0.5 || d < -3) continue; n++;
      const s = [0, 1, 2].map((j) => { const a = [...p], b = [...p]; a[j] += 1e-3; b[j] -= 1e-3; return (U.phi(a, null) - U.phi(b, null)) / 2e-3; }), l = Math.hypot(...s);
      if (l > 1.4) steep++; if (s.reduce((q, x, j) => q + x * g[j], 0) < 0.9 * l) off++;
    }
    if (!fall) Object.assign(awake, { steep: steep / n, off: off / n });
    assert.ok(n > 800 && steep / n < awake.steep + 0.02 && off / n < awake.off + 0.02, `fallen ${fall}: ${steep} steep, ${off} off, of ${n}; awake ${JSON.stringify(awake)}`);
  }
  U.fall = 0;
});

test('the drawn wall is the wall that is felt: the front moves with it, and a copy of the back wall stays', () => {
  U.fall = 0;
  const m = buildAirwayMesh(sdf, { cell: 1, split: true }), n = m.aTis.length, at = (i) => [m.position[3 * i], m.position[3 * i + 1], m.position[3 * i + 2]], g = [0, 0, 0];
  let copies = 0, fronts = 0; const off = { copies: [], fronts: [] };
  for (let i = 0; i < n; i++) {
    const p = at(i), a = U.height(p);
    if (m.aBranch[i] === -2) { copies++; off.copies.push(Math.abs(U.backWall(p, g))); continue; }
    if (m.aTis[i] < 0.99 || a < FALLS[1] || a > FALLS[2]) continue;
    U.phi(p, g); if (U.back(g) > -0.5) continue; // (only what faces backwards: the tongue and the epiglottis)
    const q = p.map((x, j) => x + U.Pv[j] * 9 * U.sag(a)); U.fall = 9; const d = U.phi(q, null), wall = U.backWall(q, g); U.fall = 0;
    fronts++; off.fronts.push(wall > -0.5 ? 0 : Math.abs(d)); // (unless it has met the back wall)
  }
  const most = (l) => l.sort((x, y) => x - y)[Math.floor(0.99 * l.length)];
  assert.ok(copies > 1000 && fronts > 300, `${copies} copies, ${fronts} in front`);
  assert.ok(most(off.copies) < 0.36 && most(off.fronts) < 0.3, JSON.stringify([most(off.copies), most(off.fronts)]));
});

test('landmarks go back with what they lie on', () => {
  U.fall = 0; const L = landmarksOf(sdf);
  const where = () => Object.fromEntries(L.map((m) => [m.id, [...m.centre]])), was = where();
  U.fall = 10; landmarksOf(sdf); const now = Object.fromEntries(landmarksOf(sdf).map((m) => [m.id, [...m.centre]])); U.fall = 0;
  const moved = L.map((m) => [m.id, Math.hypot(...now[m.id].map((x, j) => x - was[m.id][j]))]);
  assert.ok(moved.some(([, mm]) => mm > 7) && moved.some(([, mm]) => mm < 0.5), JSON.stringify(moved));
});

const free = { n: 1, x: U.W(100, 0, 0), s: [0], radius: [2.4], contact: [0], dynamic: [1] };
test('it goes with the breath, a jaw thrust lifts it within a second, and it falls again when that stops', () => {
  const P = new Patient({ sdf, seed: 5, coughs: 'none', breathes: true, relaxed: true }), run = (s, jaw) => { let lo = 99, hi = 0; for (let k = 0; k < Math.round(s / DT); k++) { P.update(DT, { rod: free, lens: { pos: U.W(60, 0, 0) }, care: { dosed: false, gaveMl: 0, fluid: { blow() {} } } }, jaw); if (k > 120) { lo = Math.min(lo, U.fall); hi = Math.max(hi, U.fall); } } return [lo, hi]; };
  const [lo, hi] = run(12, false); assert.ok(Math.abs(lo - v('relaxed')) < 0.6 && hi > v('relaxed') + 0.6 * v('breath') && hi < v('relaxed') + 1.2 * v('breath'), `${lo} to ${hi}`);
  const [jl, jh] = run(12, true); assert.ok(Math.abs(jl - v('jaw')) < 0.3 && jh < v('jaw') + 1.2 * v('jawBreath'), `${jl} to ${jh} with a jaw thrust`); assert.equal(P.count.jaw, 1); assert.ok(Math.abs(P.count.jawS - 12) < 0.05);
  run(1.5, false); assert.ok(U.fall > 8);
  new Patient({ sdf, seed: 5, breathes: true }); assert.equal(U.fall, 0, 'and the next patient is awake');
});

test('on the scope it rests: with no more than about 0.3 N, and it gives way when the scope presses harder', () => {
  U.fall = 0; const T = new RelaxedThroat(U), at = (p) => ({ n: 2, x: [...U.W(30, p, 0), ...U.W(46, p, 0)], s: [16, 0], radius: [2.4, 2.4], contact: [0, 0], dynamic: [1, 1] });
  // a stiff straight piece of scope in the middle of the throat, which the tongue comes down on
  const rod = at(6); let most = 0; for (let k = 0; k < 120 * 6; k++) { T.step(DT, rod, 0.5, false); if (k > 240) most = Math.max(most, T._meets(rod).press); }
  const rests = U.fall; assert.ok(rests < v('relaxed') + 0.5 * v('breath') - 1, 'held up'); assert.ok(most > 0.05 && most < 0.36, `presses with ${most.toFixed(2)} N`);
  const lifted = at(3); for (let k = 0; k < 120; k++) T.step(DT, lifted, 0.5, false); assert.ok(U.fall < rests - 2, 'lifted by the scope');
  for (let k = 0; k < 240; k++) T.step(DT, free, 0.5, false); assert.ok(U.fall > rests + 1, 'and down again once it has gone'); U.fall = 0;
});

test('a run in a relaxed throat with the jaw thrust plays back the same', () => {
  const d = new ReachDrill({ airway, sdf, scopes, scoring, presetId: 'standard', start: 'mouth', seed: 'th-1', throat: 'relaxed', autoFinish: false });
  for (let k = 0; k < 120 * 9; k++) d.tick({ advance: k < 700 ? 0.8 : -0.5, roll: 0, lever: k > 250 && k < 900 ? -0.7 : 0, suction: 0, buttons: k > 400 && k < 640 ? BTN.jaw : 0 });
  const s = d.finish().patient, hash = d.rod.stateHash(), fall = U.fall;
  assert.equal(d.header.throat, 'relaxed'); assert.deepEqual([s.throat, s.jaw], ['relaxed', { times: 1, s: 2 }]); assert.equal(d.rod.stats.nanResets, 0);
  const again = rerunReplay(d.replay, { buildAirway: () => ({ airway, sdf }), scopes, scoring }).drill;
  assert.equal(again.rod.stateHash(), hash); assert.equal(U.fall, fall); assert.deepEqual(again.summary.patient, s); U.fall = 0;
});
