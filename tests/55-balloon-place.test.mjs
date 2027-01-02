// Where the balloon lies (0.38.2, replay header balloon: 3): short of the wound, on the way to it, on the middle of the airway, with the
// path of the catheter and its direction in the readout; balloon: 2 (0.38.1) keeps its place 15 mm ahead.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scopes, scoring, SIM } from './helpers.mjs';
import { biopsied, airway, sdf } from './tools/bleed-run.mjs';
import { rerunReplay } from '../src/drills/drill-reach.js';
import { BALLOON } from '../src/scope/balloon.js';

const SOURCES = fs.readFileSync(path.join(SIM, 'docs/sources.md'), 'utf8');
const wedged = (rev, seed = 'a', o = {}) => { const [d, run] = biopsied(seed, 'always', { balloon: rev, ...o }); run(2); return [d, run]; };
const len = (v) => Math.hypot(v[0], v[1], v[2]);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

test('the aim value has a basis and an entry in docs/sources.md', () => {
  assert.deepEqual([BALLOON.aimCos.value, BALLOON.aimCos.basis], [0.5, 'estimate']); assert.ok(SOURCES.includes('### `aimCos`'));
});

test('revision 3: the wound lies beyond the balloon, a cell short of it, and the balloon is in the middle of the airway', () => {
  for (const seed of ['a', 'c', 'f', 'h']) {
    const [d, run] = wedged(3, seed); assert.equal(d.header.balloon, 3);
    const F = d.care.fluid, cells = F.grid.cells, S = d.bleed.site, w = d.care.slice;
    assert.equal(d.act('balloon:pass'), true, seed); run(0.2);
    const B = d.balloon, ro = B.readout();
    assert.ok(B.slice !== w && B.slice !== S.cell, `${seed}: not on the wedge cell, nor on the wound's`);
    assert.ok(F._beyond(B.slice).includes(S.cell), `${seed}: the wound lies beyond the balloon`);
    assert.equal(ro.covers, true);
    assert.ok(Math.abs(-sdf.phi(B.at) - cells[B.slice].r) < 0.05, `${seed}: on the middle of the airway`);
    assert.ok(ro.path.length >= 2 && ro.path[0].every((x, k) => x === cells[w].c[k]) && ro.path[ro.path.length - 1].every((x, k) => x === B.at[k]), `${seed}: the path runs from the wedge cell to the balloon`);
    assert.ok(Math.abs(len(ro.dir) - 1) < 1e-9, 'a unit direction'); const last = sub(ro.path[ro.path.length - 1], ro.path[ro.path.length - 2]);
    assert.ok(ro.dir[0] * last[0] + ro.dir[1] * last[1] + ro.dir[2] * last[2] > 0.99 * len(last), 'the direction is that of the last step');
  }
});

test('revision 2 keeps its place 15 mm ahead (past the wound), and an older readout still has the path and direction', () => {
  const [d, run] = wedged(2, 'a'); d.act('balloon:pass'); run(0.2);
  assert.equal(d.balloon.slice, 462); assert.ok(!d.care.fluid._beyond(d.balloon.slice).includes(d.bleed.site.cell));
  assert.ok(d.balloon.readout().path.length > 3);
});

test('the branch: pointing within 60 degrees of the way to the wound goes there; pointing the other way goes where it points', () => {
  const [d] = wedged(3, 'g'); const B = d.balloon, F = d.care.fluid, cells = F.grid.cells, w = d.care.slice, s = d.bleed.site.cell;
  const to = sub(cells[s].c, cells[w].c), n = len(to), aim = [to[0] / n, to[1] / n, to[2] / n];
  const end = B._walk(w, 4, aim, s); assert.equal(end, s, 'the wound is the next cell: the balloon goes no further than it');
  const away = B._walk(w, 4, [-aim[0], -aim[1], -aim[2]], s); assert.ok(!F._beyond(away).includes(s), 'aimed away: not on the way to the wound');
  const seed = B._walk(w, 4, aim, -1); assert.ok(seed >= 0);
});

test('a run of revision 3 plays again to the same state and balloon, and the pass, the drawing back and the push keep working', () => {
  const [d, run] = wedged(3, 'c'); d.act('balloon:pass'); run(1); d.act('balloon:0.3'); run(40); d.act('balloon:0'); run(3); d.act('balloon:0.2'); run(20); run(2, { advance: -1 }); run(2); d.finish();
  assert.equal(d.header.balloon, 3);
  const again = rerunReplay(d.replay, { buildAirway: () => ({ airway, sdf }), scopes, scoring }).drill;
  assert.equal(again.balloonRev, 3); assert.equal(again.rod.stateHash(), d.rod.stateHash());
  assert.deepEqual(again.summary.bleed, d.summary.bleed); assert.deepEqual(again.balloon.readout(), d.balloon.readout());
  // a sealed balloon now also keeps the wound's blood beyond it: the fluid plug lies on the way to the wound
  const [e, erun] = wedged(3, 'a'); e.act('balloon:pass'); erun(0.5); e.act('balloon:0.3'); erun(5);
  assert.ok(e.care.fluid._beyond(e.balloon.slice).includes(e.bleed.site.cell)); assert.ok(e.balloon.readout().hold > 0.9);
});
