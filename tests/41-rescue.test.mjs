// The bedside and the emergency of a laryngospasm (24/12/2026): the way out of the patient and back, the gauze, what each step
// does and when it counts, how the oxygen falls and comes back, when the team takes over, and that a replay does it all again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { anatomy, scopes, scoring, SIM } from './helpers.mjs';
import { Oxygen, OXYGEN, OXYGEN_TUNING, saturation } from '../src/scope/oxygen.js';
import { ACTS, RESCUE, Rescue } from '../src/scope/rescue.js';
import { ReachDrill, optionsOf, rerunReplay } from '../src/drills/drill-reach.js';
import { BTN } from '../src/input/control-frame.js';
import { cardOf, choicesOf, LINES, ENDS } from '../src/ui/bedside-card.js';

const DT = 1 / 120, still = { advance: 0, roll: 0, lever: 0, suction: 0, buttons: 0 };
const SOURCES = fs.readFileSync(path.join(SIM, 'docs/sources.md'), 'utf8');
const { airway, sdf } = anatomy([], { upper: true });
const drill = (o = {}) => new ReachDrill({ airway, sdf, scopes, scoring, presetId: 'standard', start: 'mouth', spasm: true, seed: 'r-1', autoFinish: false, ...o });
const go = (d, s, f = {}) => { for (let k = 0; k < Math.round(s / DT) && !d.rescue.ends; k++) d.tick({ ...still, ...f }); return d; };
/** Started and drawn right out of the patient. */
const outside = (o) => go(drill(o), 2, { advance: -1 });
const shock = (d) => { d.patient.spasm.irritate(9, 'cords', 'touch'); go(d, 0.1); assert.ok(d.patient.spasm.shut); return d; };

test('the oxygen: a well patient stays at 97 to 98%; with the cords shut the monitor reads 90% within a minute and 70% after about a minute and a half, late as it is', () => {
  const o = new Oxygen(), run = (s, air, mask) => { for (let k = 0; k < s / DT; k++) o.step(DT, air, { mask }); return o.spo2; }, real = () => 100 * saturation(o.p)[0];
  assert.ok(o.spo2 >= 97); assert.equal(run(60, 1, false), o.spo2); const well = o.spo2;
  assert.ok(run(20, 0, false) >= well - 3, `${o.spo2}% after 20 s`); assert.ok(o.spo2 - real() >= 2, 'it reads better than it is');
  run(26, 0, false); assert.ok(o.spo2 <= 91 && o.spo2 >= 88, `${o.spo2}% after 46 s`); const at = real(); run(48, 0, false); assert.ok(o.spo2 <= 72 && o.spo2 >= 67, `${o.spo2}% after 94 s`);
  assert.ok(at - real() > 0.8 * 20 && at - real() < 0.8 * 40, `${at - real()} in 48 s: 20 to 40% a minute, as published`);
});

test('the oxygen comes back: with 100% oxygen the finger is back from 90% in about half a minute, as measured (29 s, Choi 2010); breathing by themselves it takes twice as long', () => {
  const back = (from, mask, to) => { const o = new Oxygen(); while (o.spo2 > from) o.step(DT, 0); let s = 0, low = from; do { o.step(DT, 1, { mask }); s += DT; low = Math.min(low, o.spo2); } while (o.spo2 < to || s < 3); return { s, low }; };
  const mask = back(90, true, 98), alone = back(90, false, 97); assert.ok(mask.s > 21 && mask.s < 37, `${mask.s} s`); assert.ok(alone.s > 1.5 * mask.s && alone.s < 80, `${alone.s} s`); assert.ok(alone.low < 90, 'it goes on falling after the cords have opened');
  assert.ok(back(80, true, 95).s < 35); assert.ok(back(80, false, 95).s < 60);
  for (const k in OXYGEN) assert.ok(OXYGEN[k].basis, k); // what each is and where it comes from: docs/sources.md
  for (const k in OXYGEN) assert.ok(SOURCES.includes(`### \`${k}\``), `${k} is not in docs/sources.md`);
  for (const k in RESCUE) assert.ok(RESCUE[k].basis && RESCUE[k].note, k);
});

test('against shut cords the picture tugs a little and unevenly, and settles once they open; without a spasm nothing of it', () => {
  const d = go(drill(), 1, { advance: 0.5 }); assert.deepEqual(d.patient.look.jolt, [0, 0, 0]); shock(d); const seen = []; for (let k = 0; k < 40; k++) { go(d, 0.25); seen.push(Math.hypot(...d.patient.look.jolt)); }
  assert.ok(Math.max(...seen) > 0.01 && Math.max(...seen) < 0.13, `${Math.max(...seen)} rad`); assert.ok(new Set(seen).size > 30); d.patient.spasm.left = 1e-6; go(d, 1); if (!d.patient.cough) assert.deepEqual(d.patient.look.jolt, [0, 0, 0]);
});

test('held right back, the scope comes out of the patient; its own controls then do nothing until it goes back in', () => {
  const d = drill(); while (d.rod.insertion > 0.4) go(d, DT, { advance: -1 }); go(d, 0.5, { advance: -1 }); assert.equal(d.rescue.out, false, 'it takes a moment'); go(d, 0.3, { advance: -1 }); assert.equal(d.rescue.out, true); assert.equal(d.readout().out, true);
  const at = d.rod.insertion; go(d, 1, { advance: 1, suction: 1, buttons: BTN.flush | BTN.spray }); assert.equal(d.rod.insertion, at); assert.equal(d.care.count.salineMl + d.care.count.doses + d.care.count.suctionS, 0);
  assert.equal(d.act('mask'), true); assert.equal(d.rescue.mask, true); assert.equal(d.act('in'), true); assert.equal(d.rescue.mask, false, 'the mask comes off first'); assert.equal(d.act('wipe'), false);
  go(d, 0.5, { advance: 1 }); assert.equal(d.rod.insertion, at, 'on its way'); go(d, 1.5, { advance: 1 }); assert.equal(d.rescue.out, false); assert.ok(d.rod.insertion > at + 10);
  for (const id of ['mask', 'wipe', 'in', 'nonsense']) assert.equal(d.act(id), false, `${id} with the scope in`);
  go(d, 6, { advance: -1 }); assert.equal(d.rescue.out, true, 'and out again');
});

test('the gauze: the lens is clean a moment after it is chosen, and not before; a trachea start has it too', () => {
  const { airway: a, sdf: s } = anatomy();
  for (const o of [{}, { airway: a, sdf: s, start: 'trachea' }]) {
    const d = outside(o); d.care.dirty('clot'); go(d, 3); assert.ok(d.care.dirt() > 0.5); d.act('wipe'); go(d, 0.3); assert.ok(d.care.dirt() > 0.5); go(d, 0.4); assert.ok(d.care.dirt() < 0.01);
    assert.equal(d.finish().lensCare.cleared.gauze, 1); assert.deepEqual(d.summary.acts.map((e) => e.act), ['wipe']);
  }
});

test('the lens cools while the scope is out, and fogs on the way back in, from the mouth or from the trachea; not after a moment', () => {
  const { airway: a, sdf: s } = anatomy();
  for (const o of [{}, { airway: a, sdf: s, start: 'trachea' }]) {
    const fog = (out) => { const d = outside(o); d.care.lensC = 37; go(d, out); assert.equal(d.act('in'), true); let most = 0; for (let k = 0; k < 40; k++) { go(d, 0.1, { advance: 1 }); most = Math.max(most, d.care.fog); } return most; };
    const [soon, late] = [fog(6), fog(90)]; assert.ok(soon < 0.02 && late > 0.2, `${soon} ${late}`);
  }
});

test('every step at once: the cords open within half a minute, SpO2 stays above 90%, and the scope may go back in', () => {
  const d = shock(outside()); go(d, 3); d.act('help'); go(d, 2); d.act('mask'); go(d, 60, { buttons: BTN.jaw });
  const [s] = d.rescue.spasms; assert.ok(s.over > 12 && s.over < 32, JSON.stringify(s)); assert.ok(s.low > 90); assert.equal(d.rescue.ends, null); assert.ok(d.rescue.there);
  assert.deepEqual([s.clear, s.help, s.mask, s.jaw, s.sedate, s.by, s.where].map((x) => (typeof x === 'number' ? Math.round(x) : x)), [0, 3, 5, 5, null, 'touch', 'cords']);
  assert.equal(d.act('in'), true); go(d, 2, { advance: 1 }); assert.ok(d.rod.insertion > 5);
  assert.deepEqual(d.finish().patient.spasm.each, [s]); assert.equal(d.summary.patient.spasm.ends, undefined);
});

test('nothing done: the emergency team takes over at the level that ends a run with the cords shut; help called for but nothing else: half a minute after it comes; and a second spasm ends it too', () => {
  const a = shock(outside()); go(a, 300); assert.equal(a.rescue.ends, 'hypoxia'); assert.equal(a.rescue.spasms[0].low, OXYGEN_TUNING.endsSpo2); assert.ok(a.patient.spasm.shut); assert.equal(a.finish().patient.spasm.ends, 'hypoxia');
  const b = shock(outside()); b.act('help'); assert.equal(b.act('help'), false, 'once'); go(b, 300); assert.equal(b.rescue.ends, 'team'); assert.ok(Math.abs(b.rescue.t - 2.1 - RESCUE.helpS.value - RESCUE.worksS.value) < 1, `${b.rescue.t} s`);
  // help called part-way through: the team gives the same half minute from when it gets there, so the saturation reaches the level first (27/12/2026)
  for (const after of [10, 20, 30]) { const h = shock(outside()); go(h, after); h.act('help'); go(h, 300); assert.equal(h.rescue.ends, 'hypoxia', `help after ${after} s`); assert.equal(h.patient.oxygen.spo2, OXYGEN_TUNING.endsSpo2); }
  // a patient whose own lung disease puts them at or under a level is not ended before they have fallen at all (27/12/2026)
  for (const ill of [0, 10, 14, 20]) {
    const O = new Oxygen({}, ill), R = new Rescue({ spasm: null, oxygen: O }, { wipe() {}, update() {} });
    for (let k = 0; k < 30 / DT; k++) { O.step(DT, 1, {}); R.update(DT, 50, false); }
    assert.equal(R.ends, null, `starting at ${O.start}%`);
    assert.equal(O.spo2 <= OXYGEN_TUNING.endsFluidSpo2, ill >= 13, `${O.spo2}% with ${ill}% of lung disease`);
  }
  const c = shock(outside()); c.act('mask'); go(c, 40, { buttons: BTN.jaw }); assert.equal(c.patient.spasm.shut, false); shock(c); assert.equal(c.rescue.ends, null); go(c, 10); assert.equal(c.rescue.ends, 'again'); assert.equal(c.rescue.spasms.length, 2);
});

test('treated late: the cords open, but after a fall below 85% the procedure stops; deeper sedation helps by itself, and makes another less likely', () => {
  const d = shock(outside()); go(d, 55); d.act('mask'); go(d, 120, { buttons: BTN.jaw }); assert.equal(d.rescue.ends, 'low'); const [s] = d.rescue.spasms; assert.ok(s.over > 55 && s.low < 85 && s.low >= OXYGEN_TUNING.endsSpo2, JSON.stringify(s));
  const e = shock(outside()); e.act('sedate'); assert.equal(e.rescue.deep, 0); go(e, 60); assert.equal(e.rescue.deep, 1); assert.ok(e.rescue.spasms[0].over > 20 && e.rescue.spasms[0].over < 50, JSON.stringify(e.rescue.spasms));
  const load = (P) => { const was = P.spasm.load; P._irritate(1, 'larynx', 'touch', 'cords'); return P.spasm.load - was; }; assert.ok(Math.abs(load(e.patient) - 0.5 * load(outside().patient)) < 0.01);
});

test('a replay goes out, does the same at the same moments and ends the same; one from before the bedside wipes the lens as it did', () => {
  const d = go(drill({ coughs: 'brisk' }), 2, { advance: 0.5 }); d.act('sedate'); d.act('prongs'); d.act('prongs'); go(d, 3, { advance: -1 }); d.care.dirty('clot'); go(d, 1); d.act('wipe'); go(d, 1); d.act('help'); d.act('mask'); go(d, 2, { buttons: BTN.jaw }); d.act('in'); go(d, 3, { advance: 0.7 }); d.finish();
  assert.deepEqual(d.acts.map((e) => e.act), ['sedate', 'prongs', 'prongs', 'wipe', 'help', 'mask', 'in']); assert.equal(d.rescue.prongs, 4); assert.ok(ACTS.every((x) => d.acts.some((e) => e.act === x)));
  const again = rerunReplay(d.replay, { buildAirway: () => ({ airway, sdf }), scopes, scoring }); assert.equal(again.drill.rod.stateHash(), d.rod.stateHash()); assert.deepEqual(again.drill.summary.acts, d.summary.acts); assert.deepEqual(again.drill.summary.patient, d.summary.patient); assert.equal(again.drill.rescue.prongs, 4);
  assert.equal(optionsOf({ summary: {} }).acts, null); assert.equal(optionsOf({}).acts, undefined);
  const old = go(drill({ acts: null }), 0.8, { advance: -1 }); old.care.dirty('clot'); go(old, 0.8, { advance: -1 }); go(old, 0.1); assert.equal(old.rescue.out, false); assert.equal(old.care.blood, 0); assert.equal(old.finish().lensCare.cleared.gauze, 1);
});

test('the card: in training the same choices in the same order, spasm or not, and never a hint; in practice what is due, with the scope in too', () => {
  const plain = ['help', 'mask', 'jaw', 'sedate', 'prongs', 'wipe', 'in'], show = (d) => { const c = cardOf(d); return c && [c.title, c.note, c.lines.map((l) => [l.id, l.n, l.done, l.due, l.why])]; };
  const t = drill({ mode: 'training' }); go(t, 1, { advance: 0.5 }); shock(t); assert.equal(cardOf(t), null, 'nothing while the scope is in'); go(t, 4, { advance: -1 });
  const calm = outside({ mode: 'training' }); assert.deepEqual(show(t), show(calm)); assert.deepEqual(cardOf(t).lines.map((l) => l.id), plain); assert.ok(cardOf(t).lines.every((l) => l.can && !l.due && !l.why));
  t.act('help'); t.act('mask'); assert.deepEqual(cardOf(t).lines.filter((l) => l.done).map((l) => l.id), ['help', 'mask']); assert.deepEqual(cardOf(t).lines.map((l) => l.id), plain, 'the order stays'); t.act('in'); assert.equal(cardOf(t), null);
  const p = drill(); go(p, 1, { advance: 0.5 }); assert.equal(cardOf(p), null); shock(p); const c = cardOf(p); assert.deepEqual(c.lines.map((l) => l.id), ['clear', 'help', 'mask', 'jaw', 'sedate', 'prongs'], 'with the scope in, no gauze'); assert.equal(c.out, false);
  assert.ok(c.lines.find((l) => l.id === 'help').due && c.lines.find((l) => l.id === 'help').can); assert.equal(c.lines.find((l) => l.id === 'mask').can, false, 'the mask needs the scope out'); assert.deepEqual(c.lines.filter((l) => l.n).map((l) => l.n), [1, 2, 3, 4, 5], 'the same numbers as at the bedside');
  go(p, 4, { advance: -1 }); go(p, 0.1, { buttons: BTN.jaw }); const o = cardOf(p); assert.deepEqual(o.lines.map((l) => l.id), ['clear', ...plain]); assert.ok(o.lines.find((l) => l.id === 'jaw').done && !o.lines.find((l) => l.id === 'jaw').due); assert.ok(o.lines[0].done);
  const { airway: a, sdf: s } = anatomy(); assert.deepEqual(choicesOf(outside({ airway: a, sdf: s, start: 'trachea', spasm: false })), ['prongs', 'wipe', 'in']);
  assert.deepEqual(choicesOf(outside({ spasm: false, throat: 'relaxed' })), ['jaw', 'prongs', 'wipe', 'in']); for (const id of plain) assert.ok(LINES[id][0]); for (const id of ['team', 'hypoxia', 'again', 'low']) assert.ok(ENDS[id]);
});
