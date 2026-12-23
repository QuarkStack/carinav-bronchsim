// Keyboard and mouse. Default keys: Up/Down advance (hold), Left/Right rotate, W/S move the lever and it stays,
// Space eases it back to neutral, Shift = fine, Q = suction, F = saline flush, R = recentre roll, L labels,
// O overview, Esc pause (all reassignable in Controls). The mouse wheel advances smoothly: each notch adds a distance that is played
// out over the smoothing time, so several notches run together into one movement instead of pulsing. A sideways
// left-drag rotates the scope; a right-drag up or down moves the lever.
// Held keys move at the speeds set in Controls (a fraction of the fastest) and accelerate while held: a key starts
// at rampStart of its speed and reaches it after rampS, so a tap nudges and a hold travels (settings.keyboard). The
// suction key presses the button further the longer it is held, as a finger would, and lets go of it at once.

import { BTN } from './control-frame.js';
import { defaultSettings, keyAction } from './settings.js';

const DEG = Math.PI / 180;
const SUCTION_START = 0.2; // how far the first touch of the key presses the suction button

export class KeyboardMouse {
  constructor(opts = {}) {
    this.rollRate = (opts.rollRateDeg ?? 120) * DEG; // rad/s for the arrow keys
    this.dragRoll = (opts.dragRollDegPerPx ?? 0.3) * DEG;
    this.dragLever = opts.dragLeverPerPx ?? 1 / 250;
    this.advMax = opts.advanceMaxMm ?? 20;
    this.settings = opts.settings || defaultSettings();
    this.keys = new Set();
    this.edges = 0;
    this._wTarget = 0;     // wheel distance asked for (mm, cumulative)
    this._w1 = 0;          // after the first smoothing stage
    this._w2 = 0;          // after the second: the distance actually played out
    this._dragRoll = 0;
    this._dragLever = 0;
    this._neutral = false;
    this._ramp = { advance: { dir: 0, t: 0 }, roll: { dir: 0, t: 0 }, lever: { dir: 0, t: 0 } };
    this._suckS = 0;       // how far through its build-up the held suction key is, 0..1
    this.onToggle = null;  // callback(name) for UI-only keys
    this.capture = null;   // callback(code) while the Controls dialog waits for a key
  }

  applySettings(st) { this.settings = st; }

  _held(action) {
    for (const c of this.settings.keys[action] || []) if (this.keys.has(c)) return true;
    return false;
  }

  /**
   * Speed of a held key this tick, as a fraction of full speed with its sign: the set speed for that movement,
   * ramped up from rampStart while the key stays down. Letting go, or turning the other way, starts the ramp again.
   */
  _keySpeed(axis, dir, dt) {
    const r = this._ramp[axis];
    if (dir === 0) { r.dir = 0; r.t = 0; return 0; }
    if (dir !== r.dir) { r.dir = dir; r.t = 0; }
    r.t += dt;
    const k = this.settings.keyboard || {};
    const speed = k[axis] ?? 1, rampS = k.rampS ?? 0, start = k.rampStart ?? 1;
    const u = rampS > 0 ? Math.min(1, r.t / rampS) : 1;
    return dir * speed * (start + (1 - start) * u);
  }

  /** Mouse wheel delta in notches, whatever the browser's delta mode (pixels, lines or pages). */
  static notches(e) {
    const d = e.deltaY;
    if (e.deltaMode === 1) return d / 3;   // lines (Firefox: 3 per notch)
    if (e.deltaMode === 2) return d;       // pages
    return d / 100;                        // pixels (Chrome and Edge: 100 per notch; touchpads give fractions)
  }

  /** Add a wheel movement (notches, positive = towards the user = withdraw, as browsers report it). */
  wheel(notches) {
    const w = this.settings.wheel;
    const fine = this._held('fine');
    this._wTarget += -notches * w.mmPerNotch * (w.invert ? -1 : 1) * (fine ? 0.25 : 1);
    // never queue more than a second of full-speed travel
    const q = this._wTarget - this._w2;
    if (Math.abs(q) > this.advMax) this._wTarget = this._w2 + Math.sign(q) * this.advMax;
  }

  /** Wheel distance still to play out (mm). */
  get wheelPending() { return this._wTarget - this._w2; }

  attach(target, viewEl) {
    target.addEventListener('keydown', (e) => {
      if (e.target && /input|select|textarea/i.test(e.target.tagName)) return;
      const c = e.code;
      if (this.capture) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) this.capture(c); return; }
      const a = keyAction(this.settings, c);
      if (a || ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(c)) e.preventDefault();
      if (!e.repeat) {
        if (a === 'recentre') this.edges |= BTN.recentre;
        if (a === 'labels') this.edges |= BTN.labels;
        if (a === 'overview') this.edges |= BTN.overview;
        if (a === 'pause') this.edges |= BTN.pause;
        if (a === 'name') this.edges |= BTN.name;
        if (a === 'leverNeutral') this._neutral = true;
        if (c === 'Backquote' && this.onToggle) this.onToggle('debug');
      }
      this.keys.add(c);
    }, true);
    target.addEventListener('keyup', (e) => this.keys.delete(e.code));
    target.addEventListener('blur', () => this.keys.clear());
    if (!viewEl) return;
    viewEl.addEventListener('wheel', (e) => { e.preventDefault(); this.wheel(KeyboardMouse.notches(e)); }, { passive: false });
    viewEl.addEventListener('contextmenu', (e) => e.preventDefault());
    let drag = null;
    viewEl.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') return;
      drag = { x: e.clientX, y: e.clientY, button: e.button };
      viewEl.setPointerCapture(e.pointerId);
    });
    viewEl.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerType === 'touch') return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.x = e.clientX; drag.y = e.clientY;
      if (drag.button === 2) this._dragLever += -dy * this.dragLever * (this.settings.invertLever.mouse ? -1 : 1);
      else if (drag.button === 0) this._dragRoll += dx * this.dragRoll;
    });
    const end = () => { drag = null; };
    viewEl.addEventListener('pointerup', end);
    viewEl.addEventListener('pointercancel', end);
  }

  contribute(acc, dt) {
    const fine = this._held('fine');
    if (fine) acc.held |= BTN.fine;
    const f = fine ? 0.25 : 1;
    const advDir = (this._held('advance') ? 1 : 0) - (this._held('withdraw') ? 1 : 0);
    let adv = this._keySpeed('advance', advDir, dt);
    if (advDir === 0 && (this._wTarget !== this._w2)) {
      // two smoothing stages (each half the smoothing time): the speed rises and falls smoothly for each notch,
      // and notches in quick succession overlap into one movement. Speed is capped at full speed. The composer
      // scales by the fine factor, so the frame value is divided by it here to keep the distance.
      const k = Math.min(1, dt / Math.max(0.005, this.settings.wheel.smoothingS / 2));
      const full = this.advMax * dt;
      this._w1 += (this._wTarget - this._w1) * k;
      let use = (this._w2 + (this._w1 - this._w2) * k) - this._w2;
      use = Math.sign(use) * Math.min(Math.abs(use), full * f);
      this._w2 += use;
      if (Math.abs(this._wTarget - this._w2) < 0.005 && Math.abs(this._w1 - this._w2) < 0.005) {
        use += this._wTarget - this._w2;
        this._wTarget = this._w1 = this._w2 = 0;
      }
      adv = use / (full * f);
    } else if (advDir !== 0) { this._wTarget = this._w1 = this._w2 = 0; }
    acc.advance += adv;
    const rollDir = (this._held('rollRight') ? 1 : 0) - (this._held('rollLeft') ? 1 : 0);
    acc.rollDelta += this._keySpeed('roll', rollDir, dt) * this.rollRate * dt * f + this._dragRoll * f;
    this._dragRoll = 0;
    const inv = this.settings.invertLever.keyboard ? -1 : 1;
    acc.leverRate += this._keySpeed('lever', (this._held('tipUp') ? 1 : 0) - (this._held('tipDown') ? 1 : 0), dt) * inv;
    acc.leverDelta += this._dragLever * f;
    this._dragLever = 0;
    if (this._neutral) { acc.leverNeutral = true; this._neutral = false; }
    if (this._held('suction')) {
      acc.suction = Math.max(acc.suction, SUCTION_START + (1 - SUCTION_START) * this._suckS);
      const s = this.settings.keyboard.suctionS ?? 0;
      this._suckS = s > 0 ? Math.min(1, this._suckS + (dt * f) / s) : 1;
      if (s === 0) acc.suction = 1;
    } else this._suckS = 0;
    if (this._held('flush')) acc.held |= BTN.flush;
    acc.pressed |= this.edges;
    this.edges = 0;
  }

  /** Simulate key presses in tests. */
  _press(code) { this.keys.add(code); }
  _release(code) { this.keys.delete(code); }
}
