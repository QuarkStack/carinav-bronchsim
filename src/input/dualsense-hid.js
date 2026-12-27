// DualSense over WebHID (Chrome and Edge, top-level https or localhost, after a click). USB only in v0.
// Default layout (all buttons can be reassigned in Controls, saved with the other control settings):
// left stick Y = lever (push down = tip up; springs back, L3 toggles hold mode), right stick Y = advance,
// tilting the controller like a steering wheel rolls the scope (gain 1.5; the angle is measured against gravity,
// so it cannot drift off centre), L1 = clutch (roll freezes while held, or in "steer" mode roll follows only
// while it is held), Cross = recentre, Circle = lever to neutral, D-pad down and up = tip up and down (the lever
// stays), R1 = fine, L2 = suction, Triangle = labels, touchpad click = overview, Options = pause.
// Rumble rises with the tip force (compatible-vibration path; the firmware decides which of the two flags).
// Connection (17/12/2026): a controller this site may already use is opened by itself when it is plugged in
// (WebHID 'connect'), and at start. If no input report arrives for STALE_MS while it counts as connected (the
// browser missed an unplug, or another program such as Steam holds the controller), it is marked stale: one
// automatic reopen is tried, and the page offers Reconnect.

import {
  SONY_VENDOR, DUALSENSE_PIDS, USB_INPUT_REPORT, BT_INPUT_REPORT, CALIBRATION_REPORT, FIRMWARE_REPORT,
  parseCalibration, parseUsbInput, parseFirmware, DEFAULT_CALIBRATION, rumbleReport,
} from './dualsense-parse.js';
import { GyroRoll } from './gyro-roll.js';
import { BTN, StickLever, padMenuState } from './control-frame.js';
import { defaultSettings, mapButtons, stickCurve } from './settings.js';

const DEG = Math.PI / 180;
/** No input report for this long while connected: the connection is stale. The controller sends 250 a second. */
export const STALE_MS = 2000;
const isDualSense = (d) => d && d.vendorId === SONY_VENDOR && DUALSENSE_PIDS.includes(d.productId);
const wrap = (a) => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };

/** Button states by name (D-pad split into four, triggers as 0..1) for the assignment table. */
export function buttonStates(s) {
  const d = s.dpad;
  return {
    cross: s.cross, circle: s.circle, square: s.square, triangle: s.triangle, l1: s.l1, r1: s.r1, l2: s.l2, r2: s.r2,
    create: s.create, options: s.options, l3: s.l3, r3: s.r3, ps: s.ps, touchpad: s.touchpad, mute: s.mute,
    dpadUp: d === 7 || d === 0 || d === 1, dpadRight: d === 1 || d === 2 || d === 3,
    dpadDown: d === 3 || d === 4 || d === 5, dpadLeft: d === 5 || d === 6 || d === 7,
  };
}

export class DualSenseHID {
  constructor(opts = {}) {
    this.device = null;
    this.cal = DEFAULT_CALIBRATION;
    this.calBytes = null;
    this.firmware = null;
    this.state = null;
    this.gyro = new GyroRoll(opts.gyro || {});
    this.gain = opts.gain ?? 1.5;
    this.gyroEnabled = true;
    this.settings = opts.settings || defaultSettings();
    // the stick curve owns the dead zone; hold mode (the lever stays put) is the default
    this.lever = new StickLever({ invert: opts.invertLever, deadZone: 0, hold: this.settings.sticks.leverHold });
    this.dpadLeverRate = 1;       // full lever sweep rate for a held tip up or tip down button
    this.stickRollRate = 150 * DEG;
    this._last = null;
    this._lastOut = null;  // last dead-banded controller angle (rad)
    this._target = 0;      // clutch-gated, gain-scaled roll the controller has asked for (rad)
    this._smooth = 0;      // the same, lightly low-passed
    this._rollAccum = 0;
    this.edges = 0;
    this._holdToggle = false;
    this._neutral = false;
    this.rollFrozen = false; // the clutch has the gyro roll stopped this report
    this.capture = null;
    this.status = 'not connected';
    this.reports = 0;
    this._rumble = { level: 0, at: 0 };
    this.rumbleEnabled = false;
    this.rumbleMode = 'auto';
    this.onChange = null;
    this.onReport = null;      // called after each report, for the debug panel's log
    this.onAutoConnect = null; // called after a plug-in opened the controller by itself
    this.lastReportAt = 0;     // performance.now() of the last input report (or of opening)
    this.stale = false;
    this._reopenTried = false;
    this._watching = false;
    this._reportHandler = (e) => this._onReport(e);
  }

  /**
   * Listen for controllers being plugged in and out (once). A DualSense this site was allowed before is opened
   * by itself on plug-in; an unplug of the open one clears it. hid: navigator.hid (a stand-in in tests).
   */
  watch(hid = globalThis.navigator && globalThis.navigator.hid) {
    if (!hid || this._watching) return;
    this._watching = true;
    hid.addEventListener('connect', async (e) => {
      if (!isDualSense(e.device) || (this.device && !this.stale)) return;
      try {
        await this._open(e.device);
        if (this.onAutoConnect) this.onAutoConnect();
      } catch (err) { this.status = `plugged in, but could not be opened: ${err && err.message ? err.message : err}`; this._changed(); }
    });
    hid.addEventListener('disconnect', (e) => {
      if (e.device === this.device) this._drop('disconnected: plug it back in and it reconnects by itself');
    });
  }

  _changed() { if (this.onChange) this.onChange(); }

  /** Forget the open controller (it was unplugged, or is being reopened). */
  _drop(status) {
    if (this.device) { try { this.device.removeEventListener('inputreport', this._reportHandler); } catch { /* gone */ } }
    this.device = null; this.state = null; this._last = null; this._lastOut = null;
    this.stale = false;
    this.status = status;
    this._changed();
  }

  /**
   * Call about once a second: marks the connection stale after STALE_MS without a report, tries one reopen, and
   * clears the mark when reports come back (that happens in _onReport). Returns true when the state changed.
   */
  checkStale(now) {
    if (!this.device || this.stale || now - this.lastReportAt < STALE_MS) return false;
    this.stale = true;
    this.status = 'no reports from the controller: is another program (such as Steam) using it? Close that, or unplug and plug it back in';
    this._changed();
    if (!this._reopenTried) { this._reopenTried = true; this.reopen().catch(() => {}); }
    return true;
  }

  /** Close and open the same controller again (after a stale connection). */
  async reopen() {
    const d = this.device;
    if (!d) return this.reconnectKnown();
    this._drop('reconnecting');
    try {
      if (d.opened) await d.close();
      await this._open(d);
      return true;
    } catch {
      this.status = 'could not reopen the controller: unplug it and plug it back in, or press Connect';
      this._changed();
      return false;
    }
  }

  /** Apply control settings (invert, assignments, clutch mode, gyro). */
  applySettings(st, currentLever = 0) {
    this.settings = st;
    this.lever.invert = !!st.invertLever.stick;
    this.lever.deadZone = 0; // the dead zone and the response curve are applied before the lever sees the stick
    this.lever.setHold(st.sticks.leverHold, currentLever);
    this.gyroEnabled = !!st.gyro.enabled;
    this.gain = st.gyro.gain;
    this.gyro.deadZone = st.gyro.deadZoneDeg * DEG;
    this.rumbleEnabled = !!st.rumble.enabled;
    this.rumbleMode = st.rumble.mode;
    this.gyro.upright = st.gyro.grip === 'upright';
  }

  /** Whether rumble goes through the newer firmware's flag (feature version 2.21 and later, and the Edge). */
  get vibrationV2() {
    if (this.rumbleMode === 'v2') return true;
    if (this.rumbleMode === 'classic') return false;
    return !!(this.firmware && this.firmware.vibrationV2);
  }

  static supported() { return typeof navigator !== 'undefined' && 'hid' in navigator; }

  async connect() {
    if (this.device && this.stale) { try { if (await this.reopen()) return true; } catch { /* ask for it below */ } }
    const filters = DUALSENSE_PIDS.map((productId) => ({ vendorId: SONY_VENDOR, productId }));
    const devices = await navigator.hid.requestDevice({ filters });
    if (!devices.length) return false;
    await this._open(devices[0]);
    return true;
  }

  /** Reopen a controller this site was already allowed to use (no prompt). */
  async reconnectKnown() {
    if (!DualSenseHID.supported()) return false;
    const list = await navigator.hid.getDevices();
    const d = list.find(isDualSense);
    if (!d) return false;
    await this._open(d);
    return true;
  }

  async _open(d) {
    if (!d.opened) await d.open();
    if (this.device && this.device !== d) this._drop('switching controller');
    this.device = d;
    this.stale = false;
    this.lastReportAt = typeof performance !== 'undefined' ? performance.now() : 0;
    try {
      const dv = await d.receiveFeatureReport(CALIBRATION_REPORT);
      this.calBytes = Array.from(new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength));
      const c = parseCalibration(dv);
      this.cal = c.sane ? c : DEFAULT_CALIBRATION;
      this.status = c.sane ? 'connected (USB)' : 'connected, calibration missing: using typical values';
    } catch (err) {
      this.cal = DEFAULT_CALIBRATION;
      this.status = 'connected, could not read calibration: using typical values';
    }
    try {
      const fw = await d.receiveFeatureReport(FIRMWARE_REPORT);
      this.firmware = parseFirmware(fw, d.productId);
    } catch { this.firmware = null; }
    d.removeEventListener('inputreport', this._reportHandler); // never twice on a reopened device
    d.addEventListener('inputreport', this._reportHandler);
    this.watch();
    this._changed();
  }

  get connected() { return !!this.device; }

  _onReport(e) {
    if (e.reportId === BT_INPUT_REPORT) { this.status = 'Bluetooth is not supported yet: connect with a USB cable'; return; }
    if (e.reportId !== USB_INPUT_REPORT) return;
    this.reports++;
    this.lastReportAt = typeof performance !== 'undefined' ? performance.now() : this.lastReportAt;
    if (this.stale) { this.stale = false; this._reopenTried = false; this.status = 'connected (USB)'; this._changed(); }
    const s = parseUsbInput(e.data, this.cal);
    if (this.capture && this.capture.length < 250) this.capture.push(Array.from(new Uint8Array(e.data.buffer, e.data.byteOffset, e.data.byteLength)));
    const st = buttonStates(s);
    const m = mapButtons(this.settings, st, this._last ? buttonStates(this._last) : null, BTN);
    // steering-wheel roll: gate the lag-free dead-banded angle with the clutch, then smooth, so turning the
    // controller while the clutch has the roll stopped never leaks into the scope roll afterwards. The angle is
    // also skipped while it is undefined (controller face towards the floor or ceiling) and on the report it
    // comes back, so steering resumes without a jump.
    this.gyro.update(s.gyro, s.acc, s.timestamp);
    const b = this.gyro.banded;
    const frozen = this.settings.clutchMode === 'steer' ? !m.clutch : m.clutch;
    this.rollFrozen = frozen;
    if (this._lastOut !== null && this.gyroEnabled && !frozen && this.gyro.valid && !this.gyro.resumed) this._target += wrap(b - this._lastOut) * this.gain;
    this._lastOut = b;
    const prev = this._smooth;
    this._smooth += (this._target - this._smooth) * Math.min(1, this.gyro.dt / this.gyro.lowpass);
    this._rollAccum += this._smooth - prev;
    this.edges |= m.pressed;
    if (m.leverHoldToggle) this._holdToggle = true;
    if (m.leverNeutral) this._neutral = true;
    this._last = s;
    this.state = s;
    if (this.onReport) this.onReport(this);
  }

  /** The roll the controller has asked for, after gain and clutch (rad). */
  get asked() { return this._target; }

  /** True while any button is pressed or a stick or trigger is pushed (not the gyro): the controller is in use. */
  active() {
    const s = this.state;
    if (!s) return false;
    const b = buttonStates(s);
    for (const k in b) if (typeof b[k] === 'number' ? b[k] > 0.15 : b[k]) return true;
    return Math.max(Math.abs(s.lx), Math.abs(s.ly), Math.abs(s.rx), Math.abs(s.ry)) > 0.35;
  }

  /** The choices card's raw controls (padMenuState), or null with no report yet. */
  menuState() { const s = this.state; return s ? padMenuState(buttonStates(s), s.lx, s.ly, s.rx, s.ry) : null; }

  contribute(acc, dt) {
    const s = this.state;
    if (!s) return;
    const st = this.settings;
    const m = mapButtons(st, buttonStates(s), null, BTN);
    const fine = (m.held & BTN.fine) !== 0;
    // sticks: lever on the left, advance and stick roll on the right, unless swapped
    const lev = stickCurve(st.swapSticks ? s.ry : s.ly, st);
    const advY = stickCurve(st.swapSticks ? s.ly : s.ry, st), rollX = stickCurve(st.swapSticks ? s.lx : s.rx, st);
    acc.advance += -advY + m.advance;
    acc.held |= m.held;
    if (this.gyroEnabled && this.rollFrozen && st.clutchMode === 'steer') acc.held |= BTN.clutch;
    acc.rollDelta += this._rollAccum;
    this._rollAccum = 0;
    if (!this.gyroEnabled) acc.rollDelta += rollX * this.stickRollRate * dt * (fine ? 0.25 : 1);
    if (m.roll) acc.rollDelta += m.roll * this.stickRollRate * dt * (fine ? 0.25 : 1);
    if (this._holdToggle) { this.lever.toggleHold(acc.lever); this._holdToggle = false; }
    this.lever.contribute(acc, lev, dt);
    if (m.lever) acc.leverRate += m.lever * this.dpadLeverRate * (st.invertLever.dpad ? -1 : 1);
    if (this._neutral) { acc.leverNeutral = true; this._neutral = false; }
    acc.suction = Math.max(acc.suction, m.suction);
    acc.pressed |= this.edges;
    this.edges = 0;
  }

  /** Rumble at level 0..1 (both motors, the heavy one a little softer), rate-limited. */
  async rumble(level, now) {
    if (!this.device) return;
    const l = this.rumbleEnabled ? Math.max(0, Math.min(1, level)) : 0;
    if (Math.abs(l - this._rumble.level) < 0.05 && now - this._rumble.at < 250) return;
    if (l === 0 && this._rumble.level === 0 && now - this._rumble.at < 1000) return;
    this._rumble = { level: l, at: now };
    try { await this.device.sendReport(0x02, rumbleReport(l * 0.6, l, this.vibrationV2)); } catch { /* ignore */ }
  }

  /** A short test pulse at the given level, whether or not rumble is switched on. */
  async pulse(level = 0.7, ms = 400) {
    if (!this.device) return false;
    const v2 = this.vibrationV2;
    try {
      await this.device.sendReport(0x02, rumbleReport(level * 0.6, level, v2));
      setTimeout(() => { this.device && this.device.sendReport(0x02, rumbleReport(0, 0, v2)).catch(() => {}); this._rumble = { level: 0, at: 0 }; }, ms);
      return true;
    } catch { return false; }
  }

  /** Start recording raw reports for a test fixture; finish with takeCapture(). */
  startCapture() { this.capture = []; }
  takeCapture() {
    const c = { kind: 'dualsense-usb-capture', calibration: this.calBytes, reports: this.capture || [] };
    this.capture = null;
    return c;
  }
}
