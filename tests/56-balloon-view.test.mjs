// The balloon and its catheter as drawn (0.38.4, drawing only: render/balloon-view.js). It reads the run's balloon readout, its LensCare and its fluid
// and writes none of them. What can be checked without a browser: when it is shown, that it runs out over 0.4 s and keeps to the run's clock, that a
// new run or a clock that goes back starts it clean, how the coat of blood comes on and goes off, and the limits of the outline (never wider than the
// airway, its near end ahead of the lens).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { biopsied } from './tools/bleed-run.mjs';
import { BalloonView } from '../src/render/balloon-view.js';

const wall = () => ({ uniforms: Object.fromEntries(['uHalf', 'uHeave', 'uHeaved', 'uLight', 'uBeam', 'uGain', 'uD0', 'uUnder', 'uTime', 'uNoise', 'uCloud', 'uStain', 'uShown'].map((k) => [k, { value: 0 }]).concat([['uSqueeze', { value: { x: 0, y: 0 } }]])) });
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const posed = (d) => ({ pos: d.lens.pos, fwd: d.lens.fwd, up: d.lens.up, right: cross(d.lens.fwd, d.lens.up) });
/** A bleeding run, wedged, with the balloon passed and the view stepped along with it. */
function passed(seed = 'a') {
  const [d, run] = biopsied(seed, 'always', { balloon: 3 }); run(2);
  const view = new BalloonView(wall()), frame = () => { view.set(d.care, d.readout().balloon, d.lens.pos, null); view.update(d.care, posed(d)); };
  const go = (s, x = {}) => { for (let k = 0; k < Math.round(s * 120); k++) { d.tick({ advance: 0, roll: 0, lever: 0, suction: 0, buttons: 0, ...x }); if (k % 6 === 0) frame(); } };
  frame(); assert.equal(d.act('balloon:pass'), true); return { d, view, go, frame };
}

test('nothing is drawn without a balloon in the channel', () => {
  const [d, run] = biopsied('a', 'always', { balloon: 3 }); run(2);
  const view = new BalloonView(wall());
  view.set(d.care, d.readout().balloon, d.lens.pos, null); view.update(d.care, posed(d));
  assert.equal(view.tube.visible, false); assert.equal(view.skin.visible, false);
  const [e, erun] = biopsied('a', 'always', { balloon: false }); erun(2);
  view.set(e.care, e.readout().balloon, e.lens.pos, null); view.update(e.care, posed(e));
  assert.equal(view.tube.visible || view.skin.visible, false, 'a run without the balloon in its header');
});

test('the catheter runs out over 0.4 s of the run, then the balloon and catheter are both drawn, and it stands still while the run is paused', () => {
  const { d, view, go, frame } = passed();
  go(0.2); assert.ok(view.run > 0.3 && view.run < 0.7, `half way out at 0.2 s: ${view.run}`);
  go(0.4); assert.equal(view.run, 1); assert.equal(view.skin.visible, true); assert.equal(view.tube.visible, true);
  frame(); // (the last picture was drawn a few ticks ago)
  const before = JSON.stringify([view.run, view.slack, view.coat, Array.from(view.materials[1].uniforms.uMid.value)]);
  for (let k = 0; k < 20; k++) frame(); // the run's clock has not moved
  assert.equal(JSON.stringify([view.run, view.slack, view.coat, Array.from(view.materials[1].uniforms.uMid.value)]), before);
  d.act('balloon:out'); go(0.2); assert.ok(view.run < 1 && view.run > 0, 'on its way back in'); go(0.3); assert.equal(view.run, 0); assert.equal(view.place, null); assert.equal(view.tube.visible || view.skin.visible, false);
});

test('a drawing reads the run and writes nothing to it', () => {
  const [a, ar] = biopsied('a', 'always', { balloon: 3 }), [b, br] = biopsied('a', 'always', { balloon: 3 }); ar(2); br(2);
  const view = new BalloonView(wall()); a.act('balloon:pass'); b.act('balloon:pass');
  for (let k = 0; k < 240; k++) { a.tick({ advance: 0, roll: 0, lever: 0, suction: 0, buttons: 0 }); b.tick({ advance: 0, roll: 0, lever: 0, suction: 0, buttons: 0 }); if (k % 6 === 0) { view.set(a.care, a.readout().balloon, a.lens.pos, null); view.update(a.care, posed(a)); } }
  assert.equal(JSON.stringify(a.readout()), JSON.stringify(b.readout())); assert.equal(a.care.t, b.care.t);
});

test('another run, or a clock that goes back, starts it clean: no catheter out, no coat', () => {
  const { d, view, go } = passed(); go(1); view.coat = 0.8; view.reds.fill(1);
  const other = biopsied('a', 'always', { balloon: 3 })[0];
  view.set(other.care, null, other.lens.pos, null); assert.equal(view.run, 0); assert.equal(view.coat, 0); assert.equal(view.place, null);
  view.set(d.care, d.readout().balloon, d.lens.pos, null); view.coat = 0.8; const t = d.care.t; d.care.t = t - 3; // a replay wound on
  view.set(d.care, d.readout().balloon, d.lens.pos, null); assert.equal(view.coat, 0); assert.ok(view.run <= 1); d.care.t = t;
  view.update(other.care, posed(other)); assert.equal(view.tube.visible || view.skin.visible, false, 'not drawn for a care it has not been set with');
});

test('blood on it: under red fluid the coat eases in within about a second and is gone after about twenty; clear fluid leaves it clean', () => {
  const { d, view, go } = passed(), F = d.care.fluid; F.blood = () => 0; F.over = () => 1; go(0.8);
  assert.equal(view.coat, 0, 'clean before it has been under blood: clear fluid leaves it clean');
  F.blood = () => 1;
  go(0.35); assert.ok(view.coat > 0.4 && view.coat < 1, `rising: ${view.coat}`);
  go(1.5); assert.ok(view.coat > 0.95, `nearly all of it within about 1.5 s: ${view.coat}`);
  F.blood = () => 0; go(10); assert.ok(view.coat > 0.4 && view.coat < 0.6, `half after ten seconds: ${view.coat}`);
  go(11); assert.equal(view.coat, 0, 'gone after twenty');
});

test('the outline: never wider than the airway, the near end ahead of the lens, wider and longer with more in it', () => {
  const { d, view, go } = passed(); go(0.8);
  const lens = view._lens(d.lens.pos); assert.ok(lens >= 4 - 1e-6, `the lens is at least 4 mm off: ${lens}`);
  const at = (ml, seal, stretch) => { view.b = { ...view.b, ml, target: ml, mm: 9 * Math.cbrt(ml / 0.5), seal, stretch }; return view._outline(lens); };
  const o1 = at(0.1, 0.13, 0), o3 = at(0.3, 1, 0.05), o5 = at(0.5, 1, 1);
  for (const o of [o1, o3, o5]) { assert.ok(o.R <= Math.max(0.8, view._room(o.N - o.D)) + 1e-9, `no wider than the airway: ${o.R} of ${view._room(o.N - o.D)}`); assert.ok(o.N <= lens - 1.8 + 1e-9, `near end ahead of the lens: ${o.N} of ${lens}`); }
  assert.ok(o1.R < o3.R, 'a gap at 0.1 mL'); assert.ok(o3.full >= o1.full); assert.ok(o5.R >= o3.R - 1e-9);
  for (let i = 0; i < 40; i++) assert.ok(view._r[i] <= Math.max(0.05, view._room(view._s[i])) + 1e-9 || i < 4, `ring ${i} inside the airway`);
});
