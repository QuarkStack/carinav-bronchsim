// Test 11, deep airways and per-scope stiffness: the two model generations past the table (src/anatomy/deep.js)
// follow their rule, keep clear of every other airway and keep their segment; the ultrathin reaches far more of
// them than the standard scope; each scope preset carries its own stiffness, scaled with its diameter.
import test from 'node:test';
import assert from 'node:assert/strict';
import { anatomy, scopes, preset, table } from './helpers.mjs';
import { airwayFromTable } from '../src/anatomy/tree.js';
import { DEEP } from '../src/anatomy/deep.js';
import { reachableSubsegments } from '../src/drills/reach.js';
import { presetPhysics } from '../src/drills/drill-reach.js';

const { airway, sdf } = anatomy();
const deep = airway.branches.filter((b) => b.deepGen);

test('deep airways: two generations under every segmental and subsegmental end, by the model rule', (t) => {
  const plain = airwayFromTable(table, [], { deep: 0 });
  const ends = plain.branches.filter((b) => !b.children.length && ['segmental', 'subsegmental'].includes(b.level));
  t.diagnostic(`${plain.branches.length} table branches, ${ends.length} ends, ${deep.length} deep branches`);
  assert.equal(deep.filter((b) => b.deepGen === 1).length, 2 * ends.length);
  assert.equal(deep.filter((b) => b.deepGen === 2).length, 4 * ends.length);
  for (const b of deep) {
    const p = airway.byId[b.parent];
    const ratio = b.diameter / p.diameter;
    assert.ok(Math.abs(ratio - DEEP.ratioMajor) < 1e-9 || Math.abs(ratio - DEEP.ratioMinor) < 1e-9, `${b.id} calibre ratio ${ratio}`);
    assert.ok(Math.abs(b.length - DEEP.lengthPerDiameter * b.diameter) < 1e-9, `${b.id} length`);
    assert.equal(b.slot, p.slot, `${b.id} keeps its segment`);
    assert.equal(b.basis.direction, 'model');
  }
});

test('deep airways: every new branch keeps clear of all the others (at least 1 mm of wall)', (t) => {
  const rooms = deep.map((b) => b.room);
  t.diagnostic(`least room ${Math.min(...rooms).toFixed(2)} mm`);
  for (const b of deep) assert.ok(b.room >= 1, `${b.id} has ${b.room.toFixed(2)} mm`);
});

test('deep airways: the ultrathin reaches most generation 5 and 6 mouths, the standard scope few', (t) => {
  const count = (id, lv) => reachableSubsegments(airway, sdf, preset(id), lv).length;
  const u1 = count('ultrathin', 'deep1'), u2 = count('ultrathin', 'deep2'), s1 = count('standard', 'deep1'), s2 = count('standard', 'deep2');
  const n1 = deep.filter((b) => b.deepGen === 1).length, n2 = deep.length - n1;
  t.diagnostic(`ultrathin ${u1}/${n1} and ${u2}/${n2}; standard ${s1}/${n1} and ${s2}/${n2}`);
  assert.ok(u1 >= 0.9 * n1 && u2 >= 0.6 * n2);
  assert.ok(s1 <= 0.15 * n1 && s2 === 0);
});

test('stiffness: each preset scales with its diameter (ultrathin softest, therapeutic stiffest), standard as shared', () => {
  const p = (id) => presetPhysics(scopes, id);
  for (const k of ['insertion_tube_EI_Nmm2', 'bending_section_EI_Nmm2', 'bending_section_EI_taut_Nmm2', 'torsion_GJ_Nmm2', 'line_density_g_per_mm']) {
    assert.equal(p('standard')[k], scopes.physics[k], k);
    assert.ok(p('ultrathin')[k] < p('standard')[k] && p('standard')[k] < p('therapeutic')[k], k);
  }
  const od = (id) => preset(id).insertion_od_mm.value;
  for (const id of ['ultrathin', 'therapeutic']) {
    const want = scopes.physics.insertion_tube_EI_Nmm2 * (od(id) / od('standard')) ** 3;
    assert.ok(Math.abs(p(id).insertion_tube_EI_Nmm2 / want - 1) < 0.02, `${id} EI ${p(id).insertion_tube_EI_Nmm2} vs ${want.toFixed(0)}`);
  }
});

test('deepest airway: a scripted run into RB6 records RB6 (or deeper) as the deepest airway reached', async () => {
  const { readJSON } = await import('./helpers.mjs');
  const { runScript } = await import('./tools/find-reach-scripts.mjs');
  const r = runScript(readJSON('tests/fixtures/reach-scripts.json').RB6);
  const s = r.sc.summary();
  assert.ok(r.entered);
  assert.ok(s.deepestGeneration >= airway.byId.RB6.depth, `deepest ${s.deepestBranch} (${s.deepestGeneration})`);
});
