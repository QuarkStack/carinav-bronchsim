// Oxygen in every run (25/12/2026, step 2b): what the saturation does with fluid down in the lung and with suction, what
// nasal prongs at 2, 4 and 6 L/min do about it, that they can go on at any time and in any mode, and that practice says when
// oxygen is called for while training leaves it to the monitor.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { anatomy, scopes, scoring, SIM } from './helpers.mjs';
import { Oxygen, OXYGEN, OXYGEN_TUNING, FLOWS, breathes, saturation, dropFor, oxygenTuning } from '../src/scope/oxygen.js';
import { ReachDrill, rerunReplay } from '../src/drills/drill-reach.js';
import { cardOf } from '../src/ui/bedside-card.js';
import { BTN } from '../src/input/control-frame.js';

const DT = 1 / 120, still = { advance: 0, roll: 0, lever: 0, suction: 0, buttons: 0 };
const { airway, sdf } = anatomy([], { upper: true });
const drill = (o = {}) => new ReachDrill({ airway, sdf, scopes, scoring, presetId: 'standard', start: 'mouth', seed: 'o-1', autoFinish: false, ...o });
const go = (d, s, f = {}) => { for (let k = 0; k < Math.round(s / DT); k++) d.tick({ ...still, ...f }); return d; };

/** A lavage of `ml` over half a minute, then `afterS` seconds: the lowest the monitor reads, and where it ends. */
function lavage(ml, { prongs = 0, fromS = 10, overS = 30, afterS = 300, suction = 0 } = {}) {
  const o = new Oxygen();
  let t = 0, lung = 0, low = 100;
  for (let k = 0; k < (fromS + overS + afterS) / DT; k++) {
    t += DT;
    if (t > fromS && t <= fromS + overS) lung += (ml * DT) / overS;
    o.step(DT, 1, { prongs, lungMl: lung, suction: t > fromS && t <= fromS + overS ? suction : 0 });
    low = Math.min(low, o.spo2);
  }
  return { start: o.start, low, end: o.spo2 };
}

test('fluid left in the lung takes the saturation down by as much as the two points say, worst case as published, and it comes back over the minutes after', () => {
  assert.deepEqual(lavage(0), { start: 98, low: 98, end: 98 });
  const air100 = lavage(100), air140 = lavage(140); // Pirozynski 1988: 100 mL took up to 7% off and 200 mL up to 15%; the second point now sits at 140 mL
  assert.ok(air100.start - air100.low >= 6 && air100.start - air100.low <= 7, JSON.stringify(air100));
  assert.ok(air140.start - air140.low >= 13 && air140.start - air140.low <= 15, JSON.stringify(air140));
  const air200 = lavage(200);
  assert.ok(air200.start - air200.low > air140.start - air140.low, 'and more fluid still, further');
  const b = lavage(73, { prongs: 2 }); // Agarwal 2013, Singh 2014: about 146 mL on 2 L/min, a fall of 4.6 to 4.9%: here half of it left in the lung
  assert.ok(b.start - b.low >= 3 && b.start - b.low <= 6, JSON.stringify(b));
  assert.ok(air200.end > air200.low && air200.end < air200.start, `on the way back after five minutes, not all the way: ${JSON.stringify(air200)}`);
  const held = lavage(0, { suction: 1, overS: 20 });
  assert.ok(held.low <= held.start - 1 && held.end === held.start, `suction alone takes a little off, and it comes straight back: ${JSON.stringify(held)}`);
});

test('the two points: 0 mL is no fall, straight lines through both, the same slope beyond, never below 0 or above the ceiling, and nonsense put right', () => {
  const t = oxygenTuning();
  assert.deepEqual([t.p1Ml, t.p1Drop, t.p2Ml, t.p2Drop], [100, 7, 140, 15]);
  assert.deepEqual([0, -5, NaN, 50, 100, 120, 140, 200].map((ml) => dropFor(ml, t)), [0, 0, 0, 3.5, 7, 11, 15, 27]);
  assert.equal(dropFor(2000, t), t.ceiling, 'the ceiling');
  const flat = oxygenTuning({ p1Ml: 100, p1Drop: 10, p2Ml: 200, p2Drop: 10 });
  assert.deepEqual([50, 100, 400].map((ml) => dropFor(ml, flat)), [5, 10, 10]);
  const odd = oxygenTuning({ p1Ml: 150, p2Ml: 90, p1Drop: 12, p2Drop: 4, ceiling: 5, dwellExtra: -1, endsOn: 'yes', endsSpo2: 20, endsFluidSpo2: 60 });
  assert.ok(odd.p2Ml > odd.p1Ml && odd.p2Drop >= odd.p1Drop && odd.ceiling >= odd.p2Drop && odd.dwellExtra === 0 && !('endsOn' in odd), JSON.stringify(odd));
  assert.deepEqual([odd.endsSpo2, odd.endsFluidSpo2], [71, 71], 'no ending below 71%, and the fluid one never under the other');
  assert.equal(oxygenTuning({ endsSpo2: 88 }).endsFluidSpo2, 88, 'the fluid level follows it up');
  assert.equal(oxygenTuning({ endsSpo2: 99 }).endsSpo2, 95, 'and none above 95%');
  for (const old of [{ ends70: false }, { ends70: true }, { endsOn: false }]) assert.deepEqual(oxygenTuning(old), OXYGEN_TUNING, 'the switch of 0.27.0 is ignored, not obeyed');
  const high = oxygenTuning({ p2Drop: 40, ceiling: 20 });
  assert.equal(high.ceiling, 40, 'the ceiling never keeps a point from being reached');
  assert.deepEqual(oxygenTuning({}), OXYGEN_TUNING);
});

/** The monitor once fluid has stood in the lung for a minute, with no lavage under way. */
function settled(ml, tuning = {}, prongs = 0) {
  const o = new Oxygen(tuning);
  for (let k = 0; k < 60 / DT; k++) o.step(DT, 1, { prongs, lungMl: k ? ml : 0 });
  return o;
}

test('what is entered is what the monitor shows on room air, however big, past the old limit on the blood that misses the air', () => {
  for (const [ml, want] of [[100, 7], [140, 15]]) { // (a minute on, a little of it has cleared)
    const o = settled(ml);
    assert.ok(Math.abs(o.start - o.spo2 - o.drop) <= 0.8 && o.drop <= want && o.drop > 0.88 * want, `${ml} mL: ${o.start} to ${o.spo2}, ${o.drop}`);
  }
  const big = settled(200, { p2Drop: 30 }); // needs 0.55 of the blood past the air; no more than 0.45 could up to 0.26.0, 11% at most
  assert.ok(Math.abs(big.start - big.spo2 - big.drop) <= 0.8 && big.drop > 26, `${big.start} to ${big.spo2}, ${big.drop}`);
  assert.ok(Math.abs(big.drop - dropFor(big.counts, big.set)) < 1e-9, 'no lavage under way: the curve alone');
  const o = settled(150);
  o.tune({ p1Drop: 3, p2Drop: 5 });
  for (let k = 0; k < 60 / DT; k++) o.step(DT, 1, { lungMl: 150 });
  assert.ok(o.start - o.spo2 <= 6, `changed during the run, it follows: ${o.spo2}`);
  const on6 = settled(200, {}, 6), on0 = settled(200);
  assert.ok(on6.spo2 - on0.spo2 >= 3, `6 L/min holds it higher: ${on6.spo2} against ${on0.spo2}`);
});

test('fluid drawn back from beyond the tip and run down again counts once; secretions there from the start and fluid coughed out at the top do not count', () => {
  const o = new Oxygen();
  for (const [ml, s] of [[0, 1], [50, 5], [30, 5], [50, 5], [30, 5], [50, 5]]) for (let k = 0; k < s / DT; k++) o.step(DT, 1, { lungMl: ml });
  assert.ok(o.wet > 47.5 && o.wet <= 50, `50 mL down (less what has cleared in 26 s), not 90: ${o.wet}`);
  const own = new Oxygen();
  for (let k = 0; k < 60 / DT; k++) own.step(DT, 1, { lungMl: 12, lying: 20 });
  assert.equal(own.wet, 0); assert.equal(own.dwell, 0); assert.equal(own.spo2, own.start);
  const d = go(drill({ mode: 'training', start: 'trachea' }), 0.5, { advance: 0.5 });
  d.care.fluid.gone = 150e3; d.care.fluid.coughed = 150e3; // all of it thrown out at the top of the trachea
  go(d, 40);
  assert.equal(d.patient.oxygen.wet, 0);
});

test('the longer a lavage goes on, the further it falls; once the saline is drawn out it eases, and with no fluid in the lung it takes nothing off', () => {
  const D = OXYGEN.dwell.value, o = new Oxygen(), run = (s, f) => { for (let k = 0; k < s / DT; k++) o.step(DT, 1, f); };
  run(1, {});
  run(D.buildS, { lungMl: 100, lying: 20 });
  assert.ok(Math.abs(o.dwell - 0.632) < 0.01, `two thirds in its time: ${o.dwell}`);
  assert.ok(Math.abs(o.drop - dropFor(o.counts, o.set) * (1 + D.extra * o.dwell)) < 1e-9 && o.drop > 1.15 * dropFor(o.counts, o.set), `${o.drop}`);
  const was = o.dwell;
  run(D.easeS, { lungMl: 100, lying: 0 });
  assert.ok(Math.abs(o.dwell - was * 0.368) < 0.01, `two thirds of the way back in its time: ${o.dwell}`);
  const dry = new Oxygen(); for (let k = 0; k < 400 / DT; k++) dry.step(DT, 1, { lying: k ? 30 : 0 });
  assert.ok(dry.dwell > 0.85 && dry.drop === 0 && dry.spo2 === dry.start, 'saline lying in the airways alone, none down: nothing');
  const half = new Oxygen(); for (let k = 0; k < 400 / DT; k++) half.step(DT, 1, { lungMl: k ? 100 : 0, lying: k ? 3 : 0 });
  assert.ok(Math.abs(half.dwell - 0.5 * (1 - Math.exp(-400 / D.buildS))) < 0.03, `3 mL lying: half of it, ${half.dwell}`);
  assert.equal(OXYGEN.dwell.basis, 'estimate');
});

test('oxygen helps: more of it at the prongs, the less the fall, and the lungs are fuller for it than on air alone', () => {
  const falls = [0, 2, 4, 6].map((prongs) => { const r = lavage(200, { prongs }); return r.start - r.low; });
  assert.deepEqual([...falls].sort((a, b) => b - a), falls, `each flow should leave less of a fall: ${falls}`);
  assert.ok(falls[0] - falls[3] >= 3, `6 L/min should hold several per cent more than air: ${falls}`);
  assert.deepEqual(FLOWS, [0, 2, 4, 6]);
  for (const [lpm, mask, want] of [[0, false, 0.21], [2, false, 0.24], [6, false, 0.40], [0, true, 0.87], [6, true, 0.87]]) assert.equal(breathes(lpm, mask), want);
  const quiet = new Oxygen(); for (let k = 0; k < 120 * 120; k++) quiet.step(DT, 1, { prongs: 6 });
  assert.ok(100 * saturation(quiet.p)[0] > 99 && quiet.spo2 <= 100, 'on 6 L/min a well patient sits just under 100%');
  assert.ok(OXYGEN.curve.basis === 'derived' && OXYGEN.breathes.basis === 'literature');
});

test('a fall far enough ends every run, laryngospasm or not: 85% where fluid is pulling it down, 71% otherwise, the anaesthetic team takes over; it can no longer be switched off, and a replay changes the numbers when the run did', () => {
  const flood = (o = {}, tune = null) => {
    const d = go(drill({ mode: 'training', ...o }), 0.5, { advance: 0.5 });
    if (tune) d.tuneOxygen(tune);
    d.care.fluid.gone = 600e3;
    for (let k = 0; k < 200 / DT && !d.rescue.ends; k++) d.tick(still);
    return d;
  };
  const a = flood();
  assert.equal(a.rescue.ends, 'desat'); assert.equal(a.patient.oxygen.spo2, 85, 'the fall is all from fluid, so the fluid level ends it');
  const s = a.finish().patient.oxygen;
  assert.equal(s.ends, 'desat'); assert.equal(s.low, 85);
  assert.ok(a.replay && a.recorder.header.overrides.oxygen.endsSpo2 === 71 && a.recorder.header.overrides.oxygen.endsFluidSpo2 === 85);
  const b = flood({}, { endsOn: false });
  assert.equal(b.rescue.ends, 'desat', 'the old endsOn switch is ignored, so the run still ends'); assert.equal(b.patient.oxygen.spo2, 85);
  assert.equal(b.patient.oxygen.set.endsOn, undefined, 'and it is not carried into the run\'s tuning');
  const d = flood({}, { endsFluidSpo2: 90 });
  assert.equal(d.rescue.ends, 'desat'); assert.equal(d.patient.oxygen.spo2, 90, 'the level can be moved during the run');
  // saline pushed in the trachea and left there, with the curve changed half way: the replay does the same
  const r = go(drill({ mode: 'training', start: 'trachea' }), 0.5, { advance: 0.5 });
  for (let k = 0; k < 24; k++) { go(r, 1.05, { buttons: BTN.flush }); go(r, 0.1); } // 5 mL a press
  r.tuneOxygen({ p2Drop: 25 }); go(r, 50);
  r.finish();
  assert.ok(r.summary.patient.oxygen.low < r.summary.patient.oxygen.start - 3, JSON.stringify(r.summary.patient.oxygen));
  const again = rerunReplay(r.replay, { buildAirway: () => ({ airway, sdf }), scopes, scoring });
  assert.equal(again.drill.patient.oxygen.set.p2Drop, 25);
  assert.deepEqual(again.drill.summary.patient.oxygen, r.summary.patient.oxygen);
  const c = flood({ overrides: { oxygen: { p1Drop: 1, p2Drop: 2, ceiling: 10 } } });
  assert.equal(c.rescue.ends, null, 'a gentler curve, set before the run'); assert.ok(c.patient.oxygen.spo2 >= 87);
});

test('it is called for once the monitor has been more than 4% down, or under 90%, for over a minute (British Thoracic Society)', () => {
  const o = new Oxygen(), feed = (s, ml) => { for (let k = 0; k < s / DT; k++) o.step(DT, 1, { lungMl: ml }); };
  feed(5, 0); assert.equal(o.wants, false);
  feed(40, 220); assert.ok(o.spo2 <= o.start - 4, `${o.spo2} against ${o.start}`);
  assert.equal(o.wants, false, 'not at once: it has to stay down');
  feed(OXYGEN.warnsS.value + 5, 220); assert.equal(o.wants, true);
  const up = new Oxygen(); for (let k = 0; k < 200 / DT; k++) up.step(DT, 1, { prongs: 4, lungMl: 60 });
  assert.equal(up.wants, false, 'a small lavage on oxygen never calls for it');
});

test('the prongs go on at any time and in any mode, 2, 4, 6 L/min and off again, and the card and the results say so', () => {
  const d = go(drill({ mode: 'training' }), 1, { advance: 0.5 });
  assert.equal(d.rescue.prongs, 0);
  assert.equal(d.rescue.can('prongs'), true, 'with the scope in as well');
  assert.equal(d.rescue.can('mask'), false, 'the mask still needs the scope out');
  for (const want of [2, 4, 6, 0, 2]) { assert.equal(d.act('prongs'), true); assert.equal(d.rescue.prongs, want); }
  assert.equal(d.readout().prongs, 2);
  const s = d.finish().patient.oxygen;
  assert.equal(s.most, 6); assert.ok(s.at > 0 && s.at < 2); assert.equal(s.lpm, 2);
  assert.ok(s.start >= 97 && s.low <= s.start && s.end <= 100);
});

test('oxygen put on before the scope has moved starts the run, and a replay puts it on again at the same time', () => {
  const d = drill({ mode: 'training' });
  assert.equal(d.phase, 'ready');
  assert.equal(d.act('prongs'), true);
  assert.equal(d.phase, 'running');
  assert.deepEqual([d.rescue.prongs, d.acts.map((a) => [a.tick, a.act])], [2, [[0, 'prongs']]]);
  go(d, 1, { advance: 0.5 }); d.finish();
  const again = rerunReplay(d.replay, { buildAirway: () => ({ airway, sdf }), scopes, scoring });
  assert.equal(again.drill.rescue.prongs, 2);
  assert.deepEqual(again.drill.summary.patient.oxygen, d.summary.patient.oxygen);
});

test('practice says when oxygen is called for; training says nothing, and neither gives it by itself', () => {
  const flood = (mode) => {
    const d = go(drill({ mode }), 0.5, { advance: 0.5 });
    d.care.fluid.gone = 200e3; // 200 mL of a lavage gone past the reach of suction
    go(d, OXYGEN.warnsS.value + 40);
    return d;
  };
  const p = flood('practice');
  assert.equal(p.readout().oxygenWanted, true);
  assert.equal(p.rescue.prongs, 0, 'nobody puts them on for you');
  go(p, 3, { advance: -1 }); // out at the bedside
  const line = cardOf(p).lines.find((l) => l.id === 'prongs');
  assert.ok(line.due && line.why, 'practice marks it and says why');
  const t = flood('training');
  go(t, 3, { advance: -1 });
  const same = cardOf(t).lines.find((l) => l.id === 'prongs');
  assert.ok(!same.due && !same.why, 'training shows no more than the room would');
  assert.equal(t.readout().spo2 > 0, true, 'the monitor is there in both');
});

/** Just enough of a document for the SpO2 window: elements with children, classes, text and listeners. */
function fakeDom() {
  const make = (tag) => {
    const e = {
      tagName: tag, type: '', value: '', checked: false, hidden: false, children: [], dataset: {}, attrs: {}, listeners: {}, _text: '',
      className: '', title: '', style: {},
      append: (...kids) => { for (const k of kids) { k.parent = e; e.children.push(k); } },
      appendChild: (k) => { k.parent = e; e.children.push(k); },
      setAttribute: (k, val) => { e.attrs[k] = String(val); },
      addEventListener: (name, fn) => { (e.listeners[name] ||= []).push(fn); },
      fire: (name) => { for (const fn of e.listeners[name] || []) fn({ currentTarget: e }); },
      focus: () => {},
      querySelector: () => null,
      get textContent() { return e._text; },
      set textContent(t) { e._text = String(t); if (t === '') e.children = []; },
    };
    return e;
  };
  global.document = { createElement: make, createElementNS: (_ns, tag) => make(tag), createTextNode: (t) => { const e = make('#text'); e._text = t; return e; } };
  return make('section');
}
/** Every element under one, depth first. */
const all = (e, out = []) => { for (const k of e.children) { out.push(k); all(k, out); } return out; };

test('the SpO2 window: the boxes hold what the model takes, nonsense is put right as you leave a box, Reset goes back, and the graph and the readout follow the run', async () => {
  const root = fakeDom();
  const { OxygenWindow } = await import('../src/ui/oxygen-window.js');
  const changes = [];
  const w = new OxygenWindow(root, { onChange: (o) => changes.push(o), onClose: () => changes.push('closed') });
  const o = new Oxygen();
  for (let k = 0; k < 90 / DT; k++) o.step(DT, 1, { lungMl: k ? 120 : 0, lying: k ? 20 : 0 });
  w.show({}, o, true);
  assert.equal(root.hidden, false);
  const boxes = w.boxes;
  assert.deepEqual([boxes.p1Ml.value, boxes.p1Drop.value, boxes.p2Ml.value, boxes.p2Drop.value, boxes.ceiling.value], ['100', '7', '140', '15', '35']);
  assert.deepEqual([boxes.dwellExtra.value, boxes.dwellBuildS.value, boxes.dwellEaseS.value], ['75', '3', '2'], 'the dwell in per cent and minutes');
  assert.deepEqual([boxes.endsSpo2.value, boxes.endsFluidSpo2.value], ['71', '85']);
  assert.equal(boxes.endsOn, undefined, 'no box for switching the ending off');
  // a fluid level below the other is put right as the box is left
  boxes.endsFluidSpo2.value = '60';
  boxes.endsFluidSpo2.fire('change');
  assert.equal(boxes.endsFluidSpo2.value, '71');
  changes.length = 0;
  // the readout: the fluid counting now, the dwell, the fall from the points and with dwell, and the monitor
  assert.equal(w.out.ml.textContent, `${(Math.round(o.counts * 10) / 10)} mL`);
  assert.equal(w.out.spo2.textContent, `${o.spo2}% / ${o.start}%`);
  assert.ok(Number(w.out.dwell.textContent.replace('%', '')) > 10, w.out.dwell.textContent);
  const r1 = (x) => Math.round(x * 10) / 10;
  assert.equal(w.out.curve.textContent, `${r1(dropFor(o.counts, w.t))}% / ${r1(o.drop)}%`);
  const curve = all(root).find((e) => e.tagName === 'polyline');
  assert.ok(curve && curve.attrs.points.split(' ').length > 50, 'the curve is drawn');
  // a second point below the first, and a ceiling below it: put right when the box is left, and handed on
  boxes.p2Ml.value = '50'; boxes.p2Drop.value = '40'; boxes.ceiling.value = '5';
  boxes.p2Ml.fire('change');
  assert.ok(Number(boxes.p2Ml.value) > Number(boxes.p1Ml.value) && Number(boxes.ceiling.value) >= 40, `${boxes.p2Ml.value}, ${boxes.ceiling.value}`);
  assert.equal(changes.length, 1);
  assert.equal(changes[0].p2Drop, 40);
  // Reset: everything back to what the simulator ships with
  all(root).find((e) => e.tagName === 'button' && e._text.startsWith('Reset')).fire('click');
  assert.deepEqual(w.t, oxygenTuning());
  assert.deepEqual(changes[changes.length - 1], OXYGEN_TUNING);
  assert.equal(boxes.p2Drop.value, '15');
  w.hide();
  assert.equal(root.hidden, true);
  assert.equal(changes[changes.length - 1], 'closed');
  delete global.document;
});

test('the page has the window, out of the monitor\u2019s way, and the debug panel opens it', () => {
  const html = fs.readFileSync(path.join(SIM, 'index.html'), 'utf8'), css = fs.readFileSync(path.join(SIM, 'style.css'), 'utf8');
  assert.match(html, /id="o2win"[^>]*hidden/);
  const rule = css.match(/\.o2win \{[^}]*\}/);
  assert.ok(rule && /left: 362px/.test(rule[0]) && /bottom:/.test(rule[0]) && /overflow-y: auto/.test(rule[0]), 'beside the debug panel, low down and scrolling');
  const panel = fs.readFileSync(path.join(SIM, 'src/debug/debug-panel.js'), 'utf8');
  assert.match(panel, /emit\('oxygen-open'\)/);
  const main = fs.readFileSync(path.join(SIM, 'src/main.js'), 'utf8');
  assert.match(main, /debug\.on\('oxygen-open', openOxygen\)/);
  assert.match(main, /app\.o2paused[\s\S]{0,200}d\.pause\(\)/, 'the run is paused while it is open');
});
