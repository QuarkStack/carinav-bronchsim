// Test 5, containment: ten simulated minutes of seeded random driving per scope (pushing into walls, full lever,
// wild rolls) never take any part of the scope deeper into the wall than the hard limit of the airway it is in
// (with 0.05 mm of slack; small airways allow a little more)
// and never produce a non-finite state. BRONCHSIM_CONTAINMENT_MIN shortens the run while iterating.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';

const MINUTES = Number(process.env.BRONCHSIM_CONTAINMENT_MIN || 10);
const RUNS = [['standard', 'head'], ['therapeutic', 'front'], ['ultrathin', 'head'], ['standard', 'head', 'usual']]; // (the last with the airways moving)
const name = ([id, , moves]) => (moves ? `${id}, moving` : id);

function run([id, approach, moves]) {
  const seed = `containment-${id}${moves ? '-moving' : ''}`;
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL('./tools/containment-worker.mjs', import.meta.url), {
      workerData: { id, approach, moves, minutes: MINUTES, seed },
    });
    w.once('message', resolve);
    w.once('error', reject);
    w.once('exit', (code) => { if (code) reject(new Error(`containment worker for ${id} exited with ${code}`)); });
  });
}

// start them all at once; each test waits for its own result
const pending = Object.fromEntries(RUNS.map((r) => [name(r), run(r)]));
for (const id of Object.keys(pending)) pending[id].catch(() => {}); // reported by the test itself

for (const R of RUNS) {
  test(`containment: ${name(R)} scope (${R[1]} approach), ${MINUTES} simulated minutes`, async (t) => {
    const r = await pending[name(R)];
    t.diagnostic(`${r.ticks} ticks in ${(r.ms / 1000).toFixed(1)} s; worst margin beyond the hard limit ${r.worst.toFixed(4)} mm ` +
      `(hard limit ${r.cHard}) at ${JSON.stringify(r.worstAt)}; hard-limit hits ${r.hardHits}; slipping ${(100 * r.slipFraction).toFixed(1)}% ` +
      `of ticks; deepest insertion ${r.maxInsertion.toFixed(1)} mm; ${r.branchesVisited} branches visited`);
    assert.equal(r.nonFinite, 0, 'non-finite node positions');
    assert.equal(r.nanResets, 0, 'the rod had to reset after a non-finite state');
    assert.ok(r.worst >= -0.05, `a node went ${(-r.worst).toFixed(4)} mm past the hard limit of its airway (limits ${r.cHard})`);
  });
}
