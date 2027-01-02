// Blood hides what lies under it, and the wound and the jet are drawn as paths in time (0.37.1, drawing only: render/cloud.js,
// render/wound.js, render/spurt-view.js). What can be checked without a browser: the numbers of how fast blood hides, the
// flight of a jet from its paths, and that the wall shader has a patch of blood for each jet of a spot and one under the wound.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HIDES, BARE, BLOOD, solid, buried, cloudy } from '../src/render/cloud.js';
import { SPILLS } from '../src/render/wound.js';
import { flight } from '../src/render/spurt-view.js';
import { SPOT } from '../src/drills/bleed-spot.js';

test('undiluted blood hides what is under it by 0.2 mm, and a thin stain hides nothing', () => {
  assert.ok(buried(1, 0.2) > 0.97, `0.2 mm of undiluted blood: ${buried(1, 0.2)}`);
  assert.equal(buried(1, 0), 0);
  assert.ok(buried(0.02, 0.1) < 0.01, 'a stain of a fiftieth is not solid');
  assert.ok(solid(0) === 0 && solid(1) === 1 && solid(0.5) === 0.5, 'smooth step from 0 to 1');
  let last = -1;
  for (const mm of [0, 0.02, 0.05, 0.1, 0.2, 0.5]) { const b = buried(0.8, mm); assert.ok(b >= last, 'deeper hides more'); last = b; }
  assert.equal(HIDES, 20);
  assert.ok(BARE.every((c, i) => c >= BLOOD[i]), 'a bare film of blood is no darker than a deep pool');
  assert.ok(BARE[0] < 0.8, 'the red channel stays below where tone mapping turns it white');
});

test('seen from inside a pool of blood, the wall behind it is gone in a fraction of a millimetre', () => {
  const see = (stain, s) => cloudy([0, 1, stain], s, 1, 1, 1)[1];
  const clear = see(0, 0.3), blood = see(1, 0.3), thin = see(0.02, 0.3);
  assert.ok(blood < 0.01 * clear, `through 0.3 mm of blood: ${blood} against ${clear}`);
  assert.ok(thin > 0.5 * clear, `a thin stain lets it through: ${thin}`);
});

test('a jet is followed along its path, stronger at the top of a beat, and there is a patch of blood on the wall for each jet and for the wound', () => {
  const J = { pts: [[0, 0, 0], [0.4, 0.1, 0], [0.8, 0.3, 0], [1.2, 0.6, 0], [1.6, 1, 0]], hit: [2, 1.5, 0] };
  const weak = flight(J, {}, () => 0.2), strong = flight(J, {}, () => 1);
  assert.ok(weak.pts.length >= 1 && strong.pts.length > weak.pts.length, `a strong beat reaches further: ${weak.pts.length} against ${strong.pts.length}`);
  assert.deepEqual(strong.pts[0], [0, 0, 0]);
  assert.equal(strong.joined, true, 'it leaves the wound');
  assert.equal(SPILLS, SPOT.jets.value + 1, 'a patch for each of the jets of a spot and one under the wound');
});

test('a free jet is followed out to its front and never doubles back, and blood in the air is lit as the wall is', async () => {
  const J = { pts: [[0, 0, 0], [0.6, 0.1, 0], [1.2, 0.3, 0], [1.8, 0.6, 0]], hit: [2.4, 1, 0] };
  const sdf = { phi: () => -5, grad: () => [0, -1, 0] }, care = { fluid: { sdf, over: () => -1, at: () => 0 } };
  const out = flight(J, care, (t) => (t < 0.02 ? 1 : 0)), d = (p) => Math.hypot(p[0], p[1], p[2]);
  assert.ok(out.pts.length > 3 && out.end === null && out.joined === true, `still in the air: ${out.pts.length} points`);
  for (let i = 1; i < out.pts.length; i++) assert.ok(d(out.pts[i]) >= d(out.pts[i - 1]) - 1e-9, `point ${i} is no nearer the wound than the one before`);
  const { OPAQUE } = await import('../src/render/cloud.js');
  assert.match(OPAQUE, /float lamped\(float fall\)/, 'light on blood in the air and in films');
  assert.match(OPAQUE, /float evened\(float fall\)/, 'light on a pool');
});
