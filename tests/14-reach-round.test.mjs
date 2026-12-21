// Test 14, reach round (18/12/2026): the torque-stable shaft (a flexed tip jammed in the left upper lobe still turns
// with the handle), the menu before the first move, and the push-resistance rumble.
import test from 'node:test';
import assert from 'node:assert/strict';
import { anatomy, scopes, scoring } from './helpers.mjs';
import { ReachDrill } from '../src/drills/drill-reach.js';
import { Autopilot } from '../src/drills/autopilot.js';
import { defaultSettings, mergeSettings, pushRumbleLevel, PUSH_RUMBLE_SHARE } from '../src/input/settings.js';

const D = 180 / Math.PI;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** How far the view turned about its own axis (deg), after carrying the old up vector along the change of aim. */
function viewTurn(f0, u0, f, u) {
  const ax = cross(f0, f), s = Math.hypot(...ax);
  let uu = u0;
  if (s > 1e-9) {
    const k = ax.map((x) => x / s), th = Math.atan2(s, dot(f0, f)), c = Math.cos(th), sn = Math.sin(th), kd = dot(k, uu), kc = cross(k, uu);
    uu = uu.map((x, i) => x * c + kc[i] * sn + k[i] * kd * (1 - c));
  }
  return Math.atan2(dot(cross(uu, u), f), dot(uu, u)) * D;
}

/** Autopilot towards LB1+2 until the tip is in the upper division with the lever past 150 deg, then roll 120 deg. */
function rollInUpperDivision(physics) {
  const { airway, sdf } = anatomy();
  const drill = new ReachDrill({ airway, sdf, scopes, scoring, presetId: 'standard', overrides: { physics }, autoFinish: false });
  const rod = drill.rod, hz = drill.stepHz, pilot = new Autopilot(airway, airway.orifices['LB1+2'].branch);
  let last = null, there = false;
  while (drill.ticks < 30 * hz) {
    last = pilot.frame(rod, sdf.locate(rod.tipPos()));
    drill.tick(last);
    const loc = sdf.locate(rod.tipPos());
    if (loc && loc.branch.id === 'LUL-UD' && Math.abs(rod.leverAngle * D) > 150) { there = true; break; }
  }
  assert.ok(there, 'the autopilot reaches the upper division with the lever past 150 deg');
  const f0 = [...drill.lens.fwd], u0 = [...drill.lens.up], r0 = rod.roll;
  let tipMax = 0;
  for (let i = 1; i <= Math.round(3.5 * hz); i++) {
    drill.tick({ advance: 0, roll: r0 - Math.min(120 / D, (60 / D) * i / hz), lever: last.lever, suction: 0, buttons: 0 });
    tipMax = Math.max(tipMax, rod.tipForce);
  }
  return { turn: viewTurn(f0, u0, drill.lens.fwd, drill.lens.up), tipMax };
}

test('torque-stable shaft: with the tip flexed in the LUL upper division, 120 deg of handle roll turns the view', (t) => {
  const now = rollInUpperDivision({});
  const old = rollInUpperDivision({ torsion_GJ_Nmm2: 1200 });
  t.diagnostic(`view turn ${now.turn.toFixed(0)} deg (tip max ${now.tipMax.toFixed(1)} N); at the old twist stiffness ${old.turn.toFixed(0)} deg`);
  assert.ok(Math.abs(now.turn) >= 60, `view turned ${now.turn.toFixed(0)} deg`);
  assert.ok(Math.abs(old.turn) <= 15, `old stiffness turned ${old.turn.toFixed(0)} deg (the jam this round fixed)`);
  assert.ok(now.tipMax < 8, `tip force ${now.tipMax.toFixed(1)} N`);
  assert.equal(scopes.physics.torsion_GJ_Nmm2, 12000);
});

test('menu before the first move: pause from ready, resume goes back to ready, nothing runs or counts', () => {
  const { airway, sdf } = anatomy();
  const d = new ReachDrill({ airway, sdf, scopes, scoring, presetId: 'standard' });
  assert.equal(d.phase, 'ready');
  d.pause();
  assert.equal(d.phase, 'paused');
  assert.equal(d.tick({ advance: 1, roll: 0, lever: 0, suction: 0, buttons: 0 }), null, 'no physics while the menu is open');
  assert.equal(d.ticks, 0);
  d.resume();
  assert.equal(d.phase, 'ready', 'resume goes back to ready, so the clock still starts on the first move');
  assert.equal(d.started, false);
  d.tick({ advance: 1, roll: 0, lever: 0, suction: 0, buttons: 0 });
  assert.equal(d.phase, 'running');
  assert.equal(d.started, true);
  d.pause(); d.resume();
  assert.equal(d.phase, 'running', 'a pause mid-run resumes running');
  const fresh = new ReachDrill({ airway, sdf, scopes, scoring, presetId: 'standard' });
  fresh.pause();
  assert.equal(fresh.finish().started, false, 'finishing a run that never began says so');
});

test('push rumble: none well below the slip force, rising to its share at the slip force, pulsing while slipping', () => {
  const r = defaultSettings().rumble;
  assert.equal(r.push, true);
  const top = PUSH_RUMBLE_SHARE * r.strength;
  assert.equal(pushRumbleLevel(r, 0.5, 1, false), 0);
  assert.equal(pushRumbleLevel(r, 0.6, 1, false), 0);
  const mid = pushRumbleLevel(r, 0.8, 1, false);
  assert.ok(mid > 0 && mid < top, `level at 80% of the slip force ${mid}`);
  assert.ok(Math.abs(pushRumbleLevel(r, 1, 1, false) - top) < 1e-12);
  assert.ok(Math.abs(pushRumbleLevel(r, 3, 1, false) - top) < 1e-12, 'capped at its share');
  const a = pushRumbleLevel(r, 1, 1, true, 0), b = pushRumbleLevel(r, 1, 1, true, 100);
  assert.ok(a !== b && Math.max(a, b) === top && Math.min(a, b) > 0, `slipping pulses: ${a} and ${b}`);
  assert.equal(pushRumbleLevel({ ...r, push: false }, 3, 1, true, 0), 0, 'off when switched off');
  const saved = mergeSettings({ version: 2, rumble: { enabled: true, startN: 0.3, fullN: 0.6, strength: 0.5 } });
  assert.equal(saved.rumble.push, true, 'older saves get push rumble on');
  assert.equal(mergeSettings({ version: 2, rumble: { push: false } }).rumble.push, false);
});
