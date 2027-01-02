// Where the balloon lies (0.38.3, replay header balloon: 3): on the way to the wound and level with it (or 15 mm along if that is nearer), on the
// middle of the airway, with the path of the catheter and its direction in the readout; refused when the wound is in the scope's cell, behind
// it or too near the lens, and covering the wound only when the wound is in its cell or beyond it; balloon: 2 (0.38.1) keeps its place 15 mm ahead.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scopes, scoring, SIM } from './helpers.mjs';
import { biopsied, airway, sdf } from './tools/bleed-run.mjs';
import { Autopilot } from '../src/drills/autopilot.js';
import { rerunReplay } from '../src/drills/drill-reach.js';
import { BALLOON, whyNot } from '../src/scope/balloon.js';

const SOURCES = fs.readFileSync(path.join(SIM, 'docs/sources.md'), 'utf8');
const wedged = (rev, seed = 'a', o = {}) => { const [d, run] = biopsied(seed, 'always', { balloon: rev, ...o }); run(2); return [d, run]; };
const len = (v) => Math.hypot(v[0], v[1], v[2]);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
/** The scope taken on by the autopilot for s more seconds after the biopsy (towards the end of the segment, as the stills do), then held still for a second. */
function onBy(seed, s, rev = 3) {
  const [d, , tick] = biopsied(seed, 'always', { balloon: rev }), p = new Autopilot(airway, d.bleed.case.slot); let f;
  for (let k = 0; k < s * 120; k++) d.tick(f = p.frame(d.rod, sdf.locate(d.rod.tipPos())));
  const hold = (n, x = {}) => { for (let k = 0; k < n * 120; k++) d.tick({ advance: 0, roll: f.roll, lever: f.lever, suction: 0, buttons: 0, ...x }); };
  hold(1); return [d, hold];
}
const rel = (d) => { const F = d.care.fluid, w = d.care.slice, S = d.bleed.site.cell; return w === S ? 'same' : F._beyond(w).includes(S) ? 'ahead' : F._beyond(S).includes(w) ? 'behind' : 'aside'; };

test('the aim value and the nearest distance have a basis and an entry in docs/sources.md', () => {
  assert.deepEqual([BALLOON.aimCos.value, BALLOON.aimCos.basis], [0.5, 'estimate']); assert.ok(SOURCES.includes('### `aimCos`'));
  assert.deepEqual([BALLOON.minAheadMm.value, BALLOON.minAheadMm.basis], [4, 'estimate']); assert.ok(SOURCES.includes('### `minAheadMm`'));
  assert.ok(whyNot('level').includes('Draw the scope back'));
});

test('revision 3: the balloon lies level with the wound or short of it, on the middle of the airway, at least minAheadMm from the lens', () => {
  for (const seed of ['a', 'c', 'f', 'h']) {
    const [d, run] = wedged(3, seed); assert.equal(d.header.balloon, 3);
    const F = d.care.fluid, cells = F.grid.cells, S = d.bleed.site, w = d.care.slice;
    assert.equal(rel(d), 'ahead', seed); assert.equal(d.act('balloon:pass'), true, seed); run(0.2);
    const B = d.balloon, ro = B.readout();
    assert.ok(B.slice !== w, `${seed}: not on the wedge cell`);
    assert.ok(B.slice === S.cell || F._beyond(B.slice).includes(S.cell), `${seed}: the wound is in the balloon's cell or beyond it`);
    assert.equal(ro.covers, true); assert.equal(ro.rev, 3);
    assert.ok(Math.hypot(...sub(d.lens.pos, B.at)) >= BALLOON.minAheadMm.value - 1e-9, `${seed}: not nearer the lens than minAheadMm`);
    assert.ok(Math.abs(-sdf.phi(B.at) - cells[B.slice].r) < 0.05, `${seed}: on the middle of the airway`);
    assert.ok(ro.path.length >= 2 && ro.path[0].every((x, k) => x === cells[w].c[k]) && ro.path[ro.path.length - 1].every((x, k) => x === B.at[k]), `${seed}: the path runs from the wedge cell to the balloon`);
    assert.ok(Math.abs(len(ro.dir) - 1) < 1e-9, 'a unit direction'); const last = sub(ro.path[ro.path.length - 1], ro.path[ro.path.length - 2]);
    assert.ok(ro.dir[0] * last[0] + ro.dir[1] * last[1] + ro.dir[2] * last[2] > 0.99 * len(last), 'the direction is that of the last step');
  }
});

test('revision 3 is refused when the wound is in the scope\'s cell or behind it, and works after the scope is drawn back; revision 2 is not refused', () => {
  for (const [seed, s, where] of [['c', 2, 'same'], ['e', 1, 'same'], ['c', 4, 'behind']]) {
    const [d, hold] = onBy(seed, s); assert.equal(rel(d), where, `${seed} +${s} s`);
    assert.equal(d.act('balloon:pass'), false); assert.equal(d.balloonWhy, 'level'); assert.equal(d.balloon.state, 'out');
    assert.equal(d.acts.some((a) => a.act.startsWith('balloon')), false, 'a refusal is not recorded');
    const tip0 = d.rod.tipPos().slice(); let done = false;
    for (let k = 0; k < 14 && !done; k++) { hold(0.15, { advance: -1 }); hold(0.5); done = d.act('balloon:pass'); }
    assert.ok(done, `${seed}: accepted after the scope is drawn back`); assert.ok(Math.hypot(...sub(d.rod.tipPos(), tip0)) < 15);
    assert.ok(d.care.wedged >= 0.5, 'still wedged'); assert.equal(d.balloon.readout().covers, true);
  }
  const [e, ehold] = onBy('c', 2, 2); assert.equal(e.act('balloon:pass'), true, 'revision 2 still passes it there'); ehold(0.2); assert.equal(e.balloon.state, 'in');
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
  // a sealed balloon also keeps the wound's blood beyond it: the fluid plug lies on the way to the wound or on its cell
  const [e, erun] = wedged(3, 'a'); e.act('balloon:pass'); erun(0.5); e.act('balloon:0.3'); erun(5);
  assert.ok(e.balloon.slice === e.bleed.site.cell || e.care.fluid._beyond(e.balloon.slice).includes(e.bleed.site.cell)); assert.ok(e.balloon.readout().hold > 0.9);
});
