// The balloon blocker of the bleeding drill (0.38.0): the catheter and its balloon, what a volume does to the bleeding site, the plug in the fluid,
// the card that gives the acts, the control that opens it, and the same run again from its replay.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scopes, scoring, SIM } from './helpers.mjs';
import { biopsied, airway, sdf } from './tools/bleed-run.mjs';
import { ReachDrill, rerunReplay } from '../src/drills/drill-reach.js';
import { AirwayFluid } from '../src/scope/fluid.js';
import { seedNumber } from '../src/scope/lens-care.js';
import { BALLOON, BALLOON_ACT, STEP_ML, fitMl, whyNot, balloonWords } from '../src/scope/balloon.js';
import { BRISK } from '../src/scope/brisk-bleed.js';
import { bleedNotes, bleedRemarks, balloonRemarks } from '../src/drills/bleed.js';
import { ACTIONS, KEY_ACTIONS, SETTINGS_VERSION, defaultSettings, mapButtons, mergeSettings } from '../src/input/settings.js';
import { BTN } from '../src/input/control-frame.js';
import { legendItems } from '../src/ui/legend.js';

const SOURCES = fs.readFileSync(path.join(SIM, 'docs/sources.md'), 'utf8');
const INDEX = fs.readFileSync(path.join(SIM, 'index.html'), 'utf8');
/** A run with the balloon, every seed a stubborn one (the kind the wedge and the drugs never seal), the biopsies just taken and the scope wedged. */
function wedged(seed = 'a', o = {}) {
  const [d, run] = biopsied(seed, 'always', { balloon: true, ...o });
  run(2); return [d, run];
}
/** The wedge and the drugs have brought a stubborn site to the most they seal it (`holdsAtMost`): where 150 s of wedge would have it. */
function atCap(d, run) { const S = d.bleed.site; S.seal = BRISK.holdsAtMost.value; run(1); return S; }
const inside = (d) => d.scorer.slots[d.bleed.case.slot].inside;
const near = (x, y, tol, what) => assert.ok(Math.abs(x - y) <= tol, `${what}: ${x} against ${y}`);

test('the numbers have a basis and an entry in docs/sources.md, the sizes are the published ones, and a volume is held to what the card can give', () => {
  for (const k of Object.keys(BALLOON)) { assert.ok(BALLOON[k].basis, k); assert.ok(SOURCES.includes(`### \`${k}\``), `${k} is not in docs/sources.md`); }
  for (const k of ['plugHolds', 'setsS']) { assert.ok(BRISK[k].basis === 'estimate', k); assert.ok(SOURCES.includes(`### \`${k}\``), `${k} is not in docs/sources.md`); }
  assert.deepEqual(['catheterMm', 'needsMm', 'maxMl', 'fullMm'].map((k) => [BALLOON[k].value, BALLOON[k].basis]), [[1.33, 'literature'], [2, 'literature'], [0.5, 'literature'], [9, 'literature']]);
  assert.equal(BRISK.setsS.value, 180, 'about 3 minutes (an estimate)');
  assert.equal(STEP_ML, 0.1);
  assert.deepEqual([-1, 0, 0.04, 0.05, 0.14, 0.26, 0.3, 0.44, 0.5, 0.9, 'x', null, undefined].map(fitMl), [0, 0, 0, 0.1, 0.1, 0.3, 0.3, 0.4, 0.5, 0.5, 0, 0, 0]);
  for (const ok of ['balloon:pass', 'balloon:out', 'balloon:0', 'balloon:0.3', 'balloon:0.5']) assert.ok(BALLOON_ACT.test(ok), ok);
  for (const bad of ['balloon', 'balloon:', 'balloon:0.35', 'balloon:-1', 'balloon: pass', 'balloon:PASS', 'balloon:passed', 'ballon:pass']) assert.ok(!BALLOON_ACT.test(bad), bad);
  for (const code of ['channel', 'site', 'wedge', 'already', 'gone', 'same', 'place']) assert.ok(whyNot(code, 1.2).length > 20, code);
  assert.match(whyNot('channel', 1.2), /1\.2 mm.*1\.33 mm.*2 mm or more/); assert.equal(whyNot('nothing'), '');
  assert.equal(balloonWords(null), 'Balloon: not passed');
  const b = { state: 'up', ml: 0.3, target: 0.3, hold: 1, grip: 1, stretch: 0.06, covers: true, blocks: ['RB9', 'RB10'], behindMm: 20, reachMm: 80 };
  assert.equal(balloonWords(b), 'Balloon: 0.3 mL, sealed, also blocks RB9, RB10');
  assert.equal(balloonWords(b, false), 'Balloon: 0.3 mL', 'training leaves out whether it holds, and what it blocks');
  assert.equal(balloonWords({ ...b, ml: 0.1, target: 0.1, hold: 0.15, grip: 0.96, blocks: [] }), 'Balloon: 0.1 mL, leaking');
  assert.match(balloonWords({ ...b, ml: 0.1, target: 0.1, hold: 0, grip: 0.2 }), /too small to hold/);
  assert.match(balloonWords({ ...b, ml: 0.5, target: 0.5, stretch: 1 }), /overstretched/);
  assert.match(balloonWords({ ...b, covers: false }), /not in the bleeding segment/);
  assert.match(balloonWords({ state: 'in', ml: 0, target: 0, blocks: [], behindMm: 70, reachMm: 80 }), /passed, empty, the scope is 70 mm back and 80 mm is the most/);
});

test('the channel: the ultrathin scope refuses the catheter and says why; the standard and the therapeutic scopes take it', () => {
  const [u] = biopsied('a', 'always', { balloon: true, presetId: 'ultrathin' });
  assert.equal(u.balloon.channelMm, 1.2); assert.equal(u.act('balloon:pass'), false); assert.equal(u.balloonWhy, 'channel'); assert.equal(u.balloon.state, 'out');
  assert.match(whyNot(u.balloonWhy, u.balloon.channelMm), /channel of this scope is 1\.2 mm/);
  for (const [id, mm] of [['standard', 2], ['therapeutic', 2.8]]) {
    const [d, run] = biopsied('a', 'always', { balloon: true, presetId: id }); run(2);
    assert.equal(d.balloon.channelMm, mm); assert.equal(d.act('balloon:pass'), true, id); assert.equal(d.balloon.state, 'in');
  }
});

test('it can be passed only while the scope is wedged in a bleeding segment, once, and the acts need a balloon in the channel', () => {
  const e = new ReachDrill({ airway, sdf, scopes, scoring, presetId: 'standard', seed: 'a', drill: 'bleed', bleedMode: 'always', balloon: true, coughs: 'none' });
  e.tick({ advance: 0.3, roll: 0, lever: 0, suction: 0, buttons: 0 });
  assert.equal(e.act('balloon:pass'), false); assert.equal(e.balloonWhy, 'site', 'nothing bleeds yet');
  const [x, runX] = biopsied('a', 'always', { balloon: true }); runX(1.5, { advance: -1 });
  assert.ok(x.care.wedged < 0.5); assert.equal(x.act('balloon:pass'), false); assert.equal(x.balloonWhy, 'wedge', 'drawn back out of the wedge');
  const [d, run] = wedged();
  assert.ok(d.care.wedged >= 0.5 && d.balloon.state === 'out');
  for (const act of ['balloon:0.3', 'balloon:0', 'balloon:out']) { assert.equal(d.act(act), false, act); assert.equal(d.balloonWhy, 'gone', act); }
  assert.ok(d.act('balloon:pass')); assert.equal(d.balloon.state, 'in'); assert.equal(d.balloon.ml, 0);
  assert.equal(d.act('balloon:pass'), false); assert.equal(d.balloonWhy, 'already');
  run(0.5); const r = d.balloon.readout();
  assert.ok(r.behindMm > 8 && r.behindMm < 16, `about 15 mm ahead of the lens along the airway, ${r.behindMm.toFixed(1)} mm in a straight line`);
  assert.ok(r.refMm > 4.5 && r.refMm < 5.5, `the airway it was wedged in, about 5 mm across: ${r.refMm.toFixed(2)}`); assert.ok(r.covers && !r.blocks.length, 'in the segment that bleeds, and nothing else');
  assert.ok(d.act('balloon:0.3')); assert.equal(d.act('balloon:0.3'), false); assert.equal(d.balloonWhy, 'same');
  assert.ok(d.act('balloon:0')); assert.equal(d.balloon.state, 'in'); assert.ok(d.act('balloon:0.2')); assert.ok(d.act('balloon:out')); assert.equal(d.balloon.state, 'out');
  assert.deepEqual(d.acts.map((a) => a.act), ['balloon:pass', 'balloon:0.3', 'balloon:0', 'balloon:0.2', 'balloon:out'], 'only what was done is in the replay');
  assert.equal(d.balloon.log.passes, 1); assert.equal(d.balloon.log.removals, 1);
});

test('what a volume does: 0.1 mL leaks, 0.2 and 0.3 mL seal a segment about 5 mm across, 0.4 and 0.5 mL seal and are overstretched', () => {
  const [d, run] = wedged(); d.act('balloon:pass'); run(0.5);
  const B = d.balloon, at = (ml) => { d.act(`balloon:${ml}`); run(3); return B.readout(); };
  const r1 = at(0.1); assert.ok(r1.hold < 0.3 && r1.grip > 0.8 && r1.seal < 0.3, `0.1 mL: hold ${r1.hold.toFixed(2)}`); near(r1.mm, 5.26, 0.05, '0.1 mL across');
  const r2 = at(0.2); assert.ok(r2.hold >= 0.99 && r2.stretch < 0.2, `0.2 mL: hold ${r2.hold.toFixed(2)} stretch ${r2.stretch.toFixed(2)}`); near(r2.mm, 6.63, 0.05, '0.2 mL across');
  const r3 = at(0.3); assert.ok(r3.hold >= 0.99 && r3.stretch < 0.5, `0.3 mL: hold ${r3.hold.toFixed(2)} stretch ${r3.stretch.toFixed(2)}`); near(r3.mm, 7.59, 0.05, '0.3 mL across');
  const r4 = at(0.4); assert.ok(r4.hold >= 0.99 && r4.stretch >= 0.5 && r4.stretch < 0.95, `0.4 mL: stretch ${r4.stretch.toFixed(2)}`); near(r4.mm, 8.35, 0.05, '0.4 mL across');
  const r5 = at(0.5); assert.ok(r5.hold >= 0.99 && r5.stretch > 0.99, `0.5 mL: stretch ${r5.stretch.toFixed(2)}`); near(r5.mm, 9, 0.001, '0.5 mL is 9 mm across');
  assert.match(balloonWords(r5), /overstretched/); assert.ok(B.log.overS > 0 && B.log.maxMl === 0.5 && B.log.inflations === 5);
  // the volume is not the balloon at once: it fills over a second or so, and lets go over a shorter one
  d.act('balloon:0'); run(0.05); assert.ok(B.ml > 0.3, `still ${B.ml.toFixed(2)} mL`); run(3); assert.equal(B.ml, 0); assert.equal(B.plug, 0);
  // suction is weaker with the catheter in the channel, and back to what it was with it out
  assert.equal(d.care.suckLeft, BALLOON.suckLeft.value); d.act('balloon:out'); assert.equal(d.care.suckLeft, 1); assert.equal(d.care.plug, 0);
});

test('in the fluid the balloon is a plug in the link into its slice: what lies beyond it stays there, nothing runs over it, and a gap seeps past', () => {
  const [d, run] = wedged(); d.act('balloon:pass'); run(0.5);
  const F = d.care.fluid, B = d.balloon, sl = B.slice;
  assert.equal(F.plugLink, -1, 'an empty balloon plugs nothing'); assert.equal(F.plugOpen, 1);
  d.act('balloon:0.3'); run(3);
  assert.equal(F.grid.links[F.plugLink].b, sl, 'the link that leads into the slice it lies in'); assert.ok(F.plugOpen < 0.01, `${F.plugOpen}`);
  d.act('balloon:0.1'); run(3); assert.ok(F.plugOpen > 0.7 && F.plugOpen < 0.95, `too small a balloon leaves most of the link open: ${F.plugOpen.toFixed(2)}`);
  d.act('balloon:out'); assert.equal(F.plugLink, -1); assert.equal(F.plugOpen, 1);
  F.plugAt(sl, 0.25); assert.equal(F.plugOpen, 0.25); assert.ok(F.plugLink >= 0); F.plugAt(-1); assert.equal([F.plugLink, F.plugOpen].join(), '-1,1');
  // the grid alone, with half a mL put in above the plug and then beyond it (ml is in what add() takes: mL)
  const random = (seed) => { let x = seedNumber(seed) % 2147483647 || 1; return () => (x = (x * 16807) % 2147483647) / 2147483647; };
  const { links } = F.grid, above = links[F.grid.cells[sl].links.find((l) => links[l].b === sl)].a;
  const go = (plug, where, open = 0) => {
    const G = new AirwayFluid(sdf, random('a')); G.add(where, 0.5, 2); if (plug) G.plugAt(sl, open);
    for (let k = 0; k < 20 * 120; k++) G.step(1 / 120);
    return { at: G.v[sl], above: G.v[above], below: [...G._beyond(sl)].reduce((t, j) => t + G.v[j], 0), distal: G.total().distal };
  };
  const free = go(false, above), shut = go(true, above);
  assert.ok(free.at > 0.1 && free.below > 1 && free.distal > 0.2, `open: ${JSON.stringify(free)}`);
  assert.equal(shut.at, 0); assert.equal(shut.below, 0); assert.ok(shut.above > 0.1, 'nothing runs over a shut plug: what is left of it stays on the near side');
  const held = go(true, sl), gone = go(false, sl);
  assert.ok(held.at > 10 && held.below > 100 && held.above === 0, `what is beyond it stays there, and does not come back over it: ${JSON.stringify(held)}`); assert.ok(gone.at < 1, 'and with no plug it runs on');
  const gap = go(true, above, 0.5); assert.ok(gap.at > 0.05 && gap.below > shut.below, `half open lets some past: ${JSON.stringify(gap)}`);
});

test('a stubborn bleed: the wedge and the drugs never seal it, 0.3 mL stops it in under a minute, 0.1 mL does not', () => {
  const rate = (d) => d.bleed.site.rate * 60;
  // the wedge alone holds it at the most it seals (test 52); with the balloon in and 0.3 mL up it goes on to close
  const [c, runC] = wedged(); const S0 = atCap(c, runC); assert.ok(S0.stubborn && !S0.stopped && rate(c) > 1, `still bleeding at ${rate(c).toFixed(2)} mL a minute`);
  c.act('balloon:pass'); runC(1); c.act('balloon:0.3'); runC(60);
  assert.ok(S0.stopped, 'stopped'); assert.ok(S0.t - S0.stoppedS > 5, 'some time ago'); assert.equal(rate(c), 0);
  assert.ok(S0.tamponS > 5 && S0.tamponS < 60, `${S0.tamponS}`); assert.equal(S0.undone, 0);
  // 0.1 mL: the cap is lifted a little (the seal goes from 0.78 to about 0.81), and it still bleeds
  const [x, runX] = wedged(); const SX = atCap(x, runX); x.act('balloon:pass'); runX(1); x.act('balloon:0.1'); runX(90);
  assert.ok(!SX.stopped && SX.tamponS === 0, 'never closed'); assert.ok(rate(x) > 1, `still bleeding at ${rate(x).toFixed(2)} mL a minute`);
  assert.ok(SX.seal > 0.79 && SX.seal < 0.83, `${SX.seal}`);
  // a balloon that is in the channel but empty changes nothing: the run goes as it would without it
  const [y, runY] = wedged(); runY(20); y.act('balloon:pass'); runY(20);
  const [z, runZ] = wedged('a', { balloon: false }); runZ(40);
  assert.equal(y.bleed.site.seal, z.bleed.site.seal); assert.equal(y.bleed.site.lost, z.bleed.site.lost);
});

test('let down too soon, the bleeding comes back; held for 3 minutes, it stays stopped when the balloon goes down', () => {
  const [d, run] = wedged(); const S = atCap(d, run), rate = () => S.rate * 60, notes = () => bleedNotes(d.bleed, inside(d), d.care, d.balloon.readout()).points.join(' ');
  d.act('balloon:pass'); run(1); d.act('balloon:0.3'); run(50); assert.ok(S.stopped && S.tamponS > 5 && S.tamponS < BRISK.setsS.value, `${S.tamponS}`);
  assert.match(notes(), /In this drill, leave it up for about 3 minutes, then deflate it and look/);
  d.act('balloon:0'); run(3);
  assert.ok(!S.stopped, 'open again'); assert.equal(S.undone, 1); assert.ok(rate() > 0.3, `${rate().toFixed(2)} mL a minute`); assert.ok(S.seal > 0.77 && S.seal <= 0.78 + 1e-9, `${S.seal}`);
  assert.match(notes(), /came back when the balloon was let down/);
  d.act('balloon:0.3'); run(45); assert.ok(S.stopped, 'closed again');
  run(BRISK.setsS.value - S.tamponS + 2); assert.ok(S.tamponS >= BRISK.setsS.value && S.stopped, `${S.tamponS}`);
  assert.match(notes(), /been up long enough/);
  d.act('balloon:0'); run(30); assert.ok(S.stopped && S.undone === 1, 'it stays stopped'); assert.equal(rate(), 0);
  assert.match(notes(), /stayed dry with the balloon down/);
  // the results
  d.finish(); const b = d.summary.bleed, L = b.balloon;
  assert.equal(L.passes, 1); assert.equal(L.inflations, 2); assert.equal(L.deflations, 2); assert.equal(L.maxMl, 0.3); assert.equal(L.undone, 1); assert.ok(L.tamponS >= BRISK.setsS.value); assert.ok(L.sealedS > 100);
  assert.deepEqual(L.events.map((e) => e.kind), ['pass', 'inflate', 'deflate', 'inflate', 'deflate']); assert.ok(L.events.every((e, i) => i === 0 || e.at >= L.events[i - 1].at));
  const words = balloonRemarks(b); assert.ok(words.some((r) => r.ok && /closed the way out of RB8/.test(r.text)) && words.some((r) => r.ok && /long enough for the clot to set/.test(r.text)));
  assert.ok(words.some((r) => !r.ok && /let down before the clot had set \(once\)/.test(r.text)));
  assert.ok(bleedRemarks(b).some((r) => /closed the way out/.test(r.text)), 'they are in the results');
  assert.ok(!bleedRemarks(b).some((r) => /never settled/.test(r.text)), 'and a bleed that the balloon settled is not said to have never settled');
});

test('the scope drawn back too far takes the balloon with it, and one that runs on past it pushes it on; both leave it empty at the lens', () => {
  const [d, run] = wedged(); d.act('balloon:pass'); run(1); d.act('balloon:0.3'); run(3);
  const B = d.balloon, far = B.readout().reachMm; assert.equal(far, 80);
  let k = 0; while (B.log.dragged === 0 && k++ < 120 * 30) d.tick({ advance: -0.6, roll: 0, lever: 0, suction: 0, buttons: 0 });
  assert.equal(B.log.dragged, 1, 'dragged out'); assert.equal(B.state, 'in'); assert.equal(B.ml, 0); assert.equal(d.care.plug, 0);
  assert.ok(B.behindMm < 25, `and at the lens again: ${B.behindMm.toFixed(1)} mm`); assert.equal(B.events.at(-1).kind, 'dragged');
  // a lens that has gone on 3 mm past it: pushed (a lens placed for the test, as the balloon reads only its position and direction)
  const [e, runE] = wedged(); e.act('balloon:pass'); runE(1); e.act('balloon:0.2'); runE(2);
  const E = e.balloon, f = e.lens.fwd, p = E.at.map((x, i) => x + 3 * f[i]);
  E.update(0.001, { pos: p, fwd: f }); assert.equal(E.log.pushed, 1); assert.equal(E.state, 'in'); assert.equal(E.ml, 0); assert.equal(E.events.at(-1).kind, 'pushed');
  // 1.5 mm past it and 79 mm back it stays where it is
  const [g, runG] = wedged(); g.act('balloon:pass'); runG(1); const G = g.balloon, h = g.lens.fwd;
  G.update(0.001, { pos: G.at.map((x, i) => x + 1.5 * h[i]), fwd: h }); assert.equal(G.log.pushed, 0);
  G.update(0.001, { pos: G.at.map((x, i) => x - 79 * h[i]), fwd: h }); assert.equal(G.log.dragged, 0); assert.equal(G.state, 'in');
  G.update(0.001, { pos: G.at.map((x, i) => x - 81 * h[i]), fwd: h }); assert.equal(G.log.dragged, 1);
  // the results say so
  d.finish(); assert.ok(balloonRemarks(d.summary.bleed).some((r) => !r.ok && /took the balloon with it \(once\)/.test(r.text)));
});

test('in a trunk it also blocks the healthy segments beyond it, which the card and the results name', () => {
  const [d, run] = wedged(); const B = d.balloon, F = d.care.fluid, { cells, links } = F.grid, wedge = d.care.slice;
  // from further up the bronchus the balloon is in a trunk that leads to other segments too
  let i = wedge, found = false;
  for (let k = 0; k < 60 && !found; k++) {
    B.state = 'out'; d.care.slice = i; assert.equal(B._anchor(d.lens), '');
    if (B.routes.length >= 2) found = true; else { const up = cells[i].links.map((l) => links[l]).find((L) => L.b === i); if (!up) break; i = up.a; }
  }
  d.care.slice = wedge; assert.ok(found, 'a slice that leads to more than one segment lies above the wedge');
  assert.ok(B.covers, 'the bleeding segment is among them'); assert.ok(B.blocks.length >= 1 && !B.blocks.includes(d.bleed.case.slot) && B.routes.length === B.blocks.length + 1);
  B.state = 'up'; B.target = B.ml = 0.3; B.hold = 1; B.grip = 1; B.stretch = 0; B.seal = 1;
  assert.match(balloonWords(B.readout()), new RegExp(`also blocks ${B.blocks.join(', ')}`));
  // a balloon that is sealed where the bleeding segment does not lie is said to be so, and plugs the bleeding site not at all
  B.routes = B.routes.filter((s) => s !== d.bleed.case.slot); B._sortOut(); assert.ok(!B.covers);
  assert.match(balloonWords(B.readout()), /not in the bleeding segment/);
  assert.match(bleedNotes(d.bleed, inside(d), d.care, { ...B.readout(), ml: 0.3, target: 0.3, hold: 1, grip: 1, stretch: 0 }).points.join(' '), /does not lead to RB8/);
});

test('the card: four lines, Left and Right set the volume, only the control that opened it gives the line that is lit, and a click on a line not lit lights it', async () => {
  const node = () => ({ classList: { toggle(name, on) { this[name] = on; } }, append() {}, replaceChildren() {}, addEventListener(type, f) { this[type] = f; }, setAttribute() {}, hidden: true });
  const had = globalThis.document; globalThis.document = { createElement: node };
  try {
    const { BalloonMenu, BALLOON_LINES, lineOpen } = await import('../src/ui/balloon-menu.js');
    const given = [], m = new BalloonMenu(node(), (act, id) => given.push([act, id]));
    assert.deepEqual(BALLOON_LINES.map((L) => L.id), ['pass', 'inflate', 'deflate', 'out']);
    assert.deepEqual(['out', 'in', 'up'].map((s) => BALLOON_LINES.map((L) => lineOpen(L.id, s))), [[true, false, false, false], [false, true, false, true], [false, true, true, true]]);
    m.show('', []); assert.ok(m.open && m.sel === 0, 'Pass the balloon is lit first'); assert.equal(m.lines[0].classList.off, false); assert.equal(m.lines[1].classList.off, true, 'and what cannot be given yet is dimmed');
    m.choose(2); m.move(1); m.choose(9); assert.equal(m.sel, 3); assert.equal(given.length, 0, 'the light moves and gives nothing');
    m.choose(0); m.pick(); assert.deepEqual(given.pop(), ['balloon:pass', 'pass']); assert.ok(!m.open);
    m.sync({ state: 'in', ml: 0, target: 0, hold: 0, grip: 0, stretch: 0, covers: true, blocks: [], behindMm: 15, reachMm: 80 }); m.show('', []); assert.equal(m.sel, 1, 'once passed, Inflate is lit');
    assert.equal(m.ml, 0.1, 'the volume starts at the smallest step'); m.nudge(2); assert.equal(m.ml, 0.3); assert.match(m.lines[1].amt.textContent, /0\.3 mL/); assert.match(m.dialName.textContent, /0\.3 mL/);
    m.nudge(99); assert.equal(m.ml, 0.5, 'held to the most'); m.nudge(-99); assert.equal(m.ml, 0.1, 'and to the least'); m.setMl(0.27); assert.equal(m.ml, 0.3);
    m.nudge(1); m.pick(); assert.deepEqual(given.pop(), ['balloon:0.4', 'inflate']);
    m.show('', []); assert.equal(m.ml, 0.4, 'the volume is kept while the page is open'); m.choose(2); m.nudge(1); assert.equal(m.ml, 0.4, 'the arrows do nothing on the other lines'); m.pick(); assert.deepEqual(given.pop(), ['balloon:0', 'deflate']);
    m.show('', []); m.choose(3); m.pick(); assert.deepEqual(given.pop(), ['balloon:out', 'out']);
    // a click: on a line not lit it lights it, and on the lit line it gives it
    m.show('', []); const click = (i) => m.lines[i].pointerdown({ preventDefault() {} });
    click(2); assert.ok(m.open && m.sel === 2 && given.length === 0, 'lit, and nothing given'); click(2); assert.deepEqual(given.pop(), ['balloon:0', 'deflate']); assert.ok(!m.open);
    // every act it gives is one the drill takes
    for (const L of BALLOON_LINES) assert.ok(BALLOON_ACT.test(L.act('0.3')), L.id);
    // what the card says of the balloon, and a new run starts it over
    m.sync({ state: 'up', ml: 0.3, target: 0.3, hold: 1, grip: 1, stretch: 0.06, covers: true, blocks: [], behindMm: 20, reachMm: 80 }, true); assert.equal(m.status.textContent, 'Balloon: 0.3 mL, sealed');
    m.sync({ state: 'up', ml: 0.3, target: 0.3, hold: 1, grip: 1, stretch: 0.06, covers: true, blocks: [], behindMm: 20, reachMm: 80 }, false); assert.equal(m.status.textContent, 'Balloon: 0.3 mL');
    m.reset(); assert.equal(m.state, 'out'); assert.ok(!m.open); m.show('', []); assert.equal(m.sel, 0); assert.equal(m.ml, 0.4, 'the volume stays');
    // a cap follows the lit line
    const drawn = {}; m.lines.forEach((b, i) => { b.capSlot.replaceChildren = (...a) => { drawn[i] = a.length; }; });
    m.setHelp('hint', [{ text: 'B' }]); assert.deepEqual([drawn[0], drawn[1]], [1, 0], 'only the lit line has it'); m.move(1); assert.deepEqual([drawn[0], drawn[1]], [0, 1]); m.setHelp('', []); assert.equal(drawn[1], 0, 'none on touch');
  } finally { globalThis.document = had; }
});

test('the control: B opens it, Name does on a controller that has no button for it, the Balloon button is on the touch panel, and the replay leaves the press out', () => {
  assert.equal(SETTINGS_VERSION, 12); const d = defaultSettings();
  assert.deepEqual(d.keys.balloon, ['KeyB']); assert.ok(ACTIONS.balloon && KEY_ACTIONS.includes('balloon'), 'it can be set in Controls');
  assert.equal(BTN.balloon, 262144); assert.ok(!Object.entries(BTN).some(([k, v]) => k !== 'balloon' && v === BTN.balloon));
  assert.equal(d.buttons.square, 'name', 'Square is Name on the controller: it opens the card in this drill');
  d.buttons.mute = 'balloon'; assert.ok(mapButtons(d, { mute: true }, {}, BTN).pressed & BTN.balloon); assert.equal(mapButtons(d, { mute: true }, { mute: true }, BTN).pressed, 0, 'once for each press'); d.buttons.mute = 'none';
  assert.ok(mapButtons(d, { square: true }, {}, BTN).pressed & BTN.name);
  // a save from before gains the key unless it was in use
  const old = (keys) => { const s = defaultSettings(); s.version = 11; delete s.keys.balloon; Object.assign(s.keys, keys); return mergeSettings(s); };
  assert.deepEqual([old({}).keys.balloon, old({}).version], [['KeyB'], 12]); assert.deepEqual(old({ recentre: ['KeyB'] }).keys.balloon, [], 'a key in use stays where it was');
  // the legend: in the bleeding drill only, with B on the keyboard and Square on the controller
  const has = (o) => legendItems(defaultSettings(), o).find((x) => x.text === 'Balloon');
  assert.equal(has({}), undefined); assert.equal(has({ balloon: true }).caps[0].text, 'B'); assert.equal(has({ kind: 'pad', balloon: true }).caps[0].title, 'Square'); assert.equal(has({ kind: 'touch', balloon: true }), undefined);
  // the page: a card for it, no note that the balloon is missing
  assert.ok(/<div id="balloon" class="namer saline"[^>]*hidden><\/div>/.test(INDEX)); assert.ok(!/start-bleed-note|not in this version yet/.test(INDEX));
  assert.match(fs.readFileSync(path.join(SIM, 'src/input/touch.js'), 'utf8'), /<button data-b="balloon" hidden>Balloon<\/button>/);
  // the press is no part of what the replay keeps, and starts nothing
  const [x] = biopsied('a', 'always', { balloon: true }), before = x.ticks; x.tick({ advance: 0, roll: 0, lever: 0, suction: 0, buttons: BTN.balloon | BTN.name });
  assert.equal(x.ticks, before + 1); const last = x.recorder.push({ advance: 0, roll: 0, lever: 0, suction: 0, buttons: BTN.balloon | BTN.name | BTN.fine }); assert.equal(last.buttons, BTN.fine);
});

test('Average is the default of the bleeding drill on the page, and a run without the balloon in its header has none and plays as before', () => {
  const main = fs.readFileSync(path.join(SIM, 'src/main.js'), 'utf8');
  assert.match(main, /drillType: 'segment-reach', balCase: BAL_IDS\[0\], bleedMode: 'average'/); assert.match(main, /bleedModeOf\(params\.get\('bleed'\) \|\| prefs\.bleed \|\| 'average'\)/);
  assert.match(main, /bleedMode: app\.bleedMode, cues: true, bleedRev: 2, balloon: 3/, 'a new bleeding run from the page has the balloon');
  const [d, run] = biopsied('a', 'always', { balloon: false }); run(3);
  assert.equal(d.header.balloon, undefined); assert.equal(d.balloon, null); assert.equal(d.act('balloon:pass'), false); assert.equal(d.readout().balloon, null);
  assert.equal(d.care.plug, 0); assert.equal(d.care.suckLeft, 1); assert.equal(d.care.fluid.plugLink, -1);
  d.finish(); assert.equal(d.summary.bleed.balloon, undefined);
  assert.match(bleedRemarks({ ...d.summary.bleed, stubborn: true, stopped: false }).map((r) => r.text).join(' '), /which this run did not have/);
  assert.match(bleedNotes(d.bleed, true, d.care).id, /^bleed-/);
  const [e] = biopsied('a', 'always', { balloon: true }); assert.equal(e.header.balloon, true); assert.ok(e.balloon && e.readout().balloon.state === 'out');
});

test('a run with the balloon plays again to the same state, summary and balloon', () => {
  const [d, run] = wedged(); d.act('balloon:pass'); run(1); d.act('balloon:0.3'); run(40); d.act('balloon:0'); run(3); d.act('balloon:0.2'); run(20); run(1.5, { advance: -1 }); run(2); d.finish();
  assert.equal(d.header.balloon, true); assert.ok(d.acts.some((a) => a.act === 'balloon:0.2'));
  const again = rerunReplay(d.replay, { buildAirway: () => ({ airway, sdf }), scopes, scoring }).drill;
  assert.equal(again.balloon !== null, true); assert.equal(again.rod.stateHash(), d.rod.stateHash());
  assert.deepEqual(again.summary.bleed, d.summary.bleed); assert.deepEqual(again.balloon.readout(), d.balloon.readout());
  assert.deepEqual(again.acts.map((a) => a.act), d.acts.map((a) => a.act));
});
