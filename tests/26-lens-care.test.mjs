// Lens care (22/12/2026): what a saline flush, suction, a wipe and the gauze do to the lens; suction held on the wall
// (the airway shuts, marks, blood); none of it moves the scope; replays carry the flush; settings; the legend.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anatomy, scopes, scoring } from './helpers.mjs';
import { LensCare, CARE, seedNumber } from '../src/scope/lens-care.js';
import { ReachDrill, rerunReplay } from '../src/drills/drill-reach.js';
import { ReplayRecorder, readReplay, REPLAY_VERSION } from '../src/debug/replay.js';
import { BTN } from '../src/input/control-frame.js';
import { defaultSettings, mergeSettings, mapButtons, ACTIONS, KEY_ACTIONS } from '../src/input/settings.js';
import { legendItems, menuCaps } from '../src/ui/legend.js';

const DT = 1 / 120;
const { airway, sdf } = anatomy();
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`);

/** The lens on a branch's axis, a share t of the way along it, looking down it; off: mm to its right; yaw: turned that way (rad). */
function lensIn(id, t = 0.5, { off = 0, yaw = 0 } = {}) {
  const b = airway.byId[id];
  let f = b.dir.slice();
  const d = -f[1];
  let u = [0, -1, 0].map((x, i) => x - d * f[i]);
  const l = Math.hypot(...u); u = u.map((x) => x / l);
  const r = [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]];
  const pos = b.start.map((x, i) => x + (b.end[i] - x) * t + r[i] * off);
  if (yaw) f = f.map((x, i) => x * Math.cos(yaw) + r[i] * Math.sin(yaw));
  return { pos, fwd: f, up: u };
}
const make = (o = {}) => new LensCare({ sdf, presetId: 'standard', tipR: 2.45, nearMm: 3, gap: 20, seed: 'test', ...o });
function run(care, s, o = {}, each) {
  for (let k = 1; k <= Math.round(s / DT); k++) { care.update(DT, { lens: SEG, gap: 20, ...o }); if (each) each(k * DT, care); }
  return care;
}
const SEG = lensIn('RB6', 0.3), TRACHEA = lensIn('TR', 0.5), WALL = lensIn('LMB', 0.7, { off: 2.75, yaw: 0.6 });
/** One proper flush: 5 mL, then a second of suction in short bursts, stopped before the airway shuts for long. */
const flushed = (c, o = {}) => { run(c, 1.1, { flush: true, ...o }); run(c, 0.5, { suction: 1, ...o }); run(c, 0.3, o); run(c, 0.5, { suction: 1, ...o }); run(c, 1.2, o); return c; };

test('every value says where it comes from, and the times before marks and blood are labelled estimates', () => {
  for (const [k, o] of Object.entries(CARE)) {
    assert.ok(['technique', 'derived', 'estimate'].includes(o.basis), k);
    assert.ok(o.note && o.note.length > 10, k);
  }
  assert.equal(CARE.markS.basis, 'estimate'); assert.equal(CARE.bleedS.basis, 'estimate');
  assert.ok(CARE.suctionMlS.note.includes('10.1186/s12890-022-01982-4'));
});

test('a tap flushes 2 mL and holding gives up to 5; it takes a new press to push again', () => {
  const tap = run(run(make(), DT, { flush: true }), 3);
  near(tap.summary().salineMl, 2, 0.05, 'tap'); assert.equal(tap.summary().flushes, 1);
  const held = run(make(), 4, { flush: true });
  near(held.summary().salineMl, 5, 0.05, 'held'); assert.equal(held.summary().flushes, 1);
  run(run(held, 0.1), 0.5, { flush: true });
  assert.equal(held.summary().flushes, 2);
});

test('the view whites out, turns cloudy, and clears over about a second; the water is drawn off by suction', () => {
  const c = make(), seen = {};
  run(c, 1.6, {}, () => {}); // nothing yet
  assert.equal(c.state(), 'clear');
  run(c, 0.4, { flush: true }, (t, k) => { if (k.white === 1) seen.white = (seen.white || 0) + DT; });
  near(seen.white, 0.1, 0.02, 'white for a tenth of a second');
  assert.ok(c.under > 0.9 && c.murk > 0.7, `under ${c.under}, murk ${c.murk}`);
  assert.equal(c.state(), 'under water');
  run(c, 0.6, { flush: true }); // held to 5 mL: there is enough to fill the segment
  run(c, 0.3);
  assert.ok(c.under > 0.5, 'a segment holds the water for a moment');
  run(c, 0.7);
  assert.ok(c.murk < 0.15, `still cloudy ${c.murk}`);
  let streaks = 0;
  const dry = make();
  run(dry, 1, { flush: true });
  run(dry, 0.8, { suction: 1 }, (t, k) => { if (k.swirl > 0.3) streaks += DT; });
  assert.ok(streaks > 0.06, `streaks for ${streaks} s`); // (a segment holds about 1 mL, soon drawn off)
  assert.equal(dry.under, 0);
  // a bigger channel empties the same water sooner
  const left = (id) => { const k = make({ presetId: id }); run(k, 1, { flush: true }); run(k, 0.3, { suction: 1 }); return k.count.salineMl - k.count.suckedMl; };
  assert.ok(left('ultrathin') > left('standard') && left('standard') > left('therapeutic'));
});

test('as air returns the last water is drawn off toward the channel, or down when nothing is sucking', () => {
  const passes = (lens, o) => {
    const c = make(), seen = [];
    run(c, 1.05, { flush: true, lens });
    run(c, 3, { lens, ...o }, (t, k) => { if (k.arc.k > 0) seen.push({ ...k.arc }); });
    return seen;
  };
  const sucked = passes(TRACHEA, { suction: 1 }), left = passes(TRACHEA, {});
  assert.ok(new Set(sucked.map((a) => a.n)).size >= 2, 'more than one pass');
  assert.ok(sucked.every((a) => a.x > 0.3), 'to the right of the view, where the channel is');
  assert.ok(left.length > 3 && left.every((a) => a.y < -0.3), 'down');
  for (let i = 1; i < sucked.length; i++) if (sucked[i].n === sucked[i - 1].n && sucked[i].r0 === sucked[i - 1].r0) assert.ok(sucked[i].r < sucked[i - 1].r, 'closing in');
});

test('one flush with suction takes drops, thin mucus, fresh blood and fog; without suction it leaves drops', () => {
  for (const what of ['drops', 'mucus', 'blood', 'fog']) {
    const c = make(); c.dirty(what); c.lensC = 37; // (warm: a cold lens fogs again, below)
    assert.ok(c.dirt() > 0.2, `${what} shows`);
    flushed(c, { lens: TRACHEA });
    assert.ok(c.dirt() < 0.06, `${what}: ${c.dirt()} left`);
    assert.equal(c.summary().cleared.flush, 1, `${what} counted once`);
  }
  const c = make();
  run(c, 0.1, { flush: true, lens: TRACHEA }); run(c, 1.5, { lens: TRACHEA });
  assert.ok(c.fx.drops.length > 0, 'spots');
  assert.equal(c.state(), 'drops');
  // suction within the next second still takes them, and tidying up after itself is not a lens cleared
  const d = make();
  run(d, 0.1, { flush: true, lens: TRACHEA });
  run(d, 1, { lens: TRACHEA }, (t, k) => { if (k.fx.drops.length) seenDrops = true; });
  run(d, 0.4, { suction: 1, lens: TRACHEA });
  assert.ok(seenDrops); assert.equal(d.fx.drops.length, 0); assert.equal(d.summary().cleared.flush, 0);
});
let seenDrops = false;

test('thick mucus and clot come off by halves, and after three tries the gauze is suggested', () => {
  for (const what of ['thick', 'clot']) {
    const c = make(); c.dirty(what);
    const left = [];
    let hint = 0;
    for (let i = 0; i < 6; i++) { flushed(c, { lens: TRACHEA }); left.push(c.dirt()); hint += c.take().filter((e) => e === 'stubborn').length; }
    assert.ok(left[0] > 0.2 && left[0] < 0.35, `${what} after one ${left[0]}`);
    assert.ok(left[1] < 0.65 * left[0], `${what} after two ${left[1]}`);
    assert.ok(left[5] < 0.06, `${what} in the end ${left[5]}`);
    assert.ok(hint <= 1, 'said once');
  }
  // without suction it comes off more slowly, and the hint comes after the third try
  const c = make(); c.dirty('thick');
  const said = [];
  for (let i = 0; i < 3; i++) { run(c, 0.1, { flush: true, lens: TRACHEA }); run(c, 3, { lens: TRACHEA }); said.push(c.take().includes('stubborn')); }
  assert.deepEqual(said, [false, false, true]);
});

/** The lens slid gently along the wall for s seconds. */
const wipe = (c, s) => {
  for (let k = 0; k < Math.round(s / DT); k++) {
    const p = SEG.pos.map((x, i) => x + SEG.up[i] * 5 * k * DT);
    c.update(DT, { lens: { ...SEG, pos: p }, gap: 1.0, wet: 0.3 });
  }
};

test('a gentle wipe takes thin mucus and fog but only spreads blood', () => {
  for (const what of ['mucus', 'fog']) {
    const c = make(); c.dirty(what);
    wipe(c, 3);
    assert.ok(c.fx.smear + c.fog < 0.1, `${what} ${c.fx.smear + c.fog}`);
  }
  const b = make(); b.dirty('blood');
  wipe(b, 1.5);
  assert.ok(b.blood > 0.25, `blood ${b.blood}`);
});

test('suction in a segment shuts the airway within half a second, as in the clip, and it springs open in a tenth', () => {
  const c = make(), open = {};
  run(c, 0.6, { suction: 1 }, (t, k) => { open[Math.round(t * 120)] = 1 - k.fold; });
  // from the moment the wall starts to move
  const start = Number(Object.keys(open).find((k) => open[k] < 0.999)) - 1;
  const at = (s) => open[start + Math.round(s * 120)];
  near(at(0.07), 0.5, 0.12, 'half open after 0.07 s');
  near(at(0.23), 0.3, 0.1, 'a third after 0.23 s');
  assert.ok(at(0.43) < 0.03, `shut after 0.43 s: ${at(0.43)}`);
  assert.equal(c.state(), 'wall sucked in'); assert.ok(c.grip.narrow);
  let opened = 0;
  run(c, 0.6, {}, (t, k) => { if (!opened && k.fold < 0.05) opened = t; });
  assert.ok(opened > 0.03 && opened < 0.25, `open again after ${opened}`);
  assert.equal(c.fold, 0);
  assert.equal(c.marks.length, 1); assert.equal(c.marks[0].petechiae, false, 'a short pull only reddens the wall');
  assert.equal(c.summary().marks, 0);
});

test('suction held on the wall: petechiae after 1.5 s, blood after 3 s, and the view worse the longer it is held', () => {
  const c = make(), when = {};
  run(c, 5, { suction: 1 }, (t, k) => { for (const e of k.take()) (when[e] = when[e] || []).push(t); });
  assert.equal(when.mark.length, 1); assert.equal(when.bleed.length, 1);
  near(when.mark[0], CARE.markS.value, 0.1, 'mark'); near(when.bleed[0], CARE.bleedS.value, 0.1, 'bleed');
  assert.ok(c.blood > 0.2 && c.marks[0].petechiae && c.marks[0].k > 0.8, JSON.stringify([c.blood, c.marks]));
  assert.ok(sdf.phi(c.marks[0].pos) > -0.3, 'the mark is on the wall');
  const s = c.summary();
  assert.equal(s.marks, 1); near(s.longestWallS, 4.95, 0.1, 'longest'); assert.ok(s.wallS <= s.suctionS);
  // a wider airway: the wall by the channel is drawn across, further with time
  const w = make({ gap: 4 }), over = {};
  run(w, 4.2, { suction: 1, lens: WALL, gap: 4 }, (t, k) => { over[t.toFixed(1)] = k.bulge; });
  assert.equal(w.grip.narrow, false);
  assert.ok(over['0.6'] > 0.25 && over['2.0'] > over['0.6'] + 0.1 && over['4.0'] > over['2.0'] + 0.2, JSON.stringify([over['0.6'], over['2.0'], over['4.0']]));
  // short bursts leave nothing behind but a red patch
  const b = make();
  for (let i = 0; i < 6; i++) { run(b, 0.6, { suction: 1 }); run(b, 0.6); }
  assert.equal(b.summary().marks, 0); assert.equal(b.blood, 0);
});

test('suction in the open, or with water to draw, does not take the wall', () => {
  const c = run(make(), 4, { suction: 1, lens: TRACHEA });
  assert.equal(c.fold, 0); assert.equal(c.summary().wallS, 0); assert.equal(c.marks.length, 0);
  const w = run(make(), 1, { flush: true });
  run(w, 0.12, { suction: 1 });
  assert.ok(w.under > 0.3 && w.count.suckedMl > 0.2, `${w.under} ${w.count.suckedMl}`); assert.equal(w.fold, 0);
});

test('gauze takes off whatever is on the lens', () => {
  const c = make(); for (const w of ['drops', 'thick', 'clot', 'fog']) c.dirty(w);
  const out = { out: true }; // (where the gauze is)
  run(c, 0.1, out); assert.ok(c.dirt() > 0.5); c.wipe(); run(c, 0.1, out); assert.ok(c.dirt() < 0.01, `left ${c.dirt()}`);
  assert.equal(c.summary().cleared.gauze, 1); assert.deepEqual(c.take(), ['gauze']);
  c.wipe(); run(c, 0.1, out); assert.equal(c.summary().cleared.gauze, 1, 'a clean one is not counted');
});

test('the same seed leaves the same lens', () => {
  assert.equal(seedNumber('a'), seedNumber('a')); assert.notEqual(seedNumber('a'), seedNumber('b'));
  const go = (seed) => { const c = make({ seed }); c.dirty('drops'); flushed(c); run(c, 2, { suction: 1 }); return JSON.stringify([c.fx.drops, c.marks, c.swirlDir, c.summary()]); };
  assert.equal(go('one'), go('one'));
  assert.notEqual(go('one'), go('two'));
});

/** The thickest the fog gets in s seconds. */
const thickest = (c, s, o) => { let most = 0; run(c, s, o, (t, k) => { most = Math.max(most, k.fog); }); return most; };

test('a lens as cold as the room fogs in the wet air of the airways, and clears by itself as it warms; then there is no more, however long the run', () => {
  const c = make({ cold: true });
  run(c, 5, { lens: TRACHEA });
  assert.ok(c.fog > 0.2 && c.state() === 'fog', `fog ${c.fog}`);
  run(c, 25, { lens: TRACHEA });
  assert.ok(c.fog < 0.05, `fog ${c.fog} after 30 s`);
  assert.equal(thickest(run(c, 30), 300), 0, 'nothing builds up, nor deeper down');
});

test('out in the room it cools and fogs again on the way back in: hardly after a quick wipe, as much as the first time after a few minutes', () => {
  const back = (s) => { const c = run(make(), s, { out: true, lens: TRACHEA }); assert.equal(c.fog, 0, 'not while it is out'); return thickest(c, 20, { lens: TRACHEA }); };
  const first = thickest(make({ cold: true }), 20, { lens: TRACHEA }), [quick, half, long] = [10, 30, 240].map(back);
  assert.ok(first > 0.25 && first < 0.4, `${first}`);
  assert.ok(quick < 0.02 && half > 0.03 && half < 0.5 * first && long > 0.95 * first, `${quick} ${half} ${long} of ${first}`);
});

test('the air is warmer deeper down, so a lens still cool fogs there again; a flush clears it only for a moment, sliding along the wall for good', () => {
  const at = (lens) => { const c = make(); c.lensC = 32.5; return thickest(c, 5, { lens }); };
  assert.ok(at(TRACHEA) < 0.01 && at(SEG) > 0.02, `${at(TRACHEA)} ${at(SEG)}`);
  const f = make(); f.dirty('fog'); run(f, 0.8, { flush: true, lens: TRACHEA });
  assert.ok(f.fog < 0.12, `${f.fog}`); assert.ok(thickest(f, 5, { lens: TRACHEA }) > 0.2);
  const w = make(); w.dirty('fog'); wipe(w, 2);
  assert.ok(w.fog < 0.05 && thickest(w, 5) < 0.05, `${w.fog}`);
});

// ---------------------------------------------------------------- the run, its replay and the controls
const drive = (extra) => {
  const d = new ReachDrill({ airway, sdf, scopes, scoring, presetId: 'standard', seed: 'care', mode: 'practice' });
  for (let k = 0; k < 900; k++) {
    const f = { advance: k < 700 ? 0.8 : 0, roll: 0.3 * Math.min(1, k / 200), lever: k > 300 ? 0.2 : 0, suction: 0, buttons: 0 };
    d.tick(extra ? extra(f, k) : f);
  }
  d.finish();
  return d;
};
const withCare = (f, k) => ({ ...f, suction: k > 500 ? 0.8 : 0, buttons: k > 200 && k < 330 ? BTN.flush : 0 });

test('saline and suction never move the scope, and a replay re-runs them to the same result', () => {
  const plain = drive(), care = drive(withCare);
  assert.equal(care.rod.stateHash(), plain.rod.stateHash(), 'same scope, with and without');
  assert.equal(plain.summary.lensCare.salineMl, 0);
  near(care.summary.lensCare.salineMl, 5, 0.05, 'saline'); assert.ok(care.summary.lensCare.suctionS > 3);
  const again = rerunReplay(care.recorder.toBuffer(), { buildAirway: () => ({ airway, sdf }), scopes, scoring }).drill;
  assert.equal(again.rod.stateHash(), care.rod.stateHash());
  assert.deepEqual(again.summary.lensCare, care.summary.lensCare);
  assert.deepEqual(again.care.fx.drops, care.care.fx.drops);
});

test('replay files carry the flush and the lignocaine; what older files had in those bits is dropped', () => {
  assert.equal(REPLAY_VERSION, 4);
  const frame = { advance: 0.5, roll: 0, lever: 0, suction: 1, buttons: BTN.flush | BTN.fine };
  const rec = new ReplayRecorder({ sim: 'x' });
  assert.equal(rec.push(frame).buttons, BTN.flush | BTN.fine);
  assert.equal(readReplay(rec.toBuffer()).runs[0][1].buttons, BTN.flush | BTN.fine);
  assert.equal(readReplay(rec.toBuffer({ version: 1 })).runs[0][1].buttons, BTN.fine);
  const sprays = new ReplayRecorder({ sim: 'x' }); // and the lignocaine, in the bit that was the labels button's
  assert.equal(sprays.push({ ...frame, buttons: BTN.spray }).buttons, BTN.spray);
  assert.equal(readReplay(sprays.toBuffer()).runs[0][1].buttons, BTN.spray); assert.equal(readReplay(sprays.toBuffer({ version: 2 })).runs[0][1].buttons, 0);
  assert.equal(rec.push({ ...frame, buttons: BTN.clock | BTN.tracker | BTN.labels }).buttons, 0, 'the aids are not part of a run');
});

test('controls: F and R2 flush, G and Create give lignocaine; older saves gain them unless they were in use', () => {
  const d = defaultSettings();
  assert.deepEqual([d.keys.flush, d.keys.suction, d.buttons.r2, d.buttons.l2], [['KeyF'], ['KeyQ'], 'flush', 'suction']);
  assert.deepEqual([d.keys.spray, d.buttons.create], [['KeyG'], 'spray']);
  assert.ok(ACTIONS.flush.held && !ACTIONS.spray.held && KEY_ACTIONS.includes('flush') && KEY_ACTIONS.includes('spray'));
  const old = (o, version = 5) => { const s = defaultSettings(); s.version = version; delete s.keys.spray; s.buttons.create = 'none'; if (version < 6) { delete s.keys.flush; s.buttons.r2 = 'none'; } return mergeSettings(o(s) || s); };
  const plain = old(() => {});
  assert.equal(plain.buttons.r2, 'flush'); assert.deepEqual(plain.keys.flush, ['KeyF']); assert.equal(plain.version, 11);
  assert.equal(plain.buttons.create, 'spray'); assert.deepEqual(plain.keys.spray, ['KeyG']);
  const used = old((s) => { s.buttons.r2 = 'where'; s.keys.labels = ['KeyF']; });
  assert.equal(used.buttons.r2, 'where'); assert.deepEqual(used.keys.flush, []); assert.deepEqual(used.keys.labels, ['KeyF']);
  const six = old((s) => { s.buttons.create = 'clock'; s.keys.recentre = ['KeyG']; s.buttons.r2 = 'none'; }, 6);
  assert.deepEqual([six.buttons.create, six.buttons.r2, six.keys.spray, six.keys.recentre], ['clock', 'none', [], ['KeyG']], 'only what is new since that save');
  const freed = mergeSettings({ ...defaultSettings(), buttons: { ...defaultSettings().buttons, r2: 'none' } });
  assert.equal(freed.buttons.r2, 'none', 'cleared on purpose since then');
  assert.ok(mapButtons(d, { r2: true }, {}, BTN).held & BTN.flush);
  assert.equal(mapButtons(d, { create: true }, {}, BTN).pressed, BTN.spray); assert.equal(mapButtons(d, { create: true }, { create: true }, BTN).pressed, 0, 'one dose a press');
});

test('the legend shows the last device, as its controls are set, and the naming drill its own', () => {
  const s = defaultSettings();
  const find = (items, text) => items.find((x) => x.text === text);
  const caps = (it) => it.caps.map((c) => c.icon || c.text).join(' ');
  const keys = legendItems(s, { kind: 'keys' });
  assert.equal(caps(find(keys, 'Suction')), 'Q'); assert.equal(caps(find(keys, 'Instill Solution')), 'F'); assert.equal(caps(find(keys, 'Lignocaine')), 'G');
  assert.equal(caps(find(keys, 'Tip up, down')), 'S W', 'the key that goes down flexes the tip up');
  assert.equal(caps(find(keys, 'Fine')), 'Shift');
  assert.ok(!keys.some((x) => x.caps.some((c) => c.icon)), 'no controller icons beside keys');
  assert.equal(find(keys, 'Name'), undefined);
  s.invertLever.keyboard = false; s.keys.flush = ['KeyG'];
  assert.equal(caps(find(legendItems(s), 'Tip up, down')), 'W S'); assert.equal(caps(find(legendItems(s), 'Instill Solution')), 'G');
  s.keys.flush = [];
  assert.equal(find(legendItems(s), 'Instill Solution'), undefined, 'nothing for an action with no key');
  const pad = legendItems(s, { kind: 'pad', gyro: true });
  assert.equal(caps(find(pad, 'Suction')), 'L2'); assert.equal(caps(find(pad, 'Instill Solution')), 'R2'); assert.equal(caps(find(pad, 'Lignocaine')), 'Create');
  assert.equal(caps(find(pad, 'Recentre')), 'Cross'); assert.equal(caps(find(pad, 'Tilt to rotate')), 'Tilt');
  assert.equal(caps(find(pad, 'Lever (down = tip up)')), 'StickV Dpad'); assert.equal(caps(find(pad, 'Freeze rotation')), 'L1');
  const plain = legendItems(s, { kind: 'pad' });
  assert.equal(caps(find(plain, 'Rotate')), 'StickH', 'no gyro: the right stick'); assert.equal(find(plain, 'Freeze rotation'), undefined);
  const naming = legendItems(s, { kind: 'pad', naming: true });
  assert.equal(caps(find(naming, 'Name')), 'Square'); assert.equal(find(naming, 'Labels'), undefined);
  assert.deepEqual([legendItems(s, { kind: 'touch' }), menuCaps(s, 'touch')], [[], []], 'the touch controls are labelled where they are');
  assert.deepEqual([menuCaps(s, 'keys')[0].text, menuCaps(s, 'pad')[0].icon], ['Esc', 'Options']);
});
