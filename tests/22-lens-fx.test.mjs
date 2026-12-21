// Lens drops and smears (22/12/2026): drops are left when the lens lifts off the wall, more in the wet upper
// airway, they fade, the count is capped, a long deep press in the upper airway smears the lens, and the same
// seed leaves the same drops (so a replay looks the same).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LensFX, LENS_MAX_DROPS } from '../src/render/lens-fx.js';

// red-out at `red` for `hold` s, then clear for `after` s, at 60 Hz
function touch(fx, red, hold, wet, after = 0.2) {
  const dt = 1 / 60;
  for (let t = 0; t < hold; t += dt) fx.update(dt, red, wet);
  for (let t = 0; t < after; t += dt) fx.update(dt, 0, wet);
}

test('lens: no drops until the lens lifts off the wall, then a few; none for a graze', () => {
  const fx = new LensFX(7);
  const dt = 1 / 60;
  for (let t = 0; t < 0.5; t += dt) fx.update(dt, 0.9, 1);
  assert.equal(fx.drops.length, 0, 'still on the wall');
  for (let t = 0; t < 0.2; t += dt) fx.update(dt, 0, 1);
  assert.ok(fx.drops.length >= 1 && fx.drops.length <= LENS_MAX_DROPS, `drops ${fx.drops.length}`);
  for (const d of fx.drops) {
    assert.ok(Math.hypot(d.x, d.y) <= 0.86 && d.r > 0.04 && d.r < 0.3 && d.a > 0 && d.a <= 1, JSON.stringify(d));
  }
  const g = new LensFX(7);
  touch(g, 0.25, 0.5, 1);
  assert.equal(g.drops.length, 0, 'a red-out under 0.35 is not a touch');
});

test('lens: wetter walls leave more and larger drops on average; drops fade within about 12 s', () => {
  let wetN = 0, dryN = 0, wetR = 0, dryR = 0;
  for (let s = 1; s <= 40; s++) {
    const a = new LensFX(s), b = new LensFX(s);
    touch(a, 0.9, 0.3, 1); touch(b, 0.9, 0.3, 0.4);
    wetN += a.drops.length; dryN += b.drops.length;
    wetR += a.drops.reduce((m, d) => m + d.r, 0); dryR += b.drops.reduce((m, d) => m + d.r, 0);
  }
  assert.ok(wetN > dryN && wetR > dryR, `wet ${wetN}/${wetR.toFixed(2)} dry ${dryN}/${dryR.toFixed(2)}`);
  const fx = new LensFX(3);
  touch(fx, 1, 0.3, 1);
  assert.ok(fx.drops.length > 0);
  touch(fx, 0, 12.5, 1, 0);
  assert.equal(fx.drops.length, 0);
});

test('lens: a long deep press in the upper airway smears the lens, which clears in a few seconds; drops are capped', () => {
  const fx = new LensFX(11);
  touch(fx, 0.95, 1.0, 1);
  assert.ok(fx.smear > 0.5, `smear ${fx.smear}`);
  touch(fx, 0, 4, 1, 0);
  assert.equal(fx.smear, 0);
  const dry = new LensFX(11);
  touch(dry, 0.95, 1.0, 0.5);
  assert.equal(dry.smear, 0, 'no smear from the bronchial tree');
  for (let k = 0; k < 10; k++) fx.splash(1);
  assert.equal(fx.drops.length, LENS_MAX_DROPS);
});

test('lens: the same seed leaves the same drops; reset and clear empty the lens', () => {
  const a = new LensFX(42), b = new LensFX(42), c = new LensFX(43);
  for (const fx of [a, b, c]) { touch(fx, 0.9, 0.4, 1); touch(fx, 0.7, 0.2, 0.5); }
  assert.deepEqual(a.drops, b.drops);
  assert.notDeepEqual(a.drops, c.drops);
  a.clear(); assert.equal(a.drops.length, 0); assert.equal(a.smear, 0);
  b.reset(42); assert.equal(b.drops.length, 0);
});
