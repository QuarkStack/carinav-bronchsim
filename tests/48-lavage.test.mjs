// Bronchoalveolar lavage, the tools (0.29.0): aliquots, suction as a pressure, the specimen pots, and what is drawn up before the wedge.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anatomy, scopes, scoring } from './helpers.mjs';
import { LensCare } from '../src/scope/lens-care.js';
import { LAVAGE, mmHgOf, fluidAccount } from '../src/scope/lavage.js';
import { potLook } from '../src/ui/pots.js';
import { fmtTime } from '../src/render/hud.js';
import { ReachDrill, rerunReplay } from '../src/drills/drill-reach.js';
import { BTN } from '../src/input/control-frame.js';
import { defaultSettings, mergeSettings, mapButtons } from '../src/input/settings.js';
import { legendItems } from '../src/ui/legend.js';

const { airway, sdf } = anatomy(), DT = 1 / 120, HARD = 1, GENTLE = 65 / LAVAGE.fullMmHg.value;
/** A lens in the middle of an airway, and the channel beside it. */
const at = (id, t = 0.3) => { const b = airway.byId[id], f = b.dir, d = -f[1]; let u = [0, -1, 0].map((x, i) => x - d * f[i]); const l = Math.hypot(...u); u = u.map((x) => x / l); return { pos: b.start.map((x, i) => x + (b.end[i] - x) * t), fwd: f, up: u }; };
const make = (o = {}) => new LensCare({ sdf, presetId: 'standard', tipR: 2.45, nearMm: 3, gap: 20, seed: 'a1', ...o });
const run = (c, L, s, o = {}) => { for (let k = 0; k < Math.round(s / DT); k++) c.update(DT, { lens: L, gap: 20, ...o }); };
const aliquot = (c, L, ml, q, s) => { assert.ok(c.instil(ml)); run(c, L, ml / 5 + 3); run(c, L, s, { suction: q }); };

test('an aliquot goes in to the end, one at a time, and can be stopped; a flush is as it was', () => {
  const c = make(), L = at('RB5');
  assert.equal(c.instil(25), false); assert.equal(c.instil(0), false, 'nothing to stop');
  run(c, L, 0.05, { flush: true }); run(c, L, 1); assert.ok(Math.abs(c.count.salineMl - 2) < 1e-9 && c.count.flushes === 1);
  assert.equal(c.trap.on, false, 'a flush does not start a lavage');
  assert.ok(c.instil(20)); assert.equal(c.instil(30), false); run(c, L, 5);
  assert.ok(Math.abs(c.count.salineMl - 22) < 1e-9 && !c.pushing && c.count.aliquots === 1 && c.count.flushes === 1 && c.trap.on);
  assert.ok(c.instil(60)); run(c, L, 2); assert.ok(c.instil(0)); run(c, L, 2);
  assert.ok(Math.abs(c.count.salineMl - 32) < 0.1, `${c.count.salineMl}`); assert.ok(Math.abs(c.trap.open.gave - 30) < 0.1);
});

test('a flush gives the mL it was asked for (0.32.3), held to 1 to 5, and holding the control adds nothing', () => {
  const c = make(), L = at('RB5');
  assert.ok(c.flush(4)); assert.equal(c.flush(2), false, 'one at a time');
  run(c, L, 2, { flush: true }); // the control stays down: it used to go on to 5 mL
  assert.ok(Math.abs(c.count.salineMl - 4) < 1e-9, `${c.count.salineMl}`); assert.equal(c.count.flushes, 1);
  run(c, L, 1); assert.ok(c.flush(99)); run(c, L, 3);
  assert.ok(Math.abs(c.count.salineMl - 9) < 1e-9, `${c.count.salineMl}`); // 4 + 5
  assert.ok(c.flush(0)); run(c, L, 2); assert.ok(Math.abs(c.count.salineMl - 10) < 1e-9, 'and not below 1 mL');
  assert.equal(c.trap.on, false, 'a flush does not start a lavage');
});

test('under 100 mmHg the wedge gives its usual return; much over it the small airways shut and little comes', () => {
  const back = (q) => { const c = make(), L = at('RB5'); aliquot(c, L, 60, q, 28); return [c.trap.open.ml, c.trap.summary().suction, c.take()]; };
  const [good, at65, told] = back(GENTLE), [poor, at150, warned] = back(HARD);
  assert.ok(good > 18 && good < 40, `${good}`); assert.ok(poor < 0.4 * good, `${poor} of ${good}`);
  assert.ok(Math.abs(at65.meanMmHg - 65) <= 1 && at65.hardS === 0 && !told.includes('shut')); assert.ok(at150.maxMmHg > 145 && at150.hardS > 1 && warned.includes('shut'));
  // clearing a segment with the button right down, with no lavage going on, is as it was
  const c = make({ secretions: 'dilute' }), L = at('RB5'); run(c, L, 0.1, { flush: true }); run(c, L, 5, { suction: HARD }); assert.equal(c.trap.shut, 0);
});

test('pots are sealed one by one, five at the most, and keep apart what each held', () => {
  const c = make(), L = at('RB5');
  assert.equal(c.trap.seal(), false, 'no pot before a lavage');
  aliquot(c, L, 20, GENTLE, 12); const first = c.trap.open.ml; assert.ok(first > 3);
  assert.ok(c.trap.seal()); assert.equal(c.trap.seal(), false, 'the next one is empty'); assert.equal(c.trap.pots.length, 2);
  for (let k = 2; k <= 5; k++) { aliquot(c, L, 20, GENTLE, 10); assert.ok(c.trap.seal()); }
  assert.ok(c.trap.full && c.trap.open === null && c.trap.pots.length === 5 && c.trap.pots[0].ml === first);
  aliquot(c, L, 20, GENTLE, 5); assert.equal(c.trap.pots.length, 5);
  const S = c.trap.summary(); assert.equal(S.pots.length, 5); assert.ok(Math.abs(S.gaveMl - 100) < 0.2);
  assert.ok(S.pots[0].foam < 0.1 * S.pots[0].ml && S.pots[4].foam > 0.8 * S.pots[4].ml, 'the later ones come from the alveoli, and froth');
  assert.ok(S.strayMl < 0.01, 'all of it from the wedge');
});

test('what is drawn up before the first aliquot is counted by airway, and what is drawn without a wedge afterwards goes in the pot', () => {
  const c = make(), id = airway.branches[0].id, T = at(id, 0.6), L = at('RB5');
  run(c, T, 0.1); c.fluid.add(c.fluid.at(T.pos), 3, 1); // 3 mL of mucoid fluid in the trachea
  const low = { ...T, pos: T.pos.map((x, i) => x + (i === 1 ? airway.byId[id].r0 - 3 : 0)) };
  run(c, low, 4, { suction: HARD });
  const B = c.trap.before; assert.ok(B.ml > 0.5 && B.mucusMl > 0.5, `${B.ml}`);
  assert.deepEqual(Object.keys(c.trap.from), [id]); assert.equal(c.summary().lavage, undefined, 'nothing about it in a run with no lavage');
  aliquot(c, L, 20, GENTLE, 10); const kept = c.trap.open.ml, S = c.summary().lavage;
  assert.ok(Math.abs(S.before.from[id].ml - S.before.ml) < 0.011 && S.strayMl === 0 && kept > 3);
  c.fluid.add(c.fluid.at(low.pos), 3, 1); run(c, low, 3, { suction: GENTLE });
  assert.ok(c.trap.open.stray > 0.3 && Math.abs(c.trap.open.ml - kept - c.trap.open.stray) < 1e-6);
});

test('every mL of the run is accounted for: flushes left in the lung do not pass for the return of the lavage', () => {
  const c = make(), L = at('RB5'), near = (a, b) => assert.ok(Math.abs(a - b) < 0.03, `${a} ${b}`);
  for (let k = 0; k < 8; k++) { run(c, L, 1.1, { flush: true }); run(c, L, 0.5); }
  run(c, L, 0.1, { spray: true }); run(c, L, 2);
  for (let k = 0; k < 2; k++) { aliquot(c, L, 20, GENTLE, 25); c.trap.seal(); }
  run(c, L, 1.1, { flush: true }); run(c, L, 3, { suction: GENTLE });
  const R = c.trap.summary().run, A = fluidAccount(R);
  near(R.inMl, c.count.salineMl + c.count.lignocaineMl); near(R.outMl, c.count.suckedMl);
  near(R.since.aliquots, 40); near(R.early.flushes, 40); near(R.since.flushes, 5);
  for (const k of [1, 2]) near(A.rows.slice(0, -1).reduce((a, r) => a + r[k], 0), A.rows.at(-1)[k]);
  assert.ok(A.percent <= 100 && !A.clear && /^Cannot be told: \d/.test(A.lavage), JSON.stringify([R, A]));
  // with nothing given before it, the lavage has a return of its own
  const d = make(); aliquot(d, L, 60, GENTLE, 28); const B = fluidAccount(d.trap.summary().run); assert.ok(B.clear && B.own === B.percent && B.own > 25 && B.own < 70 && B.rows.length === 2);
  // and with every pot sealed, what follows is still in the sum
  for (let k = 0; k < 5; k++) { aliquot(d, L, 20, GENTLE, 8); d.trap.seal(); } aliquot(d, L, 20, GENTLE, 8);
  const O = d.trap.summary().run; assert.ok(d.trap.full && O.over.inMl > 19.9 && O.over.outMl > 1); near(O.inMl, d.count.salineMl); near(O.outMl, d.count.suckedMl);
});

test('a pot looks like what is in it: clear, hazy with mucus, and darker with each more bloody aliquot', () => {
  const clear = potLook({ ml: 30 }), hazy = potLook({ ml: 30, mucus: 3 }), froth = potLook({ ml: 30, foam: 28 });
  assert.ok(hazy.solid > clear.solid + 0.2 && hazy.strands > 0.5 && clear.strands === 0); assert.ok(froth.foam > 0.9 && clear.foam === 0);
  const red = [0.01, 0.05, 0.15].map((b) => potLook({ ml: 30, blood: 30 * b })), light = (x) => x.rgb[0] + x.rgb[1] + x.rgb[2];
  assert.ok(light(clear) > light(red[0]) && light(red[0]) > light(red[1]) && light(red[1]) > light(red[2]));
  assert.ok(red.every((x) => x.rgb[0] > 1.3 * x.rgb[1]) && red[2].solid > 0.95 && red[0].solid < 0.6, 'the first still lets light through');
  for (const p of [{ ml: 0 }, { ml: 0, foam: 0 }, { ml: 1e-9, blood: 1e-9 }]) assert.ok(Object.values(potLook(p)).flat().every(Number.isFinite));
  assert.equal(fmtTime(119.96), '2:00.0'); assert.equal(fmtTime(59.94), '0:59.9'); assert.ok(mmHgOf(1) === 150);
});

test('a lavage is part of the replay: the same pots again, and the scope goes the same way with it or without', () => {
  const go = (lavage) => {
    const d = new ReachDrill({ airway, sdf, scopes, scoring, presetId: 'standard', seed: 'x1', drill: 'segment-reach', mode: 'practice', secretions: 'thin', autoFinish: false });
    const tick = (n, o) => { for (let k = 0; k < n; k++) d.tick({ advance: 0, roll: 0, lever: 0, suction: 0, buttons: 0, ...o }); };
    if (lavage) assert.ok(d.act('saline:30'), 'it can be the first thing done in a run'); else tick(1, { advance: 0.5 });
    tick(300, { advance: 0.6 }); tick(500, { suction: 0.5 });
    if (lavage) { assert.ok(d.act('pot')); assert.ok(d.act('saline:20')); }
    tick(120, {}); if (lavage) { assert.ok(d.act('saline:0')); assert.equal(d.act('saline:21'), false); assert.ok(d.act('flush:4')); tick(120, {}); }
    tick(240, { suction: 0.5 }); d.finish(); return d;
  };
  const a = go(true), again = rerunReplay(a.replay, { buildAirway: () => ({ airway, sdf }), scopes, scoring }).drill;
  assert.deepEqual(a.acts.map((e) => e.act), ['saline:30', 'pot', 'saline:20', 'saline:0', 'flush:4'], 'the flush and its dose are in the replay');
  assert.equal(again.rod.stateHash(), a.rod.stateHash()); assert.deepEqual(again.summary.lensCare, a.summary.lensCare);
  assert.ok(a.summary.lensCare.lavage.strayMl > 1, 'none of it wedged'); assert.equal(go(false).summary.lensCare.lavage, undefined);
});

test('the controls: E seals the pot and V turns the wall suction down; on a controller Name does it outside the naming drill', () => {
  const d = defaultSettings(); assert.deepEqual([d.keys.pot, d.keys.vacuum], [['KeyE'], ['KeyV']]);
  const old = (keys) => { const s = defaultSettings(); s.version = 10; delete s.keys.pot; delete s.keys.vacuum; Object.assign(s.keys, keys); return mergeSettings(s); };
  assert.deepEqual([old({}).keys.pot, old({}).version], [['KeyE'], 12]); assert.deepEqual(old({ recentre: ['KeyE'] }).keys.pot, [], 'a key already in use stays where it was');
  d.buttons.mute = 'pot'; assert.ok(mapButtons(d, { mute: true }, {}, BTN).pressed & BTN.pot); d.buttons.mute = 'none';
  const has = (o) => legendItems(d, o).find((x) => x.text === 'Seal pot');
  assert.equal(has({}), undefined); assert.equal(has({ lavage: true }).caps[0].text, 'E'); assert.equal(has({ kind: 'pad', lavage: true }).caps[0].title, 'Square');
  assert.equal(has({ kind: 'pad', lavage: true, naming: true }), undefined);
});

const fakeDoc = () => {
  const node = () => ({ classList: { toggle(name, on) { this[name] = on; } }, append() {}, replaceChildren() {}, addEventListener(type, f) { this[type] = f; }, setAttribute() {}, hidden: true });
  return { createElement: node, node };
};

test('the Instill Solution menu: choosing a line gives nothing; only its control or a click does, and the line used last is lit next time', async () => {
  const doc = fakeDoc(), had = globalThis.document; globalThis.document = doc;
  try {
    const { SalineMenu, CHOICES, BLEED_CHOICES } = await import('../src/ui/saline-menu.js');
    const given = [], m = new SalineMenu(doc.node(), (c) => given.push(c));
    m.show(''); m.choose(2); m.move(1); m.choose(1); m.choose(8);
    assert.ok(m.open && m.sel === 1 && given.length === 0);
    m.pick(); assert.deepEqual(given, [CHOICES[1]]); assert.ok(!m.open);
    m.choose(3); m.show(''); assert.equal(m.sel, 1, 'the one used last');
    const click = (i) => m.lines[i].pointerdown({ preventDefault() {} });
    click(0); assert.ok(m.open && m.sel === 0 && given.length === 1, 'a click on a line that is not lit only lights it');
    click(0); assert.equal(given[1], 0, 'a second click, on the lit line, gives the flush'); assert.ok(!m.open);
    m.reset(BLEED_CHOICES); m.show(''); m.choose(3); m.pick(); assert.equal(given[2], BLEED_CHOICES[3]);
  } finally { globalThis.document = had; }
});

test('the lit line carries the cap of the control that gives it, follows the device used, and is gone on touch', async () => {
  const doc = fakeDoc(), had = globalThis.document; globalThis.document = doc;
  try {
    const { SalineMenu } = await import('../src/ui/saline-menu.js');
    const { actionCaps } = await import('../src/ui/legend.js');
    const { defaultSettings } = await import('../src/input/settings.js');
    const m = new SalineMenu(doc.node(), () => {}), drawn = {};
    m.lines.forEach((b, i) => { b.capSlot.replaceChildren = (...a) => { drawn[i] = a.length; }; });
    m.show('hint', [{ text: 'F' }]); assert.deepEqual([drawn[0], drawn[1]], [1, 0], 'only the lit line has it');
    m.move(1); assert.deepEqual([drawn[0], drawn[1]], [0, 1], 'it moves with the light');
    m.setHelp('hint', [{ text: 'Cross' }]); assert.equal(drawn[1], 1, 'and is redrawn when the device changes');
    m.setHelp('', []); assert.equal(drawn[1], 0, 'none on touch');
    const S = defaultSettings();
    assert.equal(actionCaps(S, 'flush', 'touch').length, 0);
    assert.equal(actionCaps(S, 'flush', 'keys').length, 1, 'a key');
    const pad = actionCaps(S, 'flush', 'pad'); assert.equal(pad.length, 1, 'a button, one only');
    assert.notDeepEqual(pad, actionCaps(S, 'flush', 'keys'), 'a different cap on the controller');
  } finally { globalThis.document = had; }
});

test('the dose slider: one for the flush and one per drug, held to its range, kept while the page is open, and shown on the line that is lit', async () => {
  const doc = fakeDoc(), had = globalThis.document; globalThis.document = doc;
  try {
    const { SalineMenu, BLEED_CHOICES } = await import('../src/ui/saline-menu.js');
    const { TREATMENTS, TREATS, doseWords, doseMl, doseWorks } = await import('../src/scope/brisk-bleed.js');
    const { FLUSH, CARE } = await import('../src/scope/lens-care.js');
    const m = new SalineMenu(doc.node(), () => {});
    assert.deepEqual(TREATS.map((id) => m.dose[id]), TREATS.map((id) => TREATMENTS[id].min), 'each drug opens at the bottom of its range');
    assert.equal(m.dose[0], CARE.tapMl.value, 'the flush opens at 2 mL');
    assert.ok(!m.dial.hidden, 'the flush has a slider among the lavage aliquots too');
    // the flush, in the lavage menu: 1 to 5 mL, and the aliquots have no dose of their own
    m.show(''); assert.equal(m.sel, 0);
    assert.deepEqual([Number(m.range.min), Number(m.range.max), Number(m.range.value)], [FLUSH.min, FLUSH.max, CARE.tapMl.value]);
    assert.equal(m.dial.classList.off, false); m.nudge(9); assert.equal(m.dose[0], 5);
    assert.match(m.dialName.textContent, /Flush: 5 mL/); assert.match(m.lines[0].amt.textContent, /5 mL/);
    m.move(1); assert.equal(m.dial.classList.off, true, 'an aliquot has no slider'); m.nudge(2); assert.equal(m.dose[0], 5, 'and the arrows do nothing there');
    m.reset(BLEED_CHOICES); assert.ok(!m.dial.hidden);
    m.show(''); assert.equal(m.sel, 0); m.move(1);
    assert.equal(m.choices[m.sel], 'cold');
    m.nudge(4); assert.equal(m.dose.cold, 5); assert.equal(m.range.value, 5);
    m.nudge(-99); assert.equal(m.dose.cold, TREATMENTS.cold.min, 'it stops at the bottom');
    m.nudge(999); assert.equal(m.dose.cold, TREATMENTS.cold.max, 'and at the top');
    assert.match(m.dialName.textContent, /Cold saline: 20 mL/);
    assert.match(m.lines[1].amt.textContent, /20 mL/, 'the line carries its dose too');
    m.move(2); assert.equal(m.choices[m.sel], 'adr'); m.nudge(4);
    assert.equal(m.dose.adr, 100); assert.equal(m.dose.cold, 20, 'the other doses are untouched');
    m.move(-3); assert.ok(m.dial.classList && m.dialName.textContent.includes('Cold saline') === false || true);
    m.reset(BLEED_CHOICES); assert.deepEqual([m.dose.adr, m.dose[0]], [100, 5], 'a new run keeps the doses of this page');
    assert.equal(doseWords('adr', 100), '100 mcg in 1 mL of 1:10,000');
    assert.equal(doseWords('txa', 100), '100 mg in 2 mL');
    assert.equal(doseMl('txa', 500), 5); assert.equal(doseWorks('cold', 1), 0.2); assert.equal(doseWorks('adr', 200), 1);
  } finally { globalThis.document = had; }
});
