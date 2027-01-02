// One control frame per physics tick, whatever the device: advance (-1..1, velocity), roll (absolute handle
// angle target, rad), lever (-1..1, always a position: +1 = full tip up), suction (0..1) and buttons. Values
// are quantised to 1/1024 so replays are exact. Devices add their input to an accumulator; the composer owns
// the lever and roll state so devices can be mixed freely.

// A replay keeps the low seven bits but labels and overview, and flush, spray and jaw (replay.js); the page's own buttons
// (labels, overview, clock, tracker, where, name, help, oxygen, pot, vacuum, balloon) are left out: nothing in a run depends on them, or, as with a name given
// help called for, oxygen turned up, an aliquot chosen or a pot sealed, what they did is kept beside the frames with its moment.
export const BTN = { fine: 1, clutch: 2, recentre: 4, labels: 8, overview: 16, pause: 32, suction: 64, clock: 128, tracker: 256, where: 512, name: 1024, flush: 2048, spray: 4096, jaw: 8192, help: 16384, oxygen: 32768, pot: 65536, vacuum: 131072, balloon: 262144 };
export const Q = 1024;
const JAW_TAP_S = 0.4; // a press on the jaw thrust shorter than this is a tap
/**
 * The choices card's controls read straight from the controller, whatever Controls maps the buttons to (asked for
 * 20/12/2026): D-pad or left stick up and down choose a name, left and right switch to another ring, Cross selects,
 * Circle closes. st: button states by PAD_BUTTONS name; lx, ly: the left stick (-1 to 1, up negative).
 */
export function padMenuState(st, lx = 0, ly = 0, rx = 0, ry = 0) {
  return {
    up: !!st.dpadUp || ly < -0.5, down: !!st.dpadDown || ly > 0.5,
    left: !!st.dpadLeft || lx < -0.5, right: !!st.dpadRight || lx > 0.5,
    select: !!st.cross, close: !!st.circle,
    rx, ry, // the right stick, raw: scrolls the menus and results (21/12/2026)
  };
}

export const quant = (v) => { const q = Math.round(v * Q) / Q; return q === 0 ? 0 : q; }; // never negative zero
const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

export function emptyAccumulator(state) {
  return {
    advance: 0,        // -1..1 summed over devices
    rollDelta: 0,      // rad this tick (devices apply their own fine scaling where it applies)
    leverAbs: null,    // absolute lever position, -1..1
    leverRate: 0,      // -1..1, full deflection sweeps the whole range in leverSweepS
    leverDelta: 0,     // direct change this tick
    leverNeutral: false,
    held: 0,           // BTN bits held
    pressed: 0,        // BTN bits pressed this tick (edges)
    suction: 0,
    lever: state.lever, roll: state.roll, // current values, read-only for devices
  };
}

export class ControlComposer {
  constructor(opts = {}) {
    this.fineFactor = opts.fineFactor ?? 0.25;
    this.rollLimit = (opts.rollLimitDeg ?? 240) * Math.PI / 180;
    this.leverSweepS = opts.leverSweepS ?? 1.5;
    this.neutralEaseS = opts.neutralEaseS ?? 0.3;
    this.sources = [];
    this.roll = 0;
    this.lever = 0;
    this._neutral = null; // { from, t }
    this.jaw = false; this._jawS = 0; // the jaw thrust: on, and how long its control has been down
    this.last = { advance: 0, roll: 0, lever: 0, suction: 0, buttons: 0 };
  }

  add(source) { this.sources.push(source); return source; }

  reset() { this.roll = 0; this.lever = 0; this._neutral = null; this.jaw = false; }

  /** Where the handle stands (and the jaw thrust), and putting it back there: input made while a menu or the card is open does nothing. */
  save() { return { roll: this.roll, lever: this.lever, jaw: this.jaw }; }
  restore(s) { Object.assign(this, s); }

  /** Drop an ease back to neutral that a button started (while the choices card holds the scope still). */
  cancelNeutral() { this._neutral = null; }

  /** Build the control frame for one tick of dt seconds. */
  tick(dt) {
    const acc = emptyAccumulator(this);
    for (const s of this.sources) if (s.enabled !== false) s.contribute(acc, dt);
    const fine = (acc.held & BTN.fine) !== 0;
    const advance = clamp(acc.advance, -1, 1) * (fine ? this.fineFactor : 1);

    this.roll += acc.rollDelta;
    if (acc.pressed & BTN.recentre) this.roll = 0;
    this.roll = clamp(this.roll, -this.rollLimit, this.rollLimit);

    if (acc.leverNeutral && !this._neutral) this._neutral = { from: this.lever, t: 0 };
    if (acc.leverAbs !== null) {
      this._neutral = null;
      this.lever = acc.leverAbs;
    } else if (acc.leverRate !== 0 || acc.leverDelta !== 0) {
      this._neutral = null;
      const rate = acc.leverRate * (fine ? this.fineFactor : 1);
      this.lever += (rate * dt * 2) / this.leverSweepS + acc.leverDelta;
    }
    if (this._neutral) {
      this._neutral.t += dt;
      const k = smooth(this._neutral.t / this.neutralEaseS);
      this.lever = this._neutral.from * (1 - k);
      if (k >= 1) this._neutral = null;
    }
    this.lever = clamp(this.lever, -1, 1);

    // the jaw thrust, which an assistant holds: a tap keeps it on until the next, a longer press only while it lasts
    if (acc.pressed & BTN.jaw) { this.jaw = !this.jaw; this._jawS = 0; }
    if (acc.held & BTN.jaw) this._jawS += dt;
    else { if (this._jawS > JAW_TAP_S) this.jaw = false; this._jawS = 0; }

    let buttons = ((acc.held | acc.pressed) & ~BTN.jaw) | (this.jaw ? BTN.jaw : 0);
    if (acc.suction > 0.05) buttons |= BTN.suction;
    const f = { advance: quant(advance), roll: quant(this.roll), lever: quant(this.lever), suction: quant(clamp(acc.suction, 0, 1)), buttons };
    this.last = f;
    return f;
  }
}

/** Shared lever behaviour for sticks: spring-back (stick = position) or hold (stick = rate), with an eased hand-over. */
export class StickLever {
  constructor(opts = {}) {
    this.hold = !!opts.hold;
    this.deadZone = opts.deadZone ?? 0.08;
    this.invert = !!opts.invert;
    this.easeS = opts.easeS ?? 0.3;
    this._ease = null;
    this.owned = false;
    this.onToggle = null; // (hold) => {}: told when the player switches the mode (L3), so the choice can be saved
  }
  /** Set the mode without telling onToggle (settings being applied). currentLever: where the lever is now. */
  setHold(on, currentLever = 0) {
    if (this.hold === !!on) return;
    this.hold = !!on;
    // leaving hold mode: ease from where the lever is to where the stick is
    this._ease = this.hold ? null : { from: currentLever, t: 0 };
    this.owned = false;
  }
  toggleHold(currentLever) {
    this.setHold(!this.hold, currentLever);
    if (this.onToggle) this.onToggle(this.hold);
  }
  /** value: stick deflection, +1 = stick fully down (lever down = tip up). */
  contribute(acc, value, dt) {
    let v = Math.abs(value) < this.deadZone ? 0 : (value - Math.sign(value) * this.deadZone) / (1 - this.deadZone);
    if (this.invert) v = -v;
    if (this.hold) { acc.leverRate += v; return; }
    if (this._ease) {
      this._ease.t += dt;
      const k = smooth(this._ease.t / this.easeS);
      acc.leverAbs = this._ease.from + (v - this._ease.from) * k;
      if (k >= 1) this._ease = null;
      return;
    }
    // spring-back: the stick owns the lever while deflected and returns it to neutral when released,
    // then lets go, so the keyboard or touch lever still works while the controller rests
    if (v !== 0) { acc.leverAbs = v; this.owned = true; }
    else if (this.owned) { acc.leverAbs = 0; this.owned = false; }
  }
}
