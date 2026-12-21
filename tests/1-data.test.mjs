// Test 1, data: the anatomy table, scope presets and scoring thresholds are complete and plausible.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SIM, table, scopes, scoring } from './helpers.mjs';
import { SLOTS } from '../src/anatomy/tree.js';

const val = (o) => (o && typeof o === 'object' && 'value' in o ? o.value : o);

test('anatomy table: every branch has sourced length, diameter and direction', () => {
  assert.match(table.schema, /airway-tree/);
  assert.ok(table.branches.length >= 33, 'at least trachea to segments');
  const ids = new Set();
  for (const b of table.branches) {
    assert.ok(!ids.has(b.id), `duplicate branch ${b.id}`);
    ids.add(b.id);
    assert.ok(b.length_mm.value > 0 && b.length_mm.value < 150, `${b.id} length`);
    assert.ok(b.diameter_mm.value > 0.5 && b.diameter_mm.value < 30, `${b.id} diameter`);
    const d = b.direction_lps.value;
    assert.equal(d.length, 3, `${b.id} direction`);
    assert.ok(Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]) > 0.5, `${b.id} direction is not a unit-ish vector`);
    for (const k of ['length_mm', 'diameter_mm', 'direction_lps']) assert.equal(typeof b[k].basis, 'string', `${b.id} ${k} basis`);
  }
  const roots = table.branches.filter((b) => !b.parent);
  assert.equal(roots.length, 1, 'one root');
  for (const b of table.branches) if (b.parent) assert.ok(ids.has(b.parent), `${b.id} parent ${b.parent} exists`);
  for (const s of SLOTS) assert.ok(ids.has(s) || (s === 'LB7+8' && ids.has('LB7+8')), `slot ${s} has a branch`);
});

test('anatomy table: every branch carries its scoring slot, inherited from its segment bronchus', () => {
  const byId = Object.fromEntries(table.branches.map((b) => [b.id, b]));
  for (const b of table.branches) {
    assert.ok('slot' in b, `${b.id} has a slot field`);
    if (SLOTS.includes(b.id)) assert.equal(b.slot, b.id);
    else assert.equal(b.slot, b.parent ? byId[b.parent].slot : null, `${b.id} slot follows its parent`);
  }
});

test('anatomy table: variant groups cover every variant and their frequencies add up', () => {
  const groups = Object.fromEntries(table.variant_groups.map((g) => [g.id, g]));
  const vids = new Set(table.variants.map((v) => v.id));
  for (const v of table.variants) assert.ok(groups[v.group], `${v.id} group ${v.group}`);
  for (const g of table.variant_groups) {
    const opts = table.variants.filter((v) => v.group === g.id);
    const sum = opts.reduce((a, v) => a + v.frequency.percent, 0);
    const defaults = opts.filter((v) => v.default).length;
    assert.ok(['exclusive', 'feature'].includes(g.kind), `${g.id} kind`);
    if (g.kind === 'exclusive') {
      assert.ok(Math.abs(sum - 100) <= 0.5, `${g.id} options add to ${sum}%`);
      assert.equal(defaults, 1, `${g.id} has one reference pattern`);
    } else {
      assert.ok(sum > 0 && sum < 100, `${g.id} feature rate ${sum}%`);
      assert.equal(defaults, 0, `${g.id} feature is not the reference`);
    }
    assert.ok(Math.abs(g.total_percent - sum) < 0.01, `${g.id} total_percent`);
    for (const id of [...(g.requires || []), ...(g.excludes || [])]) assert.ok(vids.has(id), `${g.id} condition ${id}`);
  }
});

test('anatomy table: variants are well formed', () => {
  const ops = new Set(['insert_trunk', 'remove', 'reparent', 'add', 'todo']);
  const ids = new Set();
  for (const v of table.variants) {
    assert.ok(!ids.has(v.id), `duplicate variant ${v.id}`);
    ids.add(v.id);
    if (v.frequency && v.frequency.percent != null) assert.ok(v.frequency.percent >= 0 && v.frequency.percent <= 100, `${v.id} frequency`);
    for (const p of v.patch || []) assert.ok(ops.has(p.op), `${v.id} op ${p.op}`);
  }
});

test('scope presets: the three scopes with plausible, labelled values', () => {
  const ids = scopes.presets.map((p) => p.id);
  assert.deepEqual(ids, ['standard', 'therapeutic', 'ultrathin']);
  for (const p of scopes.presets) {
    assert.ok(val(p.distal_od_mm) > 2 && val(p.distal_od_mm) < 7, `${p.id} distal OD`);
    assert.ok(val(p.angulation_up_deg) >= 120 && val(p.angulation_up_deg) <= 240, `${p.id} up`);
    assert.ok(val(p.angulation_down_deg) >= 90 && val(p.angulation_down_deg) <= 180, `${p.id} down`);
    assert.ok(val(p.rigid_tip_mm) >= 4 && val(p.rigid_tip_mm) <= 12, `${p.id} rigid tip`);
    assert.ok(val(p.bending_section_mm) >= 15 && val(p.bending_section_mm) <= 40, `${p.id} bending section`);
    for (const k of ['rigid_tip_mm', 'bending_section_mm']) assert.equal(p[k].basis, 'estimate', `${p.id} ${k} is still an estimate`);
  }
  const ph = scopes.physics;
  for (const k of ['step_hz', 'substeps', 'wall_stiffness_N_per_mm2', 'contact_start_mm', 'contact_hard_limit_mm', 'contact_hard_limit_small_mm', 'slip_force_N',
    'insertion_tube_EI_Nmm2', 'bending_section_EI_Nmm2', 'bending_section_EI_taut_Nmm2', 'friction_static', 'friction_kinetic',
    'friction_stick_mm', 'bending_damping_s', 'contact_stiffen_fraction', 'contact_firm_stiffness_mul', 'wall_solve_stiffness_mul',
    'wall_viscous_N_s_per_mm', 'release_damping_s'])
    assert.equal(typeof ph[k], 'number', `physics ${k}`);
  assert.ok(ph.contact_hard_limit_mm < 0 && ph.contact_hard_limit_small_mm <= ph.contact_hard_limit_mm && ph.contact_start_mm >= 0);
  assert.ok(['direct', 'gs'].includes(ph.solver), 'solver');
  assert.ok(ph.friction_kinetic <= ph.friction_static, 'sliding friction at most static');
  assert.ok(ph.contact_stiffen_fraction > 0 && ph.contact_stiffen_fraction <= 1, 'the wall firms up inside the hard limit');
  assert.ok(ph.contact_firm_stiffness_mul >= 1, 'the firm zone is not softer than the first part');
  assert.ok(ph.wall_solve_stiffness_mul >= 1, 'the solve is not told the wall is softer than it is');
  assert.ok(ph.bending_section_EI_taut_Nmm2 >= ph.bending_section_EI_Nmm2, 'the pulled cable does not soften the bending section');
  assert.ok(ph.friction_stick_mm > 0 && ph.friction_stick_mm < 1, 'tangential give before sliding, in mm');
  assert.equal(typeof ph.align_frames_after_contact, 'boolean');
  assert.ok(ph.release_damping_s >= 0 && ph.release_damping_s <= 0.3, 'spring-back damping within the debug slider range');
});

test('scoring thresholds: the 18 slots and every threshold the scorer reads', () => {
  assert.deepEqual(scoring.segments_18, SLOTS);
  assert.equal(typeof scoring.entered.beyond_orifice_plane_mm, 'number');
  assert.equal(typeof scoring.entered.min_dwell_s, 'number');
  assert.equal(typeof scoring.seen.max_distance_mm, 'number');
  assert.equal(typeof scoring.tip_contact.frontal_force_N, 'number');
  assert.equal(typeof scoring.excess_force.force_N, 'number');
  assert.ok(scoring.excess_force.force_N > scoring.tip_contact.frontal_force_N);
});

test('sim data copies match the project data (skipped outside the project files)', (t) => {
  const project = path.resolve(SIM, '..', 'data');
  for (const f of ['scopes.json', 'scoring.json']) {
    const src = path.join(project, f);
    if (!fs.existsSync(src)) { t.diagnostic(`no ${src}: skipped`); continue; }
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(SIM, 'data', f), 'utf8')), JSON.parse(fs.readFileSync(src, 'utf8')), `${f} copy is stale`);
  }
  const up = path.resolve(SIM, '..', 'anatomy', 'upper-airway.v0.1.json');
  if (fs.existsSync(up)) assert.deepEqual(JSON.parse(fs.readFileSync(path.join(SIM, 'data', 'anatomy', 'upper-airway.v0.1.json'), 'utf8')), JSON.parse(fs.readFileSync(up, 'utf8')), 'upper airway copy is stale');
});
