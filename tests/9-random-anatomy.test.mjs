// Test 9, random anatomy: the seeded draw is reproducible, follows the published frequencies (one pattern from each
// exclusive group, each feature at its own rate, conditional groups only where they apply), and every drawn airway
// builds into a connected tree with all 18 segments scoreable.
import test from 'node:test';
import assert from 'node:assert/strict';
import { table, anatomy } from './helpers.mjs';
import { SLOTS, drawAnatomy, applyVariants, tableToRecords } from '../src/anatomy/tree.js';
import { newSeedString } from '../src/rng.js';

const groups = Object.fromEntries(table.variant_groups.map((g) => [g.id, g]));

test('draw: the same seed gives the same airway; seeds give different airways', () => {
  assert.deepEqual(drawAnatomy(table, 'k3m9xp'), drawAnatomy(table, 'k3m9xp'));
  const seen = new Set();
  for (let i = 0; i < 60; i++) seen.add(JSON.stringify(drawAnatomy(table, `s${i}`).variants));
  assert.ok(seen.size > 20, `${seen.size} different airways in 60 seeds`);
});

test('draw: one pick per exclusive group that applies, and picks honour requires / excludes', () => {
  for (let i = 0; i < 2000; i++) {
    const { picks, variants } = drawAnatomy(table, `c${i}`);
    const ids = new Set(picks.map((p) => p.id));
    const per = {};
    for (const p of picks) per[p.group] = (per[p.group] || 0) + 1;
    for (const g of table.variant_groups) {
      assert.ok((per[g.id] || 0) <= 1, `${g.id} drawn twice`);
      const applies = (g.requires || []).every((r) => ids.has(r)) && !(g.excludes || []).some((x) => ids.has(x));
      if (g.kind === 'exclusive') assert.equal(per[g.id] || 0, applies ? 1 : 0, `${g.id} seed c${i}`);
      if (!applies) assert.ok(!per[g.id], `${g.id} drawn although it does not apply`);
    }
    for (const id of variants) assert.ok(table.variants.find((v) => v.id === id).patch.length, `${id} is a real change`);
  }
});

test('draw: pattern frequencies match the table within sampling error (20,000 draws)', () => {
  const N = 20000, count = {}, base = {};
  for (let i = 0; i < N; i++) {
    const { picks } = drawAnatomy(table, newSeedString(i * 2654435761 >>> 0) + i);
    const ids = new Set(picks.map((p) => p.id));
    for (const g of table.variant_groups) {
      const applies = (g.requires || []).every((r) => ids.has(r)) && !(g.excludes || []).some((x) => ids.has(x));
      if (applies) base[g.id] = (base[g.id] || 0) + 1;
    }
    for (const p of picks) count[p.id] = (count[p.id] || 0) + 1;
  }
  for (const v of table.variants) {
    const g = groups[v.group];
    const n = base[g.id];
    const p = (g.kind === 'exclusive' ? v.frequency.percent / g.total_percent : v.frequency.percent / 100);
    const got = (count[v.id] || 0) / n, se = Math.sqrt(p * (1 - p) / n);
    assert.ok(Math.abs(got - p) <= 4.5 * se + 0.002, `${v.id}: drawn ${(100 * got).toFixed(2)}% of ${n}, table ${(100 * p).toFixed(2)}%`);
  }
});

test('draw: every airway drawn from 300 seeds is connected and keeps all 18 segments scoreable', () => {
  const done = new Set();
  for (let i = 0; i < 300; i++) {
    const { variants } = drawAnatomy(table, `a${i}`);
    const key = JSON.stringify(variants);
    if (done.has(key)) continue;
    done.add(key);
    const { records, skipped } = applyVariants(tableToRecords(table), table, variants);
    assert.deepEqual(skipped, [], key);
    const { airway, sdf } = anatomy(variants);
    assert.equal(airway.branches.filter((b) => !b.deepGen).length, records.length, `${key}: every branch reachable`);
    assert.deepEqual(airway.available, SLOTS, `${key}: all 18 slots`);
    for (const s of SLOTS) for (const o of airway.slotTops[s]) assert.ok(sdf.phi(o.point) < 0, `${key}: ${s} mouth ${o.branch} in the lumen`);
  }
});
