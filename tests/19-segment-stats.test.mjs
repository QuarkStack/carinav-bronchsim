// Per-segment target drill results kept for Bubblesheet (localStorage "carinav.segments").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addTargetRun, readSegmentStats, saveTargetRun, SEGMENT_STATS_KEY } from '../src/drills/segment-stats.js';

function memStore() { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }; }
const run = (list, reached) => ({ started: true, targets: { list, reached } });

test('a target run counts tries, reaches, best and last time per slot', () => {
  let s = addTargetRun(null, run(['RB2', 'LB6'], [{ slot: 'RB2', s: 12.5, wrong: [{ slot: 'RB3', mm: 4 }], maxN: 0.4 }]), 't1');
  assert.deepEqual(s.slots.RB2, { tries: 1, reached: 1, bestS: 12.5, lastS: 12.5, lastReached: true, lastAt: 't1', lastWrong: 1, lastMaxN: 0.4 });
  assert.equal(s.slots.LB6.tries, 1); assert.equal(s.slots.LB6.reached, 0); assert.equal(s.slots.LB6.lastReached, false);
  s = addTargetRun(s, run(['RB2'], [{ slot: 'RB2', s: 20, wrong: [], maxN: 0.2 }]), 't2');
  assert.equal(s.slots.RB2.tries, 2); assert.equal(s.slots.RB2.reached, 2); assert.equal(s.slots.RB2.bestS, 12.5); assert.equal(s.slots.RB2.lastS, 20);
  assert.equal(s.updated, 't2');
});

test('runs that never started or are not target drills change nothing', () => {
  const s = addTargetRun(null, { started: false, targets: { list: ['RB1'], reached: [] } });
  assert.deepEqual(s.slots, {});
  assert.deepEqual(addTargetRun(s, { started: true }), s);
});

test('saved under the shared key and read back; junk reads as empty', () => {
  const st = memStore();
  saveTargetRun(run(['LB1+2'], [{ slot: 'LB1+2', s: 30, wrong: [], maxN: 0.9 }]), st);
  assert.ok(st.m.has(SEGMENT_STATS_KEY));
  assert.equal(readSegmentStats(st).slots['LB1+2'].reached, 1);
  st.setItem(SEGMENT_STATS_KEY, '{bad');
  assert.deepEqual(readSegmentStats(st).slots, {});
});
