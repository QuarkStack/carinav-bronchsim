// The cues of a bleed that will not settle (0.36.0): the blood that comes straight back, blood outside the lobe, the patient getting
// worse; the rate that follows the heartbeat; blood that sets off coughing; and a run without them playing exactly as 0.35.0 did.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { anatomy, scopes, scoring } from './helpers.mjs';
import { ReachDrill, rerunReplay } from '../src/drills/drill-reach.js';
import { Autopilot } from '../src/drills/autopilot.js';
import { CUES, CUE_WORDS, CUE_NAMES, cuesOf, cueDetail } from '../src/drills/bleed-cues.js';
import { bleedNotes, bleedRemarks, clock } from '../src/drills/bleed.js';
import { drawBleed } from '../src/drills/bleed-case.js';
import { seedNumber } from '../src/scope/lens-care.js';

const { airway, sdf } = anatomy();
/** A run whose biopsies have just been taken, with the cues on: run(s, frame) goes on from there, the scope held still unless frame says otherwise. */
function biopsied(seed = 'a', bleedMode = 'higher', o = {}) {
  const d = new ReachDrill({ airway, sdf, scopes, scoring, presetId: 'standard', seed, drill: 'bleed', mode: 'practice', secretions: 'thick', coughs: 'none', bleedMode, cues: true, ...o });
  const p = new Autopilot(airway, d.bleed.case.slot); let f;
  for (let n = 0; n < 9000 && !d.bleed.site; n++) d.tick(f = p.frame(d.rod, sdf.locate(d.rod.tipPos())));
  assert.ok(d.bleed.site, 'biopsies taken');
  const tick = (x = {}) => d.tick({ advance: 0, roll: f.roll, lever: f.lever, suction: 0, buttons: 0, ...x });
  return [d, (s, x = {}) => { for (let k = 0; k < s * 120 && !d.rescue.ends; k++) tick(x); }, tick];
}
/** The wedge held with cold saline, tranexamic acid and adrenaline given, s seconds from the first of them. */
function trial(d, run, s = 185) { run(1); d.act('cold:10'); run(20); d.act('txa:100'); run(20); d.act('adr:100'); run(s - 41); }
/** Ease the wedge and clear the view with suction for s seconds; the suction stops at the end. */
function look(run, s = 3) { run(0.5, { advance: -1 }); run(s, { suction: 1 }); }

test('the numbers of the cues each have a basis and a note, and match the plan: 3 min, 0.5 mL outside the lobe, 0.1 mL in the other lung, 3 points', () => {
  for (const [k, x] of Object.entries(CUES)) { assert.ok(['estimate', 'literature', 'guideline'].includes(x.basis), k); assert.ok(x.note && x.note.length > 20, k); }
  assert.equal(CUES.trialS.value, 180); assert.equal(CUES.trialS.basis, 'literature');
  assert.equal(CUES.refillS.value, 3); assert.equal(CUES.spillMl.value, 0.5); assert.equal(CUES.otherMl.value, 0.1); assert.equal(CUES.driftBy.value, 3);
  assert.deepEqual(Object.keys(CUE_NAMES), ['refill', 'spill', 'drift']);
  assert.match(CUE_WORDS.drift('spo2'), /3 points/); assert.match(CUE_WORDS.drift('cough'), /coughing/);
});

test('a bleed that never settles comes straight back after a fair trial, the wedge eased and the suction stopped (cue 2); one that has settled does not', () => {
  const [d, run] = biopsied('a', 'higher'); assert.ok(d.bleed.site.stubborn);
  trial(d, run); const S = d.bleed.site, K = d.bleed.cues;
  assert.ok(d.care.wedged > 0.9 && !S.stopped && K.at.refill === null && K._run >= CUES.trialS.value, `held ${K._run}`);
  assert.equal(K.look, null, 'no look yet');
  look(run); const off = S.t; assert.ok(K.look && !K.look.early && K.look.heldS >= CUES.trialS.value, JSON.stringify(K.look));
  assert.equal(K.at.refill, null, 'while the suction is on there is nothing to judge');
  run(5);
  const R = K.at.refill; assert.ok(R, 'the blood came back'); assert.ok(R.at - off > 0 && R.at - off <= CUES.refillS.value + 0.1, `${R.at - off} s after the suction stopped`);
  assert.ok(R.ml >= CUES.refillMl.value && R.heldS >= CUES.trialS.value); assert.equal(K.look.back, true);
  assert.ok(d.bleed.take().includes('cue-refill'));
  assert.equal(K.at.spill, null, 'the wedge kept it in the lobe'); assert.equal(K.at.drift, null);
  // practice: the panel names it, and the title and the lines change with it; the wedge eased after a fair trial is not "let go too soon"
  const n = bleedNotes(d.bleed, true, d.care); assert.match(n.points[0], /^At \d+:\d\d: The blood came straight back/); assert.match(n.id, /-r$/);
  d.finish(); const b = d.summary.bleed;
  assert.deepEqual(cuesOf(b.cues).map((c) => c.kind), ['refill']); assert.equal(b.wedge.lost, 0, 'a look after a fair trial is not a wedge let go');
  assert.match(cueDetail(cuesOf(b.cues)[0], clock), /mL back within 3 s of the suction stopping, after a wedge held 3:/);
  assert.ok(bleedRemarks(b).some((r) => r.ok && /stayed inside the bleeding lobe/.test(r.text)));
  // the same seed as an ordinary bleed has settled by then: nothing comes back
  const [e, again] = biopsied('a', 'easy'); assert.ok(!e.bleed.site.stubborn);
  trial(e, again); assert.ok(e.bleed.site.stopped); look(again); again(6);
  assert.equal(e.bleed.cues.at.refill, null); assert.equal(e.bleed.cues.look.back, false); assert.ok(!e.bleed.cues.look.early);
});

test('a look that is early, or with the suction never let go, or with the wedge still on, fires nothing; suction on a wedge is counted', () => {
  const [d, run] = biopsied('a', 'higher'), K = d.bleed.cues;
  run(1); d.act('cold:10'); run(59); look(run); run(6);
  assert.ok(K.look.early, 'under three minutes'); assert.equal(K.look.back, true, 'it did come back'); assert.equal(K.at.refill, null, 'but the trial was not a fair one');
  d.finish(); assert.equal(d.summary.bleed.wedge.lost, 1, 'and the wedge was let go too soon'); assert.match(bleedRemarks(d.summary.bleed).map((r) => r.text).join(' '), /let go once/);
  const [e, again] = biopsied('a', 'higher'), L = e.bleed.cues;
  trial(e, again); again(0.5, { advance: -1 }); again(9, { suction: 1 });
  assert.ok(L.look && L.at.refill === null, 'suction held on all the time: nothing to judge until it stops'); again(5); assert.ok(L.at.refill);
  const [f, third] = biopsied('a', 'higher'), M = f.bleed.cues;
  third(1); third(4, { suction: 1 }); assert.ok(M.suckedS > 3.5 && M.suckedS < 4.2, `${M.suckedS}`); assert.equal(M.look, null, 'still wedged: not a look'); assert.equal(M.at.refill, null);
  f.finish(); assert.ok(Math.abs(f.summary.bleed.cues.suckedS - M.suckedS) < 0.06);
});

test('a stubborn site bleeds with the heartbeat, by +50% to -30%, and the mean rate is what it was; an ordinary one is steady; with or without moves', () => {
  const rates = (cues, moves, mode) => {
    const [d, , tick] = biopsied('a', mode, { cues, moves }), S = d.bleed.site, out = []; let was = S.lost;
    for (let k = 0; k < 12 * 120; k++) { tick(); out.push(S.lost - was); was = S.lost; }
    return { out, lost: S.lost, d };
  };
  for (const moves of ['none', 'usual']) {
    const a = rates(true, moves, 'higher'), b = rates(false, moves, 'higher'), r = [];
    for (let i = 240; i < a.out.length; i++) if (b.out[i] > 0) r.push(a.out[i] / b.out[i]);
    const hi = Math.max(...r), lo = Math.min(...r), mean = r.reduce((x, y) => x + y, 0) / r.length;
    assert.ok(hi > 1.4 && hi <= 1.52 && lo < 0.8 && lo >= 0.68, `${moves}: ${lo} to ${hi}`);
    assert.ok(Math.abs(mean - 1) < 0.02, `the mean is the same: ${mean}`);
    assert.ok(Math.abs(a.lost - b.lost) < 0.03 * b.lost, `${a.lost} against ${b.lost}`);
  }
  const x = rates(true, 'none', 'easy'), y = rates(false, 'none', 'easy'); assert.equal(x.lost, y.lost, 'an ordinary bleed does not follow the beat');
  assert.ok(x.d.patient.pulse >= -0.61 && x.d.patient.pulse <= 1, `${x.d.patient.pulse}`);
});

test('blood outside the bleeding lobe comes to 0.5 mL (cue 3), is told apart from the other lung, and a held wedge keeps it in', () => {
  const [d, run] = biopsied('a', 'higher'), K = d.bleed.cues, F = d.care.fluid, B = airway.branches, cells = F.grid.cells;
  assert.equal(K.lobe, 'RLL'); assert.equal(K.side, 'R');
  const trachea = cells.findIndex((c) => B[c.branch] && B[c.branch].level === 'trachea'), left = K.where.indexOf(2);
  assert.ok(trachea >= 0 && K.where[trachea] === 1, 'the trachea is outside the lobe, in no lung'); assert.ok(left >= 0 && B[cells[left].branch].side === 'L');
  assert.equal(K.where[d.bleed.site.cell], 0, 'the cell that bleeds is in the lobe');
  run(0.3); assert.equal(K.out, 0);
  F.seep(trachea, 0.3); run(0.2); assert.ok(K.out > 0.29 && K.out < 0.31 && K.at.spill === null, `${K.out}`);
  F.seep(trachea, 0.3); run(0.2); assert.ok(K.at.spill && K.at.spill.ml >= 0.5, JSON.stringify(K.at.spill)); assert.ok(d.bleed.take().includes('cue-spill'));
  assert.equal(K.other, 0, 'none of it is in the other lung'); assert.equal(K.otherAt, null);
  F.seep(left, 0.15); run(0.2); assert.ok(K.other >= 0.1 && K.otherAt !== null);
  d.finish(); const c = d.summary.bleed.cues; assert.ok(c.other && c.otherMl >= 0.1 && c.outMl >= 0.7, JSON.stringify(c));
  assert.ok(bleedRemarks(d.summary.bleed).some((r) => !r.ok && /Blood reached the other lung/.test(r.text)));
  assert.match(cueDetail(cuesOf(c)[0], clock), /mL outside the lobe/);
  // a left-sided bleed: the right lung is the other one
  const seed = 'abcdefghjkmnpqrstuvwxyz'.split('').find((s) => drawBleed(airway, seedNumber(s)).slot.startsWith('L'));
  const [l] = biopsied(seed, 'easy'); assert.equal(l.bleed.cues.side, 'L'); assert.ok(cells.some((c, i) => l.bleed.cues.where[i] === 2 && B[c.branch].side === 'R'));
  // wedged and treated, it stays in the lobe for the whole trial
  const [e, again] = biopsied('a', 'higher'); trial(e, again); assert.equal(e.bleed.cues.peakOut, 0); assert.equal(e.bleed.cues.at.spill, null);
});

test('left alone the blood leaves the lobe in about 20 s: the coughing starts and then the saturation falls (cue 4), and the heart rate alone does not fire it', () => {
  const [d, run] = biopsied('a', 'always', { coughs: 'usual' }), K = d.bleed.cues;
  assert.equal(d.patient.count.by.blood, 0); assert.equal(d.header.cues, true);
  run(45, { advance: -1 });
  assert.ok(K.at.spill && K.at.spill.at > 10 && K.at.spill.at < 35, JSON.stringify(K.at.spill));
  assert.ok(K.at.drift && K.at.drift.by === 'cough', JSON.stringify(K.at.drift)); assert.ok(K.at.drift.at >= K.at.spill.at, 'blood has to be out of the lobe first');
  assert.ok(d.patient.count.by.blood >= 1 && d.patient.count.bouts >= d.patient.count.by.blood);
  assert.ok(d.bleed.take().includes('cue-drift'));
  d.finish(); assert.match(JSON.stringify(d.summary.patient.by), /"blood":\d/);
  // with the cough off the saturation is what shows it, three points down from where it began
  const [e, again] = biopsied('a', 'always', { coughs: 'none' }), L = e.bleed.cues, P = e.patient.oxygen;
  again(120, { advance: -1 });
  assert.equal(e.patient.count.by.blood, 0, 'no fit with the cough off'); assert.ok(L.at.drift && L.at.drift.by === 'spo2', JSON.stringify(L.at.drift));
  assert.ok(L.at.drift.spo2 <= P.start - CUES.driftBy.value, `${L.at.drift.spo2} from ${P.start}`); assert.ok(L.at.drift.at > L.at.spill.at);
  // adrenaline speeds the heart and the monitor says so; the cue does not come of that
  const [f, third] = biopsied('a', 'higher'), M = f.bleed.cues, rest = f.patient.bpmAt(f.patient.oxygen.spo2);
  third(1); f.act('adr:200'); third(60); assert.ok(f.patient.bpmAt(f.patient.oxygen.spo2) >= rest + 5, 'the pulse is up');
  assert.equal(M.at.drift, null); assert.ok(f.patient.oxygen.spo2 >= 90);
});

test('numbing the trachea makes the cough that blood sets off less likely', () => {
  const run1 = (feel) => {
    const [d, run] = biopsied('a', 'always', { coughs: 'usual' });
    d.patient.feel.trachea = feel; d.patient._feels.trachea = feel;
    run(40, { advance: -1 }); return d.patient.count.by.blood;
  };
  const awake = run1(1), numb = run1(0.1);
  assert.ok(awake >= 1, `${awake}`); assert.ok(numb < awake, `numbed ${numb}, awake ${awake}`);
});

test('a run with the cues writes them in its header and plays again to the same summary; a run without them is exactly what 0.35.0 gave', () => {
  const [d, run] = biopsied('a', 'higher'); trial(d, run); look(run); run(8); run(30, { advance: -1 });
  d.finish(); const b = d.summary.bleed; assert.equal(d.header.cues, true); assert.ok(b.cues && b.cues.refill);
  const again = rerunReplay(d.replay, { buildAirway: () => ({ airway, sdf }), scopes, scoring }).drill;
  assert.equal(again.cues, true); assert.deepEqual(again.summary.bleed, b); assert.equal(again.rod.stateHash(), d.rod.stateHash());
  // without it: nothing in the header, nothing extra in the summary, and the same numbers as before (0.35.0's, to the last digit)
  const plain = (seed, mode, o, play) => {
    const [x, go] = biopsied(seed, mode, { cues: false, ...o }); play(x, go); x.finish();
    assert.equal(x.header.cues, undefined); assert.equal(x.summary.bleed.cues, undefined); assert.equal(x.patient.count.by.blood, undefined); assert.equal(x.patient.pulse, 0);
    const bleed = { ...x.summary.bleed }; return crypto.createHash('md5').update(JSON.stringify([bleed, x.summary.patient, x.summary.lensCare, x.rod.stateHash()])).digest('hex');
  };
  assert.equal(plain('a', 'higher', {}, (x, go) => { trial(x, go, 191); look(go); go(8); }), 'cf9c3ef02cb3eafdfc38590a0ddf9a01');
  const old = { overrides: { motion: { breath: 0.75 } } }; // (breathing was at 0.75 of the published size until 0.36.1)
  assert.equal(plain('b', 'easy', { moves: 'usual', coughs: 'usual', ...old }, (x, go) => { go(1); x.act('cold'); go(20); x.act('txa'); go(15); x.act('adr'); go(90); go(5, { suction: 1 }); go(10); }), '54f4e035b0e323e083cd7cebb20857f7');
  assert.equal(plain('a', 'always', { moves: 'usual', coughs: 'usual', ...old }, (x, go) => { go(60, { advance: -1 }); }), '0fa519a33882e4191f06db036d1050ee');
});
