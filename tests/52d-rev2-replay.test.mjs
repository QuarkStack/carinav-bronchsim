// Runs with bleedRev 2 (0.36.1) play again to the same summary and state, and runs without it are what 0.36.0 gave, to the last digit
// (the digests were taken with 0.36.0's own code; both runs take a minute or two, so they have a file to themselves).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { scopes, scoring } from './helpers.mjs';
import { biopsied, airway, sdf } from './tools/bleed-run.mjs';
import { rerunReplay } from '../src/drills/drill-reach.js';

test('a run with bleedRev 2 writes it in its header and plays again the same; one without it is exactly what 0.36.0 gave', () => {
  const [d, run] = biopsied('a', 'always'); run(1); d.act('cold:20'); run(10); d.act('txa:100'); run(10); d.act('adr:100'); run(40); run(0.5, { advance: -1 }); run(5, { suction: 1 }); run(3); d.finish();
  assert.equal(d.header.bleedRev, 2); assert.equal(d.header.cues, true);
  const again = rerunReplay(d.replay, { buildAirway: () => ({ airway, sdf }), scopes, scoring }).drill;
  assert.equal(again.bleedRev, 2); assert.equal(again.rod.stateHash(), d.rod.stateHash()); assert.deepEqual(again.summary.bleed, d.summary.bleed);
  assert.equal(again.bleed.site.spot.cell, d.bleed.site.spot.cell);
  // bleedRev only goes with the cues, and anything else is 1
  const [x] = biopsied('a', 'always', { cues: false }); assert.equal(x.header.bleedRev, undefined); assert.equal(x.bleed.site.spot, null);
  const [y] = biopsied('a', 'always', { bleedRev: undefined }); assert.equal(y.header.bleedRev, undefined); assert.equal(y.bleed.site.spot, null); assert.equal(y.bleed.site.rev, 1);
  // 0.36.0's own runs (their digests taken with that version's code): the same numbers to the last digit
  const digest = (o, play) => {
    const [z, go] = biopsied(o.seed, o.mode, { bleedRev: undefined, ...o.o }); play(z, go); z.finish();
    return crypto.createHash('md5').update(JSON.stringify([z.summary.bleed, z.summary.patient, z.summary.lensCare, z.rod.stateHash()])).digest('hex');
  };
  assert.equal(digest({ seed: 'a', mode: 'higher' }, (z, go) => { go(1); z.act('cold:10'); go(20); z.act('txa:100'); go(20); z.act('adr:100'); go(60); go(0.5, { advance: -1 }); go(3, { suction: 1 }); go(8); }), '8c96c0ab6ced524455f84c479aea29da');
  assert.equal(digest({ seed: 'a', mode: 'always', o: { moves: 'usual', overrides: { motion: { breath: 0.75 } } } }, (z, go) => { go(1); z.act('cold:20'); go(10); z.act('txa:100'); go(10); z.act('adr:100'); go(40); go(0.5, { advance: -1 }); go(10); }), 'c5c3d999ac5298021d3c67afa2f947de');
});

