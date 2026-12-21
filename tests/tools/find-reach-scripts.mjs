// Finds fixed control scripts for the physics reach test (RB1, LB1+2, RB6). Kinds, tried in this order:
//   auto:  the autopilot all the way, with one of a few option sets;
//   lul:   for the left upper lobe, the autopilot to the end of the left main bronchus, then a scripted take-off
//          (roll the upper lobe into the lever plane, ramp the lever, creep), then the autopilot again;
//   commit / phases: the older nav-then-commit and fixed-phase scripts.
// Writes the first script that enters each segment to tests/fixtures/reach-scripts.json. The test replays the
// script deterministically. Re-run on purpose when the physics or the autopilot changes:
//   node sim/tests/tools/find-reach-scripts.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { airwayFromTable, TABLE_FILE } from '../../src/anatomy/tree.js';
import { AirwaySDF } from '../../src/anatomy/sdf.js';
import { ScopeRod } from '../../src/scope/rod.js';
import { Autopilot } from '../../src/drills/autopilot.js';
import { ReachScorer } from '../../src/drills/scoring.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const sim = path.resolve(here, '../..');
const readJSON = (p) => JSON.parse(fs.readFileSync(path.join(sim, p), 'utf8'));
const table = readJSON(TABLE_FILE);
const scopes = readJSON('data/scopes.json');
const scoring = readJSON('data/scoring.json');
const airway = airwayFromTable(table);
const sdf = new AirwaySDF(airway);
const preset = scopes.presets.find((p) => p.id === 'standard');
const targets = process.argv.slice(2).length ? process.argv.slice(2) : ['RB1', 'LB1+2', 'RB6'];
const DT = 1 / 120, ADV = 20;

/** Run a script; returns { entered, t, frames } (frames: control frames per tick, for golden replays). */
export function runScript(script, opts = {}) {
  const rod = new ScopeRod(airway, sdf, preset, scopes.handling, scopes.physics);
  const sc = new ReachScorer(airway, sdf, scoring, preset);
  sc.start(0);
  const branchOf = airway.orifices[script.target]?.branch ?? script.target;
  const ap = new Autopilot(airway, script.kind === 'auto' || script.kind === 'lul' ? branchOf : script.target,
    script.kind === 'auto' ? (script.ap || {}) : { commitAtMm: 0 });
  const goal = airway.byId[branchOf] || airway.byId[script.target];
  let phase = script.kind === 'auto' ? 'auto' : script.kind === 'lul' ? 'lul-nav' : script.phases ? 'phases' : 'nav';
  let commit = null, pi = 0, pt = 0, lulRoll = 0, lulJ = 0, ap2 = null;
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const lul = airway.byId.LUL, lmb = airway.byId.LMB;
  const apL = script.kind === 'lul' ? new Autopilot(airway, 'LLL', { commitAtMm: 0 }) : null;
  const frames = [];
  let maxRoll = 0; // largest handle roll from the start (rad), for checking the autopilot's technique
  for (let i = 0; i < (opts.maxTicks ?? 120 * 45); i++) {
    const tip = rod.tipPos();
    maxRoll = Math.max(maxRoll, Math.abs(rod.roll));
    let f;
    if (phase === 'auto') f = ap.frame(rod, sdf.locate(tip));
    if (phase === 'lul-nav') {
      if (dot([tip[0] - lmb.end[0], tip[1] - lmb.end[1], tip[2] - lmb.end[2]], lmb.dir) > (script.stopAt ?? 0)) { phase = 'lul-roll'; lulRoll = rod.roll; lulJ = 0; }
      else f = apL.frame(rod, sdf.locate(tip));
    }
    if (phase === 'lul-roll') {
      const fr = rod.bendBaseFrame(), w = lul.dir;
      const e = [w[0] - fr.d3[0] * dot(w, fr.d3), w[1] - fr.d3[1] * dot(w, fr.d3), w[2] - fr.d3[2] * dot(w, fr.d3)];
      lulRoll += Math.max(-0.03, Math.min(0.03, Math.atan2(-dot(e, fr.d1), dot(e, fr.d2))));
      f = { advance: 0, roll: lulRoll, lever: 0 };
      if (++lulJ >= 240) { phase = 'lul-flex'; lulJ = 0; }
    }
    if (phase === 'lul-flex') {
      f = { advance: rod.axialForce > 0.85 ? 0 : 0.1, roll: lulRoll, lever: Math.min(0.6, lulJ * 0.004) };
      lulJ++;
      if (lulJ >= 480 || dot([tip[0] - lul.start[0], tip[1] - lul.start[1], tip[2] - lul.start[2]], lul.dir) > 7) { phase = 'lul-auto'; ap2 = new Autopilot(airway, branchOf, script.ap || {}); }
    }
    if (phase === 'lul-auto') f = ap2.frame(rod, sdf.locate(tip));
    if (phase === 'phases') {
      // fixed phases: { advance, rollDeg, lever, until: { insertion } | { nearMouthMm } | { seconds } }
      const ph = script.phases[Math.min(pi, script.phases.length - 1)];
      pt++;
      const d = Math.hypot(goal.orifice[0] - tip[0], goal.orifice[1] - tip[1], goal.orifice[2] - tip[2]);
      const u = ph.until || {};
      const doneP = (u.insertion != null && rod.insertion >= u.insertion) || (u.nearMouthMm != null && d < u.nearMouthMm) || (u.seconds != null && pt > u.seconds * 120);
      if (doneP && pi < script.phases.length - 1) { pi++; pt = 0; }
      else if (doneP) break;
      const p2 = script.phases[pi];
      const adv = p2.creep && (rod.axialForce > 0.8 || rod.slipping) ? 0 : p2.advance;
      f = { advance: adv, roll: p2.rollDeg * Math.PI / 180, lever: p2.lever };
    }
    if (phase === 'nav') {
      f = ap.frame(rod, sdf.locate(tip));
      const d = Math.hypot(goal.orifice[0] - tip[0], goal.orifice[1] - tip[1], goal.orifice[2] - tip[2]);
      if (d < script.commitAtMm) {
        phase = 'commit';
        commit = { roll: rod.roll + script.rollOffsetDeg * Math.PI / 180, lever: script.lever, t: 0 };
      }
    }
    if (phase === 'commit') {
      commit.t++;
      const adv = rod.axialForce > 0.8 || rod.slipping ? 0 : script.advance;
      f = { advance: adv, roll: commit.roll, lever: commit.lever };
      if (commit.t > 120 * script.commitS) break;
    }
    const q = { advance: Math.round(f.advance * 1024) / 1024, roll: Math.round(f.roll * 1024) / 1024, lever: Math.round(f.lever * 1024) / 1024 };
    frames.push(q);
    rod.step({ advance: q.advance * ADV, roll: q.roll, lever: q.lever });
    const fr = rod.tipFrame(), tp = rod.tipPos();
    sc.update(DT, rod, { pos: tp, fwd: fr.d3 }, sdf.raycast(tp, fr.d3, 50));
    if (sc.slots[script.target].entered) return { entered: true, t: (i + 1) * DT, frames, rod, sc, maxRollDeg: maxRoll * 180 / Math.PI };
  }
  return { entered: false, t: null, frames, rod, sc, maxRollDeg: maxRoll * 180 / Math.PI };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const out = {};
  for (const target of targets) {
    let found = null;
    const STARTS = [{}, { lookAheadMm: 6, commitAtMm: 6 }, { lookAheadMm: 12, commitAtMm: 12 }, { rollBias: 0.26 }, { rollBias: -0.26 }, { stepwise: true, cornerLeadMm: 0.5 }];
    for (const ap of STARTS) {
      const script = { target, kind: 'auto', ap };
      const r = runScript(script);
      process.stdout.write(`${target} auto ${JSON.stringify(ap)}: ${r.entered ? 'ENTERED ' + r.t.toFixed(1) + ' s' : 'no (' + r.sc.live.branch + ')'}\n`);
      if (r.entered) { found = { ...script, enteredAtS: Number(r.t.toFixed(2)), ticks: r.frames.length }; break; }
    }
    if (!found && target.startsWith('LB') && ['LB1+2', 'LB3', 'LB4', 'LB5'].includes(target)) {
      lul: for (const ap of STARTS) for (const stopAt of [0, 1.5]) {
        const script = { target, kind: 'lul', ap, stopAt };
        const r = runScript(script);
        process.stdout.write(`${target} lul ${JSON.stringify(ap)} stop ${stopAt}: ${r.entered ? 'ENTERED ' + r.t.toFixed(1) + ' s' : 'no (' + r.sc.live.branch + ')'}\n`);
        if (r.entered) { found = { ...script, enteredAtS: Number(r.t.toFixed(2)), ticks: r.frames.length }; break lul; }
      }
    }
    if (found) { out[target] = found; continue; }
    if (target === 'LB1+2') {
      search2: for (const R0 of [-75, -90, -60]) for (const S of [134, 131, 128, 137]) for (const dR of [-15, -30, 0, 15]) {
        const script = { target, phases: [
          { advance: 1, rollDeg: R0, lever: 0, until: { insertion: 75 } },
          { advance: 0.6, rollDeg: R0, lever: 0.35, until: { insertion: 100 } },
          { advance: 0.15, rollDeg: R0, lever: 0.8, creep: true, until: { insertion: S } },
          { advance: 0.15, rollDeg: R0 + dR, lever: 1, creep: true, until: { seconds: 8 } },
        ] };
        const r = runScript(script);
        process.stdout.write(`${target} R0 ${R0} S${S} dR${dR}: ${r.entered ? 'ENTERED ' + r.t.toFixed(1) + ' s' : 'no (' + r.sc.live.branch + ')'}\n`);
        if (r.entered) { found = { ...script, enteredAtS: Number(r.t.toFixed(2)), ticks: r.frames.length }; break search2; }
      }
      out[target] = found;
      continue;
    }
    search: for (const commitAtMm of [9, 6, 12, 15, 4])
      for (const rollOffsetDeg of [0, 15, -15, 30, -30, 45, -45])
        for (const lever of [1, -1, 0.7, -0.7])
          for (const advance of [0.2]) {
            const script = { target, commitAtMm, rollOffsetDeg, lever, advance, commitS: 8 };
            const r = runScript(script);
            process.stdout.write(`${target} D${commitAtMm} roll${rollOffsetDeg} lever${lever}: ${r.entered ? 'ENTERED ' + r.t.toFixed(1) + ' s' : 'no (' + r.sc.live.branch + ')'}\n`);
            if (r.entered) { found = { ...script, enteredAtS: Number(r.t.toFixed(2)), ticks: r.frames.length }; break search; }
          }
    out[target] = found;
  }
  const fx = path.join(sim, 'tests/fixtures/reach-scripts.json');
  const prev = fs.existsSync(fx) ? JSON.parse(fs.readFileSync(fx, 'utf8')) : {};
  fs.writeFileSync(fx, JSON.stringify({ ...prev, ...out, note: 'Generated by tests/tools/find-reach-scripts.mjs; re-run on purpose when the physics changes.' }, null, 2));
  console.log(JSON.stringify(out, null, 2));
}
