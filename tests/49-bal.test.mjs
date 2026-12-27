// The lavage drill (0.30.0): three cases, what their lungs give back, the scored steps, and the same run again from its replay.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anatomy, scopes, scoring } from './helpers.mjs';
import { ReachDrill, rerunReplay } from '../src/drills/drill-reach.js';
import { Autopilot } from '../src/drills/autopilot.js';
import { BAL_CASES, BAL_IDS, BAL_REFS, SEGMENT_WORDS, drawCase } from '../src/drills/bal-cases.js';
import { balNotes } from '../src/drills/bal.js';
import { washShare } from '../src/scope/alveoli.js';
import { potLook } from '../src/ui/pots.js';

const { airway, sdf } = anatomy();
const start = (balCase, o = {}) => new ReachDrill({ airway, sdf, scopes, scoring, presetId: 'standard', seed: 'b7', drill: 'lavage', balCase, mode: 'practice', secretions: 'thick', coughs: 'none', ...o });
/** Drive to a segment and settle in it; then hold there: hold(s, suction). */
function wedge(d, id, dirty = 0) {
  const p = new Autopilot(airway, id), to = () => { const f = p.frame(d.rod, sdf.locate(d.rod.tipPos())), low = d.ticks < dirty * 120; return { ...f, suction: low ? 1 : 0 }; };
  let f;
  for (let n = 0; n < 7200 && !d.scorer.slots[airway.byId[id].slot].entered; n++) d.tick(f = to());
  for (let k = 0; k < 120; k++) d.tick(f = to());
  return (s, suction = 0) => { for (let k = 0; k < s * 120; k++) d.tick({ advance: 0, roll: f.roll, lever: f.lever, suction, buttons: 0 }); };
}
const lavage = (d, hold, n, ml, { suction = 0.45, s = 14 } = {}) => { for (let k = 0; k < n; k++) { assert.ok(d.act(`saline:${ml}`)); hold(ml / 5 + 1.5); hold(s, suction); d.act('pot'); } };
const failed = (B) => B.steps.filter((s) => !s.pass).map((s) => s.n);

test('the cases: a plan, a story and points with sources; the host one names the worst segment of its own run', () => {
  assert.deepEqual(BAL_IDS, ['ild', 'dah', 'host']);
  for (const id of BAL_IDS) {
    const c = BAL_CASES[id]; assert.ok(c.points.length >= 4 && c.refs.every((r) => BAL_REFS[r]) && c.pots && c.story);
    const the = drawCase(id, airway, 3); assert.ok(the.segments.length && !/[{}]/.test(the.story));
  }
  const all = [0, 1, 2, 3].map((n) => drawCase('host', airway, n));
  assert.equal(new Set(all.map((c) => c.segments[0])).size, 4);
  for (const c of all) { assert.ok(c.story.includes(SEGMENT_WORDS[c.segments[0]]) && !c.story.includes(c.segments[0])); assert.deepEqual(c.lung.washes[0].slots, c.segments); }
  assert.equal(drawCase('nope', airway).id, 'ild');
  const w = BAL_CASES.dah.lung.washes[1]; assert.ok(washShare(w, 0) === 0 && washShare(w, 30) < washShare(w, 90) && washShare(w, 90) < washShare(w, 200));
});

test('alveolar haemorrhage done well: every step passes, and each pot is darker than the last', () => {
  const d = start('dah'); d.act('prongs');
  const hold = wedge(d, 'RB5'); assert.equal(d.secretions, 'none', 'the case brings its own');
  assert.ok(d.patient.oxygen.start >= 92 && d.patient.oxygen.start <= 95, `${d.patient.oxygen.start}`);
  lavage(d, hold, 4, 30); d.finish();
  const B = d.summary.bal, P = d.summary.lensCare.lavage.pots.slice(0, 4);
  assert.deepEqual(failed(B), [], JSON.stringify(B.steps, null, 1)); assert.equal(B.of, 7);
  const light = P.map((p) => { const L = potLook(p); return L.rgb[0] + L.rgb[1] + L.rgb[2]; });
  for (let i = 1; i < 4; i++) { assert.ok(P[i].blood / P[i].ml > P[i - 1].blood / P[i - 1].ml * 1.15, `${i}`); assert.ok(light[i] < light[i - 1]); }
  assert.ok(P[0].blood / P[0].ml < 0.05 && P[3].blood / P[3].ml > 0.1);
  // the same again from the replay
  const again = rerunReplay(d.replay, { buildAirway: () => ({ airway, sdf }), scopes, scoring }).drill;
  assert.deepEqual(again.summary.bal, d.summary.bal); assert.equal(again.rod.stateHash(), d.rod.stateHash());
});

test('interstitial disease done badly: secretions sucked up on the way, one short lavage, hard suction', () => {
  const d = start('ild', { seed: 'c2' }), hold = wedge(d, 'LB4', 9.5);
  lavage(d, hold, 1, 60, { suction: 1, s: 20 }); d.finish();
  const B = d.summary.bal; assert.ok(B.steps[0].pass); assert.ok(!B.steps[3].pass && !B.steps[4].pass && !B.steps[5].pass, JSON.stringify(B.steps));
  assert.ok(!B.steps[1].pass && B.dirt.secretionsMl > 0.3 && B.dirt.from.length && !B.dirt.from.some(([id]) => /^LB4|^LB5/.test(id)), JSON.stringify(B.dirt));
});

test('the host: the worst segment gives cloudy pots, another one clear ones and a missed step', () => {
  const d = start('host'), the = d.bal.case, other = the.segments[0] === 'RB9' ? 'LB9' : 'RB9';
  const haze = (dr) => { const p = dr.summary.lensCare.lavage.pots[0]; return p.mucus / p.ml; };
  d.act('prongs'); lavage(d, wedge(d, the.segments[0]), 2, 30); d.finish();
  const e = start('host'); e.act('prongs'); lavage(e, wedge(e, other), 2, 30); e.finish();
  assert.ok(haze(d) > 0.06 && haze(d) > 2 * haze(e), `${haze(d)} ${haze(e)}`);
  assert.ok(d.summary.bal.steps[0].pass && !e.summary.bal.steps[0].pass); assert.match(e.summary.bal.steps[0].items[0].label, /the plan was/);
  assert.ok(d.summary.bal.steps[5].items.some((i) => /share between|for all the tests/.test(i.label)));
});

test('nothing given: every step says so; the practice notes follow the lavage', () => {
  const d = start('ild'), hold = wedge(d, 'RB4'), slot = () => d.scorer.live.slot || airway.byId[d.scorer.live.branch].slot, at = () => balNotes(d.bal, d.care, slot());
  assert.match(at().title, /give an aliquot/); d.act('saline:30'); hold(1); assert.match(at().title, /hold the wedge/); hold(6.5); assert.match(at().title, /draw it back/);
  hold(14, 0.45); assert.match(at().title, /seal the pot/); d.act('pot'); hold(0.1); assert.match(at().title, /give an aliquot/); assert.ok(at().points.some((p) => /Given so far: 30 mL/.test(p)));
  const e = start('ild'); e.tick({ advance: 0.5, roll: 0, lever: 0, suction: 0, buttons: 0 }); assert.match(balNotes(e.bal, e.care, null).title, /get there clean/); e.finish();
  assert.equal(e.summary.bal.passed, 0); assert.ok(e.summary.bal.steps.every((s) => s.items[0].label === 'No lavage was given'));
  const plain = new ReachDrill({ airway, sdf, scopes, scoring, presetId: 'standard', seed: 'b7' }); assert.equal(plain.bal, null); assert.equal(plain.patient.oxygen.start, 98);
});
