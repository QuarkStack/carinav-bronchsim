// The biopsy site of a bleeding run (0.36.1, replay header bleedRev 2): a point on the wall a few mm ahead of the scope that the blood
// comes out of, a jet from it with each heartbeat, a flow that no longer follows the beat, drugs that cannot stop a stubborn bleed
// by themselves, and runs without bleedRev playing exactly as 0.36.0 did (render/spurt-view.js, drills/bleed-spot.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { biopsied, heavy, airway, sdf } from './tools/bleed-run.mjs';
import { SPOT, biopsySpot } from '../src/drills/bleed-spot.js';
import { BRISK } from '../src/scope/brisk-bleed.js';
import { PATIENT, MOTION } from '../src/scope/patient.js';
import { SpurtView, levelOf, along } from '../src/render/spurt-view.js';

test('the numbers of the spot each have a basis and a note, and the drugs cap has its place in the sources', () => {
  for (const [k, x] of Object.entries(SPOT)) { assert.ok(['estimate', 'literature', 'guideline'].includes(x.basis), k); assert.ok(x.note && x.note.length > 20, k); }
  assert.ok(SPOT.fromMm.value >= 3 && SPOT.toMm.value <= 20 && SPOT.fromMm.value < SPOT.toMm.value);
  assert.equal(BRISK.calmsAtMost.value, 0.6); assert.equal(BRISK.calmsAtMost.basis, 'estimate');
  assert.ok(BRISK.calmsAtMost.value < 1 && BRISK.holdsAtMost.value < 1, 'neither the seal nor the drugs can take a stubborn bleed to nothing');
});

test('the level of fluid in a round airway, and the points along a path', () => {
  assert.equal(levelOf(0), -1); assert.equal(levelOf(1), 1); assert.ok(Math.abs(levelOf(0.5)) < 1e-6, 'half full: the middle');
  let last = -1; for (let f = 0.02; f < 1; f += 0.02) { const y = levelOf(f); assert.ok(y > last, `${f}`); last = y; }
  // the area of the circle below that level comes back as the share that went in
  for (const f of [0.1, 0.3, 0.7, 0.9]) { const y = levelOf(f); assert.ok(Math.abs((Math.PI / 2 + y * Math.sqrt(1 - y * y) + Math.asin(y)) / Math.PI - f) < 1e-6, `${f}`); }
  assert.ok(levelOf(0.1) < -0.4 && levelOf(0.9) > 0.4, 'a tenth full is well under the middle');
  const path = [[0, 0, 0], [3, 0, 0], [3, 4, 0]]; // 7 mm
  assert.equal(along(path, 1).length, 8); assert.deepEqual(along(path, 1)[4], [3, 1, 0]); assert.equal(along(path, 1, 0.5).length, 4);
  assert.deepEqual(along([[1, 2, 3]], 0.1), [[1, 2, 3]]);
});

test('the wound and the jet: one jet for each beat (not for the small second thump), as strong as the beat and the flow, none when the bleed has stopped or the wound is under the pool', () => {
  const u = (x) => ({ value: x }), wall = { uniforms: { uHalf: u(1), uHeave: u([0, 0, 0]), uHeaved: u([0, 0, 0]), uLight: u([0, 0, 0]), uBeam: u([0, 0, 1]), uGain: u(1), uD0: u(10), uUnder: u(0), uTime: u(0), uNoise: u(null), uCloud: u([0, 0, 0, 0]), uStain: u(0), uTinge: u(0) } };
  const view = new SpurtView(wall), pose = { pos: [0, 0, 0], right: [1, 0, 0], up: [0, 1, 0] };
  const spot = { p: [0, -2, 8], in: [0, 1, 0], jets: [0, 1, 2].map((k) => ({ pts: [[0, -1.9, 8], [0.3 * k, -1.2, 8.5], [0.6 * k, 0, 9], [0.9 * k, 1.5, 9.4], [1.2 * k, 2.5, 9.6]], hit: [1.2 * k, 2.5, 9.6] })) };
  let fill = 0; const site = { spot, pulse: 0, stopped: false, rate: 0.09, cell: 4 }, care = { site, fluid: { fill: () => fill } };
  // the pulse of patient.js: the two thumps of lubDub, less their mean over a beat, over what is left of the top
  const rise = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x)), L = PATIENT.lubDub.value, BEAT = 60 / 78;
  const thumps = (s) => L.reduce((x, [at, up, down, size]) => x + size * (rise((s - at) / up) - rise((s - at - up) / down)), 0), mean = L.reduce((n, [, up, down, size]) => n + (size * (up + down)) / 2, 0) / BEAT;
  const pulse = (t) => (thumps(t % BEAT) - mean) / (1 - mean);
  const at = (t) => { site.pulse = pulse(t); view.update(care, pose); return view.jet; };
  // no site, no spot: nothing drawn
  view.update({ site: null }, pose); assert.equal(view.mesh.visible, false); view.update({ site: {} }, pose); assert.equal(view.mesh.visible, false);
  // five beats at 60 frames a second
  let peak = 0, low = 1, beats = 0; const n0 = view.beat;
  for (let t = 0; t < 5 * BEAT; t += 1 / 60) { const j = at(t), k = t % BEAT; if (k > 0.09 && k < 0.2) peak = Math.max(peak, j); if (k > 0.42 && k < 0.7) low = Math.min(low, j); }
  beats = view.beat - n0; assert.equal(beats, 5, 'one for each beat: the second thump does not make another');
  assert.ok(peak > 0.95, `the top of the beat: ${peak}`); assert.equal(low, 0, 'between beats nothing spurts');
  at(0.12); assert.ok(view.n > 20 && view.mesh.visible, `wound, the drops of a jet and the splash: ${view.n}`);
  at(0.6); assert.equal(view.n, 1, 'between beats: the wound alone'); assert.equal(view.mesh.visible, true);
  // the jet follows the flow: a wedge that holds most of it back gives a weak one, none at all when the flow is gone
  site.rate = 0.09; const full = at(0.12), nFull = view.n; site.rate = 0.012; const weak = at(0.12), nWeak = view.n; site.rate = 0; const none = at(0.12);
  assert.ok(full > weak && weak > 0 && none === 0 && nWeak < nFull, `${full} ${weak} ${none} ${nFull} ${nWeak}`); site.rate = 0.09;
  // one of the jets for each beat, in turn
  const firsts = new Set(); for (let b = 0; b < 6; b++) { at(b * BEAT + 0.6); at(b * BEAT + 0.12); firsts.add(view.beat % 3); } assert.equal(firsts.size, 3);
  // a bleed that has stopped: a set wound, no jet
  site.stopped = true; assert.equal(at(0.12), 0); assert.equal(view.n, 1); assert.ok(view.geometry.attributes.aLook.getY(0) < 0.3, 'the wound is set, not red'); site.stopped = false;
  // under the pool: on the roof only when the airway is full; a wound on the side once it is half full; none on the floor as soon as there is fluid
  fill = 0.6; assert.ok(at(0.12) > 0.9, 'a roof wound over a pool that is not up to it'); fill = 0.9999; assert.equal(at(0.12), 0, 'the roof too is under');
  spot.in = [1, 0, 0]; fill = 0.3; assert.ok(at(0.12) > 0.9); fill = 0.7; assert.equal(at(0.12), 0, 'a side wound under the surface');
  spot.in = [0, -1, 0]; fill = 0; assert.ok(at(0.12) > 0.9, 'no fluid'); fill = 0.05; assert.equal(at(0.12), 0, 'a floor wound under the first of the pool');
  // too far from the lens to draw
  spot.in = [0, 1, 0]; fill = 0; spot.p = [0, -2, 500]; view.update(care, pose); assert.equal(view.mesh.visible, false);
});

test('the biopsy spot lies on the wall of the bleeding segment, 5 to 14 mm ahead of the scope, with jets that end at the wall; the same seed gives the same spot', () => {
  const made = [];
  for (const seed of ['a', 'b', 'c']) {
    const [d] = biopsied(seed, 'always'), S = d.bleed.site, sp = S.spot; assert.ok(sp, `${seed}: a spot was found`);
    made.push(JSON.stringify([sp.p, sp.in, sp.cell]));
    const F = d.care.fluid, { cells } = F.grid, slot = d.bleed.case.slot, lens = d.lens;
    assert.equal(S.cell, sp.cell); assert.equal(F.at(sp.p0), sp.cell, 'the slice the wound lies in');
    assert.equal(airway.branches[cells[sp.cell].branch].slot, slot, 'in the segment that bleeds');
    const off = Math.hypot(sp.p[0] - lens.pos[0], sp.p[1] - lens.pos[1], sp.p[2] - lens.pos[2]);
    assert.ok(off >= SPOT.fromMm.value - 0.01 && off <= SPOT.toMm.value + 0.5, `${seed}: ${off} mm from the lens`); assert.ok(Math.abs(sp.s - off) < 0.05, `${sp.s} ${off}`);
    assert.ok(Math.abs(Math.hypot(...sp.in) - 1) < 1e-9 && sdf.phi(sp.p0) < -0.05 && Math.abs(sdf.phi(sp.p)) < 0.05, 'on the wall, and the way out of it is into the airway');
    assert.equal(sp.jets.length, SPOT.jets.value);
    for (const J of sp.jets) {
      assert.ok(J.pts.length >= 3, `${seed}: a jet of ${J.pts.length} points`); assert.deepEqual(J.hit, J.pts[J.pts.length - 1]);
      for (const q of J.pts) assert.ok(sdf.phi(q) < 0, 'every point of a jet lies in the airway');
      assert.ok(sdf.phi(J.hit) > -1, `it ends at the wall: ${sdf.phi(J.hit)} mm`);
      const len = J.pts.reduce((n, q, i) => n + (i ? Math.hypot(q[0] - J.pts[i - 1][0], q[1] - J.pts[i - 1][1], q[2] - J.pts[i - 1][2]) : 0), 0); assert.ok(len > 1 && len < 15, `${len} mm`);
    }
    assert.ok(sp.jets[1].pts[2].some((x, m) => Math.abs(x - sp.jets[0].pts[2][m]) > 0.01), 'the jets are not all the same');
  }
  assert.equal(new Set(made).size, 3, 'another seed, another place');
  const [e] = biopsied('a', 'always'); assert.equal(JSON.stringify([e.bleed.site.spot.p, e.bleed.site.spot.in, e.bleed.site.spot.cell]), made[0]);
  // nothing to find: the run bleeds from the slice it did
  const [f] = biopsied('a', 'always'), F = f.care.fluid, slotOf = (i) => { const b = airway.branches[F.grid.cells[i].branch]; return (b && b.slot) || null; };
  assert.equal(biopsySpot({ lens: f.lens, fluid: F, sdf, slotOf, slot: 'no such segment', draw: 0.3 }), null);
});

test('with bleedRev 2 the drugs cannot stop a stubborn bleed by themselves: what is lost is steady, at about 0.1 mL/s when the wedge is eased, and the same blood comes out of the wound', () => {
  const [d, run] = biopsied('a', 'always'), S = d.bleed.site; assert.ok(S.stubborn);
  heavy(d, run);
  assert.ok(S.calm <= BRISK.calmsAtMost.value + 1e-9 && S.calm > 0.55, `the drugs hold back ${S.calm}`); assert.ok(!S.stopped, 'it has not stopped');
  // and after a fair trial with every dose in, the blood comes straight back: the bleed that looked settled after medicine alone in 0.36.0
  const R = d.bleed.cues.at.refill; assert.ok(R && R.heldS >= 180 && R.ml >= 0.05, JSON.stringify(R));
  // the rate each tick over 4 s with nothing changing: no beat in it
  const rates = []; for (let k = 0; k < 4 * 120; k++) { d.tick({ advance: 0, roll: 0, lever: 0, suction: 0, buttons: 0 }); rates.push(S.rate); }
  const hi = Math.max(...rates), lo = Math.min(...rates); assert.ok(lo > 0.05 && hi < 0.2, `${lo} to ${hi} mL/s`);
  assert.ok(hi / lo < 1.3, `steady: ${hi / lo}`);
  // the same run on bleedRev 1 (0.36.0): the drugs take nearly all of it and the rate follows the heart
  const [e, again] = biopsied('a', 'always', { bleedRev: undefined }), T = e.bleed.site; heavy(e, again, 45);
  assert.ok(T.calm > 0.85, `rev 1: ${T.calm}`);
  const r1 = []; for (let k = 0; k < 4 * 120; k++) { e.tick({ advance: 0, roll: 0, lever: 0, suction: 0, buttons: 0 }); r1.push(T.rate); }
  assert.ok(Math.max(...r1) < 0.05 && Math.max(...r1) > 1.3 * Math.min(...r1), `rev 1: ${Math.min(...r1)} to ${Math.max(...r1)}`);
  // ordinary bleeds still settle: the cap is for the stubborn ones
  const [g, go] = biopsied('a', 'easy'); assert.ok(!g.bleed.site.stubborn); go(1); g.act('cold:10'); go(20); g.act('txa:100'); go(20); g.act('adr:100'); go(140);
  assert.ok(g.bleed.site.stopped, 'an ordinary bleed stops with the wedge and the drugs');
});

test('breathing moves the airways by half of the published size unless a run says otherwise', () => {
  assert.equal(MOTION.breath, 0.5); assert.equal(MOTION.heart, 1);
  const [d] = biopsied('a', 'always', { moves: 'usual' }); assert.deepEqual(d.header.overrides.motion, { breath: 0.5, heart: 1 });
  const [o] = biopsied('a', 'always', { moves: 'usual', overrides: { motion: { breath: 0.75 } } }); assert.deepEqual(o.header.overrides.motion, { breath: 0.75, heart: 1 });
});
