// Lens drops and smears (22/12/2026): drops are left when the lens lifts off the wall, more in the wet upper
// airway, and stay for the better part of a minute; the count is capped; a gentle slide along the wall wipes the
// lens clean, pressing it flat does not; the same seed leaves the same drops (so a replay looks the same).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LensFX, LENS_MAX_DROPS } from '../src/render/lens-fx.js';

const DT = 1 / 60;
// red-out at `red` for `hold` s, then clear for `after` s, at 60 Hz, the lens still
function touch(fx, red, hold, wet, after = 0.2) {
  for (let t = 0; t < hold; t += DT) fx.update(DT, { red, wet });
  for (let t = 0; t < after; t += DT) fx.update(DT, { red: 0, wet });
}
/** The lens on a wall it faces (gap mm away), sliding sideways at `speed` mm/s for `s` seconds. */
function slide(fx, speed, s, { gap = 1.2, red = 0.95, wet = 0.3, from = 0 } = {}) {
  const n = Math.round(s / DT);
  for (let k = 0; k <= n; k++) fx.update(DT, { red, wet, gap, lens: { pos: [from + speed * k * DT, 0, 0], fwd: [0, 0, -1], up: [0, 1, 0] } });
}
const visible = (fx) => fx.drops.filter((d) => d.a > 0.15).length;

test('lens: no drops until the lens lifts off the wall, then a few; none for a graze', () => {
  const fx = new LensFX(7);
  for (let t = 0; t < 0.5; t += DT) fx.update(DT, { red: 0.9, wet: 1 });
  assert.equal(fx.drops.length, 0, 'still on the wall');
  for (let t = 0; t < 0.2; t += DT) fx.update(DT, { red: 0, wet: 1 });
  assert.ok(fx.drops.length >= 1 && fx.drops.length <= LENS_MAX_DROPS, `drops ${fx.drops.length}`);
  for (const d of fx.drops) {
    assert.ok(Math.hypot(d.x, d.y) <= 0.86 && d.r > 0.04 && d.r < 0.3 && d.a > 0 && d.a <= 1, JSON.stringify(d));
  }
  const g = new LensFX(7);
  touch(g, 0.25, 0.5, 1);
  assert.equal(g.drops.length, 0, 'a red-out under 0.35 is not a touch');
});

test('lens: wetter walls leave more and larger drops on average; left alone they stay past 20 s and go by 70 s', () => {
  let wetN = 0, dryN = 0, wetR = 0, dryR = 0;
  for (let s = 1; s <= 40; s++) {
    const a = new LensFX(s), b = new LensFX(s);
    touch(a, 0.9, 0.3, 1); touch(b, 0.9, 0.3, 0.3);
    wetN += a.drops.length; dryN += b.drops.length;
    wetR += a.drops.reduce((m, d) => m + d.r, 0); dryR += b.drops.reduce((m, d) => m + d.r, 0);
  }
  assert.ok(wetN > dryN && wetR > dryR, `wet ${wetN}/${wetR.toFixed(2)} dry ${dryN}/${dryR.toFixed(2)}`);
  const fx = new LensFX(3);
  touch(fx, 1, 0.3, 1);
  const n = fx.drops.length;
  assert.ok(n > 0);
  touch(fx, 0, 20, 1, 0);
  assert.equal(visible(fx), n, 'all still there after 20 s');
  touch(fx, 0, 50, 1, 0);
  assert.equal(fx.drops.length, 0);
});

test('lens: a long deep press in the upper airway smears the lens for several seconds; drops are capped', () => {
  const fx = new LensFX(11);
  touch(fx, 0.95, 1.0, 1);
  assert.ok(fx.smear > 0.5, `smear ${fx.smear}`);
  touch(fx, 0, 5, 1, 0);
  assert.ok(fx.smear > 0.2, `after 5 s ${fx.smear}`);
  touch(fx, 0, 14, 1, 0);
  assert.equal(fx.smear, 0);
  for (let k = 0; k < 10; k++) fx.splash(1);
  assert.equal(fx.drops.length, LENS_MAX_DROPS);
});

test('lens: a gentle wipe of a few millimetres along the wall clears it, and it comes away clean', () => {
  const fx = new LensFX(5);
  fx.splash(1, true);
  const n = visible(fx);
  assert.ok(n >= 4 && fx.smear > 0.5);
  touch(fx, 0, 1, 0.3, 0);
  assert.equal(visible(fx), n, 'nothing clears it in mid-lumen');
  slide(fx, 3, 1.6);
  assert.equal(visible(fx), 0, 'drops rubbed off');
  assert.ok(fx.smear < 0.1, `smear ${fx.smear}`);
  assert.equal(fx.blanch < 0.01, true, 'no blanching from a light touch');
  touch(fx, 0, 0.3, 0.3, 0);
  assert.equal(visible(fx), 0, 'a wiped lens leaves the wall clean');
  // where the wall is awash, a trace comes away with it
  const wet = new LensFX(5);
  slide(wet, 3, 1.6, { wet: 1 });
  touch(wet, 0, 0.3, 1, 0);
  assert.ok(wet.drops.length >= 1 && wet.drops.length <= 2, `${wet.drops.length}`);
  // less than about 3 mm is not a wipe
  const brief = new LensFX(5);
  slide(brief, 3, 0.4);
  touch(brief, 0, 0.3, 0.3, 0);
  assert.ok(brief.drops.length >= 1);
});

test('lens: pressed flat onto the wall it does not wipe: the mucosa blanches and the lens smears', () => {
  const fx = new LensFX(5);
  fx.splash(1);
  const n = visible(fx);
  slide(fx, 3, 1.6, { gap: 0.1 });
  assert.equal(visible(fx), n);
  assert.ok(fx.blanch > 0.95, `blanch ${fx.blanch}`);
  assert.ok(fx.smear > 0.4, `smear ${fx.smear}`);
  touch(fx, 0, 1, 0.3, 0);
  assert.ok(fx.blanch < 0.01, 'the colour comes back when the lens lifts off');
});

test('lens: the same seed leaves the same drops; reset and clear empty the lens; a jump is not a slide', () => {
  const a = new LensFX(42), b = new LensFX(42), c = new LensFX(43);
  for (const fx of [a, b, c]) touch(fx, 0.9, 0.4, 1);
  assert.deepEqual(a.drops, b.drops);
  assert.notDeepEqual(a.drops, c.drops);
  a.clear();
  assert.deepEqual([a.drops.length, a.smear], [0, 0]);
  b.reset(42);
  touch(b, 0.9, 0.4, 1);
  const d = new LensFX(42);
  touch(d, 0.9, 0.4, 1);
  assert.deepEqual(b.drops, d.drops, 'a reset lens starts the sequence again');
  const n = visible(b);
  slide(b, 0, 0.1);
  slide(b, 0, 0.1, { from: 80 });
  assert.equal(visible(b), n, 'moving the scope to a new start does not wipe the lens');
});
