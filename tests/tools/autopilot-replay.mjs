// Records the autopilot's attempt at one segment as a replay file the simulator plays back (debug panel, backtick:
// Load replay), so a miss can be watched from the scope and the outside view. The run is made by the same drill
// code as a live run, with the frames quantised as a replay stores them, so it plays back exactly.
//   node sim/tests/tools/autopilot-replay.mjs LB9 [out.bsrp] [--seconds 45] [--preset standard]
//        [--variants a,b] [--ap '{"lookAheadMm":12}']
// Prints whether the segment was entered and where the tip was every 5 s.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { airwayFromTable, TABLE_FILE, SLOTS } from '../../src/anatomy/tree.js';
import { AirwaySDF } from '../../src/anatomy/sdf.js';
import { Autopilot } from '../../src/drills/autopilot.js';
import { ReachDrill, rerunReplay } from '../../src/drills/drill-reach.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const sim = path.resolve(here, '../..');
const readJSON = (p) => JSON.parse(fs.readFileSync(path.join(sim, p), 'utf8'));

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); if (i < 0) return dflt; const val = args[i + 1]; args.splice(i, 2); return val; };
const seconds = Number(opt('seconds', 45));
const presetId = opt('preset', 'standard');
const variants = (opt('variants', '') || '').split(',').filter(Boolean);
const apOpts = JSON.parse(opt('ap', '{}'));
const [target, outArg] = args;
if (!SLOTS.includes(target)) { console.error(`usage: autopilot-replay.mjs <segment> [out.bsrp]; segment is one of ${SLOTS.join(' ')}`); process.exit(2); }
const out = outArg || `autopilot-${target.replace('+', '')}-${presetId}.bsrp`;

const table = readJSON(TABLE_FILE), scopes = readJSON('data/scopes.json'), scoring = readJSON('data/scoring.json');
const build = (vs) => { const airway = airwayFromTable(table, vs); return { airway, sdf: new AirwaySDF(airway) }; };
const { airway, sdf } = build(variants);
const versions = { anatomy: table.version, scopes: scopes.version, scoring: scoring.version };
const drill = new ReachDrill({ airway, sdf, scopes, scoring, presetId, variants, versions, autoFinish: false });
const mouth = airway.orifices[target];
if (!mouth) { console.error(`${target} has no bronchus in this anatomy`); process.exit(2); }
const pilot = new Autopilot(airway, mouth.branch, apOpts);

const hz = drill.stepHz, max = Math.round(seconds * hz);
let enteredAt = null, idle = 0;
while (drill.ticks < max && idle < hz) {
  const f = pilot.frame(drill.rod, sdf.locate(drill.rod.tipPos()));
  if (!drill.tick(f)) { idle++; continue; }
  idle = 0;
  if (drill.ticks % (5 * hz) === 0) {
    const loc = sdf.locate(drill.rod.tipPos());
    console.log(`${(drill.ticks / hz).toFixed(0).padStart(3)} s  tip in ${loc ? loc.branch.id : 'outside'}  tip force ${drill.rod.tipForce.toFixed(2)} N`);
  }
  if (enteredAt === null && drill.scorer.slots[target].entered) enteredAt = drill.ticks;
  if (enteredAt !== null && drill.ticks >= enteredAt + 2 * hz) break; // two seconds inside, then stop
}
drill.finish();
fs.writeFileSync(out, Buffer.from(drill.replay));

// check that the file plays back to the same state
const again = rerunReplay(drill.replay, { buildAirway: build, scopes, scoring }).drill;
const same = again.rod.stateHash() === drill.rod.stateHash();
const loc = sdf.locate(drill.rod.tipPos());
console.log(`${target} ${enteredAt !== null ? `entered at ${(enteredAt / hz).toFixed(2)} s` : `not entered in ${seconds} s`}; ` +
  `tip ended in ${loc ? loc.branch.id : 'outside'}; ${drill.ticks} ticks; plays back ${same ? 'exactly' : 'DIFFERENTLY'}; wrote ${out}`);
if (!same) process.exit(1);
