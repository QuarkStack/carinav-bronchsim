// Test 4, reach: the static check (a straight scope along the centreline) says the standard scope can reach every
// segment, the ultrathin passes freely, and the therapeutic is the tightest; then the real rod, driven by fixed
// control scripts, enters RB1, LB1+2 and RB6 at the recorded times.
import test from 'node:test';
import assert from 'node:assert/strict';
import { anatomy, scopes, preset, readJSON } from './helpers.mjs';
import { SLOTS } from '../src/anatomy/tree.js';
import { staticReach, reachableSubsegments } from '../src/drills/reach.js';
import { runScript } from './tools/find-reach-scripts.mjs';

const { airway, sdf } = anatomy();
const reach = Object.fromEntries(['standard', 'therapeutic', 'ultrathin'].map((id) => [id, staticReach(airway, sdf, preset(id), scopes.handling)]));

test('static reach: the standard scope reaches all 18 segments (free or wedged, none blocked)', (t) => {
  const r = reach.standard;
  const bands = {};
  for (const s of SLOTS) (bands[r[s].band] ||= []).push(s);
  t.diagnostic(`standard: ${Object.entries(bands).map(([b, l]) => `${b} ${l.join(' ')}`).join('; ')}`);
  for (const s of SLOTS) assert.ok(['free', 'wedged'].includes(r[s].band), `${s} is ${r[s].band} (clearance ${r[s].clearance} mm)`);
});

test('static reach: the ultrathin scope passes every segment freely', () => {
  for (const s of SLOTS) assert.equal(reach.ultrathin[s].band, 'free', `${s} clearance ${reach.ultrathin[s].clearance}`);
});

test('static reach: clearance ultrathin >= standard >= therapeutic for every segment', () => {
  for (const s of SLOTS) {
    const u = reach.ultrathin[s].clearance, st = reach.standard[s].clearance, th = reach.therapeutic[s].clearance;
    assert.ok(u >= st && st >= th, `${s}: ${u} / ${st} / ${th}`);
  }
});

test('static reach: the ultrathin reaches at least 30 subsegmental mouths', (t) => {
  const ids = reachableSubsegments(airway, sdf, preset('ultrathin'));
  t.diagnostic(`ultrathin subsegmental mouths: ${ids.length}`);
  assert.ok(ids.length >= 30);
});

const scripts = readJSON('tests/fixtures/reach-scripts.json');
for (const target of ['RB1', 'LB1+2', 'RB6']) {
  test(`physics reach: the rod enters ${target} with its fixed script`, (t) => {
    const script = scripts[target];
    assert.ok(script, `no script for ${target}: run tests/tools/find-reach-scripts.mjs`);
    const r = runScript(script);
    assert.ok(r.entered, `${target} not entered (tip ended in ${r.sc.live.branch})`);
    t.diagnostic(`${target} entered at ${r.t.toFixed(2)} s (fixture ${script.enteredAtS} s), ${r.rod.stats.hardHits} hard-limit hits`);
    assert.ok(Math.abs(r.t - script.enteredAtS) <= 0.25, `${target} entry time ${r.t.toFixed(2)} s vs ${script.enteredAtS} s`);
    assert.equal(r.rod.stats.nanResets, 0);
  });
}
