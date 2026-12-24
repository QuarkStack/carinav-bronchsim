// Laryngospasm and the jaw thrust (milestone 4 step 1c): what sets a spasm off, that it stays until it is treated, that numbing
// the larynx prevents it, that a run without it is the run it always was, and the control that holds the jaw thrust.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anatomy, scopes, scoring } from './helpers.mjs';
import { Patient } from '../src/scope/patient.js';
import { SPASM } from '../src/scope/spasm.js';
import { ReachDrill, optionsOf, rerunReplay } from '../src/drills/drill-reach.js';
import { ReplayRecorder, readReplay } from '../src/debug/replay.js';
import { BTN, ControlComposer } from '../src/input/control-frame.js';
import { ACTIONS, defaultSettings, KEY_ACTIONS, mapButtons, mergeSettings, SETTINGS_VERSION } from '../src/input/settings.js';
import { legendItems } from '../src/ui/legend.js';

const DT = 1 / 120;
const { airway, sdf, upper } = anatomy([], { upper: true });
const none = { dosed: false, gaveMl: 0, fluid: { blow() {} }, coughedOn() {} };
const tipAt = (p, N, r = 2.4) => ({ n: 1, x: [...p], s: [0], radius: [r], contact: [N] });
const ON = upper.W(0, 6, 4), ABOVE = upper.W(45, 4, 0), away = tipAt(ABOVE, 0);
const patient = (seed, o = {}) => new Patient({ sdf, seed: seed * 7919, coughs: 'none', breathes: true, spasm: true, ...o });
const step = (P, s, rod = away, { jaw = false, mask = false, deep = 0, care = none, pos = ABOVE } = {}) => { for (let k = 0; k < Math.round(s / DT); k++) P.update(DT, { rod, lens: { pos }, care, rescue: { mask, deep } }, jaw); };
const shutFor = (P, o, rod = away) => { let s = 0; while (P.spasm.shut && s < 400) { step(P, 0.1, rod, o); s += 0.1; } return s; };
/** Pressing on the cords until they lock shut: the seconds it took. */
const provoke = (P, N = 0.15) => { let s = 0; while (!P.spasm.shut && s < 20) { step(P, DT, tipAt(ON, N)); s += DT; } return s; };

test('a brush against the cords is borne, pressing on them for a second or two is not, unless they are numb', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const P = patient(seed); step(P, 0.1, tipAt(ON, 0.05)); step(P, 20); assert.equal(P.spasm.count.times, 0, 'a brush');
    const s = provoke(P); assert.ok(s > 0.2 && s < 4, `${s} s`);
    assert.deepEqual(P.take(), [{ type: 'spasm', by: 'touch', where: 'cords' }]);
    const numb = patient(seed); for (const z in numb.feel) numb.feel[z] = numb._feels[z] = 0.2;
    step(numb, 3, tipAt(ON, 0.15)); assert.equal(numb.spasm.count.times, 0, 'numb');
    const low = patient(seed); step(low, 10, tipAt([0, 0, 2], 0.5)); assert.equal(low.spasm.count.times, 0, 'not from the carina');
  }
  assert.ok(Object.keys(SPASM).every((k) => SPASM[k].basis === 'estimate' && SPASM[k].note));
});

test('one flush onto the larynx is borne, one after another are not; then the results say it was the saline', () => {
  const over = upper.W(8, 4, 0), given = (ml) => {
    let n = 0;
    for (let seed = 1; seed <= 12; seed++) { const P = patient(seed); for (let k = 0; k < 720; k++) P.update(DT, { rod: away, lens: { pos: over }, care: k < 24 * ml ? { ...none, gaveMl: 1 / 24 } : none }); n += P.spasm.count.by.saline; assert.equal(P.spasm.count.by.touch, 0); }
    return n;
  };
  assert.equal(given(5), 0); const n = given(20); assert.ok(n >= 6, `20 mL within 4 s: ${n} of 12`);
});

test('they close in over about three seconds, with a breath or two through the gap that is left; then none until they part again', () => {
  const P = patient(5), C = upper.folds.cords; provoke(P); const n = P.breath.n, seen = []; assert.ok(P.spasm.air > 0.3 && P.spasm.air < 0.4 && P.breath.t < 0.05, 'a breath in as it begins');
  for (let k = 0; k < 29; k++) { step(P, 0.1); seen.push([P.spasm.air, C.half[0]]); }
  assert.equal(P.breath.n, n + 1, 'and one more, quick'); assert.ok(seen.every(([air], i) => !i || air < seen[i - 1][0]), 'less and less'); assert.ok(seen[2][1] < 2 && seen[2][1] > 0.3 && seen[28][1] < 0.1, JSON.stringify(seen.map((x) => x[1])));
  step(P, 0.2); assert.equal(P.spasm.air, 0); assert.equal(P.spasm.closing, 0); step(P, 20); assert.ok(P.breath.t < 0.02, 'no breath');
  let m = 0, from = null; for (let k = 0; k < 120 * 60 && P.spasm.shut; k++) { step(P, DT, away, { jaw: true, mask: true }); if (P.spasm.air >= SPASM.parted.value) { if (from === null) from = P.breath.n; m = P.breath.n - from; } }
  assert.ok(!P.spasm.shut && m >= 1 && m <= 3, `${m + 1} breaths as they come apart`); step(P, 12); assert.ok(P.breath.len > 3.2, 'and then quiet breathing again');
});

test('the cords and the false cords stay shut until it is treated; then they come apart bit by bit, and wide with a breath in', () => {
  const P = patient(4), C = upper.folds.cords, F = upper.folds.falseCords, rest = F.rest;
  provoke(P); step(P, 3.6);
  assert.ok(C.half[0] < 0 && C.half[1] < 0 && F.half[0] < 2.6 && P.spasm.air === 0, JSON.stringify([C.half, F.half]));
  const left = P.spasm.left; step(P, 5, tipAt(ON, 0.05), { jaw: true, mask: true }); assert.ok(left - P.spasm.left < 0.03, 'nothing helps while the scope touches the larynx');
  P.take(); let s = 0, part = 0; while (P.spasm.shut && s < 60) { step(P, DT, away, { jaw: true, mask: true }); s += DT; if (P.spasm.air > 0) part += DT; }
  assert.ok(s > 12 && s < 26, `${s} s`); assert.ok(part > 3 && part < 7, `${part} s of it noisy breathing`); assert.deepEqual(P.take().map((e) => e.type), ['spasm-over']);
  step(P, 3); assert.ok(C.half[0] > 2 && F.half[0] > rest - 0.2, 'open again');
  let most = 0; for (let k = 0; k < 480; k++) { step(P, DT); most = Math.max(most, C.half[0]); } assert.ok(most > 0.45 * upper.widths.in, 'and wide with a breath in');
});

test('left alone it outlasts the oxygen; every treatment shortens it, and they add up; not with the scope in the larynx', () => {
  const start = () => { const P = patient(9); provoke(P); return P; }, alone = shutFor(start());
  const jaw = shutFor(start(), { jaw: true }), mask = shutFor(start(), { mask: true }), both = shutFor(start(), { jaw: true, mask: true }), all = shutFor(start(), { jaw: true, mask: true, deep: 1 });
  assert.ok(alone > 150 && mask < 50 && jaw < mask && both < jaw && all < 0.6 * both, JSON.stringify([alone, mask, jaw, both, all]));
  const N = start(); for (const z in N.feel) N.feel[z] = N._feels[z] = 0.2; assert.ok(shutFor(N, { jaw: true }) < 0.75 * jaw, 'numb');
  const P = start(); let s = 0; while (P.oxygen.spo2 > 70) { step(P, 0.5); s += 0.5; } assert.ok(P.spasm.air === 0 && s > 80 && s < 110, `${s} s to 70%`);
  assert.ok(shutFor(start(), { jaw: true }, tipAt(upper.W(0, 3, 0), 0)) > 4 * jaw, 'with the scope between the cords');
  assert.ok(upper.folds.cords.half[0] > 1.5, 'closing no further than the scope lets them');
});

test('a cough under way comes to its end first, and there are none while the cords are locked', () => {
  let both = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const P = patient(seed, { coughs: 'brisk' }); let fit = null;
    for (let k = 0; k < 120 * 6 && !P.spasm.shut; k++) { step(P, DT, tipAt(ON, 0.4)); if (P.spasm.due && P.cough) fit = P.cough; }
    assert.ok(P.spasm.shut && !P.cough, `seed ${seed}`); if (fit) both++;
    const n = P.count.coughs; step(P, 3, tipAt(ON, 0.4)); assert.equal(P.count.coughs, n); assert.ok(P.spasm.shut);
  }
  assert.ok(both >= 5);
});

test('a run with it switched on, in which nothing sets it off, is the same run; and one with it plays back the same', () => {
  const run = (o, secs, frame) => { const d = new ReachDrill({ airway, sdf, scopes, scoring, presetId: 'standard', start: 'mouth', seed: 'sp-1', coughs: 'brisk', autoFinish: false, ...o }); for (let k = 0; k < 120 * secs; k++) d.tick(frame(k, d)); return d; };
  const calm = (k) => ({ advance: k < 300 ? 1 : 0, roll: 0, lever: k > 100 ? -0.5 : 0, suction: 0, buttons: 0 });
  const a = run({}, 6, calm), b = run({ spasm: true }, 6, calm); assert.equal(a.rod.stateHash(), b.rod.stateHash()); assert.deepEqual(a.finish().patient.by, b.finish().patient.by);
  assert.equal(a.header.spasm, undefined); assert.equal(a.summary.patient.spasm, undefined); assert.equal(b.header.spasm, true); assert.deepEqual(b.summary.patient.spasm, { times: 0, s: 0, by: { touch: 0, lignocaine: 0, saline: 0 }, shut: false, each: [] });
  // the larynx squirted from the start pose reaches nothing: set it off by hand, as a touch would, at a moment both runs share
  const shock = (k, d) => { if (k === 240) d.patient.spasm.irritate(9, 'cords', 'touch'); return { ...calm(k), buttons: k > 500 && k < 800 ? BTN.jaw : 0 }; };
  const c = run({ spasm: true, coughs: 'none' }, 30, shock), s = c.finish().patient;
  assert.ok(s.spasm.times === 1 && s.spasm.s > 5, JSON.stringify(s)); assert.deepEqual(s.jaw, { times: 1, s: 2.5 });
  const again = run({ spasm: true, coughs: 'none' }, 30, shock); again.finish(); assert.equal(again.rod.stateHash(), c.rod.stateHash()); assert.deepEqual(again.summary.patient, s);
  const { drill, header } = rerunReplay(b.replay, { buildAirway: () => ({ airway, sdf }), scopes, scoring });
  assert.equal(drill.rod.stateHash(), b.rod.stateHash()); assert.equal(optionsOf(header).spasm, true); assert.deepEqual(drill.summary.patient, b.summary.patient);
});

test('only from the mouth: from the trachea neither it nor a relaxed throat is there, and a jaw thrust does nothing', () => {
  const { airway: a, sdf: s } = anatomy(), d = new ReachDrill({ airway: a, sdf: s, scopes, scoring, presetId: 'standard', spasm: true, throat: 'relaxed', seed: 'x', autoFinish: false });
  assert.equal(d.jawMatters, false); assert.equal(d.header.spasm, undefined); assert.equal(d.header.throat, undefined);
  d.tick({ advance: 0, roll: 0, lever: 0, suction: 0, buttons: BTN.jaw }); assert.equal(d.started, false); assert.equal(d.readout().jaw, false);
});

/** One control, down or up, as the devices hand it over. */
const jawKey = () => { const dev = { down: false, edge: false, contribute(acc) { if (this.down) acc.held |= BTN.jaw; if (this.edge) { acc.pressed |= BTN.jaw; this.edge = false; } }, press() { this.down = this.edge = true; }, let() { this.down = false; } }; return dev; };

test('the jaw thrust: a tap keeps it on until the next, a longer press only while it lasts', () => {
  const c = new ControlComposer(), key = c.add(jawKey()), go = (s) => { let f; for (let k = 0; k < Math.round(s / DT); k++) f = c.tick(DT); return !!(f.buttons & BTN.jaw); };
  assert.equal(go(0.1), false); key.press(); assert.equal(go(0.1), true); key.let(); assert.equal(go(3), true, 'on after a tap');
  key.press(); assert.equal(go(0.1), false); key.let(); assert.equal(go(1), false, 'off after the next');
  key.press(); assert.equal(go(2), true); key.let(); assert.equal(go(0.1), false, 'held');
  key.press(); go(0.1); key.let(); go(0.1); const kept = c.save(); assert.equal(kept.jaw, true);
  key.press(); go(0.1); key.let(); c.restore(kept); assert.equal(go(0.1), true, 'a press made while the menu was open is put back'); c.reset(); assert.equal(go(0.1), false, 'a new run starts without it');
});

test('its key is J and its button D-pad left, H and D-pad right call for help, and X and R3 give oxygen; saves from before gain them unless they were in use', () => {
  const d = defaultSettings(); assert.equal(SETTINGS_VERSION, 10);
  for (const [action, button, key, before, text, always] of [['jaw', 'dpadLeft', 'KeyJ', 7, 'Jaw thrust'], ['help', 'dpadRight', 'KeyH', 8, 'Call for help'], ['oxygen', 'r3', 'KeyX', 9, 'Oxygen', true]]) {
    assert.deepEqual([d.keys[action], d.buttons[button]], [[key], action]); assert.ok(ACTIONS[action] && KEY_ACTIONS.includes(action));
    const old = (change) => { const s = defaultSettings(); s.version = before; delete s.keys[action]; s.buttons[button] = 'none'; change(s); return mergeSettings(s); };
    const plain = old(() => {}); assert.deepEqual([plain.version, plain.keys[action], plain.buttons[button]], [10, [key], action]);
    const used = old((s) => { s.buttons[button] = 'clock'; s.keys.recentre = [key]; }); assert.deepEqual([used.buttons[button], used.keys[action], used.keys.recentre], ['clock', [], [key]]);
    for (const kind of ['keys', 'pad']) { const has = (on) => legendItems(d, { kind, [action]: on }).some((x) => x.text === text); assert.equal(has(true), true); assert.equal(has(false), !!always, always ? 'oxygen can be given in any run' : 'only in a run it matters in'); }
  }
  const m = mapButtons(d, { dpadLeft: true }, {}, BTN), on = mapButtons(d, { dpadLeft: true }, { dpadLeft: true }, BTN);
  assert.ok(m.held & BTN.jaw && m.pressed & BTN.jaw); assert.ok(on.held & BTN.jaw && !(on.pressed & BTN.jaw)); assert.ok(mapButtons(d, { dpadRight: true }, {}, BTN).pressed & BTN.help);
});

test('replay files carry it; in files from before, that bit was a button that did nothing', () => {
  const f = { advance: 0, roll: 0, lever: 0, suction: 0, buttons: BTN.jaw | BTN.spray }, r = new ReplayRecorder({ sim: 'x' });
  assert.equal(r.push(f).buttons, f.buttons);
  assert.equal(readReplay(r.toBuffer()).runs[0][1].buttons, f.buttons); assert.equal(readReplay(r.toBuffer({ version: 3 })).runs[0][1].buttons, BTN.spray);
});
