// Milestone 3 part 2b, second round: the lost-scope start (the scope begins deep in the tree, unscored).
import test from 'node:test';
import assert from 'node:assert/strict';
import { anatomy, scopes, scoring } from './helpers.mjs';
import { ReachDrill, rerunReplay, LOST_STARTS, LOST_NAMES, LOST_SKIP } from '../src/drills/drill-reach.js';

test('lost starts: every airway exists in the reference tree and has a name', () => {
  const { airway } = anatomy();
  for (const id of LOST_STARTS) {
    assert.ok(airway.byId[id], id);
    assert.ok((airway.byId[id].children || []).length >= 2, `${id} ends at a carina`);
    assert.ok(LOST_NAMES[id], id);
  }
  assert.deepEqual(LOST_SKIP.therapeutic, ['LUL', 'LUL-UD', 'LING']);
});

test('lost start: the scope is placed in a side branch, a straight one and the lingula, unrecorded and unscored', () => {
  const { airway, sdf } = anatomy();
  for (const id of ['RUL', 'BI', 'LING']) {
    const d = new ReachDrill({ airway, sdf, scopes, scoring, presetId: 'standard', drill: 'name-as-you-go', lostStart: id });
    assert.equal(d.lost.placed, true, `${id}: ended in ${d.lost.at}`);
    assert.equal(sdf.locate(d.rod.tipPos()).branch.id, id);
    assert.equal(d.header.lostStart, id);
    assert.equal(d.ticks, 0, 'nothing recorded before the first move');
    assert.equal(d.phase, 'ready');
    assert.ok(Math.abs(d.lost.lever) <= 1 && Number.isFinite(d.lost.roll));
    for (let k = 0; k < 30; k++) d.tick({ advance: 0, roll: d.lost.roll, lever: d.lost.lever + 0.05, suction: 0, buttons: 0 });
    const s = d.finish();
    assert.equal(s.lostStart.branch, id);
    assert.deepEqual(s.order, [], 'the placement entered no segment for the trainee');
  }
});

test('lost start: a replay re-runs the placement and lands in the same state', () => {
  const { airway, sdf } = anatomy();
  const d = new ReachDrill({ airway, sdf, scopes, scoring, presetId: 'standard', drill: 'target', targets: ['RB2'], lostStart: 'RML' });
  for (let k = 0; k < 120; k++) d.tick({ advance: -0.3, roll: d.lost.roll, lever: d.lost.lever, suction: 0, buttons: 0 });
  d.finish();
  const again = rerunReplay(d.replay, { buildAirway: () => ({ airway, sdf }), scopes, scoring }).drill;
  assert.deepEqual(again.lost, d.lost);
  assert.equal(again.rod.stateHash(), d.rod.stateHash());
});
