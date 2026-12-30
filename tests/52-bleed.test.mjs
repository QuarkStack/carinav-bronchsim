// The bleeding drill (0.32.0): brisk bleeding after a biopsy, the wedge, what is given down the channel, blood that counts against the saturation, and the same run again from its replay.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { anatomy, scopes, scoring, SIM } from './helpers.mjs';
import { ReachDrill, rerunReplay } from '../src/drills/drill-reach.js';
import { Autopilot } from '../src/drills/autopilot.js';
import { BLEED_CASE, BLEED_REFS, BLEED_MODES, drawBleed } from '../src/drills/bleed-case.js';
import { bleedNotes, bleedRemarks, doseRemarks, clock } from '../src/drills/bleed.js';
import { BRISK, TREATMENTS, TREATS, doseMl, doseWorks, holdDose } from '../src/scope/brisk-bleed.js';
import { Oxygen } from '../src/scope/oxygen.js';
import { seedNumber } from '../src/scope/lens-care.js';

const { airway, sdf } = anatomy();
const SOURCES = fs.readFileSync(path.join(SIM, 'docs/sources.md'), 'utf8');
/** A run whose biopsies have just been taken: run(s, frame) goes on from there, with the scope held still unless frame says otherwise. */
function biopsied(seed = 'a', bleedMode = 'usual') {
  const d = new ReachDrill({ airway, sdf, scopes, scoring, presetId: 'standard', seed, drill: 'bleed', mode: 'practice', secretions: 'thick', coughs: 'none', bleedMode });
  const p = new Autopilot(airway, d.bleed.case.slot); let f;
  for (let n = 0; n < 9000 && !d.bleed.site; n++) d.tick(f = p.frame(d.rod, sdf.locate(d.rod.tipPos())));
  assert.ok(d.bleed.site, 'biopsies taken');
  return [d, (s, o = {}) => { for (let k = 0; k < s * 120 && !d.rescue.ends; k++) d.tick({ advance: 0, roll: f.roll, lever: f.lever, suction: 0, buttons: 0, ...o }); }];
}
const inside = (d) => d.scorer.slots[d.bleed.case.slot].inside, note = (d) => bleedNotes(d.bleed, inside(d), d.care).title;

test('the case: one of the basal segments by seed, a story and points with sources, doses that are published', () => {
  const all = [0, 1, 2, 3, 4].map((n) => drawBleed(airway, n)); assert.equal(new Set(all.map((c) => c.slot)).size, 5);
  for (const c of all) assert.ok(c.words && !/[{}]/.test(c.story) && !c.story.includes(c.slot) && c.much >= 0.8 && c.much <= 1.2);
  assert.ok(BLEED_CASE.points.length >= 6 && BLEED_CASE.refs.every((r) => BLEED_REFS[r]));
  assert.deepEqual(TREATS, ['cold', 'txa', 'adr']); assert.equal(TREATMENTS.adr.most, 3);
  for (const id of TREATS) { const T = TREATMENTS[id]; assert.ok(T.min < T.max && T.step > 0 && T.works >= T.min && T.works <= T.max && T.was >= T.min && T.was <= T.max); }
  assert.equal(holdDose('adr', 999), 200); assert.equal(holdDose('cold', -3), 1); assert.equal(holdDose('txa', 149), 100);
  assert.equal(doseMl('adr', 20), 0.2); assert.equal(doseWorks('txa', 1000), 1, 'no drug does more above the dose it works at');
  for (const [k, x] of [...Object.entries(BRISK), ...Object.entries(TREATMENTS)]) {
    assert.ok(x.basis, k); // what each is and where it comes from: docs/sources.md
    assert.ok(SOURCES.includes(`### \`${k}\``), `${k} is not in docs/sources.md`);
  }
  assert.equal(clock(65.4), '1:05'); assert.equal(clock(59.7), '1:00');
  assert.deepEqual(BLEED_MODES, ['usual', 'stubborn']);
  assert.ok(all.every((c) => c.stubborn === false), 'nothing is stubborn unless the mode asks for it');
});

test('the stubborn mode flags about half the seeds and leaves the segment and the rate alone', () => {
  const seeds = []; for (const a of 'abcdefghjkmnpqrstuvwxyz') for (const b of 'abcdefghjkmnpqrstuvwxyz') seeds.push(`${a}${b}qx`);
  const drawn = seeds.map((s) => [drawBleed(airway, seedNumber(s)), drawBleed(airway, seedNumber(s), 'stubborn')]);
  for (const [usual, stub] of drawn) { assert.equal(stub.slot, usual.slot); assert.equal(stub.much, usual.much); assert.equal(usual.stubborn, false); }
  const share = drawn.filter(([, s]) => s.stubborn).length / drawn.length;
  assert.ok(share > 0.4 && share < 0.6, `${share}`);
  // and over every basal segment, not just some of them
  const by = {}; for (const [, s] of drawn) (by[s.slot] ||= [0, 0])[s.stubborn ? 1 : 0]++;
  assert.equal(Object.keys(by).length, 5);
  for (const slot of Object.keys(by)) assert.ok(by[slot][1] / (by[slot][0] + by[slot][1]) > 0.3, slot);
  assert.equal(drawBleed(airway, seedNumber('a'), 'something else').stubborn, false, 'an unknown mode is the usual one');
});

test('nothing bleeds before the biopsies; left alone it fills the lung, and the run ends for the saturation in 3 to 5 minutes', () => {
  const e = new ReachDrill({ airway, sdf, scopes, scoring, presetId: 'standard', seed: 'a', drill: 'bleed', coughs: 'none' });
  assert.ok(!e.act('cold')); e.tick({ advance: 0.5, roll: 0, lever: 0, suction: 0, buttons: 0 }); assert.ok(!e.act('cold'), 'nothing to treat yet'); assert.match(note(e), /go to R|go to L/);
  assert.equal(e.secretions, 'none'); e.finish(); assert.equal(e.summary.bleed.biopsyS, null); assert.match(bleedRemarks(e.summary.bleed)[0].text, /no biopsies/);
  const [d, run] = biopsied(); assert.deepEqual(d.bleed.take(), ['biopsy']);
  run(20, { advance: -1 }); assert.match(note(d), /wedge the scope/); run(320, { lever: 0 });
  assert.equal(d.rescue.ends, 'desat'); d.finish();
  const b = d.summary.bleed; assert.ok(b.forS > 180 && b.forS < 300, `${b.forS}`); assert.ok(b.lostMl > 100 && !b.stopped && b.ends === 'desat');
});

test('the wedge alone stops it in three minutes; letting go too soon loosens the clot', () => {
  const [d, run] = biopsied(); run(1); assert.ok(d.care.wedged > 0.9); assert.match(note(d), /Hold the wedge/);
  // (the bleeding by itself from here on: the scope, which takes most of the time, does not move)
  const S = d.bleed.site, C = d.care, tick = (s, slice) => { for (let k = 0; k < s * 20 && !S.stopped; k++) S.step(0.05, slice, C.tipR); };
  tick(100, C.slice); const seal = S.seal; assert.ok(seal > 0.5 && !S.stopped); tick(15, -1); assert.ok(S.seal < seal - 0.5, `${S.seal}`);
  const before = S.t; tick(400, C.slice); assert.ok(S.stopped && S.t - before > 120 && S.t - before < 185, `${S.t - before}`);
  const [e, on] = biopsied(); e.bleed.site.seal = 0.98; on(5); assert.ok(e.bleed.site.stopped); assert.match(note(e), /has stopped/); e.finish();
  const b = e.summary.bleed; assert.ok(b.lostMl < 5 && b.wedge.lost === 0 && b.low >= 95); assert.ok(bleedRemarks(b).every((r) => r.ok)); assert.equal(e.summary.lensCare.bleeding.stopped, true);
});

test('a stubborn seed slows but never seals, however long the wedge is held and whatever is given', () => {
  // the same seed both ways: 'a' is one of the stubborn ones, so only the mode differs
  const [ord, ordRun] = biopsied('a'), [d, run] = biopsied('a', 'stubborn');
  assert.equal(d.bleedMode, 'stubborn'); assert.equal(d.header.bleedMode, 'stubborn'); assert.equal(ord.header.bleedMode, undefined);
  assert.equal(ord.bleed.case.slot, d.bleed.case.slot); assert.ok(!ord.bleed.site.stubborn && d.bleed.site.stubborn);
  ordRun(1); run(1); assert.ok(d.care.wedged > 0.9 && ord.care.wedged > 0.9);
  // the bleeding from here on, held wedged with everything given, as the drill would (the scope does not move)
  const hold = (D, s) => { const S = D.bleed.site, C = D.care; for (let k = 0; k < s * 20 && !S.stopped; k++) S.step(0.05, C.slice, C.tipR); };
  for (const D of [ord, d]) for (const [id, dose] of [['cold', 10], ['txa', 100], ['adr', 100]]) D.bleed.site.give(id, D.care.slice, 1, dose);
  hold(ord, 300); assert.ok(ord.bleed.site.stopped && ord.bleed.site.stoppedS < 180, `the ordinary one seals: ${ord.bleed.site.stoppedS}`);
  const S = d.bleed.site;
  hold(d, 300);
  assert.ok(!S.stopped && S.t > 300, 'the stubborn one is still bleeding after five minutes');
  assert.ok(S.seal > 0.7 && S.seal <= BRISK.holdsAtMost.value + 1e-9, `it seals only to holdsAtMost: ${S.seal}`);
  const was = S.lost; hold(d, 60); const wedged = (S.lost - was) / 60;
  assert.ok(wedged > 0.003 && wedged < 0.05, `slowed to a seep behind the wedge, but it keeps coming: ${(wedged * 60).toFixed(2)} mL a minute`);
  // let the wedge go and it runs several times faster: the wedge, not the clot, is what is holding it
  const before = S.lost; for (let k = 0; k < 600; k++) S.step(0.05, -1, 0);
  const loose = (S.lost - before) / 30;
  assert.ok(loose > 3 * wedged, `${(loose * 60).toFixed(2)} mL a minute with the wedge let go, against ${(wedged * 60).toFixed(2)} behind it`);
});

test('a stubborn run says so in the results and in practice mode, and replays the same', () => {
  const [d, run] = biopsied('a', 'stubborn');
  run(1); d.act('cold:10'); run(40); d.act('txa:100'); run(40); d.act('adr:100'); run(80);
  assert.match(note(d), /Hold the wedge/);
  assert.ok(bleedNotes(d.bleed, inside(d), d.care).points.some((p) => /not settling/.test(p)), 'practice mode stops asking for more of the same');
  d.finish();
  const b = d.summary.bleed;
  assert.ok(b.stubborn && !b.stopped && b.treats.length === 3);
  assert.ok(bleedRemarks(b).some((r) => !r.ok && /never settled/.test(r.text) && r.text.includes(b.slot)));
  const again = rerunReplay(d.replay, { buildAirway: () => ({ airway, sdf }), scopes, scoring }).drill;
  assert.equal(again.bleedMode, 'stubborn');
  assert.deepEqual(again.summary.bleed, b); assert.equal(again.rod.stateHash(), d.rod.stateHash());
});

test('cold saline, tranexamic acid and adrenaline into the wedge shorten it; the heart races; three doses at the most; suction on the clot starts it again', () => {
  const [d, run] = biopsied('b'); assert.ok(d.act('cold')); assert.ok(!d.act('txa'), 'one at a time'); run(20); d.act('txa'); run(15); d.act('adr'); run(90);
  const S = d.bleed.site; assert.ok(S.stopped && S.stoppedS < 145, `${S.stoppedS}`); assert.ok(d.patient.races > 15);
  assert.ok(d.act('adr')); run(1); assert.ok(d.act('adr')); run(1); assert.ok(!d.act('adr'), 'no fourth');
  run(5, { suction: 1 }); assert.ok(!S.stopped && S.again === 1); assert.ok(d.bleed.take().includes('again')); d.finish();
  const b = d.summary.bleed; assert.equal(b.treats.length, 5); assert.ok(b.treats.slice(0, 3).every((t) => t.reached === 1 && t.kept > 0.9)); assert.ok(b.treats[4].kept < 0.9, 'sucked up again');
  assert.equal(d.summary.lensCare.treatments, 5); assert.ok(bleedRemarks(b).some((r) => !r.ok && /fresh clot/.test(r.text)));
  // the same again from the replay
  const again = rerunReplay(d.replay, { buildAirway: () => ({ airway, sdf }), scopes, scoring }).drill;
  assert.deepEqual(again.summary.bleed, b); assert.equal(again.rod.stateHash(), d.rod.stateHash());
});

test('a dose given from the bronchus intermedius hardly gets there', () => {
  const [d, run] = biopsied('b'); run(5, { advance: -0.5 }); d.act('adr'); run(2); d.finish();
  const b = d.summary.bleed; assert.ok(b.treats[0].reached < 0.3); assert.ok(bleedRemarks(b).some((r) => !r.ok && /little or nothing/.test(r.text)));
});

test('blood counts against the saturation wherever it lies, and sucking it back lessens the fall; a lavage is as it was', () => {
  const O = new Oxygen(), go = (s, o) => { for (let k = 0; k < s * 20; k++) O.step(0.05, 1, o); };
  go(240, { bloodMl: 100 }); const low = O.spo2, drop = O.drop; assert.ok(drop > 6.5 && drop < 7.2, `${drop}`); go(120, { bloodMl: 30 }); assert.ok(O.drop < 2.5 && O.spo2 > low, `${O.drop} ${O.spo2}`);
  const lavage = (after) => { const L = new Oxygen(); for (let k = 0; k < 3600; k++) L.step(0.05, 1, { lungMl: k < 2400 ? 100 : after }); return L.drop; };
  assert.equal(lavage(30), lavage(100));
  const plain = new ReachDrill({ airway, sdf, scopes, scoring, presetId: 'standard', seed: 'a' }); assert.equal(plain.bleed, null); assert.ok(!plain.act('cold')); assert.equal(plain.care.fluid.set.clotS, 300);
});

test('the dose chosen goes down the channel, counts in what it does, and is kept in the results; a bare act takes the dose of 0.32.0', () => {
  const [d, run] = biopsied('b');
  assert.ok(d.act('cold')); run(5);
  assert.equal(d.bleed.site.doses[0].dose, TREATMENTS.cold.was, 'a replay of 0.32.0 keeps its 10 mL');
  assert.ok(!d.act('cold:999x'), 'anything else is not an act');
  assert.ok(d.act('cold:2')); run(20); assert.ok(d.act('cold:20')); run(20);
  const [, two, three] = d.bleed.site.doses;
  assert.equal(two.dose, 2); assert.equal(three.dose, 20);
  assert.equal(two.works, 0.4); assert.equal(three.works, 1, 'above 5 mL it does no more');
  const slow = d.patient.races;
  assert.ok(slow < -5, `cold saline slows the heart: ${slow}`);
  assert.ok(d.act('adr:200')); run(60);
  assert.ok(d.patient.races > slow + 15, `and the adrenaline drives it back up: ${slow} to ${d.patient.races}`);
  d.finish();
  assert.deepEqual(d.summary.bleed.treats.map((t) => [t.id, t.dose]), [['cold', 10], ['cold', 2], ['cold', 20], ['adr', 200]]);
});

test('the results judge the doses against the published ones, whatever the sim made of them', () => {
  const at = (id, dose, t) => ({ id, dose, at: t, reached: 1, kept: 1 });
  const text = (ts) => doseRemarks(ts).map((r) => `${r.ok ? '+' : '-'} ${r.text}`).join('\n');
  const good = text([at('cold', 10, 5), at('txa', 100, 40), at('adr', 100, 80)]);
  assert.ok(!/^-/m.test(good), good);
  const bad = text([at('cold', 1, 5), at('adr', 200, 20), at('txa', 500, 40)]);
  assert.match(bad, /The cold saline dose was under 5 mL/);
  assert.match(bad, /200 mcg is the most to give at once/);
  assert.match(bad, /trial that supports it used 100 mg/);
  assert.match(bad, /before tranexamic acid/);
  assert.match(text([at('adr', 100, 5)]), /no cold saline first/);
  assert.match(text([at('cold', 20, 5), at('cold', 20, 20), at('cold', 20, 40)]), /There is no agreed ceiling/);
  assert.match(text([at('cold', 5, 1), at('adr', 200, 5), at('adr', 200, 9), at('adr', 200, 14)]), /600 mcg in all, the largest dose 200 mcg/);
});
