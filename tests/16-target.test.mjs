// Milestone 3 part 2b: the target drill (reach each named segment in turn) and the standard-order flag.
import test from 'node:test';
import assert from 'node:assert/strict';
import { anatomy, scopes, scoring } from './helpers.mjs';
import { ReachDrill, rerunReplay, WRONG_TURN_MM } from '../src/drills/drill-reach.js';
import { Autopilot } from '../src/drills/autopilot.js';
import { standardOrder, ORDER_GROUPS } from '../src/drills/scoring.js';
import { SLOTS } from '../src/anatomy/tree.js';

test('standard order: one lung at a time, upper, middle or lingula, superior, basal; either lung first', () => {
  assert.deepEqual([...ORDER_GROUPS.R.flat(), ...ORDER_GROUPS.L.flat()].sort(), SLOTS.slice().sort(), 'the groups cover the 18 slots');
  const right = ['RB1', 'RB2', 'RB3', 'RB4', 'RB5', 'RB6', 'RB7', 'RB8', 'RB9', 'RB10'];
  const left = ['LB1+2', 'LB3', 'LB4', 'LB5', 'LB6', 'LB7+8', 'LB9', 'LB10'];
  assert.equal(standardOrder([...right, ...left]).standard, true);
  assert.equal(standardOrder([...left, ...right]).standard, true, 'either lung first when none was planned');
  assert.equal(standardOrder(['RB3', 'RB1', 'RB2', 'RB5', 'RB4']).standard, true, 'any order within a group');
  const r6 = standardOrder(['RB1', 'RB2', 'RB3', 'RB6', 'RB4', 'RB5']);
  assert.equal(r6.standard, false);
  assert.deepEqual(r6.issues, ['RB4 after the superior segment (RB6)', 'RB5 after the superior segment (RB6)']);
  const back = standardOrder(['RB1', 'RB2', 'LB1+2', 'LB3', 'RB3']);
  assert.equal(back.standard, false);
  assert.match(back.issues[0], /went back to the right lung for RB3/);
  const planned = standardOrder([...left, ...right], 'R');
  assert.equal(planned.standard, false);
  assert.match(planned.issues[0], /started in the left lung, not the right as planned/);
  assert.equal(standardOrder([]).standard, null);
});

/** Autopilot towards `slot` until the drill has run `maxS` seconds or finished. */
function drive(targets, slot, maxS = 30) {
  const { airway, sdf } = anatomy();
  const drill = new ReachDrill({ airway, sdf, scopes, scoring, presetId: 'standard', drill: 'target', targets, mode: 'training' });
  const pilot = new Autopilot(airway, airway.orifices[slot].branch);
  while (drill.phase !== 'finished' && drill.ticks < maxS * drill.stepHz) drill.tick(pilot.frame(drill.rod, sdf.locate(drill.rod.tipPos())));
  return { drill, airway, sdf };
}

test('target drill: reaching the last target finishes the run, also in training; the replay gives the same result', () => {
  const { drill, airway, sdf } = drive(['RB6'], 'RB6');
  assert.equal(drill.header.drill, 'target');
  assert.deepEqual(drill.header.targets, ['RB6']);
  assert.equal(drill.phase, 'finished', 'the run ends when the last target is reached');
  const t = drill.summary.targets;
  assert.equal(t.allReached, true);
  assert.equal(t.reached.length, 1);
  assert.equal(t.reached[0].slot, 'RB6');
  assert.ok(t.reached[0].s > 2 && t.reached[0].s < 20, `time to RB6 ${t.reached[0].s} s`);
  assert.deepEqual(t.reached[0].wrong, []);
  assert.ok(t.reached[0].maxN >= 0);
  assert.equal(drill.summary.standardOrder, undefined, 'the target drill has no inspection order');
  const again = rerunReplay(drill.replay, { buildAirway: () => ({ airway, sdf }), scopes, scoring }).drill;
  assert.deepEqual(again.summary.targets, t);
});

test('target drill: another segment entered 3 mm or more is a wrong turn with its depth; an unreached target is not counted', () => {
  const { drill } = drive(['RB1', 'RB6'], 'RB6', 14);
  assert.equal(drill.target, 'RB1', 'still looking for RB1');
  assert.equal(WRONG_TURN_MM, 3);
  assert.deepEqual(drill.targets.cur.wrong.map((w) => w.slot), ['RB6']);
  assert.ok(drill.targets.cur.wrong[0].mm >= 3, `went ${drill.targets.cur.wrong[0].mm} mm into RB6`);
  const s = drill.finish();
  assert.equal(s.targets.allReached, false);
  assert.deepEqual(s.targets.reached, []);
});

test('the reach and naming drills carry the standard-order flag in their summary', () => {
  const { airway, sdf } = anatomy();
  const d = new ReachDrill({ airway, sdf, scopes, scoring, presetId: 'standard', drill: 'name-as-you-go', sideFirst: 'L' });
  for (let k = 0; k < 60; k++) d.tick({ advance: 0.5, roll: 0, lever: 0, suction: 0, buttons: 0 });
  const s = d.finish();
  assert.deepEqual(s.standardOrder, { standard: null, firstSide: null, issues: [] }, 'nothing entered yet');
  const bad = new ReachDrill({ airway, sdf, scopes, scoring, presetId: 'standard', drill: 'target', targets: ['XX', 'RB2'] });
  assert.deepEqual(bad.targets.list, ['RB2'], 'unknown slots are dropped');
});

test('target drill: a tip just inside another mouth (under 3 mm) is not a wrong turn', () => {
  const { airway, sdf } = anatomy();
  const d = new ReachDrill({ airway, sdf, scopes, scoring, presetId: 'standard', drill: 'target', targets: ['RB1'] });
  d.tick({ advance: 0.5, roll: 0, lever: 0, suction: 0, buttons: 0 });
  // feed the target logic a slot state directly: RB6 at 2.5 mm, then 4.2 mm, then out
  const st = d.scorer.slots.RB6;
  st.depth = 2.5; d._targetTick();
  assert.deepEqual(d.targets.cur.wrong, []);
  st.depth = 3.4; d._targetTick(); st.depth = 4.2; d._targetTick(); st.depth = 3.0; d._targetTick();
  assert.deepEqual(d.targets.cur.wrong, [{ slot: 'RB6', mm: 4.2 }], 'one wrong turn, the deepest point kept');
  st.depth = 0; d._targetTick(); st.depth = 3.5; d._targetTick();
  assert.equal(d.targets.cur.wrong.length, 2, 'going back in after leaving is another');
});

test('backing out of the target just reached is not a wrong turn for the next one; going back in later is', () => {
  // _targetTick on a stand-in drill: a scorer with per-slot depth, as in the 21/12 LB9 -> RB8 replay
  const slots = Object.fromEntries(SLOTS.map((s) => [s, { inside: false, depth: 0 }]));
  const d = { targets: { list: ['LB9', 'RB8'], i: 0, cur: { t0: 0, wrong: [], maxN: 0 }, done: [], inside: {}, ex: {}, doneS: null },
    scorer: { t: 0, startT: 0, slots }, rod: { tipFrontal: 0 } };
  const tick = (lb9, t) => { slots.LB9.depth = lb9; slots.LB9.inside = lb9 >= 1; d.scorer.t = t; ReachDrill.prototype._targetTick.call(d); };
  tick(1.2, 1); // LB9 reached
  assert.equal(d.targets.i, 1);
  tick(3.5, 2); tick(2, 3); tick(0, 4); // carried on 3.5 mm in, then backed out
  assert.deepEqual(d.targets.cur.wrong, [], 'not a wrong turn');
  tick(1.5, 5); tick(4, 6); tick(0, 7); // went back into LB9 later
  assert.equal(d.targets.cur.wrong.length, 1);
  assert.equal(d.targets.cur.wrong[0].slot, 'LB9');
});
