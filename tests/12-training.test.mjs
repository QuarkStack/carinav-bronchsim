// Test 12, training mode (M3 part 1): a training run never finishes by itself but notes when the drill was
// complete, practice still finishes, both keep a thinned tip trace, the mode and the aids the page reports travel
// with the summary and the replay, and the outside view and results map name the right patient directions.
import test from 'node:test';
import assert from 'node:assert/strict';
import { anatomy, scopes, scoring } from './helpers.mjs';
import { ReachDrill, rerunReplay, PATH_EVERY } from '../src/drills/drill-reach.js';
import { readReplay } from '../src/debug/replay.js';
import { orientLabels, slotStatus } from '../src/render/results-map.js';
import { SLOTS } from '../src/anatomy/tree.js';
import { BTN } from '../src/input/control-frame.js';
import { defaultSettings, mapButtons, RESERVED_KEYS, bindKey, mergeSettings } from '../src/input/settings.js';

const ctx = { buildAirway: (variants) => anatomy(variants), scopes, scoring };
const newDrill = (mode, extra = {}) => { const { airway, sdf } = anatomy(); return new ReachDrill({ airway, sdf, scopes, scoring, presetId: 'standard', approach: 'head', seed: 'training', mode, ...extra }); };
const push = { advance: 0.4, roll: 0, lever: 0, suction: 0, buttons: 0 };

/** Mark every available segment entered, as if the trainee had been round them all (the tip is still in the trachea). */
const enterAll = (d) => { for (const s of d.scorer.available) d.scorer.slots[s].entered = true; };

test('training does not finish when all segments are entered and the tip is in the trachea; it notes the time', () => {
  const d = newDrill('training');
  assert.equal(d.mode, 'training');
  assert.equal(d.autoFinish, false);
  for (let k = 0; k < 24; k++) d.tick(push);
  assert.equal(d.completeS, null);
  enterAll(d);
  d.tick(push);
  assert.equal(d.phase, 'running', 'still running');
  assert.ok(d.completeS > 0 && d.completeS < 1, `complete at ${d.completeS} s`);
  const at = d.completeS;
  for (let k = 0; k < 12; k++) d.tick(push);
  assert.equal(d.completeS, at, 'the first time is kept');
  const s = d.finish({ aidUse: { labels: { s: 3.2, on: 1 } } });
  assert.equal(s.mode, 'training');
  assert.equal(s.completeS, at);
  assert.deepEqual(s.aidUse, { labels: { s: 3.2, on: 1 } });
});

test('practice still finishes by itself, and old callers default to practice', () => {
  for (const mode of ['practice', undefined, 'nonsense']) {
    const d = newDrill(mode);
    assert.equal(d.mode, 'practice');
    assert.equal(d.autoFinish, true);
    d.tick(push);
    enterAll(d);
    d.tick(push);
    assert.equal(d.phase, 'finished');
    assert.ok(d.summary.completeS > 0);
  }
  assert.equal(newDrill('training', { autoFinish: true }).autoFinish, true, 'an explicit autoFinish wins');
});

test('the tip trace has one point every PATH_EVERY running ticks, plus the last position', () => {
  const d = newDrill('training');
  for (let k = 0; k < 30; k++) d.tick({ ...push, advance: 0 }); // idle: not running, nothing traced
  assert.equal(d.path.length, 0);
  const n = 5 * PATH_EVERY + 7;
  for (let k = 0; k < n; k++) d.tick(push);
  assert.equal(d.path.length / 3, Math.ceil(n / PATH_EVERY));
  d.finish();
  assert.equal(d.path.length / 3, Math.ceil(n / PATH_EVERY) + 1);
  const t = d.rod.tipPos();
  const last = d.path.slice(-3);
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(last[i] - t[i]) <= 0.05 + 1e-9);
});

test('the mode is in the replay header, and a re-run keeps it and the same trace', () => {
  const d = newDrill('training');
  for (let k = 0; k < 300; k++) d.tick({ ...push, lever: k > 150 ? 0.5 : 0 });
  d.finish({ aidUse: {} });
  const rp = readReplay(d.replay);
  assert.equal(rp.header.mode, 'training');
  assert.equal(rp.header.summary.mode, 'training');
  const again = rerunReplay(d.replay, ctx).drill;
  assert.equal(again.mode, 'training');
  assert.equal(again.summary.mode, 'training');
  assert.deepEqual(again.path, d.path);
  assert.equal(again.rod.stateHash(), d.rod.stateHash());
});

test('segment status for the results: entered, seen only, missed, absent', () => {
  const st = slotStatus({ entered: ['RB1'], seenSlots: ['RB1', 'RB2'], missing: ['RB7'] }, SLOTS);
  assert.equal(st.RB1, 'entered');
  assert.equal(st.RB2, 'seen');
  assert.equal(st.RB7, 'absent');
  assert.equal(st.LB10, 'missed');
  assert.equal(Object.keys(st).length, 18);
  const d = newDrill('practice');
  d.tick(push);
  assert.ok(Array.isArray(d.finish().seenSlots), 'the summary lists the segments seen');
});

test('outside view letters: anterior view has R on the left; turning 90 degrees shows A and P from the left', () => {
  const deg = Math.PI / 180;
  assert.deepEqual(orientLabels(0), { left: 'R', right: 'L', from: 'A', fromName: 'the front' });
  assert.deepEqual(orientLabels(90 * deg), { left: 'A', right: 'P', from: 'L', fromName: 'the left' });
  assert.deepEqual(orientLabels(180 * deg), { left: 'L', right: 'R', from: 'P', fromName: 'behind' });
  assert.deepEqual(orientLabels(-90 * deg), { left: 'P', right: 'A', from: 'R', fromName: 'the right' });
  // 30 degree steps never land half-way, and the letter is the nearer direction
  assert.deepEqual(orientLabels(30 * deg).right, 'L');
  assert.deepEqual(orientLabels(60 * deg).right, 'P');
});

test('the new aids: T and P are page keys, and controller buttons can be given the clock, tracker and tip position', () => {
  assert.equal(RESERVED_KEYS.KeyT, 'segment tracker');
  assert.equal(RESERVED_KEYS.KeyP, 'tip position');
  const s = defaultSettings();
  assert.equal(bindKey(s, 'labels', 'KeyT').ok, false);
  // a key saved for an action before the page kept it is dropped
  const saved = defaultSettings(); saved.keys.suction = ['KeyP'];
  assert.deepEqual(mergeSettings(saved).keys.suction, []);
  s.buttons.square = 'tracker'; s.buttons.r2 = 'where'; s.buttons.r3 = 'clock';
  const prev = { square: false, r2: false, r3: false }, now = { square: true, r2: true, r3: true };
  const m = mapButtons(s, now, prev, BTN);
  assert.equal(m.pressed & BTN.tracker, BTN.tracker);
  assert.equal(m.pressed & BTN.where, BTN.where);
  assert.equal(m.pressed & BTN.clock, BTN.clock);
  // replays keep the low byte: the aid bits above it never change the recorded physics frames
  const d = newDrill('practice');
  const q = d.tick({ ...push, buttons: BTN.tracker | BTN.where | BTN.fine });
  assert.equal(q.buttons, BTN.fine);
});
