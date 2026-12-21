// Test 13, controls round (17/12/2026): the rumble curve, the upright grip for gyro roll, and the DualSense
// connection (opened by itself on plug-in, stale after 2 s without reports, one reopen, Reconnect state).
import test from 'node:test';
import assert from 'node:assert/strict';
import { GyroRoll } from '../src/input/gyro-roll.js';
import { DualSenseHID, STALE_MS } from '../src/input/dualsense-hid.js';
import { ControlComposer } from '../src/input/control-frame.js';
import { USB_INPUT_REPORT, SONY_VENDOR, DUALSENSE_PIDS } from '../src/input/dualsense-parse.js';
import { defaultSettings, mergeSettings, rumbleLevel, RUMBLE_CURVE_MAX } from '../src/input/settings.js';

const DEG = Math.PI / 180;
const TS_STEP = 12000; // 4 ms in units of 1/3 microsecond (250 Hz)
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b} (tolerance ${tol})`);

/** USB input report body as WebHID delivers it (same layout as test 7's helper). acc in g, gyro in deg/s. */
function usbReport(o = {}) {
  const dv = new DataView(new ArrayBuffer(63));
  for (let i = 0; i < 4; i++) dv.setUint8(i, 128);
  dv.setUint8(7, 8);
  const g = o.gyro ?? [0, 0, 0], a = o.acc ?? [0, 1, 0];
  for (let i = 0; i < 3; i++) dv.setInt16(15 + 2 * i, Math.round(g[i] * 16.384), true);
  for (let i = 0; i < 3; i++) dv.setInt16(21 + 2 * i, Math.round(a[i] * 8192), true);
  dv.setUint32(27, (o.ts ?? 0) >>> 0, true);
  return { reportId: USB_INPUT_REPORT, data: dv };
}

/** Feed a GyroRoll n reports of the same gyro and acc; returns the last timestamp. */
function feed(g, n, gyro, acc, ts = 0) {
  for (let k = 0; k < n; k++) { ts += TS_STEP; g.update(gyro, acc, ts); }
  return ts;
}

// ---------------------------------------------------------------- rumble curve
test('rumble curve: none below the start force, strength x t^curve on the way, full at the full force', () => {
  const r = { ...defaultSettings().rumble };
  assert.equal(r.curve, 3, 'default curve');
  assert.equal(rumbleLevel(r, 0.1), 0);
  assert.equal(rumbleLevel(r, r.startN), 0);
  const quarter = r.startN + 0.25 * (r.fullN - r.startN);
  close(rumbleLevel(r, quarter), r.strength * 0.25 ** 3, 1e-12, 'a quarter of the way');
  assert.ok(rumbleLevel(r, quarter) < 0.02, 'barely felt over the first quarter');
  close(rumbleLevel(r, r.fullN), r.strength, 1e-12, 'full strength at the full force');
  close(rumbleLevel(r, 9), r.strength, 1e-12, 'held at full strength above it');
  close(rumbleLevel({ ...r, curve: 1 }, r.startN + 0.5 * (r.fullN - r.startN)), r.strength * 0.5, 1e-12, 'curve 1 is a straight line');
  // levels rise with force for every curve
  for (const curve of [1, 2, 3, 5]) {
    let prev = -1;
    for (let f = 0; f <= 1; f += 0.01) { const l = rumbleLevel({ ...r, curve }, f); assert.ok(l >= prev); prev = l; }
  }
});

test('saved settings: curve and grip are checked, and older saves get the new defaults', () => {
  const old = mergeSettings({ version: 2, rumble: { startN: 1, fullN: 3 }, gyro: { gain: 2 } });
  assert.equal(old.rumble.curve, 3); assert.equal(old.gyro.grip, 'wheel');
  assert.equal(old.rumble.startN, 1); assert.equal(old.gyro.gain, 2);
  const bad = mergeSettings({ rumble: { curve: 99 }, gyro: { grip: 'sideways' } });
  assert.equal(bad.rumble.curve, RUMBLE_CURVE_MAX); assert.equal(bad.gyro.grip, 'wheel');
  const kept = mergeSettings({ rumble: { curve: 1.5 }, gyro: { grip: 'upright' } });
  assert.equal(kept.rumble.curve, 1.5); assert.equal(kept.gyro.grip, 'upright');
});

// ---------------------------------------------------------------- upright grip
test('upright grip: a turn about the steering axis with the controller upright rolls; the wheel grip holds', () => {
  const up = [0, 0, 1]; // controller upright: gravity along the steering axis, so the wheel angle is undefined
  const wheel = new GyroRoll({ gyroSigns: [1, 1, 1] });
  const upr = new GyroRoll({ gyroSigns: [1, 1, 1], upright: true });
  for (const g of [wheel, upr]) {
    let ts = feed(g, 25, [0, 0, 0], up);
    ts = feed(g, 250, [0, 0, 90], up, ts); // 90 degrees in 1 s
    feed(g, 50, [0, 0, 0], up, ts);
  }
  close(wheel.banded / DEG, 0, 0.01, 'wheel grip holds while upright');
  assert.equal(wheel.valid, false);
  close(upr.banded / DEG, 90 - 2, 1, 'upright grip follows the turn (less the 2 degree dead band)');
  assert.equal(upr.valid, true);
  // the same hand movement in the wheel grip (the controller facing the player) turns the same way
  const w2 = new GyroRoll({ gyroSigns: [1, 1, 1] });
  let ts = feed(w2, 25, [0, 0, 0], [0, 1, 0]);
  let th = 0;
  for (let k = 0; k < 250; k++) { th += 90 * DEG / 250; ts += TS_STEP; w2.update([0, 0, 90], [Math.sin(th), Math.cos(th), 0], ts); }
  assert.equal(Math.sign(w2.banded), Math.sign(upr.banded), 'same direction as the wheel grip');
});

test('upright grip: the zero-rate offset is learnt while still, so the drift stops', () => {
  const g = new GyroRoll({ gyroSigns: [1, 1, 1], upright: true });
  const up = [0, 0, 1];
  let ts = feed(g, 250 * 30, [0, 0, 0.8], up); // a 0.8 deg/s offset, controller still for 30 s
  const a0 = g.angle;
  feed(g, 250 * 10, [0, 0, 0.8], up, ts);
  close((g.angle - a0) / DEG, 0, 0.3, 'drift over the next 10 s');
  close(g.bias, 0.8, 0.05, 'offset learnt');
});

test('switching grip mid-turn skips one report, so the scope does not jump', () => {
  const st = defaultSettings();
  st.gyro.grip = 'upright';
  const ds = new DualSenseHID({ gyro: { gyroSigns: [1, 1, 1] }, settings: st });
  ds.applySettings(st);
  assert.equal(ds.gyro.upright, true);
  const comp = new ControlComposer();
  comp.add(ds);
  // upright grip: turn 60 degrees with the controller upright, then tilt it down to face the player (a pitch,
  // which the upright grip ignores), where gravity gives a wheel angle of 0
  let ts = 0;
  for (let k = 0; k < 25; k++) { ts += TS_STEP; ds._onReport(usbReport({ acc: [0, 0, 1], ts })); }
  for (let k = 0; k < 250; k++) { ts += TS_STEP; ds._onReport(usbReport({ gyro: [0, 0, 60], acc: [0, 0, 1], ts })); }
  let ph = 0;
  for (let k = 0; k < 250; k++) { ph += 90 * DEG / 250; ts += TS_STEP; ds._onReport(usbReport({ gyro: [90, 0, 0], acc: [0, Math.sin(ph), Math.cos(ph)], ts })); }
  for (let k = 0; k < 50; k++) { ts += TS_STEP; ds._onReport(usbReport({ acc: [0, 1, 0], ts })); }
  comp.tick(1 / 120);
  const before = comp.roll;
  close(before / DEG, 1.5 * 58, 2, 'scope roll = gain x (60 minus the dead band)');
  // back to the wheel grip: its gravity angle (0) differs from the gyro angle (60), but the scope stays put
  st.gyro.grip = 'wheel';
  ds.applySettings(st);
  for (let k = 0; k < 50; k++) { ts += TS_STEP; ds._onReport(usbReport({ acc: [0, 1, 0], ts })); }
  comp.tick(1 / 120);
  close(comp.roll, before, 0.5 * DEG, 'no jump when the grip changes');
});

// ---------------------------------------------------------------- connection
/** A stand-in for navigator.hid and a DualSense HIDDevice. */
function fakeHid() {
  const handlers = { connect: [], disconnect: [] };
  return {
    handlers,
    addEventListener: (t, f) => handlers[t].push(f),
    fire: async (t, device) => { for (const f of handlers[t]) await f({ device }); },
  };
}
function fakeDevice(productId = DUALSENSE_PIDS[0], vendorId = SONY_VENDOR) {
  const listeners = new Set();
  const d = {
    vendorId, productId, opened: false, opens: 0, closes: 0, listeners,
    open: async () => { d.opened = true; d.opens++; },
    close: async () => { d.opened = false; d.closes++; },
    receiveFeatureReport: async () => new DataView(new ArrayBuffer(41)),
    addEventListener: (t, f) => { if (t === 'inputreport') listeners.add(f); },
    removeEventListener: (t, f) => { if (t === 'inputreport') listeners.delete(f); },
    sendReport: async () => {},
    report: (r) => { for (const f of listeners) f(r); },
  };
  return d;
}

test('plug-in opens a controller this site already knows; other devices and an unplug are handled', async () => {
  const hid = fakeHid();
  const ds = new DualSenseHID();
  let changes = 0, auto = 0;
  ds.onChange = () => changes++;
  ds.onAutoConnect = () => auto++;
  ds.watch(hid);
  ds.watch(hid);
  assert.equal(hid.handlers.connect.length, 1, 'listens once');
  await hid.fire('connect', fakeDevice(0x1234, 0x045e)); // another maker's pad
  assert.equal(ds.connected, false);
  const d = fakeDevice();
  await hid.fire('connect', d);
  assert.equal(ds.connected, true);
  assert.equal(auto, 1);
  assert.equal(d.listeners.size, 1, 'one report listener');
  assert.ok(changes > 0);
  await hid.fire('disconnect', fakeDevice()); // a different device going away changes nothing
  assert.equal(ds.connected, true);
  await hid.fire('disconnect', d);
  assert.equal(ds.connected, false);
  assert.match(ds.status, /reconnects by itself/);
  assert.equal(d.listeners.size, 0, 'listener removed');
  // plugged back in: opened again with a single listener
  await hid.fire('connect', d);
  assert.equal(ds.connected, true);
  assert.equal(d.listeners.size, 1);
});

test('no reports for 2 s marks the connection stale, tries one reopen, and reports coming back clear it', async () => {
  const hid = fakeHid();
  const ds = new DualSenseHID();
  ds.watch(hid);
  const d = fakeDevice();
  await hid.fire('connect', d);
  const t0 = ds.lastReportAt;
  assert.equal(ds.checkStale(t0 + STALE_MS - 1), false, 'not yet');
  d.report(usbReport({ ts: TS_STEP }));
  assert.equal(ds.stale, false);
  assert.equal(ds.checkStale(ds.lastReportAt + STALE_MS + 10), true, 'stale: one automatic reopen starts');
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(d.closes, 1); assert.equal(d.opens, 2);
  assert.equal(ds.connected, true);
  assert.equal(d.listeners.size, 1, 'still one report listener after the reopen');
  // still silent after the reopen: stale again, with the reason, and no second automatic reopen
  assert.equal(ds.checkStale(ds.lastReportAt + STALE_MS + 10), true);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(d.opens, 2, 'no second automatic reopen');
  assert.equal(ds.stale, true);
  assert.equal(ds.connected, true, 'still counts as connected, so the page offers Reconnect');
  assert.match(ds.status, /Steam/);
  // reports resume: no longer stale, and a plug-in while healthy does nothing
  d.report(usbReport({ ts: 2 * TS_STEP }));
  assert.equal(ds.stale, false);
  assert.equal(ds.status, 'connected (USB)');
  await hid.fire('connect', d);
  assert.equal(d.opens, 2);
});
