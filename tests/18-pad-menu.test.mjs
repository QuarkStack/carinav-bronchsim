// Controller navigation of the menus and overlays, and named marks last (feedback 21/12/2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { stepIndex, scrollRate, DirRepeat, REPEAT_DELAY_S, REPEAT_EVERY_S, SCROLL_PX_S } from '../src/ui/pad-menu.js';
import { padMenuState } from '../src/input/control-frame.js';
import { namedLast } from '../src/drills/naming.js';

test('menu state: D-pad or left stick move, Cross selects, Circle closes, the right stick comes through for scrolling', () => {
  const m = padMenuState({ dpadDown: true, cross: true }, 0, 0, 0.1, -0.8);
  assert.equal(m.down, true); assert.equal(m.up, false); assert.equal(m.select, true); assert.equal(m.close, false);
  assert.equal(m.ry, -0.8); assert.equal(m.rx, 0.1);
  assert.equal(padMenuState({}, -0.7, 0).left, true);
  assert.equal(padMenuState({}).ry, 0);
});

test('menu selection steps wrap at the ends and start at an end with nothing selected', () => {
  assert.equal(stepIndex(0, 4, -1), 3);
  assert.equal(stepIndex(3, 4, 1), 0);
  assert.equal(stepIndex(1, 4, 1), 2);
  assert.equal(stepIndex(-1, 4, 1), 0);
  assert.equal(stepIndex(-1, 4, -1), 3);
  assert.equal(stepIndex(0, 0, 1), -1);
});

test('a held direction acts at once, then repeats after a delay; a new direction acts at once', () => {
  const r = new DirRepeat(), dt = 1 / 120;
  r.reset('down'); // held while the menu opened: does not act
  assert.equal(r.step('down', dt), null);
  r.reset(null);
  assert.equal(r.step('down', dt), 'down');
  let n = 0;
  for (let t = dt; t < REPEAT_DELAY_S - 2 * dt; t += dt) if (r.step('down', dt)) n++;
  assert.equal(n, 0, 'nothing more before the delay');
  n = 0;
  for (let t = 0; t < REPEAT_EVERY_S * 5 + 3 * dt; t += dt) if (r.step('down', dt)) n++;
  assert.ok(n >= 5 && n <= 6, `${n} repeats`);
  assert.equal(r.step('up', dt), 'up');
  assert.equal(r.step(null, dt), null);
});

test('the right stick scrolls nothing in its dead zone and up to the full rate at the stop', () => {
  assert.equal(scrollRate(0.1), 0);
  assert.equal(scrollRate(1), SCROLL_PX_S);
  assert.equal(scrollRate(-1), -SCROLL_PX_S);
  assert.ok(scrollRate(0.5) > 0 && scrollRate(0.5) < SCROLL_PX_S);
});

test('named marks: openings already named go last, each group keeping its order', () => {
  const c = ['RMB', 'LMB', 'RUL', 'BI'].map((branch) => ({ branch }));
  assert.deepEqual(namedLast(c, new Set(['RMB', 'RUL'])).map((x) => x.branch), ['LMB', 'BI', 'RMB', 'RUL']);
  assert.equal(namedLast(c, new Set()), c);
});
