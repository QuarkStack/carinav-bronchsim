// Worker for test 5: drives one scope with seeded random input and checks every node against the hard limit
// after every tick. Runs in its own thread so the three scopes go in parallel.
import { parentPort, workerData } from 'node:worker_threads';
import { anatomy, scopes, preset } from '../helpers.mjs';
import { presetPhysics } from '../../src/drills/drill-reach.js';
import { ScopeRod } from '../../src/scope/rod.js';
import { Patient } from '../../src/scope/patient.js';
import { randomDriver } from './random-driver.mjs';

const { id, approach, moves, minutes, seed } = workerData;
const { airway, sdf } = anatomy();
const v = (o) => (o && typeof o === 'object' && 'value' in o ? o.value : o);
const ADV = v(scopes.handling.advance_speed_max_mm_s) ?? 20;
const rod = new ScopeRod(airway, sdf, preset(id), scopes.handling, presetPhysics(scopes, id), { approach });
const drive = randomDriver(seed);
// with the airways moving, a patient who breathes and has a heart, and does not cough
const patient = moves ? new Patient({ sdf, seed: 1, coughs: 'none', moves }) : null;
const care = { dosed: false, gaveMl: 0, fluid: { blow() {} }, coughedOn() {} };
if (patient) rod.heave = patient.heave;
const ticks = Math.round(minutes * 60 * rod.stepHz);
const p = [0, 0, 0];
let worst = Infinity, worstAt = null, nonFinite = 0, slip = 0, maxIns = 0;
const visited = new Set();
const t0 = Date.now();
for (let k = 0; k < ticks; k++) {
  const f = drive(rod);
  if (patient) patient.update(1 / rod.stepHz, { rod, lens: { pos: rod.tipPos() }, care });
  rod.step({ advance: f.advance * ADV, roll: f.roll, lever: f.lever });
  if (rod.slipping) slip++;
  if (rod.insertion > maxIns) maxIns = rod.insertion;
  for (let i = 0; i < rod.n; i++) {
    if (!rod.dynamic[i]) continue;
    p[0] = rod.x[i * 3]; p[1] = rod.x[i * 3 + 1]; p[2] = rod.x[i * 3 + 2];
    if (!Number.isFinite(p[0] + p[1] + p[2])) { nonFinite++; continue; }
    // clearance of the scope's own surface (the end node is a flat face) against the hard limit of the airway the
    // node is in (deeper allowed in small airways)
    const { clearance: c, limit: lim0, lumenR, unavoidable } = rod.nodeClearance(i);
    const lim = lim0 - unavoidable; // a scope wider than the bronchus overlaps the wall wherever it is put
    if (c - lim < worst) {
      worst = c - lim;
      worstAt = { tick: k, node: i, s: rod.s[i], clearance: c, limit: lim, lumenRadius: Number(lumenR.toFixed(2)),
        scopeRadius: rod.radius[i], branch: sdf.locate(p)?.branch.id ?? null };
    }
  }
  if ((k & 31) === 0) { const loc = sdf.locate(rod.tipPos()); if (loc) visited.add(loc.branch.id); }
}
parentPort.postMessage({
  id, approach, ticks, worst, worstAt, nonFinite, cHard: `${rod.cHardLarge} (airways under ${rod.P.small_airway_radius_mm ?? 3} mm radius ${rod.cHardSmall})`, nanResets: rod.stats.nanResets, hardHits: rod.stats.hardHits,
  slipFraction: slip / ticks, maxInsertion: maxIns, branchesVisited: visited.size, ms: Date.now() - t0,
});
