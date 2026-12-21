// Gamepad API fallback (any browser, any pad in the standard mapping). Sticks: right Y advances, right X rotates
// (no gyro here), left Y is the lever (springs back, the lever-hold button toggles hold); swap sticks in Controls.
// Buttons follow the same assignments as the DualSense (Controls), by standard-mapping index. Rumble goes
// through the pad's vibration actuator where the browser has one. Skipped while a DualSense is driven over WebHID.

import { BTN, StickLever, padMenuState } from './control-frame.js';
import { defaultSettings, mapButtons, PAD_BUTTONS, stickCurve } from './settings.js';

const DEG = Math.PI / 180;

export class GamepadInput {
  constructor(opts = {}) {
    this.rollRate = (opts.rollRateDeg ?? 150) * DEG;
    this.settings = opts.settings || defaultSettings();
    // the stick curve owns the dead zone; hold mode (the lever stays put) is the default
    this.lever = new StickLever({ invert: opts.invertLever, deadZone: 0, hold: this.settings.sticks.leverHold });
    this.prev = null;
    this.connected = false;
    this.suppressed = false; // true while WebHID owns the controller
    this.name = '';
    this.rumbleEnabled = true;
    this._rumbleAt = 0;
  }

  applySettings(st, currentLever = 0) {
    this.settings = st;
    this.lever.invert = !!st.invertLever.stick;
    this.lever.deadZone = 0; // the dead zone and the response curve are applied before the lever sees the stick
    this.lever.setHold(st.sticks.leverHold, currentLever);
    this.rumbleEnabled = !!st.rumble.enabled;
  }

  _pad() {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return null;
    for (const p of navigator.getGamepads()) if (p && p.connected && p.mapping === 'standard') return p;
    return null;
  }

  static states(p) {
    const st = {};
    for (const [name, , idx] of PAD_BUTTONS) {
      if (idx == null || !p.buttons[idx]) continue;
      st[name] = name === 'l2' || name === 'r2' ? p.buttons[idx].value : !!p.buttons[idx].pressed;
    }
    return st;
  }

  /** True while any button is pressed or a stick is pushed: the controller is in use. */
  active() {
    const p = this._pad();
    if (!p || this.suppressed) return false;
    return p.buttons.some((b) => b.pressed || b.value > 0.15) || p.axes.some((a) => Math.abs(a) > 0.35);
  }

  /** The choices card's raw controls (padMenuState), or null with no pad (or WebHID owns it). */
  menuState() {
    const p = this._pad();
    return p && !this.suppressed ? padMenuState(GamepadInput.states(p), p.axes[0] ?? 0, p.axes[1] ?? 0, p.axes[2] ?? 0, p.axes[3] ?? 0) : null;
  }

  contribute(acc, dt) {
    const p = this._pad();
    this.connected = !!p;
    if (!p || this.suppressed) return;
    this.name = p.id;
    const st = this.settings;
    const now = GamepadInput.states(p);
    const m = mapButtons(st, now, this.prev, BTN);
    this.prev = now;
    const fine = (m.held & BTN.fine) !== 0;
    acc.held |= m.held;
    acc.pressed |= m.pressed;
    const lev = stickCurve(st.swapSticks ? (p.axes[3] ?? 0) : (p.axes[1] ?? 0), st);
    const advY = stickCurve(st.swapSticks ? (p.axes[1] ?? 0) : (p.axes[3] ?? 0), st);
    const rollX = stickCurve(st.swapSticks ? (p.axes[0] ?? 0) : (p.axes[2] ?? 0), st);
    acc.advance += -advY + m.advance;
    acc.rollDelta += (rollX + m.roll) * this.rollRate * dt * (fine ? 0.25 : 1);
    if (m.leverHoldToggle) this.lever.toggleHold(acc.lever);
    this.lever.contribute(acc, lev, dt);
    if (m.lever) acc.leverRate += m.lever * (st.invertLever.dpad ? -1 : 1);
    if (m.leverNeutral) acc.leverNeutral = true;
    acc.suction = Math.max(acc.suction, m.suction);
  }

  /** Rumble at level 0..1 through the Gamepad API, where the browser offers it. */
  rumble(level, now) {
    const p = this._pad();
    const act = p && !this.suppressed && p.vibrationActuator;
    if (!act || !act.playEffect) return;
    const l = this.rumbleEnabled ? Math.max(0, Math.min(1, level)) : 0;
    if (l < 0.02) return;
    if (now - this._rumbleAt < 90) return;
    this._rumbleAt = now;
    act.playEffect('dual-rumble', { duration: 120, strongMagnitude: l * 0.6, weakMagnitude: l }).catch(() => {});
  }

  pulse(level = 0.7, ms = 400) {
    const p = this._pad();
    const act = p && p.vibrationActuator;
    if (!act || !act.playEffect) return false;
    act.playEffect('dual-rumble', { duration: ms, strongMagnitude: level * 0.6, weakMagnitude: level }).catch(() => {});
    return true;
  }
}
