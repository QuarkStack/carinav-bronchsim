// Test 7, input: DualSense report and calibration parsing, gyro roll (integration, sign learning, bias, clutch),
// lever modes (spring-back and hold, with the eased hand-over), the control composer, keyboard, gamepad and touch
// mapping, and the binary replay format. Synthetic reports; captured reports in tests/fixtures/dualsense/ (from the
// debug panel's "Capture 1 s of DualSense reports") are checked too when present.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SIM } from './helpers.mjs';
import { parseCalibration, parseUsbInput, DEFAULT_CALIBRATION, rumbleReport, parseFirmware, USB_INPUT_REPORT, BT_INPUT_REPORT } from '../src/input/dualsense-parse.js';
import { defaultSettings, mergeSettings, bindKey, keyAction, stickCurve, SETTINGS_KEY, loadSettings, saveSettings, RUMBLE_MAX_N, MAP_SIZES, KEY_SUCTION_MAX_S } from '../src/input/settings.js';
import { GyroRoll } from '../src/input/gyro-roll.js';
import { DualSenseHID } from '../src/input/dualsense-hid.js';
import { ControlComposer, StickLever, emptyAccumulator, BTN, quant } from '../src/input/control-frame.js';
import { KeyboardMouse } from '../src/input/keyboard-mouse.js';
import { GamepadInput } from '../src/input/gamepad.js';
import { TouchControls } from '../src/input/touch.js';
import { ReplayRecorder, readReplay, replayFrames } from '../src/debug/replay.js';

const DEG = Math.PI / 180;
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b} (tolerance ${tol})`);

// ---------------------------------------------------------------- synthetic DualSense data
const CAL = { pitchBias: 2, yawBias: -3, rollBias: 1, pitchPlus: 8800, pitchMinus: -8790, yawPlus: 8810, yawMinus: -8805,
  rollPlus: 8795, rollMinus: -8800, speedPlus: 540, speedMinus: 540, accXPlus: 8200, accXMinus: -8180, accYPlus: 8190,
  accYMinus: -8210, accZPlus: 8205, accZMinus: -8185 };
function calibrationBytes(withId) {
  const dv = new DataView(new ArrayBuffer(withId ? 41 : 40));
  const o = withId ? 1 : 0;
  if (withId) dv.setUint8(0, 0x05);
  const order = ['pitchBias', 'yawBias', 'rollBias', 'pitchPlus', 'pitchMinus', 'yawPlus', 'yawMinus', 'rollPlus', 'rollMinus',
    'speedPlus', 'speedMinus', 'accXPlus', 'accXMinus', 'accYPlus', 'accYMinus', 'accZPlus', 'accZMinus'];
  order.forEach((k, i) => dv.setInt16(o + 2 * i, CAL[k], true));
  return dv;
}

/** USB input report 0x01 body (no report id), as WebHID delivers it. Sticks -1..1, acc in g, gyro in deg/s. */
function usbReport(o = {}) {
  const dv = new DataView(new ArrayBuffer(63));
  const st = (v) => Math.max(0, Math.min(255, Math.round((v ?? 0) * 127.5 + 127.5))); // full deflection = byte 0 or 255
  dv.setUint8(0, st(o.lx)); dv.setUint8(1, st(o.ly)); dv.setUint8(2, st(o.rx)); dv.setUint8(3, st(o.ry));
  dv.setUint8(4, Math.round((o.l2 ?? 0) * 255)); dv.setUint8(5, Math.round((o.r2 ?? 0) * 255));
  dv.setUint8(7, (o.dpad ?? 8) | (o.b7 ?? 0)); dv.setUint8(8, o.b8 ?? 0); dv.setUint8(9, o.b9 ?? 0);
  const g = o.gyro ?? [0, 0, 0], a = o.acc ?? [0, 1, 0];
  for (let i = 0; i < 3; i++) dv.setInt16(15 + 2 * i, Math.round(g[i] * 16.384), true);
  for (let i = 0; i < 3; i++) dv.setInt16(21 + 2 * i, Math.round(a[i] * 8192), true);
  dv.setUint32(27, (o.ts ?? 0) >>> 0, true);
  return dv;
}
const L1 = 0x01, R1 = 0x02, L3 = 0x40, CROSS = 0x20;
const TS_STEP = 12000; // 4 ms in units of 1/3 microsecond (250 Hz)

/** Rotate a simulated controller about its long axis; returns the reports. */
function rotation({ from = 0, rateDeg = 60, seconds = 0.5, ts0 = 0, sign = 1, extra = {} }) {
  const out = [];
  const n = Math.round(seconds * 250);
  let th = from, ts = ts0;
  for (let k = 0; k < n; k++) {
    th += rateDeg * DEG / 250;
    ts += TS_STEP;
    out.push({ th, ts, report: usbReport({ gyro: [0, 0, rateDeg], acc: [sign * Math.sin(th), Math.cos(th), 0], ts, ...extra }) });
  }
  return out;
}

// ---------------------------------------------------------------- calibration and reports
test('calibration: parsed with or without the report id; gyro bias only enters the sensitivity', () => {
  for (const withId of [true, false]) {
    const c = parseCalibration(calibrationBytes(withId));
    assert.equal(c.offset, withId ? 1 : 0);
    assert.ok(c.sane);
    const speed2 = CAL.speedPlus + CAL.speedMinus;
    assert.equal(c.gyroScale[0], speed2 / (Math.abs(CAL.pitchPlus - CAL.pitchBias) + Math.abs(CAL.pitchMinus - CAL.pitchBias)));
    assert.equal(c.gyroScale[1], speed2 / (Math.abs(CAL.yawPlus - CAL.yawBias) + Math.abs(CAL.yawMinus - CAL.yawBias)));
    assert.equal(c.gyroScale[2], speed2 / (Math.abs(CAL.rollPlus - CAL.rollBias) + Math.abs(CAL.rollMinus - CAL.rollBias)));
    const rangeY = CAL.accYPlus - CAL.accYMinus;
    assert.equal(c.acc[1].center, CAL.accYPlus - rangeY / 2);
    assert.equal(c.acc[1].scale, 2 / rangeY);
  }
  // the bias is not subtracted from the reading: raw 0 reads exactly 0 deg/s
  const c = parseCalibration(calibrationBytes(false));
  const s = parseUsbInput(usbReport({ gyro: [0, 0, 0] }), c);
  assert.deepEqual(s.gyro, [0, 0, 0]);
  // nonsense calibration is flagged so the driver falls back to typical values
  assert.equal(parseCalibration(new DataView(new ArrayBuffer(41))).sane, false);
  assert.ok(DEFAULT_CALIBRATION.sane && DEFAULT_CALIBRATION.fallback);
});

test('USB input report: sticks, triggers, buttons, motion and timestamp at the driver offsets', () => {
  const dv = usbReport({ lx: -1, ly: 1, rx: 0.5, ry: -0.5, l2: 1, r2: 0.5, dpad: 2, b7: 0x10 | CROSS, b8: L1 | 0x20 | L3, b9: 0x02,
    gyro: [10, -20, 90], acc: [0, 1, 0.5], ts: 123456789 });
  const s = parseUsbInput(dv);
  close(s.lx, -1, 0.01, 'lx'); close(s.ly, 1, 0.01, 'ly'); close(s.rx, 0.5, 0.01, 'rx'); close(s.ry, -0.5, 0.01, 'ry');
  assert.equal(s.l2, 1); close(s.r2, 0.5, 0.01, 'r2');
  assert.equal(s.dpad, 2);
  assert.ok(s.square && s.cross && !s.circle && !s.triangle);
  assert.ok(s.l1 && !s.r1 && s.options && s.l3 && !s.r3);
  assert.ok(s.touchpad && !s.ps && !s.mute);
  close(s.gyro[2], 90, 0.05, 'roll gyro deg/s'); close(s.gyro[1], -20, 0.05, 'yaw gyro');
  close(s.acc[1], 1, 0.001, 'acc y g'); close(s.acc[2], 0.5, 0.001, 'acc z g');
  assert.equal(s.timestamp, 123456789);
});

test('rumble report: compatible-vibration flags and motor bytes', () => {
  const r = rumbleReport(0.5, 1);
  assert.equal(r.length, 47);
  assert.equal(r[0], 0x03);
  assert.equal(r[2], 255);
  assert.equal(r[3], 128);
  assert.equal(rumbleReport(-1, 2)[3], 0);
  const v2 = rumbleReport(0.5, 1, true);
  assert.equal(v2[0], 0x02, 'newer firmware: haptics select only in valid_flag0');
  assert.equal(v2[38], 0x04, 'and compatible vibration 2 in valid_flag2');
  // firmware info: update version at byte 44 counting the report id (2.21 = 0x0215 switches method)
  for (const [ver, want] of [[0x0214, false], [0x0215, true], [0x0300, true]]) {
    const dv = new DataView(new ArrayBuffer(64)); dv.setUint8(0, 0x20); dv.setUint16(44, ver, true);
    assert.equal(parseFirmware(dv, 0x0ce6).vibrationV2, want, `feature version ${ver.toString(16)}`);
    const nid = new DataView(new ArrayBuffer(63)); nid.setUint16(43, ver, true);
    assert.equal(parseFirmware(nid, 0x0ce6).updateVersion, ver, 'without the report id byte');
  }
  assert.equal(parseFirmware(new DataView(new ArrayBuffer(64)), 0x0df2).vibrationV2, true, 'DualSense Edge always');
});

// ---------------------------------------------------------------- control settings
test('settings: saved values merge over the defaults, bad values are dropped, keys move rather than double up', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  assert.deepEqual(loadSettings(storage), defaultSettings(), 'nothing saved: defaults');
  const s = defaultSettings();
  s.invertLever.dpad = true; s.clutchMode = 'steer'; s.buttons.l1 = 'recentre'; s.wheel.smoothingS = 0.3;
  saveSettings(s, storage);
  const back = loadSettings(storage);
  assert.equal(back.invertLever.dpad, true); assert.equal(back.clutchMode, 'steer'); assert.equal(back.buttons.l1, 'recentre');
  assert.equal(back.wheel.smoothingS, 0.3);
  const m = mergeSettings({ clutchMode: 'sideways', buttons: { l1: 'launch', r1: 'clutch' }, wheel: { smoothingS: 'fast' }, junk: 1, gyro: { signs: [1, -1, 1] } });
  assert.equal(m.clutchMode, 'freeze'); assert.equal(m.buttons.l1, 'none'); assert.equal(m.buttons.r1, 'clutch');
  assert.equal(m.wheel.smoothingS, defaultSettings().wheel.smoothingS); assert.equal(m.junk, undefined);
  assert.deepEqual(m.gyro.signs, [1, -1, 1]);
  assert.equal(store.has(SETTINGS_KEY), true);
  const k = defaultSettings();
  const r = bindKey(k, 'recentre', 'KeyW');
  assert.equal(r.ok, true); assert.equal(r.movedFrom, 'tipUp');
  assert.deepEqual(k.keys.tipUp, []); assert.equal(keyAction(k, 'KeyW'), 'recentre');
  assert.equal(bindKey(k, 'pause', 'KeyC').ok, false, 'C is kept for the clock ring');
});

// ---------------------------------------------------------------- gyro roll
test('gyro roll: follows a steering-wheel turn and learns the gyro sign from motion', () => {
  for (const sign of [1, -1]) {
    const g = new GyroRoll();
    const turn = rotation({ rateDeg: 90, seconds: 1, sign });
    let learntAt = null;
    turn.forEach(({ report }, k) => { const s = parseUsbInput(report); g.update(s.gyro, s.acc, s.timestamp); if (learntAt === null && g.accSign) learntAt = k; });
    assert.equal(g.accSign, sign, 'sign of the roll gyro relative to the accelerometer, learnt from motion');
    assert.ok(learntAt < 60, `learnt within a quarter of a second of turning (report ${learntAt})`);
    close(g.angle / DEG, 90, 1.5, 'wheel angle after 1 s at 90 deg/s');
    let { th, ts } = turn[turn.length - 1];
    for (let k = 0; k < 75; k++) { ts += TS_STEP; const s = parseUsbInput(usbReport({ acc: [sign * Math.sin(th), Math.cos(th), 0], ts })); g.update(s.gyro, s.acc, s.timestamp); }
    close(g.out / DEG, 88, 1, 'held still: the angle less the 2 degree dead band');
  }
});

/** Controller orientation as a rotation matrix (body to world, row-major); turn it about a body axis. */
function motion() {
  const R = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  let ts = 0;
  const reports = [];
  const turn = (axis, deg, seconds, gyroScale = [1, 1, 1], signs = [1, 1, 1]) => {
    const n = Math.round(seconds * 250), rate = deg / seconds;
    for (let k = 0; k < n; k++) {
      const a = rate * DEG / 250, c = Math.cos(a), s = Math.sin(a);
      const Rb = axis === 0 ? [1, 0, 0, 0, c, -s, 0, s, c] : axis === 1 ? [c, 0, s, 0, 1, 0, -s, 0, c] : [c, -s, 0, s, c, 0, 0, 0, 1];
      const N = new Array(9).fill(0);
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let q = 0; q < 3; q++) N[i * 3 + j] += R[i * 3 + q] * Rb[q * 3 + j];
      R.splice(0, 9, ...N);
      ts += TS_STEP;
      // accelerometer: world up (0, 1, 0) seen in the body frame = the second row of R
      const acc = [R[3], R[4], R[5]];
      const gyro = [0, 0, 0]; gyro[axis] = rate * gyroScale[axis] * signs[axis];
      reports.push(usbReport({ gyro, acc, ts }));
    }
  };
  const hold = (seconds) => { const n = Math.round(seconds * 250); for (let k = 0; k < n; k++) { ts += TS_STEP; reports.push(usbReport({ acc: [R[3], R[4], R[5]], ts })); } };
  return { turn, hold, reports };
}

test('gyro roll: pitching and yawing the controller does not move the centre (gravity reference)', () => {
  // a 10% gyro scale error on two axes, tilts in every direction, then back to level by the reverse path
  const scale = [1.1, 0.9, 1.1];
  const m = motion();
  m.turn(2, 30, 0.5, scale); m.hold(0.3); m.turn(2, -30, 0.5, scale); m.hold(0.3); // learn the roll sign
  m.turn(0, 40, 0.5, scale); m.turn(1, 70, 0.6, scale); m.turn(2, 25, 0.4, scale);
  m.turn(2, -25, 0.4, scale); m.turn(1, -70, 0.6, scale); m.turn(0, -40, 0.5, scale); m.hold(1.5);
  const g = new GyroRoll();
  for (const r of m.reports) { const s = parseUsbInput(r); g.update(s.gyro, s.acc, s.timestamp); }
  close(g.angle / DEG, 0, 0.5, 'back level: the wheel angle is back at zero');
  close(g.out / DEG, 0, 2.5, 'and the output within the dead band of where it started');
  // a path that does not come back level: the wheel angle is the controller's real tilt about its long axis
  const m2 = motion();
  m2.turn(2, 30, 0.5, scale); m2.hold(0.3); m2.turn(2, -30, 0.5, scale); m2.hold(0.3);
  m2.turn(0, 40, 0.5, scale); m2.turn(1, 70, 0.6, scale); m2.turn(2, 25, 0.4, scale); m2.turn(1, -70, 0.6, scale);
  m2.turn(2, -25, 0.4, scale); m2.turn(0, -40, 0.5, scale); m2.hold(2);
  const g2 = new GyroRoll();
  let last = null;
  for (const r of m2.reports) { const s = parseUsbInput(r); g2.update(s.gyro, s.acc, s.timestamp); last = s; }
  const truth = Math.atan2(last.acc[0], last.acc[1]);
  close(g2.angle / DEG, truth / DEG, 0.5, 'wheel angle = the real tilt measured against gravity');
});

test('gyro roll: remembered signs are used at once, and a wrong remembered sign is corrected by use', () => {
  let learnt = null;
  const g = new GyroRoll({ gyroSigns: [1, 1, 1], onLearn: (s) => { learnt = s; } });
  assert.equal(g.known, true);
  const m = motion();
  m.hold(0.1); m.turn(2, 30, 0.3); m.hold(0.3);
  let first = null, k = 0;
  for (const r of m.reports) { const s = parseUsbInput(r); g.update(s.gyro, s.acc, s.timestamp); if (first === null && Math.abs(g.banded) > 5 * DEG) first = k; k++; }
  assert.ok(first !== null && first < 25 + 40, `steers straight away with remembered signs (report ${first})`);
  close(g.angle / DEG, 30, 1, 'wheel angle');
  // now a controller whose roll gyro runs the other way
  const g2 = new GyroRoll({ gyroSigns: [1, 1, 1], onLearn: (s) => { learnt = s; } });
  const m2 = motion();
  m2.hold(0.1); m2.turn(2, 40, 0.5, [1, 1, 1], [1, 1, -1]); m2.hold(0.5);
  for (const r of m2.reports) { const s = parseUsbInput(r); g2.update(s.gyro, s.acc, s.timestamp); }
  assert.equal(g2.signs[2], -1, 'the wrong remembered roll sign was relearnt');
  assert.deepEqual(learnt, [1, 1, -1], 'and passed on to be remembered');
});

test('gyro roll: a stationary gyro offset is learnt and does not become drift', () => {
  const g = new GyroRoll();
  let ts = 0;
  for (let k = 0; k < 250 * 30; k++) {
    ts += TS_STEP;
    const s = parseUsbInput(usbReport({ gyro: [0, 0, 0.8], acc: [0, 1, 0], ts }));
    g.update(s.gyro, s.acc, s.timestamp);
  }
  close(g.bias, 0.8, 0.1, 'learnt bias deg/s');
  const before = g.angle;
  for (let k = 0; k < 250 * 5; k++) {
    ts += TS_STEP;
    const s = parseUsbInput(usbReport({ gyro: [0, 0, 0.8], acc: [0, 1, 0], ts }));
    g.update(s.gyro, s.acc, s.timestamp);
  }
  assert.ok(Math.abs(g.angle - before) / DEG < 0.5, `drift over 5 s after learning: ${((g.angle - before) / DEG).toFixed(2)} deg`);
});

test('gyro roll: timestamp wrap-around, and the wheel held while the controller faces the floor', () => {
  const g = new GyroRoll({ gyroSigns: [1, 1, 1] });
  let ts = 4294967296 - 3 * TS_STEP;
  const dts = [];
  for (let k = 0; k < 10; k++) {
    const s = parseUsbInput(usbReport({ acc: [0, 1, 0], ts }));
    g.update(s.gyro, s.acc, s.timestamp);
    dts.push(g.dt);
    ts = (ts + TS_STEP) % 4294967296;
  }
  for (const d of dts) close(d, 0.004, 1e-6, 'report interval across the 32-bit wrap');
  const out0 = g.out;
  // pitch the controller until its long axis points at the floor: the wheel angle is undefined there
  const m = motion();
  m.hold(0.05); m.turn(0, 80, 0.5); m.hold(0.5);
  let invalid = 0;
  for (const r of m.reports) { const s = parseUsbInput(r); g.update(s.gyro, s.acc, s.timestamp); if (!g.valid) invalid++; }
  assert.ok(invalid > 100, `wheel angle held while pitched 80 degrees (${invalid} reports)`);
  assert.equal(g.accWeight, 0, 'face plane says nothing about the wheel angle');
  close(g.out, out0, 0.5 * DEG, 'output held, no drift');
});

// ---------------------------------------------------------------- DualSense driver (no WebHID needed)
const report = (dv) => ({ reportId: USB_INPUT_REPORT, data: dv });

test('DualSense: steering-wheel roll with gain, and the L1 clutch freezes roll without a jump on release', () => {
  const ds = new DualSenseHID({ gyro: { gyroSigns: [1, 1, 1] } }); // signs remembered from an earlier session
  const comp = new ControlComposer();
  comp.add(ds);
  let last = rotation({ rateDeg: 60, seconds: 0.5 });
  for (const r of last) ds._onReport(report(r.report));
  // settle: hold still for 0.2 s
  let { th, ts } = last[last.length - 1];
  for (let k = 0; k < 50; k++) { ts += TS_STEP; ds._onReport(report(usbReport({ acc: [Math.sin(th), Math.cos(th), 0], ts }))); }
  let f = comp.tick(1 / 120);
  close(f.roll / DEG, 1.5 * 28, 2, 'scope roll = 1.5 x (30 degrees minus the 2 degree dead band)');
  const before = comp.roll;
  // clutch held: turn the controller another 30 degrees back the other way
  last = rotation({ from: th, rateDeg: -60, seconds: 0.5, ts0: ts, extra: { b8: L1 } });
  for (const r of last) ds._onReport(report(r.report));
  f = comp.tick(1 / 120);
  assert.ok(f.buttons & BTN.clutch, 'clutch bit');
  close(comp.roll, before, 0.05 * DEG, 'roll frozen while the clutch is held (only the tail of the earlier turn settles)');
  ({ th, ts } = last[last.length - 1]);
  for (let k = 0; k < 50; k++) { ts += TS_STEP; ds._onReport(report(usbReport({ acc: [Math.sin(th), Math.cos(th), 0], ts }))); }
  comp.tick(1 / 120);
  close(comp.roll, before, 0.5 * DEG, 'no jump after releasing the clutch');
});

test('DualSense: reassigned buttons (L1 recentres), D-pad lever with its own inversion, inverted clutch', () => {
  const st = defaultSettings();
  st.buttons.l1 = 'recentre'; st.buttons.r2 = 'clutch';
  const ds = new DualSenseHID({ gyro: { gyroSigns: [1, 1, 1] }, settings: st });
  ds.applySettings(st);
  const comp = new ControlComposer();
  comp.add(ds);
  let ts = 0;
  const send = (o) => { ts += TS_STEP; ds._onReport(report(usbReport({ ts, ...o }))); };
  send({});
  comp.roll = 0.5;
  send({ b8: L1 });
  let f = comp.tick(1 / 120);
  assert.ok(f.buttons & BTN.recentre, 'L1 recentres'); assert.equal(comp.roll, 0);
  assert.ok(!(f.buttons & BTN.clutch), 'and is no longer the clutch');
  send({});
  send({ dpad: 4 }); // D-pad down: tip up, the lever stays
  for (let k = 0; k < 30; k++) f = comp.tick(1 / 120);
  assert.ok(f.lever > 0.2, `D-pad down raises the tip: ${f.lever}`);
  send({});
  const held = comp.tick(1 / 120).lever;
  for (let k = 0; k < 30; k++) f = comp.tick(1 / 120);
  assert.equal(f.lever, held, 'and the lever stays when the D-pad is released');
  send({ b7: 0x40 }); // Circle: lever to neutral
  for (let k = 0; k < 60; k++) f = comp.tick(1 / 120);
  assert.equal(f.lever, 0, 'Circle eases the lever back to neutral');
  st.invertLever.dpad = true; ds.applySettings(st);
  send({ dpad: 4 });
  for (let k = 0; k < 30; k++) f = comp.tick(1 / 120);
  assert.ok(f.lever < -0.2, 'inverted: D-pad down now tips down');
  assert.equal(ds.lever.invert, false, 'the stick keeps its own direction');
  send({});
  // inverted clutch ("steer"): roll follows only while R2 (the clutch here) is held
  st.clutchMode = 'steer'; ds.applySettings(st);
  comp.tick(1 / 120); comp.roll = 0;
  let last = rotation({ rateDeg: 60, seconds: 0.5, ts0: ts });
  for (const r of last) ds._onReport(report(r.report));
  ({ ts } = last[last.length - 1]);
  f = comp.tick(1 / 120);
  close(comp.roll, 0, 0.01 * DEG, 'clutch not held: the roll stays put');
  assert.ok(f.buttons & BTN.clutch, 'shown as clutched');
  last = rotation({ from: 30 * DEG, rateDeg: 60, seconds: 0.5, ts0: ts, extra: { r2: 1 } });
  for (const r of last) ds._onReport(report(r.report));
  ({ ts } = last[last.length - 1]);
  for (let k = 0; k < 50; k++) { ts += TS_STEP; ds._onReport(report(usbReport({ acc: [Math.sin(60 * DEG), Math.cos(60 * DEG), 0], ts, r2: 1 }))); }
  comp.tick(1 / 120);
  close(comp.roll / DEG, 1.5 * 30, 3, 'held: the roll follows the 30 degree turn');
});

test('DualSense: sticks, buttons, lever spring-back and the L3 hold toggle', () => {
  const springSt = defaultSettings(); springSt.sticks.leverHold = false; // this test starts in spring-back
  const ds = new DualSenseHID({ settings: springSt });
  const comp = new ControlComposer();
  comp.add(ds);
  let ts = 0;
  const send = (o) => { ts += TS_STEP; ds._onReport(report(usbReport({ ts, ...o }))); };
  send({}); // a button already down when the controller connects is not a press
  send({ ry: -1, ly: 0.5, b8: R1, l2: 0.6, b7: CROSS });
  let f = comp.tick(1 / 120);
  close(f.advance, 0.25, 1e-9, 'right stick up = advance, R1 fine = quarter speed');
  assert.ok(f.buttons & BTN.fine && f.buttons & BTN.recentre && f.buttons & BTN.suction);
  close(f.suction, 0.6, 0.01, 'L2 suction');
  close(f.lever, (0.5 - 0.1) / 0.9, 0.01, 'left stick down = tip up, as a position (dead zone 0.1)');
  send({ ly: 0 });
  f = comp.tick(1 / 120);
  assert.equal(f.lever, 0, 'spring-back: releasing the stick returns the lever to neutral');
  assert.equal(f.buttons & BTN.recentre, 0, 'recentre is an edge, not a held button');
  // L3 toggles hold: the stick now moves the lever, which stays when released
  send({ b8: L3 }); send({});
  comp.tick(1 / 120);
  assert.equal(ds.lever.hold, true);
  send({ ly: 1 });
  for (let k = 0; k < 30; k++) comp.tick(1 / 120);
  const held = comp.lever;
  assert.ok(held > 0.2, `lever moved in hold mode: ${held}`);
  send({ ly: 0 });
  for (let k = 0; k < 30; k++) comp.tick(1 / 120);
  assert.equal(comp.lever, held, 'hold mode: the lever stays where it was left');
  // back to spring-back: the lever eases to the stick (neutral) instead of jumping
  send({ b8: L3 }); send({});
  const seen = [];
  for (let k = 0; k < 40; k++) seen.push(comp.tick(1 / 120).lever);
  assert.equal(ds.lever.hold, false);
  assert.ok(seen[0] > 0 && seen[0] < held, 'eases, no jump');
  for (let k = 1; k < seen.length; k++) assert.ok(seen[k] <= seen[k - 1], 'monotonic ease');
  assert.equal(seen[seen.length - 1], 0);
});

test('DualSense: Bluetooth reports are refused with a message', () => {
  const ds = new DualSenseHID();
  ds._onReport({ reportId: BT_INPUT_REPORT, data: new DataView(new ArrayBuffer(77)) });
  assert.equal(ds.state, null);
  assert.match(ds.status, /Bluetooth/);
});

// ---------------------------------------------------------------- lever and composer
test('stick lever: dead zone, inversion, and hold mode as a rate', () => {
  const s = new StickLever();
  const acc = () => emptyAccumulator({ lever: 0, roll: 0 });
  let a = acc(); s.contribute(a, 0.05, 1 / 120); assert.equal(a.leverAbs, null, 'inside the dead zone');
  a = acc(); s.contribute(a, 1, 1 / 120); assert.equal(a.leverAbs, 1);
  a = acc(); s.contribute(a, 0.54, 1 / 120); close(a.leverAbs, 0.5, 1e-12, 'rescaled outside the dead zone');
  a = acc(); s.contribute(a, 0, 1 / 120); assert.equal(a.leverAbs, 0, 'released once: back to neutral');
  a = acc(); s.contribute(a, 0, 1 / 120); assert.equal(a.leverAbs, null, 'then lets other devices drive the lever');
  const inv = new StickLever({ invert: true });
  a = acc(); inv.contribute(a, 1, 1 / 120); assert.equal(a.leverAbs, -1);
  s.toggleHold(0);
  a = acc(); s.contribute(a, -1, 1 / 120); assert.equal(a.leverRate, -1); assert.equal(a.leverAbs, null);
});

test('composer: lever sweep time, neutral ease, fine, recentre, roll limit and quantisation', () => {
  const src = { rate: 0, neutral: false, roll: 0, held: 0, pressed: 0, contribute(acc) {
    acc.leverRate += this.rate; if (this.neutral) { acc.leverNeutral = true; this.neutral = false; }
    acc.rollDelta += this.roll; acc.held |= this.held; acc.pressed |= this.pressed; this.pressed = 0; } };
  const c = new ControlComposer();
  c.add(src);
  src.rate = 1;
  let f;
  for (let k = 0; k < 90; k++) f = c.tick(1 / 120); // half of the 1.5 s full sweep
  close(f.lever, 1, 1e-9, 'neutral to full up in 0.75 s');
  src.rate = 0; src.neutral = true;
  const ease = [];
  for (let k = 0; k < 40; k++) ease.push(c.tick(1 / 120).lever);
  assert.ok(ease[10] > 0 && ease[10] < 1);
  assert.equal(ease[39], 0, 'eased back to neutral within 0.3 s');
  src.held = BTN.fine; src.rate = 1;
  for (let k = 0; k < 90; k++) f = c.tick(1 / 120);
  close(f.lever, 0.25, 0.01, 'fine: a quarter of the lever rate');
  src.held = 0; src.rate = 0;
  src.roll = 10; f = c.tick(1 / 120);
  close(f.roll, 240 * DEG, 1 / 1024, 'roll clamped at 240 degrees');
  src.roll = 0; src.pressed = BTN.recentre; f = c.tick(1 / 120);
  assert.equal(f.roll, 0, 'recentre');
  src.roll = 0.123456789; f = c.tick(1 / 120);
  for (const k of ['advance', 'roll', 'lever', 'suction']) assert.equal(f[k], quant(f[k]), `${k} quantised to 1/1024`);
  assert.equal(f.roll * 1024, Math.round(f.roll * 1024));
});

test('stick sensitivity: dead zone, response curve, and the same curve on both pads', () => {
  const s = defaultSettings();
  assert.equal(stickCurve(0.05, s), 0, 'inside the dead zone');
  close(stickCurve(1, s), 1, 1e-12, 'full deflection is unchanged');
  close(stickCurve(-1, s), -1, 1e-12, 'and on the other side');
  close(stickCurve(0.55, s), 0.5, 1e-12, 'straight through at sensitivity 1');
  s.sticks.sensitivity = 2;
  assert.ok(stickCurve(0.55, s) > 0.5, 'higher sensitivity: answers faster near the centre');
  s.sticks.sensitivity = 0.5;
  assert.ok(stickCurve(0.55, s) < 0.5, 'lower sensitivity: finer near the centre');
  close(stickCurve(1, s), 1, 1e-12, 'full deflection still reaches the stop');
  s.sticks.deadZone = 0.3; s.sticks.sensitivity = 1;
  assert.equal(stickCurve(0.25, s), 0, 'a wider dead zone');
  close(stickCurve(0.65, s), 0.5, 1e-12);
  // out of range values are brought back when settings are loaded
  const m = mergeSettings({ version: 2, sticks: { sensitivity: 99, deadZone: 0.9 } });
  assert.equal(m.sticks.sensitivity, 3); assert.equal(m.sticks.deadZone, 0.4);
  // both pads use it: a stick a third of the way gives the same advance
  const st = defaultSettings(); st.sticks.sensitivity = 0.5;
  const gp = new GamepadInput(); gp.applySettings(st);
  const pad = { axes: [0, 0, 0, -0.4], buttons: Array.from({ length: 18 }, () => ({ pressed: false, value: 0 })), id: 'p', connected: true, mapping: 'standard' };
  gp._pad = () => pad;
  const c1 = new ControlComposer(); c1.add(gp);
  const want = stickCurve(0.4, st);
  close(c1.tick(1 / 120).advance, quant(want), 1 / 1024, 'gamepad advance follows the curve');
  const ds = new DualSenseHID({ gyro: { gyroSigns: [1, 1, 1] } });
  ds.applySettings(st);
  const c2 = new ControlComposer(); c2.add(ds);
  let ts2 = 0;
  const send2 = (o) => { ts2 += TS_STEP; ds._onReport(report(usbReport({ ts: ts2, ...o }))); };
  send2({}); send2({ ry: -0.4 });
  close(c2.tick(1 / 120).advance, quant(want), 1 / 1024, 'DualSense advance follows the same curve');
});

test('settings version 2 inverts the keyboard and mouse lever for settings saved before it', () => {
  const old = { version: 1, invertLever: { keyboard: false, mouse: false, touch: true }, wheel: { mmPerNotch: 4 } };
  const m = mergeSettings(old);
  assert.equal(m.invertLever.keyboard, true); assert.equal(m.invertLever.mouse, true);
  assert.equal(m.invertLever.touch, true, 'the other inputs keep what was saved');
  assert.equal(m.wheel.mmPerNotch, 4, 'and so does everything else');
  assert.equal(m.version, 10, 'saved as the current version (10 since 25/12/2026)');
  const kept = mergeSettings({ version: 2, invertLever: { keyboard: false, mouse: false } });
  assert.equal(kept.invertLever.keyboard, false, 'a choice made since then is kept');
});

// ---------------------------------------------------------------- keyboard, gamepad, touch
test('keyboard and mouse: arrows, wheel steps, W/S lever that stays, Space to neutral, Shift fine', () => {
  // at the fastest key speeds with no acceleration (the behaviour before 14/12/2026); the defaults are tested below
  const fast = defaultSettings();
  fast.keyboard = { advance: 1, roll: 1, lever: 1, rampS: 0, rampStart: 1 };
  const km = new KeyboardMouse({ settings: fast });
  const c = new ControlComposer();
  c.add(km);
  km._press('ArrowUp');
  assert.equal(c.tick(1 / 120).advance, 1);
  km._release('ArrowUp');
  km.wheel(KeyboardMouse.notches({ deltaY: -100, deltaMode: 0 }));
  let mm = 0;
  for (let k = 0; k < 120; k++) mm += c.tick(1 / 120).advance * 20 / 120;
  close(mm, 2, 2e-3, 'one wheel notch (100 px in Chrome) = 2 mm');
  // three notches 50 ms apart run together into one movement: no tick without motion in between, no pulsing
  const trace = [];
  for (let k = 0; k < 60; k++) { if (k === 0 || k === 6 || k === 12) km.wheel(KeyboardMouse.notches({ deltaY: -3, deltaMode: 1 })); trace.push(c.tick(1 / 120).advance); }
  assert.ok(trace.slice(0, 30).every((a) => a > 0), 'continuous movement across the notches');
  const jumps = trace.slice(1, 30).map((a, k) => a - trace[k]);
  assert.ok(Math.max(...jumps) < 0.3, `speed rises smoothly (largest rise per tick ${Math.max(...jumps).toFixed(2)} of full speed)`);
  for (let k = 0; k < 120; k++) c.tick(1 / 120);
  km._press('ArrowRight');
  let f;
  for (let k = 0; k < 120; k++) f = c.tick(1 / 120);
  close(f.roll / DEG, 120, 0.1, 'Right arrow: 120 degrees per second');
  km._release('ArrowRight');
  // by default the keyboard follows the thumb lever: W (up) flexes the tip down, S (down) flexes it up
  km._press('KeyW');
  for (let k = 0; k < 60; k++) f = c.tick(1 / 120);
  km._release('KeyW');
  const lever = f.lever;
  assert.ok(lever < -0.6, `W flexes the tip down by default (inverted): ${lever}`);
  km.applySettings({ ...km.settings, invertLever: { ...km.settings.invertLever, keyboard: false } });
  km._press('KeyS');
  for (let k = 0; k < 30; k++) f = c.tick(1 / 120);
  km._release('KeyS');
  assert.ok(f.lever < lever, `with inversion off, S flexes the tip down: ${f.lever}`);
  km.applySettings({ ...km.settings, invertLever: { ...km.settings.invertLever, keyboard: true } });
  const down = f.lever;
  km._press('KeyS');
  for (let k = 0; k < 60; k++) f = c.tick(1 / 120);
  km._release('KeyS');
  assert.ok(f.lever > down + 0.5, `with inversion back on, S flexes the tip up: ${down} to ${f.lever}`);
  const left = f.lever;
  for (let k = 0; k < 60; k++) f = c.tick(1 / 120);
  assert.equal(f.lever, left, 'the lever stays where it was left');
  km._neutral = true;
  for (let k = 0; k < 40; k++) f = c.tick(1 / 120);
  assert.equal(f.lever, 0, 'Space eases it back to neutral');
  assert.equal(c.tick(1 / 120).lever, 0);
  km._press('ShiftLeft'); km._press('ArrowUp');
  f = c.tick(1 / 120);
  assert.equal(f.advance, 0.25);
  assert.ok(f.buttons & BTN.fine);
});

test('key speeds and acceleration: defaults at 40%, a held key ramps up, letting go or reversing starts again', () => {
  const st = defaultSettings();
  assert.deepEqual(st.keyboard, { advance: 0.4, roll: 0.4, lever: 0.4, rampS: 0.5, rampStart: 0.3, suctionS: 1.2 });
  const km = new KeyboardMouse({ settings: st });
  const c = new ControlComposer();
  c.add(km);
  const dt = 1 / 120;
  // expected handle roll after n ticks of a held key: the ramp from 30% to 100% of 48 deg/s over 0.5 s, then 48 deg/s
  const want = (n) => { let r = 0; for (let k = 1; k <= n; k++) r += 0.4 * 120 * (0.3 + 0.7 * Math.min(1, (k * dt) / 0.5)) * dt; return r; };
  km._press('ArrowRight');
  let f;
  for (let k = 0; k < 120; k++) f = c.tick(dt);
  close(f.roll / DEG, want(120), 0.1, 'one second of Right arrow');
  assert.ok(f.roll / DEG < 0.4 * 120 && f.roll / DEG > 0.3 * 120, `slower than the old 120 deg/s: ${(f.roll / DEG).toFixed(1)} deg`);
  km._release('ArrowRight');
  c.tick(dt);
  // a quick tap (0.1 s) after letting go starts the ramp again: a nudge of under 2 degrees
  const r0 = c.roll;
  km._press('ArrowRight');
  for (let k = 0; k < 12; k++) f = c.tick(dt);
  km._release('ArrowRight');
  close((c.roll - r0) / DEG, want(12), 0.01, 'tap');
  assert.ok((c.roll - r0) / DEG < 2, `a 0.1 s tap turns ${((c.roll - r0) / DEG).toFixed(2)} deg`);
  // reversing restarts the ramp too
  km._press('ArrowLeft');
  const r1 = c.roll;
  for (let k = 0; k < 12; k++) c.tick(dt);
  km._release('ArrowLeft');
  close((r1 - c.roll) / DEG, want(12), 0.01, 'reversed tap');
  // advance: the first tick is 30% of 40% of full speed; after the ramp, 40%
  km._press('ArrowUp');
  f = c.tick(dt);
  close(f.advance, 0.4 * (0.3 + 0.7 * dt / 0.5), 2e-3, 'advance starts slow');
  for (let k = 0; k < 60; k++) f = c.tick(dt);
  close(f.advance, 0.4, 2e-3, 'advance reaches its set speed');
  km._release('ArrowUp');
  // lever: S (tip up by default) at 40% with no ramp takes 0.75 / 0.4 s from neutral to full
  st.keyboard.rampS = 0;
  c.lever = 0;
  km._press('KeyS');
  let n = 0;
  while (c.lever < 1 && n < 1000) { c.tick(dt); n++; }
  km._release('KeyS');
  close(n * dt, 0.75 / 0.4, 0.02, 'lever neutral to full');
  // Shift still gives a quarter, on top of the set speed
  km._press('ShiftLeft'); km._press('ArrowUp');
  close(c.tick(dt).advance, 0.1, 2e-3, 'Shift: a quarter of 40%');
  km._release('ShiftLeft'); km._release('ArrowUp');
  // the wheel is untouched by the key speeds: one notch is still 2 mm
  c.tick(dt);
  km.wheel(KeyboardMouse.notches({ deltaY: -100, deltaMode: 0 }));
  let mm = 0;
  for (let k = 0; k < 120; k++) mm += c.tick(dt).advance * 20 / 120;
  close(mm, 2, 2e-3, 'wheel notch');
  // saved values are kept within range
  const m = mergeSettings({ keyboard: { advance: 9, roll: 0.01, lever: 0.55, rampS: -1, rampStart: 0 } });
  assert.deepEqual(m.keyboard, { advance: 1.5, roll: 0.1, lever: 0.55, rampS: 0, rampStart: 0.05, suctionS: 1.2 });
  assert.equal(mergeSettings({ keyboard: { suctionS: 99 } }).keyboard.suctionS, KEY_SUCTION_MAX_S);
  assert.equal(mergeSettings({ keyboard: { suctionS: -1 } }).keyboard.suctionS, 0);
  assert.deepEqual(mergeSettings({ version: 2, wheel: { mmPerNotch: 3 } }).keyboard, defaultSettings().keyboard,
    'settings saved before key speeds existed get the defaults');
});

test('the longer the suction key is held, the further the button is pressed (23/12/2026)', () => {
  const st = defaultSettings(), km = new KeyboardMouse({ settings: st }), c = new ControlComposer(), dt = 1 / 120;
  c.add(km);
  const hold = (s) => { let f; for (let k = 0; k < Math.round(s / dt); k++) f = c.tick(dt); return f.suction; };
  assert.equal(c.tick(dt).suction, 0);
  km._press('KeyQ');
  const first = c.tick(dt).suction; assert.ok(first > 0.1 && first < 0.3, `a light touch first: ${first}`);
  const half = hold(0.6); assert.ok(half > 0.5 && half < 0.7, `half-way after half the time: ${half}`);
  let was = half; for (let k = 0; k < 40; k++) { const now = c.tick(dt).suction; assert.ok(now >= was); was = now; }
  close(hold(0.4), 1, 1e-9, 'right down after 1.2 s'); close(hold(2), 1, 1e-9, 'and it stays there');
  km._release('KeyQ'); assert.equal(c.tick(dt).suction, 0, 'let go at once');
  km._press('KeyQ'); close(c.tick(dt).suction, first, 1e-9, 'and it starts lightly again');
  km._release('KeyQ'); c.tick(dt);
  // Shift: four times as slowly
  km._press('ShiftLeft'); km._press('KeyQ'); const slow = hold(1.2); assert.ok(slow > 0.35 && slow < 0.45, `with Shift ${slow}`);
  km._release('ShiftLeft'); km._release('KeyQ'); c.tick(dt);
  // and with no build-up it is full from the first moment, as it was
  st.keyboard.suctionS = 0; km._press('KeyQ'); assert.equal(c.tick(dt).suction, 1);
});

test('gamepad fallback: standard mapping, L3 hold toggle, clutch, and silence while WebHID owns the pad', () => {
  const springSt = defaultSettings(); springSt.sticks.leverHold = false; // this test starts in spring-back
  const gp = new GamepadInput({ settings: springSt });
  const pad = { axes: [0, 0, 0, -1], buttons: Array.from({ length: 18 }, () => ({ pressed: false, value: 0 })), id: 'test pad', connected: true, mapping: 'standard' };
  gp._pad = () => pad;
  const c = new ControlComposer();
  c.add(gp);
  let f = c.tick(1 / 120);
  close(f.advance, 1, 1e-9, 'right stick up advances');
  pad.axes[3] = 0; pad.axes[2] = 1;
  f = c.tick(1 / 120);
  close(f.roll / DEG, 150 / 120, 0.1, 'right stick X rotates at 150 degrees per second');
  pad.axes[2] = 0; pad.axes[1] = 1;
  f = c.tick(1 / 120);
  assert.equal(f.lever, 1, 'left stick: spring-back lever');
  pad.axes[1] = 0;
  assert.equal(c.tick(1 / 120).lever, 0);
  pad.buttons[10].pressed = true; c.tick(1 / 120); pad.buttons[10].pressed = false;
  assert.equal(gp.lever.hold, true, 'L3 toggles hold');
  pad.buttons[4].pressed = true; pad.buttons[6].value = 0.7;
  f = c.tick(1 / 120);
  assert.ok(f.buttons & BTN.clutch); close(f.suction, 0.7, 1 / 1024, 'L2 suction');
  gp.suppressed = true; pad.axes[3] = -1;
  assert.equal(c.tick(1 / 120).advance, 0, 'no input while the DualSense is driven over WebHID');
});

test('touch: advance slider, lever that stays where left, dial roll and buttons', () => {
  const t = new TouchControls();
  const c = new ControlComposer();
  c.add(t);
  t.advance = 0.5; t._leverAbs = 0.4; t._roll = 0.2; t.edges = BTN.labels;
  let f = c.tick(1 / 120);
  assert.equal(f.advance, 0.5); assert.equal(f.lever, quant(0.4)); assert.equal(f.roll, quant(0.2));
  assert.ok(f.buttons & BTN.labels);
  t._leverAbs = null; t.advance = 0;
  f = c.tick(1 / 120);
  assert.equal(f.lever, quant(0.4), 'released lever slider leaves the lever where it is');
  assert.equal(f.advance, 0);
});

// ---------------------------------------------------------------- replay format
test('replay format: run-length encoding, exact quantised frames, header and magic', () => {
  const rec = new ReplayRecorder({ drill: 'segment-reach', preset: 'standard', seed: 'fmt' });
  const frames = [];
  const extreme = { advance: -1, roll: -240 * DEG, lever: 1, suction: 0.5, buttons: BTN.fine | BTN.suction };
  for (let k = 0; k < 70000; k++) frames.push(rec.push(k < 69990 ? { advance: 0.3, roll: 1.234567, lever: -0.5, suction: 0, buttons: 0 } : extreme));
  const buf = rec.toBuffer({ summary: { completeness: 0 } });
  const rp = readReplay(buf);
  assert.equal(rp.header.format, 'bronchsim-replay');
  assert.equal(rp.header.ticks, 70000);
  assert.equal(rp.header.seed, 'fmt');
  assert.deepEqual(rp.header.summary, { completeness: 0 });
  assert.equal(rp.runs.length, 3, 'identical frames share a run (a run holds at most 65535)');
  const back = [...replayFrames(rp)];
  assert.equal(back.length, 70000);
  assert.deepEqual(back[0], frames[0]);
  assert.deepEqual(back[69999], frames[69999]);
  assert.equal(back[0].roll, Math.round(1.234567 * 1024) / 1024, 'stored exactly as the physics read it');
  assert.ok(buf.byteLength < 400, `compact: ${buf.byteLength} bytes for 70000 ticks`);
  const bad = new Uint8Array(buf.slice(0)); bad[0] = 0;
  assert.throws(() => readReplay(bad.buffer), /not a bronch-sim replay/);
});

// ---------------------------------------------------------------- captured reports, when present
test('captured DualSense reports parse sensibly (skipped when there are no captures)', (t) => {
  const dir = path.join(SIM, 'tests/fixtures/dualsense');
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')) : [];
  if (!files.length) { t.skip('no captures yet: debug panel > Controller > Capture 1 s of DualSense reports, saved to tests/fixtures/dualsense/'); return; }
  for (const f of files) {
    const cap = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    assert.equal(cap.kind, 'dualsense-usb-capture', f);
    const cal = cap.calibration ? parseCalibration(new DataView(Uint8Array.from(cap.calibration).buffer)) : DEFAULT_CALIBRATION;
    t.diagnostic(`${f}: ${cap.reports.length} reports, calibration ${cal.sane ? 'sane' : 'not sane'}, gyro scale ${cal.gyroScale.map((x) => x.toFixed(5)).join(' ')}`);
    assert.ok(cal.sane, `${f}: calibration`);
    let prevTs = null;
    for (const bytes of cap.reports) {
      const s = parseUsbInput(new DataView(Uint8Array.from(bytes).buffer), cal);
      for (const k of ['lx', 'ly', 'rx', 'ry']) assert.ok(s[k] >= -1.01 && s[k] <= 1.01, `${f} ${k}`);
      for (const g of s.gyro) assert.ok(Number.isFinite(g) && Math.abs(g) < 2500, `${f} gyro ${g}`);
      const gmag = Math.hypot(...s.acc);
      assert.ok(gmag > 0.3 && gmag < 4, `${f} accelerometer magnitude ${gmag.toFixed(2)} g`);
      if (prevTs !== null) assert.ok(((s.timestamp - prevTs + 4294967296) % 4294967296) < 3e5, `${f} timestamps advance (under 100 ms)`);
      prevTs = s.timestamp;
    }
  }
});

// ---------------------------------------------------------------- round 3 (08/12/2026): hold default, rumble range, map
test('stick lever: hold mode by default, L3 choice reported for saving, settings sync both pads', () => {
  assert.equal(defaultSettings().sticks.leverHold, true, 'hold is the default');
  const ds = new DualSenseHID();
  const gp = new GamepadInput();
  assert.equal(ds.lever.hold, true, 'DualSense starts in hold mode');
  assert.equal(gp.lever.hold, true, 'gamepad starts in hold mode');
  const seen = [];
  ds.lever.onToggle = (h) => seen.push(h);
  ds.lever.toggleHold(0);
  assert.deepEqual(seen, [false], 'L3 reports the new mode so it can be saved');
  // applying settings sets the mode quietly (no report, so no save loop) and eases out of hold from the lever
  const st = defaultSettings();
  st.sticks.leverHold = true;
  ds.applySettings(st, 0.4);
  assert.equal(ds.lever.hold, true);
  assert.deepEqual(seen, [false], 'setHold does not report');
  st.sticks.leverHold = false;
  ds.applySettings(st, 0.4);
  gp.applySettings(st, 0.4);
  assert.equal(ds.lever.hold, false); assert.equal(gp.lever.hold, false);
  const acc = emptyAccumulator({ lever: 0.4, roll: 0 });
  ds.lever.contribute(acc, 0, 1 / 120);
  assert.ok(acc.leverAbs > 0 && acc.leverAbs < 0.4, `leaving hold eases from where the lever was: ${acc.leverAbs}`);
  // a saved setting from before this key existed gets the new default
  assert.equal(mergeSettings({ version: 2, sticks: { sensitivity: 1.2 } }).sticks.leverHold, true);
  assert.equal(mergeSettings({ version: 2, sticks: { leverHold: false } }).sticks.leverHold, false, 'a saved choice is kept');
});

test('rumble range goes to 10 N and saved values are kept in order; outside view settings are checked', () => {
  assert.equal(RUMBLE_MAX_N, 10);
  const a = mergeSettings({ rumble: { startN: 3, fullN: 8 } });
  assert.equal(a.rumble.startN, 3); assert.equal(a.rumble.fullN, 8);
  const b = mergeSettings({ rumble: { startN: 50, fullN: 0.01 } });
  assert.ok(b.rumble.startN < b.rumble.fullN && b.rumble.fullN <= RUMBLE_MAX_N, JSON.stringify(b.rumble));
  assert.deepEqual(defaultSettings().map, { size: 'm', autoZoom: true });
  assert.equal(mergeSettings({ map: { size: 'xl', autoZoom: false } }).map.size, 'xl');
  assert.equal(mergeSettings({ map: { size: 'huge' } }).map.size, 'm');
  assert.ok(Object.keys(MAP_SIZES).length >= 4);
  // the outside view zoom keys belong to the page now
  assert.equal(bindKey(defaultSettings(), 'advance', 'Minus').ok, false);
  assert.deepEqual(mergeSettings({ keys: { advance: ['Equal'] } }).keys.advance, [], 'a key the page took is dropped');
});
