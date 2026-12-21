// M3 part 2a: the name-as-you-go drill (aim, choices, checklist steps 4 to 10, replays) and the rumble that plays
// only while the scope or the lever moves.
import test from 'node:test';
import assert from 'node:assert/strict';
import { anatomy, scopes, scoring, table } from './helpers.mjs';
import { aimedOpening, aimCandidates, aimSettings, nameOptions, scoreChecklist, checklistSteps, shortName, openingMark, isNameable, NAME_AIM, NAME_LEVELS, NEUTRAL_DEG } from '../src/drills/naming.js';
import { ReachDrill, rerunReplay } from '../src/drills/drill-reach.js';
import { padMenuState, ControlComposer } from '../src/input/control-frame.js';
import { flatArrowGeometry, faceCamera } from '../src/render/endoscope-view.js';
import * as THREE from '../vendor/three.module.js';
import { MARKER_DEFAULTS } from '../src/input/settings.js';
import { pushBumpDetector, PUSH_BUMP_NPS_DEFAULT } from '../src/input/settings.js';
import { RumbleGate, RUMBLE_FADE_S, mergeSettings, defaultSettings, BumpDetector, BUMP_PULSE_MS, BUMP_REFRACTORY_MS, BUMP_NPS_DEFAULT } from '../src/input/settings.js';

const norm = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
const lensAt = (airway, fromId, toId, back = 18) => {
  const c = airway.byId[fromId].orifice ? airway.byId[fromId] : null;
  const target = openingMark(airway, airway.byId[toId]).centre;
  const carina = airway.carinae.find((k) => k.a === toId || k.b === toId).point;
  const pos = [carina[0], carina[1], carina[2] + back];
  return { pos, fwd: norm([target[0] - pos[0], target[1] - pos[1], target[2] - pos[2]]), up: [0, -1, 0], c };
};

test('aim: the opening on the view axis at the main carina, with its sister as the other choice', () => {
  const { airway, sdf } = anatomy([]);
  for (const id of ['RMB', 'LMB']) {
    const a = aimedOpening(airway, sdf, lensAt(airway, 'TR', id));
    assert.ok(a, `${id} aimed`);
    assert.equal(a.branch, id);
    assert.ok(a.angleDeg < 1);
  }
  assert.deepEqual(nameOptions(airway, 'RMB').map((o) => o.id), ['RMB', 'LMB']);
  assert.deepEqual(nameOptions(airway, 'RB2').map((o) => o.id), ['RB1', 'RB2', 'RB3']);
  assert.deepEqual(nameOptions(airway, 'RLL').map((o) => o.label), ['Middle lobe', 'Right lower lobe']);
  // from the trachea's axis: both main bronchi can be named from 30 mm above the carina, not from 50 mm (the aim
  // reaches 50 mm since 20/12/2026; it was 80 on 19/12 and 40 before)
  assert.equal(NAME_AIM.maxMm, 50);
  const tr = airway.byId.TR, end = tr.start.map((x, i) => x + tr.dir[i] * tr.length);
  const onTrachea = (id, back) => {
    const pos = end.map((x, i) => x - tr.dir[i] * back), t = openingMark(airway, airway.byId[id]).centre;
    return { pos, fwd: norm([t[0] - pos[0], t[1] - pos[1], t[2] - pos[2]]) };
  };
  for (const id of ['RMB', 'LMB']) {
    assert.equal(aimedOpening(airway, sdf, onTrachea(id, 30))?.branch, id);
    assert.equal(aimedOpening(airway, sdf, onTrachea(id, 50)), null);
    // the saved marker settings move the reach: 80 mm finds it from 50 mm up
    assert.equal(aimedOpening(airway, sdf, onTrachea(id, 50), aimSettings({ maxMm: 80 }))?.branch, id);
  }
  // from the right main bronchus, looking down the intermedius: the intermedius and the openings at the next carina
  // can be named, but not airways three or more generations further down that happen to be in line
  const rmb = airway.byId.RMB, bi = airway.byId.BI;
  const inRmb = rmb.start.map((x, i) => x + rmb.dir[i] * 0.35 * rmb.length);
  const lookAt = (id) => { const t = openingMark(airway, airway.byId[id]).centre; return { pos: inRmb, fwd: norm([t[0] - inRmb[0], t[1] - inRmb[1], t[2] - inRmb[2]]) }; };
  assert.equal(aimedOpening(airway, sdf, lookAt('BI'))?.branch, 'BI');
  for (const deep of ['RLL-BT', 'RB8-10', 'RB9+10']) assert.notEqual(aimedOpening(airway, sdf, lookAt(deep))?.branch, deep, `${deep} too deep to name from the RMB`);
  // looking the other way: nothing
  const away = lensAt(airway, 'TR', 'RMB');
  away.fwd = away.fwd.map((x) => -x);
  assert.equal(aimedOpening(airway, sdf, away), null);
  assert.equal(shortName(airway.byId['LB7+8']), 'LB7+8');
});

/** Every opening an item needs, answered right, with the handle neutral; both main bronchi visited. */
function perfect(airway, sideFirst = 'R') {
  const namings = [];
  for (const st of checklistSteps(sideFirst)) for (const [kind, key] of st.items) {
    if (kind === 'enter') continue;
    const ids = kind === 'slot' ? (airway.slotTops[key] || []).map((o) => o.branch) : [key];
    for (const id of ids) if (airway.byId[id]) namings.push({ tick: namings.length, branch: id, chosen: id, rollDeg: 5 });
  }
  return { namings, visited: new Set(['TR', 'RMB', 'LMB']) };
}

test('checklist: all right passes every step; a wrong first answer, a turned handle or a missed bronchus fails its step', () => {
  const { airway } = anatomy([]);
  const { namings, visited } = perfect(airway);
  const ok = scoreChecklist(airway, namings, visited, 'R');
  assert.equal(ok.stepsAvailable, 7);
  assert.equal(ok.stepsPassed, 7);
  assert.ok(ok.passed);
  assert.equal(ok.steps[3].title.startsWith('Right upper'), true, 'right first: step 7 is the right upper lobe');
  assert.equal(scoreChecklist(airway, namings, visited, 'L').steps[3].title.startsWith('Left upper'), true);

  // a wrong first answer counts even if a later one is right
  const wrong = [{ tick: 0, branch: 'RB6', chosen: 'RML', rollDeg: 0 }, ...namings];
  const w = scoreChecklist(airway, wrong, visited, 'R');
  assert.equal(w.passed, false);
  const s7 = w.steps.find((s) => s.n === 7);
  assert.equal(s7.pass, false);
  const it = s7.items.find((i) => i.key === 'RB6');
  assert.equal(it.status, 'wrong');
  assert.equal(it.given, 'Middle lobe');
  assert.equal(w.wrong.length, 1);

  // the main carina named with the handle turned past neutral
  const turned = namings.map((e) => (e.branch === 'RMB' ? { ...e, rollDeg: NEUTRAL_DEG + 15 } : e));
  const t4 = scoreChecklist(airway, turned, visited, 'R').steps.find((s) => s.n === 4);
  assert.equal(t4.pass, false);
  assert.equal(t4.items[0].status, 'handle not neutral');

  // one main bronchus never entered
  const s5 = scoreChecklist(airway, namings, new Set(['TR', 'RMB']), 'R').steps.find((s) => s.n === 5);
  assert.equal(s5.pass, false);
  assert.equal(s5.items[1].status, 'not entered');

  // nothing named
  const none = scoreChecklist(airway, [], visited, 'R');
  assert.equal(none.stepsPassed, 1, 'only step 5 (entering) passes');
  assert.equal(none.named, 0);
});

test('checklist: variant airways score without gaps (missing airways leave their items out)', () => {
  for (const vs of [['rll.basal_type3'], ['lul.trifurcation', 'lll.basal_type2'], ['rul.b1+2_b3', 'rml.single_stem'], ['trachea.tracheal_bronchus']]) {
    const { airway } = anatomy(vs);
    const { namings, visited } = perfect(airway);
    const c = scoreChecklist(airway, namings, visited, 'R');
    assert.equal(c.stepsAvailable, 7, vs.join());
    assert.ok(c.passed, `${vs.join()}: ${JSON.stringify(c.steps.filter((s) => !s.pass).map((s) => s.items))}`);
    for (const s of c.steps) assert.ok(s.items.length >= 2, `${vs.join()} step ${s.n} has items`);
  }
});

test('drill: an answer before the first move starts the run; answers replay at their ticks', () => {
  const { airway, sdf } = anatomy([]);
  const d = new ReachDrill({ airway, sdf, scopes, scoring, presetId: 'standard', drill: 'name-as-you-go', sideFirst: 'L', mode: 'practice' });
  assert.equal(d.autoFinish, false, 'the naming drill never finishes by itself');
  assert.equal(d.header.drill, 'name-as-you-go');
  assert.equal(d.header.sideFirst, 'L');
  const r0 = d.name('RMB', 'LMB');
  assert.equal(r0.correct, false);
  assert.equal(d.phase, 'running');
  for (let k = 0; k < 360; k++) d.tick({ advance: k < 300 ? 0.6 : 0, roll: 0, lever: 0, suction: 0, buttons: 0 });
  const r1 = d.name('LMB', 'LMB');
  assert.equal(r1.correct, true);
  assert.equal(r1.event.tick, 360);
  for (let k = 0; k < 60; k++) d.tick({ advance: 0, roll: 0.2, lever: 0, suction: 0, buttons: 0 });
  const s = d.finish();
  assert.equal(s.drill, 'name-as-you-go');
  assert.equal(s.namings.length, 2);
  assert.ok(s.checklist);
  assert.equal(s.checklist.sideFirst, 'L');
  assert.equal(s.checklist.named, 2);
  assert.equal(s.checklist.rightFirstTime, 1);
  assert.equal(s.checklist.steps.find((x) => x.n === 4).pass, false);
  assert.ok(s.frontalMaxN >= 0 && s.frontalOverS >= 0);
  // re-run from the replay: same frames, same answers at the same ticks, same result
  const again = rerunReplay(d.replay, { buildAirway: () => ({ airway, sdf }), scopes, scoring }).drill;
  assert.deepEqual(again.summary.namings, s.namings);
  assert.deepEqual(again.summary.checklist, s.checklist);
  assert.equal(again.rod.stateHash(), d.rod.stateHash());
  // the reach drill keeps no answers and refuses them
  const reach = new ReachDrill({ airway, sdf, scopes, scoring, presetId: 'standard' });
  assert.equal(reach.name('RMB', 'RMB'), null);
  assert.equal(reach.finish().checklist, undefined);
});

test('rumble only while moving: still hands go quiet within the fade; moving the scope, or the lever against the wall, rumbles', () => {
  const g = new RumbleGate();
  const dt = 1 / 120;
  let st = { insertion: 50, roll: 0, lever: 1, force: 3, advance: 0 };
  g.update(st, dt);
  st = { ...st, insertion: 50.1, advance: 0.5 };
  assert.equal(g.update(st, dt), 1, 'advancing');
  st = { ...st, advance: 0 };
  let n = 0;
  while (g.update(st, dt) > 0 && n < 1000) n++;
  assert.ok(Math.abs(n * dt - RUMBLE_FADE_S) < 2 * dt, `fades in ${RUMBLE_FADE_S} s (took ${(n * dt).toFixed(3)} s)`);
  // lever pressing the tip harder: rumbles; lever easing off: stays quiet
  for (let k = 0; k < 12; k++) { st = { ...st, lever: st.lever + 0.003, force: st.force + 0.02 }; g.update(st, dt); }
  assert.equal(g.level, 1);
  for (let k = 0; k < 60; k++) { st = { ...st, lever: st.lever - 0.003, force: st.force - 0.02 }; g.update(st, dt); }
  assert.equal(g.level, 0);
  // turning the handle
  st = { ...st, roll: st.roll + 0.01 };
  assert.equal(g.update(st, dt), 1);
});

test('settings: rumble only while moving is on by default; a free Square button gets the Name action', () => {
  assert.equal(defaultSettings().rumble.onlyMoving, true);
  assert.equal(defaultSettings().buttons.square, 'name');
  assert.deepEqual(defaultSettings().keys.name, ['KeyN']);
  const old = { version: 2, buttons: { square: 'none' }, rumble: { push: true } };
  const m = mergeSettings(old);
  assert.equal(m.buttons.square, 'name');
  assert.equal(m.rumble.onlyMoving, true);
  assert.equal(mergeSettings({ version: 2, buttons: { square: 'labels' } }).buttons.square, 'labels');
  assert.equal(mergeSettings({ version: 3, buttons: { square: 'none' }, rumble: { onlyMoving: false } }).buttons.square, 'none');
  assert.equal(mergeSettings({ version: 3, rumble: { onlyMoving: false } }).rumble.onlyMoving, false);
});

test('marker: each opening\'s mark sits on its own axis inside its lumen, past the parent\'s wall for a side branch', () => {
  const { airway, sdf } = anatomy([]);
  let n = 0;
  for (const b of airway.branches) {
    if (!b.parent || !NAME_LEVELS.has(b.level)) continue;
    const m = openingMark(airway, b);
    n++;
    assert.ok(sdf.phi(m.centre) < -0.8 * m.radius, `${b.id}: mark inside the lumen (${sdf.phi(m.centre).toFixed(2)}, r ${m.radius.toFixed(2)})`);
    assert.ok(m.depth >= b.orificeDepth - 1e-9 && m.depth <= 0.6 * b.length + 1e-9, `${b.id}: mark depth ${m.depth}`);
    assert.ok(m.beyond > 0 && m.radius > 0);
    // a side branch's mark is outside its parent's tube (not out in the parent's lumen, where the first ring was)
    const p = airway.byId[b.parent];
    const c = b.dir[0] * p.dir[0] + b.dir[1] * p.dir[1] + b.dir[2] * p.dir[2];
    if (Math.sqrt(1 - c * c) > Math.sin(35 * Math.PI / 180)) {
      const v = [m.centre[0] - p.start[0], m.centre[1] - p.start[1], m.centre[2] - p.start[2]];
      const a = v[0] * p.dir[0] + v[1] * p.dir[1] + v[2] * p.dir[2];
      const off = Math.hypot(v[0] - a * p.dir[0], v[1] - a * p.dir[1], v[2] - a * p.dir[2]);
      const at = (b.start[0] - p.start[0]) * p.dir[0] + (b.start[1] - p.start[1]) * p.dir[1] + (b.start[2] - p.start[2]) * p.dir[2];
      const tp = Math.min(1, Math.max(0, at / p.length)), pr = p.r0 + (p.r1 - p.r0) * tp; // the parent's radius there
      assert.ok(off >= Math.min(0.95 * pr, 0.6 * b.length * Math.sqrt(1 - c * c)) - 1e-6, `${b.id}: ${off.toFixed(2)} mm off the parent axis (radius ${pr.toFixed(2)})`);
    }
  }
  assert.ok(n >= 30, `${n} marks`);
});

test('bumps: a jump in tip force gives one short pulse; a slow rise, a steady rate or the switch off give none', () => {
  const r = { strength: 0.8, bump: true, bumpNps: BUMP_NPS_DEFAULT };
  const dt = 1 / 120;
  const run = (b, f0, rateNps, seconds) => {
    let f = f0, on = 0, peak = 0, starts = 0, was = false;
    for (let k = 0; k < Math.round(seconds / dt); k++) {
      f += rateNps * dt;
      const l = b.update(f, dt, r);
      if (l > 0) { on += dt; peak = Math.max(peak, l); if (!was) starts++; }
      was = l > 0;
    }
    return { f, on, peak, starts };
  };
  // a slow rise (well under the threshold) never bumps
  const b = new BumpDetector();
  assert.equal(run(b, 0, 0.5 * BUMP_NPS_DEFAULT, 1).starts, 0);
  // a jump at twice the threshold rate: one full-strength pulse of about 60 ms, not repeated while the rate stays up
  const j = run(b, 0.5, 2 * BUMP_NPS_DEFAULT, 0.5);
  assert.equal(j.starts, 1);
  assert.ok(Math.abs(j.on - BUMP_PULSE_MS / 1000) <= 2 * dt, `pulse ${j.on.toFixed(3)} s`);
  assert.ok(j.peak > 0.9 * r.strength && j.peak <= r.strength, `full strength: ${j.peak}`);
  // the rate falls (steady force), then jumps again after the quiet time: a second pulse
  run(b, j.f, 0, (BUMP_REFRACTORY_MS + 50) / 1000);
  const k = run(b, j.f, 1.2 * BUMP_NPS_DEFAULT, 0.2);
  assert.equal(k.starts, 1);
  assert.ok(k.peak > 0.5 * r.strength && k.peak < r.strength, `scaled by the overshoot: ${k.peak}`);
  // falling force never bumps; the switch off gives none
  assert.equal(run(new BumpDetector(), 5, -4 * BUMP_NPS_DEFAULT, 0.5).starts, 0);
  const off = new BumpDetector();
  r.bump = false;
  assert.equal(run(off, 0, 0, 0.1).starts + run(off, 0, 3 * BUMP_NPS_DEFAULT, 0.3).starts, 0);
});

test('settings: bumps are on at 20 N/s by default (40 before 20/12/2026), saves at the old default move, and the threshold is clamped', () => {
  assert.equal(defaultSettings().rumble.bump, true);
  assert.equal(defaultSettings().rumble.bumpNps, 20);
  assert.equal(mergeSettings({ version: 3, rumble: { onlyMoving: true } }).rumble.bumpNps, 20);
  assert.equal(mergeSettings({ version: 3, rumble: { bumpNps: 40 } }).rumble.bumpNps, 20, 'old default moves to the new one');
  assert.equal(mergeSettings({ version: 3, rumble: { bumpNps: 55 } }).rumble.bumpNps, 55, 'a chosen value stays');
  assert.equal(mergeSettings({ version: 4, rumble: { bumpNps: 40 } }).rumble.bumpNps, 40, 'chosen after the change: stays');
  assert.equal(mergeSettings({ version: 4, rumble: { bumpNps: 1000 } }).rumble.bumpNps, 150);
  assert.equal(mergeSettings({ version: 4, rumble: { bumpNps: 1 } }).rumble.bumpNps, 5);
  assert.equal(mergeSettings({ version: 4, rumble: { bump: false } }).rumble.bump, false);
});

test('aim candidates: every opening in the cone, most centred first; the tip may be a little past a mark', () => {
  const { airway, sdf } = anatomy([]);
  const tr = airway.byId.TR, end = tr.start.map((x, i) => x + tr.dir[i] * tr.length);
  // straight down the trachea from 30 mm: both main bronchi in the cone, the one nearer the axis first
  const pos = end.map((x, i) => x - tr.dir[i] * 30);
  const c = aimCandidates(airway, sdf, { pos, fwd: tr.dir.slice() });
  assert.deepEqual(c.map((x) => x.branch).sort(), ['LMB', 'RMB']);
  assert.ok(c[0].angleDeg <= c[1].angleDeg);
  assert.equal(aimedOpening(airway, sdf, { pos, fwd: tr.dir.slice() }).branch, c[0].branch);
  // inside RB1 on its axis, looking down it: still nameable 2 mm past its mark, not 4 mm past
  const b = airway.byId.RB1, m = openingMark(airway, b);
  const at = (past) => ({ pos: m.centre.map((x, i) => x + b.dir[i] * past), fwd: b.dir.slice() });
  assert.ok(aimCandidates(airway, sdf, at(2)).some((x) => x.branch === 'RB1'), '2 mm past the mark');
  assert.ok(!aimCandidates(airway, sdf, at(NAME_AIM.pastMm + 1)).some((x) => x.branch === 'RB1'), 'too far in');
  assert.equal(NAME_AIM.maxDeg, 50);
  // at most maxMarks rings at once, the most centred kept
  const all = aimCandidates(airway, sdf, { pos, fwd: tr.dir.slice() }, { ...NAME_AIM, maxMarks: 0 });
  const one = aimCandidates(airway, sdf, { pos, fwd: tr.dir.slice() }, { ...NAME_AIM, maxMarks: 1 });
  assert.equal(one.length, 1); assert.equal(one[0].branch, all[0].branch);
  assert.equal(NAME_AIM.maxMarks, 4);
});

test('choices card: Cross selects, Circle closes, D-pad or left stick move, whatever the button mapping', () => {
  assert.deepEqual(padMenuState({ cross: true }), { up: false, down: false, left: false, right: false, select: true, close: false, rx: 0, ry: 0 });
  assert.equal(padMenuState({ circle: true }).close, true);
  assert.equal(padMenuState({ dpadUp: true }).up, true);
  assert.equal(padMenuState({ dpadDown: true }).down, true);
  assert.equal(padMenuState({ dpadLeft: true }).left, true);
  assert.equal(padMenuState({ dpadRight: true }).right, true);
  assert.equal(padMenuState({}, 0, -0.8).up, true);
  assert.equal(padMenuState({}, 0, 0.8).down, true);
  assert.equal(padMenuState({}, -0.8, 0).left, true);
  assert.equal(padMenuState({}, 0.3, -0.3).up, false, 'small stick moves do nothing');
});

test('marker settings: saved defaults (50 mm, 50 deg, 4 rings, fainter rings), clamped, and recorded in naming replays', () => {
  const m = defaultSettings().markers;
  assert.deepEqual(m, MARKER_DEFAULTS);
  assert.equal(m.maxMm, 50); assert.equal(m.maxDeg, 50); assert.equal(m.pastMm, 3); assert.equal(m.maxMarks, 4);
  assert.equal(mergeSettings({ version: 4, markers: { maxDeg: 40 } }).markers.maxDeg, 50, 'the old 40 default moves to 50');
  assert.equal(mergeSettings({ version: 4, markers: { maxDeg: 35 } }).markers.maxDeg, 35, 'a chosen value stays');
  assert.equal(mergeSettings({ version: 5, markers: { maxDeg: 40 } }).markers.maxDeg, 40, 'chosen after the change: stays');
  assert.ok(m.targetRing < 0.6 && m.otherRing < 0.22 && m.targetArrow < 0.45, 'more see-through than v0.6.2');
  const c = mergeSettings({ version: 4, markers: { maxMm: 500, targetRing: -1, otherRing: 'x' } }).markers;
  assert.equal(c.maxMm, 100); assert.equal(c.targetRing, 0); assert.equal(c.otherRing, MARKER_DEFAULTS.otherRing);
  assert.deepEqual(aimSettings({ maxMm: 60, maxDeg: 20, pastMm: 1, maxMarks: 2 }), { ...NAME_AIM, maxMm: 60, maxDeg: 20, pastMm: 1, maxMarks: 2 });
  const { airway, sdf } = anatomy([]);
  const d = new ReachDrill({ airway, sdf, scopes, scoring, presetId: 'standard', drill: 'name-as-you-go', markers: { ...m, maxMm: 70 } });
  assert.equal(d.header.markers.maxMm, 70);
  assert.equal(d.aimCfg.maxMm, 70);
  d.setMarkerSettings({ ...m, maxMm: 40 });
  assert.equal(d.recorder.header.markers.maxMm, 40);
  assert.equal(d.aimCfg.maxMm, 40);
  const reach = new ReachDrill({ airway, sdf, scopes, scoring, presetId: 'standard', markers: m });
  assert.equal(reach.header.markers, undefined, 'only the naming drill records them');
});

test('flat arrow: a flat shaft and head along +y, turned about the bronchus so its face looks at the camera', () => {
  const g = flatArrowGeometry(6, 2.5);
  g.computeBoundingBox();
  const bb = g.boundingBox;
  assert.ok(Math.abs(bb.min.y) < 1e-9 && Math.abs(bb.max.y - 6) < 1e-9, 'runs from the ring centre to the tip');
  assert.ok(bb.min.z === 0 && bb.max.z === 0, 'flat');
  assert.ok(bb.max.x > 0.9 && Math.abs(bb.max.x + bb.min.x) < 1e-9, 'a symmetric head');
  const mk = { dir: new THREE.Vector3(0, 0, 1), centre: new THREE.Vector3(0, 0, 0), arrow: new THREE.Object3D() };
  faceCamera(mk, new THREE.Vector3(5, 0, 3));
  const y = new THREE.Vector3(0, 1, 0).applyQuaternion(mk.arrow.quaternion), z = new THREE.Vector3(0, 0, 1).applyQuaternion(mk.arrow.quaternion);
  assert.ok(y.distanceTo(mk.dir) < 1e-9, 'points down the bronchus');
  assert.ok(z.distanceTo(new THREE.Vector3(1, 0, 0)) < 1e-9, 'face toward the camera, square to the axis');
  // the camera moves round the axis: the arrow follows; on the axis itself it keeps the last orientation
  faceCamera(mk, new THREE.Vector3(0, -4, 10));
  assert.ok(new THREE.Vector3(0, 0, 1).applyQuaternion(mk.arrow.quaternion).distanceTo(new THREE.Vector3(0, -1, 0)) < 1e-9);
  const q = mk.arrow.quaternion.clone();
  faceCamera(mk, new THREE.Vector3(0, 0, 9));
  assert.ok(mk.arrow.quaternion.equals(q));
});

test('controls: a button that starts an ease to neutral can be cancelled (the choices card holds the scope still)', () => {
  const c = new ControlComposer({ sources: [] });
  c.lever = 0.6;
  c.tick(1 / 120); // nothing pressed: stays
  c._neutral = { from: c.lever, t: 0 };
  c.cancelNeutral();
  c.tick(0.5);
  assert.equal(c.lever, 0.6);
});

test('push bumps: their own lower threshold on the push felt at the entry, on by default, clamped', () => {
  const r = defaultSettings().rumble;
  assert.equal(r.pushBump, true); assert.equal(r.pushBumpNps, PUSH_BUMP_NPS_DEFAULT); assert.ok(PUSH_BUMP_NPS_DEFAULT < r.bumpNps);
  assert.equal(mergeSettings({ version: 5, rumble: { pushBumpNps: 100 } }).rumble.pushBumpNps, 20);
  assert.equal(mergeSettings({ version: 5, rumble: { pushBumpNps: 0.1 } }).rumble.pushBumpNps, 0.5);
  // a push rising at 3 N/s knocks at the 1.5 N/s default and not at a 5 N/s threshold; pushBump off silences it
  const run = (rr) => { const d = pushBumpDetector(); let n = 0, f = 0; for (let k = 0; k < 120; k++) { f += 3 / 120; d.update(f, 1 / 120, rr); if (d.level > 0) n++; } return n; };
  assert.ok(run({ ...r }) > 0);
  assert.equal(run({ ...r, pushBumpNps: 5 }), 0);
  assert.equal(run({ ...r, pushBump: false }), 0);
  // the tip-force bumps keep their own settings
  const tip = new BumpDetector(); let f = 0, n = 0;
  for (let k = 0; k < 120; k++) { f += 3 / 120; tip.update(f, 1 / 120, r); if (tip.level > 0) n++; }
  assert.equal(n, 0, '3 N/s is under the 20 N/s tip threshold');
});

test('variants: every segment opening gets a mark, named by its own code where subsegments stand in for the segment', () => {
  // feedback 21/12/2026: with the upper division trifurcating (LB1+2a+b, LB1+2c, LB3) only LB3 had a mark and a choice
  for (const v of [[], ...table.variants.map((x) => [x.id])]) {
    const { airway } = anatomy(v);
    for (const s of airway.available) {
      for (const t of airway.slotTops[s]) assert.ok(isNameable(airway.byId[t.branch]), `${v[0] || 'default'}: ${t.branch} (${s}) has a mark`);
    }
    for (const b of airway.branches) {
      if (!b.parent || !isNameable(b)) continue;
      const opts = nameOptions(airway, b.id);
      assert.ok(opts.some((o) => o.id === b.id), `${v[0] || 'default'}: ${b.id} is on its own card`);
      // one choice only where the airway carries straight on with no division (nothing to tell apart)
      if (airway.byId[b.parent].children.length > 1) assert.ok(opts.length >= 2, `${v[0] || 'default'}: ${b.id} card has ${opts.length} choice`);
    }
  }
  const tri = anatomy(['lul.ud_trifurcated']).airway;
  assert.deepEqual(nameOptions(tri, 'LB1+2c').map((o) => o.label).sort(), ['LB1+2a+b', 'LB1+2c', 'LB3']);
  assert.equal(shortName(tri.byId['LB1+2a+b']), 'LB1+2a+b');
  const def = anatomy(['rul.defective_b1']).airway; // BX1a leaves RB2's carina: RB2a and RB2b join its card
  assert.deepEqual(nameOptions(def, 'BX1a').map((o) => o.id).sort(), ['BX1a', 'RB2a', 'RB2b']);
});
