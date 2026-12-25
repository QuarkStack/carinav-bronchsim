// Breathing and the heartbeat move the airways (25/12/2026, step 2c, src/anatomy/heave.js): by about as much as was measured, with
// the scope held from outside sliding against them; a run without it is the run it always was, and one with it can be made
// again from its replay. Sources: docs/patient.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anatomy, scopes, scoring } from './helpers.mjs';
import { narrowing } from './tools/narrowing.mjs';
import { randomDriver } from './tools/random-driver.mjs';
import { ReachDrill, rerunReplay } from '../src/drills/drill-reach.js';
import { Autopilot } from '../src/drills/autopilot.js';
import { AirwaySDF } from '../src/anatomy/sdf.js';
import { buildAirwayMesh } from '../src/anatomy/mesh.js';
import { BREATH, BEATS, HEAVE, heaveAt, still } from '../src/anatomy/heave.js';
import { Patient, PATIENT, MOVES } from '../src/scope/patient.js';
import { readReplay } from '../src/debug/replay.js';

const DT = 1 / 120, { airway, sdf } = anatomy();
const hands = (o = {}) => ({ advance: 0, roll: 0, lever: 0, suction: 0, buttons: 0, ...o });
const drill = (o = {}) => new ReachDrill({ airway, sdf, scopes, scoring, presetId: 'standard', seed: 'h-1', autoFinish: false, ...o });
const mid = (id) => { const b = airway.byId[id]; return b.start.map((c, i) => (c + b.end[i]) / 2); };
const at = (h, p) => heaveAt({ ...still(), ...h }, ...p, [0, 0, 0]);
const size = (u) => Math.hypot(...u);
const between = (x, lo, hi, what) => assert.ok(x >= lo && x <= hi, `${what}: ${x.toFixed(2)} mm, not ${lo} to ${hi}`);

test('a quiet breath in takes the airways down by about the published distances, more the lower they lie, and the neck stays still', () => {
  const down = (p) => -at({ breath: 1 }, p)[2];
  between(down([0, 0, 0]), 3, 5, 'carina (4, standard deviation 3)');
  between(size(at({ breath: 1 }, [0, 0, 0])), 3, 6, 'carina, all ways (5, standard deviation 3)');
  between(down(mid('BI')), 4.5, 7, 'intermediate bronchus (nodes below the carina 6, at the hilum 7)');
  for (const id of ['LB9', 'LB10', 'RB9', 'RB10']) between(down(mid(id)), 6, 12, `${id} (lower lobes 9 to 12)`);
  for (const id of ['RB1', 'RB3', 'LB1+2', 'LB3']) between(down(mid(id)), 3, 6, `${id} (between the upper lobe's tumours, 3, and the nodes at the hilum, 7)`);
  assert.equal(size(at({ breath: 1 }, [3, 5, 100])), 0); assert.equal(size(at({ breath: 1 }, [3, 5, 140])), 0);
  for (const b of airway.branches) { const u = at({ breath: 1 }, b.end); assert.ok(u[2] <= 0 && Math.abs(u[0]) < 3.5 && Math.abs(u[1]) < 3.5 && size(u) < 15, `${b.id} ${u}`); }
});

test('a heartbeat moves what lies next to the heart and the aorta by 1 to 3 mm, the left more than the right, and little of the rest', () => {
  const beat = (id) => Math.max(size(at({ heart: 1 }, mid(id))), size(at({ vessels: 1 }, mid(id))));
  for (const id of ['LMB', 'LING', 'LB4', 'LB5', 'LB8']) between(beat(id), 0.7, 3, id);
  for (const id of ['RB1', 'RB2', 'RB6', 'LB1+2']) between(beat(id), 0, 1, id);
  const mean = (left) => { const all = airway.branches.filter((b) => b.slot && (b.id[0] === 'L') === left).map((b) => beat(b.id)); return all.reduce((a, b) => a + b, 0) / all.length; };
  assert.ok(mean(true) > 1.3 * mean(false), `left ${mean(true)}, right ${mean(false)}`);
  between(mean(true), 0.5, 1.6, 'left segments (1.2)'); between(mean(false), 0.05, 1, 'right segments (0.65)');
});

test('it folds nowhere: two places next to each other never swap', () => {
  const h = { breath: 1, vessels: 1, heart: 1 };
  for (const b of airway.branches) for (let axis = 0; axis < 3; axis++) {
    const p = mid(b.id), q = p.slice(); q[axis] += 1;
    const a = at(h, p), c = at(h, q);
    assert.ok(Math.hypot(...a.map((x, i) => c[i] - x)) < 0.2, `${b.id}: a stretch of less than a fifth`);
  }
});

test('the picture moves by the same numbers', () => {
  // the shader's own text, worked out here
  const js = HEAVE.slice(HEAVE.indexOf('float s ='), HEAVE.lastIndexOf('return'));
  const V = (x, y, z) => [x, y, z], dot = (a, b) => a.reduce((s, c, i) => s + c * b[i], 0);
  const h = { breath: 0.7, vessels: 0.4, heart: 0.9 };
  for (const b of airway.branches) {
    const p = mid(b.id), s = Math.min(1.2, Math.max(0, (Number(/clamp\(\(([\d.]+)/.exec(js)[1]) - p[2]) / Number(/p\.z\) \/ ([\d.]+)/.exec(js)[1])));
    const [, low, more, bx, by, bz] = /uHeave\.x \* s \* \(([\d.]+) \+ ([\d.]+) \* s\) \* vec3\((-?[\d.]+) \* p\.x, (-?[\d.]+), (-?[\d.]+)\)/.exec(js).map(Number);
    const k = h.breath * s * (low + more * s), u = V(k * bx * p[0], k * by, k * bz);
    let places = 0;
    for (const m of js.matchAll(/d = p - vec3\((.+?)\); q = max\(0\.0, 1\.0 - dot\(d, d\) \/ ([\d.]+)\); u \+= q \* q \* uHeave\.([yz]) \* vec3\((.+?)\);/g)) {
      const c = m[1].split(', ').map(Number), d = p.map((x, i) => x - c[i]), q = Math.max(0, 1 - dot(d, d) / Number(m[2])), by = m[4].split(', ').map(Number);
      by.forEach((x, i) => { u[i] += q * q * (m[3] === 'y' ? h.vessels : h.heart) * x; }); places++;
    }
    assert.equal(places, BEATS.length);
    at(h, p).forEach((x, i) => assert.ok(Math.abs(x - u[i]) < 1e-9, `${b.id}: ${x} and ${u[i]}`));
  }
  assert.equal(BREATH.length, 3);
});

test('each breath goes in and out once, about 78 beats a minute, half as much when small and nothing when off', () => {
  const scope = { rod: { n: 0, s: [], x: [], contact: [], radius: [] }, lens: { pos: [0, 0, 60] }, care: { dosed: false, gaveMl: 0, fluid: { blow() {} }, coughedOn() {} } };
  const run = (moves, coughs = 'none') => {
    const p = new Patient({ sdf, seed: 5, coughs, moves }), out = { breath: [], heart: [], beats: 0 };
    for (let k = 0; k < 60 / DT; k++) { p.update(DT, scope); if (p.heave) { out.breath.push(p.heave.breath); out.heart.push(p.heave.heart); } }
    out.beats = p.beats; return out;
  };
  const full = run('usual'), half = run('small');
  assert.equal(run('none').beats, null);
  assert.deepEqual(MOVES, ['none', 'small', 'usual']);
  let breaths = 0; for (let i = 1; i < full.breath.length; i++) if (full.breath[i - 1] < 0.5 && full.breath[i] >= 0.5) breaths++;
  between(breaths, 13, 18, 'breaths a minute'); between(full.beats, 74, 82, 'beats a minute');
  between(Math.max(...full.breath), 0.9, 1.2, 'full'); between(Math.min(...full.breath), -0.01, 0.05, 'empty');
  full.breath.forEach((x, i) => assert.ok(Math.abs(x / 2 - half.breath[i]) < 1e-9));
  for (const x of full.heart) assert.ok(x >= -1e-9 && x <= 1 + 1e-9);
  assert.ok(full.breath.every((x, i) => !i || Math.abs(x - full.breath[i - 1]) < 0.034), 'no jump from one tick to the next');
});

test('the airways narrow a little with a quiet breath out, far less than in a cough', () => {
  const lost = narrowing(airway, buildAirwayMesh(new AirwaySDF(airway, { membraneEase: 6 }), { cell: 0.5, split: true })), [press, empty] = PATIENT.narrows.value;
  for (const id of ['TR', 'RMB', 'LMB', 'BI']) { const x = lost(airway.byId[id], press, empty); assert.ok(x > 5 && x < 20, `${id} ${x.toFixed(1)}%`); }
  for (const id of ['RB9', 'LB10']) { const x = lost(airway.byId[id], press, empty); assert.ok(x > 1 && x < 10, `${id} ${x.toFixed(1)}%`); }
});

test('the tip, held still, slides along the airway with the breath, while in the room it stays; with nothing moving it does not', () => {
  const slides = (moves) => {
    const d = drill({ moves });
    for (let k = 0; k < 120 * 3; k++) d.tick(hands({ advance: 0.55 })); // into the lower trachea
    for (let k = 0; k < 120; k++) d.tick(hands());
    const z = [], room = [];
    for (let k = 0; k < 120 * 8; k++) { d.tick(hands()); const p = d.rod.tipPos(); z.push(p[2]); room.push(p[2] + (d.patient.heave ? heaveAt(d.patient.heave, ...p, [0, 0, 0])[2] : 0)); }
    const span = (a) => Math.max(...a) - Math.min(...a);
    return { lung: span(z), room: span(room), expect: Math.abs(at({ breath: 1 }, d.rod.tipPos())[2]), z: d.rod.tipPos()[2] };
  };
  const off = slides('none'), on = slides('usual'), half = slides('small');
  assert.ok(off.lung < 0.1, `${off.lung}`);
  assert.ok(on.expect > 1 && Math.abs(on.lung - on.expect) < 0.35 * on.expect, JSON.stringify(on));
  assert.ok(on.room < 0.5 * on.lung, JSON.stringify(on));
  between(half.lung / on.lung, 0.35, 0.65, 'half');
});

test('every scope gets to where it can with the airways moving, and a touch that the lung brings to a scope held still is not counted', () => {
  for (const [presetId, seg] of [['standard', 'RB10'], ['standard', 'LB1+2'], ['ultrathin', 'LB7+8'], ['therapeutic', 'RB9']]) {
    const d = drill({ presetId, moves: 'usual' }), p = new Autopilot(airway, airway.orifices[seg].branch), sc = d.scorer;
    let last;
    while (d.ticks < 120 * 40 && !sc.slots[seg].entered) { last = p.frame(d.rod, sdf.locate(d.rod.tipPos())); d.tick(last); }
    assert.ok(sc.slots[seg].entered, `${presetId} into ${seg}`);
    for (let k = 0; k < 120; k++) d.tick(hands({ roll: last.roll, lever: last.lever }));
    const was = [sc.contact.count, sc.carina.count, sc.excess.count];
    for (let k = 0; k < 120 * 8; k++) d.tick(hands({ roll: last.roll, lever: last.lever }));
    assert.deepEqual([sc.contact.count, sc.carina.count, sc.excess.count], was, `${presetId} held in ${seg}`);
    assert.equal(d.rod.stats.nanResets, 0);
  }
});

test('with it off a run is the one it always was; with it on, coughs and all, its replay makes the same run again', () => {
  const run = (o) => { const d = drill(o), next = randomDriver('heave'); for (let k = 0; k < 120 * 15; k++) d.tick({ suction: 0, buttons: 0, ...next(d.rod) }); d.finish(); return d; };
  const old = run({}), off = run({ moves: 'none' }), on = run({ moves: 'usual', coughs: 'brisk', secretions: 'mixed' });
  assert.equal(off.rod.stateHash(), old.rod.stateHash());
  assert.equal(readReplay(off.replay).header.moves ?? 'none', 'none');
  assert.notEqual(on.rod.stateHash(), old.rod.stateHash());
  assert.equal(readReplay(on.replay).header.moves, 'usual');
  const again = rerunReplay(on.replay, { buildAirway: (v) => anatomy(v), scopes, scoring }).drill;
  assert.equal(again.rod.stateHash(), on.rod.stateHash());
  assert.deepEqual(again.summary, on.summary);
});
