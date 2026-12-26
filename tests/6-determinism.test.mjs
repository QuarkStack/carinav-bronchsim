// Test 6, determinism: the same input gives the same state, a recorded replay re-runs to the identical state and
// summary (idle and paused time excluded), and fixed runs still match the golden hashes, which are also what the
// browsers produce (the physics uses only correctly rounded arithmetic).
import test from 'node:test';
import assert from 'node:assert/strict';
import { anatomy, scopes, scoring, readJSON } from './helpers.mjs';
import { ReachDrill, rerunReplay } from '../src/drills/drill-reach.js';
import { readReplay } from '../src/debug/replay.js';
import { randomDriver } from './tools/random-driver.mjs';
import { makeGolden, goldenRun, newDrill } from './tools/make-golden.mjs';

const ctx = { buildAirway: (variants) => anatomy(variants), scopes, scoring };

test('two runs of the same input in one process are identical', () => {
  const run = () => { const d = randomDriver('twice'); return goldenRun(newDrill('standard', 'head', 'twice'), (rod) => d(rod), 1800); };
  assert.deepEqual(run(), run());
});

test('replay round trip: idle and paused ticks are not recorded, and the re-run matches exactly', () => {
  const { airway, sdf } = anatomy();
  const drill = new ReachDrill({ airway, sdf, scopes, scoring, presetId: 'standard', approach: 'head', seed: 'round-trip', autoFinish: false });
  const drive = randomDriver('round-trip');
  const idle = { advance: 0, roll: 0, lever: 0, suction: 0, buttons: 0 };
  for (let k = 0; k < 90; k++) assert.equal(drill.tick(idle), null, 'no physics before the first input');
  assert.equal(drill.phase, 'ready');
  for (let k = 0; k < 900; k++) drill.tick(drive(drill.rod));
  drill.pause();
  const paused = drill.rod.stateHash();
  for (let k = 0; k < 120; k++) assert.equal(drill.tick(drive(drill.rod)), null, 'no physics while paused');
  assert.equal(drill.rod.stateHash(), paused);
  drill.resume();
  for (let k = 0; k < 900; k++) drill.tick(drive(drill.rod));
  const summary = drill.finish();
  assert.equal(drill.ticks, 1800);
  const rp = readReplay(drill.replay);
  assert.equal(rp.header.ticks, 1800);
  assert.equal(rp.header.preset, 'standard');
  assert.equal(rp.header.seed, 'round-trip');
  const again = rerunReplay(drill.replay, ctx);
  assert.equal(again.drill.ticks, 1800);
  assert.equal(again.drill.rod.stateHash(), drill.rod.stateHash(), 'final state differs');
  assert.deepEqual(again.drill.summary, { ...summary }, 'summary differs');
});

test('replay round trip with an anatomy variant and tuning overrides', () => {
  const variants = ['rll.subsuperior'];
  const { airway, sdf } = anatomy(variants);
  const drill = new ReachDrill({ airway, sdf, scopes, scoring, presetId: 'standard', approach: 'front', variants, seed: 'variant',
    overrides: { rigidTipMm: 8, bendingMm: 30 }, autoFinish: false });
  const drive = randomDriver('variant');
  for (let k = 0; k < 1200; k++) drill.tick(drive(drill.rod));
  drill.finish();
  assert.equal(drill.preset.bending_section_mm.basis, 'tuning');
  const again = rerunReplay(drill.replay, ctx);
  assert.deepEqual(again.header.variants, variants);
  assert.deepEqual({ ...again.header.overrides, oxygen: undefined }, { rigidTipMm: 8, bendingMm: 30, oxygen: undefined }); // (the oxygen numbers are always written down: 44-oxygen)
  assert.equal(again.drill.rod.bendLen, 30);
  assert.equal(again.drill.rod.stateHash(), drill.rod.stateHash());
});

test('golden runs: hashes, tip positions and scores match the fixture (same values as Chrome)', (t) => {
  const want = readJSON('tests/fixtures/golden.json');
  const got = makeGolden();
  for (const k of Object.keys(want.scripted)) t.diagnostic(`${k}: ${got.scripted[k].final} after ${got.scripted[k].ticks} ticks`);
  assert.deepEqual(got.random, want.random, 'random-input runs changed: if the physics changed on purpose, re-run tests/tools/make-golden.mjs');
  assert.deepEqual(got.scripted, want.scripted, 'scripted runs changed: if the physics changed on purpose, re-run tests/tools/make-golden.mjs');
});
