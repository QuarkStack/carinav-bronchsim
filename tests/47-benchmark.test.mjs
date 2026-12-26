// Test 47, the speed test's run (src/drills/benchmark.js): the same every time, and as heavy to draw as it is meant to be.
import test from 'node:test';
import assert from 'node:assert/strict';
import { anatomy, scopes, scoring } from './helpers.mjs';
import { BenchRun, BENCH } from '../src/drills/benchmark.js';

test('the run is the same each time, and has mucus, saline and suction in what is counted', () => {
  const { airway, sdf } = anatomy(), make = () => new BenchRun({ airway, sdf, scopes, scoring });
  const a = make(), d = a.drill, lens = new Set(), trail = [];
  let counted = 0, sucking = 0, pushing = 0, at0 = null, most = 0;
  while (!a.done) {
    if (a.counting) {
      counted++;
      at0 ??= d.rod.insertion;
      if (d.care.q > 0.5) sucking++;
      if (d.care.pushing) pushing++;
      if (a.n % 12 === 0) lens.add(d.readout().lens);
      most = Math.max(most, d.rod.tipForce);
    }
    a.tick();
    if (a.n % 240 === 0) trail.push(d.rod.stateHash());
  }
  const r = d.readout();
  assert.equal(counted, (BENCH.seconds - BENCH.fromS) * d.stepHz);
  assert.ok(sucking > 0.25 * counted && pushing > 0.2 * counted, `suction ${sucking}, saline ${pushing} of ${counted} ticks`);
  assert.ok(r.instilledMl >= 25 && r.suckedMl >= 10, `${r.instilledMl} mL in, ${r.suckedMl} mL out`);
  for (const what of ['under water', 'in mucus', 'clear']) assert.ok(lens.has(what), `${what}: ${[...lens]}`);
  assert.ok(d.rod.insertion - at0 > 50, 'on the move at first');
  assert.equal(r.live.branch, 'RLL-BT');
  assert.ok(most < 0.5 && r.redOutS < 1, `tip force ${most.toFixed(2)} N, red-out ${r.redOutS} s`);
  const b = make();
  for (let i = 0; !b.done;) { b.tick(); if (b.n % 240 === 0) assert.equal(b.drill.rod.stateHash(), trail[i++], `at ${b.s} s`); }
});
