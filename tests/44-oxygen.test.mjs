// Oxygen in every run (25/12/2026, step 2b): what the saturation does with fluid down in the lung and with suction, what
// nasal prongs at 2, 4 and 6 L/min do about it, that they can go on at any time and in any mode, and that practice says when
// oxygen is called for while training leaves it to the monitor.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anatomy, scopes, scoring } from './helpers.mjs';
import { Oxygen, OXYGEN, FLOWS, breathes, saturation } from '../src/scope/oxygen.js';
import { ReachDrill, rerunReplay } from '../src/drills/drill-reach.js';
import { cardOf } from '../src/ui/bedside-card.js';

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

test('fluid that goes down into the lung takes the saturation with it, by about as much as the published lavages, and it comes back over the minutes after', () => {
  assert.deepEqual(lavage(0), { start: 98, low: 98, end: 98 });
  const b = lavage(150, { prongs: 2 }); // Agarwal 2013, Singh 2014: about 146 mL on 2 L/min, a fall of 4.6 to 4.9% to a mean low of 91.9%
  assert.ok(b.start - b.low >= 4 && b.start - b.low <= 6, JSON.stringify(b));
  const air100 = lavage(100), air200 = lavage(200); // Pirozynski 1988: 100 mL took up to 7% off, 200 mL up to 15%
  assert.ok(air100.start - air100.low >= 3 && air100.start - air100.low <= 7, JSON.stringify(air100));
  assert.ok(air200.start - air200.low > air100.start - air100.low && air200.start - air200.low <= 15, JSON.stringify(air200));
  assert.ok(air200.end > air200.low && air200.end < air200.start, `on the way back after five minutes, not all the way: ${JSON.stringify(air200)}`);
  const held = lavage(0, { suction: 1, overS: 20 });
  assert.ok(held.low <= held.start - 1 && held.end === held.start, `suction alone takes a little off, and it comes straight back: ${JSON.stringify(held)}`);
});

test('oxygen helps: more of it at the prongs, the less the fall, and the lungs are fuller for it than on air alone', () => {
  const falls = [0, 2, 4, 6].map((prongs) => { const r = lavage(200, { prongs }); return r.start - r.low; });
  assert.deepEqual([...falls].sort((a, b) => b - a), falls, `each flow should leave less of a fall: ${falls}`);
  assert.ok(falls[0] - falls[3] >= 3, `6 L/min should hold several per cent more than air: ${falls}`);
  assert.deepEqual(FLOWS, [0, 2, 4, 6]);
  for (const [lpm, mask, want] of [[0, false, 0.21], [2, false, 0.24], [6, false, 0.40], [0, true, 0.87], [6, true, 0.87]]) assert.equal(breathes(lpm, mask), want);
  const quiet = new Oxygen(); for (let k = 0; k < 120 * 120; k++) quiet.step(DT, 1, { prongs: 6 });
  assert.ok(100 * saturation(quiet.p)[0] > 99 && quiet.spo2 <= 100, 'on 6 L/min a well patient sits just under 100%');
  assert.ok(OXYGEN.shuntPerMl.basis === 'derived' && OXYGEN.breathes.basis === 'literature');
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
