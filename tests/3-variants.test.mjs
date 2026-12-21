// Test 3, variants: every variant builds a connected airway in which all 18 segments can still be scored (where a
// variant splits or replaces a segment bronchus, the slot moves to the bronchi that supply that segment), unknown
// and unfinished variants are skipped with a reason, and the scorer counts a segment through any of its mouths.
import test from 'node:test';
import assert from 'node:assert/strict';
import { table, anatomy, scoring, preset } from './helpers.mjs';
import { SLOTS, tableToRecords, applyVariants, applicableVariants, airwayFromTable } from '../src/anatomy/tree.js';
import { ReachScorer } from '../src/drills/scoring.js';

const applicable = applicableVariants(table);

test('variant list: every variant is either the reference pattern or has a geometry patch', () => {
  assert.equal(applicable.length, table.variants.filter((v) => v.patch && v.patch.length).length);
  assert.ok(applicable.length >= 25, `${applicable.length} applicable variants`);
  for (const v of table.variants) assert.ok(!(v.patch || []).some((p) => p.op === 'todo'), `${v.id} still marked todo`);
});

for (const v of applicable) {
  test(`variant ${v.id}: builds, stays connected, keeps all 18 slots`, () => {
    const { records, applied, skipped } = applyVariants(tableToRecords(table), table, [v.id]);
    assert.deepEqual(applied, [v.id]);
    assert.deepEqual(skipped, []);
    const { airway, sdf } = anatomy([v.id]);
    assert.equal(airway.branches.filter((b) => !b.deepGen).length, records.length, 'every branch is still reachable from the trachea');
    for (const b of airway.branches) {
      for (const k of [...b.start, ...b.end]) assert.ok(Number.isFinite(k), `${b.id} position`);
      assert.ok(b.r0 > 0 && b.r1 > 0 && b.r1 <= b.r0 + 1e-12, `${b.id} radii`);
    }
    assert.deepEqual(airway.available, SLOTS, 'all 18 slots have a bronchus');
    for (const s of SLOTS) {
      for (const o of airway.slotTops[s]) {
        assert.ok(sdf.phi(o.point) < 0, `${v.id}: ${s} mouth in ${o.branch} is inside the lumen`);
        assert.equal(airway.byId[o.branch].slot, s);
      }
    }
  });
}

test('variants that split or replace a segment bronchus move its slot to the bronchi that supply the segment', () => {
  const moved = {};
  for (const v of applicable) {
    const { airway } = anatomy([v.id]);
    for (const s of SLOTS) {
      const mouths = airway.slotTops[s].map((o) => o.branch);
      if (mouths.length !== 1 || mouths[0] !== s) (moved[v.id] ||= {})[s] = mouths;
    }
  }
  assert.deepEqual(moved, {
    'rul.defective_b1': { RB1: ['BX1a', 'BX1b'] }, 'rul.defective_b2': { RB2: ['BX2a', 'BX2b'] }, 'rul.quadrivial': { RB1: ['RB1a', 'RB1b'] },
    'rll.b6_two_stems': { RB6: ['RB6a+b', 'RB6c'] }, 'rll.b7_absent': { RB7: ['BX7'] },
    'lul.ud_trifurcated': { 'LB1+2': ['LB1+2a+b', 'LB1+2c'] }, 'lul.ud_b1+2ab_b1+2c+b3': { 'LB1+2': ['LB1+2a+b', 'LB1+2c'] },
    'lul.ud_b1+2_b3a_b3bc': { LB3: ['LB3a', 'LB3b+c'] },
    'lul.lingula_b4a_b4b+b5': { LB4: ['LB4a', 'LB4b'] }, 'lul.lingula_trifurcated': { LB4: ['LB4a', 'LB4b'] },
    'lll.basal_type3': { 'LB7+8': ['LB7', 'LB8'] }, 'lll.basal_type4': { 'LB7+8': ['LB7', 'LB8'] },
  });
});

test('added branches find a parent whatever other variants did (subsuperior bronchus after the basal variants)', () => {
  for (const [basal, parent] of [['rll.basal_type1', 'RB9+10'], ['rll.basal_type2', 'RB8-10'], ['rll.basal_type4', 'RB8-10']]) {
    // listed before the basal pattern on purpose: patches that only add a branch are applied last
    const a = airwayFromTable(table, ['rll.subsuperior', basal]);
    assert.equal(a.byId['RB*'].parent, parent, basal);
  }
  for (const [basal, parent] of [['lll.basal_type2', 'LLL-BT'], ['lll.basal_type3', 'LLL-BT'], ['lll.basal_type4', 'LLL-BT']]) {
    const a = airwayFromTable(table, ['lll.subsuperior', basal]);
    assert.equal(a.byId['LB*'].parent, parent, basal);
  }
  const acb = airwayFromTable(table, ['accessory_cardiac_bronchus']).byId.ACB;
  const bi = airwayFromTable(table, ['accessory_cardiac_bronchus']).byId.BI;
  const along = [0, 1, 2].reduce((s, k) => s + (acb.start[k] - bi.start[k]) * bi.dir[k], 0);
  assert.ok(Math.abs(along - 3) < 1e-9, `the accessory cardiac bronchus leaves the BI 3 mm along it (${along})`);
  assert.equal(acb.slot, null, 'and is not a scored segment');
});

test('unknown and unfinished variants are skipped with a reason and change nothing', () => {
  const base = airwayFromTable(table);
  const t2 = { ...table, variants: [...table.variants, { id: 'test.todo', group: 'rul.pattern', patch: [{ op: 'todo' }] }] };
  const a = airwayFromTable(t2, ['test.todo', 'no.such_variant']);
  assert.deepEqual(a.variants.applied, []);
  assert.deepEqual(a.variants.skipped.map((s) => s.why), ['no geometry patch yet', 'unknown']);
  assert.equal(a.branches.length, base.branches.length);
});

/** Hold a fake tip at a point for `s` seconds and return the slots the scorer counts as entered. */
function enteredAt(airway, sdf, p, s = 0.5) {
  const sc = new ReachScorer(airway, sdf, scoring, preset('standard'));
  const rod = { tipPos: () => p, tipForce: 0, tipFrontal: 0, tipHardThisTick: 0, insertion: 0, roll: 0 };
  const lens = { pos: p, fwd: [0, 0, -1] };
  sc.start(0);
  for (let t = 0; t < s; t += 1 / 120) sc.update(1 / 120, rod, lens, 10);
  return SLOTS.filter((x) => sc.slots[x].entered);
}
const deep = (airway, id, mm = 2) => { const o = airway.slotTops[airway.byId[id].slot].find((x) => x.branch === id); return o.point.map((x, k) => x + o.normal[k] * mm); };

test('scoring: a segment counts through any of its mouths, and only that segment', () => {
  const tri = anatomy(['lul.ud_trifurcated']);
  assert.deepEqual(enteredAt(tri.airway, tri.sdf, deep(tri.airway, 'LB1+2c')), ['LB1+2']);
  assert.deepEqual(enteredAt(tri.airway, tri.sdf, deep(tri.airway, 'LB1+2a+b')), ['LB1+2']);
  assert.deepEqual(enteredAt(tri.airway, tri.sdf, deep(tri.airway, 'LB3')), ['LB3']);
  const b7 = anatomy(['rll.b7_absent']);
  assert.deepEqual(enteredAt(b7.airway, b7.sdf, deep(b7.airway, 'BX7')), ['RB7']);
  // BX7 leaves the end of RB10: a tip in RB10 itself is RB10 only
  const o = b7.airway.orifices.RB10;
  assert.deepEqual(enteredAt(b7.airway, b7.sdf, o.point.map((x, k) => x + o.normal[k] * 2)), ['RB10']);
  const ref = anatomy();
  assert.deepEqual(enteredAt(ref.airway, ref.sdf, deep(ref.airway, 'LB4')), ['LB4']);
  assert.deepEqual(enteredAt(ref.airway, ref.sdf, deep(ref.airway, 'LB5')), ['LB5']);
});
