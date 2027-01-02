// Blood on the lens, drawn as a thin red film (0.37.3, drawing only: render/lens-blood.js). It reads the run's LensCare and the
// jet and writes nothing to either, so it can be checked here with a stand-in for the care: it comes at once when the lens dips in
// blood or a jet strikes it, a little shows when either is only close, and it goes when the lens is slid over a wall, held in clear
// fluid or wiped on gauze.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LensBlood } from '../src/render/lens-blood.js';

const DT = 1 / 120;
const care = (o = {}) => ({ t: 0, blood: 0, tinge: 0, under: 0, stain: 0, over: -99, stuck: { mucus: 0, blood: 0 }, fx: { drops: [], _wiped: 0 }, ...o });

/** Steps a LensBlood for `s` seconds with the care changed by `set(c, t)` each frame, and returns it. */
function run(lb, c, s, set = () => {}, jet = null, wall = 0, out = false) {
  const n = Math.round(s / DT);
  for (let i = 0; i < n; i++) { c.t += DT; set(c, i * DT); lb.update(c, jet, wall, out); }
  return lb;
}

/** A lens under undiluted blood: LensCare.blood builds up to 0.45, as much as such a dip leaves, and the fluid it is under is red. */
const dip = (k, t) => { k.blood = Math.min(0.45, 3 * t); k.under = 1; k.stain = 1; k.tinge = 1; };
/** The same lens lifted out of it, the blood still on it. */
const lifted = (k) => { k.blood = 0.45; k.under = 0; k.stain = 0; k.tinge = 0; };

/** A lens that has been dipped in undiluted blood and lifted out of it. */
function dipped() {
  const lb = new LensBlood(), c = care();
  run(lb, c, 0.2);
  run(lb, c, 0.6, dip);
  run(lb, c, 0.05, lifted);
  return { lb, c };
}

test('a clean lens has no film, and one dipped in undiluted blood has a full film within half a second', () => {
  const lb = new LensBlood(), c = care();
  run(lb, c, 0.5);
  assert.equal(lb.level, 0);
  run(lb, c, 0.5, dip);
  assert.ok(lb.level > 0.95, `after 0.5 s in blood: ${lb.level}`);
  run(lb, c, 1, lifted);
  assert.ok(lb.level > 0.95, 'and it stays while nothing takes it off');
});

test('a jet that strikes the lens leaves a film at once, one that only passes close leaves a little, and it is gone again when the jet is', () => {
  const struck = run(new LensBlood(), care(), 0.6, () => {}, { mm: 0.3, k: 1 });
  assert.ok(struck.level > 0.8, `struck: ${struck.level}`);
  const near = run(new LensBlood(), care(), 0.6, () => {}, { mm: 1.8, k: 1 });
  assert.ok(near.level > 0.05 && near.level <= 0.40 + 1e-9, `close by: ${near.level}`);
  const far = run(new LensBlood(), care(), 0.6, () => {}, { mm: 6, k: 1 });
  assert.equal(far.level, 0, 'far off');
  const lb = new LensBlood(), c = care();
  run(lb, c, 0.6, () => {}, { mm: 1.8, k: 1 });
  run(lb, c, 1, () => {}, null);
  assert.ok(lb.level < 0.01, `the jet has gone: ${lb.level}`);
  const weak = run(new LensBlood(), care(), 0.6, () => {}, { mm: 0.3, k: 0.1 });
  assert.ok(weak.level < struck.level, 'a weak jet leaves less');
});

test('sliding over a clean wall takes a film down as slowly as the lens care takes its blood (a third is left after 8 mm), over a bloody wall it takes little', () => {
  const left = (wall, mm) => {
    const { lb, c } = dipped(), before = lb.film;
    run(lb, c, 0.2, (k, t) => { lifted(k); k.fx._wiped = mm * Math.min(1, t / 0.2); }, null, wall);
    return lb.film / before;
  };
  const clean = left(0, 8), bloody = left(1, 8), short = left(0, 2);
  assert.ok(Math.abs(clean - Math.exp(-1)) < 0.05, `8 mm on a clean wall: ${clean}`);
  assert.ok(short > 0.7, `2 mm on a clean wall takes little: ${short}`);
  assert.ok(bloody > 0.8, `8 mm on a bloody wall: ${bloody}`);
  assert.ok(bloody > clean);
  // the lens care's own number: blood goes down by exp(-mm / 8) for a slide over a wall
  assert.ok(Math.abs(left(0, 8) - Math.exp(-8 / 8)) < 0.05);
});

test('held in clear fluid a film goes in a few seconds, in fluid that is bloody itself it stays', () => {
  const clear = dipped(), red = dipped();
  run(clear.lb, clear.c, 3, (k) => { lifted(k); k.under = 1; });
  assert.ok(clear.lb.level < 0.05, `3 s in clear fluid: ${clear.lb.level}`);
  run(red.lb, red.c, 3, (k) => { k.blood = 0.45; k.under = 1; k.stain = 1; k.tinge = 1; });
  assert.ok(red.lb.level > 0.9, `3 s in blood: ${red.lb.level}`);
});

test('blood that has set holds on, and gauze at the tip of a scope outside the patient takes all of it', () => {
  const held = dipped();
  run(held.lb, held.c, 3, (k) => { lifted(k); k.under = 1; k.stuck.blood = 0.45; });
  assert.ok(held.lb.level > 0.45, `rinsed for 3 s but set: ${held.lb.level}`);
  const { lb, c } = dipped();
  assert.ok(lb.level > 0.9);
  run(lb, c, DT, () => {}, null, 0, true);
  assert.equal(lb.level, 0, 'wiped on gauze');
});

test('a drop of water that lands on a lens under blood is a drop of blood, and one that lands on a clean lens shows as water', () => {
  const lb = new LensBlood(), c = care();
  const water = { x: 0, y: 0, r: 0.1, a: 1, full: 1 };
  c.fx.drops.push(water);
  run(lb, c, 0.3);
  assert.ok(lb.clear(water) > 0.99, `on a clean lens: ${lb.clear(water)}`);
  run(lb, c, 0.5, dip);
  const red = { x: 0.2, y: 0, r: 0.1, a: 1, full: 1 };
  c.fx.drops.push(red);
  run(lb, c, 0.1, lifted);
  assert.ok(lb.clear(red) < 0.05, `a drop that lands on a lens under blood: ${lb.clear(red)}`);
  assert.ok(lb.clear(water) < 0.05, 'with a film over it the water drops are hidden as well');
});

test('it reads the care and writes nothing to it, and two runs of the same frames give the same film', () => {
  const frames = (lb, c) => {
    const out = [];
    for (let i = 0; i < 240; i++) { c.t += DT; lb.update(c, i > 60 && i < 140 ? { mm: 0.5, k: 1 } : null, 0.2, false); out.push(lb.level); }
    return out;
  };
  const a = frames(new LensBlood(), care({ blood: 0.2 })), b = frames(new LensBlood(), care({ blood: 0.2 }));
  assert.deepEqual(a, b);
  const frozen = care({ blood: 0.3, t: 5 });
  const deep = (o) => { Object.freeze(o); for (const v of Object.values(o)) if (v && typeof v === 'object') deep(v); return o; };
  deep(frozen);
  const lb = new LensBlood();
  assert.doesNotThrow(() => lb.update(frozen, { mm: 0.5, k: 1 }, 0, false), 'a care that cannot be written to');
  assert.ok(lb.level > 0);
});

test('a new run (another care object, or a clock that goes back) starts with a clean lens', () => {
  const { lb, c } = dipped();
  assert.ok(lb.level > 0.9);
  lb.update(care({ t: 0 }), null, 0, false);
  assert.equal(lb.level, 0, 'another run');
  const again = dipped();
  again.c.t = 0; again.c.blood = 0;
  again.lb.update(again.c, null, 0, false);
  assert.equal(again.lb.level, 0, 'the clock went back: no film left from the run before');
});
