// Test 10, private airway file: a preset read on this computer (such as the CT airway, which never goes public)
// is checked, turned into a table and built like the public one; its carinae sit at the measured division points;
// bad files are refused with a reason; a replay records which file by fingerprint only. With the private file
// beside the folder (../private/ or ../anatomy/), it is also built and must give all 18 segments. Nothing from that
// file is printed.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SIM, table, anatomy, scopes, scoring } from './helpers.mjs';
import { airwayFromTable, SLOTS } from '../src/anatomy/tree.js';
import { checkPreset, presetToTable, readPresetText, presetFingerprint, PRESET_SCHEMA } from '../src/anatomy/preset-file.js';
import { ReachDrill } from '../src/drills/drill-reach.js';

// a preset made from the public reference airway, with its own start points
const ref = airwayFromTable(table, [], { deep: 0 }); // the table's own branches (deep airways are grown on top)
const synthetic = {
  schema: PRESET_SCHEMA, preset: 'test', version: '1',
  branches: ref.branches.map((b) => ({ id: b.id, parent: b.parent || null, length_mm: b.length, diameter_mm: b.diameter, direction_lps: b.dir, start_mm: b.start })),
};
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test('a preset built from start points puts every branch where it was measured', () => {
  const { table: t, info } = presetToTable(synthetic, table);
  const a = airwayFromTable(t);
  assert.equal(info.branches, ref.branches.length);
  assert.ok(info.measuredStarts);
  for (const b of ref.branches) {
    const c = a.byId[b.id];
    assert.ok(c, `${b.id} missing`);
    assert.ok(dist(c.start, b.start) < 1e-3 && dist(c.end, b.end) < 1e-3, `${b.id} moved`);
    assert.equal(c.name, b.name);
    assert.equal(c.level, b.level);
  }
  assert.deepEqual(a.available, SLOTS);
});

test('without start points the preset uses its own directions and lengths', () => {
  const noStarts = { ...synthetic, branches: synthetic.branches.map(({ start_mm, ...b }) => b) };
  const a = airwayFromTable(presetToTable(noStarts, table).table);
  for (const b of ref.branches) assert.ok(dist(a.byId[b.id].end, b.end) < 1e-2, `${b.id}`);
});

test('bad files are refused with a reason', () => {
  const bad = (mutate) => { const p = JSON.parse(JSON.stringify(synthetic)); mutate(p); return checkPreset(p); };
  assert.match(bad((p) => { p.schema = 'other'; }).join(), /schema/);
  assert.match(bad((p) => { p.branches[1].parent = null; }).join(), /exactly one root/);
  assert.match(bad((p) => { p.branches[3].parent = 'nowhere'; }).join(), /not in the file/);
  assert.match(bad((p) => { p.branches[2].length_mm = -1; }).join(), /length_mm/);
  assert.match(bad((p) => { p.branches[2].direction_lps = [0, 0]; }).join(), /direction_lps/);
  assert.match(bad((p) => { p.branches.push({ ...p.branches[4] }); }).join(), /twice/);
  assert.throws(() => readPresetText('{not json', table), /not JSON/);
  assert.throws(() => readPresetText('{"schema":"x","branches":[]}', table), /no branches/);
  assert.deepEqual(checkPreset(synthetic), []);
});

test('the fingerprint follows the numbers', () => {
  const f = presetFingerprint(synthetic);
  assert.match(f, /^[0-9a-f]{8}$/);
  assert.equal(presetFingerprint(JSON.parse(JSON.stringify(synthetic))), f);
  const moved = JSON.parse(JSON.stringify(synthetic)); moved.branches[5].length_mm += 0.1;
  assert.notEqual(presetFingerprint(moved), f);
});

test('a replay header names a private file by fingerprint only, and public runs are unchanged', () => {
  const { table: t, info } = presetToTable(synthetic, table);
  const a = airwayFromTable(t);
  const { sdf } = anatomy();
  const tag = { preset: info.preset, version: info.version, fingerprint: info.fingerprint };
  const d = new ReachDrill({ airway: a, sdf, scopes, scoring, presetId: 'standard', anatomyPreset: tag });
  assert.deepEqual(d.header.anatomyPreset, tag);
  assert.ok(!JSON.stringify(d.header).includes('start_mm'));
  const pub = new ReachDrill({ airway: ref, sdf, scopes, scoring, presetId: 'standard' });
  assert.ok(!('anatomyPreset' in pub.header));
});

// the private airway file, when this copy has it beside the folder
const privateFiles = ['private', 'anatomy'].flatMap((dir) => {
  const d = path.join(SIM, '..', dir);
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d).filter((n) => /^airway-tree\.ct-study\..*\.json$/.test(n)).map((n) => path.join(d, n));
});
test('the private airway file builds with all 18 segments', { skip: privateFiles.length ? false : 'no private airway file beside this folder' }, (t) => {
  for (const f of privateFiles) {
    const { table: pt, info } = readPresetText(fs.readFileSync(f, 'utf8'), table);
    const a = airwayFromTable(pt);
    assert.deepEqual(a.available, SLOTS, `${path.basename(f)}: segments missing`);
    t.diagnostic(`${path.basename(f)}: ${info.branches} branches, all 18 segments`);
  }
});
