// The working channel with the balloon catheter in it (0.38.1): the share of the suction that gets through the ring left round the catheter,
// per scope, and nothing instilled or sprayed while it is in (balloon: 2 in a replay's header; balloon: true, of 0.38.0, plays as it did).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scopes, scoring, SIM } from './helpers.mjs';
import { biopsied, airway, sdf } from './tools/bleed-run.mjs';
import { rerunReplay } from '../src/drills/drill-reach.js';
import { BALLOON, annulusShare, channelLeft, whyNot, balloonWords } from '../src/scope/balloon.js';
import { BTN } from '../src/input/control-frame.js';
import { legendItems } from '../src/ui/legend.js';
import { defaultSettings } from '../src/input/settings.js';

const SOURCES = fs.readFileSync(path.join(SIM, 'docs/sources.md'), 'utf8');
const INDEX = fs.readFileSync(path.join(SIM, 'index.html'), 'utf8');
const near = (x, y, tol, what) => assert.ok(Math.abs(x - y) <= tol, `${what}: ${x} against ${y}`);
/** A run with the balloon of revision 2 (or 1, with rev = true), every seed a stubborn one, the scope wedged in the bleeding segment. */
function wedged(rev = 2, o = {}) { const [d, run, tick] = biopsied('a', 'always', { balloon: rev, ...o }); run(2); return [d, run, tick]; }

test('the share of the suction round a catheter: the ring left, against a direct integral of the flow through it, and the scope sizes', () => {
  // an independent check of the closed form: the velocity in a concentric annulus u(r) = (R^2 - r^2 + (R^2 - a^2) ln(r / R) / ln(R / a)) / 4 (per unit slope and viscosity), summed over the ring
  const integral = (a, R) => { let q = 0; const n = 20000, h = (R - a) / n; for (let i = 0; i < n; i++) { const r = a + (i + 0.5) * h; q += 2 * Math.PI * r * ((R * R - r * r + (R * R - a * a) * Math.log(r / R) / Math.log(R / a)) / 4) * h; } return q / (Math.PI * R ** 4 / 8); };
  for (const [tool, ch] of [[1.33, 2], [1.33, 2.8], [1.8, 2.8], [2, 2.8], [1.8, 2.2]]) near(annulusShare(tool, ch), integral(tool, ch), 2e-5, `${tool} mm in ${ch} mm`);
  assert.equal(annulusShare(0, 2), 1); assert.equal(annulusShare(2, 2), 0); assert.equal(annulusShare(3, 2), 0);
  let last = 1; for (let t = 0.2; t < 2.8; t += 0.2) { const s = annulusShare(t, 2.8); assert.ok(s < last && s > 0, `${t} mm`); last = s; } // a fatter tool leaves less
  assert.ok(annulusShare(1.33, 2.2) > annulusShare(1.33, 2) && annulusShare(1.33, 2.8) > annulusShare(1.33, 2.2)); // a wider channel leaves more
  near(annulusShare(1.33, 2), 0.0418, 0.0005, 'standard, concentric'); near(annulusShare(1.33, 2.8), 0.1436, 0.0005, 'therapeutic, concentric');
  // the catheter lies against one wall: the eccentric factor multiplies the share
  assert.deepEqual([BALLOON.eccentric.value, BALLOON.eccentric.basis], [2, 'estimate']);
  near(channelLeft(2), 0.0837, 0.001, 'standard'); near(channelLeft(2.8), 0.2872, 0.001, 'therapeutic');
  assert.equal(channelLeft(1.2), 0); assert.equal(channelLeft(1.33), 0); assert.ok(channelLeft(50) <= 1 && channelLeft(50) > 0.9);
  // the scope sizes are the ones in the table
  const sizes = Object.fromEntries(scopes.presets.map((p) => [p.id, p.channel_mm.value]));
  assert.deepEqual(sizes, { standard: 2, therapeutic: 2.8, ultrathin: 1.2 });
  assert.ok(SOURCES.includes('### `eccentric`'));
});

test('the run takes the share from its scope: 8% in the standard channel, 29% in the therapeutic one, and 0.38.0 runs keep their flat 30%', () => {
  for (const [id, want] of [['standard', 0.0837], ['therapeutic', 0.2872]]) {
    const [d, run] = wedged(2, { presetId: id });
    assert.equal(d.header.balloon, 2); assert.equal(d.care.suckLeft, 1, 'nothing in the channel yet'); assert.equal(d.channelFull, false);
    d.act('balloon:pass'); run(0.1);
    near(d.care.suckLeft, want, 0.001, id); assert.equal(d.channelFull, true);
    const B = d.balloon.readout(); assert.equal(B.shut, true); near(B.left, want, 0.001, `${id} readout`);
    d.act('balloon:out'); run(0.1); assert.equal(d.care.suckLeft, 1); assert.equal(d.channelFull, false);
  }
  const [old, run] = wedged(true); assert.equal(old.header.balloon, true); assert.equal(old.balloonRev, 1);
  old.act('balloon:pass'); run(0.1); assert.equal(old.care.suckLeft, BALLOON.suckLeft.value); assert.equal(old.channelFull, false); assert.equal(old.balloon.readout().shut, false);
});

test('with the catheter in, the channel draws less of what comes to it: a standard scope cannot keep up with a steady bleed', () => {
  const drawn = (rev, cath, id = 'standard') => {
    const [d, run] = wedged(rev, { presetId: id }); if (cath) d.act('balloon:pass'); run(3);
    const s0 = d.care.count.suckedMl; run(6, { suction: 1 }); return d.care.count.suckedMl - s0;
  };
  const free = drawn(2, false), withIn = drawn(2, true); assert.ok(free > 2, `free ${free.toFixed(2)} mL`);
  assert.ok(withIn < 0.7 * free, `standard: ${withIn.toFixed(2)} mL with the catheter in, ${free.toFixed(2)} mL without`);
  assert.ok(withIn < 6 * 6 * channelLeft(2) * 1.05, `no more than the throttled rate: ${withIn.toFixed(2)} mL`); // 6 mL/s open, 6 s
  near(drawn(2, true, 'therapeutic'), drawn(2, false, 'therapeutic'), 0.3, 'the therapeutic channel still keeps up with this bleed');
});

test('nothing can be instilled or sprayed with the catheter in: the flush, cold saline, tranexamic acid, adrenaline and the lignocaine squirt; they work again with it out', () => {
  const [d, run] = wedged(); d.act('balloon:pass'); run(0.5);
  const A = d.acts.length, C = d.care.count;
  for (const a of ['flush:2', 'flush:10', 'cold:10', 'txa:500', 'adr:50', 'saline:20']) assert.equal(d.act(a), false, a);
  assert.equal(d.acts.length, A, 'a refused act is not recorded'); assert.equal(C.flushes, 0); assert.equal(d.care.pushing, false); assert.deepEqual(d.care.treated, { cold: 0, txa: 0, adr: 0 });
  run(2, { buttons: BTN.spray }); run(1, { buttons: BTN.flush }); assert.equal(C.doses, 0, 'no squirt'); assert.equal(C.lignocaineMl, 0); assert.equal(d.care.pushing, false);
  d.act('balloon:out'); run(0.5);
  assert.equal(d.act('flush:2'), true); run(3); assert.equal(C.flushes, 1); assert.equal(d.act('cold:10'), true); assert.equal(d.care.treated.cold, 1);
  run(3); run(1, { buttons: BTN.spray }); assert.ok(C.doses >= 1, 'the squirt works with it out');
  // the same with a run of 0.38.0: it could be instilled through the catheter
  const [o, orun] = wedged(true); o.act('balloon:pass'); orun(0.5); assert.equal(o.act('flush:2'), true); assert.equal(o.act('cold:10'), false, 'one push at a time'); orun(3); assert.equal(o.act('cold:10'), true);
});

test('the catheter cannot be passed while fluid is going down the channel, and the reason is given', () => {
  const [d, run] = wedged(); assert.equal(d.act('flush:10'), true); assert.equal(d.care.going, true);
  assert.equal(d.act('balloon:pass'), false); assert.equal(d.balloonWhy, 'fluid'); assert.match(whyNot('fluid'), /Fluid is still going in down the channel/);
  run(8); assert.equal(d.care.going, false); assert.equal(d.act('balloon:pass'), true);
  const [o, orun] = wedged(true); o.act('flush:10'); assert.equal(o.act('balloon:pass'), true, '0.38.0 did not mind'); orun(0.1);
});

test('the words on the card and the HUD say so, and practice adds how much suction is left; the legend dims the flush and the lignocaine', () => {
  const [d, run] = wedged(); d.act('balloon:pass'); run(0.3);
  const r = d.balloon.readout();
  assert.match(balloonWords(r, true), /nothing can be instilled, suction down to 8%/); assert.match(balloonWords(r, false), /nothing can be instilled/); assert.doesNotMatch(balloonWords(r, false), /suction/);
  const [t] = wedged(2, { presetId: 'therapeutic' }); t.act('balloon:pass'); assert.match(balloonWords(t.balloon.readout(), true), /suction down to 29%/);
  const [o] = wedged(true); o.act('balloon:pass'); assert.doesNotMatch(balloonWords(o.balloon.readout(), true), /instilled/);
  const settings = defaultSettings(); const dimmed = (items) => items.filter((i) => i.off).map((i) => i.text);
  for (const kind of ['keys', 'pad']) {
    assert.deepEqual(dimmed(legendItems(settings, { kind, balloon: true, shut: true })), ['Instill Solution', 'Lignocaine']);
    assert.deepEqual(dimmed(legendItems(settings, { kind, balloon: true })), []);
    assert.deepEqual(legendItems(settings, { kind, balloon: true, shut: false }), legendItems(settings, { kind, balloon: true }));
  }
  assert.deepEqual(legendItems(settings, { kind: 'touch', balloon: true, shut: true }), []);
});

test('the page gives a reason when a flush or the squirt is tried with the catheter in, starts runs with revision 2, and the help says so', () => {
  const main = fs.readFileSync(path.join(SIM, 'src/main.js'), 'utf8');
  assert.match(main, /bleedMode: app\.bleedMode, cues: true, bleedRev: 2, balloon: 3/);
  assert.match(main, /function salinePressed\(d\) \{\s*if \(d\.channelFull\) \{ toast\(CHANNEL_FULL/); assert.match(main, /function pushSaline\(ml\) \{\s*if \(app\.drill\.channelFull\)/);
  assert.match(main, /sprayHeld && !pushes\.spray && d && app\.mode === 'live' && d\.channelFull/); assert.match(main, /const CHANNEL_FULL = 'The balloon catheter is in the working channel, so nothing can be instilled or sprayed/);
  assert.match(INDEX, /While the catheter is in the channel nothing can be instilled or sprayed/); assert.match(INDEX, /about 8% of the flow in the standard scope and 29% in the therapeutic one/);
  assert.match(fs.readFileSync(path.join(SIM, 'style.css'), 'utf8'), /\.leg\.off \{ opacity: 0\.4; \}/);
});

test('a run of revision 2 plays again to the same state; the acts refused with the catheter in are not in it, and a run of 0.38.0 plays as it did', () => {
  const [d, run] = wedged(); d.act('balloon:pass'); run(1); d.act('flush:5'); d.act('balloon:0.3'); run(20, { buttons: BTN.spray }); d.act('balloon:0'); run(3); d.act('balloon:out'); run(1); d.act('flush:3'); run(5); run(3, { suction: 1 }); d.finish();
  assert.equal(d.header.balloon, 2); assert.deepEqual(d.acts.map((a) => a.act).filter((a) => /^flush/.test(a)), ['flush:3']);
  const again = rerunReplay(d.replay, { buildAirway: () => ({ airway, sdf }), scopes, scoring }).drill;
  assert.equal(again.balloonRev, 2); assert.equal(again.rod.stateHash(), d.rod.stateHash());
  assert.deepEqual(again.summary.bleed, d.summary.bleed); assert.deepEqual(again.balloon.readout(), d.balloon.readout()); assert.deepEqual(again.acts.map((a) => a.act), d.acts.map((a) => a.act));
  assert.equal(again.care.count.flushes, d.care.count.flushes); assert.equal(again.care.count.doses, d.care.count.doses);
  // 0.38.0: instilled through the catheter, and the same run comes back with its flat 30%
  const [o, orun] = wedged(true); o.act('balloon:pass'); orun(1); o.act('flush:5'); orun(8); o.act('balloon:0.3'); orun(10); o.finish();
  assert.equal(o.header.balloon, true);
  const back = rerunReplay(o.replay, { buildAirway: () => ({ airway, sdf }), scopes, scoring }).drill;
  assert.equal(back.balloonRev, 1); assert.equal(back.rod.stateHash(), o.rod.stateHash()); assert.equal(back.care.suckLeft, BALLOON.suckLeft.value); assert.equal(back.care.count.flushes, 1);
});
